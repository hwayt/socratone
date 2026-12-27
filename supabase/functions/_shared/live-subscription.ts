// Is there already a live subscription for this user and course? Used to stop a second checkout:
// a double click, a retry after an error page, or two tabs would otherwise create two Stripe
// subscriptions, and user_subscriptions can hold only one of them (the other keeps billing).
//
// Checks our table AND Stripe. The table alone is not enough: the webhook can take minutes to
// write a row, which is exactly when a second checkout gets started.

export const LIVE_STATUSES = ["active", "trialing", "past_due"];

export interface LiveSubscriptionDeps {
  /** Rows of user_subscriptions for this user and course: status and end of the current period. */
  rows: { status: string; current_period_end: string | null; stripe_subscription_id: string | null }[];
  /** The customer's Stripe subscriptions (any status). */
  stripeSubscriptions: {
    id: string;
    status: string;
    metadata?: Record<string, string> | null;
    current_period_end?: number | null;
    items?: { data?: { current_period_end?: number | null; price?: { id?: string } }[] };
  }[];
  courseId: string;
  /** Stripe price ids of this course's plans, to recognise subscriptions that carry no metadata. */
  coursePriceIds: string[];
  now?: number;
}

const stillRunning = (status: string, endMs: number | null, now: number) =>
  LIVE_STATUSES.includes(status) && (status === "active" || status === "trialing" ? true : !!endMs && endMs > now);

/** The id of a live subscription (or the row's own id marker), or null when checkout may go ahead. */
export function findLiveSubscription(d: LiveSubscriptionDeps): { source: "database" | "stripe"; id: string | null } | null {
  const now = d.now ?? Date.now();
  for (const r of d.rows) {
    const end = r.current_period_end ? new Date(r.current_period_end).getTime() : null;
    // An active row counts only until its period ends, like check-subscription: a lapsed row may re-subscribe
    if (LIVE_STATUSES.includes(r.status) && end && end > now) return { source: "database", id: r.stripe_subscription_id };
  }
  for (const s of d.stripeSubscriptions) {
    const endUnix = s.current_period_end ?? s.items?.data?.[0]?.current_period_end ?? null;
    if (!stillRunning(s.status, endUnix ? endUnix * 1000 : null, now)) continue;
    const forThisCourse = s.metadata?.course_id === d.courseId ||
      (s.items?.data ?? []).some((i) => !!i.price?.id && d.coursePriceIds.includes(i.price.id));
    if (forThisCourse) return { source: "stripe", id: s.id };
  }
  return null;
}
