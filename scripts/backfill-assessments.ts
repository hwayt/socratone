// One-off: score past practice attempts with the AI rubric (grant item 5).
//
//   Tier A  student attempts with >= 50 words of speech, scored from the saved transcript
//           -> source 'ai_rubric_backfill' (feeds the headline improvement figure)
//   Tier B  older attempts whose transcript is too short but which have real written feedback,
//           scored from that feedback alone -> 'ai_rubric_feedback_only' (appendix, lower confidence)
//
// Only the question, model answer, transcript text and feedback text are sent to the model: never a
// name, email or ID. Idempotent: attempts already scored at the current rubric version are skipped,
// so it can be stopped and re-run.
//
// Usage (from the repo root; needs a service-role key, so run it on your own machine):
//   export SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=... OPENAI_API_KEY=...
//   deno run --allow-env --allow-net scripts/backfill-assessments.ts --dry-run
//   deno run --allow-env --allow-net scripts/backfill-assessments.ts --sample 20     # score 20, print, write nothing
//   deno run --allow-env --allow-net scripts/backfill-assessments.ts                 # real run
// Options: --tier A|B|all (default all)  --limit N  --concurrency N (default 2)  --delay-ms N (default 400)
//          --provider openai|anthropic|xai (default openai)
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { callAI, getProviderConfig, type AIProvider } from "../supabase/functions/_shared/ai-providers.ts";
import { calculateCost, MODEL_COSTS } from "../supabase/functions/_shared/model-costs.ts";
import {
  buildRubricMessages, formatTranscript, parseRubricResponse, parseTranscript, readCompletion, RUBRIC_VERSION,
  toAssessmentRow, type AssessmentSource,
} from "../supabase/functions/_shared/rubric.ts";

export interface Options {
  dryRun: boolean;
  sample: number | null;
  tier: "A" | "B" | "all";
  limit: number | null;
  concurrency: number;
  delayMs: number;
  provider: AIProvider;
}

export function parseArgs(argv: string[]): Options {
  const o: Options = { dryRun: false, sample: null, tier: "all", limit: null, concurrency: 2, delayMs: 400, provider: "openai" };
  const num = (v: string | undefined, flag: string, min: number) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < min) throw new Error(`${flag} needs a whole number >= ${min}`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case "--dry-run": o.dryRun = true; break;
      case "--sample": o.sample = num(argv[++i], a, 1); break;
      case "--limit": o.limit = num(argv[++i], a, 1); break;
      case "--concurrency": o.concurrency = Math.min(num(argv[++i], a, 1), 8); break;
      case "--delay-ms": o.delayMs = num(argv[++i], a, 0); break;
      case "--tier": {
        const t = argv[++i];
        if (t !== "A" && t !== "B" && t !== "all") throw new Error("--tier must be A, B or all");
        o.tier = t;
        break;
      }
      case "--provider": {
        const p = argv[++i];
        if (p !== "openai" && p !== "anthropic" && p !== "xai") throw new Error("--provider must be openai, anthropic or xai");
        o.provider = p;
        break;
      }
      default: throw new Error(`Unknown option ${a}`);
    }
  }
  return o;
}

export interface Candidate {
  attempt_id: string;
  user_id: string;
  question_id: string;
  tier: "A" | "B";
  student_words: number;
  already_scored: boolean;
}

/** What still needs scoring, after tier filter, skip-if-scored and limit. */
export function selectWork(cands: Candidate[], o: Pick<Options, "tier" | "limit" | "sample">): Candidate[] {
  let work = cands.filter((c) => !c.already_scored && (o.tier === "all" || c.tier === o.tier));
  const cap = o.sample ?? o.limit;
  if (cap !== null) work = work.slice(0, cap);
  return work;
}

/** Rough token estimate (4 characters per token) for the dry-run cost. */
export const estimateTokens = (chars: number) => Math.ceil(chars / 4);
const OUTPUT_TOKENS_PER_CALL = 80;

export function estimateCost(model: string, promptChars: number[], ): { calls: number; promptTokens: number; usd: number } {
  const promptTokens = promptChars.reduce((n, c) => n + estimateTokens(c), 0);
  const usd = calculateCost(model, promptTokens, promptChars.length * OUTPUT_TOKENS_PER_CALL);
  return { calls: promptChars.length, promptTokens, usd };
}

const sourceFor = (tier: "A" | "B"): AssessmentSource => (tier === "A" ? "ai_rubric_backfill" : "ai_rubric_feedback_only");

interface Material {
  questionText: string;
  modelAnswer: string;
  transcript: string | null;
  feedback: string | null;
}

async function loadMaterial(db: SupabaseClient, work: Candidate[]): Promise<Map<string, Material>> {
  const out = new Map<string, Material>();
  for (let i = 0; i < work.length; i += 100) {
    const ids = work.slice(i, i + 100).map((c) => c.attempt_id);
    const { data: attempts, error } = await db.from("attempts").select("id, question_id, transcript, ai_feedback").in("id", ids);
    if (error) throw new Error(`attempts: ${error.message}`);
    const { data: ratings, error: rErr } = await db.from("ratings").select("attempt_id, ai_feedback").in("attempt_id", ids);
    if (rErr) throw new Error(`ratings: ${rErr.message}`);
    const qIds = [...new Set((attempts ?? []).map((a) => a.question_id))];
    const { data: questions, error: qErr } = await db.from("questions").select("id, question_text, model_answer").in("id", qIds);
    if (qErr) throw new Error(`questions: ${qErr.message}`);
    const qMap = new Map((questions ?? []).map((q) => [q.id, q]));
    const rMap = new Map((ratings ?? []).map((r) => [r.attempt_id, r.ai_feedback as string | null]));
    for (const a of attempts ?? []) {
      const q = qMap.get(a.question_id);
      if (!q) continue;
      const turns = parseTranscript(a.transcript);
      out.set(a.id, {
        questionText: q.question_text ?? "",
        modelAnswer: q.model_answer ?? "",
        transcript: turns.length ? formatTranscript(turns) : null,
        feedback: (a.ai_feedback?.trim() || rMap.get(a.id)?.trim() || null),
      });
    }
  }
  return out;
}

function messagesFor(c: Candidate, m: Material) {
  return c.tier === "A"
    ? buildRubricMessages({ questionText: m.questionText, modelAnswer: m.modelAnswer, transcript: m.transcript ?? "", feedback: m.feedback ?? undefined })
    : buildRubricMessages({ questionText: m.questionText, modelAnswer: m.modelAnswer, feedback: m.feedback ?? "" });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function scoreOne(provider: AIProvider, messages: { role: string; content: string }[]) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await callAI(provider, messages, { jsonMode: provider !== "anthropic" });
    if (res.status === 429 || res.status >= 500) {
      await res.body?.cancel();
      await sleep(2000 * attempt * attempt);
      continue;
    }
    if (!res.ok) throw new Error(`AI call failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return readCompletion(provider, await res.json());
  }
  throw new Error("AI call failed after retries");
}

async function main() {
  const o = parseArgs(Deno.args);
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const model = getProviderConfig(o.provider).model;

  const { data, error } = await db.rpc("grant_backfill_candidates", { p_rubric_version: RUBRIC_VERSION });
  if (error) throw new Error(`grant_backfill_candidates: ${error.message} (has the migration been pushed?)`);
  const cands = (data ?? []) as Candidate[];
  const work = selectWork(cands, o);

  const count = (t: "A" | "B", scored: boolean) => cands.filter((c) => c.tier === t && c.already_scored === scored).length;
  console.log(`Rubric ${RUBRIC_VERSION}, model ${model}${MODEL_COSTS[model] ? "" : " (no price on file: cost uses a default)"}`);
  console.log(`Tier A: ${count("A", false)} to score, ${count("A", true)} already scored`);
  console.log(`Tier B: ${count("B", false)} to score, ${count("B", true)} already scored`);
  console.log(`This run: ${work.length} attempts (tier ${o.tier}${o.limit ? `, limit ${o.limit}` : ""}${o.sample ? `, sample ${o.sample}` : ""})`);

  const material = await loadMaterial(db, work);
  const usable = work.filter((c) => {
    const m = material.get(c.attempt_id);
    return m && (c.tier === "A" ? !!m.transcript : !!m.feedback);
  });
  const est = estimateCost(model, usable.map((c) => messagesFor(c, material.get(c.attempt_id)!).reduce((n, m) => n + m.content.length, 0)));
  console.log(`Estimated: ${est.calls} calls, ~${est.promptTokens.toLocaleString()} prompt tokens, ~$${est.usd.toFixed(2)}`);
  const students = (t: "A" | "B", min: number) => {
    const per = new Map<string, number>();
    for (const c of cands) if (c.tier === t) per.set(c.user_id, (per.get(c.user_id) ?? 0) + 1);
    return [...per.values()].filter((n) => n >= min).length;
  };
  console.log(`Students with >=2 / >=3 candidate attempts: Tier A ${students("A", 2)} / ${students("A", 3)}, Tier B ${students("B", 2)} / ${students("B", 3)}`);

  if (o.dryRun) {
    console.log("Dry run: no AI calls made, nothing written.");
    return;
  }

  const write = o.sample === null;
  if (!write) console.log("Sample mode: scores are printed, nothing is written.\n");

  let done = 0, failed = 0, spent = 0;
  const queue = [...usable];
  const worker = async () => {
    while (queue.length) {
      const c = queue.shift()!;
      const m = material.get(c.attempt_id)!;
      try {
        const completion = await scoreOne(o.provider, messagesFor(c, m));
        spent += calculateCost(model, completion.promptTokens, completion.completionTokens);
        const parsed = parseRubricResponse(completion.content);
        if (!parsed.ok) throw new Error(`unusable response: ${parsed.error}`);
        if (write) {
          const { error: upErr } = await db.from("attempt_assessments").upsert(
            toAssessmentRow({ id: c.attempt_id, user_id: c.user_id, question_id: c.question_id }, sourceFor(c.tier), parsed.value, model),
            { onConflict: "attempt_id,source,rubric_version", ignoreDuplicates: true },
          );
          if (upErr) throw new Error(`save: ${upErr.message}`);
          await db.from("openai_api_usage").insert({
            model,
            prompt_tokens: completion.promptTokens,
            completion_tokens: completion.completionTokens,
            total_tokens: completion.promptTokens + completion.completionTokens,
            estimated_cost_usd: calculateCost(model, completion.promptTokens, completion.completionTokens),
            endpoint: "chat_completions",
            use_case: "assessment_backfill",
            question_id: c.question_id,
          });
        } else {
          // Local terminal only: lets you compare the score with what the feedback said.
          const v = parsed.value;
          console.log(`--- Tier ${c.tier} | overall ${v.overall} | reasoning ${v.scores.reasoning} communication ${v.scores.communication} independence ${v.scores.independence} accuracy ${v.scores.accuracy} | reached ${v.reached_answer}`);
          console.log(`Feedback: ${(m.feedback ?? "(none)").replace(/\s+/g, " ").slice(0, 400)}\n`);
        }
        done++;
      } catch (e) {
        failed++;
        console.error(`Attempt ${done + failed}: ${e instanceof Error ? e.message : e}`);
      }
      if ((done + failed) % 25 === 0) console.log(`Progress: ${done + failed}/${usable.length} (${failed} failed), ~$${spent.toFixed(2)}`);
      await sleep(o.delayMs);
    }
  };
  await Promise.all(Array.from({ length: o.concurrency }, worker));
  console.log(`Finished: ${done} scored${write ? " and saved" : ""}, ${failed} failed, ~$${spent.toFixed(2)} spent.`);
  if (failed) console.log("Re-run the same command to retry the failures (scored attempts are skipped).");
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    Deno.exit(1);
  });
}
