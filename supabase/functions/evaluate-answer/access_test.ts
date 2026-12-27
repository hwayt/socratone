// Run with: deno test --no-lock supabase/functions/evaluate-answer/access_test.ts
import { assert, assertEquals, assertThrows } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { checkAttemptAccess, parseEvaluation, toTextEvalRow } from "./access.ts";

const ME = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
const ATTEMPT = "33333333-3333-3333-3333-333333333333";
const Q = "44444444-4444-4444-4444-444444444444";
const mine = { id: ATTEMPT, user_id: ME, question_id: Q };

Deno.test("own attempt is allowed", () => {
  assertEquals(checkAttemptAccess(ATTEMPT, mine, ME, false), { ok: true });
});

Deno.test("someone else's attempt is forbidden for a student", () => {
  assertEquals(checkAttemptAccess(ATTEMPT, mine, OTHER, false), { ok: false, status: 403, error: "Forbidden" });
});

Deno.test("admins may evaluate any attempt", () => {
  assertEquals(checkAttemptAccess(ATTEMPT, mine, OTHER, true), { ok: true });
});

Deno.test("missing attempt is 404", () => {
  assertEquals(checkAttemptAccess(ATTEMPT, null, ME, false), { ok: false, status: 404, error: "Attempt not found" });
  // A row for a different id never counts
  assertEquals(checkAttemptAccess(ATTEMPT, { ...mine, id: OTHER }, ME, true).ok, false);
});

Deno.test("malformed attemptId is 400", () => {
  for (const bad of ["", "abc", 123, {}, "' OR 1=1 --"]) {
    const r = checkAttemptAccess(bad, mine, ME, true);
    assertEquals(r.ok, false);
    if (!r.ok) assertEquals(r.status, 400);
  }
});

Deno.test("parseEvaluation strips fences and rejects non-objects", () => {
  assertEquals(parseEvaluation('```json\n{"isCorrect": true}\n```'), { isCorrect: true });
  assertEquals(parseEvaluation('{"isCorrect": false, "score": 40}').score, 40);
  assertThrows(() => parseEvaluation("nope"));
  assertThrows(() => parseEvaluation("[1]"));
});

Deno.test("text_eval row keeps correctness and score only", () => {
  const row = toTextEvalRow(mine, { isCorrect: false, isPartial: true, score: 140, message: "secret text" }, "m", "explanation");
  assertEquals(row.source, "text_eval");
  assertEquals(row.reached_answer, false);
  assertEquals(row.overall, null);
  assertEquals(row.scores, { score_pct: 100, is_partial: true, question_type: "explanation" });
  assert(!JSON.stringify(row).includes("secret text"));
  assertEquals(toTextEvalRow(mine, {}, "m", undefined).reached_answer, null);
});
