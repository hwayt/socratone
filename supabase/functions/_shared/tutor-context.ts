// Builds what the voice tutor is told for a signed-in session, from the database. The browser sends only a
// question id: the prompts, model answer, hints and tutor notes are never taken from the request.
import { speakableText, withoutSharedContext } from "./speakable.ts";

export const REALTIME_SESSIONS_PER_USER_PER_HOUR = 30;

// Used when the settings table has no termination_prompt (the same text the browser used to fall back to)
export const DEFAULT_TERMINATION_PROMPT =
  'When the student reaches the correct answer, congratulate them and say exactly: "You\'ve got it! You can now move on to the next question." Then stop.';

/** One row of get_tutor_context. */
export interface TutorContextRow {
  question_id: string;
  question_text: string | null;
  parent_question_text: string | null;
  part_number: number | null;
  model_answer: string | null;
  hints: unknown;
  notes_to_gpt: string | null;
  system_prompt: string | null;
  system_termination_prompt: string | null;
  subject_prompt: string | null;
  topic_prompt: string | null;
  termination_subject_prompt: string | null;
  termination_topic_prompt: string | null;
}

export interface SessionInputs {
  questionText: string;
  modelAnswer: string;
  systemPrompt: string;
  subjectPrompt: string;
  topicPrompt: string;
  terminationPrompt: string;
  notesToGpt: string | undefined;
  // deno-lint-ignore no-explicit-any
  hints: any[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** The tutor's inputs, shaped exactly as the browser used to shape them. */
export function buildSessionInputs(row: TutorContextRow): SessionInputs {
  const text = row.question_text ?? "";
  const parent = row.parent_question_text;
  // A part is asked with the shared text above it, and the part's own text below
  const questionText = parent
    ? `${parent}\n\nPart ${row.part_number}: ${withoutSharedContext(text, [parent])}`
    : text;

  const subjectTermination = row.termination_subject_prompt || "";
  const topicTermination = row.termination_topic_prompt || "";
  const terminationPrompt = [
    row.system_termination_prompt || DEFAULT_TERMINATION_PROMPT,
    subjectTermination && `\n\nSubject-specific guidance: ${subjectTermination}`,
    topicTermination && `\n\nTopic-specific guidance: ${topicTermination}`,
  ].filter(Boolean).join("");

  const rawHints = Array.isArray(row.hints) ? row.hints : [];
  // deno-lint-ignore no-explicit-any
  const hints = rawHints.map((h: any) =>
    typeof h === "string" ? speakableText(h) : { ...h, text: speakableText(h?.text ?? "") }
  );

  return {
    questionText: speakableText(questionText),
    modelAnswer: speakableText(row.model_answer ?? ""),
    systemPrompt: row.system_prompt || "",
    subjectPrompt: row.subject_prompt || "",
    topicPrompt: row.topic_prompt || "",
    terminationPrompt,
    notesToGpt: row.notes_to_gpt ? speakableText(row.notes_to_gpt) : undefined,
    hints,
  };
}

export type Refusal = { ok: false; status: number; error: string };

// deno-lint-ignore no-explicit-any
type Admin = { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }> };

/** Loads the tutor's inputs for this question, or refuses when the user may not be offered it. */
export async function loadTutorContext(
  admin: Admin,
  questionId: unknown,
  userId: string,
): Promise<{ ok: true; inputs: SessionInputs } | Refusal> {
  if (!isUuid(questionId)) {
    return { ok: false, status: 400, error: "A valid questionId is required to start the voice tutor." };
  }
  const { data, error } = await admin.rpc("get_tutor_context", { p_question_id: questionId, p_user_id: userId });
  if (error) {
    console.error("get_tutor_context failed:", error.message ?? error);
    return { ok: false, status: 500, error: "The voice tutor could not start. Please try again." };
  }
  const row = (Array.isArray(data) ? data[0] : data) as TutorContextRow | undefined;
  if (!row) return { ok: false, status: 403, error: "You don't have access to this question." };
  return { ok: true, inputs: buildSessionInputs(row) };
}

/** Each signed-in user may start a limited number of tutor sessions per hour. */
export async function checkSessionRate(admin: Admin, userId: string): Promise<{ ok: true } | Refusal> {
  const { data, error } = await admin.rpc("check_rate_limit", {
    p_email: `user:${userId}`,
    p_action: "realtime_session",
    p_max_attempts: REALTIME_SESSIONS_PER_USER_PER_HOUR,
    p_window_minutes: 60,
  });
  if (error) {
    // A database hiccup must not lock paying students out of practice; the failure is logged
    console.error("Rate limit check failed, allowing the session:", error.message ?? error);
    return { ok: true };
  }
  if (data !== true) {
    return {
      ok: false,
      status: 429,
      error: "You've started a lot of voice sessions in the last hour. Please take a short break and try again.",
    };
  }
  return { ok: true };
}
