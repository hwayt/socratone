import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.38.4";
import { requireUser } from "../_shared/auth.ts";
import { getProviderConfig, isProviderConfigured, isCreditExhausted, callAI, type AIProvider } from "../_shared/ai-providers.ts";
import { calculateCost, runAfterResponse } from "../_shared/model-costs.ts";
import { readCompletion } from "../_shared/rubric.ts";
import { checkAttemptAccess, parseEvaluation, toTextEvalRow, type AttemptRef } from "./access.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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

    const body = await req.json();
    const { studentAnswer, questionType, attemptId } = body;
    let { questionText, modelAnswer } = body;

    const json = (payload: unknown, status = 200) =>
      new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

    const serviceClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // Optional attemptId: when given, it must be the caller's own attempt (admins exempt), the
    // question and model answer come from the database rather than the request, and the result is
    // stored as a text_eval assessment. Without it, behaviour is unchanged.
    let attempt: AttemptRef | null = null;
    if (attemptId !== undefined && attemptId !== null) {
      const { data: attemptRow } = typeof attemptId === 'string' && /^[0-9a-f-]{36}$/i.test(attemptId)
        ? await serviceClient.from('attempts').select('id, user_id, question_id').eq('id', attemptId).maybeSingle()
        : { data: null };
      const { data: isAdmin } = await serviceClient.rpc('is_admin', { user_id: auth.user.id });
      const access = checkAttemptAccess(attemptId, attemptRow, auth.user.id, isAdmin === true);
      if (!access.ok) return json({ error: access.error }, access.status);
      attempt = attemptRow;

      const { data: question } = await serviceClient
        .from('questions')
        .select('question_text, model_answer')
        .eq('id', attemptRow!.question_id)
        .maybeSingle();
      if (!question) return json({ error: 'Question not found' }, 404);
      questionText = question.question_text ?? '';
      modelAnswer = question.model_answer ?? '';
    }

    // Validate inputs
    const isNonEmptyString = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
    if (typeof studentAnswer !== 'string' || !isNonEmptyString(questionText ?? '', 20000) || !isNonEmptyString(modelAnswer ?? '', 20000)) {
      return new Response(
        JSON.stringify({ error: "Invalid input" }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!studentAnswer || studentAnswer.trim().length === 0) {
      return new Response(
        JSON.stringify({ error: "Please provide an answer" }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (studentAnswer.length > 5000) {
      return new Response(
        JSON.stringify({ error: "Answer is too long (max 5000 characters)" }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const provider = await getActiveProvider();
    console.log("Using AI provider:", provider);

    if (!isProviderConfigured(provider)) {
      throw new Error(`${provider} API key is not configured`);
    }

    // Determine feedback style based on question type
    const isShortMath = questionType === 'formula' || questionType === 'short_math';
    
    const systemPrompt = isShortMath
      ? `Compare the student's maths answer with the model answer. Judge mathematical correctness only; equivalent forms count as correct.
Reply with JSON: {"isCorrect": boolean, "feedbackType": "binary", "message": "one short sentence if incorrect, otherwise an empty string"}`
      : `Compare the student's answer with the model answer.
Reply with JSON: {"isCorrect": boolean (all key points covered), "isPartial": boolean (some covered), "feedbackType": "partial", "score": number 0-100, "correctPoints": string[], "missingPoints": string[], "message": "brief, encouraging guidance"}`;

    const userPrompt = `Question: ${questionText}

Model Answer: ${modelAnswer}

Student's Answer: ${studentAnswer}

Evaluate the student's answer and respond with the appropriate JSON format.`;

    console.log("Evaluating answer for question type:", questionType);

    const response = await callAI(provider, [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ], { jsonMode: provider !== 'anthropic' }); // Anthropic doesn't support json_mode the same way

    if (!response.ok) {
      const creditExhausted = await isCreditExhausted(response);
      if (response.status === 429 && !creditExhausted) {
        return new Response(
          JSON.stringify({ error: "Rate limits exceeded, please try again later." }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      if (response.status === 402 || creditExhausted) {
        return new Response(
          JSON.stringify({ error: "Service temporarily unavailable, please try again later." }),
          { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      const errorText = await response.text();
      console.error("AI provider error:", response.status, errorText);
      throw new Error("Failed to evaluate answer");
    }

    const model = getProviderConfig(provider).model;
    const completion = readCompletion(provider, await response.json());
    const content = completion.content;

    // Log API usage (previously missing for this function). Background, never fails the request.
    runAfterResponse((async () => {
      const { error } = await serviceClient.from('openai_api_usage').insert({
        model,
        prompt_tokens: completion.promptTokens,
        completion_tokens: completion.completionTokens,
        total_tokens: completion.promptTokens + completion.completionTokens,
        estimated_cost_usd: calculateCost(model, completion.promptTokens, completion.completionTokens),
        endpoint: 'chat_completions',
        use_case: 'text_eval',
        user_id: auth.user.id,
        question_id: attempt?.question_id ?? null,
      });
      if (error) console.error('Failed to log API usage:', error.message);
    })());

    if (!content) {
      throw new Error("No response from AI");
    }

    console.log("AI evaluation response:", content);

    // Parse the JSON response
    let evaluation: Record<string, unknown>;
    try {
      evaluation = parseEvaluation(content);
    } catch (e) {
      console.error("Failed to parse AI response:", content);
      throw new Error("Invalid response format");
    }

    // Keep correctness and score for the grant analytics (not the answer text itself).
    if (attempt) {
      const row = toTextEvalRow(attempt, evaluation, model, questionType);
      runAfterResponse((async () => {
        const { error } = await serviceClient
          .from('attempt_assessments')
          .upsert(row, { onConflict: 'attempt_id,source,rubric_version' });
        if (error) console.error('Failed to save text evaluation:', error.message);
      })());
    }

    return new Response(
      JSON.stringify(evaluation),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in evaluate-answer function:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
