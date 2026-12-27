import Stripe from "https://esm.sh/stripe@18.5.0";

// Stripe can deliver an event twice, late or out of order, so nothing here trusts the event's
// contents. Each handler re-reads the current state from Stripe and writes that, which makes
// handling the same event again harmless.

export interface SubscriptionRow {
  id?: string;
  user_id: string;
  course_id: string;
  stripe_subscription_id?: string | null;
  stripe_customer_id?: string | null;
  plan_id?: string | null;
  status: string;
  current_period_start?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean | null;
  price_cents?: number | null;
  billing_interval?: string | null;
}

export interface SubscriptionStore {
  findBySubscriptionId(subscriptionId: string): Promise<SubscriptionRow | null>;
  findByUserAndCourse(userId: string, courseId: string): Promise<SubscriptionRow | null>;
  /** Inserts, or updates only the given columns on the row for this user and course. */
  upsert(row: SubscriptionRow): Promise<void>;
  /** Makes the user an active member of the course's enrolment list. */
  enroll(userId: string, courseId: string): Promise<void>;
  /**
   * Appends to the subscription history (grant item 12). Must ignore a repeated stripe_event_id.
   * Optional, and a failure never changes the webhook's response.
   */
  recordEvent?(event: SubscriptionEvent): Promise<void>;
  /**
   * Whether this user id has an account here. Purchases made on the old site arrive with a metadata
   * user_id that has none. Optional: without it every user id is trusted, as before.
   */
  userExists?(userId: string): Promise<boolean>;
  /** The account with this confirmed email (case-insensitive), or null. */
  findUserIdByEmail?(email: string): Promise<string | null>;
  /** Moves an orphaned row to a real account, as claim_orphan_subscription does. */
  claimOrphan?(rowId: string, oldUserId: string, newUserId: string): Promise<string>;
}

export interface SubscriptionEvent {
  stripe_event_id: string;
  source: "stripe_webhook";
  event_type: string;
  stripe_object_id: string | null;
  user_id: string | null;
  course_id: string | null;
  /** The status written to user_subscriptions while handling this event; null if nothing changed. */
  status: string | null;
  event_created_at: string | null;
}

export const HANDLED_EVENT_TYPES = [
  "checkout.session.completed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.payment_failed",
  "charge.refunded",
  "charge.dispute.created",
];

export interface Deps {
  stripe: Stripe;
  store: SubscriptionStore;
  webhookSecret: string;
  log?: (message: string, details?: Record<string, unknown>) => void;
}

// One-time purchases made before verify-checkout was fixed have this stored as their id.
const LEGACY_PAYMENT_ID = "payment_[object Object]";

const LIVE_STATUSES = ["active", "trialing"];

const idOf = (value: string | { id: string } | null | undefined): string | null =>
  typeof value === "string" ? value : value?.id ?? null;

const toIso = (seconds: number | null | undefined): string | null =>
  seconds ? new Date(seconds * 1000).toISOString() : null;

// The user a purchase belongs to. Purchases made on the old site carry a metadata user_id with no account
// here, so when the id is unknown, fall back to the account that has the Stripe customer's email. With no
// match either, the id is kept as it is: the row waits as an orphan, and check-subscription moves it when the
// buyer signs up with that email.
async function resolveUserId(
  deps: Deps,
  candidates: (string | null | undefined)[],
  customer: string | { id: string } | null | undefined,
): Promise<string | undefined> {
  const { stripe, store, log } = deps;
  const ids = candidates.filter((c): c is string => !!c);
  if (ids.length === 0) return undefined;
  if (!store.userExists) return ids[0];
  for (const id of ids) {
    if (await store.userExists(id)) return id;
  }
  const customerId = idOf(customer);
  if (customerId && store.findUserIdByEmail) {
    const c = await stripe.customers.retrieve(customerId);
    if (!c.deleted && c.email) {
      const found = await store.findUserIdByEmail(c.email);
      if (found) {
        log?.("Resolved purchase to an account by the Stripe customer's email", { from: ids[0], to: found, customerId });
        return found;
      }
    }
  }
  log?.("WARNING: no account for this purchase yet; leaving the row to be claimed when the buyer signs up", {
    userId: ids[0], customerId,
  });
  return ids[0];
}

// user_subscriptions.status only allows active, cancelled, past_due, trialing and expired.
// null means the subscription never started, so there is nothing to record yet.
function mapStatus(status: Stripe.Subscription.Status): string | null {
  switch (status) {
    case "active":
    case "trialing":
    case "past_due":
      return status;
    case "canceled":
      return "cancelled";
    // past_due keeps access until the period ends. unpaid means Stripe has stopped retrying,
    // and paused means no billing, so neither may be stored as past_due.
    case "unpaid":
    case "paused":
    case "incomplete_expired":
      return "expired";
    case "incomplete":
      return null;
    default:
      return null;
  }
}

function isLive(row: SubscriptionRow): boolean {
  return LIVE_STATUSES.includes(row.status) &&
    !!row.current_period_end && new Date(row.current_period_end) > new Date();
}

// A row holds one purchase per user and course. Stops an event about an older purchase from
// overwriting a newer one, for example the old subscription's deletion after a re-subscribe.
function shouldApply(
  existing: SubscriptionRow | null,
  incomingId: string,
  incomingStatus: string,
  incomingEnd: string | null,
): boolean {
  const incomingLive = LIVE_STATUSES.includes(incomingStatus);
  if (!existing) return incomingLive;
  if (existing.stripe_subscription_id === incomingId) return true;
  if (!incomingLive) return false;
  if (!isLive(existing)) return true;
  return !!incomingEnd && !!existing.current_period_end &&
    new Date(incomingEnd) >= new Date(existing.current_period_end);
}

async function syncSubscription(
  deps: Deps,
  subscriptionId: string,
  fallback?: { userId?: string; courseId?: string; planId?: string },
): Promise<{ userId: string; courseId: string } | null> {
  const { stripe, store, log } = deps;
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const status = mapStatus(subscription.status);
  if (!status) {
    log?.("Skipped: subscription has not started", { subscriptionId });
    return null;
  }

  let bySubscription = await store.findBySubscriptionId(subscription.id);
  const courseId = subscription.metadata?.course_id ?? bySubscription?.course_id ?? fallback?.courseId;
  const userId = await resolveUserId(
    deps,
    [subscription.metadata?.user_id, bySubscription?.user_id, fallback?.userId],
    subscription.customer,
  );
  if (!userId || !courseId) {
    log?.("Skipped: subscription is not for a course", { subscriptionId });
    return null;
  }

  // The row for this subscription is still on an old, account-less id although the buyer now has an account:
  // move it, rather than starting a second row for the same subscription.
  if (bySubscription?.id && bySubscription.user_id !== userId && store.claimOrphan &&
      !(await store.userExists?.(bySubscription.user_id))) {
    const result = await store.claimOrphan(bySubscription.id, bySubscription.user_id, userId);
    log?.("Moved the orphaned row to the buyer's account", { subscriptionId, result });
    bySubscription = await store.findBySubscriptionId(subscription.id);
  }

  const existing = bySubscription ?? await store.findByUserAndCourse(userId, courseId);
  const item = subscription.items?.data?.[0];
  const periodEnd = toIso(item?.current_period_end);
  if (!shouldApply(existing, subscription.id, status, periodEnd)) {
    log?.("Skipped: row belongs to another purchase", { subscriptionId });
    return { userId, courseId };
  }

  const row: SubscriptionRow = {
    user_id: userId,
    course_id: courseId,
    stripe_subscription_id: subscription.id,
    stripe_customer_id: idOf(subscription.customer),
    status,
    cancel_at_period_end: subscription.cancel_at_period_end,
  };
  if (item) {
    row.current_period_start = toIso(item.current_period_start);
    row.current_period_end = periodEnd;
    row.price_cents = item.price?.unit_amount ?? null;
    row.billing_interval = item.price?.recurring?.interval ?? "month";
  }
  const planId = subscription.metadata?.plan_id ?? fallback?.planId;
  if (planId) row.plan_id = planId;

  await store.upsert(row);
  log?.("Subscription synced", { subscriptionId, status });
  return { userId, courseId };
}

async function grantOneTimePurchase(
  deps: Deps,
  session: Stripe.Checkout.Session,
): Promise<{ userId: string; courseId: string } | null> {
  const { stripe, store, log } = deps;
  const courseId = session.metadata?.course_id;
  const userId = await resolveUserId(deps, [session.metadata?.user_id], session.customer);
  if (!userId || !courseId) return null;

  const paymentIntentId = idOf(session.payment_intent);
  if (paymentIntentId) {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] });
    const charge = paymentIntent.latest_charge as Stripe.Charge | string | null;
    if (charge && typeof charge !== "string" && (charge.refunded || charge.disputed)) {
      log?.("Skipped: payment already refunded or disputed", { sessionId: session.id });
      return null;
    }
  }

  // Dates come from the session, not the clock, so handling this event again changes nothing.
  const start = new Date(session.created * 1000);
  const end = new Date(start);
  end.setFullYear(end.getFullYear() + 1);

  // A session paid with a 100% discount has no payment intent.
  const purchaseId = `payment_${paymentIntentId ?? session.id}`;
  const existing = await store.findByUserAndCourse(userId, courseId);
  if (!shouldApply(existing, purchaseId, "active", end.toISOString())) {
    log?.("Skipped: row belongs to another purchase", { sessionId: session.id });
    return { userId, courseId };
  }

  const row: SubscriptionRow = {
    user_id: userId,
    course_id: courseId,
    stripe_subscription_id: purchaseId,
    stripe_customer_id: idOf(session.customer),
    status: "active",
    current_period_start: start.toISOString(),
    current_period_end: end.toISOString(),
    cancel_at_period_end: true,
    billing_interval: "year",
  };
  if (session.amount_total !== null) row.price_cents = session.amount_total;
  if (session.metadata?.plan_id) row.plan_id = session.metadata.plan_id;

  await store.upsert(row);
  log?.("One-time purchase granted", { sessionId: session.id });
  return { userId, courseId };
}

async function handleCheckoutCompleted(deps: Deps, sessionId: string): Promise<void> {
  const session = await deps.stripe.checkout.sessions.retrieve(sessionId);
  // "unpaid" means a delayed payment method that has not cleared yet.
  if (session.payment_status === "unpaid") {
    deps.log?.("Skipped: payment has not cleared", { sessionId });
    return;
  }
  let target: { userId: string; courseId: string } | null = null;
  if (session.mode === "subscription") {
    const subscriptionId = idOf(session.subscription);
    if (!subscriptionId) return;
    target = await syncSubscription(deps, subscriptionId, {
      userId: session.metadata?.user_id,
      courseId: session.metadata?.course_id,
      planId: session.metadata?.plan_id,
    });
  } else if (session.mode === "payment") {
    target = await grantOneTimePurchase(deps, session);
  }

  // Only on checkout, so later subscription updates can't re-enrol someone who has since left
  if (target) {
    const { userId, courseId } = target;
    // Enrolments need an account. A buyer from the old site has none yet; the claim enrols them later.
    // (Enrolling a missing account used to fail, and Stripe then retried this event.)
    if (deps.store.userExists && !(await deps.store.userExists(userId))) {
      deps.log?.("Skipped enrolment: no account yet", { userId, courseId });
      return;
    }
    const row = await deps.store.findByUserAndCourse(userId, courseId);
    if (row && LIVE_STATUSES.includes(row.status)) await deps.store.enroll(userId, courseId);
  }
}

async function handleInvoicePaymentFailed(deps: Deps, invoiceId: string): Promise<void> {
  const { stripe, store, log } = deps;
  const invoice = await stripe.invoices.retrieve(invoiceId);
  // Anything but "open" means a later attempt was paid, or the invoice was closed.
  if (invoice.status !== "open") {
    log?.("Skipped: invoice is no longer unpaid", { invoiceId });
    return;
  }
  const subscriptionId = idOf(invoice.parent?.subscription_details?.subscription);
  if (!subscriptionId) return;

  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const row = await store.findBySubscriptionId(subscriptionId);
  // No row means the first payment failed at checkout, so access was never granted.
  if (!row || !["active", "trialing", "past_due"].includes(mapStatus(subscription.status) ?? "")) {
    if (row) await syncSubscription(deps, subscriptionId);
    return;
  }
  await store.upsert({ user_id: row.user_id, course_id: row.course_id, status: "past_due" });
  log?.("Subscription marked past due", { subscriptionId });
}

// Finds the subscription a charge paid for, through the invoice it settled.
async function subscriptionIdForPaymentIntent(stripe: Stripe, paymentIntentId: string): Promise<string | null> {
  const payments = await stripe.invoicePayments.list({
    payment: { type: "payment_intent", payment_intent: paymentIntentId },
    limit: 1,
  });
  const invoice_ = payments.data[0]?.invoice;
  const invoiceId = typeof invoice_ === "string" ? invoice_ : invoice_?.id;
  if (!invoiceId) return null;
  const invoice = await stripe.invoices.retrieve(invoiceId);
  return idOf(invoice.parent?.subscription_details?.subscription);
}

async function revokeForCharge(deps: Deps, chargeId: string): Promise<void> {
  const { stripe, store, log } = deps;
  const charge = await stripe.charges.retrieve(chargeId);
  const paymentIntentId = idOf(charge.payment_intent);
  if (!paymentIntentId) {
    log?.("Skipped: charge has no payment intent", { chargeId });
    return;
  }

  const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
  const courseId = paymentIntent.metadata?.course_id;
  // The purchase may have been moved to the buyer's real account since the payment was made
  const userId = await resolveUserId(deps, [paymentIntent.metadata?.user_id], charge.customer);
  if (userId && courseId) {
    const row = await store.findByUserAndCourse(userId, courseId);
    // A later re-purchase is a different payment and keeps its access.
    const matches = row?.stripe_subscription_id === `payment_${paymentIntentId}` ||
      row?.stripe_subscription_id === LEGACY_PAYMENT_ID;
    if (!row || !matches) {
      log?.("Skipped: row belongs to another purchase", { chargeId });
      return;
    }
    await store.upsert({ user_id: userId, course_id: courseId, status: "cancelled", cancel_at_period_end: false });
    log?.("One-time purchase revoked", { chargeId });
    return;
  }

  const subscriptionId = await subscriptionIdForPaymentIntent(stripe, paymentIntentId);
  if (!subscriptionId) {
    log?.("Skipped: charge is not for a course", { chargeId });
    return;
  }
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const row = await store.findBySubscriptionId(subscriptionId);
  if (!subscription.metadata?.course_id && !row) {
    log?.("Skipped: subscription is not for a course", { subscriptionId });
    return;
  }
  // Must be cancelled in Stripe too: check-subscription re-grants access for any subscription
  // Stripe still reports as active, and the customer would otherwise keep being billed.
  if (subscription.status !== "canceled" && subscription.status !== "incomplete_expired") {
    await stripe.subscriptions.cancel(subscriptionId);
  }
  await syncSubscription(deps, subscriptionId);
  log?.("Subscription revoked", { subscriptionId, chargeId });
}

async function handleChargeRefunded(deps: Deps, chargeId: string): Promise<void> {
  const charge = await deps.stripe.charges.retrieve(chargeId);
  // Partial refunds are fired under the same event, and keep access.
  if (!charge.refunded) {
    deps.log?.("Skipped: partial refund", { chargeId });
    return;
  }
  await revokeForCharge(deps, chargeId);
}

async function handleDisputeCreated(deps: Deps, disputeId: string): Promise<void> {
  const dispute = await deps.stripe.disputes.retrieve(disputeId);
  // A late retry must not revoke after you have won the dispute or the inquiry has closed.
  if (dispute.status === "won" || dispute.status === "warning_closed") {
    deps.log?.("Skipped: dispute already resolved", { disputeId });
    return;
  }
  const chargeId = idOf(dispute.charge);
  if (chargeId) await revokeForCharge(deps, chargeId);
}

export async function handleEvent(deps: Deps, event: Stripe.Event): Promise<void> {
  const objectId = (event.data.object as { id: string }).id;
  switch (event.type) {
    case "checkout.session.completed":
      return await handleCheckoutCompleted(deps, objectId);
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      await syncSubscription(deps, objectId);
      return;
    case "invoice.payment_failed":
      return await handleInvoicePaymentFailed(deps, objectId);
    case "charge.refunded":
      return await handleChargeRefunded(deps, objectId);
    case "charge.dispute.created":
      return await handleDisputeCreated(deps, objectId);
    default:
      deps.log?.("Ignored event type", { type: event.type });
  }
}

// After the event has been handled successfully. Never throws: the history is for reporting only,
// and must not make Stripe retry an event that was applied correctly.
async function recordHandledEvent(deps: Deps, event: Stripe.Event, written: SubscriptionRow | null): Promise<void> {
  if (!deps.store.recordEvent || !HANDLED_EVENT_TYPES.includes(event.type)) return;
  const obj = event.data.object as { id?: string; metadata?: Record<string, string> | null };
  try {
    await deps.store.recordEvent({
      stripe_event_id: event.id,
      source: "stripe_webhook",
      event_type: event.type,
      stripe_object_id: obj?.id ?? null,
      user_id: written?.user_id ?? obj?.metadata?.user_id ?? null,
      course_id: written?.course_id ?? obj?.metadata?.course_id ?? null,
      status: written?.status ?? null,
      event_created_at: typeof event.created === "number" ? new Date(event.created * 1000).toISOString() : null,
    });
  } catch (error) {
    deps.log?.("Failed to record subscription event", {
      eventId: event.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export async function handleRequest(deps: Deps, req: Request): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const signature = req.headers.get("stripe-signature");
  if (!signature) return json(400, { error: "Missing signature" });

  // The signature covers the exact bytes sent, so read the body as text before any parsing.
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await deps.stripe.webhooks.constructEventAsync(
      body,
      signature,
      deps.webhookSecret,
      undefined,
      Stripe.createSubtleCryptoProvider(),
    );
  } catch (error) {
    deps.log?.("Rejected: invalid signature", { error: error instanceof Error ? error.message : String(error) });
    return json(400, { error: "Invalid signature" });
  }

  try {
    // Watch what the handler writes, so the history row can say which subscription changed and how.
    let written: SubscriptionRow | null = null;
    const store: SubscriptionStore = {
      ...deps.store,
      findBySubscriptionId: (id) => deps.store.findBySubscriptionId(id),
      findByUserAndCourse: (u, c) => deps.store.findByUserAndCourse(u, c),
      enroll: (u, c) => deps.store.enroll(u, c),
      userExists: deps.store.userExists ? (u) => deps.store.userExists!(u) : undefined,
      findUserIdByEmail: deps.store.findUserIdByEmail ? (e) => deps.store.findUserIdByEmail!(e) : undefined,
      claimOrphan: deps.store.claimOrphan ? (r, o, n) => deps.store.claimOrphan!(r, o, n) : undefined,
      upsert: async (row) => {
        await deps.store.upsert(row);
        written = row;
      },
    };
    await handleEvent({ ...deps, store }, event);
    await recordHandledEvent(deps, event, written);
    return json(200, { received: true });
  } catch (error) {
    // A non-2xx response makes Stripe retry, which is safe because handlers can run repeatedly.
    deps.log?.("Failed to process event", {
      eventId: event.id,
      type: event.type,
      error: error instanceof Error ? error.message : String(error),
    });
    return json(500, { error: "Failed to process event" });
  }
}
