// Pure helpers for evaluate-answer, kept separate so they can be unit tested.
import { TEXT_EVAL_VERSION, type AssessmentRow } from "../_shared/rubric.ts";

export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

export interface AttemptRef {
  id: string;
  user_id: string;
  question_id: string;
}

export type AccessResult = { ok: true } | { ok: false; status: number; error: string };

/**
 * Same rule as ai-tutor: the attempt must exist and belong to the caller (platform admins exempt).
 * An attemptId that isn't a UUID is a 400; a missing attempt is a 404; someone else's is a 403.
 */
export function checkAttemptAccess(attemptId: unknown, attempt: AttemptRef | null, userId: string, isAdmin: boolean): AccessResult {
  if (!isUuid(attemptId)) return { ok: false, status: 400, error: "Invalid attemptId" };
  if (!attempt || attempt.id !== attemptId) return { ok: false, status: 404, error: "Attempt not found" };
  if (attempt.user_id !== userId && !isAdmin) return { ok: false, status: 403, error: "Forbidden" };
  return { ok: true };
}

/** The model's JSON, with any markdown code fence removed. Throws if it isn't a JSON object. */
export function parseEvaluation(content: string): Record<string, unknown> {
  let json = content;
  if (json.includes("```json")) json = json.replace(/```json\n?/g, "").replace(/```\n?/g, "");
  else if (json.includes("```")) json = json.replace(/```\n?/g, "");
  const parsed = JSON.parse(json.trim());
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid response format");
  return parsed;
}

/** The text_eval assessment row for an evaluation. Only isCorrect and score are kept, no answer text. */
export function toTextEvalRow(attempt: AttemptRef, evaluation: Record<string, unknown>, model: string, questionType: unknown): AssessmentRow {
  const score = typeof evaluation.score === "number" && Number.isFinite(evaluation.score)
    ? Math.max(0, Math.min(100, evaluation.score))
    : null;
  return {
    attempt_id: attempt.id,
    user_id: attempt.user_id,
    question_id: attempt.question_id,
    source: "text_eval",
    rubric_version: TEXT_EVAL_VERSION,
    overall: null,
    scores: {
      score_pct: score,
      is_partial: typeof evaluation.isPartial === "boolean" ? evaluation.isPartial : null,
      question_type: typeof questionType === "string" ? questionType : null,
    },
    reached_answer: typeof evaluation.isCorrect === "boolean" ? evaluation.isCorrect : null,
    model,
    updated_at: new Date().toISOString(),
  };
}
