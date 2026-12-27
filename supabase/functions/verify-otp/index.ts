import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normalizeSignupSource } from "./signup-source.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface VerifyOTPRequest {
  email: string;
  code: string;
  name?: string;
  /** Only used when this creates a new account; whitelisted, anything else is ignored. */
  signupSource?: string;
}

// Simple hash function using Web Crypto API
async function hashCode(code: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(code);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Generate a secure session token
function generateSessionToken(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');
}

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const { email, code, name, signupSource }: VerifyOTPRequest = await req.json();

    if (!email || !code) {
      return new Response(
        JSON.stringify({ error: "Email and code are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();
    const normalizedCode = code.trim();

    // Get client info for logging
    const userAgent = req.headers.get("user-agent") || "unknown";
    const forwardedFor = req.headers.get("x-forwarded-for");
    const ipAddress = forwardedFor?.split(",")[0]?.trim() || "unknown";

    // Check rate limit for verification attempts (max 5 per 15 minutes)
    const { data: rateLimitOk } = await supabase.rpc("check_rate_limit", {
      p_email: normalizedEmail,
      p_action: "otp_verify",
      p_max_attempts: 5,
      p_window_minutes: 15,
    });

    if (!rateLimitOk) {
      await supabase.from("login_events").insert({
        email: normalizedEmail,
        event_type: "otp_verify_rate_limited",
        ip_address: ipAddress,
        user_agent: userAgent,
        success: false,
        failure_reason: "Too many verification attempts",
      });

      return new Response(
        JSON.stringify({ error: "Too many attempts. Please request a new code." }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Find the OTP record
    const codeHash = await hashCode(normalizedCode);
    
    const { data: otpRecord, error: otpError } = await supabase
      .from("auth_otp_codes")
      .select("*")
      .eq("email", normalizedEmail)
      .eq("code_hash", codeHash)
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .single();

    if (otpError || !otpRecord) {
      // Increment attempts on the most recent code
      // (the old code assigned an un-awaited query builder to the column, so it never counted)
      const { data: latest } = await supabase
        .from("auth_otp_codes")
        .select("id, attempts")
        .eq("email", normalizedEmail)
        .is("used_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latest) {
        const attempts = (latest.attempts ?? 0) + 1;
        await supabase
          .from("auth_otp_codes")
          .update(
            attempts >= 5
              ? { attempts, used_at: new Date().toISOString() } // burn the code after 5 wrong guesses
              : { attempts }
          )
          .eq("id", latest.id);
      }

      await supabase.from("login_events").insert({
        email: normalizedEmail,
        event_type: "otp_failed",
        ip_address: ipAddress,
        user_agent: userAgent,
        success: false,
        failure_reason: "Invalid or expired code",
      });

      return new Response(
        JSON.stringify({ error: "Invalid or expired code. Please try again or request a new code." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Mark code as used
    await supabase
      .from("auth_otp_codes")
      .update({ used_at: new Date().toISOString() })
      .eq("id", otpRecord.id);

    // Check if user exists by checking the profiles table (more reliable than listUsers which has pagination limits)
    const { data: existingProfile } = await supabase
      .from("profiles")
      .select("id")
      .eq("email", normalizedEmail)
      .maybeSingle();
    
    let userId: string;
    let isNewUser = false;

    if (existingProfile) {
      // User exists, use their ID
      userId = existingProfile.id;
    } else {
      // Create new user
      isNewUser = true;
      const { data: newUser, error: createError } = await supabase.auth.admin.createUser({
        email: normalizedEmail,
        email_confirm: true,
        user_metadata: {
          name: name || normalizedEmail.split("@")[0],
          // Copied to profiles.signup_source by handle_new_user
          ...(normalizeSignupSource(signupSource) ? { signup_source: normalizeSignupSource(signupSource) } : {}),
        },
      });

      if (createError) {
        console.error("Failed to create user:", createError);
        throw new Error("Failed to create account");
      }

      if (!newUser.user) {
        throw new Error("Failed to get user");
      }
      
      userId = newUser.user.id;
    }

    // Invalidate any existing sessions for this user (single session enforcement)
    const { data: existingSessions } = await supabase
      .from("user_sessions")
      .select("id, device_info")
      .eq("user_id", userId)
      .eq("is_active", true);

    const hadExistingSession = existingSessions && existingSessions.length > 0;
    const previousDevice = hadExistingSession ? existingSessions[0].device_info : null;

    if (hadExistingSession) {
      await supabase
        .from("user_sessions")
        .update({
          is_active: false,
          invalidated_at: new Date().toISOString(),
          invalidated_reason: "New login from another device",
        })
        .eq("user_id", userId)
        .eq("is_active", true);

      // Log session invalidation
      await supabase.from("login_events").insert({
        user_id: userId,
        email: normalizedEmail,
        event_type: "session_invalidated",
        ip_address: ipAddress,
        user_agent: userAgent,
        success: true,
        metadata: { reason: "New login", previous_device: previousDevice },
      });
    }

    // Create new session
    const sessionToken = generateSessionToken();
    const sessionExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    // Parse device info from user agent
    let deviceInfo = "Unknown device";
    if (userAgent.includes("iPhone")) deviceInfo = "iPhone";
    else if (userAgent.includes("iPad")) deviceInfo = "iPad";
    else if (userAgent.includes("Android")) deviceInfo = "Android";
    else if (userAgent.includes("Mac")) deviceInfo = "Mac";
    else if (userAgent.includes("Windows")) deviceInfo = "Windows";
    else if (userAgent.includes("Linux")) deviceInfo = "Linux";

    await supabase.from("user_sessions").insert({
      user_id: userId,
      session_token: sessionToken,
      device_info: deviceInfo,
      ip_address: ipAddress,
      expires_at: sessionExpiry.toISOString(),
      is_active: true,
    });

    // Log successful verification
    await supabase.from("login_events").insert({
      user_id: userId,
      email: normalizedEmail,
      event_type: "otp_verified",
      ip_address: ipAddress,
      user_agent: userAgent,
      success: true,
      metadata: { is_new_user: isNewUser },
    });

    // Log session creation
    await supabase.from("login_events").insert({
      user_id: userId,
      email: normalizedEmail,
      event_type: "session_created",
      ip_address: ipAddress,
      user_agent: userAgent,
      device_info: deviceInfo,
      success: true,
    });

    console.log(`OTP verified for ${normalizedEmail}, isNewUser: ${isNewUser}`);

    // Generate a magic link and extract the token for direct client verification
    const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
      type: "magiclink",
      email: normalizedEmail,
    });

    if (linkError || !linkData.properties?.hashed_token) {
      console.error("Failed to generate auth link:", linkError);
      throw new Error("Failed to create auth session");
    }

    // Extract token from the generated link action_link
    // The action_link looks like: https://xxx.supabase.co/auth/v1/verify?token=TOKEN&type=magiclink&redirect_to=...
    const actionLink = linkData.properties.action_link;
    const url = new URL(actionLink);
    const token = url.searchParams.get("token");

    if (!token) {
      console.error("No token in action link:", actionLink);
      throw new Error("Failed to extract auth token");
    }

    // Return the token so client can verify directly
    return new Response(
      JSON.stringify({
        success: true,
        isNewUser,
        sessionToken,
        loggedOutOtherDevice: hadExistingSession,
        previousDevice,
        // Return the actual token for client-side verifyOtp
        authToken: token,
        tokenType: "magiclink",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in verify-otp:", error);
    return new Response(
      JSON.stringify({ error: error.message || "An error occurred" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
