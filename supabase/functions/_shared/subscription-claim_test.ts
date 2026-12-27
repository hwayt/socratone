// Run with: deno test --no-lock supabase/functions/_shared/subscription-claim_test.ts
import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { type ClaimResult, claimOrphanSubscriptions, type ClaimStore, type OrphanRow, type StripeLike } from "./subscription-claim.ts";

const NEW = "aaaaaaaa-0000-0000-0000-000000000001";
const OLD = "bbbbbbbb-0000-0000-0000-000000000002";
const COURSE = "cccccccc-0000-0000-0000-000000000003";
const user = { id: NEW, email: "Student.One@Example.com", emailConfirmed: true };

function setup(opts: { rows?: OrphanRow[]; customers?: Record<string, { id: string; email: string; deleted?: boolean }[]>; subMeta?: Record<string, string> } = {}) {
  const rows = opts.rows ?? [{ id: "row1", user_id: OLD, course_id: COURSE, stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1", status: "active" }];
  const calls = { lists: [] as string[], updates: [] as { id: string; metadata: Record<string, string> }[], claims: [] as string[], logs: [] as string[] };
  const state = { moved: new Set<string>(), subMeta: { ...(opts.subMeta ?? { user_id: OLD, course_id: COURSE }) }, failStripe: false, failClaim: false };
  const customers = opts.customers ?? { "student.one@example.com": [{ id: "cus_1", email: "student.one@example.com" }] };
  // deno-lint-ignore require-await
  const stripe: StripeLike = {
    customers: { list: async ({ email }) => { calls.lists.push(email); return { data: customers[email] ?? [] }; } },
    subscriptions: {
      retrieve: async () => ({ metadata: state.subMeta }),
      update: async (id, p) => {
        if (state.failStripe) throw new Error("stripe down");
        calls.updates.push({ id, metadata: p.metadata });
        Object.assign(state.subMeta, p.metadata);
      },
    },
    paymentIntents: {
      retrieve: async () => ({ metadata: {} }),
      update: async (id, p) => { calls.updates.push({ id, metadata: p.metadata }); },
    },
  };
  const store: ClaimStore = {
    listOrphanCustomerIds: async () => [...new Set(rows.filter((r) => !state.moved.has(r.id)).map((r) => r.stripe_customer_id!))],
    findOrphans: async (ids) => rows.filter((r) => ids.includes(r.stripe_customer_id!) && !state.moved.has(r.id)),
    claim: async (rowId): Promise<ClaimResult> => {
      if (state.failClaim) throw new Error("db down");
      if (state.moved.has(rowId)) return "not_found";
      state.moved.add(rowId);
      calls.claims.push(rowId);
      return "claimed";
    },
  };
  return { stripe, store, calls, state, log: (m: string) => calls.logs.push(m) };
}

Deno.test("claims a matching orphan: Stripe metadata updated first, row moved", async () => {
  const t = setup();
  const out = await claimOrphanSubscriptions(t, user);
  assertEquals(out.length, 1);
  assertEquals(t.calls.updates, [{ id: "sub_1", metadata: { user_id: NEW, claimed_from_user_id: OLD } }]);
  assertEquals(t.calls.claims, ["row1"]);
  assertEquals(t.calls.lists.includes("student.one@example.com"), true); // lowercase spelling is asked for too
});

Deno.test("idempotent: a second login claims nothing and calls Stripe no more", async () => {
  const t = setup();
  await claimOrphanSubscriptions(t, user);
  const listsAfterFirst = t.calls.lists.length;
  assertEquals((await claimOrphanSubscriptions(t, user)).length, 0);
  assertEquals(t.calls.claims.length, 1);
  assertEquals(t.calls.updates.length, 1);
  assertEquals(t.calls.lists.length, listsAfterFirst); // no orphans left: no Stripe call at all
});

Deno.test("no orphans: no Stripe call", async () => {
  const t = setup({ rows: [] });
  assertEquals((await claimOrphanSubscriptions(t, user)).length, 0);
  assertEquals(t.calls.lists.length, 0);
});

Deno.test("an unconfirmed or missing email claims nothing", async () => {
  const t = setup();
  assertEquals((await claimOrphanSubscriptions(t, { ...user, emailConfirmed: false })).length, 0);
  assertEquals((await claimOrphanSubscriptions(t, { ...user, email: null })).length, 0);
  assertEquals(t.calls.lists.length, 0);
  assertEquals(t.calls.claims.length, 0);
});

Deno.test("a different customer email, or a deleted customer, claims nothing", async () => {
  const other = setup({ customers: { "student.one@example.com": [{ id: "cus_1", email: "someone.else@example.com" }], "Student.One@Example.com": [] } });
  assertEquals((await claimOrphanSubscriptions(other, user)).length, 0);
  const deleted = setup({ customers: { "student.one@example.com": [{ id: "cus_1", email: "student.one@example.com", deleted: true }] } });
  assertEquals((await claimOrphanSubscriptions(deleted, user)).length, 0);
  assertEquals(other.calls.claims.length + deleted.calls.claims.length, 0);
});

Deno.test("matches the customer email whatever its capitalisation", async () => {
  const t = setup({ customers: { "Student.One@Example.com": [{ id: "cus_1", email: "STUDENT.ONE@EXAMPLE.COM" }] } });
  assertEquals((await claimOrphanSubscriptions(t, user)).length, 1);
});

Deno.test("Stripe failure leaves the row an orphan, and the next login finishes it", async () => {
  const t = setup();
  t.state.failStripe = true;
  assertEquals((await claimOrphanSubscriptions(t, user)).length, 0);
  assertEquals(t.calls.claims.length, 0); // database untouched
  t.state.failStripe = false;
  assertEquals((await claimOrphanSubscriptions(t, user)).length, 1);
});

Deno.test("database failure after Stripe was updated: retry skips the Stripe write and moves the row", async () => {
  const t = setup();
  t.state.failClaim = true;
  assertEquals((await claimOrphanSubscriptions(t, user)).length, 0);
  assertEquals(t.calls.updates.length, 1);
  t.state.failClaim = false;
  assertEquals((await claimOrphanSubscriptions(t, user)).length, 1);
  assertEquals(t.calls.updates.length, 1); // metadata already correct
});

Deno.test("one failing row does not stop the others", async () => {
  const rows: OrphanRow[] = [
    { id: "rowA", user_id: OLD, course_id: COURSE, stripe_subscription_id: "sub_A", stripe_customer_id: "cus_1", status: "active" },
    { id: "rowB", user_id: "dddddddd-0000-0000-0000-000000000004", course_id: "eeeeeeee-0000-0000-0000-000000000005", stripe_subscription_id: "sub_B", stripe_customer_id: "cus_1", status: "active" },
  ];
  const t = setup({ rows });
  const real = t.store.claim;
  t.store.claim = (id, o, n) => (id === "rowA" ? Promise.reject(new Error("boom")) : real(id, o, n));
  const out = await claimOrphanSubscriptions(t, user);
  assertEquals(out.map((c) => c.rowId), ["rowB"]);
});

Deno.test("a result other than claimed (already has a live subscription) is logged and not reported as claimed", async () => {
  const t = setup();
  t.store.claim = () => Promise.resolve("already_has_live" as ClaimResult);
  assertEquals((await claimOrphanSubscriptions(t, user)).length, 0);
  assertEquals(t.calls.logs.includes("Claim: result"), true);
});
