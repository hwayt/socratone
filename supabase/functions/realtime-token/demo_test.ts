// Run with: deno test --no-lock supabase/functions/realtime-token/demo_test.ts
import { assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { checkDemoAccess, clientIp, DEMO_SESSIONS_PER_DAY } from "./demo.ts";

const ID = "00000000-0000-4000-8000-0000000000a1";
const QUESTION = { question_text: "Q", model_answer: "A", hints: [{ text: "H" }] };

// deno-lint-ignore no-explicit-any
function fakeAdmin(over: any = {}) {
  const calls: string[] = [];
  const admin = {
    // deno-lint-ignore require-await
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push(name);
      if (name === "get_demo_question") {
        return { data: over.question === undefined ? [QUESTION] : over.question, error: over.questionError ?? null };
      }
      admin.lastLimitArgs = args;
      return { data: over.withinLimit === undefined ? true : over.withinLimit, error: over.limitError ?? null };
    },
    lastLimitArgs: null as Record<string, unknown> | null,
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        // deno-lint-ignore require-await
        gt: async () => ({ count: over.count === undefined ? 0 : over.count, error: over.countError ?? null }),
      };
      return q;
    },
  };
  return { admin, calls };
}

Deno.test("allows a listed question and returns its content from the server", async () => {
  const { admin } = fakeAdmin();
  const result = await checkDemoAccess(admin, ID, "1.2.3.4");
  assertEquals(result, { ok: true, question: QUESTION });
  assertEquals(admin.lastLimitArgs?.p_email, "demo:1.2.3.4");
});

Deno.test("refuses a question that isn't in the demo, without using the visitor's allowance", async () => {
  const { admin, calls } = fakeAdmin({ question: [] });
  const result = await checkDemoAccess(admin, ID, "1.2.3.4");
  assertEquals(result.ok ? 0 : result.status, 404);
  assertEquals(calls.includes("check_rate_limit"), false);
});

Deno.test("refuses malformed ids before touching the database", async () => {
  for (const bad of [undefined, null, 5, "x", "' OR 1=1", {}]) {
    const { admin, calls } = fakeAdmin();
    const result = await checkDemoAccess(admin, bad, "1.2.3.4");
    assertEquals(result.ok ? 0 : result.status, 400);
    assertEquals(calls.length, 0);
  }
});

Deno.test("refuses when the visitor is over their limit", async () => {
  const { admin } = fakeAdmin({ withinLimit: false });
  const result = await checkDemoAccess(admin, ID, "1.2.3.4");
  assertEquals(result.ok ? 0 : result.status, 429);
});

Deno.test("refuses at the global daily cap, without using the visitor's allowance", async () => {
  const { admin, calls } = fakeAdmin({ count: DEMO_SESSIONS_PER_DAY });
  const result = await checkDemoAccess(admin, ID, "1.2.3.4");
  assertEquals(result.ok ? 0 : result.status, 429);
  assertEquals(calls.includes("check_rate_limit"), false);

  const under = fakeAdmin({ count: DEMO_SESSIONS_PER_DAY - 1 });
  assertEquals((await checkDemoAccess(under.admin, ID, "1.2.3.4")).ok, true);
});

Deno.test("fails closed whenever a limit can't be checked", async () => {
  const cases = [
    { questionError: { message: "down" } },
    { countError: { message: "down" } },
    { count: null },
    { limitError: { message: "down" } },
    { withinLimit: null },
  ];
  for (const over of cases) {
    const { admin } = fakeAdmin(over);
    const result = await checkDemoAccess(admin, ID, "1.2.3.4");
    assertEquals(result.ok, false, JSON.stringify(over));
  }
});

Deno.test("clientIp prefers the most trustworthy header", () => {
  const req = (h: Record<string, string>) => new Request("http://x/", { headers: h });
  assertEquals(clientIp(req({ "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "9.9.9.9" })), "1.1.1.1");
  assertEquals(clientIp(req({ "x-real-ip": "2.2.2.2", "x-forwarded-for": "9.9.9.9" })), "2.2.2.2");
  assertEquals(clientIp(req({ "x-forwarded-for": "3.3.3.3, 4.4.4.4" })), "3.3.3.3");
  assertEquals(clientIp(req({})), "unknown");
});
