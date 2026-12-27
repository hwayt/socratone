// Run with: deno test --no-lock scripts/backfill-assessments_test.ts
import { assertEquals, assertThrows } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { estimateCost, parseArgs, selectWork, type Candidate } from "./backfill-assessments.ts";

Deno.test("defaults are a real run over every tier", () => {
  const o = parseArgs([]);
  assertEquals([o.dryRun, o.sample, o.tier, o.limit, o.concurrency, o.provider], [false, null, "all", null, 2, "openai"]);
});

Deno.test("parses flags and rejects bad ones", () => {
  const o = parseArgs(["--dry-run", "--tier", "A", "--limit", "10", "--concurrency", "50"]);
  assertEquals([o.dryRun, o.tier, o.limit, o.concurrency], [true, "A", 10, 8]);
  assertEquals(parseArgs(["--sample", "20"]).sample, 20);
  assertThrows(() => parseArgs(["--tier", "C"]));
  assertThrows(() => parseArgs(["--limit", "0"]));
  assertThrows(() => parseArgs(["--limit"]));
  assertThrows(() => parseArgs(["--write-everything"]));
});

const c = (id: string, tier: "A" | "B", already_scored = false): Candidate =>
  ({ attempt_id: id, user_id: "u", question_id: "q", tier, student_words: tier === "A" ? 60 : 5, already_scored });

Deno.test("skips already-scored attempts (idempotent re-runs)", () => {
  const cands = [c("1", "A", true), c("2", "A"), c("3", "B"), c("4", "B", true)];
  assertEquals(selectWork(cands, { tier: "all", limit: null, sample: null }).map((x) => x.attempt_id), ["2", "3"]);
  assertEquals(selectWork(cands, { tier: "B", limit: null, sample: null }).map((x) => x.attempt_id), ["3"]);
  assertEquals(selectWork(cands, { tier: "all", limit: 1, sample: null }).length, 1);
  assertEquals(selectWork(cands, { tier: "all", limit: null, sample: 1 }).length, 1);
});

Deno.test("cost estimate scales with prompt size", () => {
  const e = estimateCost("gpt-6-luna", [4000, 4000]);
  assertEquals(e.calls, 2);
  assertEquals(e.promptTokens, 2000);
  // 2000 in at $0.10/M + 160 out at $0.50/M
  assertEquals(Number(e.usd.toFixed(6)), Number(((2000 * 0.1 + 160 * 0.5) / 1e6).toFixed(6)));
});
