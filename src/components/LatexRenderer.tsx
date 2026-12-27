import katex from 'katex';
import DOMPurify from 'dompurify';
import 'katex/dist/katex.min.css';
import { renderIncludeGraphics } from '@/lib/inlineImages';

interface LatexRendererProps {
  content: string;
  className?: string;
}

// KaTeX configuration with additional macros and settings
const katexOptions = {
  throwOnError: false,
  strict: false,
  trust: true,
  macros: {
    // Custom macros for common operations
    "\\R": "\\mathbb{R}",
    "\\N": "\\mathbb{N}",
    "\\Z": "\\mathbb{Z}",
    "\\Q": "\\mathbb{Q}",
    "\\C": "\\mathbb{C}",
    "\\d": "\\mathrm{d}",
    "\\diff": "\\mathrm{d}",
    "\\e": "\\mathrm{e}",
    "\\abs": "\\left|#1\\right|",
    "\\norm": "\\left\\|#1\\right\\|",
    "\\set": "\\left\\{#1\\right\\}",
    "\\eval": "\\left.#1\\right|",
    "\\pd": "\\frac{\\partial #1}{\\partial #2}",
    "\\dv": "\\frac{\\mathrm{d} #1}{\\mathrm{d} #2}",
    "\\ddv": "\\frac{\\mathrm{d}^2 #1}{\\mathrm{d} #2^2}",
  }
};

// Pre-process list environments to handle math inside list items
function preprocessListEnvironments(content: string): string {
  let processed = content;
  
  // Handle \begin{itemize}...\end{itemize}
  processed = processed.replace(/\\begin\{itemize\}([\s\S]*?)\\end\{itemize\}/g, (match, items) => {
    const listItems = items
      .split(/\\item\s*/)
      .filter((item: string) => item.trim())
      .map((item: string) => `<li class="ml-4">${item.trim()}</li>`)
      .join('\n');
    return `<ul class="list-disc list-inside my-4 space-y-2">${listItems}</ul>`;
  });
  
  // Handle \begin{enumerate}...\end{enumerate}
  processed = processed.replace(/\\begin\{enumerate\}([\s\S]*?)\\end\{enumerate\}/g, (match, items) => {
    const listItems = items
      .split(/\\item\s*/)
      .filter((item: string) => item.trim())
      .map((item: string) => `<li class="ml-4">${item.trim()}</li>`)
      .join('\n');
    return `<ol class="list-decimal list-inside my-4 space-y-2">${listItems}</ol>`;
  });
  
  return processed;
}

// Process structural LaTeX in TEXT only (not math)
function processTextLatex(text: string): string {
  // Inline images first, so their options (e.g. width=0.6\linewidth) are not touched by the rules below
  let processed = renderIncludeGraphics(text);
  
  // Handle \section{...}
  processed = processed.replace(/\\section\{([^}]+)\}/g, '<h2 class="text-2xl font-bold mt-6 mb-4">$1</h2>');
  processed = processed.replace(/\\section\*\{([^}]+)\}/g, '<h2 class="text-2xl font-bold mt-6 mb-4">$1</h2>');
  
  // Handle \subsection{...}
  processed = processed.replace(/\\subsection\{([^}]+)\}/g, '<h3 class="text-xl font-semibold mt-4 mb-3">$1</h3>');
  processed = processed.replace(/\\subsection\*\{([^}]+)\}/g, '<h3 class="text-xl font-semibold mt-4 mb-3">$1</h3>');
  
  // Handle \textbf{...}
  processed = processed.replace(/\\textbf\{([^}]+)\}/g, '<strong>$1</strong>');
  
  // Handle \textit{...}
  processed = processed.replace(/\\textit\{([^}]+)\}/g, '<em>$1</em>');
  
  // Handle \emph{...}
  processed = processed.replace(/\\emph\{([^}]+)\}/g, '<em>$1</em>');
  
  // Handle \underline{...}
  processed = processed.replace(/\\underline\{([^}]+)\}/g, '<u>$1</u>');
  
  // Handle \href{url}{text}
  processed = processed.replace(/\\href\{([^}]+)\}\{([^}]+)\}/g, '<a href="$1" target="_blank" rel="noopener noreferrer" class="text-primary underline hover:text-primary/80">$2</a>');
  
  // Handle \url{...}
  processed = processed.replace(/\\url\{([^}]+)\}/g, '<a href="$1" target="_blank" rel="noopener noreferrer" class="text-primary underline hover:text-primary/80 break-all">$1</a>');
  
  // Note: enumerate and itemize are now handled in preprocessListEnvironments before tokenization
  
  // Handle standalone \item (numbered list fallback)
  processed = processed.replace(/^(\d+)\)\s+/gm, '<span class="font-medium">$1.</span> ');
  
  // Handle \\ for line breaks
  processed = processed.replace(/\\\\/g, '<br />');
  
  // Handle \newline
  processed = processed.replace(/\\newline/g, '<br />');
  
  // Handle \par for paragraph breaks
  processed = processed.replace(/\\par\s*/g, '</p><p class="my-4">');
  
  // Handle blank lines as paragraph breaks
  processed = processed.replace(/\n\n+/g, '</p><p class="my-4">');
  
  return processed;
}

// Sanitize HTML to prevent XSS attacks - includes KaTeX-generated elements
function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, { 
    ALLOWED_TAGS: ['strong', 'em', 'br', 'u', 'h2', 'h3', 'h4', 'p', 'ol', 'ul', 'li', 'a', 'span', 'div', 'img', 'figure', 'figcaption',
      // KaTeX elements (MathML)
      'math', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'msub', 'msup', 'msubsup', 'mfrac', 'msqrt', 
      'mroot', 'mover', 'munder', 'munderover', 'mtable', 'mtr', 'mtd', 'mtext', 'mspace', 'annotation',
      // SVG elements used by KaTeX for rendering sqrt, fractions, etc.
      'svg', 'line', 'path', 'rect', 'g', 'use', 'defs', 'symbol', 'clipPath'],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'class', 'style', 'encoding', 'xmlns', 'mathvariant', 
      'stretchy', 'fence', 'separator', 'lspace', 'rspace', 'columnalign', 'rowalign', 'columnspacing',
      'rowspacing', 'columnlines', 'rowlines', 'frame', 'framespacing', 'equalrows', 'equalcolumns',
      'displaystyle', 'scriptlevel', 'width', 'height', 'depth', 'minsize', 'maxsize', 'movablelimits',
      'accent', 'accentunder', 'align', 'linethickness', 'notation', 'voffset', 'open', 'close',
      'aria-hidden', 'src', 'alt', 'loading',
      // SVG attributes
      'viewBox', 'preserveAspectRatio', 'fill', 'stroke', 'stroke-width', 'd', 'x', 'y', 'x1', 'x2', 
      'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'transform', 'xlink:href', 'clip-path', 'id']
  });
}

// Render math to HTML string using KaTeX
function renderMathToHtml(math: string, displayMode: boolean): string {
  try {
    return katex.renderToString(math, {
      ...katexOptions,
      displayMode,
      output: 'html' // Use HTML output for better compatibility
    });
  } catch (e) {
    // On error, escape HTML entities and return error message
    const escaped = math
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const errorMsg = e instanceof Error ? e.message : 'LaTeX parse error';
    return `<span class="text-destructive text-sm"><strong>LaTeX Error:</strong> ${errorMsg}</span>`;
  }
}

// Decode HTML entities that may have been double-escaped
function decodeHtmlEntities(text: string): string {
  const textArea = document.createElement('textarea');
  textArea.innerHTML = text;
  return textArea.value;
}

// True if position `end` of `text` falls inside $...$ or $$...$$. Backslash-escaped characters are skipped.
function isInsideMath(text: string, end: number): boolean {
  let open: '' | '$' | '$$' = '';
  for (let i = 0; i < end; i++) {
    if (text[i] === '\\') {
      i++;
    } else if (text[i] === '$') {
      const isDouble = text[i + 1] === '$' && i + 1 < end;
      if (isDouble && open !== '$') {
        open = open === '$$' ? '' : '$$';
        i++;
      } else {
        open = open === '$' ? '' : '$';
      }
    }
  }
  return open !== '';
}

// Process content with math rendered as HTML strings
function processContentToHtml(content: string): string {
  // First, decode any HTML entities that might have been escaped
  let processed = decodeHtmlEntities(content);
  // Pre-process list environments
  processed = preprocessListEnvironments(processed);
  
  // Convert LaTeX delimiters to consistent format
  processed = processed.replace(/\\\[([\s\S]*?)\\\]/g, '$$$$$$1$$$$');
  processed = processed.replace(/\\\(([\s\S]*?)\\\)/g, '$$$1$$');
  processed = processed.replace(/\\begin\{equation\*?\}([\s\S]*?)\\end\{equation\*?\}/g, '$$$$1$$');
  processed = processed.replace(/\\begin\{align\*?\}([\s\S]*?)\\end\{align\*?\}/g, '$$\\begin{aligned}$1\\end{aligned}$$');
  processed = processed.replace(/\\begin\{gather\*?\}([\s\S]*?)\\end\{gather\*?\}/g, '$$\\begin{gathered}$1\\end{gathered}$$');
  
  // Convert tabular to array and clean both up for KaTeX. Only add $$ when the environment is not
  // already inside math, otherwise the doubled delimiters leave it as raw text or a KaTeX error.
  const source = processed;
  processed = source.replace(/\\begin\{(tabular|array)\}(\{[^}]*\})?([\s\S]*?)\\end\{\1\}/g, (match, _env, colSpec, content, offset) => {
    // Clean up content for KaTeX: remove \hline (not well supported), normalize whitespace
    const cleanContent = content
      .replace(/\\hline\s*/g, '') // Remove \hline commands
      .replace(/^\s+/gm, '') // Remove leading whitespace on each line
      .trim();
    const array = '\\begin{array}' + (colSpec || '{c}') + cleanContent + '\\end{array}';
    return isInsideMath(source, offset) ? array : '$$' + array + '$$';
  });

  // Process display math first ($$...$$)
  processed = processed.replace(/\$\$([\s\S]*?)\$\$/g, (match, math) => {
    if (math.trim()) {
      return `<div class="my-4">${renderMathToHtml(math, true)}</div>`;
    }
    return '';
  });
  
  // Process inline math ($...$)
  processed = processed.replace(/\$([^$]+)\$/g, (match, math) => {
    if (math.trim()) {
      return renderMathToHtml(math, false);
    }
    return '';
  });
  
  // Process structural LaTeX (textbf, textit, etc.)
  processed = processTextLatex(processed);
  
  return processed;
}

export const LatexRenderer = ({ content, className = "" }: LatexRendererProps) => {
  // Process all content to HTML (including math) and sanitize once
  const htmlContent = processContentToHtml(content);
  const sanitized = sanitizeHtml(htmlContent);

  return (
    <div className={`latex-content ${className}`}>
      <div className="my-4" dangerouslySetInnerHTML={{ __html: sanitized }} />
    </div>
  );
};
