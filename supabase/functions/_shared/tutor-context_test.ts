// Run with: deno test --no-lock supabase/functions/_shared/tutor-context_test.ts
import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import {
  buildSessionInputs,
  checkSessionRate,
  DEFAULT_TERMINATION_PROMPT,
  loadTutorContext,
  REALTIME_SESSIONS_PER_USER_PER_HOUR,
  type TutorContextRow,
} from "./tutor-context.ts";

const QUESTION_ID = "00000000-0000-4000-8000-0000000000a1";
const USER_ID = "00000000-0000-4000-8000-0000000000a2";

const row = (over: Partial<TutorContextRow> = {}): TutorContextRow => ({
  question_id: QUESTION_ID,
  question_text: "Find the speed.",
  parent_question_text: null,
  part_number: null,
  model_answer: "v = 3",
  hints: ["Start with energy", { text: "Think about \\includegraphics[alt={a loop}]{/x.png}", source: "ai" }],
  notes_to_gpt: "A good follow-up is the limit.",
  system_prompt: "SYSTEM",
  system_termination_prompt: null,
  subject_prompt: "SUBJECT",
  topic_prompt: "TOPIC",
  termination_subject_prompt: null,
  termination_topic_prompt: null,
  ...over,
});

Deno.test("a whole question is passed through as spoken text", () => {
  const inputs = buildSessionInputs(row({ question_text: "See \\includegraphics{/d.png} then solve." }));
  assertEquals(inputs.questionText, "See (see the diagram on screen) then solve.");
  assertEquals(inputs.modelAnswer, "v = 3");
  assertEquals(inputs.systemPrompt, "SYSTEM");
  assertEquals(inputs.subjectPrompt, "SUBJECT");
  assertEquals(inputs.topicPrompt, "TOPIC");
  assertEquals(inputs.notesToGpt, "A good follow-up is the limit.");
});

Deno.test("a part is asked under its shared text, without repeating it", () => {
  const inputs = buildSessionInputs(row({
    parent_question_text: "A ball rolls down a slope.",
    part_number: 3,
    question_text: "A ball rolls down a slope. How fast is it at the bottom?",
  }));
  assertEquals(inputs.questionText, "A ball rolls down a slope.\n\nPart 3: How fast is it at the bottom?");
});

Deno.test("hints keep their shape and have diagrams turned into spoken cues", () => {
  const { hints } = buildSessionInputs(row());
  assertEquals(hints[0], "Start with energy");
  assertEquals(hints[1], { text: "Think about (diagram: a loop)", source: "ai" });
});

Deno.test("missing notes and hints become undefined and empty", () => {
  const inputs = buildSessionInputs(row({ notes_to_gpt: null, hints: null }));
  assertEquals(inputs.notesToGpt, undefined);
  assertEquals(inputs.hints, []);
});

Deno.test("the termination prompt is the settings text, then subject and topic guidance", () => {
  const inputs = buildSessionInputs(row({
    system_termination_prompt: "SYS-TERM",
    termination_subject_prompt: "S",
    termination_topic_prompt: "T",
  }));
  assertEquals(inputs.terminationPrompt, "SYS-TERM\n\nSubject-specific guidance: S\n\nTopic-specific guidance: T");
});

Deno.test("without a settings termination prompt the built-in one is used", () => {
  const inputs = buildSessionInputs(row());
  assertEquals(inputs.terminationPrompt, DEFAULT_TERMINATION_PROMPT);
  assertStringIncludes(inputs.terminationPrompt, "You've got it! You can now move on to the next question.");
});

// deno-lint-ignore no-explicit-any
function fakeAdmin(handlers: Record<string, (args: Record<string, unknown>) => any>) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  return {
    calls,
    // deno-lint-ignore require-await
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return handlers[name](args);
    },
  };
}

Deno.test("loading asks the database for this user and question, and nothing from the browser", async () => {
  const admin = fakeAdmin({ get_tutor_context: () => ({ data: [row()], error: null }) });
  const result = await loadTutorContext(admin, QUESTION_ID, USER_ID);
  assertEquals(result.ok, true);
  assertEquals(admin.calls, [{ name: "get_tutor_context", args: { p_question_id: QUESTION_ID, p_user_id: USER_ID } }]);
});

Deno.test("a user who may not be offered the question is refused with 403", async () => {
  const admin = fakeAdmin({ get_tutor_context: () => ({ data: [], error: null }) });
  const result = await loadTutorContext(admin, QUESTION_ID, USER_ID);
  assertEquals(result.ok, false);
  if (!result.ok) assertEquals(result.status, 403);
});

Deno.test("a missing or malformed question id is refused before the database is asked", async () => {
  const admin = fakeAdmin({ get_tutor_context: () => ({ data: [row()], error: null }) });
  for (const bad of [undefined, null, 42, "", "not-a-uuid", `${QUESTION_ID}'; drop table x;--`]) {
    const result = await loadTutorContext(admin, bad, USER_ID);
    assertEquals(result.ok, false);
    if (!result.ok) assertEquals(result.status, 400);
  }
  assertEquals(admin.calls.length, 0);
});

Deno.test("a database error is a 500, not an access decision", async () => {
  const admin = fakeAdmin({ get_tutor_context: () => ({ data: null, error: { message: "boom" } }) });
  const result = await loadTutorContext(admin, QUESTION_ID, USER_ID);
  assertEquals(result.ok, false);
  if (!result.ok) assertEquals(result.status, 500);
});

Deno.test("the rate limit is per user and per hour", async () => {
  const admin = fakeAdmin({ check_rate_limit: () => ({ data: true, error: null }) });
  assertEquals((await checkSessionRate(admin, USER_ID)).ok, true);
  assertEquals(admin.calls[0].args, {
    p_email: `user:${USER_ID}`,
    p_action: "realtime_session",
    p_max_attempts: REALTIME_SESSIONS_PER_USER_PER_HOUR,
    p_window_minutes: 60,
  });
});

Deno.test("over the limit is a 429", async () => {
  const admin = fakeAdmin({ check_rate_limit: () => ({ data: false, error: null }) });
  const result = await checkSessionRate(admin, USER_ID);
  assertEquals(result.ok, false);
  if (!result.ok) assertEquals(result.status, 429);
});

Deno.test("a failing rate-limit check lets the session through", async () => {
  const admin = fakeAdmin({ check_rate_limit: () => ({ data: null, error: { message: "down" } }) });
  assertEquals((await checkSessionRate(admin, USER_ID)).ok, true);
});
