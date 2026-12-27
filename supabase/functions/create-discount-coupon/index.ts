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
  console.log(`[CREATE-DISCOUNT-COUPON] ${step}${detailsStr}`);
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

    // Authenticate user
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError) throw new Error(`Authentication error: ${userError.message}`);
    
    const user = userData.user;
    if (!user) throw new Error("User not authenticated");
    logStep("User authenticated", { userId: user.id });

    const { code, discountType, discountValue, courseId } = await req.json();

    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } }
    );
    if (!(await canManageCourse(serviceClient, courseId, user.id))) {
      logStep("Forbidden: caller cannot manage course", { userId: user.id, courseId });
      return new Response(JSON.stringify({ error: "You do not have permission to manage this course" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!code || typeof code !== "string") throw new Error("Code is required");
    if (typeof discountValue !== "number" || !isFinite(discountValue)) throw new Error("Valid discount value is required");
    if (discountType === "percent" && discountValue > 100) throw new Error("Percent discount cannot exceed 100");
    if (!discountType || !['percent', 'amount'].includes(discountType)) {
      throw new Error("Valid discount type (percent or amount) is required");
    }
    if (!discountValue || discountValue <= 0) {
      throw new Error("Valid discount value is required");
    }

    logStep("Request params", { code, discountType, discountValue });

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    // Create Stripe coupon
    const couponParams: Stripe.CouponCreateParams = {
      id: `${code}_${Date.now()}`, // Unique ID using code + timestamp
      name: code,
      duration: 'once', // Applies once per subscription
    };

    if (discountType === 'percent') {
      couponParams.percent_off = discountValue;
    } else {
      couponParams.amount_off = discountValue; // Already in cents
      couponParams.currency = 'gbp';
    }

    const coupon = await stripe.coupons.create(couponParams);
    logStep("Stripe coupon created", { couponId: coupon.id });

    return new Response(
      JSON.stringify({ 
        couponId: coupon.id,
        success: true 
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR", { message: errorMessage });
    return new Response(
      JSON.stringify({ error: errorMessage }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
});