// The browser's turn detection logic. It lives in src/, and is tested here because Deno is the only
// test runner in the repo. Not part of the deployed function: index.ts doesn't import this.
// Run with: deno test --no-lock supabase/functions/realtime-token/turn-controller_test.ts
import { assert, assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { TurnController } from "../../../src/utils/turnController.ts";

const BASE = { type: "server_vad", threshold: 0.75, prefix_padding_ms: 500, silence_duration_ms: 3500 };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// deno-lint-ignore no-explicit-any
type Sent = any;

function setup(over: { open?: () => boolean; safety?: number; failsafe?: number } = {}) {
  const sent: Sent[] = [];
  const c = new TurnController({
    send: (e) => {
      if (over.open && !over.open()) return false;
      sent.push(e);
      return true;
    },
    responseSafetyNetMs: over.safety ?? 10_000,
    stillPlayingFailsafeMs: over.failsafe ?? 10_000,
  });
  c.setBase(BASE);
  const emit = (...types: string[]) => types.forEach((type) => c.handleEvent({ type }));
  const updates = () => sent.filter((e) => e.type === "session.update");
  const last = () => updates().at(-1)?.session.audio.input.turn_detection;
  return { c, sent, emit, updates, last };
}

// The first event sends the settings explicitly, so counts below include that one update.
const SPEAKING = ["response.created", "output_audio_buffer.started", "response.output_audio.delta", "response.output_audio_transcript.delta"];

Deno.test("reported bug: late transcript text after the audio ends can't turn replies off", () => {
  const { c, emit, last, updates } = setup();
  emit(...SPEAKING);
  assertEquals(last(), null);
  emit("response.output_audio.done", "response.output_audio_transcript.delta", "response.done", "output_audio_buffer.stopped");
  assertEquals(last().create_response, true);
  assertEquals(updates().length, 3, "initial, off once, on once, however many events arrive");
  emit("response.output_audio_transcript.delta");
  assertEquals(last().create_response, true);
  assertEquals(updates().length, 3);
  c.dispose();
});

Deno.test("reported bug: output_audio_buffer.stopped after response.done sends no stale update", () => {
  const { c, emit, last, updates } = setup();
  emit(...SPEAKING, "response.done");
  assertEquals(last(), null, "audio is still playing, so keep listening off");
  assertEquals(updates().length, 2);
  emit("output_audio_buffer.stopped");
  assertEquals(last().create_response, true);
  assertEquals(last().silence_duration_ms, 3500);
  assertEquals(updates().length, 3);
  c.dispose();
});

Deno.test("settings stay correct for every order the end-of-turn events can arrive in", () => {
  const ends = ["response.output_audio.done", "response.output_audio_transcript.delta", "response.output_audio_transcript.done", "response.done", "output_audio_buffer.stopped"];
  const permute = (a: string[]): string[][] => a.length < 2 ? [a] : a.flatMap((x, i) => permute([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
  for (const order of permute(ends)) {
    const { c, emit, last } = setup();
    emit(...SPEAKING, ...order);
    assertEquals(last().create_response, true, order.join(" > "));
    assertEquals(last().interrupt_response, true, order.join(" > "));
    c.dispose();
  }
});

Deno.test("replies stay on across many turns", () => {
  const { c, emit, last, updates } = setup();
  for (let i = 0; i < 5; i++) {
    emit("input_audio_buffer.speech_started", "input_audio_buffer.speech_stopped", "input_audio_buffer.committed");
    emit(...SPEAKING, "response.output_audio.done", "response.output_audio_transcript.delta", "response.done", "output_audio_buffer.stopped");
    assertEquals(last().create_response, true, `turn ${i}`);
  }
  assert(updates().length <= 11, "initial, then off and on per turn");
  c.dispose();
});

Deno.test("nothing is resent when nothing changed", () => {
  const { c, emit, updates } = setup();
  emit("input_audio_buffer.speech_stopped");
  const count = updates().length;
  emit("input_audio_buffer.speech_stopped", "input_audio_buffer.speech_stopped");
  assertEquals(updates().length, count);
  c.dispose();
});

Deno.test("an update the channel couldn't send is sent later", () => {
  let open = false;
  const { c, emit, last } = setup({ open: () => open });
  emit(...SPEAKING);
  assertEquals(last(), undefined);
  open = true;
  emit("response.done", "output_audio_buffer.stopped");
  assertEquals(last().create_response, true);
  c.dispose();
});

Deno.test("hold: replies off through an AI turn, back on at release, reply once to held speech", () => {
  const { c, sent, emit, last } = setup();
  c.hold();
  assertEquals(last().create_response, false);
  assertEquals(last().interrupt_response, false);
  emit(...SPEAKING, "response.done", "output_audio_buffer.stopped");
  assertEquals(last().create_response, false, "an AI turn mustn't drop the hold");
  emit("input_audio_buffer.speech_started", "input_audio_buffer.speech_stopped", "input_audio_buffer.committed");
  c.release();
  assertEquals(last().create_response, true);
  assertEquals(sent.filter((e) => e.type === "response.create").length, 1);
  c.dispose();
});

Deno.test("hold: release with no speech doesn't make the AI talk, and mid-sentence leaves it to VAD", () => {
  const a = setup();
  a.c.hold();
  a.c.release();
  assertEquals(a.sent.filter((e) => e.type === "response.create").length, 0);
  a.c.dispose();

  const b = setup();
  b.c.hold();
  b.emit("input_audio_buffer.speech_started");
  b.c.release();
  assertEquals(b.sent.filter((e) => e.type === "response.create").length, 0);
  b.c.dispose();
});

Deno.test("hold: a reply that has only just started is cancelled, one already speaking isn't", () => {
  const a = setup();
  a.emit("response.created");
  a.c.hold();
  assertEquals(a.sent.filter((e) => e.type === "response.cancel").length, 1);
  a.c.dispose();

  const b = setup();
  b.emit(...SPEAKING);
  b.c.hold();
  assertEquals(b.sent.filter((e) => e.type === "response.cancel").length, 0);
  b.c.dispose();
});

Deno.test("safety net: a committed turn with no reply gets a response.create, and the settings again", async () => {
  const { c, sent, emit, last } = setup({ safety: 20 });
  emit("input_audio_buffer.speech_started", "input_audio_buffer.speech_stopped", "input_audio_buffer.committed");
  await wait(40);
  assertEquals(sent.filter((e) => e.type === "response.create").length, 1);
  assertEquals(last().create_response, true);
  c.dispose();
});

Deno.test("safety net: stays quiet when the server replies, the student resumes, or replies are held", async () => {
  const replied = setup({ safety: 20 });
  replied.emit("input_audio_buffer.committed", "response.created");
  const spoke = setup({ safety: 20 });
  spoke.emit("input_audio_buffer.committed", "input_audio_buffer.speech_started");
  const held = setup({ safety: 20 });
  held.c.hold();
  held.emit("input_audio_buffer.committed");
  const inProgress = setup({ safety: 20 });
  inProgress.emit("response.created", "input_audio_buffer.committed");
  await wait(40);
  for (const s of [replied, spoke, held, inProgress]) {
    assertEquals(s.sent.filter((e) => e.type === "response.create").length, 0);
    s.c.dispose();
  }
});

Deno.test("safety net: waits for playback to finish instead of talking over it", async () => {
  const { c, sent, emit } = setup({ safety: 15 });
  emit("output_audio_buffer.started", "input_audio_buffer.committed");
  await wait(30);
  assertEquals(sent.filter((e) => e.type === "response.create").length, 0);
  emit("output_audio_buffer.stopped");
  await wait(30);
  assertEquals(sent.filter((e) => e.type === "response.create").length, 1);
  c.dispose();
});

Deno.test("failsafe: if the stopped event never arrives, listening comes back", async () => {
  const { c, emit, last } = setup({ failsafe: 20 });
  emit(...SPEAKING, "response.done");
  assertEquals(last(), null);
  await wait(40);
  assertEquals(last().create_response, true);
  c.dispose();
});

Deno.test("without settings from the server it leaves the session alone", () => {
  const sent: Sent[] = [];
  const c = new TurnController({ send: (e) => (sent.push(e), true), responseSafetyNetMs: 10_000 });
  ["response.created", "response.output_audio.delta", "response.done"].forEach((type) => c.handleEvent({ type }));
  c.hold();
  assertEquals(sent, []);
  assertEquals(c.canHold, false);
  c.dispose();
});
