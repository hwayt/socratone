// Logged-out voice sessions for /demo. Anyone can call this, and each session costs money, so the
// question and prompt come from the server, and both limits below refuse if they can't be checked.

// Each visitor, by IP address. Tune these two values to control what the demo can cost.
export const DEMO_SESSIONS_PER_IP_PER_HOUR = 5;
// Everyone combined, as a backstop if the per-IP limit is dodged.
export const DEMO_SESSIONS_PER_DAY = 200;

export const DEMO_SYSTEM_PROMPT =
  "You are a helpful Socratic tutor. Guide the student through the problem with questions, never give direct answers. This is a DEMO session - keep responses concise.";

export interface DemoQuestion {
  question_text: string;
  model_answer: string;
  hints: unknown[];
}

export type DemoAccess =
  | { ok: true; question: DemoQuestion }
  | { ok: false; status: number; error: string };

// deno-lint-ignore no-explicit-any
export async function checkDemoAccess(admin: any, questionId: unknown, ip: string): Promise<DemoAccess> {
  const unavailable = { ok: false as const, status: 503, error: "The demo is unavailable right now. Please try again shortly." };

  if (typeof questionId !== "string" || !/^[0-9a-f-]{36}$/i.test(questionId)) {
    return { ok: false, status: 400, error: "Invalid demo question" };
  }

  const { data: rows, error: questionError } = await admin.rpc("get_demo_question", { p_question_id: questionId });
  if (questionError) return unavailable;
  const question = rows?.[0];
  if (!question) return { ok: false, status: 404, error: "This question isn't part of the demo." };

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error: countError } = await admin
    .from("openai_api_usage")
    .select("id", { count: "exact", head: true })
    .eq("endpoint", "realtime_sessions")
    .eq("use_case", "demo")
    .gt("created_at", since);
  if (countError || count === null) return unavailable;
  if (count >= DEMO_SESSIONS_PER_DAY) {
    return { ok: false, status: 429, error: "The demo is very busy today. Sign up for free to keep practising." };
  }

  // Checked last, so a request refused above doesn't use up this visitor's allowance
  const { data: withinLimit, error: limitError } = await admin.rpc("check_rate_limit", {
    p_email: `demo:${ip}`,
    p_action: "demo_voice",
    p_max_attempts: DEMO_SESSIONS_PER_IP_PER_HOUR,
    p_window_minutes: 60,
  });
  if (limitError) return unavailable;
  if (withinLimit !== true) {
    return { ok: false, status: 429, error: "You've reached the demo limit for now. Sign up for free to keep practising." };
  }

  return {
    ok: true,
    question: {
      question_text: question.question_text,
      model_answer: question.model_answer,
      hints: Array.isArray(question.hints) ? question.hints : [],
    },
  };
}

export function clientIp(req: Request): string {
  return req.headers.get("cf-connecting-ip")
    ?? req.headers.get("x-real-ip")
    ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? "unknown";
}
