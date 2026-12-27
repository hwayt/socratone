import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface SendOTPRequest {
  email: string;
  name?: string;
}

// Generate a 6-digit numeric code
function generateOTPCode(): string {
  // Cryptographically secure, with rejection sampling to avoid modulo bias
  const limit = 4294967296 - (4294967296 % 900000);
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return (100000 + (buf[0] % 900000)).toString();
}

// The name comes from the browser and is interpolated into the email HTML
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

// Simple hash function using Web Crypto API
async function hashCode(code: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(code);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const resendApiKey = Deno.env.get("RESEND_API_KEY");

    if (!resendApiKey) {
      throw new Error("RESEND_API_KEY not configured");
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const resend = new Resend(resendApiKey);

    const { email, name }: SendOTPRequest = await req.json();

    if (!email || !email.includes("@")) {
      return new Response(
        JSON.stringify({ error: "Valid email is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();
    const safeName = typeof name === "string" ? escapeHtml(name.trim().slice(0, 200)) : "";

    // Get client info for logging
    const userAgent = req.headers.get("user-agent") || "unknown";
    const forwardedFor = req.headers.get("x-forwarded-for");
    const ipAddress = forwardedFor?.split(",")[0]?.trim() || "unknown";

    // Check rate limit (max 5 requests per 15 minutes)
    const { data: rateLimitOk } = await supabase.rpc("check_rate_limit", {
      p_email: normalizedEmail,
      p_action: "otp_request",
      p_max_attempts: 5,
      p_window_minutes: 15,
    });

    if (!rateLimitOk) {
      // Log the rate-limited attempt
      await supabase.from("login_events").insert({
        email: normalizedEmail,
        event_type: "otp_rate_limited",
        ip_address: ipAddress,
        user_agent: userAgent,
        success: false,
        failure_reason: "Rate limit exceeded",
      });

      return new Response(
        JSON.stringify({ error: "Too many requests. Please try again in a few minutes." }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check if user exists by checking the profiles table (more reliable than listUsers which has pagination limits)
    const { data: existingProfile } = await supabase
      .from("profiles")
      .select("id")
      .eq("email", normalizedEmail)
      .maybeSingle();
    
    const userExists = !!existingProfile;

    // Generate OTP code
    const otpCode = generateOTPCode();
    const codeHash = await hashCode(otpCode);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Invalidate any existing unused codes for this email
    await supabase
      .from("auth_otp_codes")
      .delete()
      .eq("email", normalizedEmail)
      .is("used_at", null);

    // Store the hashed code
    const { error: insertError } = await supabase.from("auth_otp_codes").insert({
      email: normalizedEmail,
      code_hash: codeHash,
      expires_at: expiresAt.toISOString(),
    });

    if (insertError) {
      console.error("Failed to store OTP code:", insertError);
      throw new Error("Failed to generate code");
    }

    // Send email with the code
    const emailResult = await resend.emails.send({
      from: "Socratone <login@example.com>",
      to: [normalizedEmail],
      subject: "Your login code",
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f9fafb; padding: 40px 20px;">
          <div style="max-width: 400px; margin: 0 auto; background: white; border-radius: 12px; padding: 40px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
            <h1 style="margin: 0 0 8px; font-size: 24px; font-weight: 600; color: #111827;">Your login code</h1>
            <p style="margin: 0 0 32px; color: #6b7280; font-size: 16px;">
              ${safeName ? `Hi ${safeName}, enter` : "Enter"} this code to sign in:
            </p>
            <div style="background: #f3f4f6; border-radius: 8px; padding: 24px; text-align: center; margin-bottom: 32px;">
              <span style="font-size: 36px; font-weight: 700; letter-spacing: 8px; color: #111827; font-family: monospace;">${otpCode}</span>
            </div>
            <p style="margin: 0; color: #9ca3af; font-size: 14px; text-align: center;">
              This code expires in 10 minutes.
            </p>
            <p style="margin: 16px 0 0; color: #9ca3af; font-size: 14px; text-align: center;">
              If you didn't request this code, you can safely ignore this email.
            </p>
          </div>
        </body>
        </html>
      `,
    });

    if (emailResult.error) {
      console.error("Failed to send email:", emailResult.error);
      throw new Error("Failed to send email");
    }

    // Log the OTP request
    await supabase.from("login_events").insert({
      email: normalizedEmail,
      event_type: "otp_requested",
      ip_address: ipAddress,
      user_agent: userAgent,
      success: true,
    });

    console.log(`OTP sent to ${normalizedEmail}`);

    return new Response(
      JSON.stringify({ success: true, message: "Code sent to your email", isNewUser: !userExists }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in send-otp:", error);
    return new Response(
      JSON.stringify({ error: error.message || "An error occurred" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
