import { useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Upload, FileSpreadsheet, Check, AlertCircle, Download } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Label } from "@/components/ui/label";
import { validateParts, formatValidationErrors } from "@/utils/multipartValidation";

interface BulkQuestionUploadProps {
  courseId: string;
  topics: { id: string; name: string }[];
  onUploadComplete: () => void;
}

interface ParsedPart {
  partNumber: number;
  questionText: string;
  questionFormat: string;
  modelAnswer: string;
  answerFormat: string;
  hints?: string;
  notesToGpt?: string;
}

interface ParsedQuestion {
  questionKey: string;
  title: string;
  topicName?: string;
  topicId?: string;
  difficultyHint: number;
  sharedText?: string;
  hasExtract: boolean;
  extractTitle?: string;
  extractContent?: string;
  extractInstructions?: string;
  extractTimeMinutes?: number;
  parts: ParsedPart[];
  isValid: boolean;
  errors: string[];
}

const truthy = (v?: string) =>
  !!v && ["true", "yes", "1", "y"].includes(v.toLowerCase().trim());

export const BulkQuestionUpload = ({ courseId, topics, onUploadComplete }: BulkQuestionUploadProps) => {
  const [open, setOpen] = useState(false);
  const [parsedQuestions, setParsedQuestions] = useState<ParsedQuestion[]>([]);
  const [uploading, setUploading] = useState(false);
  const [defaultTopicId, setDefaultTopicId] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const downloadTemplate = () => {
    const headers = [
      "question_key",
      "part_number",
      "title",
      "topic_name",
      "difficulty_hint",
      "shared_text",
      "question_text",
      "question_format",
      "model_answer",
      "answer_format",
      "hints",
      "notes_to_gpt",
      "has_extract",
      "extract_title",
      "extract_content",
      "extract_instructions",
      "extract_time_minutes",
    ];

    const topicName = topics[0]?.name || "Topic Name";

    // Standalone (single-part) question
    const standalone = [
      "q1", "1", "Basic Arithmetic", topicName, "2", "",
      "What is 2 + 2?", "plain",
      "The answer is 4.", "plain",
      "Think about basic addition", "Simple warm-up question",
      "false", "", "", "", "",
    ];

    // Multi-part question (two rows sharing question_key "q2")
    const multiPartA = [
      "q2", "1", "Quadratics", topicName, "4",
      "Consider the equation $x^2 - 5x + 6 = 0$.",
      "Factorise the quadratic.", "latex",
      "$(x-2)(x-3)$", "latex",
      "Find two numbers that multiply to 6 and add to 5", "",
      "false", "", "", "", "",
    ];
    const multiPartB = [
      "q2", "2", "Quadratics", topicName, "4",
      "Consider the equation $x^2 - 5x + 6 = 0$.",
      "Hence state the roots.", "latex",
      "$x = 2$ or $x = 3$", "latex",
      "Use your factorisation", "",
      "false", "", "", "", "",
    ];

    // Extract question (single part with extract)
    const extract = [
      "q3", "1", "Source Analysis", topicName, "3", "",
      "Using the extract, explain the author's main argument.", "plain",
      "The author argues that...", "plain",
      "Refer directly to the text", "",
      "true", "Extract A", "The full text of the extract goes here...",
      "Read the extract carefully before answering", "10",
    ];

    const rows = [headers, standalone, multiPartA, multiPartB, extract];
    const csvContent = rows
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "questions_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const parseCSV = (text: string): string[][] => {
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentCell = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const nextChar = text[i + 1];

      if (inQuotes) {
        if (char === '"' && nextChar === '"') {
          currentCell += '"';
          i++;
        } else if (char === '"') {
          inQuotes = false;
        } else {
          currentCell += char;
        }
      } else {
        if (char === '"') {
          inQuotes = true;
        } else if (char === ",") {
          currentRow.push(currentCell.trim());
          currentCell = "";
        } else if (char === "\n" || (char === "\r" && nextChar === "\n")) {
          currentRow.push(currentCell.trim());
          if (currentRow.some(cell => cell !== "")) {
            rows.push(currentRow);
          }
          currentRow = [];
          currentCell = "";
          if (char === "\r") i++;
        } else {
          currentCell += char;
        }
      }
    }

    currentRow.push(currentCell.trim());
    if (currentRow.some(cell => cell !== "")) {
      rows.push(currentRow);
    }

    return rows;
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith(".csv")) {
      toast.error("Please upload a CSV file");
      return;
    }

    try {
      const text = await file.text();
      const rows = parseCSV(text);

      if (rows.length < 2) {
        toast.error("CSV file must have a header row and at least one data row");
        return;
      }

      const headers = rows[0].map(h => h.toLowerCase().trim());
      const dataRows = rows.slice(1);

      const idx = (name: string) => headers.indexOf(name);
      const questionKeyIdx = idx("question_key");
      const partNumberIdx = idx("part_number");
      const titleIdx = idx("title");
      const topicNameIdx = idx("topic_name");
      const difficultyIdx = idx("difficulty_hint");
      const sharedTextIdx = idx("shared_text");
      const questionTextIdx = idx("question_text");
      const questionFormatIdx = idx("question_format");
      const modelAnswerIdx = idx("model_answer");
      const answerFormatIdx = idx("answer_format");
      const hintsIdx = idx("hints");
      const notesIdx = idx("notes_to_gpt");
      const hasExtractIdx = idx("has_extract");
      const extractTitleIdx = idx("extract_title");
      const extractContentIdx = idx("extract_content");
      const extractInstructionsIdx = idx("extract_instructions");
      const extractTimeIdx = idx("extract_time_minutes");

      if (titleIdx === -1 || questionTextIdx === -1 || modelAnswerIdx === -1) {
        toast.error("CSV must have title, question_text, and model_answer columns");
        return;
      }

      const get = (row: string[], i: number) => (i !== -1 ? row[i] || "" : "");

      // Group rows by question_key. Rows without a key become standalone groups.
      const groups = new Map<string, string[][]>();
      let autoKey = 0;
      for (const row of dataRows) {
        const rawKey = get(row, questionKeyIdx).trim();
        const key = rawKey || `__auto_${autoKey++}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(row);
      }

      const parsed: ParsedQuestion[] = Array.from(groups.entries()).map(([key, groupRows]) => {
        const errors: string[] = [];
        const first = groupRows[0];

        const title = get(first, titleIdx);
        const topicName = topicNameIdx !== -1 ? get(first, topicNameIdx) : undefined;
        const difficultyHint = difficultyIdx !== -1 ? parseInt(get(first, difficultyIdx)) || 3 : 3;
        const sharedText = sharedTextIdx !== -1 ? get(first, sharedTextIdx) : undefined;
        const hasExtract = hasExtractIdx !== -1 ? truthy(get(first, hasExtractIdx)) : false;
        const extractTitle = get(first, extractTitleIdx);
        const extractContent = get(first, extractContentIdx);
        const extractInstructions = get(first, extractInstructionsIdx);
        const extractTimeMinutes = extractTimeIdx !== -1 ? parseInt(get(first, extractTimeIdx)) || undefined : undefined;

        if (!title) errors.push("Missing title");

        // Resolve topic
        let topicId: string | undefined;
        if (topicName) {
          const matched = topics.find(t => t.name.toLowerCase() === topicName.toLowerCase());
          if (matched) topicId = matched.id;
          else errors.push(`Topic "${topicName}" not found`);
        }

        // Extract consistency
        if (hasExtract && !extractContent) {
          errors.push("has_extract is true but extract_content is empty");
        }

        // Build parts
        const parts: ParsedPart[] = groupRows.map((row, i) => {
          const rawPart = partNumberIdx !== -1 ? parseInt(get(row, partNumberIdx)) : NaN;
          return {
            partNumber: Number.isInteger(rawPart) ? rawPart : i + 1,
            questionText: get(row, questionTextIdx),
            questionFormat: (questionFormatIdx !== -1 ? get(row, questionFormatIdx) : "plain") || "plain",
            modelAnswer: get(row, modelAnswerIdx),
            answerFormat: (answerFormatIdx !== -1 ? get(row, answerFormatIdx) : "plain") || "plain",
            hints: hintsIdx !== -1 ? get(row, hintsIdx) : undefined,
            notesToGpt: notesIdx !== -1 ? get(row, notesIdx) : undefined,
          };
        });

        parts.forEach(p => {
          if (!p.questionText) errors.push(`Part ${p.partNumber}: missing question text`);
          if (!p.modelAnswer) errors.push(`Part ${p.partNumber}: missing model answer`);
        });

        // Validate part numbering (unique, consecutive from 1)
        const partErrors = validateParts(
          parts.map(p => ({
            partNumber: p.partNumber,
            questionText: p.questionText,
            modelAnswer: p.modelAnswer,
          }))
        );
        if (partErrors.length > 0) errors.push(formatValidationErrors(partErrors));

        return {
          questionKey: key,
          title,
          topicName,
          topicId,
          difficultyHint,
          sharedText: sharedText || undefined,
          hasExtract,
          extractTitle: extractTitle || undefined,
          extractContent: extractContent || undefined,
          extractInstructions: extractInstructions || undefined,
          extractTimeMinutes,
          parts: parts.sort((a, b) => a.partNumber - b.partNumber),
          isValid: errors.length === 0,
          errors,
        };
      });

      setParsedQuestions(parsed);
      setOpen(true);
    } catch (error) {
      console.error("Error parsing CSV:", error);
      toast.error("Failed to parse CSV file");
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleUpload = async () => {
    const questionsToUpload = parsedQuestions.map(q => ({
      ...q,
      topicId: q.topicId || defaultTopicId,
    }));

    const invalid = questionsToUpload.filter(q => !q.topicId || !q.isValid);
    if (invalid.length > 0) {
      toast.error("Please fix all errors and assign topics before uploading");
      return;
    }

    setUploading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      let successCount = 0;
      let failCount = 0;

      for (const q of questionsToUpload) {
        const extractFields = {
          has_extract: q.hasExtract,
          extract_title: q.hasExtract ? q.extractTitle || null : null,
          extract_content: q.hasExtract ? q.extractContent || null : null,
          extract_format: q.hasExtract ? "latex" : null,
          extract_instructions: q.hasExtract ? q.extractInstructions || null : null,
          extract_time_minutes: q.hasExtract ? q.extractTimeMinutes ?? null : null,
        };

        const sharedSection = q.sharedText
          ? [{ text: q.sharedText, format: "plain", appliesTo: "all" }]
          : null;

        // 1. Insert parent/container row
        const { data: parent, error: parentError } = await supabase
          .from("questions")
          .insert({
            title: q.title,
            topic_id: q.topicId!,
            difficulty_hint: q.difficultyHint,
            question_text: q.title, // placeholder (parent is a container)
            question_format: "plain",
            model_answer: "See parts",
            answer_format: "plain",
            hints: [],
            part_number: null,
            parent_question_id: null,
            parent_question_text: q.sharedText || null,
            parent_question_format: "plain",
            shared_text_sections: sharedSection as any,
            status: "approved",
            creator_id: user.id,
            ...extractFields,
          })
          .select("id")
          .single();

        if (parentError || !parent) {
          console.error("Error inserting parent question:", parentError);
          failCount++;
          continue;
        }

        // 2. Insert child parts
        const partsData = q.parts.map(p => ({
          parent_question_id: parent.id,
          part_number: p.partNumber,
          title: q.parts.length > 1 ? `${q.title} - Part ${p.partNumber}` : q.title,
          topic_id: q.topicId!,
          question_text: p.questionText,
          question_format: p.questionFormat,
          model_answer: p.modelAnswer,
          answer_format: p.answerFormat,
          hints: p.hints ? [{ text: p.hints, format: "plain", images: [] }] : [],
          notes_to_gpt: p.notesToGpt || null,
          parent_question_text: q.sharedText || null,
          parent_question_format: "plain",
          shared_text_sections: sharedSection as any,
          difficulty_hint: q.difficultyHint,
          status: "approved",
          creator_id: user.id,
          ...extractFields,
        }));

        const { error: partsError } = await supabase.from("questions").insert(partsData);
        if (partsError) {
          console.error("Error inserting question parts:", partsError);
          failCount++;
        } else {
          successCount++;
        }
      }

      if (successCount > 0) {
        toast.success(`Successfully uploaded ${successCount} question${successCount === 1 ? "" : "s"}`);
      }
      if (failCount > 0) {
        toast.error(`${failCount} question${failCount === 1 ? "" : "s"} failed to upload`);
      }

      if (successCount > 0) {
        setOpen(false);
        setParsedQuestions([]);
        onUploadComplete();
      }
    } catch (error: any) {
      console.error("Error uploading questions:", error);
      toast.error(error.message || "Failed to upload questions");
    } finally {
      setUploading(false);
    }
  };

  const validCount = parsedQuestions.filter(q => q.isValid && (q.topicId || defaultTopicId)).length;
  const totalCount = parsedQuestions.length;

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv"
        onChange={handleFileSelect}
        className="hidden"
      />

      <div className="flex gap-2">
        <Button variant="outline" onClick={downloadTemplate}>
          <Download className="h-4 w-4 mr-2" />
          Template
        </Button>
        <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
          <Upload className="h-4 w-4 mr-2" />
          Bulk Upload
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5" />
              Bulk Upload Preview
            </DialogTitle>
            <DialogDescription>
              Review the parsed questions before uploading. {validCount} of {totalCount} questions are valid.
              Rows sharing the same question_key are grouped into one multi-part question.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {parsedQuestions.some(q => !q.topicId) && (
              <div className="flex items-center gap-4 p-3 bg-muted rounded-lg">
                <Label className="whitespace-nowrap">Default Topic:</Label>
                <Select value={defaultTopicId} onValueChange={setDefaultTopicId}>
                  <SelectTrigger className="w-[250px]">
                    <SelectValue placeholder="Select default topic" />
                  </SelectTrigger>
                  <SelectContent>
                    {topics.map((topic) => (
                      <SelectItem key={topic.id} value={topic.id}>
                        {topic.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-sm text-muted-foreground">
                  Applied to questions without a matched topic
                </span>
              </div>
            )}

            <ScrollArea className="h-[400px] border rounded-lg">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[50px]">Status</TableHead>
                    <TableHead>Title</TableHead>
                    <TableHead>Topic</TableHead>
                    <TableHead>Parts</TableHead>
                    <TableHead>Extract</TableHead>
                    <TableHead>Issues</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {parsedQuestions.map((q, idx) => {
                    const hasTopic = q.topicId || defaultTopicId;
                    const isFullyValid = q.isValid && hasTopic;

                    return (
                      <TableRow key={idx}>
                        <TableCell>
                          {isFullyValid ? (
                            <Check className="h-4 w-4 text-green-600" />
                          ) : (
                            <AlertCircle className="h-4 w-4 text-destructive" />
                          )}
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate">
                          {q.title || <span className="text-muted-foreground italic">Missing</span>}
                        </TableCell>
                        <TableCell>
                          {q.topicId ? (
                            <Badge variant="secondary">{q.topicName}</Badge>
                          ) : defaultTopicId ? (
                            <Badge variant="outline">
                              {topics.find(t => t.id === defaultTopicId)?.name} (default)
                            </Badge>
                          ) : (
                            <Badge variant="destructive">No topic</Badge>
                          )}
                        </TableCell>
                        <TableCell>{q.parts.length}</TableCell>
                        <TableCell>
                          {q.hasExtract ? (
                            <Badge variant="secondary">Yes</Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {q.errors.length > 0 && (
                            <span className="text-sm text-destructive">
                              {q.errors.join(", ")}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </ScrollArea>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleUpload}
              disabled={uploading || validCount === 0}
            >
              {uploading ? "Uploading..." : `Upload ${validCount} Questions`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
