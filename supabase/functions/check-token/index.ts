import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { corsHeaders } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const token = url.searchParams.get('token');

    if (!token) {
      return new Response(JSON.stringify({ error: 'Token is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data, error } = await supabase
      .from('upload_tokens')
      .select('*')
      .eq('token', token)
      .single();

    if (error || !data) {
      return new Response(JSON.stringify({ valid: false, error: 'Invalid token' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const now = new Date();
    const expiresAt = new Date(data.expires_at);

    if (now > expiresAt) {
      return new Response(JSON.stringify({ valid: false, error: 'Token expired' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // A link belongs to one attempt: once that attempt has ended, photos would land on a finished
    // attempt the student can no longer see, so the link stops working.
    if (data.attempt_id) {
      const { data: attempt } = await supabase
        .from('attempts')
        .select('ended_at')
        .eq('id', data.attempt_id)
        .maybeSingle();
      if (!attempt || attempt.ended_at) {
        return new Response(JSON.stringify({ valid: false, error: 'That attempt has finished. Open the new upload link (QR code) on the question page to add photos to your current attempt.' }), {
          status: 410,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response(JSON.stringify({ 
      valid: true, 
      questionId: data.question_id,
      attemptId: data.attempt_id 
    }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error:', error);
    return new Response(JSON.stringify({ error: String(error) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
