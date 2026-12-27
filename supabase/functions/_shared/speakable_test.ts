// Run with: deno test --no-lock supabase/functions/_shared/speakable_test.ts
// The server copies must behave exactly like the ones in src/lib that the browser used to run.
import { assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { speakableText as serverSpeakable, withoutSharedContext as serverShared } from "./speakable.ts";
import { speakableText as clientSpeakable } from "../../../src/lib/inlineImages.ts";
import { withoutSharedContext as clientShared } from "../../../src/lib/sharedText.ts";

const SPEAKABLE = [
  "",
  "No diagram here.",
  "See \\includegraphics{/images/a.png} then solve.",
  "\\includegraphics[width=0.6\\linewidth, alt={A falling loop}]{https://example.com/d.png} and more",
  "Two: \\includegraphics[alt={one}]{/a.png} and \\includegraphics{/b.png}.",
  "\\includegraphics[credit=Someone, licence=CC-BY]{/c.png}",
];

Deno.test("speakableText matches the browser version", () => {
  for (const t of SPEAKABLE) assertEquals(serverSpeakable(t), clientSpeakable(t));
});

const SHARED: Array<[string, Array<string | null | undefined>]> = [
  ["A ball rolls. How fast is it at the bottom?", ["A ball rolls."]],
  ["How fast is it at the bottom?", ["A ball rolls."]],
  ["Let xy be small", ["Let x"]],
  ["  Spaced   out text here", ["Spaced out"]],
  ["Anything", [null, undefined, ""]],
];

Deno.test("withoutSharedContext matches the browser version", () => {
  for (const [part, shared] of SHARED) assertEquals(serverShared(part, shared), clientShared(part, shared));
});
