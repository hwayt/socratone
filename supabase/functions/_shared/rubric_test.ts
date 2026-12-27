// Run with: deno test --no-lock supabase/functions/_shared/rubric_test.ts
import { assert, assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import {
  buildRubricMessages, countStudentWords, formatTranscript, parseRubricResponse, parseTranscript, RUBRIC_VERSION,
  toAssessmentRow,
} from "./rubric.ts";

const VALID = { overall: 4, reasoning: 4, communication: 3, independence: 5, accuracy: 4, reached_answer: true };

Deno.test("parses a valid flat response", () => {
  const r = parseRubricResponse(JSON.stringify(VALID));
  assert(r.ok);
  assertEquals(r.value.overall, 4);
  assertEquals(r.value.scores, { reasoning: 4, communication: 3, independence: 5, accuracy: 4 });
  assertEquals(r.value.reached_answer, true);
});

Deno.test("parses a fenced response and nested scores", () => {
  const r = parseRubricResponse("```json\n" + JSON.stringify({ overall: 2, scores: { reasoning: 2, communication: 2, independence: 1, accuracy: 3 } }) + "\n```");
  assert(r.ok);
  assertEquals(r.value.scores.independence, 1);
  assertEquals(r.value.reached_answer, null);
});

Deno.test("reached_answer may be null", () => {
  const r = parseRubricResponse(JSON.stringify({ ...VALID, reached_answer: null }));
  assert(r.ok);
  assertEquals(r.value.reached_answer, null);
});

Deno.test("rejects malformed JSON", () => {
  for (const bad of ["", "   ", "not json", "{overall: 3}", "[1,2,3]", "null", '"3"']) {
    const r = parseRubricResponse(bad);
    assert(!r.ok, `should reject ${bad}`);
  }
  assert(!parseRubricResponse(undefined).ok);
  assert(!parseRubricResponse(42).ok);
});

Deno.test("rejects out-of-range, fractional and string scores", () => {
  for (const patch of [
    { overall: 0 }, { overall: 6 }, { overall: 3.5 }, { overall: "4" }, { reasoning: -1 },
    { communication: 10 }, { independence: null }, { accuracy: undefined },
  ]) {
    const r = parseRubricResponse(JSON.stringify({ ...VALID, ...patch }));
    assert(!r.ok, `should reject ${JSON.stringify(patch)}`);
  }
});

Deno.test("rejects a non-boolean reached_answer", () => {
  assert(!parseRubricResponse(JSON.stringify({ ...VALID, reached_answer: "yes" })).ok);
  assert(!parseRubricResponse(JSON.stringify({ ...VALID, reached_answer: 1 })).ok);
});

Deno.test("transcript parsing and student word count", () => {
  const raw = JSON.stringify([
    { role: "assistant", text: "Hello, how would you start?" },
    { role: "user", text: "  I would  first look at supply\nand demand " },
    { role: "hint", text: "Think about elasticity" },
    { role: "student", text: "Elastic demand" },
    { role: "user" },
    "junk",
  ]);
  const turns = parseTranscript(raw);
  assertEquals(turns.length, 5);
  assertEquals(countStudentWords(turns), 10);
  const formatted = formatTranscript(turns);
  assert(formatted.includes("Tutor: Hello"));
  assert(formatted.includes("Student: I would"));
  assert(formatted.includes("Hint shown: Think about elasticity"));
  assertEquals(parseTranscript("not json"), []);
  assertEquals(parseTranscript('{"role":"user"}'), []);
  assertEquals(parseTranscript(null), []);
});

Deno.test("prompt carries no identity or history, only this attempt", () => {
  const msgs = buildRubricMessages({ questionText: "Q?", modelAnswer: "A.", transcript: "Student: hi" });
  assertEquals(msgs.length, 2);
  assertEquals(msgs[0].role, "system");
  assert(msgs[1].content.includes("Q?") && msgs[1].content.includes("Student: hi"));
  assert(!/previous attempt|attempt number|history/i.test(msgs[1].content));
  const fb = buildRubricMessages({ questionText: "Q?", modelAnswer: "A.", feedback: "Good work" });
  assert(fb[1].content.includes("TUTOR FEEDBACK") && fb[1].content.includes("Good work"));
});

Deno.test("long transcripts are trimmed in the middle", () => {
  const turns = Array.from({ length: 2000 }, (_, i) => ({ role: "user", text: `word${i} `.repeat(5) }));
  const text = formatTranscript(turns);
  assert(text.length < 26_000);
  assert(text.includes("word0") && text.includes("word1999") && text.includes("omitted"));
});

Deno.test("assessment row uses the current rubric version", () => {
  const r = parseRubricResponse(JSON.stringify(VALID));
  assert(r.ok);
  const row = toAssessmentRow({ id: "a", user_id: "u", question_id: "q" }, "ai_rubric_live", r.value, "m");
  assertEquals(row.rubric_version, RUBRIC_VERSION);
  assertEquals(row.source, "ai_rubric_live");
  assertEquals(row.overall, 4);
});
