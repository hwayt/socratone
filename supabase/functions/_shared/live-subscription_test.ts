// Run with: deno test --no-lock supabase/functions/_shared/live-subscription_test.ts
import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { findLiveSubscription } from "./live-subscription.ts";

const COURSE = "c1";
const NOW = Date.UTC(2026, 10, 24, 21, 0, 0);
const future = new Date(NOW + 20 * 86400_000).toISOString();
const past = new Date(NOW - 86400_000).toISOString();
const base = { rows: [], stripeSubscriptions: [], courseId: COURSE, coursePriceIds: ["price_m", "price_y"], now: NOW };

Deno.test("no rows and no Stripe subscriptions: checkout allowed", () => {
  assertEquals(findLiveSubscription(base), null);
});

Deno.test("a live row blocks, including past_due until its period ends", () => {
  assertEquals(findLiveSubscription({ ...base, rows: [{ status: "active", current_period_end: future, stripe_subscription_id: "sub_1" }] })?.source, "database");
  assertEquals(findLiveSubscription({ ...base, rows: [{ status: "trialing", current_period_end: future, stripe_subscription_id: "sub_1" }] })?.source, "database");
  assertEquals(findLiveSubscription({ ...base, rows: [{ status: "past_due", current_period_end: future, stripe_subscription_id: "sub_1" }] })?.source, "database");
});

Deno.test("cancelled, expired or lapsed rows do not block a new purchase", () => {
  for (const status of ["cancelled", "expired"]) {
    assertEquals(findLiveSubscription({ ...base, rows: [{ status, current_period_end: future, stripe_subscription_id: "s" }] }), null);
  }
  assertEquals(findLiveSubscription({ ...base, rows: [{ status: "active", current_period_end: past, stripe_subscription_id: "s" }] }), null);
});

Deno.test("a subscription Stripe has but the table does not yet (webhook still pending) blocks", () => {
  const sub = { id: "sub_new", status: "active", metadata: { course_id: COURSE }, items: { data: [{ current_period_end: Math.floor((NOW + 86400_000) / 1000) }] } };
  assertEquals(findLiveSubscription({ ...base, stripeSubscriptions: [sub] }), { source: "stripe", id: "sub_new" });
});

Deno.test("Stripe subscription for another course, or a cancelled one, does not block", () => {
  const other = { id: "sub_x", status: "active", metadata: { course_id: "other" }, items: { data: [{ price: { id: "price_other" } }] } };
  const dead = { id: "sub_y", status: "canceled", metadata: { course_id: COURSE } };
  assertEquals(findLiveSubscription({ ...base, stripeSubscriptions: [other, dead] }), null);
});

Deno.test("a subscription with no metadata is recognised by the course's price id", () => {
  const sub = { id: "sub_old", status: "active", metadata: {}, items: { data: [{ price: { id: "price_y" } }] } };
  assertEquals(findLiveSubscription({ ...base, stripeSubscriptions: [sub] })?.id, "sub_old");
});

Deno.test("incomplete and unpaid Stripe subscriptions do not block", () => {
  for (const status of ["incomplete", "incomplete_expired", "unpaid", "paused"]) {
    assertEquals(findLiveSubscription({ ...base, stripeSubscriptions: [{ id: "s", status, metadata: { course_id: COURSE } }] }), null);
  }
});
