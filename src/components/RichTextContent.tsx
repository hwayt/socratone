import { useEffect, useRef } from 'react';
import DOMPurify from 'dompurify';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface RichTextContentProps {
  content: string;
  className?: string;
}

// Content is written by course authors and shown to other users, including anonymous visitors
const SANITIZE_CONFIG = {
  ADD_ATTR: ['target'],
  FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'option'],
};

// Convert LaTeX to HTML for display
function latexToDisplayHtml(latex: string): string {
  if (!latex) return '';
  
  let html = latex;
  
  // Convert LaTeX formatting to HTML
  // textbf -> strong
  html = html.replace(/\\textbf\{([^}]*)\}/g, '<strong>$1</strong>');
  // textit -> em
  html = html.replace(/\\textit\{([^}]*)\}/g, '<em>$1</em>');
  // underline -> u
  html = html.replace(/\\underline\{([^}]*)\}/g, '<u>$1</u>');
  
  // Sections to headings
  html = html.replace(/\\section\*?\{([^}]*)\}/g, '<h1>$1</h1>');
  html = html.replace(/\\subsection\*?\{([^}]*)\}/g, '<h2>$1</h2>');
  html = html.replace(/\\subsubsection\*?\{([^}]*)\}/g, '<h3>$1</h3>');
  
  // Alignment environments
  html = html.replace(/\\begin\{center\}([\s\S]*?)\\end\{center\}/g, '<p style="text-align: center">$1</p>');
  html = html.replace(/\\begin\{flushright\}([\s\S]*?)\\end\{flushright\}/g, '<p style="text-align: right">$1</p>');
  
  // Lists
  html = html.replace(/\\begin\{itemize\}([\s\S]*?)\\end\{itemize\}/g, (_, content) => {
    const items = content.split(/\\item\s*/).filter(item => item.trim());
    return `<ul>${items.map(item => `<li>${item.trim()}</li>`).join('')}</ul>`;
  });
  html = html.replace(/\\begin\{enumerate\}([\s\S]*?)\\end\{enumerate\}/g, (_, content) => {
    const items = content.split(/\\item\s*/).filter(item => item.trim());
    return `<ol>${items.map(item => `<li>${item.trim()}</li>`).join('')}</ol>`;
  });
  
  // Line breaks
  html = html.replace(/\\\\/g, '<br>');
  
  // Convert inline math $...$ to span with data-math for KaTeX rendering
  html = html.replace(/\$([^$]+)\$/g, (_, math) => {
    return `<span class="math-inline" data-math="${encodeURIComponent(math)}"></span>`;
  });
  
  // Convert double newlines to paragraph breaks (preserve intentional blank paragraphs)
  const rawParagraphs = html.split(/\n\n/);
  while (rawParagraphs.length && rawParagraphs[0].trim() === '') rawParagraphs.shift();
  while (rawParagraphs.length && rawParagraphs[rawParagraphs.length - 1].trim() === '') rawParagraphs.pop();

  if (rawParagraphs.length > 0) {
    html = rawParagraphs
      .map((p) => {
        const trimmed = p.trim();

        if (
          trimmed.startsWith('<h') ||
          trimmed.startsWith('<ul') ||
          trimmed.startsWith('<ol') ||
          trimmed.startsWith('<p')
        ) {
          return trimmed;
        }

        if (!trimmed) return '<p><br /></p>';

        return `<p>${trimmed}</p>`;
      })
      .join('');
  }
  
  // Unescape special characters
  html = html.replace(/\\textbackslash\{\}/g, '\\');
  html = html.replace(/\\([&%$#_{}])/g, '$1');
  html = html.replace(/\\textasciitilde\{\}/g, '~');
  html = html.replace(/\\textasciicircum\{\}/g, '^');
  
  return html;
}

const RichTextContent = ({ content, className = '' }: RichTextContentProps) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Detect content type: HTML vs LaTeX
  // HTML detection: has common HTML tags
  const hasHtmlTags = content && (
    content.includes('<p>') ||
    content.includes('<p ') ||
    content.includes('<div>') ||
    content.includes('<strong>') ||
    content.includes('<em>') ||
    content.includes('<ul>') ||
    content.includes('<ol>') ||
    content.includes('<h1>') ||
    content.includes('<h2>') ||
    content.includes('<h3>')
  );
  
  // LaTeX detection: has LaTeX commands but no HTML tags
  const hasLatexCommands = content && (
    content.includes('\\textbf') ||
    content.includes('\\textit') ||
    content.includes('\\underline{') ||
    content.includes('\\section') ||
    content.includes('\\subsection') ||
    content.includes('\\begin{') ||
    content.includes('\\frac') ||
    content.includes('\\sqrt') ||
    content.includes('\\sum') ||
    content.includes('\\int')
  );
  
  // If it has HTML tags, use as HTML directly
  // If it has LaTeX commands without HTML, convert LaTeX to HTML
  // If it has math expressions ($...$) and no HTML, treat as LaTeX
  const hasMathNoHtml = content && content.includes('$') && !hasHtmlTags;
  const isLatex = !hasHtmlTags && (hasLatexCommands || hasMathNoHtml);

  // Convert LaTeX to HTML, or use as-is if already HTML. Both paths can carry author HTML.
  const displayHtml = content
    ? DOMPurify.sanitize(isLatex ? latexToDisplayHtml(content) : content, SANITIZE_CONFIG)
    : '';

  useEffect(() => {
    if (!containerRef.current) return;

    // Find all math spans and render them with KaTeX
    const mathElements = containerRef.current.querySelectorAll('.math-inline');
    mathElements.forEach((el) => {
      const mathData = el.getAttribute('data-math');
      if (mathData) {
        try {
          const latex = decodeURIComponent(mathData);
          katex.render(latex, el as HTMLElement, {
            throwOnError: false,
            displayMode: false,
          });
        } catch (e) {
          console.error('KaTeX render error:', e);
        }
      }
    });

    // Also handle inline $...$ syntax for backwards compatibility
    const walkTextNodes = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent || '';
        const regex = /\$([^$]+)\$/g;
        let match;
        const matches: { start: number; end: number; latex: string }[] = [];
        
        while ((match = regex.exec(text)) !== null) {
          matches.push({
            start: match.index,
            end: match.index + match[0].length,
            latex: match[1],
          });
        }

        if (matches.length > 0 && node.parentNode) {
          const fragment = document.createDocumentFragment();
          let lastIndex = 0;

          matches.forEach(({ start, end, latex }) => {
            // Add text before the match
            if (start > lastIndex) {
              fragment.appendChild(document.createTextNode(text.slice(lastIndex, start)));
            }

            // Create and render the math span
            const mathSpan = document.createElement('span');
            mathSpan.className = 'math-rendered';
            try {
              katex.render(latex, mathSpan, {
                throwOnError: false,
                displayMode: false,
              });
            } catch (e) {
              mathSpan.textContent = `$${latex}$`;
            }
            fragment.appendChild(mathSpan);

            lastIndex = end;
          });

          // Add remaining text
          if (lastIndex < text.length) {
            fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
          }

          node.parentNode.replaceChild(fragment, node);
        }
      } else if (node.nodeType === Node.ELEMENT_NODE && !['SCRIPT', 'STYLE'].includes(node.nodeName)) {
        // Process child nodes (make a copy of childNodes since we're modifying the DOM)
        const children = Array.from(node.childNodes);
        children.forEach(walkTextNodes);
      }
    };

    walkTextNodes(containerRef.current);
  }, [displayHtml]);

  return (
    <div
      ref={containerRef}
      className={`rich-text-content prose prose-sm max-w-none dark:prose-invert ${className}`}
      dangerouslySetInnerHTML={{ __html: displayHtml }}
    />
  );
};

export default RichTextContent;
