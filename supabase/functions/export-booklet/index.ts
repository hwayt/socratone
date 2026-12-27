import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import JSZip from "https://esm.sh/jszip@3.10.1";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface ExportRequest {
  topicId?: string;
  subjectId?: string;
  courseId?: string;
  includeHints: boolean;
  includeAnswers: boolean;
  difficultyMin?: number;
  difficultyMax?: number;
  status?: string;
  watermarkText?: string | null;
}

interface CourseDocument {
  id: string;
  title: string;
  content: string;
  content_format: string;
  display_order: number;
}

interface TopicDocument {
  id: string;
  title: string;
  content: string;
  content_format: string;
  display_order: number;
}

interface TopicWithDocs {
  id: string;
  name: string;
  guide_text: string | null;
  display_order: number;
  topic_documents: TopicDocument[];
}

interface SharedTextSection {
  text: string;
  format: 'plain' | 'latex';
  appliesTo: 'all' | number[];
}

interface Question {
  id: string;
  title: string;
  question_text: string;
  model_answer: string;
  question_format: string | null;
  answer_format: string | null;
  question_images: string[] | null;
  answer_images: string[] | null;
  hints: any[];
  hint_images: any;
  difficulty_hint: number | null;
  parent_question_id: string | null;
  parent_question_text: string | null;
  parent_question_format: string | null;
  part_number: number | null;
  shared_text_sections: SharedTextSection[] | null;
  topic_id: string;
  topics?: { name: string; subject_id: string; guide_text: string | null };
  // Extract fields
  has_extract: boolean | null;
  extract_title: string | null;
  extract_content: string | null;
  extract_url: string | null;
  extract_description: string | null;
  extract_instructions: string | null;
}

interface QuestionGroup {
  parentId: string;
  title: string;
  topicName: string;
  topicId: string;
  topicGuideText: string | null;
  sharedText: string | null;
  sharedTextFormat: string;
  // Extract data
  hasExtract: boolean;
  extractTitle: string | null;
  extractContent: string | null;
  extractUrl: string | null;
  extractDescription: string | null;
  extractInstructions: string | null;
  parts: {
    partNumber: number;
    questionText: string;
    questionFormat: string;
    modelAnswer: string;
    answerFormat: string;
    hints: any[];
    questionImages: string[];
    answerImages: string[];
    hintImages: any;
    applicableSharedSections: { text: string; format: string }[];
  }[];
}

// Image tracking for ZIP export
interface ImageRef {
  url: string;
  localPath: string;
  filename: string;
}

// Unicode math italic/bold character replacements (commonly copy-pasted from Word/Notes/ChatGPT)
const unicodeMathReplacements: [RegExp, string][] = [
  // Math italic letters (U+1D400 block)
  [/𝑎/g, 'a'], [/𝑏/g, 'b'], [/𝑐/g, 'c'], [/𝑑/g, 'd'], [/𝑒/g, 'e'],
  [/𝑓/g, 'f'], [/𝑔/g, 'g'], [/ℎ/g, 'h'], [/𝑖/g, 'i'], [/𝑗/g, 'j'],
  [/𝑘/g, 'k'], [/𝑙/g, 'l'], [/𝑚/g, 'm'], [/𝑛/g, 'n'], [/𝑜/g, 'o'],
  [/𝑝/g, 'p'], [/𝑞/g, 'q'], [/𝑟/g, 'r'], [/𝑠/g, 's'], [/𝑡/g, 't'],
  [/𝑢/g, 'u'], [/𝑣/g, 'v'], [/𝑤/g, 'w'], [/𝑥/g, 'x'], [/𝑦/g, 'y'], [/𝑧/g, 'z'],
  [/𝐴/g, 'A'], [/𝐵/g, 'B'], [/𝐶/g, 'C'], [/𝐷/g, 'D'], [/𝐸/g, 'E'],
  [/𝐹/g, 'F'], [/𝐺/g, 'G'], [/𝐻/g, 'H'], [/𝐼/g, 'I'], [/𝐽/g, 'J'],
  [/𝐾/g, 'K'], [/𝐿/g, 'L'], [/𝑀/g, 'M'], [/𝑁/g, 'N'], [/𝑂/g, 'O'],
  [/𝑃/g, 'P'], [/𝑄/g, 'Q'], [/𝑅/g, 'R'], [/𝑆/g, 'S'], [/𝑇/g, 'T'],
  [/𝑈/g, 'U'], [/𝑉/g, 'V'], [/𝑊/g, 'W'], [/𝑋/g, 'X'], [/𝑌/g, 'Y'], [/𝑍/g, 'Z'],
  // Greek letters
  [/α/g, '$\\alpha$'], [/β/g, '$\\beta$'], [/γ/g, '$\\gamma$'], [/δ/g, '$\\delta$'],
  [/ε/g, '$\\epsilon$'], [/ζ/g, '$\\zeta$'], [/η/g, '$\\eta$'], [/θ/g, '$\\theta$'],
  [/ι/g, '$\\iota$'], [/κ/g, '$\\kappa$'], [/λ/g, '$\\lambda$'], [/μ/g, '$\\mu$'],
  [/ν/g, '$\\nu$'], [/ξ/g, '$\\xi$'], [/π/g, '$\\pi$'], [/ρ/g, '$\\rho$'],
  [/σ/g, '$\\sigma$'], [/τ/g, '$\\tau$'], [/υ/g, '$\\upsilon$'], [/φ/g, '$\\phi$'],
  [/χ/g, '$\\chi$'], [/ψ/g, '$\\psi$'], [/ω/g, '$\\omega$'],
  [/Γ/g, '$\\Gamma$'], [/Δ/g, '$\\Delta$'], [/Θ/g, '$\\Theta$'], [/Λ/g, '$\\Lambda$'],
  [/Ξ/g, '$\\Xi$'], [/Π/g, '$\\Pi$'], [/Σ/g, '$\\Sigma$'], [/Φ/g, '$\\Phi$'],
  [/Ψ/g, '$\\Psi$'], [/Ω/g, '$\\Omega$'],
  // Common math symbols
  [/∞/g, '$\\infty$'], [/≈/g, '$\\approx$'], [/≠/g, '$\\neq$'], [/≤/g, '$\\leq$'],
  [/≥/g, '$\\geq$'], [/±/g, '$\\pm$'], [/×/g, '$\\times$'], [/÷/g, '$\\div$'],
  [/√/g, '$\\sqrt{}$'], [/∑/g, '$\\sum$'], [/∏/g, '$\\prod$'], [/∫/g, '$\\int$'],
  [/∂/g, '$\\partial$'], [/∇/g, '$\\nabla$'], [/∈/g, '$\\in$'], [/∉/g, '$\\notin$'],
  [/⊂/g, '$\\subset$'], [/⊃/g, '$\\supset$'], [/∪/g, '$\\cup$'], [/∩/g, '$\\cap$'],
  [/→/g, '$\\rightarrow$'], [/←/g, '$\\leftarrow$'], [/↔/g, '$\\leftrightarrow$'],
  [/⇒/g, '$\\Rightarrow$'], [/⇐/g, '$\\Leftarrow$'], [/⇔/g, '$\\Leftrightarrow$'],
];

// Normalize Unicode math characters to LaTeX
function normalizeUnicodeMath(text: string): string {
  if (!text) return '';
  let result = text;
  for (const [pattern, replacement] of unicodeMathReplacements) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

// Convert $...\begin{array}...$ to \[...\begin{array}...\] for robustness
function fixArrayMathMode(text: string): string {
  if (!text) return '';
  // Replace $...\begin{array}...\end{array}...$ with \[...\]
  // This regex matches $ followed by content with \begin{array}...\end{array} and ending $
  return text.replace(
    /\$([^$]*\\begin\{array\}[\s\S]*?\\end\{array\}[^$]*)\$/g,
    '\\[$1\\]'
  );
}

// Escape LaTeX special characters for plain text
function escapeLatex(text: string): string {
  if (!text) return '';
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/&/g, '\\&')
    .replace(/%/g, '\\%')
    .replace(/\$/g, '\\$')
    .replace(/#/g, '\\#')
    .replace(/_/g, '\\_')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

// Preserve paragraph breaks in text - converts double newlines to LaTeX paragraph breaks
function preserveParagraphs(text: string): string {
  if (!text) return '';
  // Normalize line endings first
  let normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // Replace double newlines with LaTeX paragraph break
  // Use \par\medskip for visible paragraph spacing
  normalized = normalized.replace(/\n\n+/g, '\n\n\\par\\medskip\n\n');
  // Convert single newlines to LaTeX line breaks for readability in boxes
  // But only if they're not already followed by LaTeX commands
  normalized = normalized.replace(/\n(?!\\par|\\begin|\\end|\\item|\\[|\\])/g, '\n');
  return normalized;
}

// Detect if content contains LaTeX commands
function containsLatexCommands(text: string): boolean {
  if (!text) return false;
  // Check for common LaTeX patterns: \command{...}, $...$, \[...\], etc.
  const latexPatterns = [
    /\\textbf\{/,       // \textbf{
    /\\textit\{/,       // \textit{
    /\\emph\{/,         // \emph{
    /\\section\{/,      // \section{
    /\\subsection\{/,   // \subsection{
    /\\begin\{/,        // \begin{
    /\\end\{/,          // \end{
    /\$[^$]+\$/,        // $...$
    /\\\[[\s\S]*?\\\]/, // \[...\]
    /\\frac\{/,         // \frac{
    /\\sqrt\{/,         // \sqrt{
    /\\sum/,            // \sum
    /\\int/,            // \int
    /\\alpha|\\beta|\\gamma|\\delta/, // Greek letters
    /\\item/,           // \item
  ];
  return latexPatterns.some(pattern => pattern.test(text));
}

// Format text based on format type
function formatText(text: string, format: string | null): string {
  if (!text) return '';
  
  // First normalize Unicode math characters
  let processed = normalizeUnicodeMath(text);
  
  // Auto-detect LaTeX content if format is 'plain' or null but contains LaTeX commands
  const isLatex = format === 'latex' || (format !== 'html' && containsLatexCommands(processed));
  
  if (isLatex) {
    // For LaTeX content, fix array math mode issues and preserve paragraphs
    processed = fixArrayMathMode(processed);
    processed = preserveParagraphs(processed);
    return processed;
  }
  
  // For plain text, escape special characters and preserve paragraphs
  processed = escapeLatex(processed);
  processed = preserveParagraphs(processed);
  return processed;
}

// Generate LaTeX preamble
function generatePreamble(watermarkText?: string | null): string {
  // Generate watermark section only if watermarkText is provided and not empty
  const watermarkSection = watermarkText ? `
% Custom watermark command
\\newcommand\\MyWatermark{%
\\begin{tikzpicture}[remember picture,overlay]
    \\node [rotate=45,scale=3,text opacity=0.15] at (current page.center) {${escapeLatex(watermarkText)}};
    \\node [rotate=45,scale=3,text opacity=0.15] at ([xshift=-8cm,yshift=-6cm]current page.center) {${escapeLatex(watermarkText)}};
    \\node [rotate=45,scale=3,text opacity=0.15] at ([xshift=7.5cm,yshift=6cm]current page.center) {${escapeLatex(watermarkText)}};
    \\node [rotate=45,scale=3,text opacity=0.15] at ([xshift=-6cm,yshift=6cm]current page.center) {${escapeLatex(watermarkText)}};
    \\node [rotate=45,scale=3,text opacity=0.15] at ([xshift=6cm,yshift=-6cm]current page.center) {${escapeLatex(watermarkText)}};
\\end{tikzpicture}%
}

% Apply watermark to every page
\\AddToHook{shipout/background}{\\MyWatermark}
` : '';

  return `\\documentclass[11pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage{lmodern}
\\usepackage[margin=2.5cm]{geometry}
\\usepackage{hyperref}
\\usepackage{graphicx}
\\usepackage[export]{adjustbox}
\\usepackage{amsmath,amssymb}
\\usepackage{enumitem}
\\usepackage{fancyhdr}
\\usepackage{tocloft}
\\usepackage{xcolor}
\\usepackage{framed}
\\usepackage{mdframed}
\\usepackage{tikz}
\\usepackage{etoolbox}

% Colors
\\definecolor{questioncolor}{RGB}{30, 64, 175}
\\definecolor{hintcolor}{RGB}{161, 98, 7}
\\definecolor{answercolor}{RGB}{21, 128, 61}
\\definecolor{sharedcolor}{RGB}{100, 100, 100}
\\definecolor{extractcolor}{RGB}{88, 28, 135}
${watermarkSection}

% Hyperlink setup - hypertexnames=false prevents duplicate anchor warnings
\\hypersetup{
  colorlinks=true,
  linkcolor=questioncolor,
  urlcolor=questioncolor,
  pdfauthor={Mock Interview Prep},
  pdftitle={Oxford and Cambridge Mock Interview Booklet},
  hypertexnames=false
}

% Header/Footer
\\pagestyle{fancy}
\\fancyhf{}
\\fancyhead[L]{\\small Mock Interview Booklet}
\\fancyhead[R]{\\small\\thepage}
\\renewcommand{\\headrulewidth}{0.4pt}

% Question counter
\\newcounter{questioncounter}
\\setcounter{questioncounter}{0}

% Question environment - uses subsection so it appears in table of contents
\\newcommand{\\questiontitle}[1]{%
  \\refstepcounter{questioncounter}%
  \\subsection{\\color{questioncolor}Question \\thequestioncounter: #1}%
  \\label{q:\\thequestioncounter}%
}

% Subquestion command
\\newcommand{\\subquestion}[1]{%
  \\paragraph{\\color{questioncolor}Part #1.}%
}

% Shared context box
\\newmdenv[
  linecolor=sharedcolor,
  backgroundcolor=sharedcolor!5,
  linewidth=1pt,
  topline=true,
  bottomline=true,
  leftline=true,
  rightline=true,
  innertopmargin=10pt,
  innerbottommargin=10pt,
  innerrightmargin=10pt,
  innerleftmargin=10pt
]{sharedcontext}

% Hint box
\\newmdenv[
  linecolor=hintcolor,
  backgroundcolor=hintcolor!5,
  linewidth=1pt,
  topline=true,
  bottomline=true,
  leftline=false,
  rightline=false,
  innertopmargin=8pt,
  innerbottommargin=8pt,
  font=\\normalfont\\upshape
]{hintbox}

% Ensure hint content uses normal font (prevents unexpected italics)
\\AtBeginEnvironment{hintbox}{\\normalfont}

% Answer box  
\\newmdenv[
  linecolor=answercolor,
  backgroundcolor=answercolor!5,
  linewidth=1pt,
  topline=true,
  bottomline=true,
  leftline=false,
  rightline=false,
  innertopmargin=8pt,
  innerbottommargin=8pt,
  font=\\normalfont\\upshape
]{answerbox}

% Set paragraph spacing + ensure normal font inside answer boxes
\\AtBeginEnvironment{answerbox}{\\normalfont\\setlength{\\parskip}{0.8em}}

% Extract box
\\newmdenv[
  linecolor=extractcolor,
  backgroundcolor=extractcolor!5,
  linewidth=2pt,
  topline=true,
  bottomline=true,
  leftline=true,
  rightline=true,
  innertopmargin=12pt,
  innerbottommargin=12pt,
  innerrightmargin=12pt,
  innerleftmargin=12pt,
  font=\\normalfont\\upshape
]{extractbox}

% Ensure extract content uses normal font (prevents unexpected italics)
\\AtBeginEnvironment{extractbox}{\\normalfont}

\\begin{document}

% Title Page
\\begin{titlepage}
\\centering
\\vspace*{2cm}
{\\Huge\\bfseries Oxford \\& Cambridge\\\\[0.5cm]Mock Interview Booklet\\par}
\\vspace{1.5cm}
{\\Large Practice Questions for University Interviews\\par}
\\vspace{2cm}
{\\large Generated on \\today\\par}
\\vfill
{\\small This booklet contains mock interview questions to help prepare for Oxbridge interviews.\\par}
\\end{titlepage}

\\tableofcontents
\\newpage

`;
}

// Create a safe filename from URL
function createImageFilename(url: string, index: number, type: string): string {
  // Extract extension from URL or default to png
  const urlParts = url.split('?')[0];
  const extMatch = urlParts.match(/\.(jpg|jpeg|png|gif|webp|svg|pdf)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
  return `${type}_${index}.${ext}`;
}

// Generate LaTeX for images with local paths
function generateImageLatex(images: string[], imageRefs: ImageRef[]): string {
  if (!images || images.length === 0) return '';
  
  let latex = '\\begin{center}\n';
  for (const url of images) {
    const ref = imageRefs.find(r => r.url === url);
    if (ref) {
      latex += `\\includegraphics[max width=0.9\\textwidth,max height=0.4\\textheight]{${ref.localPath}}\n`;
    }
  }
  latex += '\\end{center}\n\n';
  return latex;
}

// Generate LaTeX for a question group
function generateQuestionLatex(
  group: QuestionGroup, 
  includeHints: boolean, 
  includeAnswers: boolean,
  questionIndex: number,
  imageRefs: ImageRef[]
): { questionSection: string; hintSection: string; answerSection: string } {
  let questionSection = '';
  let hintSection = '';
  let answerSection = '';

  // Question title
  questionSection += `\\questiontitle{${escapeLatex(group.title)}}\n\n`;

  // If there's an extract, show it at the top
  if (group.hasExtract && (group.extractContent || group.extractUrl)) {
    // Show extract title if available, otherwise generic "Extract:"
    const extractHeader = group.extractTitle 
      ? `\\textbf{\\color{extractcolor}${escapeLatex(group.extractTitle)}}`
      : `\\textbf{\\color{extractcolor}Extract:}`;
    questionSection += `${extractHeader}\n\n`;
    
    // Show extract description/instructions if available
    if (group.extractDescription) {
      questionSection += `\\textit{${escapeLatex(group.extractDescription)}}\n\n`;
    }
    if (group.extractInstructions) {
      questionSection += `\\textit{${escapeLatex(group.extractInstructions)}}\n\n`;
    }
    
    questionSection += `\\begin{extractbox}\n`;
    if (group.extractContent) {
      // Extract content - use formatText to handle LaTeX content properly
      questionSection += `${formatText(group.extractContent, null)}\n`;
    } else if (group.extractUrl) {
      questionSection += `\\textit{Extract available at:} \\url{${group.extractUrl}}\n`;
    }
    questionSection += `\\end{extractbox}\n\n`;
    // Reset font after extract box to prevent italic leaking
    questionSection += `\\normalfont\n\n`;
  }

  // If there's shared text that applies to all parts, show it first
  if (group.sharedText) {
    const formattedShared = formatText(group.sharedText, group.sharedTextFormat);
    questionSection += `\\begin{sharedcontext}\n${formattedShared}\n\\end{sharedcontext}\n\n`;
  }

  const isMultipart = group.parts.length > 1;

  for (const part of group.parts) {
    // Show part-specific shared sections
    for (const section of part.applicableSharedSections) {
      const formattedSection = formatText(section.text, section.format);
      questionSection += `\\begin{sharedcontext}\n${formattedSection}\n\\end{sharedcontext}\n\n`;
    }

    // Part header for multipart questions
    if (isMultipart) {
      questionSection += `\\subquestion{${part.partNumber}}\n`;
    }

    // Question text
    const formattedQuestion = formatText(part.questionText, part.questionFormat);
    questionSection += `${formattedQuestion}\n\n`;

    // Question images
    if (part.questionImages && part.questionImages.length > 0) {
      questionSection += generateImageLatex(part.questionImages, imageRefs);
    }

    // Add hint/answer links
    const partLabel = isMultipart ? `${questionIndex}-${part.partNumber}` : `${questionIndex}`;
    
    if (includeHints && part.hints && part.hints.length > 0) {
      // Generate separate hyperlinks for each hint
      for (let hintIdx = 0; hintIdx < part.hints.length; hintIdx++) {
        questionSection += `\\hyperref[hint:${partLabel}-${hintIdx + 1}]{[Hint ${hintIdx + 1}]} `;
      }
    }
    if (includeAnswers) {
      questionSection += `\\hyperref[answer:${partLabel}]{[See Answer]}`;
    }
    questionSection += `\n\n`;

    // Generate hint sections - one per hint with separate labels
    if (includeHints && part.hints && part.hints.length > 0) {
      for (let i = 0; i < part.hints.length; i++) {
        const hint = part.hints[i];
        const hintText = typeof hint === 'object' && hint.text ? hint.text : (typeof hint === 'string' ? hint : '');
        // Use the hint's specified format, defaulting to 'latex' to preserve LaTeX rendering when format is missing
        const hintFormat = typeof hint === 'object' && hint.format ? hint.format : 'latex';
        
        hintSection += `\\paragraph{\\color{hintcolor}Hint ${i + 1} for ${isMultipart ? `${escapeLatex(group.title)} Part ${part.partNumber}` : escapeLatex(group.title)}}\n`;
        hintSection += `\\label{hint:${partLabel}-${i + 1}}\n`;
        hintSection += `\\begin{hintbox}\n`;
        hintSection += `${formatText(hintText, hintFormat)}\n`;
        hintSection += `\\end{hintbox}\n`;
        hintSection += `\\hyperref[q:${questionIndex}]{[Back to Question]}\n\n`;
      }
    }

    // Generate answer section
    if (includeAnswers) {
      answerSection += `\\paragraph{\\color{answercolor}Answer for ${isMultipart ? `${escapeLatex(group.title)} Part ${part.partNumber}` : escapeLatex(group.title)}}\n`;
      answerSection += `\\label{answer:${partLabel}}\n`;
      answerSection += `\\begin{answerbox}\n`;
      const formattedAnswer = formatText(part.modelAnswer, part.answerFormat);
      answerSection += `${formattedAnswer}\n`;
      
      // Answer images
      if (part.answerImages && part.answerImages.length > 0) {
        answerSection += generateImageLatex(part.answerImages, imageRefs);
      }
      
      answerSection += `\\end{answerbox}\n`;
      answerSection += `\\hyperref[q:${questionIndex}]{[Back to Question]}\n\n`;
    }
  }

  return { questionSection, hintSection, answerSection };
}

// Group questions by parent and handle multipart logic
function groupQuestions(questions: Question[]): QuestionGroup[] {
  const groups: QuestionGroup[] = [];
  const parentQuestions = questions.filter(q => !q.parent_question_id);
  
  for (const parent of parentQuestions) {
    // Find ALL child parts (unified architecture: all parts are children)
    const children = questions
      .filter(q => q.parent_question_id === parent.id)
      .sort((a, b) => (a.part_number || 0) - (b.part_number || 0));

    // Deduplicate children by part_number - keep only the first occurrence of each part
    // This handles cases where there are duplicate entries for the same part
    const seenPartNumbers = new Set<number>();
    const uniqueChildren = children.filter(child => {
      const partNum = child.part_number || 0;
      if (seenPartNumbers.has(partNum)) {
        console.log(`Skipping duplicate part ${partNum} for parent ${parent.id}`);
        return false;
      }
      seenPartNumbers.add(partNum);
      return true;
    });

    const sharedSections = parent.shared_text_sections || [];
    
    // Build parts array from children only
    const parts: QuestionGroup['parts'] = [];
    
    for (const child of uniqueChildren) {
      const partNum = child.part_number || parts.length + 1;
      const partSharedSections = sharedSections.filter(s => {
        if (s.appliesTo === 'all') return false;
        if (Array.isArray(s.appliesTo)) return s.appliesTo.includes(partNum);
        return false;
      });

      parts.push({
        partNumber: partNum,
        questionText: child.question_text,
        questionFormat: child.question_format || 'plain',
        modelAnswer: child.model_answer,
        answerFormat: child.answer_format || 'plain',
        hints: Array.isArray(child.hints) ? child.hints : [],
        questionImages: child.question_images || [],
        answerImages: child.answer_images || [],
        hintImages: child.hint_images,
        applicableSharedSections: partSharedSections.map(s => ({ text: s.text, format: s.format })),
      });
    }
    
    // Skip parents with no children (shouldn't happen in unified architecture)
    if (parts.length === 0) {
      console.warn(`Parent question ${parent.id} has no children, skipping`);
      continue;
    }

    // Determine shared text that applies to all
    const globalSharedSections = sharedSections.filter(s => s.appliesTo === 'all');
    let globalSharedText = '';
    let globalSharedFormat = 'plain';
    
    if (globalSharedSections.length > 0) {
      globalSharedText = globalSharedSections.map(s => s.text).join('\n\n');
      globalSharedFormat = globalSharedSections.some(s => s.format === 'latex') ? 'latex' : 'plain';
    } else if (parent.parent_question_text) {
      globalSharedText = parent.parent_question_text;
      globalSharedFormat = parent.parent_question_format || 'plain';
    }

    groups.push({
      parentId: parent.id,
      title: parent.title,
      topicName: parent.topics?.name || 'Unknown Topic',
      topicId: parent.topic_id,
      topicGuideText: parent.topics?.guide_text || null,
      sharedText: globalSharedText || null,
      sharedTextFormat: globalSharedFormat,
      hasExtract: parent.has_extract || false,
      extractTitle: parent.extract_title || null,
      extractContent: parent.extract_content || null,
      extractUrl: parent.extract_url || null,
      extractDescription: parent.extract_description || null,
      extractInstructions: parent.extract_instructions || null,
      parts,
    });
  }

  return groups;
}

// Collect all image URLs from question groups
function collectImageUrls(groups: QuestionGroup[], includeAnswers: boolean): ImageRef[] {
  const imageRefs: ImageRef[] = [];
  let imageCounter = 0;

  for (const group of groups) {
    for (const part of group.parts) {
      // Question images
      if (part.questionImages) {
        for (const url of part.questionImages) {
          if (url && !imageRefs.some(r => r.url === url)) {
            const filename = createImageFilename(url, imageCounter++, 'q');
            imageRefs.push({
              url,
              localPath: `images/${filename}`,
              filename,
            });
          }
        }
      }

      // Answer images
      if (includeAnswers && part.answerImages) {
        for (const url of part.answerImages) {
          if (url && !imageRefs.some(r => r.url === url)) {
            const filename = createImageFilename(url, imageCounter++, 'a');
            imageRefs.push({
              url,
              localPath: `images/${filename}`,
              filename,
            });
          }
        }
      }
    }
  }

  return imageRefs;
}

// Download an image and return as ArrayBuffer
async function downloadImage(url: string, supabase: any): Promise<ArrayBuffer | null> {
  try {
    // Check if it's a Supabase storage URL
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    
    if (url.includes(supabaseUrl) && url.includes('/storage/')) {
      // Extract bucket and path from URL
      const storageMatch = url.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+?)(?:\?|$)/);
      if (storageMatch) {
        const bucket = storageMatch[1];
        const path = decodeURIComponent(storageMatch[2]);
        
        console.log(`Downloading from storage: ${bucket}/${path}`);
        
        const { data, error } = await supabase.storage
          .from(bucket)
          .download(path);
        
        if (error) {
          console.error(`Storage download error for ${path}:`, error.message);
          return null;
        }
        
        return await data.arrayBuffer();
      }
    }
    
    // For external URLs or signed URLs, fetch directly
    console.log(`Fetching image: ${url.substring(0, 100)}...`);
    const response = await fetch(url);
    if (!response.ok) {
      console.error(`Failed to fetch image: ${response.status}`);
      return null;
    }
    return await response.arrayBuffer();
  } catch (error) {
    console.error(`Error downloading image:`, error);
    return null;
  }
}

// Generate full LaTeX document
function generateFullLatex(
  groups: QuestionGroup[],
  includeHints: boolean,
  includeAnswers: boolean,
  imageRefs: ImageRef[],
  courseDocuments?: CourseDocument[],
  topicsWithDocs?: TopicWithDocs[],
  courseTitle?: string,
  courseDescription?: string | null,
  watermarkText?: string | null
): string {
  let latex = generatePreamble(watermarkText);

  // If we have a course title, add it
  if (courseTitle) {
    latex = latex.replace('Oxford \\& Cambridge\\\\[0.5cm]Mock Interview Booklet', 
      `${escapeLatex(courseTitle)}\\\\[0.5cm]Course Textbook`);
  }
  
  // If we have a course description, use it as the subtitle
  if (courseDescription) {
    latex = latex.replace('Practice Questions for University Interviews', 
      escapeLatex(courseDescription));
  }

  // Add course-level documents first (each as its own section)
  if (courseDocuments && courseDocuments.length > 0) {
    for (const doc of courseDocuments) {
      latex += `\\section{${escapeLatex(doc.title)}}\n\n`;
      if (doc.content_format === 'latex') {
        latex += `${doc.content}\n\n`;
      } else {
        latex += `${escapeLatex(doc.content)}\n\n`;
      }
    }
  }

  // Group by topic
  const topicGroups = new Map<string, QuestionGroup[]>();
  for (const group of groups) {
    const existing = topicGroups.get(group.topicId) || [];
    existing.push(group);
    topicGroups.set(group.topicId, existing);
  }

  // Create a map of topic documents
  const topicDocsMap = new Map<string, TopicDocument[]>();
  if (topicsWithDocs) {
    for (const topic of topicsWithDocs) {
      if (topic.topic_documents && topic.topic_documents.length > 0) {
        topicDocsMap.set(topic.id, topic.topic_documents.sort((a, b) => a.display_order - b.display_order));
      }
    }
  }

  // Generate questions by topic - iterate in the order from topicsWithDocs (which respects display_order)
  let questionIndex = 0;
  
  // Store hints and answers per topic for proper section separation
  const topicHints: { topicName: string; hints: string }[] = [];
  const topicAnswers: { topicName: string; answers: string }[] = [];

  // Get ordered topic IDs from topicsWithDocs, falling back to Map iteration order
  const orderedTopicIds = topicsWithDocs 
    ? topicsWithDocs.map(t => t.id) 
    : Array.from(topicGroups.keys());

  for (const topicId of orderedTopicIds) {
    const topicQuestions = topicGroups.get(topicId);
    if (!topicQuestions || topicQuestions.length === 0) continue;
    const topicName = topicQuestions[0]?.topicName || 'Questions';
    const topicGuideText = topicQuestions[0]?.topicGuideText || null;
    
    // Start each topic on a new page
    latex += `\\newpage\n\\section{${escapeLatex(topicName)}}\n\n`;
    
    // Add topic documents before questions (preferred over guide_text as they're more structured)
    const topicDocs = topicDocsMap.get(topicId);
    if (topicDocs && topicDocs.length > 0) {
      for (const doc of topicDocs) {
        latex += `\\begin{sharedcontext}\n`;
        latex += `\\textbf{${escapeLatex(doc.title)}:}\n\n`;
        // Use formatText for auto-detection of LaTeX content
        latex += `${formatText(doc.content, doc.content_format)}\n`;
        latex += `\\end{sharedcontext}\n\n`;
      }
    } else if (topicGuideText) {
      // Only use guide_text if no topic_documents exist (avoid duplication)
      latex += `\\begin{sharedcontext}\n`;
      latex += `\\textbf{Topic Guidance:}\n\n`;
      // Use formatText to auto-detect LaTeX content
      latex += `${formatText(topicGuideText, null)}\n`;
      latex += `\\end{sharedcontext}\n\n`;
    }

    let currentTopicHints = '';
    let currentTopicAnswers = '';

    for (const group of topicQuestions) {
      questionIndex++;
      const { questionSection, hintSection, answerSection } = generateQuestionLatex(
        group,
        includeHints,
        includeAnswers,
        questionIndex,
        imageRefs
      );
      latex += questionSection;
      currentTopicHints += hintSection;
      currentTopicAnswers += answerSection;
    }
    
    // Store this topic's hints and answers if any
    if (currentTopicHints) {
      topicHints.push({ topicName, hints: currentTopicHints });
    }
    if (currentTopicAnswers) {
      topicAnswers.push({ topicName, answers: currentTopicAnswers });
    }
  }

  // Add hints section - each topic on a new page
  if (includeHints && topicHints.length > 0) {
    latex += `\\newpage\n\\section{Hints}\n\n`;
    for (let i = 0; i < topicHints.length; i++) {
      if (i > 0) {
        latex += `\\newpage\n`;
      }
      latex += `\\subsection{${escapeLatex(topicHints[i].topicName)}}\n\n`;
      latex += topicHints[i].hints;
    }
  }

  // Add answers section - each topic on a new page  
  if (includeAnswers && topicAnswers.length > 0) {
    latex += `\\newpage\n\\section{Model Answers}\n\n`;
    for (let i = 0; i < topicAnswers.length; i++) {
      if (i > 0) {
        latex += `\\newpage\n`;
      }
      latex += `\\subsection{${escapeLatex(topicAnswers[i].topicName)}}\n\n`;
      latex += topicAnswers[i].answers;
    }
  }

  latex += `\\end{document}`;

  return latex;
}

// Create ZIP file with LaTeX and images
async function createZipWithImages(
  latexSource: string,
  imageRefs: ImageRef[],
  supabase: any
): Promise<ArrayBuffer> {
  const zip = new JSZip();
  
  // Add LaTeX file
  zip.file("booklet.tex", latexSource);
  
  // Add README
  const readme = `# Mock Interview Booklet

## How to compile

### Option 1: Overleaf (recommended)
1. Go to https://www.overleaf.com
2. Create a new project and upload all files from this ZIP
3. Set booklet.tex as the main document
4. Click "Recompile" to generate the PDF
5. **Important**: Click "Recompile" a second time to ensure the table of contents and hyperlinks are correct

### Option 2: Local LaTeX installation
1. Install a LaTeX distribution (TeX Live, MiKTeX, etc.)
2. Delete any existing .aux, .log, .out, .toc files if present
3. Run: pdflatex booklet.tex
4. Run pdflatex again (needed for TOC and hyperlinks): pdflatex booklet.tex

## Troubleshooting

If you encounter errors:
- **"Missing $ inserted"**: This usually means a math environment issue. Check for unmatched $ symbols.
- **"Undefined control sequence"**: A LaTeX command may be misspelled or a package is missing.
- **"File ended while scanning"**: Delete all .aux files and recompile from scratch.
- **Hyperref warnings on first run**: These are normal; compile twice to resolve.

## Files included
- booklet.tex - The main LaTeX document
- images/ - Folder containing all question and answer images
`;
  zip.file("README.md", readme);
  
  // Create images folder and download images
  const imagesFolder = zip.folder("images");
  
  console.log(`Downloading ${imageRefs.length} images...`);
  
  let downloadedCount = 0;
  let failedCount = 0;
  
  for (const ref of imageRefs) {
    const imageData = await downloadImage(ref.url, supabase);
    if (imageData) {
      imagesFolder!.file(ref.filename, imageData);
      downloadedCount++;
    } else {
      failedCount++;
      console.log(`Failed to download: ${ref.filename}`);
    }
  }
  
  console.log(`Downloaded ${downloadedCount} images, failed ${failedCount}`);
  
  // Generate ZIP
  const zipBuffer = await zip.generateAsync({ type: "arraybuffer" });
  return zipBuffer;
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Verify authentication
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Verify user token
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Invalid or expired token' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if user is admin (global or course admin for course exports)
    const body: ExportRequest = await req.json();
    const {
      topicId,
      subjectId,
      courseId,
      includeHints = false,
      includeAnswers = false,
      difficultyMin = 1,
      difficultyMax = 5,
      status = 'approved',
      watermarkText,
    } = body;

    // For course exports, check course admin status; otherwise require global admin
    let isAuthorized = false;
    let courseTitle: string | undefined;
    let courseDescription: string | null = null;
    let courseDocuments: CourseDocument[] = [];
    let topicsWithDocs: TopicWithDocs[] = [];

    if (courseId) {
      // Check if user is course admin or global admin
      const { data: membership } = await supabase
        .from('course_members')
        .select('role')
        .eq('course_id', courseId)
        .eq('user_id', user.id)
        .maybeSingle();

      const { data: globalAdminRole } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .eq('role', 'admin')
        .maybeSingle();

      isAuthorized = membership?.role === 'admin' || !!globalAdminRole;

      if (isAuthorized) {
        // Fetch course info and documents
        const { data: course } = await supabase
          .from('courses')
          .select('id, title, description')
          .eq('id', courseId)
          .single();

        if (course) {
          courseTitle = course.title;
          courseDescription = course.description;
        }

        const { data: docs } = await supabase
          .from('course_documents')
          .select('id, title, content, content_format, display_order')
          .eq('course_id', courseId)
          .order('display_order');

        if (docs) {
          courseDocuments = docs;
        }

        // Fetch topics with their documents for this course, ordered by display_order
        const { data: topics } = await supabase
          .from('topics')
          .select('id, name, guide_text, display_order, topic_documents(id, title, content, content_format, display_order)')
          .eq('course_id', courseId)
          .eq('is_active', true)
          .order('display_order')
          .order('name');

        if (topics) {
          topicsWithDocs = topics as TopicWithDocs[];
        }
      }
    } else {
      // Require global admin for non-course exports
      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .eq('role', 'admin')
        .maybeSingle();

      isAuthorized = !!roleData;
    }

    if (!isAuthorized) {
      console.log(`Access denied for user ${user.id}`);
      return new Response(
        JSON.stringify({ error: 'Access denied. Admin privileges required.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`User ${user.id} requesting booklet export`, { topicId, subjectId, courseId });

    // Build query for questions
    let query = supabase
      .from('questions')
      .select('*, topics(name, subject_id, guide_text)')
      .eq('status', status)
      .gte('difficulty_hint', difficultyMin)
      .lte('difficulty_hint', difficultyMax)
      .order('topic_id')
      .order('created_at');

    if (topicId) {
      query = query.eq('topic_id', topicId);
    }

    if (subjectId) {
      query = query.eq('topics.subject_id', subjectId);
    }

    if (courseId) {
      // Get topic IDs for this course
      const topicIds = topicsWithDocs.map(t => t.id);
      if (topicIds.length > 0) {
        query = query.in('topic_id', topicIds);
      } else {
        // No topics in course - return empty or just documents
        console.log('No topics found for course, generating document-only export');
      }
    }

    const { data: questions, error: queryError } = await query;

    if (queryError) {
      console.error('Query error:', queryError);
      return new Response(
        JSON.stringify({ error: 'Failed to fetch questions' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // For course exports, allow empty questions if we have documents
    if ((!questions || questions.length === 0) && !courseId) {
      return new Response(
        JSON.stringify({ error: 'No questions found matching the criteria' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Found ${questions?.length || 0} questions, ${courseDocuments.length} course docs, ${topicsWithDocs.length} topics with docs`);

    // Group questions
    const groups = groupQuestions((questions || []) as Question[]);
    console.log(`Grouped into ${groups.length} question groups`);

    // Collect all image URLs
    const imageRefs = collectImageUrls(groups, includeAnswers);
    console.log(`Found ${imageRefs.length} images to include`);

    // Generate LaTeX with image references and documents
    const latexSource = generateFullLatex(
      groups, 
      includeHints, 
      includeAnswers, 
      imageRefs,
      courseDocuments.length > 0 ? courseDocuments : undefined,
      topicsWithDocs.length > 0 ? topicsWithDocs : undefined,
      courseTitle,
      courseDescription,
      watermarkText
    );
    console.log(`Generated LaTeX document (${latexSource.length} chars)`);

    // Create ZIP with LaTeX and images
    console.log('Creating ZIP file with images...');
    const zipBuffer = await createZipWithImages(latexSource, imageRefs, supabase);
    console.log(`ZIP file created (${zipBuffer.byteLength} bytes)`);

    // Return ZIP
    const filename = courseTitle 
      ? `${courseTitle.replace(/[^a-zA-Z0-9-_]/g, '-')}-Textbook.zip`
      : 'Oxford-Cambridge-Mock-Interview-Booklet.zip';

    return new Response(zipBuffer, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });

  } catch (error) {
    console.error('Export error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error', details: String(error) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
