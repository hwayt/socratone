// Starting a question: resume the student's open attempt on it, or create one (grant item 11).
// An open attempt with work in it that was last started over 12 hours ago is ended first, so the
// student gets a fresh attempt (see endStaleOpenAttempts).
//
// Uses the start_or_resume_attempt RPC, which can't create duplicates. Until that migration is
// deployed (it's held back on purpose), the RPC doesn't exist, so this falls back to the old
// select-then-insert, keeping the app working whichever order things are deployed in.
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type AttemptRow = Tables<"attempts">;

export interface StartedAttempt {
  attempt: AttemptRow;
  /** True if this is an existing open attempt being resumed. */
  resumed: boolean;
}

// PostgREST "function not found" (not deployed yet) and Postgres undefined_function
const MISSING_FUNCTION = new Set(["PGRST202", "42883"]);

// Called without the generated types on purpose: while the item-11 migration is held back, types
// regenerated from the live database won't list this function, and that must not break the build.
type UntypedRpc = (
  fn: string,
  args: Record<string, unknown>,
) => { maybeSingle: () => PromiseLike<{ data: unknown; error: { code: string; message: string } | null }> };

/** An open attempt whose last session began longer ago than this is not resumed (see below). */
export const STALE_ATTEMPT_HOURS = 12;

/**
 * Coming back to a question more than STALE_ATTEMPT_HOURS after the open attempt's last session
 * began starts a new attempt instead of resuming it, so old photos and transcript don't reappear.
 *
 * Only stale attempts that hold work (something the student said, saved images, or photo uploads)
 * are ended; the attempt, its transcript and its photos stay stored and appear in history. Stale
 * attempts with no work are left open and simply resumed: there is nothing old in them to show,
 * and ending them would count the question as done (multi-part questions open an attempt for
 * every part as soon as the page loads).
 *
 * Measured from the last session start (last_resumed_at, else started_at), because that is the
 * only activity time recorded before resuming overwrites it. Errors are logged, never thrown:
 * at worst the old attempt is resumed, as before.
 */
async function endStaleOpenAttempts(userId: string, questionId: string): Promise<void> {
  try {
    const cutoff = Date.now() - STALE_ATTEMPT_HOURS * 60 * 60 * 1000;
    const { data: open, error } = await supabase
      .from("attempts")
      .select("id, started_at, last_resumed_at, transcript, images")
      .eq("user_id", userId)
      .eq("question_id", questionId)
      .is("ended_at", null);
    if (error || !open?.length) return;

    const stale = open.filter((a) => new Date(a.last_resumed_at ?? a.started_at).getTime() < cutoff);
    if (stale.length === 0) return;

    const { data: photoRows } = await supabase
      .from("photo_uploads")
      .select("attempt_id")
      .in("attempt_id", stale.map((a) => a.id));
    const withPhotos = new Set((photoRows ?? []).map((r) => r.attempt_id));

    const toEnd = stale
      .filter((a) => withPhotos.has(a.id) || (a.images?.length ?? 0) > 0 || studentSpoke(a.transcript))
      .map((a) => a.id);
    if (toEnd.length === 0) return;

    const { error: endError } = await supabase
      .from("attempts")
      .update({ ended_at: new Date().toISOString() })
      .in("id", toEnd)
      .is("ended_at", null);
    if (endError) console.error("Couldn't close stale attempts:", endError.message);
  } catch (e) {
    console.error("Couldn't check for stale attempts:", e);
  }
}

function studentSpoke(transcript: string | null): boolean {
  if (!transcript) return false;
  try {
    const turns = JSON.parse(transcript);
    return Array.isArray(turns) && turns.some((t) => (t?.role === "user" || t?.role === "student") && String(t?.text ?? "").trim());
  } catch {
    return false;
  }
}

export async function startOrResumeAttempt(
  userId: string,
  questionId: string,
  aiMode?: boolean,
): Promise<StartedAttempt | null> {
  await endStaleOpenAttempts(userId, questionId);

  const rpc = supabase.rpc.bind(supabase) as unknown as UntypedRpc;
  const { data, error } = await rpc("start_or_resume_attempt", {
    p_question_id: questionId,
    ...(aiMode === undefined ? {} : { p_ai_mode: aiMode }),
  }).maybeSingle();

  if (!error) {
    if (!data) return null;
    const attempt = data as AttemptRow;
    // The RPC stamps last_resumed_at only when it resumes; a new attempt has none.
    return { attempt, resumed: attempt.last_resumed_at !== null && attempt.last_resumed_at !== undefined };
  }
  if (!MISSING_FUNCTION.has(error.code)) {
    console.error("Couldn't start attempt:", error.message);
    return null;
  }

  return legacyStartOrResume(userId, questionId, aiMode);
}

// What Practice and Multipart did before. Only used while the RPC isn't deployed.
async function legacyStartOrResume(userId: string, questionId: string, aiMode?: boolean): Promise<StartedAttempt | null> {
  const { data: existing } = await supabase
    .from("attempts")
    .select("*")
    .eq("user_id", userId)
    .eq("question_id", questionId)
    .is("ended_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing) {
    const resumedAt = new Date().toISOString();
    // Ignored (and harmless) if the item-10 column doesn't exist yet
    const { error } = await supabase.from("attempts").update({ last_resumed_at: resumedAt }).eq("id", existing.id);
    return { attempt: error ? existing : { ...existing, last_resumed_at: resumedAt }, resumed: true };
  }

  const { data: created, error } = await supabase
    .from("attempts")
    .insert({
      user_id: userId,
      question_id: questionId,
      started_at: new Date().toISOString(),
      ...(aiMode === undefined ? {} : { ai_mode_enabled: aiMode }),
    })
    .select()
    .single();
  if (error || !created) {
    if (error) console.error("Couldn't create attempt:", error.message);
    return null;
  }
  return { attempt: created, resumed: false };
}
