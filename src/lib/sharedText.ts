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
