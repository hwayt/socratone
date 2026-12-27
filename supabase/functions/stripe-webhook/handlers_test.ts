// Run with: deno test --no-lock --allow-env supabase/functions/stripe-webhook/handlers_test.ts
// Signatures are computed here with HMAC-SHA256, independently of the Stripe library that verifies them.
import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { handleRequest, type SubscriptionEvent, type SubscriptionRow, type SubscriptionStore } from "./handlers.ts";

const SECRET = "whsec_test_secret";
const USER = "11111111-1111-1111-1111-111111111111";
const COURSE = "22222222-2222-2222-2222-222222222222";
const META = { user_id: USER, course_id: COURSE, plan_id: "plan_1" };
const FUTURE = Math.floor(Date.now() / 1000) + 30 * 86400;
const NOW = Math.floor(Date.now() / 1000);

class MemoryStore implements SubscriptionStore {
  rows = new Map<string, SubscriptionRow>();
  writes = 0;
  enrolled: string[] = [];
  // deno-lint-ignore require-await
  async enroll(userId: string, courseId: string) {
    this.enrolled.push(`${userId}|${courseId}`);
  }
  // deno-lint-ignore require-await
  async findBySubscriptionId(id: string) {
    return [...this.rows.values()].find((r) => r.stripe_subscription_id === id) ?? null;
  }
  // deno-lint-ignore require-await
  async findByUserAndCourse(u: string, c: string) {
    return this.rows.get(`${u}|${c}`) ?? null;
  }
  // deno-lint-ignore require-await
  async upsert(row: SubscriptionRow) {
    this.writes++;
    const key = `${row.user_id}|${row.course_id}`;
    this.rows.set(key, { ...this.rows.get(key), ...row });
  }
  get row() {
    return this.rows.get(`${USER}|${COURSE}`);
  }
  // Like the table's UNIQUE(stripe_event_id) with ON CONFLICT DO NOTHING
  events = new Map<string, SubscriptionEvent>();
  failEvents = false;
  // deno-lint-ignore require-await
  async recordEvent(e: SubscriptionEvent) {
    if (this.failEvents) throw new Error("event table is down");
    if (!this.events.has(e.stripe_event_id)) this.events.set(e.stripe_event_id, e);
  }
}

// deno-lint-ignore no-explicit-any
type Obj = any;

function world() {
  const state = {
    subscriptions: {} as Record<string, Obj>,
    sessions: {} as Record<string, Obj>,
    invoices: {} as Record<string, Obj>,
    charges: {} as Record<string, Obj>,
    paymentIntents: {} as Record<string, Obj>,
    disputes: {} as Record<string, Obj>,
    invoicePayments: {} as Record<string, Obj>,
    cancels: [] as string[],
    failNextRetrieve: false,
  };
  const real = new Stripe("sk_test_unused", { apiVersion: "2025-08-27.basil" });
  const stripe = {
    webhooks: real.webhooks,
    subscriptions: {
      // deno-lint-ignore require-await
      retrieve: async (id: string) => {
        if (state.failNextRetrieve) {
          state.failNextRetrieve = false;
          throw new Error("Stripe is down");
        }
        return state.subscriptions[id];
      },
      // deno-lint-ignore require-await
      cancel: async (id: string) => {
        state.cancels.push(id);
        state.subscriptions[id].status = "canceled";
        return state.subscriptions[id];
      },
    },
    // deno-lint-ignore require-await
    checkout: { sessions: { retrieve: async (id: string) => state.sessions[id] } },
    // deno-lint-ignore require-await
    invoices: { retrieve: async (id: string) => state.invoices[id] },
    // deno-lint-ignore require-await
    charges: { retrieve: async (id: string) => state.charges[id] },
    // deno-lint-ignore require-await
    disputes: { retrieve: async (id: string) => state.disputes[id] },
    paymentIntents: {
      // deno-lint-ignore require-await
      retrieve: async (id: string, opts?: { expand?: string[] }) => {
        const pi = { ...state.paymentIntents[id] };
        if (opts?.expand?.includes("latest_charge")) pi.latest_charge = state.charges[pi.latest_charge];
        return pi;
      },
    },
    invoicePayments: {
      // deno-lint-ignore require-await
      list: async (p: Obj) => ({
        data: state.invoicePayments[p.payment.payment_intent] ? [{ invoice: state.invoicePayments[p.payment.payment_intent] }] : [],
      }),
    },
  } as unknown as Stripe;
  const store = new MemoryStore();
  return { state, stripe, store, deps: { stripe, store, webhookSecret: SECRET } };
}

async function sign(payload: string, secret = SECRET, t = Math.floor(Date.now() / 1000)) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`));
  return `t=${t},v1=${[...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

let eventCounter = 0;
async function deliver(w: ReturnType<typeof world>, type: string, id: string) {
  const payload = JSON.stringify({ id: `evt_${++eventCounter}`, object: "event", type, data: { object: { id } } });
  const req = new Request("http://x/", { method: "POST", headers: { "stripe-signature": await sign(payload) }, body: payload });
  return (await handleRequest(w.deps, req)).status;
}

function addSubscription(w: ReturnType<typeof world>, id: string, status = "active", end = FUTURE) {
  w.state.subscriptions[id] = {
    id,
    status,
    customer: "cus_1",
    cancel_at_period_end: false,
    metadata: META,
    items: { data: [{ current_period_start: NOW, current_period_end: end, price: { unit_amount: 500, recurring: { interval: "month" } } }] },
  };
}

function addSubscriptionCharge(w: ReturnType<typeof world>, sub: string, charge = "ch_s", pi = "pi_s", invoice = "in_s") {
  w.state.charges[charge] = { id: charge, payment_intent: pi, refunded: true, disputed: false };
  w.state.paymentIntents[pi] = { id: pi, metadata: {}, latest_charge: charge };
  w.state.invoicePayments[pi] = invoice;
  w.state.invoices[invoice] = { id: invoice, status: "paid", parent: { subscription_details: { subscription: sub } } };
}

function addOneTime(w: ReturnType<typeof world>, session = "cs_p", pi = "pi_p", charge = "ch_p", refunded = false) {
  w.state.sessions[session] = { id: session, mode: "payment", payment_status: "paid", metadata: META, customer: "cus_1", created: NOW, amount_total: 9000, payment_intent: pi };
  w.state.paymentIntents[pi] = { id: pi, metadata: META, latest_charge: charge };
  w.state.charges[charge] = { id: charge, payment_intent: pi, refunded, disputed: false };
}

Deno.test("signature: rejects missing, wrong-secret and tampered requests, and writes nothing", async () => {
  const w = world();
  addOneTime(w);
  const payload = JSON.stringify({ id: "evt_a", object: "event", type: "checkout.session.completed", data: { object: { id: "cs_p" } } });

  const missing = await handleRequest(w.deps, new Request("http://x/", { method: "POST", body: payload }));
  assertEquals(missing.status, 400);

  const wrong = await handleRequest(w.deps, new Request("http://x/", { method: "POST", headers: { "stripe-signature": await sign(payload, "whsec_other") }, body: payload }));
  assertEquals(wrong.status, 400);

  const tampered = await handleRequest(w.deps, new Request("http://x/", { method: "POST", headers: { "stripe-signature": await sign(payload) }, body: payload.replace("cs_p", "cs_x") }));
  assertEquals(tampered.status, 400);

  const stale = await handleRequest(w.deps, new Request("http://x/", { method: "POST", headers: { "stripe-signature": await sign(payload, SECRET, NOW - 3600) }, body: payload }));
  assertEquals(stale.status, 400);

  const get = await handleRequest(w.deps, new Request("http://x/", { method: "GET" }));
  assertEquals(get.status, 405);
  assertEquals(w.store.writes, 0);
});

Deno.test("checkout.session.completed: subscription grants access, and a duplicate changes nothing", async () => {
  const w = world();
  addSubscription(w, "sub_1");
  w.state.sessions.cs_s = { id: "cs_s", mode: "subscription", payment_status: "paid", metadata: META, subscription: "sub_1" };
  assertEquals(await deliver(w, "checkout.session.completed", "cs_s"), 200);
  const first = structuredClone(w.store.row);
  assertEquals(first?.status, "active");
  assertEquals(first?.stripe_subscription_id, "sub_1");
  assertEquals(first?.plan_id, "plan_1");
  assertEquals(await deliver(w, "checkout.session.completed", "cs_s"), 200);
  assertEquals(w.store.row, first);
  assertEquals(w.store.rows.size, 1);
});

Deno.test("checkout.session.completed: one-time purchase uses the real payment id and fixed dates", async () => {
  const w = world();
  addOneTime(w);
  assertEquals(await deliver(w, "checkout.session.completed", "cs_p"), 200);
  const first = structuredClone(w.store.row);
  assertEquals(first?.status, "active");
  assertEquals(first?.stripe_subscription_id, "payment_pi_p");
  assertEquals(first?.current_period_start, new Date(NOW * 1000).toISOString());
  await deliver(w, "checkout.session.completed", "cs_p");
  assertEquals(w.store.row, first);
});

Deno.test("checkout.session.completed: unpaid session and unrelated sessions grant nothing", async () => {
  const w = world();
  w.state.sessions.cs_u = { id: "cs_u", mode: "payment", payment_status: "unpaid", metadata: META };
  w.state.sessions.cs_o = { id: "cs_o", mode: "payment", payment_status: "paid", metadata: {} };
  assertEquals(await deliver(w, "checkout.session.completed", "cs_u"), 200);
  assertEquals(await deliver(w, "checkout.session.completed", "cs_o"), 200);
  assertEquals(w.store.writes, 0);
});

Deno.test("checkout.session.completed: 100% discount with no payment intent still grants", async () => {
  const w = world();
  w.state.sessions.cs_f = { id: "cs_f", mode: "payment", payment_status: "no_payment_required", metadata: META, customer: "cus_1", created: NOW, amount_total: 0, payment_intent: null };
  assertEquals(await deliver(w, "checkout.session.completed", "cs_f"), 200);
  assertEquals(w.store.row?.status, "active");
  assertEquals(w.store.row?.stripe_subscription_id, "payment_cs_f");
});

Deno.test("out of order: a late completed event cannot re-grant a refunded one-time purchase", async () => {
  const w = world();
  addOneTime(w, "cs_p", "pi_p", "ch_p", true);
  assertEquals(await deliver(w, "checkout.session.completed", "cs_p"), 200);
  assertEquals(w.store.row, undefined);
  assertEquals(w.store.enrolled, []);
});

Deno.test("enrolment: checkout enrols for one-time, subscription and 100% discount purchases", async () => {
  const one = world();
  addOneTime(one);
  await deliver(one, "checkout.session.completed", "cs_p");
  assertEquals(one.store.enrolled, [`${USER}|${COURSE}`]);

  const sub = world();
  addSubscription(sub, "sub_1");
  sub.state.sessions.cs_s = { id: "cs_s", mode: "subscription", payment_status: "no_payment_required", metadata: META, subscription: "sub_1" };
  await deliver(sub, "checkout.session.completed", "cs_s");
  assertEquals(sub.store.enrolled, [`${USER}|${COURSE}`]);

  const free = world();
  free.state.sessions.cs_f = { id: "cs_f", mode: "payment", payment_status: "no_payment_required", metadata: META, customer: "cus_1", created: NOW, amount_total: 0, payment_intent: null };
  await deliver(free, "checkout.session.completed", "cs_f");
  assertEquals(free.store.enrolled, [`${USER}|${COURSE}`]);
});

Deno.test("enrolment: unpaid checkouts and later subscription updates do not enrol", async () => {
  const w = world();
  w.state.sessions.cs_u = { id: "cs_u", mode: "payment", payment_status: "unpaid", metadata: META };
  await deliver(w, "checkout.session.completed", "cs_u");
  addSubscription(w, "sub_1");
  await deliver(w, "customer.subscription.updated", "sub_1");
  assertEquals(w.store.enrolled, []);
});

Deno.test("customer.subscription.updated: tracks status and cancel_at_period_end, keeping access until the end", async () => {
  const w = world();
  addSubscription(w, "sub_1");
  await deliver(w, "customer.subscription.updated", "sub_1");
  assertEquals(w.store.row?.status, "active");
  w.state.subscriptions.sub_1.cancel_at_period_end = true;
  await deliver(w, "customer.subscription.updated", "sub_1");
  assertEquals(w.store.row?.status, "active");
  assertEquals(w.store.row?.cancel_at_period_end, true);
  w.state.subscriptions.sub_1.status = "past_due";
  await deliver(w, "customer.subscription.updated", "sub_1");
  assertEquals(w.store.row?.status, "past_due");
  w.state.subscriptions.sub_1.status = "active";
  await deliver(w, "customer.subscription.updated", "sub_1");
  assertEquals(w.store.row?.status, "active");
});

Deno.test("customer.subscription.updated: an event that arrives late reports current state, not the old one", async () => {
  const w = world();
  addSubscription(w, "sub_1", "canceled");
  w.store.rows.set(`${USER}|${COURSE}`, { user_id: USER, course_id: COURSE, stripe_subscription_id: "sub_1", status: "active", current_period_end: new Date(FUTURE * 1000).toISOString() });
  await deliver(w, "customer.subscription.updated", "sub_1");
  assertEquals(w.store.row?.status, "cancelled");
});

Deno.test("customer.subscription.deleted: revokes, twice is harmless", async () => {
  const w = world();
  addSubscription(w, "sub_1");
  await deliver(w, "customer.subscription.updated", "sub_1");
  w.state.subscriptions.sub_1.status = "canceled";
  assertEquals(await deliver(w, "customer.subscription.deleted", "sub_1"), 200);
  assertEquals(w.store.row?.status, "cancelled");
  const first = structuredClone(w.store.row);
  await deliver(w, "customer.subscription.deleted", "sub_1");
  assertEquals(w.store.row, first);
});

Deno.test("customer.subscription.deleted: an old subscription cannot revoke a newer one", async () => {
  const w = world();
  addSubscription(w, "sub_new");
  await deliver(w, "customer.subscription.updated", "sub_new");
  addSubscription(w, "sub_old", "canceled", NOW - 100);
  assertEquals(await deliver(w, "customer.subscription.deleted", "sub_old"), 200);
  assertEquals(w.store.row?.status, "active");
  assertEquals(w.store.row?.stripe_subscription_id, "sub_new");
});

Deno.test("customer.subscription.*: subscriptions without course metadata are ignored", async () => {
  const w = world();
  addSubscription(w, "sub_other");
  w.state.subscriptions.sub_other.metadata = {};
  assertEquals(await deliver(w, "customer.subscription.updated", "sub_other"), 200);
  assertEquals(w.store.writes, 0);
});

Deno.test("invoice.payment_failed: marks past due, and a later retry after payment does not", async () => {
  const w = world();
  addSubscription(w, "sub_1", "past_due");
  w.store.rows.set(`${USER}|${COURSE}`, { user_id: USER, course_id: COURSE, stripe_subscription_id: "sub_1", status: "active" });
  w.state.invoices.in_1 = { id: "in_1", status: "open", parent: { subscription_details: { subscription: "sub_1" } } };
  assertEquals(await deliver(w, "invoice.payment_failed", "in_1"), 200);
  assertEquals(w.store.row?.status, "past_due");
  assertEquals(await deliver(w, "invoice.payment_failed", "in_1"), 200);
  assertEquals(w.store.row?.status, "past_due");

  w.state.subscriptions.sub_1.status = "active";
  await deliver(w, "customer.subscription.updated", "sub_1");
  w.state.invoices.in_1.status = "paid";
  await deliver(w, "invoice.payment_failed", "in_1");
  assertEquals(w.store.row?.status, "active");
});

Deno.test("customer.subscription.updated: unpaid and paused are stored as expired, not past_due", async () => {
  for (const status of ["unpaid", "paused"]) {
    const w = world();
    addSubscription(w, "sub_1");
    await deliver(w, "customer.subscription.updated", "sub_1");
    w.state.subscriptions.sub_1.status = status;
    assertEquals(await deliver(w, "customer.subscription.updated", "sub_1"), 200);
    assertEquals(w.store.row?.status, "expired");
  }
});

Deno.test("invoice.payment_failed: once Stripe has given up, the row is expired", async () => {
  const w = world();
  addSubscription(w, "sub_1", "unpaid");
  w.store.rows.set(`${USER}|${COURSE}`, { user_id: USER, course_id: COURSE, stripe_subscription_id: "sub_1", status: "past_due" });
  w.state.invoices.in_1 = { id: "in_1", status: "open", parent: { subscription_details: { subscription: "sub_1" } } };
  assertEquals(await deliver(w, "invoice.payment_failed", "in_1"), 200);
  assertEquals(w.store.row?.status, "expired");
});

Deno.test("invoice.payment_failed: a failed first payment creates no row", async () => {
  const w = world();
  addSubscription(w, "sub_1", "incomplete");
  w.state.invoices.in_1 = { id: "in_1", status: "open", parent: { subscription_details: { subscription: "sub_1" } } };
  assertEquals(await deliver(w, "invoice.payment_failed", "in_1"), 200);
  assertEquals(w.store.writes, 0);
});

Deno.test("charge.refunded: full refund of a subscription revokes and cancels once in Stripe", async () => {
  const w = world();
  addSubscription(w, "sub_1");
  await deliver(w, "customer.subscription.updated", "sub_1");
  addSubscriptionCharge(w, "sub_1");
  assertEquals(await deliver(w, "charge.refunded", "ch_s"), 200);
  assertEquals(w.store.row?.status, "cancelled");
  assertEquals(w.state.cancels, ["sub_1"]);
  assertEquals(await deliver(w, "charge.refunded", "ch_s"), 200);
  assertEquals(w.state.cancels, ["sub_1"]);
  assertEquals(w.store.row?.status, "cancelled");
});

Deno.test("charge.refunded: full refund of a one-time purchase revokes, partial does not", async () => {
  const w = world();
  addOneTime(w);
  await deliver(w, "checkout.session.completed", "cs_p");
  assertEquals(await deliver(w, "charge.refunded", "ch_p"), 200);
  assertEquals(w.store.row?.status, "active");
  w.state.charges.ch_p.refunded = true;
  assertEquals(await deliver(w, "charge.refunded", "ch_p"), 200);
  assertEquals(w.store.row?.status, "cancelled");
  await deliver(w, "charge.refunded", "ch_p");
  assertEquals(w.store.row?.status, "cancelled");
});

Deno.test("charge.refunded: works on rows stored with the legacy garbage id", async () => {
  const w = world();
  addOneTime(w, "cs_p", "pi_p", "ch_p", true);
  w.store.rows.set(`${USER}|${COURSE}`, { user_id: USER, course_id: COURSE, stripe_subscription_id: "payment_[object Object]", status: "active" });
  await deliver(w, "charge.refunded", "ch_p");
  assertEquals(w.store.row?.status, "cancelled");
});

Deno.test("charge.refunded: replaying an old refund cannot revoke a later re-purchase", async () => {
  const w = world();
  addOneTime(w, "cs_old", "pi_old", "ch_old", true);
  addOneTime(w, "cs_new", "pi_new", "ch_new");
  await deliver(w, "checkout.session.completed", "cs_new");
  assertEquals(w.store.row?.stripe_subscription_id, "payment_pi_new");
  await deliver(w, "charge.refunded", "ch_old");
  assertEquals(w.store.row?.status, "active");
});

Deno.test("charge.refunded: a charge unrelated to any course touches nothing", async () => {
  const w = world();
  w.state.charges.ch_x = { id: "ch_x", payment_intent: "pi_x", refunded: true };
  w.state.paymentIntents.pi_x = { id: "pi_x", metadata: {} };
  assertEquals(await deliver(w, "charge.refunded", "ch_x"), 200);
  assertEquals(w.store.writes, 0);
  assertEquals(w.state.cancels, []);
});

Deno.test("charge.dispute.created: revokes both purchase types, and a resolved dispute does not", async () => {
  const w = world();
  addOneTime(w);
  await deliver(w, "checkout.session.completed", "cs_p");
  w.state.disputes.dp_won = { id: "dp_won", charge: "ch_p", status: "won" };
  await deliver(w, "charge.dispute.created", "dp_won");
  assertEquals(w.store.row?.status, "active");
  w.state.disputes.dp_1 = { id: "dp_1", charge: "ch_p", status: "needs_response" };
  assertEquals(await deliver(w, "charge.dispute.created", "dp_1"), 200);
  assertEquals(w.store.row?.status, "cancelled");

  const s = world();
  addSubscription(s, "sub_1");
  await deliver(s, "customer.subscription.updated", "sub_1");
  addSubscriptionCharge(s, "sub_1");
  s.state.charges.ch_s.refunded = false;
  s.state.disputes.dp_2 = { id: "dp_2", charge: "ch_s", status: "needs_response" };
  assertEquals(await deliver(s, "charge.dispute.created", "dp_2"), 200);
  assertEquals(s.store.row?.status, "cancelled");
  assertEquals(s.state.cancels, ["sub_1"]);
  await deliver(s, "charge.dispute.created", "dp_2");
  assertEquals(s.state.cancels, ["sub_1"]);
});

Deno.test("failures return 500 so Stripe retries, and the retry succeeds", async () => {
  const w = world();
  addSubscription(w, "sub_1");
  w.state.failNextRetrieve = true;
  assertEquals(await deliver(w, "customer.subscription.updated", "sub_1"), 500);
  assertEquals(w.store.writes, 0);
  assertEquals(await deliver(w, "customer.subscription.updated", "sub_1"), 200);
  assertEquals(w.store.row?.status, "active");
});

Deno.test("other event types are acknowledged and ignored", async () => {
  const w = world();
  assertEquals(await deliver(w, "customer.created", "cus_1"), 200);
  assertEquals(w.store.writes, 0);
  assertEquals(w.store.events.size, 0);
});

// Grant item 12: subscription event log
async function deliverWithId(w: ReturnType<typeof world>, eventId: string, type: string, id: string) {
  const payload = JSON.stringify({ id: eventId, object: "event", type, created: NOW, data: { object: { id } } });
  const req = new Request("http://x/", { method: "POST", headers: { "stripe-signature": await sign(payload) }, body: payload });
  return (await handleRequest(w.deps, req)).status;
}

Deno.test("event log: a redelivered event is recorded once, with what it changed", async () => {
  const w = world();
  addSubscription(w, "sub_1");
  assertEquals(await deliverWithId(w, "evt_dup", "customer.subscription.updated", "sub_1"), 200);
  assertEquals(await deliverWithId(w, "evt_dup", "customer.subscription.updated", "sub_1"), 200);
  assertEquals(w.store.events.size, 1);
  const e = w.store.events.get("evt_dup");
  assertEquals(e?.source, "stripe_webhook");
  assertEquals(e?.event_type, "customer.subscription.updated");
  assertEquals(e?.stripe_object_id, "sub_1");
  assertEquals([e?.user_id, e?.course_id, e?.status], [USER, COURSE, "active"]);
  assertEquals(e?.event_created_at, new Date(NOW * 1000).toISOString());
});

Deno.test("event log: each distinct event adds a row, so transitions are kept", async () => {
  const w = world();
  addSubscription(w, "sub_1", "trialing");
  await deliverWithId(w, "evt_1", "customer.subscription.updated", "sub_1");
  w.state.subscriptions.sub_1.status = "active";
  await deliverWithId(w, "evt_2", "customer.subscription.updated", "sub_1");
  w.state.subscriptions.sub_1.status = "canceled";
  await deliverWithId(w, "evt_3", "customer.subscription.deleted", "sub_1");
  assertEquals([...w.store.events.values()].map((e) => e.status), ["trialing", "active", "cancelled"]);
});

Deno.test("event log: a skipped event is recorded with no status", async () => {
  const w = world();
  w.state.sessions.cs_u = { id: "cs_u", mode: "payment", payment_status: "unpaid", metadata: META };
  assertEquals(await deliverWithId(w, "evt_unpaid", "checkout.session.completed", "cs_u"), 200);
  assertEquals(w.store.events.get("evt_unpaid")?.status, null);
  assertEquals(w.store.writes, 0);
});

Deno.test("event log: a logging failure still returns 200 and keeps the subscription change", async () => {
  const w = world();
  addSubscription(w, "sub_1");
  w.store.failEvents = true;
  assertEquals(await deliverWithId(w, "evt_x", "customer.subscription.updated", "sub_1"), 200);
  assertEquals(w.store.row?.status, "active");
  assertEquals(w.store.events.size, 0);
});

Deno.test("event log: a failed event is not recorded, and its retry is", async () => {
  const w = world();
  addSubscription(w, "sub_1");
  w.state.failNextRetrieve = true;
  assertEquals(await deliverWithId(w, "evt_r", "customer.subscription.updated", "sub_1"), 500);
  assertEquals(w.store.events.size, 0);
  assertEquals(await deliverWithId(w, "evt_r", "customer.subscription.updated", "sub_1"), 200);
  assertEquals(w.store.events.get("evt_r")?.status, "active");
});

// ---- Buyers from the old site: the metadata user_id has no account here ----
const ORPHAN = "99999999-9999-9999-9999-999999999999"; // the id in Stripe's metadata, unknown here
const REAL = "88888888-8888-8888-8888-888888888888"; // the account the buyer later creates here
const ORPHAN_META = { user_id: ORPHAN, course_id: COURSE, plan_id: "plan_1" };

class AccountStore extends MemoryStore {
  users = new Map<string, string>(); // id -> email
  claims: string[] = [];
  // deno-lint-ignore require-await
  override async upsert(row: SubscriptionRow) {
    await super.upsert({ id: `row_${row.stripe_subscription_id}`, ...row });
  }
  // deno-lint-ignore require-await
  async userExists(id: string) {
    return this.users.has(id);
  }
  // deno-lint-ignore require-await
  async findUserIdByEmail(email: string) {
    return [...this.users].find(([, e]) => e.toLowerCase() === email.toLowerCase())?.[0] ?? null;
  }
  // deno-lint-ignore require-await
  async claimOrphan(rowId: string, oldUser: string, newUser: string) {
    const entry = [...this.rows].find(([, r]) => r.id === rowId && r.user_id === oldUser);
    if (!entry) return "not_found";
    this.rows.delete(entry[0]);
    this.rows.set(`${newUser}|${entry[1].course_id}`, { ...entry[1], user_id: newUser });
    this.claims.push(rowId);
    return "claimed";
  }
}

function oldSiteWorld(opts: { accounts?: Record<string, string>; customerEmail?: string } = {}) {
  const w = world();
  const store = new AccountStore();
  for (const [id, email] of Object.entries(opts.accounts ?? {})) store.users.set(id, email);
  const logs: string[] = [];
  const retrieved: string[] = [];
  Object.assign(w.stripe, {
    customers: {
      // deno-lint-ignore require-await
      retrieve: async (id: string) => {
        retrieved.push(id);
        return { id, email: opts.customerEmail ?? "student@example.com" };
      },
    },
  });
  (w.deps as Obj).store = store;
  (w.deps as Obj).log = (m: string) => logs.push(m);
  addSubscription(w, "sub_old");
  w.state.subscriptions.sub_old.metadata = ORPHAN_META;
  w.state.sessions.cs_old = { id: "cs_old", mode: "subscription", payment_status: "paid", metadata: ORPHAN_META, subscription: "sub_old" };
  return { w, store, logs, retrieved };
}

Deno.test("old-site buyer, no account yet: row kept under the old id, no enrolment, no error, a warning", async () => {
  const { w, store, logs } = oldSiteWorld();
  assertEquals(await deliver(w, "checkout.session.completed", "cs_old"), 200);
  assertEquals(store.rows.get(`${ORPHAN}|${COURSE}`)?.stripe_subscription_id, "sub_old");
  assertEquals(store.enrolled, []);
  assertEquals(logs.some((l) => l.startsWith("WARNING: no account")), true);
});

Deno.test("old-site buyer who already has an account with that email: row goes to that account, who is enrolled", async () => {
  const { w, store } = oldSiteWorld({ accounts: { [REAL]: "Student@Example.com" } });
  assertEquals(await deliver(w, "checkout.session.completed", "cs_old"), 200);
  assertEquals(store.rows.get(`${REAL}|${COURSE}`)?.status, "active");
  assertEquals(store.rows.has(`${ORPHAN}|${COURSE}`), false);
  assertEquals(store.enrolled, [`${REAL}|${COURSE}`]);
});

Deno.test("a known metadata user is trusted: no customer lookup", async () => {
  const { w, store, retrieved } = oldSiteWorld({ accounts: { [ORPHAN]: "someone@example.com" } });
  assertEquals(await deliver(w, "checkout.session.completed", "cs_old"), 200);
  assertEquals(store.rows.has(`${ORPHAN}|${COURSE}`), true);
  assertEquals(retrieved, []);
});

Deno.test("a different customer email does not match another account", async () => {
  const { w, store } = oldSiteWorld({ accounts: { [REAL]: "someone.else@example.com" }, customerEmail: "student@example.com" });
  assertEquals(await deliver(w, "customer.subscription.updated", "sub_old"), 200);
  assertEquals(store.rows.has(`${REAL}|${COURSE}`), false);
  assertEquals(store.rows.has(`${ORPHAN}|${COURSE}`), true);
});

Deno.test("an orphaned row for this subscription is moved, not duplicated, once the buyer has an account", async () => {
  const { w, store } = oldSiteWorld();
  await deliver(w, "customer.subscription.updated", "sub_old"); // buyer has no account: orphan row
  assertEquals(store.rows.size, 1);
  store.users.set(REAL, "student@example.com"); // buyer signs up
  assertEquals(await deliver(w, "customer.subscription.updated", "sub_old"), 200);
  assertEquals(store.rows.size, 1);
  assertEquals(store.rows.get(`${REAL}|${COURSE}`)?.stripe_subscription_id, "sub_old");
  assertEquals(store.claims.length, 1);
});
