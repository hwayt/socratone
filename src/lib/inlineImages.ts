/**
 * Inline images in LaTeX-format content: \includegraphics[width=0.6\linewidth, alt={...}]{https://...}
 * puts the image at that point in the text (question, hint, model answer, guide), instead of in the
 * grid of attached images below it.
 *
 * Options: width (0.6\linewidth, 8cm, 300px, 60%), alt (a description, also given to the AI tutor),
 * credit (a caption such as a photo credit) with optional creditUrl, and licence with licenceUrl.
 *
 * Only https URLs and site paths ("/course-images/...") are rendered; anything else is dropped. The
 * voice tutor never sees the command: speakableText replaces it with its description or a short cue,
 * and the credit is never read out.
 */

const INCLUDEGRAPHICS = /\\includegraphics\s*(?:\[([^\]]*)\])?\s*\{([^}]+)\}/g;

const escapeAttr = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** CSS max-width for a LaTeX width option: 0.6\linewidth, 0.6\textwidth, 8cm, 300px or 60%. */
export function widthToCss(width: string | undefined): string | null {
  if (!width) return null;
  const w = width.trim();
  let m = w.match(/^(\d*\.?\d+)\s*\\(?:line|text|column)width$/);
  if (m) return `${Math.min(100, Math.round(parseFloat(m[1]) * 100))}%`;
  m = w.match(/^(\d*\.?\d+)\s*(cm|mm|in|px|pt|%)$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const px = { cm: 37.8, mm: 3.78, in: 96, px: 1, pt: 4 / 3 } as Record<string, number>;
  return m[2] === "%" ? `${Math.min(100, n)}%` : `${Math.round(n * px[m[2]])}px`;
}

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

const SAFE_URL = /^(?:https:\/\/|\/(?!\/))[^\s"'<>\\]+$/;
const isSafeSrc = (src: string) => SAFE_URL.test(src.trim());

/** Replaces each \includegraphics with an <img>, or removes it when the source is not an https URL. */
export function renderIncludeGraphics(text: string): string {
  return text.replace(INCLUDEGRAPHICS, (_match, options: string | undefined, src: string) => {
    if (!isSafeSrc(src)) return "";
    const opts = parseOptions(options);
    const width = widthToCss(opts.width);
    const alt = opts.alt ?? "Diagram";
    // White behind the image: diagrams are often transparent PNGs drawn in black, unreadable in dark mode
    const style = `max-width:${width ?? "100%"};width:100%;height:auto;background:#fff`;
    const img = `<img src="${escapeAttr(src.trim())}" alt="${escapeAttr(alt)}" loading="lazy" class="inline-diagram mx-auto block rounded" style="${style}" />`;
    const link = (text: string, url: string | undefined) =>
      url && isSafeSrc(url) ? `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer" class="underline">${escapeAttr(text)}</a>` : escapeAttr(text);
    let caption = "";
    if (opts.credit) {
      caption = link(opts.credit, opts.creditUrl);
      if (opts.licence) caption += ` (${link(opts.licence, opts.licenceUrl)})`;
    }
    return `<figure class="my-4 mx-auto" style="max-width:${width ?? "100%"}">${img}${caption ? `<figcaption class="text-xs text-muted-foreground text-center mt-1">${caption}</figcaption>` : ""}</figure>`;
  });
}

export const hasInlineImages = (text: string | null | undefined) => !!text && /\\includegraphics\b/.test(text);

/** Text for the voice tutor: an image becomes a spoken cue (or its alt text) instead of a command and URL. */
export function speakableText(text: string, cue = "(see the diagram on screen)"): string {
  return text.replace(INCLUDEGRAPHICS, (_m, options: string | undefined) => {
    const alt = parseOptions(options).alt;
    return alt ? `(diagram: ${alt})` : cue;
  });
}
