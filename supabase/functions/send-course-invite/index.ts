import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { canManageCourse } from "../_shared/auth.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface InviteEmailRequest {
  email: string;
  courseId: string;
  courseName: string;
  inviterName: string;
}

serve(async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Get authorization header
    const authHeader = req.headers.get("authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "No authorization header" }),
        { status: 401, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Create Supabase client
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { authorization: authHeader } }
    });

    // Verify user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      console.error("Auth error:", authError);
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const { email, courseId, courseName, inviterName }: InviteEmailRequest = await req.json();

    const jsonError = (status: number, message: string) =>
      new Response(JSON.stringify({ error: message }), {
        status,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });

    if (typeof email !== "string" || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) || email.length > 254) {
      return jsonError(400, "A valid email is required");
    }

    const supabaseServiceRole = createClient(
      supabaseUrl,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Only the course owner, a course admin or a platform admin may invite
    if (!(await canManageCourse(supabaseServiceRole, courseId, user.id))) {
      return jsonError(403, "You do not have permission to invite people to this course");
    }

    // Everything interpolated into the email HTML is escaped (names come from the browser)
    const escapeHtml = (s: unknown) =>
      String(s ?? "").slice(0, 200).replace(/[&<>"']/g, (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
    const safeCourseName = escapeHtml(courseName);
    const safeInviterName = escapeHtml(inviterName);

    console.log(`Sending invite for course ${courseId}`);

    // Generate unique token
    const token = crypto.randomUUID();

    const { error: insertError } = await supabaseServiceRole
      .from("course_email_invites")
      .insert({
        course_id: courseId,
        email: email.toLowerCase(),
        token,
        invited_by: user.id,
      });

    if (insertError) {
      console.error("Error inserting invite:", insertError);
      return new Response(
        JSON.stringify({ error: "Failed to create invite" }),
        { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Always the live site, never the request's Origin header, which a caller can set to anything
    const inviteUrl = `${Deno.env.get("APP_URL") ?? "https://example.com"}/courses?invite=${token}`;

    // Send the invitation email using Resend API
    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "Course Invitations <admin@example.com>",
        to: [email],
        subject: `You've been invited to join ${String(courseName ?? "a course").replace(/[\r\n]/g, " ").slice(0, 200)}`,
        html: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #333;">You're Invited!</h1>
            <p style="color: #666; font-size: 16px;">
              ${safeInviterName} has invited you to join the course <strong>${safeCourseName}</strong>.
            </p>
            <p style="color: #666; font-size: 16px;">
              Click the button below to accept the invitation and start learning.
            </p>
            <div style="margin: 30px 0;">
              <a href="${inviteUrl}" 
                 style="background-color: #7c3aed; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
                Accept Invitation
              </a>
            </div>
            <p style="color: #999; font-size: 14px;">
              Or copy this link: ${inviteUrl}
            </p>
            <p style="color: #999; font-size: 12px;">
              This invitation expires in 7 days.
            </p>
          </div>
        `,
      }),
    });

    const emailResult = await emailResponse.json();

    console.log("Email sent successfully:", emailResult);

    return new Response(
      JSON.stringify({ success: true, token }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  } catch (error: any) {
    console.error("Error in send-course-invite function:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
});
