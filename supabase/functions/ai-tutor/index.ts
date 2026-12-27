import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import { requireUser } from "../_shared/auth.ts";
import { getProviderConfig, isProviderConfigured, isCreditExhausted, callAI, parseAIResponse, type AIProvider } from "../_shared/ai-providers.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { calculateCost, runAfterResponse } from "../_shared/model-costs.ts";
import { scoreAttemptLive } from "./score.ts";

async function getActiveProvider(): Promise<AIProvider> {
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);
    
    const { data } = await supabase
      .from('settings')
      .select('value')
      .eq('key', 'ai_provider')
      .maybeSingle();
    
    if (data?.value && isProviderConfigured(data.value as AIProvider)) {
      return data.value as AIProvider;
    }
  } catch (error) {
    console.log("Error fetching provider setting, using default:", error);
  }
  
  return 'openai';
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const auth = await requireUser(req, corsHeaders);
    if ('response' in auth) return auth.response;

    console.log('AI tutor function called');

    const requestBody = await req.json();
    console.log('Request body received:', {
      hasMessages: !!requestBody.messages,
      messageCount: requestBody.messages?.length,
      hasQuestionId: !!requestBody.questionId,
      hasAttemptId: !!requestBody.attemptId,
      hintsCount: requestBody.hints?.length || 0
    });

    // The question, model answer and feedback prompt are read from the database below.
    // Anything the client sends for them is ignored.
    const { messages, hints, questionId, attemptId } = requestBody;
    const userId = auth.user.id; // verified identity, never trust the body
    
    // Input validation constants. The feedback pages send the whole session transcript as ONE user
    // message, so a single message may be as long as the combined limit. (A 5,000-character
    // per-message cap here rejected every session longer than a few minutes.)
    // The feedback pages trim to this (AI_TUTOR_MAX_CHARS in src/lib/aiFeedback.ts): keep the two in step.
    const MAX_COMBINED_MESSAGE_LENGTH = 100000;
    const MAX_MESSAGE_LENGTH = MAX_COMBINED_MESSAGE_LENGTH;
    const MAX_TOTAL_MESSAGES = 100;

    // Every refusal is logged with its reason, so the function logs show why a request failed
    const reject = (error: string, status: number, detail: Record<string, unknown> = {}) => {
      console.warn('ai-tutor rejected request:', JSON.stringify({ status, error, userId: auth.user.id, questionId: requestBody.questionId, attemptId: requestBody.attemptId, ...detail }));
      return new Response(JSON.stringify({ error }), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      return reject('messages must be a non-empty array', 400);
    }
    // Only user/assistant turns with string content: stops clients injecting `system` messages
    if (
      Array.isArray(messages) &&
      messages.some(
        (m: any) => !m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string',
      )
    ) {
      return reject('Invalid message format', 400);
    }

    // Validate messages array
    if (messages && Array.isArray(messages)) {
      // Check total number of messages
      if (messages.length > MAX_TOTAL_MESSAGES) {
        return reject(`Conversation has ${messages.length} messages, which exceeds the maximum of ${MAX_TOTAL_MESSAGES} messages`, 400);
      }

      // Check individual message lengths and calculate combined length
      let combinedLength = 0;
      for (let i = 0; i < messages.length; i++) {
        const msg = messages[i];
        if (msg.content && msg.content.length > MAX_MESSAGE_LENGTH) {
          return reject(`Message at index ${i} exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`, 400, { length: msg.content.length });
        }
        if (msg.content) {
          combinedLength += msg.content.length;
        }
      }

      // Check combined message length
      if (combinedLength > MAX_COMBINED_MESSAGE_LENGTH) {
        return reject(`Total conversation length (${combinedLength} characters) exceeds maximum of ${MAX_COMBINED_MESSAGE_LENGTH} characters`, 400, { combinedLength });
      }
    }

    const jsonError = (error: string, status: number, detail: Record<string, unknown> = {}) => reject(error, status, detail);
    const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

    if (!isUuid(questionId)) return jsonError('questionId is required', 400);
    if (attemptId !== undefined && attemptId !== null && !isUuid(attemptId)) {
      return jsonError('Invalid attemptId', 400);
    }

    const serviceClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { data: isAdmin } = await serviceClient.rpc('is_admin', { user_id: userId });

    // Feedback is tied to an attempt the caller owns on this question (admins are exempt), so
    // the model answer can't be pulled for a question the caller never attempted.
    let attemptRow: { id: string; user_id: string; question_id: string } | null = null;
    if (attemptId) {
      const { data } = await serviceClient
        .from('attempts')
        .select('id, user_id, question_id')
        .eq('id', attemptId)
        .maybeSingle();
      attemptRow = data;
      if (!attemptRow) return jsonError('Attempt not found', 404);
      if (attemptRow.question_id !== questionId) {
        return jsonError('Attempt not found', 404, { attemptQuestionId: attemptRow.question_id });
      }
      if (attemptRow.user_id !== userId && isAdmin !== true) return jsonError('Forbidden', 403);
    } else if (isAdmin !== true) {
      return jsonError('attemptId is required', 400);
    }

    const { data: questionRow } = await serviceClient
      .from('questions')
      .select('question_text, model_answer')
      .eq('id', questionId)
      .maybeSingle();
    if (!questionRow) return jsonError('Question not found', 404);
    const questionText: string = questionRow.question_text ?? '';
    const modelAnswer: string = questionRow.model_answer ?? '';

    const { data: promptSetting } = await serviceClient
      .from('settings')
      .select('value')
      .eq('key', 'feedback_prompt')
      .maybeSingle();
    const feedbackPrompt: string = promptSetting?.value || '';

    // Get active provider
    const provider = await getActiveProvider();
    const config = getProviderConfig(provider);
    
    console.log('Using AI provider:', provider, 'Model:', config.model, JSON.stringify({ userId, questionId, attemptId, messageChars: messages.reduce((n: number, m: any) => n + m.content.length, 0) }));

    if (!isProviderConfigured(provider)) {
      console.error(`${provider} API key not configured`);
      throw new Error(`${provider} API key is not configured`);
    }

    // Hints the student had available (context only)
    const hintsSection = hints && hints.length > 0
      ? `Hints that were available:\n${hints.map((hint: any, index: number) => `${index + 1}. ${typeof hint === 'string' ? hint : hint.text}`).join('\n')}`
      : 'No hints were available.';

    // Public version: the production feedback prompt is not included. Short and generic.
    const defaultFeedbackPrompt = `You are a tutor giving constructive feedback on a student's practice session. Comment only on the student's own work: strengths, areas to improve, and one or two concrete next steps. Keep it under 250 words.

QUESTION:
${questionText}

${hintsSection}

MODEL ANSWER (for comparison only; never comment on it):
${modelAnswer}`;

    const systemPrompt = feedbackPrompt
      ? `${feedbackPrompt}

QUESTION:
${questionText}

MODEL ANSWER (for comparison only, never comment on it):
${modelAnswer}`
      : defaultFeedbackPrompt;

    console.log('Calling AI provider:', provider);

    const response = await callAI(provider, [
      { role: "system", content: systemPrompt },
      ...messages,
    ]);

    console.log('AI provider response status:', response.status);

    if (!response.ok) {
      const creditExhausted = await isCreditExhausted(response);
      if (response.status === 429 && !creditExhausted) {
        console.error('Rate limit exceeded');
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again later." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402 || creditExhausted) {
        console.error('Payment required');
        return new Response(JSON.stringify({ error: "Payment required. Please add credits to continue." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const errorText = await response.text();
      console.error("AI provider error:", response.status, errorText.slice(0, 2000));
      return new Response(JSON.stringify({ error: "AI service error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    
    // Parse response based on provider
    let aiMessage: string;
    let promptTokens = 0;
    let completionTokens = 0;
    
    if (provider === 'anthropic') {
      aiMessage = data.content?.[0]?.text || '';
      promptTokens = data.usage?.input_tokens || 0;
      completionTokens = data.usage?.output_tokens || 0;
    } else {
      aiMessage = data.choices?.[0]?.message?.content || '';
      promptTokens = data.usage?.prompt_tokens || 0;
      completionTokens = data.usage?.completion_tokens || 0;
    }

    // Log API usage to database
    try {
      const supabaseUrl = Deno.env.get('SUPABASE_URL');
      const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      
      if (supabaseUrl && supabaseServiceKey) {
        const supabase = createClient(supabaseUrl, supabaseServiceKey);
        
        const totalTokens = promptTokens + completionTokens;
        const estimatedCost = calculateCost(config.model, promptTokens, completionTokens);

        await supabase.from('openai_api_usage').insert({
          model: config.model,
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          total_tokens: totalTokens,
          estimated_cost_usd: estimatedCost,
          endpoint: 'chat_completions',
          use_case: 'feedback',
          user_id: userId || null,
          question_id: questionId || null,
        });

        console.log('API usage logged:', { model: config.model, totalTokens, estimatedCost, use_case: 'feedback' });
      }
    } catch (logError) {
      console.error('Failed to log API usage:', logError);
      // Don't fail the request if logging fails
    }

    if (!aiMessage.trim()) {
      console.error('AI provider returned no feedback text:', JSON.stringify(data).slice(0, 2000));
      return jsonError('The AI returned an empty reply. Please try again.', 502);
    }

    // Only this function writes ai_feedback; students have no write access to it.
    if (attemptRow) {
      const { error: attemptWriteError } = await serviceClient
        .from('attempts')
        .update({ ai_feedback: aiMessage })
        .eq('id', attemptRow.id);
      if (attemptWriteError) console.error('Failed to save attempt feedback:', attemptWriteError.message);

      // Only if a rating row exists; the client creates it when the student rates.
      const { error: ratingWriteError } = await serviceClient
        .from('ratings')
        .update({ ai_feedback: aiMessage })
        .eq('attempt_id', attemptRow.id);
      if (ratingWriteError) console.error('Failed to save rating feedback:', ratingWriteError.message);
      if (!attemptWriteError && !ratingWriteError) console.log('Feedback saved for attempt', attemptRow.id);

      // Grant analytics: score this attempt against the rubric after the response is sent.
      // Never awaited and never allowed to throw, so feedback is unaffected if it fails.
      runAfterResponse(scoreAttemptLive(serviceClient, provider, {
        attempt: attemptRow,
        questionText,
        modelAnswer,
        feedback: aiMessage,
      }));
    }

    console.log('Feedback generated successfully');

    return new Response(JSON.stringify({ message: aiMessage }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    // Log full error details server-side for debugging
    console.error("AI tutor error:", e instanceof Error ? e.message : "Unknown error");
    if (e instanceof Error && e.stack) {
      console.error("Stack trace:", e.stack);
    }
    
    // Return generic error to client without exposing internal details
    return new Response(JSON.stringify({ 
      error: "An internal error occurred. Please try again." 
    }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
