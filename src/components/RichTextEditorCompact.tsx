import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import Underline from '@tiptap/extension-underline';
import { Button } from '@/components/ui/button';
import { 
  Bold, 
  Italic, 
  Underline as UnderlineIcon, 
  List,
  ListOrdered,
  Sigma
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useState, useEffect, useCallback, useRef } from 'react';
import 'katex/dist/katex.min.css';
import katex from 'katex';

interface RichTextEditorCompactProps {
  content: string;
  onChange: (latex: string) => void;
  placeholder?: string;
  rows?: number;
}

// Common math templates for quick insertion
const mathTemplates = [
  { label: 'Fraction', template: '\\frac{a}{b}', description: 'a/b' },
  { label: 'Square root', template: '\\sqrt{x}', description: '√x' },
  { label: 'Power', template: 'x^{2}', description: 'x²' },
  { label: 'Subscript', template: 'x_{i}', description: 'xᵢ' },
  { label: 'Sum', template: '\\sum_{i=1}^{n}', description: 'Σ' },
  { label: 'Integral', template: '\\int_{a}^{b}', description: '∫' },
  { label: 'Pi', template: '\\pi', description: 'π' },
  { label: 'Infinity', template: '\\infty', description: '∞' },
  { label: 'Greater/Equal', template: '\\geq', description: '≥' },
  { label: 'Less/Equal', template: '\\leq', description: '≤' },
];

// Convert HTML to LaTeX
function htmlToLatex(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = html;
  return processNode(div);
}

function processNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent || '';
  }
  
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }
  
  const el = node as Element;
  const tagName = el.tagName.toLowerCase();
  const children = Array.from(el.childNodes).map(processNode).join('');
  
  switch (tagName) {
    case 'strong':
    case 'b':
      return `\\textbf{${children}}`;
    case 'em':
    case 'i':
      return `\\textit{${children}}`;
    case 'u':
      return `\\underline{${children}}`;
    case 'p':
      return `${children}\n\n`;
    case 'ul':
      return `\\begin{itemize}\n${children}\\end{itemize}\n\n`;
    case 'ol':
      return `\\begin{enumerate}\n${children}\\end{enumerate}\n\n`;
    case 'li':
      return `\\item ${children}\n`;
    case 'br':
      return '\\\\\n';
    case 'code':
      // Handle math code blocks - the content includes the $ signs
      if (el.classList.contains('math-code')) {
        return children; // Already has $...$
      }
      return children;
    case 'span':
      // Handle math spans - extract the data-math attribute
      if (el.classList.contains('math-inline') || el.classList.contains('math-rendered')) {
        const mathData = el.getAttribute('data-math');
        if (mathData) {
          return `$${decodeURIComponent(mathData)}$`;
        }
      }
      return children;
    default:
      return children;
  }
}

// Render math expression to HTML using KaTeX
function renderMathToHtml(math: string): string {
  try {
    return katex.renderToString(math, {
      throwOnError: false,
      displayMode: false,
    });
  } catch {
    return `<span class="text-destructive">Error</span>`;
  }
}

// Convert LaTeX to HTML for editing - keep math as raw text for editing
function latexToHtml(latex: string): string {
  if (!latex) return '';
  
  let html = latex;
  
  // Convert LaTeX formatting to HTML
  html = html.replace(/\\textbf\{([^}]*)\}/g, '<strong>$1</strong>');
  html = html.replace(/\\textit\{([^}]*)\}/g, '<em>$1</em>');
  html = html.replace(/\\underline\{([^}]*)\}/g, '<u>$1</u>');
  
  // Lists - convert to proper HTML lists
  html = html.replace(/\\begin\{itemize\}([\s\S]*?)\\end\{itemize\}/g, (_, content) => {
    const items = content.split(/\\item\s*/).filter((item: string) => item.trim());
    return `<ul>${items.map((item: string) => `<li>${item.trim()}</li>`).join('')}</ul>`;
  });
  html = html.replace(/\\begin\{enumerate\}([\s\S]*?)\\end\{enumerate\}/g, (_, content) => {
    const items = content.split(/\\item\s*/).filter((item: string) => item.trim());
    return `<ol>${items.map((item: string) => `<li>${item.trim()}</li>`).join('')}</ol>`;
  });
  
  // Line breaks
  html = html.replace(/\\\\/g, '<br>');
  
  // Keep math as styled inline code for visibility - wrap $...$ in a styled span
  html = html.replace(/\$([^$]+)\$/g, '<code class="math-code">$$$1$$</code>');
  
  // Convert double newlines to paragraph breaks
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
  
  return html;
}

// Render content with math for preview
function renderContentPreview(latex: string): string {
  if (!latex) return '';
  
  let html = latex;
  
  // Convert LaTeX formatting to HTML
  html = html.replace(/\\textbf\{([^}]*)\}/g, '<strong>$1</strong>');
  html = html.replace(/\\textit\{([^}]*)\}/g, '<em>$1</em>');
  html = html.replace(/\\underline\{([^}]*)\}/g, '<u>$1</u>');
  
  // Lists
  html = html.replace(/\\begin\{itemize\}([\s\S]*?)\\end\{itemize\}/g, (_, content) => {
    const items = content.split(/\\item\s*/).filter((item: string) => item.trim());
    return `<ul class="list-disc pl-5">${items.map((item: string) => `<li>${item.trim()}</li>`).join('')}</ul>`;
  });
  html = html.replace(/\\begin\{enumerate\}([\s\S]*?)\\end\{enumerate\}/g, (_, content) => {
    const items = content.split(/\\item\s*/).filter((item: string) => item.trim());
    return `<ol class="list-decimal pl-5">${items.map((item: string) => `<li>${item.trim()}</li>`).join('')}</ol>`;
  });
  
  // Line breaks
  html = html.replace(/\\\\/g, '<br>');
  
  // Render inline math $...$
  html = html.replace(/\$([^$]+)\$/g, (_, math) => {
    return renderMathToHtml(math);
  });
  
  // Also detect and render standalone LaTeX commands like \frac{a}{b}
  html = html.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, (match) => {
    return renderMathToHtml(match);
  });
  html = html.replace(/\\sqrt\{([^}]*)\}/g, (match) => {
    return renderMathToHtml(match);
  });
  html = html.replace(/([a-zA-Z0-9]+)\^(\{[^}]+\}|\d)/g, (match) => {
    return renderMathToHtml(match);
  });
  html = html.replace(/([a-zA-Z0-9]+)_(\{[^}]+\}|\d)/g, (match) => {
    return renderMathToHtml(match);
  });
  
  // Replace newlines with <br> for display
  html = html.replace(/\n\n/g, '<br><br>');
  html = html.replace(/\n/g, '<br>');
  
  return html;
}

// Check if content has any math that needs preview
function hasMathContent(latex: string): boolean {
  if (!latex) return false;
  return /\$[^$]+\$|\\frac|\\sqrt|\\sum|\\int|\\pi|\\infty|\^[\d{]|_[\d{]/.test(latex);
}

const RichTextEditorCompact = ({ content, onChange, placeholder, rows = 4 }: RichTextEditorCompactProps) => {
  const [mathDialogOpen, setMathDialogOpen] = useState(false);
  const [mathInput, setMathInput] = useState('');
  const [mathPreview, setMathPreview] = useState('');
  const [mathError, setMathError] = useState('');
  const [showPreview, setShowPreview] = useState(true); // Show preview by default when there's math
  const isInternalUpdate = useRef(false);
  const editorContainerRef = useRef<HTMLDivElement>(null);

  const initialHtml = latexToHtml(content);
  const minHeight = `${rows * 24}px`;

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
    ],
    content: initialHtml,
    onUpdate: ({ editor }) => {
      if (isInternalUpdate.current) return;
      const html = editor.getHTML();
      const latex = htmlToLatex(html);
      onChange(latex);
    },
    editorProps: {
      attributes: {
        class: `prose prose-sm max-w-none dark:prose-invert focus:outline-none p-3`,
        style: `min-height: ${minHeight}`,
      },
    },
  });

  useEffect(() => {
    if (editor) {
      const currentLatex = htmlToLatex(editor.getHTML());
      if (content !== currentLatex) {
        isInternalUpdate.current = true;
        editor.commands.setContent(latexToHtml(content));
        isInternalUpdate.current = false;
      }
    }
  }, [content, editor]);

  useEffect(() => {
    if (!mathInput.trim()) {
      setMathPreview('');
      setMathError('');
      return;
    }

    try {
      const html = katex.renderToString(mathInput, {
        throwOnError: true,
        displayMode: true,
      });
      setMathPreview(html);
      setMathError('');
    } catch (e: any) {
      setMathError(e.message || 'Invalid math expression');
      setMathPreview('');
    }
  }, [mathInput]);

  const insertMath = useCallback(() => {
    if (!editor || !mathInput.trim() || mathError) return;

    // Insert as styled code that shows the LaTeX
    editor.chain().focus().insertContent(`<code class="math-code">$${mathInput}$</code>`).run();
    
    setMathDialogOpen(false);
    setMathInput('');
  }, [editor, mathInput, mathError]);

  const insertTemplate = (template: string) => {
    setMathInput(prev => prev + template);
  };

  if (!editor) {
    return null;
  }

  return (
    <div ref={editorContainerRef} className="border rounded-lg overflow-hidden bg-background rich-text-editor-compact">
      <style>{`
        .rich-text-editor-compact .math-code {
          display: inline;
          background: hsl(var(--primary) / 0.1);
          color: hsl(var(--primary));
          padding: 2px 6px;
          border-radius: 4px;
          font-family: ui-monospace, monospace;
          font-size: 0.9em;
        }
        .rich-text-editor-compact .math-rendered {
          display: inline-block;
          vertical-align: middle;
          background: hsl(var(--muted));
          padding: 2px 6px;
          border-radius: 4px;
          margin: 0 2px;
          cursor: default;
        }
      `}</style>
      {/* Compact Toolbar */}
      <div className="border-b bg-muted/30 p-1.5 flex flex-wrap gap-0.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0"
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="Bold"
        >
          <Bold className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="Italic"
        >
          <Italic className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Underline"
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </Button>
        <div className="w-px h-5 bg-border mx-1 self-center" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          title="Bullet List"
        >
          <List className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          title="Numbered List"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </Button>
        <div className="w-px h-5 bg-border mx-1 self-center" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2"
          onClick={() => setMathDialogOpen(true)}
          title="Insert Math"
        >
          <Sigma className="h-3.5 w-3.5" />
          <span className="text-xs">Math</span>
        </Button>
      </div>

      {/* Editor */}
      <EditorContent editor={editor} />

      {/* Live Preview for Math Content */}
      {hasMathContent(content) && (
        <div className="border-t">
          <button
            type="button"
            className="w-full px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted/50 flex items-center justify-between"
            onClick={() => setShowPreview(!showPreview)}
          >
            <span>📐 Preview with rendered math</span>
            <span>{showPreview ? '▲' : '▼'}</span>
          </button>
          {showPreview && (
            <div 
              className="p-3 bg-muted/20 text-sm prose prose-sm max-w-none dark:prose-invert"
              dangerouslySetInnerHTML={{ __html: renderContentPreview(content) }}
            />
          )}
        </div>
      )}

      {/* Math Dialog */}
      <Dialog open={mathDialogOpen} onOpenChange={setMathDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Insert Math Expression</DialogTitle>
            <DialogDescription>
              Add maths using templates or type LaTeX.
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4">
            <div>
              <Label>Quick Templates</Label>
              <div className="flex flex-wrap gap-1 mt-2">
                {mathTemplates.map((t) => (
                  <Button
                    key={t.template}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => insertTemplate(t.template)}
                    title={t.label}
                    className="text-xs"
                  >
                    {t.description}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <Label htmlFor="math-input-compact">LaTeX Expression</Label>
              <Input
                id="math-input-compact"
                value={mathInput}
                onChange={(e) => setMathInput(e.target.value)}
                placeholder="e.g., x^2 + y^2 = z^2"
                className="font-mono mt-1"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Use templates above or type LaTeX
              </p>
            </div>

            <div>
              <Label>Preview</Label>
              <div className="border rounded-lg p-4 min-h-[60px] flex items-center justify-center bg-muted/20 mt-1">
                {mathError ? (
                  <span className="text-destructive text-sm">{mathError}</span>
                ) : mathPreview ? (
                  <div dangerouslySetInnerHTML={{ __html: mathPreview }} />
                ) : (
                  <span className="text-muted-foreground text-sm">Preview will appear here</span>
                )}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setMathDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={insertMath} disabled={!mathInput.trim() || !!mathError}>
              Insert
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default RichTextEditorCompact;
