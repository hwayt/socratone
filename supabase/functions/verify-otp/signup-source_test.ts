// Run with: deno test --no-lock supabase/functions/verify-otp/signup-source_test.ts
import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { normalizeSignupSource } from "./signup-source.ts";

Deno.test("whitelisted sources pass, case and spaces ignored", () => {
  assertEquals(normalizeSignupSource("demo"), "demo");
  assertEquals(normalizeSignupSource(" Landing "), "landing");
  assertEquals(normalizeSignupSource("invite"), "invite");
});

Deno.test("anything else is dropped", () => {
  for (const v of ["", "unknown", "facebook", "demo;drop", null, undefined, 3, {}, ["demo"]]) {
    assertEquals(normalizeSignupSource(v), undefined);
  }
});
