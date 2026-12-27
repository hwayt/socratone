/**
 * Shared by the single-question feedback page and the multi-part feedback cards: builds the request
 * the ai-tutor edge function expects and turns its errors into something we can show the student.
 */

/** Messages older clients saved in place of feedback; treat them as "no feedback yet". */
export const FAILED_FEEDBACK_MESSAGES = [
  "Unable to generate feedback at this time. Please try again later.",
  "Feedback generation failed",
];

export const isUsableFeedback = (text: string | null | undefined): text is string =>
  !!text && !!text.trim() && !FAILED_FEEDBACK_MESSAGES.includes(text);

/** Feedback needs at least this many words from the student. */
export const MIN_STUDENT_WORDS = 50;

/**
 * ai-tutor rejects a request whose messages total more than this many characters (its
 * MAX_COMBINED_MESSAGE_LENGTH; keep the two in step). We send one message, so this is its limit.
 */
export const AI_TUTOR_MAX_CHARS = 100_000;

/** Put where the middle of an over-long conversation was cut out. */
export const OMITTED_MARKER = "[… middle of session omitted …]";

/** Share of the space kept for the start of the session; the rest goes to the end. */
const HEAD_SHARE = 0.4;

type Turn = { role?: string; text?: string };

export const studentWordCount = (transcript: Turn[]) =>
  transcript
    .filter((t) => t.role === "user" || t.role === "student")
    .reduce((count, t) => count + (t.text || "").trim().split(/\s+/).filter((w) => w.length > 0).length, 0);

export function parseTranscript(raw: unknown): Turn[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Cuts the middle out of `text` so it is at most `maxChars` long including the marker, keeping the
 * start (how the student opened their answer) and the end. Cuts fall on line breaks where possible.
 */
export function trimMiddle(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const marker = `\n${OMITTED_MARKER}\n`;
  const room = Math.max(0, maxChars - marker.length);
  const headLen = Math.floor(room * HEAD_SHARE);
  const tailLen = room - headLen;

  let head = text.slice(0, headLen);
  const headBreak = head.lastIndexOf("\n");
  if (headBreak > headLen * 0.8) head = head.slice(0, headBreak);

  let tail = tailLen > 0 ? text.slice(text.length - tailLen) : "";
  const tailBreak = tail.indexOf("\n");
  if (tailBreak !== -1 && tailBreak < tailLen * 0.2) tail = tail.slice(tailBreak + 1);

  return head + marker + tail;
}

/**
 * The single user message sent to ai-tutor. The transcript is sent whole unless the message would go
 * over AI_TUTOR_MAX_CHARS; only then is the middle of the conversation cut out to fit.
 */
export function buildFeedbackRequest(opts: {
  transcript: Turn[];
  imageCount?: number;
  usedWhiteboard?: boolean;
  durationSeconds?: number | null;
}): string {
  const conversation = opts.transcript.map((t) => `${t.role}: ${t.text}`).join("\n");

  const imageNote = opts.imageCount
    ? `\n\nNote: The student uploaded ${opts.imageCount} image(s) during the session. These show their written work, diagrams, or calculations.`
    : "";
  const whiteboardNote = opts.usedWhiteboard
    ? "\n\nNote: The student used a whiteboard during the session to sketch and work through the problem."
    : "";
  const seconds = opts.durationSeconds ?? 0;
  const duration = seconds ? `\n\nDuration: ${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds` : "";

  const wrap = (convo: string) => `Please provide detailed feedback on this practice session:

The question and model answer are provided in your instructions.

Student's Conversation:
${convo}${imageNote}${whiteboardNote}${duration}

Please provide:
1. Strengths in their approach
2. Areas for improvement
3. Specific suggestions for next time
4. Overall assessment

Keep the feedback constructive and encouraging.`;

  const whole = wrap(conversation);
  if (whole.length <= AI_TUTOR_MAX_CHARS) return whole;

  const overhead = whole.length - conversation.length;
  return wrap(trimMiddle(conversation, AI_TUTOR_MAX_CHARS - overhead));
}

/**
 * supabase.functions.invoke reports a non-2xx reply as a generic "Edge Function returned a non-2xx
 * status code"; the reason the function gave is in the response body.
 */
export async function functionErrorMessage(error: unknown): Promise<string> {
  const context = (error as { context?: unknown })?.context;
  if (context instanceof Response) {
    try {
      const body = await context.clone().json();
      if (body && typeof body.error === "string") return body.error;
    } catch {
      // not JSON: fall through
    }
    return `The feedback service replied with status ${context.status}`;
  }
  return error instanceof Error ? error.message : "Unknown error";
}
