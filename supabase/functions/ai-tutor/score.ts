// Live AI rubric score, run in the background after ai-tutor has returned the feedback.
// Nothing here can affect the feedback response: every failure is logged and swallowed.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { callAI, getProviderConfig, type AIProvider } from "../_shared/ai-providers.ts";
import { calculateCost } from "../_shared/model-costs.ts";
import {
  buildRubricMessages, countStudentWords, formatTranscript, MIN_STUDENT_WORDS, parseRubricResponse,
  parseTranscript, readCompletion, toAssessmentRow,
} from "../_shared/rubric.ts";

interface LiveScoreInput {
  attempt: { id: string; user_id: string; question_id: string };
  questionText: string;
  modelAnswer: string;
  feedback: string;
}

export async function scoreAttemptLive(serviceClient: SupabaseClient, provider: AIProvider, input: LiveScoreInput): Promise<void> {
  const { attempt } = input;

  // Score the transcript as saved (the client saves it before asking for feedback), so live
  // scores and backfilled scores come from the same evidence.
  const { data: row, error } = await serviceClient
    .from("attempts")
    .select("transcript")
    .eq("id", attempt.id)
    .maybeSingle();
  if (error || !row) {
    console.error("Assessment: couldn't read transcript", error?.message);
    return;
  }
  const turns = parseTranscript(row.transcript);
  const words = countStudentWords(turns);
  if (words < MIN_STUDENT_WORDS) {
    console.log("Assessment skipped: too few student words", { words });
    return;
  }

  const config = getProviderConfig(provider);
  const messages = buildRubricMessages({
    questionText: input.questionText,
    modelAnswer: input.modelAnswer,
    transcript: formatTranscript(turns),
    feedback: input.feedback,
  });
  const response = await callAI(provider, messages, { jsonMode: provider !== "anthropic" });
  if (!response.ok) {
    console.error("Assessment: AI call failed", response.status);
    return;
  }
  const completion = readCompletion(provider, await response.json());

  const { error: usageError } = await serviceClient.from("openai_api_usage").insert({
    model: config.model,
    prompt_tokens: completion.promptTokens,
    completion_tokens: completion.completionTokens,
    total_tokens: completion.promptTokens + completion.completionTokens,
    estimated_cost_usd: calculateCost(config.model, completion.promptTokens, completion.completionTokens),
    endpoint: "chat_completions",
    use_case: "assessment",
    user_id: attempt.user_id,
    question_id: attempt.question_id,
  });
  if (usageError) console.error("Assessment: usage log failed", usageError.message);

  const parsed = parseRubricResponse(completion.content);
  if (!parsed.ok) {
    console.error("Assessment: unusable rubric response", parsed.error);
    return;
  }

  const { error: upsertError } = await serviceClient
    .from("attempt_assessments")
    .upsert(toAssessmentRow(attempt, "ai_rubric_live", parsed.value, config.model), {
      onConflict: "attempt_id,source,rubric_version",
    });
  if (upsertError) console.error("Assessment: save failed", upsertError.message);
  else console.log("Assessment saved", { overall: parsed.value.overall });
}
