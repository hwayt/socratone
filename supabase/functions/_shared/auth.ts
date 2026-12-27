import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

/**
 * Verifies the caller is a signed-in user (not just holding the public anon key).
 * Returns the user, or a ready-made 401 Response to return from the handler.
 *
 * Note: `verify_jwt = true` only checks the JWT signature, and the anon key is a valid JWT,
 * so every function that must be user-only has to call this.
 */
export async function requireUser(
  req: Request,
  corsHeaders: Record<string, string>,
): Promise<{ user: { id: string; email?: string } } | { response: Response }> {
  const unauthorized = () => ({
    response: new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    }),
  });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return unauthorized();
  const token = authHeader.slice("Bearer ".length).trim();

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) {
    return {
      response: new Response(JSON.stringify({ error: "Server misconfigured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }

  const client = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) return unauthorized();
  return { user: { id: data.user.id, email: data.user.email } };
}

/**
 * True if the user created the course, is a course_admin member, or is a platform admin.
 * `serviceClient` must be a service-role Supabase client.
 */
// deno-lint-ignore no-explicit-any
export async function canManageCourse(serviceClient: any, courseId: string, userId: string): Promise<boolean> {
  if (typeof courseId !== "string" || !/^[0-9a-f-]{36}$/i.test(courseId)) return false;
  const { data: course } = await serviceClient
    .from("courses")
    .select("creator_id")
    .eq("id", courseId)
    .maybeSingle();
  if (!course) return false;
  if (course.creator_id === userId) return true;
  const { data: isCourseAdmin } = await serviceClient.rpc("is_course_admin", { p_course_id: courseId, p_user_id: userId });
  if (isCourseAdmin === true) return true;
  const { data: isAdmin } = await serviceClient.rpc("is_admin", { user_id: userId });
  return isAdmin === true;
}
