import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { requireUser } from "../_shared/auth.ts";
import { loadTutorContext } from "../_shared/tutor-context.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const auth = await requireUser(req, corsHeaders);
    if ('response' in auth) return auth.response;

    console.log("Received upload-student-work request");

    // The question, model answer and hints come from the database for this question id, never from the request
    const { questionId, imageBase64, transcript } = await req.json();

    if (!questionId || !imageBase64) {
      throw new Error('questionId and imageBase64 are required');
    }

    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Extract base64 data (remove data:image prefix if present)
    const base64Data = imageBase64.includes(',') 
      ? imageBase64.split(',')[1] 
      : imageBase64;

    // Convert base64 to blob
    const binaryString = atob(base64Data);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    // Private bucket, under the student's own folder: <user id>/<question id>/<file>
    const timestamp = Date.now();
    const questionFolder = typeof questionId === 'string' && /^[0-9a-f-]{36}$/i.test(questionId) ? questionId : 'other';
    const filename = `${auth.user.id}/${questionFolder}/${timestamp}.jpg`;

    console.log("Uploading student work:", filename);

    const { error: uploadError } = await supabase.storage
      .from('student-work')
      .upload(filename, bytes, {
        contentType: 'image/jpeg',
        upsert: false
      });

    if (uploadError) {
      console.error("Upload error:", uploadError);
      throw new Error(`Failed to upload image: ${uploadError.message}`);
    }

    // Stored reference; clients sign it for display
    const imageRef = `student-work/${filename}`;

    // Use OpenAI Vision API to analyze the image
    const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');
    if (!OPENAI_API_KEY) {
      throw new Error('OPENAI_API_KEY not configured');
    }

    console.log("Analyzing image with OpenAI Vision API...");

    // The question the student is working on, if they may be offered it
    let questionText: string | undefined;
    let modelAnswer: string | undefined;
    let hints: string[] = [];
    if (typeof questionId === 'string' && questionId !== 'other') {
      const context = await loadTutorContext(supabase, questionId, auth.user.id);
      if (context.ok) {
        questionText = context.inputs.questionText;
        modelAnswer = context.inputs.modelAnswer;
        // deno-lint-ignore no-explicit-any
        hints = context.inputs.hints.map((h: any) => (typeof h === 'string' ? h : h?.text)).filter(Boolean);
      } else {
        console.log("No question context for this upload:", context.status);
      }
    }

    // Build context prompt with all available information
    let contextPrompt = 'This is student work for a math/science problem.\n\n';
    
    if (questionText) {
      contextPrompt += `QUESTION:\n${questionText}\n\n`;
    }
    
    if (modelAnswer) {
      contextPrompt += `MODEL ANSWER:\n${modelAnswer}\n\n`;
    }
    
    if (hints && hints.length > 0) {
      contextPrompt += `HINTS PROVIDED:\n${hints.join('\n')}\n\n`;
    }
    
    if (transcript && transcript.length > 0) {
      contextPrompt += `CONVERSATION SO FAR:\n`;
      transcript.forEach((msg: { role: string, text: string }) => {
        contextPrompt += `${msg.role === 'user' ? 'Student' : 'Tutor'}: ${msg.text}\n`;
      });
      contextPrompt += '\n';
    }
    
    contextPrompt += 'Now, analyze the student\'s written work in this image. Describe what you see in detail, including any equations, diagrams, calculations, or written explanations. Be specific about the mathematical notation and steps shown. Consider how their work relates to the question and whether they are on the right track.';

    const visionResponse = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: contextPrompt
              },
              {
                type: 'image_url',
                image_url: {
                  url: imageBase64.startsWith('data:') ? imageBase64 : `data:image/jpeg;base64,${base64Data}`,
                  detail: 'high'
                }
              }
            ]
          }
        ],
        max_tokens: 1500
      })
    });

    if (!visionResponse.ok) {
      const errorText = await visionResponse.text();
      console.error("OpenAI Vision API error:", errorText);
      throw new Error(`Vision API error: ${visionResponse.status}`);
    }

    const visionData = await visionResponse.json();
    const analysis = visionData.choices[0].message.content;

    console.log("Analysis complete:", analysis.substring(0, 100) + "...");

    return new Response(
      JSON.stringify({
        success: true,
        imageUrl: imageRef,
        analysis: analysis
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );

  } catch (error) {
    console.error('Error in upload-student-work:', error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : 'Unknown error'
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});
