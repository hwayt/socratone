// Server copies of the two text helpers the voice tutor's prompt needs, so the prompt can be built from the
// database without trusting the browser. Keep in step with src/lib/inlineImages.ts (speakableText) and
// src/lib/sharedText.ts (withoutSharedContext); speakable_test.ts compares them on sample inputs.

const INCLUDEGRAPHICS = /\\includegraphics\s*(?:\[([^\]]*)\])?\s*\{([^}]+)\}/g;

/** Parses "width=0.6\linewidth, alt={A falling loop}" into its keys. */
export function parseOptions(options: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!options) return out;
  const re = /(\w+)\s*=\s*(\{[^}]*\}|[^,]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(options))) {
    out[m[1]] = m[2].trim().replace(/^\{|\}$/g, "").trim();
  }
  return out;
}

/** Text for the voice tutor: an image becomes a spoken cue (or its alt text) instead of a command and URL. */
export function speakableText(text: string, cue = "(see the diagram on screen)"): string {
  return text.replace(INCLUDEGRAPHICS, (_m, options: string | undefined) => {
    const alt = parseOptions(options).alt;
    return alt ? `(diagram: ${alt})` : cue;
  });
}

const isSpace = (char: string) => /\s/.test(char);
const isWordChar = (char: string) => /[\p{L}\p{N}]/u.test(char);

/** Returns `text` without `prefix` at its start, ignoring whitespace differences, or null if it doesn't start with it. */
function withoutPrefix(text: string, prefix: string): string | null {
  let t = 0;
  let p = 0;
  let matched = 0;
  while (p < prefix.length) {
    if (isSpace(prefix[p])) {
      p++;
    } else if (t < text.length && isSpace(text[t])) {
      t++;
    } else if (t < text.length && text[t] === prefix[p]) {
      t++;
      p++;
      matched++;
    } else {
      return null;
    }
  }
  // "Let x" isn't the start of "Let xy"
  if (matched === 0 || (t < text.length && isWordChar(text[t]) && isWordChar(text[t - 1]))) return null;
  return text.slice(t).trimStart();
}

/**
 * Part text for display beneath the shared context boxes. Some stored parts repeat the shared
 * context at their start, which then appears twice. Parts that don't are returned unchanged.
 */
export function withoutSharedContext(partText: string, sharedTexts: Array<string | null | undefined>): string {
  let result = partText;
  for (const shared of sharedTexts) {
    if (!shared) continue;
    result = withoutPrefix(result, shared) ?? result;
  }
  return result;
}
