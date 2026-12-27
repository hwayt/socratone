import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { findLiveSubscription } from "../_shared/live-subscription.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const logStep = (step: string, details?: any) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CREATE-CHECKOUT] ${step}${detailsStr}`);
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? ""
  );

  try {
    logStep("Function started");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError) throw new Error(`Authentication error: ${userError.message}`);
    
    const user = userData.user;
    if (!user?.email) throw new Error("User not authenticated or email not available");
    logStep("User authenticated", { userId: user.id, email: user.email });

    const { courseId, billingInterval, discountCode } = await req.json();
    if (!courseId) throw new Error("Course ID is required");
    if (!billingInterval || !['month', 'year'].includes(billingInterval)) {
      throw new Error("Valid billing interval (month or year) is required");
    }
    logStep("Request params", { courseId, billingInterval, discountCode: discountCode || 'none' });

    // Check for discount code if provided
    let stripeCouponId: string | null = null;
    if (discountCode) {
      const serviceClient = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
      );

      const { data: discount, error: discountError } = await serviceClient
        .from('course_discount_codes')
        .select('*')
        .eq('course_id', courseId)
        .eq('code', discountCode.toUpperCase())
        .eq('is_active', true)
        .single();

      if (discountError || !discount) {
        logStep("Invalid discount code", { code: discountCode });
        throw new Error("Invalid or expired discount code");
      }

      // Check if code applies to this billing interval
      if (discount.billing_interval !== 'both' && discount.billing_interval !== billingInterval) {
        throw new Error(`This discount code only applies to ${discount.billing_interval}ly plans`);
      }

      // Check expiry
      if (discount.expires_at && new Date(discount.expires_at) < new Date()) {
        throw new Error("This discount code has expired");
      }

      // Check max uses
      if (discount.max_uses !== null && discount.use_count >= discount.max_uses) {
        throw new Error("This discount code has reached its maximum uses");
      }

      stripeCouponId = discount.stripe_coupon_id;
      logStep("Valid discount code found", { 
        discountId: discount.id, 
        stripeCouponId,
        discountType: discount.discount_type,
        discountValue: discount.discount_value 
      });

      // Increment use count
      await serviceClient
        .from('course_discount_codes')
        .update({ use_count: discount.use_count + 1 })
        .eq('id', discount.id);
    }

    // Get course pricing info
    const { data: course, error: courseError } = await supabaseClient
      .from('courses')
      .select('id, title, monthly_price_cents, annual_price_cents, stripe_product_id, annual_auto_renew')
      .eq('id', courseId)
      .single();

    if (courseError || !course) throw new Error("Course not found");
    logStep("Course found", { title: course.title, annualAutoRenew: course.annual_auto_renew });

    // Get the subscription plan for this course and interval
    const { data: plan, error: planError } = await supabaseClient
      .from('subscription_plans')
      .select('*')
      .eq('course_id', courseId)
      .eq('billing_interval', billingInterval)
      .eq('is_active', true)
      .single();

    if (planError || !plan) throw new Error(`No ${billingInterval}ly plan found for this course`);
    if (!plan.stripe_price_id) throw new Error("Stripe price not configured for this plan");
    logStep("Plan found", { planId: plan.id, priceId: plan.stripe_price_id });

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    // Check if customer exists by email
    const customers = await stripe.customers.list({ email: user.email, limit: 10 });
    let customerId;
    if (customers.data.length > 0) {
      customerId = customers.data[0].id;
      logStep("Existing customer found", { customerId });
    } else {
      // Create a new customer with proper email and metadata
      const newCustomer = await stripe.customers.create({
        email: user.email,
        metadata: {
          supabase_user_id: user.id,
        },
      });
      customerId = newCustomer.id;
      logStep("Created new customer", { customerId, email: user.email });
    }

    // Refuse a second checkout while a subscription for this course is live: a double click, a retry after an
    // error page or a second tab would otherwise create a second subscription that keeps billing, while
    // user_subscriptions can hold only one. Our table and Stripe are both checked, because the webhook can
    // take minutes to write the row. Switching plans is done in the customer portal.
    {
      const serviceDb = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
        { auth: { persistSession: false } },
      );
      const [{ data: rows }, { data: plans }] = await Promise.all([
        serviceDb.from('user_subscriptions').select('status, current_period_end, stripe_subscription_id')
          .eq('user_id', user.id).eq('course_id', courseId),
        serviceDb.from('subscription_plans').select('stripe_price_id').eq('course_id', courseId),
      ]);
      const stripeSubscriptions = [];
      for (const c of customers.data) {
        const list = await stripe.subscriptions.list({ customer: c.id, status: 'all', limit: 100 });
        stripeSubscriptions.push(...list.data);
      }
      const live = findLiveSubscription({
        rows: rows ?? [],
        stripeSubscriptions: stripeSubscriptions as any,
        courseId,
        coursePriceIds: (plans ?? []).map((p: { stripe_price_id: string | null }) => p.stripe_price_id).filter(Boolean) as string[],
      });
      if (live) {
        logStep("Blocked: already subscribed", { source: live.source, subscriptionId: live.id });
        return new Response(JSON.stringify({
          error: "You already have an active subscription to this course. Manage it from your account's billing settings.",
          code: "already_subscribed",
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 409,
        });
      }
    }

    const origin = req.headers.get("origin") || "http://localhost:3000";
    
    // Determine if this should be a one-time payment (annual non-auto-renew)
    const isOneTimePayment = billingInterval === 'year' && course.annual_auto_renew === false;
    logStep("Payment mode", { isOneTimePayment, billingInterval, annualAutoRenew: course.annual_auto_renew });
    
    let session;
    
    if (isOneTimePayment) {
      // One-time payment for annual access
      const sessionParams: any = {
        customer: customerId,
        line_items: [
          {
            price: plan.stripe_price_id,
            quantity: 1,
          },
        ],
        mode: "payment",
        success_url: `${origin}/course/${courseId}?subscription=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/course/${courseId}?subscription=cancelled`,
        metadata: {
          user_id: user.id,
          course_id: courseId,
          plan_id: plan.id,
          is_one_time: 'true',
        },
        payment_intent_data: {
          metadata: {
            user_id: user.id,
            course_id: courseId,
            plan_id: plan.id,
            is_one_time: 'true',
          },
        },
      };

      // Add discount if provided
      if (stripeCouponId) {
        sessionParams.discounts = [{ coupon: stripeCouponId }];
      }

      session = await stripe.checkout.sessions.create(sessionParams);
    } else {
      // Recurring subscription
      const sessionParams: any = {
        customer: customerId,
        line_items: [
          {
            price: plan.stripe_price_id,
            quantity: 1,
          },
        ],
        mode: "subscription",
        success_url: `${origin}/course/${courseId}?subscription=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/course/${courseId}?subscription=cancelled`,
        metadata: {
          user_id: user.id,
          course_id: courseId,
          plan_id: plan.id,
        },
        subscription_data: {
          metadata: {
            user_id: user.id,
            course_id: courseId,
            plan_id: plan.id,
          },
        },
      };

      // Add discount if provided
      if (stripeCouponId) {
        sessionParams.discounts = [{ coupon: stripeCouponId }];
      }

      session = await stripe.checkout.sessions.create(sessionParams);
    }

    logStep("Checkout session created", { sessionId: session.id, url: session.url });

    return new Response(JSON.stringify({ url: session.url }), {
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
