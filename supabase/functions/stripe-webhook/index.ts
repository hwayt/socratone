import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { handleRequest, type SubscriptionRow, type SubscriptionStore } from "./handlers.ts";

const log = (message: string, details?: Record<string, unknown>) =>
  console.log(`[STRIPE-WEBHOOK] ${message}${details ? ` - ${JSON.stringify(details)}` : ""}`);

serve(async (req) => {
  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!stripeKey || !webhookSecret) {
    log("Missing STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET");
    return new Response(JSON.stringify({ error: "Server misconfigured" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const db = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );

  const store: SubscriptionStore = {
    async findBySubscriptionId(subscriptionId) {
      const { data, error } = await db
        .from("user_subscriptions")
        .select("*")
        .eq("stripe_subscription_id", subscriptionId)
        .maybeSingle();
      if (error) throw new Error(`Lookup failed: ${error.message}`);
      return data as SubscriptionRow | null;
    },
    async findByUserAndCourse(userId, courseId) {
      const { data, error } = await db
        .from("user_subscriptions")
        .select("*")
        .eq("user_id", userId)
        .eq("course_id", courseId)
        .maybeSingle();
      if (error) throw new Error(`Lookup failed: ${error.message}`);
      return data as SubscriptionRow | null;
    },
    async upsert(row) {
      const { error } = await db.from("user_subscriptions").upsert(row, { onConflict: "user_id,course_id" });
      if (error) throw new Error(`Upsert failed: ${error.message}`);
    },
    async enroll(userId, courseId) {
      const { error } = await db.from("course_enrollments").upsert(
        { user_id: userId, course_id: courseId, status: "active" },
        { onConflict: "user_id,course_id" },
      );
      if (error) throw new Error(`Enrol failed: ${error.message}`);
    },
    async userExists(userId) {
      const { data, error } = await db.rpc("auth_user_exists", { p_user_id: userId });
      if (error) throw new Error(`Account lookup failed: ${error.message}`);
      return data === true;
    },
    async findUserIdByEmail(email) {
      const { data, error } = await db.rpc("find_user_id_by_email", { p_email: email });
      if (error) throw new Error(`Account lookup failed: ${error.message}`);
      return (data as string | null) ?? null;
    },
    async claimOrphan(rowId, oldUserId, newUserId) {
      const { data, error } = await db.rpc("claim_orphan_subscription", {
        p_row_id: rowId, p_old_user_id: oldUserId, p_new_user_id: newUserId,
      });
      if (error) throw new Error(`Claim failed: ${error.message}`);
      return data as string;
    },
    async recordEvent(event) {
      // A redelivered event has the same id: keep the first row
      const { error } = await db.from("subscription_events").upsert(event, {
        onConflict: "stripe_event_id",
        ignoreDuplicates: true,
      });
      if (error) throw new Error(`Event log failed: ${error.message}`);
    },
  };

  const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
  return await handleRequest({ stripe, store, webhookSecret, log }, req);
});
