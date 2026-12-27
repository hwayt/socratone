import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const logStep = (step: string, details?: any) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[VERIFY-CHECKOUT] ${step}${detailsStr}`);
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } }
  );

  try {
    logStep("Function started");

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");

    const { sessionId } = await req.json();
    if (!sessionId) throw new Error("Session ID is required");
    logStep("Verifying session", { sessionId });

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

    // Retrieve the checkout session first - use Stripe metadata as source of truth
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['subscription', 'payment_intent.latest_charge'],
    });
    logStep("Session retrieved", { 
      mode: session.mode, 
      status: session.status,
      paymentStatus: session.payment_status,
      customerEmail: session.customer_email || session.customer_details?.email
    });

    // Get user info from Stripe session metadata (authoritative source)
    const sessionUserId = session.metadata?.user_id;
    const sessionCourseId = session.metadata?.course_id;
    
    if (!sessionUserId) {
      throw new Error("No user ID in session metadata");
    }
    
    if (!sessionCourseId) {
      throw new Error("No course ID in session metadata");
    }
    
    logStep("Session metadata validated", { sessionUserId, sessionCourseId });

    // The caller must be the user who started this checkout. Session ids leak easily
    // (browser history, referrers), so possession of one is not proof of identity.
    const authHeader = req.headers.get("Authorization");
    const bearer = authHeader?.replace("Bearer ", "");
    const { data: userData, error: userError } = bearer
      ? await supabaseClient.auth.getUser(bearer)
      : { data: { user: null }, error: new Error("No authorization header") };
    if (userError || !userData.user) {
      logStep("Rejected: no valid user", { error: userError?.message });
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      });
    }
    if (userData.user.id !== sessionUserId) {
      logStep("Rejected: JWT user doesn't match session owner", {
        jwtUserId: userData.user.id,
        sessionUserId,
      });
      return new Response(JSON.stringify({ error: "This checkout session belongs to another user" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 403,
      });
    }

    // Check if payment was successful
    // A 100% discount completes with no_payment_required rather than paid
    if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') {
      logStep("Payment not completed", { paymentStatus: session.payment_status });
      return new Response(JSON.stringify({ 
        success: false, 
        error: "Payment not completed" 
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    const stripeCustomerId = typeof session.customer === 'string' 
      ? session.customer 
      : session.customer?.id;

    let subscriptionData: any = {
      user_id: sessionUserId,
      course_id: sessionCourseId,
      stripe_customer_id: stripeCustomerId,
      status: 'active',
    };

    // Get the plan_id from session metadata if available
    const planId = session.metadata?.plan_id;
    if (planId) {
      subscriptionData.plan_id = planId;
    }

    if (session.mode === 'subscription' && session.subscription) {
      // Recurring subscription
      const subscription = typeof session.subscription === 'string'
        ? await stripe.subscriptions.retrieve(session.subscription)
        : session.subscription;

      // Reloading an old success URL must not restore access after a cancellation or refund
      if (subscription.status !== 'active' && subscription.status !== 'trialing') {
        logStep("Subscription no longer active", { status: subscription.status });
        return new Response(JSON.stringify({ success: false, error: "This subscription is no longer active" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        });
      }

      subscriptionData.status = subscription.status;
      subscriptionData.stripe_subscription_id = subscription.id;
      // On the Basil API version the period moved from the subscription to its items
      // deno-lint-ignore no-explicit-any
      const sub: any = subscription;
      const periodStart = sub.current_period_start ?? sub.items?.data?.[0]?.current_period_start;
      const periodEnd = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
      if (!periodStart || !periodEnd) {
        throw new Error("Stripe subscription has no billing period");
      }
      subscriptionData.current_period_start = new Date(periodStart * 1000).toISOString();
      subscriptionData.current_period_end = new Date(periodEnd * 1000).toISOString();
      subscriptionData.cancel_at_period_end = subscription.cancel_at_period_end;
      
      // Store the actual price charged from the subscription
      const subscriptionItem = subscription.items?.data?.[0];
      if (subscriptionItem?.price) {
        subscriptionData.price_cents = subscriptionItem.price.unit_amount;
        subscriptionData.billing_interval = subscriptionItem.price.recurring?.interval || 'month';
      }
      
      logStep("Subscription mode - recording subscription", { 
        subscriptionId: subscription.id,
        priceCents: subscriptionData.price_cents,
        billingInterval: subscriptionData.billing_interval
      });
    } else if (session.mode === 'payment') {
      // Reloading an old success URL must not restore access after a refund or dispute
      const paymentIntent = session.payment_intent as Stripe.PaymentIntent | string | null;
      const paymentIntentId = typeof paymentIntent === 'string' ? paymentIntent : paymentIntent?.id;
      const latestCharge = typeof paymentIntent === 'string' ? null : paymentIntent?.latest_charge;
      if (latestCharge && typeof latestCharge !== 'string' && (latestCharge.refunded || latestCharge.disputed)) {
        logStep("Payment refunded or disputed", { paymentIntentId });
        return new Response(JSON.stringify({ success: false, error: "This payment has been refunded or disputed" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        });
      }

      // One-time payment - grant access for 1 year
      // Anchor to when the session was created, not "now", so replaying the success URL
      // returns the same dates instead of granting another year each time.
      const now = new Date(session.created * 1000);
      const oneYearLater = new Date(now);
      oneYearLater.setFullYear(oneYearLater.getFullYear() + 1);
      
      // A 100% discount has no payment intent
      subscriptionData.stripe_subscription_id = `payment_${paymentIntentId ?? session.id}`;
      subscriptionData.current_period_start = now.toISOString();
      subscriptionData.current_period_end = oneYearLater.toISOString();
      subscriptionData.cancel_at_period_end = true; // One-time, won't auto-renew
      subscriptionData.billing_interval = 'year';
      
      // Store the actual amount paid from the session
      if (session.amount_total) {
        subscriptionData.price_cents = session.amount_total;
      }
      
      logStep("Payment mode - granting 1 year access", { 
        paymentIntentId,
        accessUntil: oneYearLater.toISOString(),
        priceCents: subscriptionData.price_cents
      });
    }

    // Upsert the subscription record
    const { error: upsertError } = await supabaseClient
      .from('user_subscriptions')
      .upsert(subscriptionData, {
        onConflict: 'user_id,course_id'
      });

    if (upsertError) {
      logStep("Error upserting subscription", { error: upsertError.message });
      throw new Error(`Failed to save subscription: ${upsertError.message}`);
    }

    logStep("Subscription saved successfully", { courseId: sessionCourseId });

    // Subscription history (grant item 12). One row per checkout session however often the success
    // page is reloaded. Reporting only: a failure is logged and the purchase still succeeds.
    try {
      const { error: eventError } = await supabaseClient
        .from('subscription_events')
        .upsert({
          stripe_event_id: `checkout_verified:${session.id}`,
          source: 'verify_checkout',
          event_type: 'checkout_verified',
          stripe_object_id: session.id,
          user_id: sessionUserId,
          course_id: sessionCourseId,
          status: subscriptionData.status,
          event_created_at: new Date(session.created * 1000).toISOString(),
        }, { onConflict: 'stripe_event_id', ignoreDuplicates: true });
      if (eventError) logStep("Error recording subscription event", { error: eventError.message });
    } catch (eventError) {
      logStep("Error recording subscription event", { error: String(eventError) });
    }

    // Paying enrols the student, so the course shows on their dashboard. Access doesn't depend on
    // this, so a failure is logged rather than reported as a failed payment.
    const { error: enrollError } = await supabaseClient
      .from('course_enrollments')
      .upsert(
        { user_id: sessionUserId, course_id: sessionCourseId, status: 'active' },
        { onConflict: 'user_id,course_id' }
      );
    if (enrollError) {
      logStep("Error enrolling after purchase", { error: enrollError.message });
    }

    return new Response(JSON.stringify({ 
      success: true,
      courseId: sessionCourseId,
      accessUntil: subscriptionData.current_period_end,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR", { message: errorMessage });
    return new Response(JSON.stringify({ error: errorMessage }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
