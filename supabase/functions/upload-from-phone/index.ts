import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { corsHeaders } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { token, images } = await req.json();

    // Validation constants
    const MAX_IMAGES = 10;
    const MAX_IMAGE_SIZE_BASE64 = 6700000; // ~5MB actual size after base64 decoding

    if (!token || !images || !Array.isArray(images) || images.length === 0) {
      return new Response(JSON.stringify({ error: 'Token and images array required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Validate image count
    if (images.length > MAX_IMAGES) {
      return new Response(JSON.stringify({ error: `Maximum ${MAX_IMAGES} images allowed per request` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Validate each image size and format
    for (let i = 0; i < images.length; i++) {
      const imageData = images[i];
      if (!imageData.base64 || typeof imageData.base64 !== 'string') {
        return new Response(JSON.stringify({ error: `Invalid image data at index ${i}` }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (imageData.base64.length > MAX_IMAGE_SIZE_BASE64) {
        return new Response(JSON.stringify({ error: `Image at index ${i} exceeds 5MB size limit` }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // Verify token
    const { data: tokenData, error: tokenError } = await supabaseAdmin
      .from('upload_tokens')
      .select('*')
      .eq('token', token)
      .single();

    if (tokenError || !tokenData) {
      return new Response(JSON.stringify({ error: 'Invalid token' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const now = new Date();
    const expiresAt = new Date(tokenData.expires_at);

    if (now > expiresAt) {
      return new Response(JSON.stringify({ error: 'Token expired' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Photos go to the link's attempt only while that attempt is still open. A phone tab kept open
    // from an earlier attempt must not add photos to a finished attempt (or a stranger's).
    let attemptOwner: string | null = null;
    if (tokenData.attempt_id) {
      const { data: attempt } = await supabaseAdmin
        .from('attempts')
        .select('user_id, ended_at')
        .eq('id', tokenData.attempt_id)
        .maybeSingle();
      if (!attempt || attempt.ended_at) {
        console.warn('upload-from-phone: link used after its attempt ended', tokenData.attempt_id);
        return new Response(JSON.stringify({ error: 'That attempt has finished. Open the new upload link (QR code) on the question page to add photos to your current attempt.' }), {
          status: 410,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      attemptOwner = attempt.user_id;
    }

    // Whose work this is: recorded on the token when it was created, or else the attempt owner
    const ownerId: string | null = tokenData.user_id ?? attemptOwner;
    if (tokenData.user_id && attemptOwner && tokenData.user_id !== attemptOwner) {
      console.warn('upload-from-phone: token user does not own the attempt', tokenData.attempt_id);
      return new Response(JSON.stringify({ error: 'This upload link is not valid for this attempt. Please create a new one.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (!ownerId) {
      return new Response(JSON.stringify({ error: 'This upload link is not linked to a student. Please create a new one.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Upload images to the private student-work bucket: <user id>/<question id>/<file>
    const uploadedImages = [];
    for (const imageData of images) {
      const { base64, filename } = imageData;
      
      // Decode base64
      const base64Data = base64.split(',')[1];
      const imageBuffer = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
      
      const timestamp = Date.now();
      const safeName = String(filename ?? 'photo.jpg').replace(/[^A-Za-z0-9._-]/g, '_').slice(-80) || 'photo.jpg';
      const filePath = `${ownerId}/${tokenData.question_id}/${timestamp}-${safeName}`;

      const { error: uploadError } = await supabaseAdmin.storage
        .from('student-work')
        .upload(filePath, imageBuffer, {
          contentType: 'image/jpeg',
          upsert: false,
        });

      if (uploadError) {
        console.error('Upload error:', uploadError);
        continue;
      }

      // Stored reference; clients sign it for display
      uploadedImages.push(`student-work/${filePath}`);
    }

    // Save photo records
    const photoRecords = uploadedImages.map(url => ({
      question_id: tokenData.question_id,
      attempt_id: tokenData.attempt_id,
      image_url: url,
    }));

    const { error: insertError } = await supabaseAdmin
      .from('photo_uploads')
      .insert(photoRecords);

    if (insertError) {
      console.error('Error saving photo records:', insertError);
      return new Response(JSON.stringify({ error: 'Failed to save photos' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ 
      success: true, 
      uploadedCount: uploadedImages.length 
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
