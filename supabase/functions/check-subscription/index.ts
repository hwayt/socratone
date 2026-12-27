import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { corsHeaders } from "../_shared/cors.ts";
import { claimOrphanSubscriptions, supabaseClaimStore, type StripeLike } from "../_shared/subscription-claim.ts";

const logStep = (step: string, details?: any) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CHECK-SUBSCRIPTION] ${step}${detailsStr}`);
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

    const unauthorized = () => new Response(JSON.stringify({ error: "Unauthorized" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 401,
    });

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return unauthorized();

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError || !userData?.user?.email) return unauthorized();

    const user = userData.user;
    logStep("User authenticated", { userId: user.id });

    const { courseId } = await req.json();
    // courseId is interpolated into a Stripe search query below, so it must be a plain UUID
    if (courseId != null && !/^[0-9a-f-]{36}$/i.test(String(courseId))) {
      return new Response(JSON.stringify({ error: "Invalid courseId" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }
    logStep("Checking subscription", { courseId });

    // First check if we have an existing database subscription for this user
    let dbSubscription = null;
    if (courseId) {
      const { data, error: dbError } = await supabaseClient
        .from('user_subscriptions')
        .select('*')
        .eq('user_id', user.id)
        .eq('course_id', courseId)
        // past_due keeps access until current_period_end while Stripe retries the payment
        .in('status', ['active', 'trialing', 'past_due']) // trialing rows used to miss this shortcut and cost 3-4 Stripe calls per page view
        .maybeSingle();
      
      if (dbError) {
        logStep("Database query error", { error: dbError.message });
      }
      
      dbSubscription = data;
      if (dbSubscription) {
        logStep("Found subscription in database", { 
          subscriptionId: dbSubscription.stripe_subscription_id,
          currentPeriodEnd: dbSubscription.current_period_end 
        });
        
        // Return the database subscription if it exists and is still valid
        if (dbSubscription.current_period_end && new Date(dbSubscription.current_period_end) > new Date()) {
          logStep("Returning valid database subscription");
          return new Response(JSON.stringify({
            subscribed: true,
            subscription: {
              id: dbSubscription.stripe_subscription_id || dbSubscription.id,
              status: dbSubscription.status,
              current_period_end: dbSubscription.current_period_end,
              cancel_at_period_end: dbSubscription.cancel_at_period_end,
            }
          }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200,
          });
        } else {
          logStep("Database subscription expired", { 
            currentPeriodEnd: dbSubscription.current_period_end 
          });
        }
      } else {
        logStep("No subscription found in database for this user/course");
      }
    }

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

    // Subscriptions bought on the old site are stored against a user id with no account here. If this user
    // paid there with this email, move them to this account (and fix the Stripe metadata). Never fails the
    // request, and does nothing once nothing is left to claim.
    const claimed = await claimOrphanSubscriptions(
      { stripe: stripe as unknown as StripeLike, store: supabaseClaimStore(supabaseClient), log: logStep },
      { id: user.id, email: user.email, emailConfirmed: !!user.email_confirmed_at },
    );
    if (claimed.length > 0) logStep("Claimed subscriptions from the old site", { count: claimed.length });

    // Find customer by email
    const customers = await stripe.customers.list({ email: user.email, limit: 1 });
    
    let customerId = customers.data.length > 0 ? customers.data[0].id : null;
    logStep("Customer lookup by email", { found: !!customerId, customerId });

    // Get all subscriptions that can give access
    let allSubscriptions: Stripe.Subscription[] = [];

    if (customerId) {
      const [activeResp, trialingResp, pastDueResp] = await Promise.all([
        stripe.subscriptions.list({ customer: customerId, status: "active", limit: 100 }),
        stripe.subscriptions.list({ customer: customerId, status: "trialing", limit: 100 }),
        stripe.subscriptions.list({ customer: customerId, status: "past_due", limit: 100 }),
      ]);
      allSubscriptions = [...activeResp.data, ...trialingResp.data, ...pastDueResp.data];
      logStep("Found subscriptions by customer", { count: allSubscriptions.length });
    }

    // ALSO search for subscriptions by user_id in metadata (fixes orphaned subscriptions)
    // This catches subscriptions where the Stripe customer email doesn't match
    if (courseId) {
      try {
        const searchResult = await stripe.subscriptions.search({
          query: `metadata['user_id']:'${user.id}' AND metadata['course_id']:'${courseId}'`,
          limit: 10,
        });

        // Add any subscriptions found by metadata that aren't already in our list
        for (const sub of searchResult.data) {
          if ((sub.status === 'active' || sub.status === 'past_due') && !allSubscriptions.find(s => s.id === sub.id)) {
            allSubscriptions.push(sub);
            logStep("Found subscription by user_id metadata", { subscriptionId: sub.id });
          }
        }
      } catch (searchErr) {
        // Search API might not be available or might fail - continue with what we have
        logStep("Subscription search by metadata failed (non-critical)", { error: String(searchErr) });
      }
    }

    // past_due only gives access until the end of the current period
    allSubscriptions = allSubscriptions.filter((sub) => {
      if (sub.status !== 'past_due') return true;
      const endUnix = (sub as any).current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null;
      return !!endUnix && endUnix * 1000 > Date.now();
    });

    // If courseId provided, check for that specific course
    if (courseId) {
      const courseSubscription = allSubscriptions.find((sub) => {
        // Check subscription metadata
        if (sub.metadata?.course_id === courseId) return true;
        // Check price/plan metadata
        const items = (sub.items?.data ?? []) as any[];
        return items.some((item: any) => {
          const priceMeta = item?.price?.metadata;
          const planMeta = item?.plan?.metadata;
          return priceMeta?.course_id === courseId || planMeta?.course_id === courseId;
        });
      });

      if (courseSubscription) {
        const endUnix =
          (courseSubscription as any).current_period_end ??
          courseSubscription.items?.data?.[0]?.current_period_end ??
          null;
        const startUnix =
          (courseSubscription as any).current_period_start ??
          courseSubscription.items?.data?.[0]?.current_period_start ??
          null;

        const subscriptionEnd = endUnix ? new Date(endUnix * 1000).toISOString() : null;
        const subscriptionStart = startUnix ? new Date(startUnix * 1000).toISOString() : null;
        const stripeCustomerId = typeof courseSubscription.customer === 'string' 
          ? courseSubscription.customer 
          : courseSubscription.customer?.id;

        logStep("Found course subscription", {
          subscriptionId: courseSubscription.id,
          endDate: subscriptionEnd,
          matchedBy: courseSubscription.metadata?.course_id === courseId ? "subscription.metadata" : "price.metadata",
        });

        // Get the price info from the subscription
        const subscriptionItem = courseSubscription.items?.data?.[0];
        const priceCents = subscriptionItem?.price?.unit_amount || null;
        const billingInterval = subscriptionItem?.price?.recurring?.interval || 'month';

        // Update or create subscription record in database
        await supabaseClient.from('user_subscriptions').upsert({
          user_id: user.id,
          course_id: courseId,
          stripe_subscription_id: courseSubscription.id,
          stripe_customer_id: stripeCustomerId,
          status: courseSubscription.status,
          current_period_start: subscriptionStart,
          current_period_end: subscriptionEnd,
          cancel_at_period_end: courseSubscription.cancel_at_period_end,
          price_cents: priceCents,
          billing_interval: billingInterval,
        }, {
          onConflict: 'user_id,course_id'
        });

        return new Response(JSON.stringify({
          subscribed: true,
          subscription: {
            id: courseSubscription.id,
            status: courseSubscription.status,
            current_period_end: subscriptionEnd,
            cancel_at_period_end: courseSubscription.cancel_at_period_end,
          }
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        });
      }

      logStep("No subscription found for course");
      return new Response(JSON.stringify({ 
        subscribed: false,
        subscription: null 
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    // Return all course subscriptions
    const courseSubscriptions = allSubscriptions
      .filter((sub) => sub.metadata?.course_id)
      .map((sub) => {
        const endUnix = (sub as any).current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null;
        return {
          course_id: sub.metadata.course_id,
          subscription_id: sub.id,
          status: sub.status,
          current_period_end: endUnix ? new Date(endUnix * 1000).toISOString() : null,
          cancel_at_period_end: sub.cancel_at_period_end,
        };
      });

    logStep("Returning all course subscriptions", { count: courseSubscriptions.length });

    return new Response(JSON.stringify({
      subscribed: courseSubscriptions.length > 0,
      subscriptions: courseSubscriptions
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
