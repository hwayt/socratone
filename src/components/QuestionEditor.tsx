import { QUESTION_COLUMNS } from "@/lib/questionColumns";
import { withQuestionSecretsStrict } from "@/lib/questionSecrets";
import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { FileText, Info, Link2 } from "lucide-react";
import { MultipartQuestionForm, SharedTextSection } from "./MultipartQuestionForm";
import RichTextEditorCompact from "./RichTextEditorCompact";
import { LatexRenderer } from "./LatexRenderer";
import { validateParts, formatValidationErrors, renumberParts } from "@/utils/multipartValidation";
import { SyllabusItemSelector } from "./syllabus/SyllabusItemSelector";

interface QuestionEditorProps {
  question: any;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

interface Topic {
  id: string;
  name: string;
  course_id: string | null;
}

export const QuestionEditor = ({ question, open, onOpenChange, onSuccess }: QuestionEditorProps) => {
  const [submitting, setSubmitting] = useState(false);
  const [topics, setTopics] = useState<Topic[]>([]);

  // Basic info state
  const [title, setTitle] = useState(question.title || "");
  const [topicId, setTopicId] = useState(question.topic_id || "");
  const [difficultyHint, setDifficultyHint] = useState((question.difficulty_hint || 3).toString());
  const [isFreePreview, setIsFreePreview] = useState(question.is_free_preview || false);

  // Parts state - always use parts model (id is database ID for existing parts)
  const [parts, setParts] = useState<Array<{
    id?: string;
    partNumber: number;
    questionText: string;
    questionFormat: 'plain' | 'latex';
    questionImages: string[];
    hints: Array<{ text: string; format: 'plain' | 'latex'; images: string[] }>;
    modelAnswer: string;
    answerFormat: 'plain' | 'latex';
    answerImages: string[];
    notesToGpt?: string;
  }>>([]);
  const [originalPartIds, setOriginalPartIds] = useState<Set<string>>(new Set());
  const [parentQuestionText, setParentQuestionText] = useState("");
  const [parentQuestionFormat, setParentQuestionFormat] = useState<'plain' | 'latex'>('plain');
  const [sharedTextSections, setSharedTextSections] = useState<SharedTextSection[]>([]);

  // Extract state
  const [hasExtract, setHasExtract] = useState(question.has_extract || false);
  const [extractTitle, setExtractTitle] = useState(question.extract_title || "");
  const [extractContent, setExtractContent] = useState(question.extract_content || "");
  const [extractEditorMode, setExtractEditorMode] = useState<'rich' | 'latex'>('rich');
  const [extractUrl, setExtractUrl] = useState(question.extract_url || "");
  const [extractDescription, setExtractDescription] = useState(question.extract_description || "");
  const [extractSubscriptionNeeded, setExtractSubscriptionNeeded] = useState(question.extract_subscription_needed || false);
  const [extractSubscriptionDetails, setExtractSubscriptionDetails] = useState(question.extract_subscription_details || "");
  const [extractTimeMinutes, setExtractTimeMinutes] = useState<string>((question.extract_time_minutes || 10).toString());
  const [extractInstructions, setExtractInstructions] = useState(question.extract_instructions || "");

  // Syllabus mapping state
  const [syllabusEnabled, setSyllabusEnabled] = useState(false);
  const [syllabusMappings, setSyllabusMappings] = useState<Array<{ syllabus_item_id: string; weight: number; coverage_type: 'introduces' | 'practises' | 'tests' | null }>>([]);
  const [courseId, setCourseId] = useState<string | null>(null);

  // Track if initial data has loaded
  const [dataLoaded, setDataLoaded] = useState(false);
  const [loadedTopics, setLoadedTopics] = useState<Topic[]>([]);

  useEffect(() => {
    const load = async () => {
      const { data: topicsData } = await supabase
        .from("topics")
        .select("id, name, course_id")
        .eq("is_active", true);
      
      if (topicsData) {
        setTopics(topicsData);
        setLoadedTopics(topicsData);
      }
      setDataLoaded(true);
    };
    load();
  }, []);

  // Load syllabus mappings when question changes
  useEffect(() => {
    const loadSyllabusMappings = async () => {
      if (!question.id || !topicId) return;
      
      // Get course ID from topic
      const topic = topics.find(t => t.id === topicId);
      if (!topic?.course_id) return;
      
      setCourseId(topic.course_id);
      
      // Check if syllabus is enabled
      const { data: course } = await supabase
        .from("courses")
        .select("enable_syllabus_tracking")
        .eq("id", topic.course_id)
        .single();
      
      setSyllabusEnabled(course?.enable_syllabus_tracking || false);
      
      if (course?.enable_syllabus_tracking) {
        // Load existing mappings
        const { data: mappings } = await supabase
          .from("question_syllabus_map")
          .select("syllabus_item_id, weight, coverage_type")
          .eq("question_id", question.id);
        
        setSyllabusMappings(mappings || []);
      }
    };
    
    loadSyllabusMappings();
  }, [question.id, topicId, topics]);

  // Effect to reset question state when dialog opens - waits for data to be loaded
  useEffect(() => {
    if (!open || !dataLoaded || loadedTopics.length === 0) return;
    
    // Reset all state when question changes
    setTitle(question.title || "");
    const newTopicId = question.topic_id || "";
    
    setTopicId(newTopicId);
    setDifficultyHint((question.difficulty_hint || 3).toString());
    setIsFreePreview(question.is_free_preview || false);
    
    setHasExtract(question.has_extract || false);
    setExtractTitle(question.extract_title || "");
    setExtractContent(question.extract_content || "");
    setExtractEditorMode('rich');
    setExtractUrl(question.extract_url || "");
    setExtractDescription(question.extract_description || "");
    setExtractSubscriptionNeeded(question.extract_subscription_needed || false);
    setExtractSubscriptionDetails(question.extract_subscription_details || "");
    setExtractTimeMinutes((question.extract_time_minutes || 10).toString());
    setExtractInstructions(question.extract_instructions || "");
    
    // Reset parts state before loading
    setParts([]);
    setParentQuestionText(question.parent_question_text || "");
    setParentQuestionFormat((question.parent_question_format || 'plain') as 'plain' | 'latex');
    setSharedTextSections(
      Array.isArray(question.shared_text_sections) ? question.shared_text_sections : []
    );
    
    // Load child parts from database
    const loadParts = async () => {
      const { data: childPartRows } = await supabase
        .from("questions")
        .select(QUESTION_COLUMNS)
        .eq("parent_question_id", question.id)
        .order("part_number");

      // model_answer / hints / notes_to_gpt come from the server. If they cannot be loaded, do NOT open the
      // editor with empty values: saving would overwrite the real ones.
      let childParts: any[] | null = null;
      let legacySecrets: { model_answer: string | null; hints: any; notes_to_gpt: string | null } | null = null;
      try {
        if (childPartRows && childPartRows.length > 0) {
          childParts = await withQuestionSecretsStrict(childPartRows as any[]);
        } else {
          [legacySecrets] = await withQuestionSecretsStrict([{ id: question.id }]);
        }
      } catch (e) {
        console.error("Could not load the answers for editing:", e);
        toast.error(e instanceof Error ? e.message : "Could not load this question's answers");
        onOpenChange(false);
        return;
      }

      if (childParts && childParts.length > 0) {
        // Load parts from children - include database IDs for updates
        const loadedParts = childParts.map(part => ({
          id: part.id,
          partNumber: part.part_number || 1,
          questionText: part.question_text || '',
          questionFormat: (part.question_format || 'plain') as 'plain' | 'latex',
          questionImages: part.question_images || [],
          hints: (Array.isArray(part.hints) ? part.hints : [{ text: "", format: 'plain', images: [] }]) as Array<{ text: string; format: 'plain' | 'latex'; images: string[] }>,
          modelAnswer: part.model_answer || '',
          answerFormat: (part.answer_format || 'plain') as 'plain' | 'latex',
          answerImages: part.answer_images || [],
          notesToGpt: part.notes_to_gpt || '',
        }));
        
        // Track original IDs for upsert logic
        setOriginalPartIds(new Set(childParts.map(p => p.id)));
        setParts(loadedParts);
        
        // Load shared text from parent or first child
        const legacyText = question.parent_question_text || childParts[0].parent_question_text || "";
        const legacyFormat = (question.parent_question_format || childParts[0].parent_question_format || 'plain') as 'plain' | 'latex';
        setParentQuestionText(legacyText);
        setParentQuestionFormat(legacyFormat);
        
        // Load shared text sections - migrate legacy if needed
        const sections = question.shared_text_sections || childParts[0].shared_text_sections;
        const loadedSections = Array.isArray(sections) ? sections : [];
        
        // If no shared text sections exist but there's legacy parent_question_text, migrate it
        if (loadedSections.length === 0 && legacyText.trim()) {
          setSharedTextSections([{
            text: legacyText,
            format: legacyFormat,
            appliesTo: 'all' as const
          }]);
        } else {
          setSharedTextSections(loadedSections);
        }
      } else {
        // No children found - this is a legacy single question, create Part 1 from parent data
        setParts([{
          partNumber: 1,
          questionText: question.question_text || '',
          questionFormat: (question.question_format || 'plain') as 'plain' | 'latex',
          questionImages: question.question_images || [],
          hints: (Array.isArray(legacySecrets?.hints) ? legacySecrets!.hints : [{ text: "", format: 'plain', images: [] }]) as Array<{ text: string; format: 'plain' | 'latex'; images: string[] }>,
          modelAnswer: legacySecrets?.model_answer || '',
          answerFormat: (question.answer_format || 'plain') as 'plain' | 'latex',
          answerImages: question.answer_images || [],
          notesToGpt: legacySecrets?.notes_to_gpt || '',
        }]);
        
        // Also migrate legacy shared text for single questions
        const legacyText = question.parent_question_text || "";
        const legacyFormat = (question.parent_question_format || 'plain') as 'plain' | 'latex';
        if (legacyText.trim()) {
          setSharedTextSections([{
            text: legacyText,
            format: legacyFormat,
            appliesTo: 'all' as const
          }]);
        }
      }
    };
    
    loadParts();
  }, [question, open, dataLoaded, loadedTopics]);

  const handleSubmit = async () => {
    // Validation
    if (!title.trim() || !topicId) {
      toast.error("Please fill in all required fields");
      return;
    }

    for (const part of parts) {
      if (!part.questionText.trim() || !part.modelAnswer.trim()) {
        toast.error(`Part ${part.partNumber}: Question text and model answer are required`);
        return;
      }
    }

    // Validate part numbers are unique and consecutive
    const partsForValidation = parts.map(p => ({
      id: p.id,
      partNumber: p.partNumber,
      questionText: p.questionText,
      modelAnswer: p.modelAnswer
    }));
    const validationErrors = validateParts(partsForValidation);
    if (validationErrors.length > 0) {
      toast.error(formatValidationErrors(validationErrors));
      return;
    }

    setSubmitting(true);

    try {
      // Update parent question (container only - no question content)
      const { error: mainError } = await supabase
        .from("questions")
        .update({
          title: title.trim(),
          topic_id: topicId,
          difficulty_hint: parseInt(difficultyHint) || 3,
          is_free_preview: isFreePreview,
          // Parent is now just a container - clear question content
          question_text: title.trim(), // Required field, use title as placeholder
          question_format: 'plain',
          question_images: [],
          hints: [],
          hint_images: [],
          model_answer: 'See parts', // Required field
          answer_format: 'plain',
          answer_images: [],
          notes_to_gpt: null,
          part_number: null, // Parent is not a part
          parent_question_id: null,
          parent_question_text: parentQuestionText.trim() || null,
          parent_question_format: parentQuestionFormat,
          shared_text_sections: sharedTextSections.length > 0 ? (sharedTextSections as any) : null,
          has_extract: hasExtract,
          extract_title: hasExtract ? extractTitle.trim() || null : null,
          extract_content: hasExtract ? extractContent.trim() || null : null,
          extract_format: hasExtract ? 'latex' : null,
          extract_url: hasExtract ? extractUrl.trim() || null : null,
          extract_description: hasExtract ? extractDescription.trim() || null : null,
          extract_subscription_needed: hasExtract ? extractSubscriptionNeeded : false,
          extract_subscription_details: hasExtract && extractSubscriptionNeeded ? extractSubscriptionDetails.trim() || null : null,
          extract_time_minutes: hasExtract ? parseInt(extractTimeMinutes) : null,
          extract_instructions: hasExtract ? extractInstructions.trim() || null : null,
        })
        .eq("id", question.id);

      if (mainError) throw mainError;

      // Use upsert pattern: update existing, insert new, archive removed
      const currentPartIds = new Set(parts.filter(p => p.id).map(p => p.id!));
      const removedPartIds = [...originalPartIds].filter(id => !currentPartIds.has(id));

      // Archive removed parts (set status to 'archived' instead of deleting)
      if (removedPartIds.length > 0) {
        const { error: archiveError } = await supabase
          .from("questions")
          .update({ status: 'archived' })
          .in("id", removedPartIds);

        if (archiveError) {
          console.error("Error archiving removed parts:", archiveError);
          throw new Error("Failed to update question parts. You may not have permission to modify this question.");
        }
      }

      // Update existing parts and insert new ones
      for (const part of parts) {
        const partData = {
          parent_question_id: question.id,
          part_number: part.partNumber,
          title: parts.length > 1 ? `${title.trim()} - Part ${part.partNumber}` : title.trim(),
          topic_id: topicId,
          question_text: part.questionText.trim(),
          question_format: part.questionFormat,
          question_images: part.questionImages,
          parent_question_text: parentQuestionText.trim() || null,
          parent_question_format: parentQuestionFormat,
          shared_text_sections: sharedTextSections.length > 0 ? (sharedTextSections as any) : null,
          hints: part.hints.filter(h => h.text.trim()) as any,
          hint_images: part.hints.filter(h => h.text.trim()).map(h => h.images),
          model_answer: part.modelAnswer.trim(),
          answer_format: part.answerFormat,
          answer_images: part.answerImages,
          notes_to_gpt: part.notesToGpt?.trim() || null,
          difficulty_hint: parseInt(difficultyHint) || 3,
          is_free_preview: isFreePreview,
          status: 'approved',
          has_extract: hasExtract,
          extract_title: hasExtract ? extractTitle.trim() || null : null,
          extract_content: hasExtract ? extractContent.trim() || null : null,
          extract_format: hasExtract ? 'latex' : null,
          extract_url: hasExtract ? extractUrl.trim() || null : null,
          extract_description: hasExtract ? extractDescription.trim() || null : null,
          extract_subscription_needed: hasExtract ? extractSubscriptionNeeded : false,
          extract_subscription_details: hasExtract && extractSubscriptionNeeded ? extractSubscriptionDetails.trim() || null : null,
          extract_time_minutes: hasExtract ? parseInt(extractTimeMinutes) : null,
          extract_instructions: hasExtract ? extractInstructions.trim() || null : null,
        };

        if (part.id) {
          // Update existing part
          const { error: updateError } = await supabase
            .from("questions")
            .update(partData)
            .eq("id", part.id);

          if (updateError) throw updateError;
        } else {
          // Insert new part
          const { error: insertError } = await supabase
            .from("questions")
            .insert(partData);

          if (insertError) throw insertError;
        }
      }

      // Save syllabus mappings if enabled
      if (syllabusEnabled && courseId) {
        // Delete existing mappings for this question
        const { error: deleteMapError } = await supabase
          .from("question_syllabus_map")
          .delete()
          .eq("question_id", question.id);

        if (deleteMapError) {
          console.error("Error deleting old syllabus mappings:", deleteMapError);
        }

        // Insert new mappings
        if (syllabusMappings.length > 0) {
          const mappingsToInsert = syllabusMappings.map(m => ({
            question_id: question.id,
            syllabus_item_id: m.syllabus_item_id,
            weight: m.weight,
            coverage_type: m.coverage_type
          }));

          const { error: insertMapError } = await supabase
            .from("question_syllabus_map")
            .insert(mappingsToInsert);

          if (insertMapError) {
            console.error("Error inserting syllabus mappings:", insertMapError);
            toast.error("Question saved but failed to update syllabus links");
          }
        }
      }

      toast.success("Question updated successfully!");
      onSuccess();
      onOpenChange(false);
    } catch (error) {
      console.error("Error updating question:", error);
      toast.error("Failed to update question");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Question</DialogTitle>
        </DialogHeader>
        
        <div className="space-y-6 py-4">
          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription>
              You're editing an existing question. Make your changes and click "Save Changes" when done.
            </AlertDescription>
          </Alert>

          {/* Basic Information */}
          <Card className="basic-info-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Basic Information
              </CardTitle>
              <CardDescription>Question title, topic, and difficulty</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="edit-title">Title *</Label>
                <Input
                  id="edit-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter a descriptive title for the question"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-topic">Topic *</Label>
                <Select value={topicId} onValueChange={setTopicId}>
                  <SelectTrigger id="edit-topic">
                    <SelectValue placeholder="Select a topic" />
                  </SelectTrigger>
                  <SelectContent>
                    {topics.map((topic) => (
                      <SelectItem key={topic.id} value={topic.id}>
                        {topic.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-difficulty">Difficulty Hint</Label>
                <Select value={difficultyHint} onValueChange={setDifficultyHint}>
                  <SelectTrigger id="edit-difficulty">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 - Very Easy</SelectItem>
                    <SelectItem value="2">2 - Easy</SelectItem>
                    <SelectItem value="3">3 - Medium</SelectItem>
                    <SelectItem value="4">4 - Hard</SelectItem>
                    <SelectItem value="5">5 - Very Hard</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Separator />

              <div className="flex items-center space-x-2">
                <Checkbox
                  id="edit-free-preview"
                  checked={isFreePreview}
                  onCheckedChange={(checked) => setIsFreePreview(!!checked)}
                />
                <div>
                  <Label htmlFor="edit-free-preview" className="cursor-pointer font-medium">
                    Free Preview Question
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Allow non-subscribers to access this question for free
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Syllabus Mapping (if enabled) */}
          {syllabusEnabled && courseId && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Link2 className="h-5 w-5" />
                  Syllabus Links
                </CardTitle>
                <CardDescription>Link this question to syllabus items for mastery tracking</CardDescription>
              </CardHeader>
              <CardContent>
                <SyllabusItemSelector
                  courseId={courseId}
                  questionId={question.id}
                  selectedItems={syllabusMappings}
                  onChange={setSyllabusMappings}
                />
              </CardContent>
            </Card>
          )}

          {/* Extract Toggle */}
          <Card className="extract-checkbox">
            <CardContent className="pt-6">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="edit-extract"
                  checked={hasExtract}
                  onCheckedChange={(checked) => setHasExtract(!!checked)}
                />
                <div>
                  <Label htmlFor="edit-extract" className="cursor-pointer font-medium">
                    This question has an extract
                  </Label>
                  <p className="text-sm text-muted-foreground mt-1">
                    Students will need to read a passage, article, or data before answering
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Extract Fields */}
          {hasExtract && (
            <Card>
              <CardHeader>
                <CardTitle>Extract Details</CardTitle>
                <CardDescription>Provide the extract content or URL for students to review</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-extract-title">Extract Title</Label>
                  <Input
                    id="edit-extract-title"
                    value={extractTitle}
                    onChange={(e) => setExtractTitle(e.target.value)}
                    placeholder="E.g., 'The Economist: Trade Wars'"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Extract Content</Label>
                    <Select value={extractEditorMode} onValueChange={(v: 'rich' | 'latex') => setExtractEditorMode(v)}>
                      <SelectTrigger className="w-32 h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="rich">Rich</SelectItem>
                        <SelectItem value="latex">LaTeX</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {extractEditorMode === 'rich' ? (
                    <RichTextEditorCompact
                      content={extractContent}
                      onChange={setExtractContent}
                      placeholder="Enter the extract text here. You can use LaTeX for mathematical content..."
                      rows={8}
                    />
                  ) : (
                    <Textarea
                      value={extractContent}
                      onChange={(e) => setExtractContent(e.target.value)}
                      placeholder="Enter LaTeX (use $...$ for inline maths, $$...$$ for display)"
                      rows={8}
                      className="font-mono"
                    />
                  )}
                  {extractContent?.trim() && (
                    <div className="mt-2 p-4 border rounded-md bg-muted/30">
                      <p className="text-xs text-muted-foreground mb-2">Preview:</p>
                      <LatexRenderer content={extractContent} />
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-extract-url">Or Extract URL (link to external resource)</Label>
                  <Input
                    id="edit-extract-url"
                    value={extractUrl}
                    onChange={(e) => setExtractUrl(e.target.value)}
                    placeholder="https://example.com/article"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-extract-description">Extract Description</Label>
                  <Textarea
                    id="edit-extract-description"
                    value={extractDescription}
                    onChange={(e) => setExtractDescription(e.target.value)}
                    placeholder="Brief description of the extract..."
                    rows={2}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-extract-time">Reading Time (minutes)</Label>
                  <Input
                    id="edit-extract-time"
                    type="number"
                    value={extractTimeMinutes}
                    onChange={(e) => setExtractTimeMinutes(e.target.value)}
                    min="1"
                    max="120"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edit-extract-instructions">Instructions for Reading</Label>
                  <Textarea
                    id="edit-extract-instructions"
                    value={extractInstructions}
                    onChange={(e) => setExtractInstructions(e.target.value)}
                    placeholder="E.g., 'Read carefully and make notes'"
                    rows={2}
                  />
                </div>

                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="edit-extract-subscription"
                    checked={extractSubscriptionNeeded}
                    onCheckedChange={(checked) => setExtractSubscriptionNeeded(!!checked)}
                  />
                  <Label htmlFor="edit-extract-subscription" className="cursor-pointer">
                    Subscription required to access extract
                  </Label>
                </div>

                {extractSubscriptionNeeded && (
                  <div className="space-y-2">
                    <Label htmlFor="edit-extract-sub-details">Subscription Details</Label>
                    <Textarea
                      id="edit-extract-sub-details"
                      value={extractSubscriptionDetails}
                      onChange={(e) => setExtractSubscriptionDetails(e.target.value)}
                      placeholder="Which subscription service and how to access..."
                      rows={2}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Question Parts - Always show */}
          <MultipartQuestionForm
            parts={parts}
            onPartsChange={setParts}
            parentQuestionText={parentQuestionText}
            onParentQuestionTextChange={setParentQuestionText}
            parentQuestionFormat={parentQuestionFormat}
            onParentQuestionFormatChange={setParentQuestionFormat}
            sharedTextSections={sharedTextSections}
            onSharedTextSectionsChange={setSharedTextSections}
          />

          <Separator />

          {/* Action Buttons */}
          <div className="flex gap-3 justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={submitting}
            >
              {submitting ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};