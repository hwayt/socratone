import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { corsHeaders } from '../_shared/cors.ts';
import { authorizePaths, BUCKET, MAX_PATHS } from './access.ts';

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    // Acts as the CALLER (anon key + their token), so row level security decides what they can see.
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser(authHeader.replace('Bearer ', ''));
    if (authError || !user) return json({ error: 'Unauthorized' }, 401);

    const { paths } = await req.json();
    if (!paths || !Array.isArray(paths) || paths.length === 0) return json({ error: 'paths array is required' }, 400);
    if (paths.length > MAX_PATHS) return json({ error: `Maximum ${MAX_PATHS} paths per request` }, 400);

    const allowed = await authorizePaths(paths, {
      userId: user.id,
      isAdmin: async () => {
        const { data, error } = await userClient.rpc('is_admin', { user_id: user.id });
        if (error) throw error;
        return data === true;
      },
      canSeeReference: async (path) => {
        const { data, error } = await userClient.rpc('can_sign_question_image', { p_path: path });
        if (error) throw error;
        return data === true;
      },
    });

    // Signing needs the service role (the bucket's objects are not readable by the caller's own role).
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
    const signedUrls: Record<string, string> = {};
    await Promise.all(
      [...allowed.entries()].map(async ([original, filePath]) => {
        const { data, error } = await supabaseAdmin.storage.from(BUCKET).createSignedUrl(filePath, 3600);
        if (!error && data?.signedUrl) signedUrls[original] = data.signedUrl;
      }),
    );

    return json({ signedUrls }, 200);
  } catch (error) {
    console.error('Error:', error);
    return json({ error: 'Internal server error' }, 500);
  }
});
