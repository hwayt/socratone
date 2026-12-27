import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const logStep = (step: string, details?: any) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CUSTOMER-PORTAL] ${step}${detailsStr}`);
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    logStep("Function started");

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } }
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError) throw new Error(`Authentication error: ${userError.message}`);
    
    const user = userData.user;
    if (!user?.email) throw new Error("User not authenticated or email not available");
    logStep("User authenticated", { userId: user.id, email: user.email });

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
    
    const origin = req.headers.get("origin") || "http://localhost:3000";
    const { returnUrl, courseId } = await req.json().catch(() => ({}));

    // The customer comes from the user's own subscription rows, never from an email search: one email can
    // have several Stripe customers, and the first match may not hold the subscription being managed.
    const { data: rows, error: rowsError } = await supabaseClient
      .from('user_subscriptions')
      .select('course_id, stripe_customer_id, stripe_subscription_id, status, current_period_end')
      .eq('user_id', user.id)
      .not('stripe_customer_id', 'is', null)
      .order('current_period_end', { ascending: false, nullsFirst: false });
    if (rowsError) throw new Error(`Could not load subscriptions: ${rowsError.message}`);

    const now = Date.now();
    const isLiveRecurring = (r: NonNullable<typeof rows>[number]) =>
      ['active', 'trialing', 'past_due'].includes(r.status) &&
      !!r.current_period_end && new Date(r.current_period_end).getTime() > now &&
      !r.stripe_subscription_id?.startsWith('payment_');

    // 1. live subscription for this course, 2. any live subscription, 3. most recent row (to see past invoices)
    const chosen =
      (courseId && rows?.find((r) => r.course_id === courseId && isLiveRecurring(r))) ||
      rows?.find(isLiveRecurring) ||
      rows?.[0];

    if (!chosen?.stripe_customer_id) {
      logStep("No subscription with a Stripe customer", { userId: user.id, courseId });
      return new Response(JSON.stringify({ error: "No subscription found for this account. Please contact support." }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 404,
      });
    }
    const customerId = chosen.stripe_customer_id;
    logStep("Found Stripe customer", { customerId, courseId: chosen.course_id, status: chosen.status });
    
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl || `${origin}/dashboard`,
    });
    
    logStep("Customer portal session created", { sessionId: portalSession.id, url: portalSession.url });

    return new Response(JSON.stringify({ url: portalSession.url }), {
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
