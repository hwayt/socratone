import { supabase } from "@/integrations/supabase/client";

export interface QuestionSecrets {
  question_id: string;
  model_answer: string | null;
  hints: unknown;
  /** Only ever returned to people who can edit the question, never to students. */
  notes_to_gpt: string | null;
}

// Not in the generated Supabase types until they are regenerated
const rpc = supabase.rpc.bind(supabase) as unknown as (
  name: string,
  args: Record<string, unknown>
) => Promise<{ data: unknown; error: { message: string } | null }>;

const CHUNK = 100; // the function accepts at most 200 ids per call

/**
 * model_answer, hints and notes_to_gpt for the given questions, keyed by question id.
 *
 * The server decides what you get: editors (admins, the author, course creators/admins) get all three;
 * students get model_answer and hints only for questions they can practise AND have started an attempt on.
 * Questions you are not allowed to see are simply missing from the map, so callers must cope with that.
 */
export async function getQuestionSecrets(ids: string[]): Promise<Map<string, QuestionSecrets>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const out = new Map<string, QuestionSecrets>();
  for (let i = 0; i < unique.length; i += CHUNK) {
    const { data, error } = await rpc("get_question_secrets", { p_question_ids: unique.slice(i, i + CHUNK) });
    if (error) throw new Error(error.message);
    for (const row of (data as QuestionSecrets[]) ?? []) out.set(row.question_id, row);
  }
  return out;
}

/** Copies the three protected fields onto each row (null when the server did not return them). */
export async function withQuestionSecrets<T extends { id: string }>(
  rows: T[]
): Promise<(T & { model_answer: string | null; hints: any; notes_to_gpt: string | null })[]> {
  const secrets = await getQuestionSecrets(rows.map((r) => r.id));
  return rows.map((r) => {
    const s = secrets.get(r.id);
    return { ...r, model_answer: s?.model_answer ?? null, hints: s?.hints ?? null, notes_to_gpt: s?.notes_to_gpt ?? null };
  });
}

/**
 * For editing screens: like withQuestionSecrets, but throws if the server did not return the secrets for
 * any row. An editor that opened a question WITHOUT its model answer would save an empty one back over it,
 * so "could not load" must stop the edit, not silently fall back to empty values.
 */
export async function withQuestionSecretsStrict<T extends { id: string }>(
  rows: T[]
): Promise<(T & { model_answer: string | null; hints: any; notes_to_gpt: string | null })[]> {
  const secrets = await getQuestionSecrets(rows.map((r) => r.id));
  const missing = rows.filter((r) => !secrets.has(r.id));
  if (missing.length > 0) {
    throw new Error("You do not have permission to load the answers for this question, so it cannot be edited here.");
  }
  return rows.map((r) => {
    const s = secrets.get(r.id)!;
    return { ...r, model_answer: s.model_answer ?? null, hints: s.hints ?? null, notes_to_gpt: s.notes_to_gpt ?? null };
  });
}
