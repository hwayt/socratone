// Claims subscriptions that were bought on the old site (its own database, the same Stripe account) and
// stored here against a user id that has no account. When the buyer signs up and logs in with the email
// they paid with, their orphaned rows are moved to the new account and the Stripe metadata is corrected.
//
// Safe to run on every login and to run twice at once:
//   - the Stripe update only sets metadata.user_id, and is skipped when it is already right
//   - the database move is one transaction that locks the row (claim_orphan_subscription), and returns
//     not_found for a row that has already been moved
//   - Stripe is updated first, so a failure there leaves the row an orphan and the next login retries.
//     (If the database step then failed, the next login sees the row still orphaned and finishes it.)
// One failing row never stops the others, and nothing here throws to the caller.

export type ClaimResult = "claimed" | "not_found" | "not_orphan" | "user_missing" | "already_has_live";

export interface OrphanRow {
  id: string;
  user_id: string;
  course_id: string;
  stripe_subscription_id: string | null;
  stripe_customer_id: string | null;
  status: string;
}

export interface ClaimStore {
  listOrphanCustomerIds(): Promise<string[]>;
  findOrphans(customerIds: string[]): Promise<OrphanRow[]>;
  claim(rowId: string, oldUserId: string, newUserId: string): Promise<ClaimResult>;
}

export interface StripeLike {
  customers: {
    list(params: { email: string; limit: number }): Promise<{ data: { id: string; email?: string | null; deleted?: boolean }[] }>;
  };
  subscriptions: {
    retrieve(id: string): Promise<{ metadata?: Record<string, string> | null }>;
    update(id: string, params: { metadata: Record<string, string> }): Promise<unknown>;
  };
  paymentIntents: {
    retrieve(id: string): Promise<{ metadata?: Record<string, string> | null }>;
    update(id: string, params: { metadata: Record<string, string> }): Promise<unknown>;
  };
}

export type Log = (message: string, details?: Record<string, unknown>) => void;

export interface Claimed {
  rowId: string;
  courseId: string;
  oldUserId: string;
  stripeSubscriptionId: string | null;
}

const isMissing = (e: unknown) => (e as { code?: string })?.code === "resource_missing";

// Points the Stripe object at the new user, keeping every other metadata key
async function updateStripeMetadata(stripe: StripeLike, row: OrphanRow, userId: string, log: Log): Promise<void> {
  const id = row.stripe_subscription_id ?? "";
  const metadata = { user_id: userId, claimed_from_user_id: row.user_id };
  try {
    if (id.startsWith("sub_")) {
      const sub = await stripe.subscriptions.retrieve(id);
      if (sub.metadata?.user_id === userId) return;
      await stripe.subscriptions.update(id, { metadata });
    } else if (id.startsWith("payment_pi_")) {
      // A one-time purchase: the refund handler reads the payment intent's metadata
      const piId = id.slice("payment_".length);
      const pi = await stripe.paymentIntents.retrieve(piId);
      if (pi.metadata?.user_id === userId) return;
      await stripe.paymentIntents.update(piId, { metadata });
    } else {
      log("Claim: no Stripe object to update", { rowId: row.id, stripeId: id });
    }
  } catch (e) {
    // The Stripe object is gone, so there is nothing to correct and the row can still be moved
    if (isMissing(e)) {
      log("Claim: Stripe object no longer exists, moving the row anyway", { rowId: row.id, stripeId: id });
      return;
    }
    throw e;
  }
}

export async function claimOrphanSubscriptions(
  deps: { stripe: StripeLike; store: ClaimStore; log: Log },
  user: { id: string; email: string | null | undefined; emailConfirmed: boolean },
): Promise<Claimed[]> {
  const { stripe, store, log } = deps;
  const claimed: Claimed[] = [];
  try {
    // Only an email the user has proved they own can claim anything
    if (!user.email || !user.emailConfirmed) return claimed;
    const email = user.email.trim().toLowerCase();

    // Cheap exit: no orphaned rows means no Stripe call at all
    const orphanCustomers = new Set(await store.listOrphanCustomerIds());
    if (orphanCustomers.size === 0) return claimed;

    // Stripe's email filter is case-sensitive, so ask for both spellings
    const spellings = [...new Set([user.email.trim(), email])];
    const matching = new Set<string>();
    for (const spelling of spellings) {
      const { data } = await stripe.customers.list({ email: spelling, limit: 100 });
      for (const c of data) {
        if (!c.deleted && c.email?.trim().toLowerCase() === email && orphanCustomers.has(c.id)) matching.add(c.id);
      }
    }
    if (matching.size === 0) return claimed;

    for (const row of await store.findOrphans([...matching])) {
      try {
        await updateStripeMetadata(stripe, row, user.id, log);
        const result = await store.claim(row.id, row.user_id, user.id);
        log("Claim: result", {
          result, rowId: row.id, courseId: row.course_id, oldUserId: row.user_id, newUserId: user.id,
          stripeSubscriptionId: row.stripe_subscription_id,
        });
        if (result === "claimed") {
          claimed.push({ rowId: row.id, courseId: row.course_id, oldUserId: row.user_id, stripeSubscriptionId: row.stripe_subscription_id });
        }
      } catch (e) {
        log("Claim: failed for one row, will retry on a later login", {
          rowId: row.id, error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  } catch (e) {
    log("Claim: failed", { error: e instanceof Error ? e.message : String(e) });
  }
  return claimed;
}

// The Supabase side, over the service-role client
// deno-lint-ignore no-explicit-any
export function supabaseClaimStore(db: any): ClaimStore {
  return {
    async listOrphanCustomerIds() {
      const { data, error } = await db.rpc("list_orphan_customer_ids");
      if (error) throw new Error(`list_orphan_customer_ids: ${error.message}`);
      return (data as string[] | null) ?? [];
    },
    async findOrphans(customerIds) {
      const { data, error } = await db.rpc("find_orphan_subscriptions", { p_customer_ids: customerIds });
      if (error) throw new Error(`find_orphan_subscriptions: ${error.message}`);
      return (data as OrphanRow[] | null) ?? [];
    },
    async claim(rowId, oldUserId, newUserId) {
      const { data, error } = await db.rpc("claim_orphan_subscription", {
        p_row_id: rowId, p_old_user_id: oldUserId, p_new_user_id: newUserId,
      });
      if (error) throw new Error(`claim_orphan_subscription: ${error.message}`);
      return data as ClaimResult;
    },
  };
}
