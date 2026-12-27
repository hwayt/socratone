import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { canManageCourse } from "../_shared/auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const logStep = (step: string, details?: any) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CREATE-COURSE-PRICES] ${step}${detailsStr}`);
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

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError) throw new Error(`Authentication error: ${userError.message}`);
    
    const user = userData.user;
    if (!user?.email) throw new Error("User not authenticated");
    logStep("User authenticated", { userId: user.id });

    const { courseId, courseTitle, monthlyPriceCents, annualPriceCents, freeTrialDays, annualAutoRenew = true } = await req.json();
    if (!courseId) throw new Error("Course ID is required");
    if (!(await canManageCourse(supabaseClient, courseId, user.id))) {
      logStep("Forbidden: caller cannot manage course", { userId: user.id, courseId });
      return new Response(JSON.stringify({ error: "You do not have permission to manage this course" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    logStep("Request params", { courseId, monthlyPriceCents, annualPriceCents, annualAutoRenew });

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    // Check if course already has a Stripe product
    const { data: course } = await supabaseClient
      .from('courses')
      .select('stripe_product_id, title')
      .eq('id', courseId)
      .single();

    let productId = course?.stripe_product_id;
    const productName = courseTitle || course?.title || `Course ${courseId}`;

    // Create Stripe product if doesn't exist
    if (!productId) {
      logStep("Creating new Stripe product", { name: productName });
      const product = await stripe.products.create({
        name: productName,
        metadata: { course_id: courseId },
      });
      productId = product.id;

      // Update course with Stripe product ID
      await supabaseClient
        .from('courses')
        .update({ stripe_product_id: productId })
        .eq('id', courseId);
      
      logStep("Stripe product created", { productId });
    } else {
      // Update product name if changed
      await stripe.products.update(productId, { name: productName });
      logStep("Using existing Stripe product", { productId });
    }

    const results: { monthlyPriceId?: string; annualPriceId?: string } = {};

    // Create/update monthly price
    if (monthlyPriceCents && monthlyPriceCents > 0) {
      logStep("Creating monthly price", { amount: monthlyPriceCents });
      
      // Archive old prices for this product with monthly interval
      const existingMonthlyPrices = await stripe.prices.list({
        product: productId,
        active: true,
        type: 'recurring',
      });
      
      for (const price of existingMonthlyPrices.data) {
        if (price.recurring?.interval === 'month') {
          await stripe.prices.update(price.id, { active: false });
          logStep("Archived old monthly price", { priceId: price.id });
        }
      }

      // Create new monthly price
      const monthlyPrice = await stripe.prices.create({
        product: productId,
        unit_amount: monthlyPriceCents,
        currency: 'gbp',
        recurring: { interval: 'month' },
        metadata: { course_id: courseId },
      });
      results.monthlyPriceId = monthlyPrice.id;
      logStep("Monthly price created", { priceId: monthlyPrice.id });
    }

    // Create/update annual price
    if (annualPriceCents && annualPriceCents > 0) {
      logStep("Creating annual price", { amount: annualPriceCents, autoRenew: annualAutoRenew });
      
      // Archive old prices for this product with yearly interval (both recurring and one-time)
      const existingAnnualPrices = await stripe.prices.list({
        product: productId,
        active: true,
      });
      
      for (const price of existingAnnualPrices.data) {
        // Archive yearly recurring prices or one-time prices with annual metadata
        if (price.recurring?.interval === 'year' || price.metadata?.annual_access === 'true') {
          await stripe.prices.update(price.id, { active: false });
          logStep("Archived old annual price", { priceId: price.id });
        }
      }

      let annualPrice;
      
      if (annualAutoRenew) {
        // Create recurring annual price
        annualPrice = await stripe.prices.create({
          product: productId,
          unit_amount: annualPriceCents,
          currency: 'gbp',
          recurring: { interval: 'year' },
          metadata: { course_id: courseId },
        });
      } else {
        // Create one-time annual price (no recurring)
        annualPrice = await stripe.prices.create({
          product: productId,
          unit_amount: annualPriceCents,
          currency: 'gbp',
          metadata: { course_id: courseId, annual_access: 'true' },
        });
      }
      
      results.annualPriceId = annualPrice.id;
      logStep("Annual price created", { priceId: annualPrice.id, isRecurring: annualAutoRenew });
    }

    logStep("Prices created successfully", results);

    return new Response(JSON.stringify({ 
      success: true,
      productId,
      ...results 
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
