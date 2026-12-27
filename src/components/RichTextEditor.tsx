import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { Button } from '@/components/ui/button';
import { 
  Bold, 
  Italic, 
  Underline as UnderlineIcon, 
  Heading1, 
  Heading2, 
  Heading3,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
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

interface RichTextEditorProps {
  content: string;
  onChange: (latex: string) => void;
  placeholder?: string;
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
  { label: 'Not equal', template: '\\neq', description: '≠' },
  { label: 'Approx', template: '\\approx', description: '≈' },
];

// Convert HTML to LaTeX
function htmlToLatex(html: string): string {
  // Create a temporary div to parse HTML
  const div = document.createElement('div');
  div.innerHTML = html;
  
  return processNode(div);
}

function processNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    // Don't escape text content - it's already safe from the editor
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
    case 'h1':
      return `\\section*{${children}}\n\n`;
    case 'h2':
      return `\\subsection*{${children}}\n\n`;
    case 'h3':
      return `\\subsubsection*{${children}}\n\n`;
    case 'p':
      const align = el.getAttribute('style')?.match(/text-align:\s*(\w+)/)?.[1];
      if (align === 'center') {
        return `\\begin{center}${children}\\end{center}\n\n`;
      } else if (align === 'right') {
        return `\\begin{flushright}${children}\\end{flushright}\n\n`;
      }
      return `${children}\n\n`;
    case 'ul':
      return `\\begin{itemize}\n${children}\\end{itemize}\n\n`;
    case 'ol':
      return `\\begin{enumerate}\n${children}\\end{enumerate}\n\n`;
    case 'li':
      return `\\item ${children}\n`;
    case 'br':
      return '\\\\\n';
    case 'span':
      // Check for math inline
      if (el.classList.contains('math-inline')) {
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

// Removed escapeLatexText - user input doesn't need escaping for visual editors

// Convert LaTeX to HTML for editing
function latexToHtml(latex: string): string {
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
  
  // Convert inline math $...$ to span with data-math
  html = html.replace(/\$([^$]+)\$/g, (_, math) => {
    return `<span class="math-inline" data-math="${encodeURIComponent(math)}">$${math}$</span>`;
  });
  
  // Convert double newlines to paragraph breaks (preserve intentional blank paragraphs)
  const rawParagraphs = html.split(/\n\n/);
  while (rawParagraphs.length && rawParagraphs[0].trim() === '') rawParagraphs.shift();
  while (rawParagraphs.length && rawParagraphs[rawParagraphs.length - 1].trim() === '') rawParagraphs.pop();

  if (rawParagraphs.length > 0) {
    html = rawParagraphs
      .map((p) => {
        const trimmed = p.trim();

        // Keep block elements as-is
        if (
          trimmed.startsWith('<h') ||
          trimmed.startsWith('<ul') ||
          trimmed.startsWith('<ol') ||
          trimmed.startsWith('<p')
        ) {
          return trimmed;
        }

        // Preserve blank lines as empty paragraphs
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

const RichTextEditor = ({ content, onChange, placeholder }: RichTextEditorProps) => {
  const [mathDialogOpen, setMathDialogOpen] = useState(false);
  const [mathInput, setMathInput] = useState('');
  const [mathPreview, setMathPreview] = useState('');
  const [mathError, setMathError] = useState('');
  const isInternalUpdate = useRef(false);
  // Content can be HTML (new format) or LaTeX (legacy) - handle both
  const initialHtml = content.includes('<') ? content : latexToHtml(content);

  const editor = useEditor({
    extensions: [
      StarterKit,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
    ],
    content: initialHtml,
    onUpdate: ({ editor }) => {
      if (isInternalUpdate.current) return;
      // Output HTML directly - no LaTeX conversion needed for rich text display
      const html = editor.getHTML();
      onChange(html);
    },
    editorProps: {
      attributes: {
        class: 'prose prose-sm max-w-none dark:prose-invert focus:outline-none min-h-[300px] p-4',
      },
    },
  });

  // Update editor content when prop changes (from external source)
  useEffect(() => {
    if (editor) {
      const currentHtml = editor.getHTML();
      // Only update if content actually changed (not from our own onChange)
      if (content !== currentHtml) {
        isInternalUpdate.current = true;
        // Handle both HTML (new) and LaTeX (legacy) content
        const htmlContent = content.includes('<') ? content : latexToHtml(content);
        editor.commands.setContent(htmlContent);
        isInternalUpdate.current = false;
      }
    }
  }, [content, editor]);

  // Update math preview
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

    // Insert as a special span that will be rendered with KaTeX
    const mathHtml = `<span class="math-inline" data-math="${encodeURIComponent(mathInput)}">$${mathInput}$</span>`;
    editor.chain().focus().insertContent(mathHtml).run();
    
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
    <div className="border rounded-lg overflow-hidden bg-background">
      {/* Toolbar */}
      <div className="border-b bg-muted/30 p-2 flex flex-wrap gap-1">
        <div className="flex gap-0.5 border-r pr-2 mr-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={editor.isActive('bold') ? 'bg-muted' : ''}
          >
            <Bold className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={editor.isActive('italic') ? 'bg-muted' : ''}
          >
            <Italic className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={editor.isActive('underline') ? 'bg-muted' : ''}
          >
            <UnderlineIcon className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex gap-0.5 border-r pr-2 mr-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            className={editor.isActive('heading', { level: 1 }) ? 'bg-muted' : ''}
          >
            <Heading1 className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            className={editor.isActive('heading', { level: 2 }) ? 'bg-muted' : ''}
          >
            <Heading2 className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            className={editor.isActive('heading', { level: 3 }) ? 'bg-muted' : ''}
          >
            <Heading3 className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex gap-0.5 border-r pr-2 mr-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={editor.isActive('bulletList') ? 'bg-muted' : ''}
          >
            <List className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={editor.isActive('orderedList') ? 'bg-muted' : ''}
          >
            <ListOrdered className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex gap-0.5 border-r pr-2 mr-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
            className={editor.isActive({ textAlign: 'left' }) ? 'bg-muted' : ''}
          >
            <AlignLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
            className={editor.isActive({ textAlign: 'center' }) ? 'bg-muted' : ''}
          >
            <AlignCenter className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
            className={editor.isActive({ textAlign: 'right' }) ? 'bg-muted' : ''}
          >
            <AlignRight className="h-4 w-4" />
          </Button>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setMathDialogOpen(true)}
          className="gap-1"
        >
          <Sigma className="h-4 w-4" />
          <span className="text-xs">Math</span>
        </Button>
      </div>

      {/* Editor */}
      <EditorContent editor={editor} />

      {/* Math Dialog */}
      <Dialog open={mathDialogOpen} onOpenChange={setMathDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Insert Math Expression</DialogTitle>
            <DialogDescription>
              Add maths using templates or type LaTeX. This will be stored as LaTeX for booklet export.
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
              <Label htmlFor="math-input">LaTeX Expression</Label>
              <Input
                id="math-input"
                value={mathInput}
                onChange={(e) => setMathInput(e.target.value)}
                placeholder="e.g., x^2 + y^2 = z^2"
                className="font-mono mt-1"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Use templates above or type LaTeX. Examples: x^2 for x², \frac{"{a}{b}"} for fractions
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

export default RichTextEditor;
