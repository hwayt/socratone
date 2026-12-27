import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useBackFallback } from "@/hooks/useGoBack";
import { supabase } from "@/integrations/supabase/client";
import { getCreatorRatingStats } from "@/lib/questionAccess";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2, FileText, BarChart3, CheckCircle, Clock, XCircle, TrendingUp, Info, Edit, Download, Link2 } from "lucide-react";
import { LatexRenderer } from "@/components/LatexRenderer";
import { ImageUpload } from "@/components/ImageUpload";
import { ContentRenderer } from "@/components/ContentRenderer";
import { UnreadComments } from "@/components/UnreadComments";
import { MultipartQuestionForm, SharedTextSection } from "@/components/MultipartQuestionForm";
import { QUESTION_COLUMNS } from "@/lib/questionColumns";
import { withQuestionSecretsStrict } from "@/lib/questionSecrets";

import RichTextEditorCompact from "@/components/RichTextEditorCompact";
import { validateParts, formatValidationErrors, validateExistingPartsHaveIds } from "@/utils/multipartValidation";
import { SyllabusItemSelector } from "@/components/syllabus/SyllabusItemSelector";

interface Topic {
  id: string;
  name: string;
  course_id?: string | null;
}

interface Hint {
  text: string;
  format: 'plain' | 'latex';
  images: string[];
}

interface Submission {
  id: string;
  title: string;
  status: string;
  created_at: string;
  difficulty_hint: number;
  admin_comment: string | null;
  topic_id: string;
  topics?: { name: string };
  part_number?: number | null;
  parent_question_id?: string | null;
  submission_group_id?: string | null;
  question_text: string;
  model_answer: string;
  question_format: string;
  answer_format: string;
  notes_to_gpt: string | null;
  hints: any;
  question_images: string[] | null;
  answer_images: string[] | null;
  original_submission_id?: string | null;
  has_extract?: boolean | null;
  extract_title?: string | null;
  extract_content?: string | null;
  extract_url?: string | null;
  extract_description?: string | null;
  extract_subscription_needed?: boolean | null;
  extract_subscription_details?: string | null;
  extract_time_minutes?: number | null;
  extract_instructions?: string | null;
}

interface CreatorStats {
  totalSubmissions: number;
  approved: number;
  pending: number;
  rejected: number;
  drafts: number;
  totalAttempts: number;
  avgConfidence: number | null;
  avgDifficulty: number | null;
  avgQuality: number | null;
}

const Creator = () => {
  const navigate = useNavigate();
  useBackFallback("/dashboard");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [courses, setCourses] = useState<{ id: string; title: string; is_archived?: boolean }[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [filteredTopics, setFilteredTopics] = useState<Topic[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [stats, setStats] = useState<CreatorStats>({
    totalSubmissions: 0,
    approved: 0,
    pending: 0,
    rejected: 0,
    drafts: 0,
    totalAttempts: 0,
    avgConfidence: null,
    avgDifficulty: null,
    avgQuality: null,
  });
  const [activeTab, setActiveTab] = useState("create");
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  
  // Track if we're editing an existing submission
  const [editingSubmissionId, setEditingSubmissionId] = useState<string | null>(null);
  const [editingOriginalStatus, setEditingOriginalStatus] = useState<string | null>(null);
  
  // Track if we're editing an existing question (from admin/topic pages)
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  
  // Track draft deletion
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  
  // Create new topic dialog
  const [showCreateTopicDialog, setShowCreateTopicDialog] = useState(false);
  const [newTopicName, setNewTopicName] = useState("");
  const [creatingTopic, setCreatingTopic] = useState(false);

  // Form state
  const [title, setTitle] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [topicId, setTopicId] = useState("");
  const [difficultyHint, setDifficultyHint] = useState("3");
  
  // Parts state - always use parts model (every question has at least one part)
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
  }>>([{
    partNumber: 1,
    questionText: "",
    questionFormat: 'plain',
    questionImages: [],
    hints: [{ text: "", format: 'plain', images: [] }],
    modelAnswer: "",
    answerFormat: 'plain',
    answerImages: [],
    notesToGpt: "",
  }]);
  const [parentQuestionText, setParentQuestionText] = useState("");
  const [parentQuestionFormat, setParentQuestionFormat] = useState<'plain' | 'latex'>('plain');
  const [sharedTextSections, setSharedTextSections] = useState<SharedTextSection[]>([]);
  const [approvedQuestions, setApprovedQuestions] = useState<Array<{id: string, title: string, parent_question_id: string | null, topic_id: string}>>([]);
  
  // Legacy single question state - kept for backwards compatibility with draft loading
  // These are only used temporarily when loading old single-question drafts
  const [questionText, setQuestionText] = useState("");
  const [questionFormat, setQuestionFormat] = useState<'plain' | 'latex'>('plain');
  const [questionImages, setQuestionImages] = useState<string[]>([]);
  const [hints, setHints] = useState<Hint[]>([{ text: "", format: 'plain', images: [] }]);
  const [modelAnswer, setModelAnswer] = useState("");
  const [answerFormat, setAnswerFormat] = useState<'plain' | 'latex'>('plain');
  const [answerImages, setAnswerImages] = useState<string[]>([]);
  const [notesToGpt, setNotesToGpt] = useState("");
  
  // Extract question state
  const [hasExtract, setHasExtract] = useState(false);
  const [extractTitle, setExtractTitle] = useState("");
  const [extractContent, setExtractContent] = useState("");
  const [extractEditorMode, setExtractEditorMode] = useState<'rich' | 'latex'>('rich');
  const [extractUrl, setExtractUrl] = useState("");
  const [extractDescription, setExtractDescription] = useState("");
  const [extractSubscriptionNeeded, setExtractSubscriptionNeeded] = useState(false);
  const [extractSubscriptionDetails, setExtractSubscriptionDetails] = useState("");
  const [extractTimeMinutes, setExtractTimeMinutes] = useState<string>("10");
  const [extractInstructions, setExtractInstructions] = useState("");
  
  // Syllabus mapping state
  const [syllabusMappings, setSyllabusMappings] = useState<Array<{
    syllabus_item_id: string;
    weight: number;
    coverage_type: 'introduces' | 'practises' | 'tests' | null;
  }>>([]);

  useEffect(() => {
    checkAuth();
    loadData();
    checkForEditParam();
  }, []);

  const checkForEditParam = async () => {
    const params = new URLSearchParams(window.location.search);
    const editQuestionId = params.get('editQuestion');
    const courseIdParam = params.get('courseId');
    
    // Auto-select course if passed via URL
    if (courseIdParam) {
      setSelectedCourseId(courseIdParam);
    }
    
    if (editQuestionId) {
      await loadQuestionForEditing(editQuestionId);
      setActiveTab("create");
    }
  };

  const loadQuestionForEditing = async (questionId: string) => {
    try {
      // Load the question
      const { data: questionRow, error } = await supabase
        .from("questions")
        .select(QUESTION_COLUMNS)
        .eq("id", questionId)
        .single();

      if (error || !questionRow) {
        toast.error("Failed to load question");
        return;
      }
      // model_answer / hints / notes_to_gpt come from the server, and loading must not fall back to empty
      // values: saving would write them back over the real ones
      const [question] = await withQuestionSecretsStrict([questionRow as any]) as any[];

      // If this question is a part of a multipart question, load the parent instead
      if (question.parent_question_id) {
        await loadQuestionForEditing(question.parent_question_id);
        return;
      }

      setEditingQuestionId(questionId);
      
      // Set basic info
      setTitle(question.title || "");
      // Subjects removed - now course-based
      setTopicId(question.topic_id || "");
      setDifficultyHint((question.difficulty_hint || 3).toString());
      
      // Set extract info
      setHasExtract(question.has_extract || false);
      setExtractTitle(question.extract_title || "");
      setExtractContent(question.extract_content || "");
      setExtractEditorMode('rich'); // Always default to rich editor
      setExtractUrl(question.extract_url || "");
      setExtractDescription(question.extract_description || "");
      setExtractSubscriptionNeeded(question.extract_subscription_needed || false);
      setExtractSubscriptionDetails(question.extract_subscription_details || "");
      setExtractTimeMinutes((question.extract_time_minutes || 10).toString());
      setExtractInstructions(question.extract_instructions || "");

      // Load child parts from database
      const { data: childPartRows } = await supabase
        .from("questions")
        .select(QUESTION_COLUMNS)
        .eq("parent_question_id", questionId)
        .eq("status", "approved")
        .order("part_number");
      const childParts = childPartRows ? ((await withQuestionSecretsStrict(childPartRows as any[])) as any[]) : childPartRows;
      
      if (childParts && childParts.length > 0) {
        // Some questions may have duplicate parts due to previous edit bugs.
        // Prefer the newest row per part number for editing.
        const byPartNumber = new Map<number, any>();
        for (const part of childParts) {
          const pn = part.part_number || 1;
          const existing = byPartNumber.get(pn);
          if (!existing) {
            byPartNumber.set(pn, part);
            continue;
          }
          const existingTime = new Date(existing.created_at).getTime();
          const partTime = new Date(part.created_at).getTime();
          if (partTime > existingTime) byPartNumber.set(pn, part);
        }

        const dedupedChildParts = Array.from(byPartNumber.values()).sort(
          (a, b) => (a.part_number || 0) - (b.part_number || 0)
        );

        // Load parts from children
        const legacyText = question.parent_question_text || dedupedChildParts[0].parent_question_text || "";
        const legacyFormat = (question.parent_question_format || dedupedChildParts[0].parent_question_format || 'plain') as 'plain' | 'latex';
        setParentQuestionText(legacyText);
        setParentQuestionFormat(legacyFormat);

        // Load shared text sections - migrate legacy if needed
        const sections = question.shared_text_sections || dedupedChildParts[0].shared_text_sections;
        const loadedSections = Array.isArray(sections) ? sections : [];

        // If no shared text sections exist but there's legacy parent_question_text, migrate it
        if (loadedSections.length === 0 && legacyText.trim()) {
          setSharedTextSections([{
            text: legacyText,
            format: legacyFormat,
            appliesTo: 'all' as const
          }]);
        } else {
          setSharedTextSections(loadedSections as unknown as SharedTextSection[]);
        }

        const loadedParts = dedupedChildParts.map(part => ({
          id: part.id,
          partNumber: part.part_number || 1,
          questionText: part.question_text || '',
          questionFormat: (part.question_format || 'plain') as 'plain' | 'latex',
          questionImages: part.question_images || [],
          hints: (Array.isArray(part.hints) && part.hints.length > 0 ? part.hints : [{ text: "", format: 'plain', images: [] }]) as Array<{ text: string; format: 'plain' | 'latex'; images: string[] }>,
          modelAnswer: part.model_answer || '',
          answerFormat: (part.answer_format || 'plain') as 'plain' | 'latex',
          answerImages: part.answer_images || [],
          notesToGpt: part.notes_to_gpt || '',
        }));

        setParts(loadedParts);
      } else {
        // No children found - this is a legacy single question, create Part 1 from parent data
        const legacyText = question.parent_question_text || "";
        const legacyFormat = (question.parent_question_format || 'plain') as 'plain' | 'latex';

        setParts([{
          partNumber: 1,
          questionText: question.question_text || '',
          questionFormat: (question.question_format || 'plain') as 'plain' | 'latex',
          questionImages: question.question_images || [],
          hints: (Array.isArray(question.hints) && question.hints.length > 0 ? question.hints : [{ text: "", format: 'plain', images: [] }]) as Array<{ text: string; format: 'plain' | 'latex'; images: string[] }>,
          modelAnswer: question.model_answer || '',
          answerFormat: (question.answer_format || 'plain') as 'plain' | 'latex',
          answerImages: question.answer_images || [],
          notesToGpt: question.notes_to_gpt || '',
        }]);
        setParentQuestionText(legacyText);
        setParentQuestionFormat(legacyFormat);

        // Migrate legacy shared text for single questions too
        if (legacyText.trim()) {
          setSharedTextSections([{
            text: legacyText,
            format: legacyFormat,
            appliesTo: 'all' as const
          }]);
        } else {
          setSharedTextSections([]);
        }
      }

      // Load existing syllabus mappings for this question
      const { data: mappingsData } = await supabase
        .from("question_syllabus_map")
        .select("syllabus_item_id, weight, coverage_type")
        .eq("question_id", questionId);
      
      setSyllabusMappings(mappingsData || []);

      toast.success("Question loaded for editing");
    } catch (error) {
      console.error("Error loading question:", error);
      toast.error(error instanceof Error && error.message ? error.message : "Failed to load question");
    }
  };

  useEffect(() => {
    // Avoid wiping the topic while topics are still loading (common during edit deep-links)
    if (topics.length === 0) return;

    if (selectedCourseId) {
      const filtered = topics.filter(t => t.course_id === selectedCourseId);
      setFilteredTopics(filtered);
      setTopicId(prevTopicId => {
        if (prevTopicId && filtered.some(t => t.id === prevTopicId)) {
          return prevTopicId;
        }
        return "";
      });
    } else {
      setFilteredTopics([]);
    }
  }, [selectedCourseId, topics]);

  // Auto-fill question text for Graph sketching topic
  useEffect(() => {
    if (topicId) {
      const selectedTopic = topics.find(t => t.id === topicId);
      if (selectedTopic?.name === "Graph sketching" && !questionText) {
        setQuestionText("Describe the task for the student here.");
      }
    }
  }, [topicId, topics]);

  const checkAuth = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      navigate("/auth");
      return;
    }

    setUserId(session.user.id);

    // Check if user has creator role
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", session.user.id)
      .single();

    if (profile?.role !== "creator" && profile?.role !== "admin") {
      toast.error("You don't have permission to access this page");
      navigate("/dashboard");
    }
  };

  const loadData = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Load courses for the creator
      const { data: coursesData } = await supabase
        .from("courses")
        .select("id, title, is_archived")
        .order("title");

      // Load topics
      const { data: topicsData } = await supabase
        .from("topics")
        .select("*")
        .eq("is_active", true)
        .order("name");

      // Load creator submissions
      const { data: allSubmissions } = await supabase
        .from("creator_submissions")
        .select(`
          *,
          topics:topic_id(name),
          original:original_submission_id(title, status)
        `)
        .eq("creator_id", user.id)
        .order("created_at", { ascending: false });
      
      // Filter to show only one entry per multipart question group and count unique parts
      const submissionsData = allSubmissions?.filter((submission, index, array) => {
        // If no submission_group_id, it's a standalone question - include it
        if (!submission.submission_group_id) return true;
        
        // For multipart questions, only include the first occurrence of each group
        const firstIndex = array.findIndex(s => s.submission_group_id === submission.submission_group_id);
        
        // If this is the first occurrence, count unique part numbers for this group
        if (index === firstIndex) {
          const partsInGroup = array.filter(s => s.submission_group_id === submission.submission_group_id);
          const uniquePartNumbers = new Set(partsInGroup.map(s => s.part_number).filter(p => p !== null));
          (submission as any).multipart_count = uniquePartNumbers.size;
        }
        
        return index === firstIndex;
      }) || [];
      
      // Load approved questions (for multipart parent selection)
      const { data: questionsData } = await supabase
        .from("questions")
        .select("id, title, parent_question_id, topic_id")
        .eq("creator_id", user.id)
        .eq("status", "approved")
        .order("title");

      // Calculate statistics
      const totalSubmissions = submissionsData?.length || 0;
      const approved = submissionsData?.filter(s => s.status === 'approved').length || 0;
      const pending = submissionsData?.filter(s => s.status === 'pending').length || 0;
      const rejected = submissionsData?.filter(s => s.status === 'rejected').length || 0;
      const drafts = submissionsData?.filter(s => s.status === 'draft').length || 0;

      // Attempt count and average ratings, worked out in the database
      const { totalAttempts, avgConfidence, avgDifficulty, avgQuality } = await getCreatorRatingStats();

      setCourses(coursesData || []);
      setTopics(topicsData || []);
      setSubmissions(submissionsData || []);
      setApprovedQuestions(questionsData || []);
      setStats({
        totalSubmissions,
        approved,
        pending,
        rejected,
        drafts,
        totalAttempts,
        avgConfidence,
        avgDifficulty,
        avgQuality,
      });
    } catch (error) {
      console.error("Error loading data:", error);
      toast.error("Failed to load subjects and topics");
    } finally {
      setLoading(false);
    }
  };

  const addHint = () => {
    setHints([...hints, { text: "", format: 'plain', images: [] }]);
  };

  const removeHint = (index: number) => {
    if (hints.length > 1) {
      setHints(hints.filter((_, i) => i !== index));
    }
  };

  const updateHint = (index: number, field: 'text' | 'format' | 'images', value: string | string[]) => {
    const newHints = [...hints];
    if (field === 'text') {
      newHints[index].text = value as string;
    } else if (field === 'format') {
      newHints[index].format = value as 'plain' | 'latex';
    } else if (field === 'images') {
      newHints[index].images = value as string[];
    }
    setHints(newHints);
  };

  const handleSubmit = async (e: React.FormEvent, isDraft = false) => {
    e.preventDefault();

    // Prevent double-submits (can create duplicate parts)
    if (submitting) return;
    
    // Only validate required fields if NOT saving as draft
    if (!isDraft) {
      // Validation for full submission
      if (!title.trim() || !topicId) {
        toast.error("Please fill in all required fields");
        return;
      }

      // Validate part numbers are unique and consecutive (prevents duplicates)
      const partValidationErrors = validateParts(parts);
      if (partValidationErrors.length > 0) {
        toast.error(formatValidationErrors(partValidationErrors));
        return;
      }

      // Always validate parts content (every question has at least one part)
      for (const part of parts) {
        if (!part.questionText.trim()) {
          toast.error(`Part ${part.partNumber}: Question text is required`);
          return;
        }
        if (!part.modelAnswer.trim()) {
          toast.error(`Part ${part.partNumber}: Model answer is required`);
          return;
        }
      }
    } else {
      // Minimal validation for drafts - just need a title to identify the draft
      if (!title.trim()) {
        toast.error("Please provide a title for your draft");
        return;
      }
      // creator_submissions.topic_id is uuid NOT NULL, so '' would be rejected
      // (after the old draft had already been deleted)
      if (!topicId) {
        toast.error("Please choose a topic before saving a draft");
        return;
      }
    }

    setSubmitting(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      // If editing an existing question (from admin/topic pages), update it directly
      if (editingQuestionId) {
        // Update parent question (container only - no question content)
        const { error: mainError } = await supabase
          .from("questions")
          .update({
            title: title.trim(),
            // subject_ids removed - now course-based via topic
            topic_id: topicId,
            difficulty_hint: parseInt(difficultyHint) || 3,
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
          .eq("id", editingQuestionId);

        if (mainError) throw mainError;

        // Update existing child parts in-place (deleting often fails due to FK references from attempts/AI usage)
        const { data: existingChildren, error: existingChildrenError } = await supabase
          .from("questions")
          .select("id, part_number, created_at, status")
          .eq("parent_question_id", editingQuestionId)
          .order("created_at", { ascending: true });

        if (existingChildrenError) throw existingChildrenError;

        // Build a map of existing DB IDs for quick lookup
        const existingById = new Map<string, { part_number: number; status: string }>();
        const activeByPartNumber = new Map<number, string>();
        const duplicateIds: string[] = [];

        (existingChildren || []).forEach((row: any) => {
          existingById.set(row.id, { part_number: row.part_number ?? 1, status: row.status });
          
          // Only track active (approved) parts for fallback matching
          if (row.status === 'approved') {
            const pn = row.part_number ?? 1;
            if (!activeByPartNumber.has(pn)) {
              activeByPartNumber.set(pn, row.id);
            } else {
              // Duplicate active part - mark for archiving
              duplicateIds.push(row.id);
            }
          }
        });

        // Archive any existing duplicates to avoid them showing up in practice
        if (duplicateIds.length > 0) {
          await supabase
            .from("questions")
            .update({ status: "archived" })
            .in("id", duplicateIds);
        }

        // Track which DB IDs we've updated (to archive the rest)
        const updatedDbIds = new Set<string>();

        for (const part of parts) {
          // PRIORITY: Use the part's own ID if it exists and is valid
          // This is the key fix - we trust the ID from the form state
          let targetId: string | undefined = undefined;
          
          if (part.id && existingById.has(part.id)) {
            // Part has a valid DB ID - update by ID (safest)
            targetId = part.id;
          } else if (!part.id) {
            // New part without ID - check if there's an existing part at this number we can reuse
            targetId = activeByPartNumber.get(part.partNumber);
          }

          const payload = {
            parent_question_id: editingQuestionId,
            part_number: part.partNumber,
            title: parts.length > 1 ? `${title.trim()} - Part ${part.partNumber}` : title.trim(),
            // subject_ids removed - now course-based via topic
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
            status: 'approved',
            creator_id: user.id,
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

          if (targetId) {
            const { error: updateError } = await supabase
              .from("questions")
              .update(payload)
              .eq("id", targetId);

            if (updateError) throw updateError;
            updatedDbIds.add(targetId);
          } else {
            // Truly new part - insert
            const { data: inserted, error: insertError } = await supabase
              .from("questions")
              .insert(payload as any)
              .select('id')
              .single();

            if (insertError) throw insertError;
            if (inserted) updatedDbIds.add(inserted.id);
          }
        }

        // Archive parts that were removed from the form or are no longer needed
        // Use updatedDbIds to know which rows we touched - archive the rest
        const idsToArchive = (existingChildren || [])
          .filter((row: any) => row.status === 'approved' && !updatedDbIds.has(row.id))
          .map((row: any) => row.id);

        if (idsToArchive.length > 0) {
          await supabase
            .from("questions")
            .update({ status: "archived" })
            .in("id", idsToArchive);
        }

        // Save syllabus mappings
        // First delete existing mappings for this question
        await supabase
          .from("question_syllabus_map")
          .delete()
          .eq("question_id", editingQuestionId);

        // Insert new mappings
        if (syllabusMappings.length > 0) {
          const { error: mappingsError } = await supabase
            .from("question_syllabus_map")
            .insert(
              syllabusMappings.map(m => ({
                question_id: editingQuestionId,
                syllabus_item_id: m.syllabus_item_id,
                weight: m.weight,
                coverage_type: m.coverage_type
              }))
            );
          if (mappingsError) console.error("Error saving syllabus mappings:", mappingsError);
        }

        toast.success("Question updated successfully!");
        
        // Reset form and redirect
        resetForm();
        navigate(-1); // Go back to previous page
        return;
      }

      // If saving as draft and not currently editing, check for existing draft with same title
      let draftIdToUpdate = editingSubmissionId;
      if (isDraft && !editingSubmissionId) {
        const { data: existingDrafts } = await supabase
          .from("creator_submissions")
          .select("id, submission_group_id")
          .eq("creator_id", user.id)
          .eq("status", "draft")
          .eq("title", title.trim());
        
        if (existingDrafts && existingDrafts.length > 0) {
          // Found an existing draft with the same title - update it instead of creating new
          draftIdToUpdate = existingDrafts[0].id;
        }
      }

      // Always use parts-based submission (every question has at least one part)
      // If updating an existing draft, get its submission_group_id and delete old parts
      let submissionGroupId: string = crypto.randomUUID();
      
      if (draftIdToUpdate) {
        // Get the submission_group_id from the draft we're updating
        const { data: existingSubmission } = await supabase
          .from("creator_submissions")
          .select("submission_group_id")
          .eq("id", draftIdToUpdate)
          .single();
        
        if (existingSubmission?.submission_group_id) {
          submissionGroupId = existingSubmission.submission_group_id;
          
          // Delete all old parts with this submission_group_id
          await supabase
            .from("creator_submissions")
            .delete()
            .eq("submission_group_id", submissionGroupId);
        } else {
          // Single question draft - delete just that record
          await supabase
            .from("creator_submissions")
            .delete()
            .eq("id", draftIdToUpdate);
        }
      }
      
      // Insert all parts with the same group ID
      const submissions = parts.map(part => ({
        creator_id: user.id,
        title: title.trim(),
        // subject_ids removed - now course-based via topic
        topic_id: topicId || '',
        question_text: part.questionText.trim() || 'Draft',
        question_format: part.questionFormat,
        question_images: part.questionImages,
        hints: part.hints.filter(h => h.text.trim()) as any,
        hint_images: part.hints.filter(h => h.text.trim()).map(h => h.images),
        model_answer: part.modelAnswer.trim() || '',
        answer_format: part.answerFormat,
        answer_images: part.answerImages,
        notes_to_gpt: part.notesToGpt?.trim() || null,
        difficulty_hint: parseInt(difficultyHint) || 3,
        status: isDraft ? 'draft' : 'pending',
        part_number: part.partNumber,
        submission_group_id: parts.length > 1 ? submissionGroupId : null, // Only use group for multipart
        parent_question_text: parentQuestionText.trim() || null,
        parent_question_format: parentQuestionFormat,
        shared_text_sections: sharedTextSections.length > 0 ? (sharedTextSections as any) : null,
        admin_comment: null,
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
        original_submission_id: (editingSubmissionId && editingOriginalStatus === 'approved') ? editingSubmissionId : null,
      }));

      const { error } = await supabase
        .from("creator_submissions")
        .insert(submissions);

      if (error) throw error;
      
      const isRevision = editingSubmissionId && editingOriginalStatus === 'approved';
      if (isRevision) {
        toast.success("Revision submitted for approval!");
      } else if (draftIdToUpdate) {
        toast.success(isDraft ? "Draft updated!" : "Question submitted successfully!");
      } else {
        toast.success(isDraft 
          ? (parts.length > 1 ? "Multipart question saved as draft!" : "Question saved as draft!")
          : (parts.length > 1 ? "Multipart question submitted successfully!" : "Question submitted successfully!"));
      }
      
      // Reload data and reset form
      await loadData();
      
      resetForm();
      setActiveTab(isDraft ? "drafts" : "submissions");
    } catch (error: any) {
      console.error("Error submitting question:", error);
      toast.error(error.message || "Failed to submit question");
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setTitle("");
    setQuestionText("");
    setQuestionFormat('plain');
    setQuestionImages([]);
    setHints([{ text: "", format: 'plain', images: [] }]);
    setModelAnswer("");
    setAnswerFormat('plain');
    setAnswerImages([]);
    setNotesToGpt("");
    setSelectedCourseId("");
    setTopicId("");
    setDifficultyHint("3");
    setParts([{
      partNumber: 1,
      questionText: "",
      questionFormat: 'plain',
      questionImages: [],
      hints: [{ text: "", format: 'plain', images: [] }],
      modelAnswer: "",
      answerFormat: 'plain',
      answerImages: [],
      notesToGpt: "",
    }]);
    setParentQuestionText("");
    setParentQuestionFormat('plain');
    setSharedTextSections([]);
    setEditingSubmissionId(null);
    setEditingOriginalStatus(null);
    setEditingQuestionId(null);
    setHasExtract(false);
    setExtractTitle("");
    setExtractContent("");
    setExtractEditorMode('rich');
    setExtractUrl("");
    setExtractDescription("");
    setExtractSubscriptionNeeded(false);
    setExtractSubscriptionDetails("");
    setExtractTimeMinutes("10");
    setExtractInstructions("");
    setSyllabusMappings([]);
    
    // Clear URL params
    window.history.replaceState({}, '', '/creator');
  };

  const downloadQuestionAsTxt = () => {
    const topicName = topics.find(t => t.id === topicId)?.name || '';

    let content = `QUESTION: ${title || 'Untitled'}\n`;
    content += `${'='.repeat(50)}\n\n`;
    content += `Topic: ${topicName || 'None selected'}\n`;
    content += `Topic: ${topicName || 'None selected'}\n`;
    content += `Difficulty: ${difficultyHint}/5\n\n`;

    if (hasExtract) {
      content += `--- EXTRACT ---\n`;
      if (extractContent) content += `Content:\n${extractContent}\n\n`;
      if (extractUrl) content += `URL: ${extractUrl}\n`;
      if (extractDescription) content += `Description: ${extractDescription}\n`;
      content += `Reading Time: ${extractTimeMinutes} minutes\n`;
      if (extractInstructions) content += `Instructions: ${extractInstructions}\n`;
      if (extractSubscriptionNeeded) content += `Subscription Details: ${extractSubscriptionDetails}\n`;
      content += `\n`;
    }

    // Always use parts-based approach
    if (parentQuestionText) {
      content += `--- SHARED QUESTION TEXT (${parentQuestionFormat}) ---\n`;
      content += `${parentQuestionText}\n\n`;
    }

    parts.forEach((part, index) => {
        content += `--- PART ${part.partNumber} ---\n\n`;
        content += `Question (${part.questionFormat}):\n${part.questionText || '(empty)'}\n`;
        if (part.questionImages.length > 0) {
          content += `Question Images: ${part.questionImages.length} image(s)\n`;
        }
        content += `\n`;

        const nonEmptyHints = part.hints.filter(h => h.text.trim());
        if (nonEmptyHints.length > 0) {
          content += `Hints:\n`;
          nonEmptyHints.forEach((hint, i) => {
            content += `  ${i + 1}. (${hint.format}) ${hint.text}\n`;
          });
          content += `\n`;
        }

        content += `Model Answer (${part.answerFormat}):\n${part.modelAnswer || '(empty)'}\n`;
        if (part.answerImages.length > 0) {
          content += `Answer Images: ${part.answerImages.length} image(s)\n`;
        }

        if (part.notesToGpt) {
          content += `\nNotes to GPT:\n${part.notesToGpt}\n`;
        }
        content += `\n`;
      });

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'question').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    toast.success("Question downloaded as .txt file");
  };


  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'approved':
        return <Badge className="bg-green-500"><CheckCircle className="h-3 w-3 mr-1" />Approved</Badge>;
      case 'pending':
        return <Badge variant="secondary"><Clock className="h-3 w-3 mr-1" />Pending</Badge>;
      case 'rejected':
        return <Badge variant="destructive"><XCircle className="h-3 w-3 mr-1" />Rejected</Badge>;
      case 'draft':
        return <Badge variant="outline"><FileText className="h-3 w-3 mr-1" />Draft</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading creator portal...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="min-h-screen bg-gradient-to-br from-background to-secondary">
      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 pl-24">
              <div>
                <h1 className="text-xl font-bold">Creator Portal</h1>
                <p className="text-sm text-muted-foreground">Submit new interview questions</p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-6xl">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="submissions" className="submissions-tab">My Submissions</TabsTrigger>
            <TabsTrigger value="drafts" className="drafts-tab">Drafts ({stats.drafts})</TabsTrigger>
            <TabsTrigger value="create" className="create-question-tab">Create New</TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-6">
            {/* Statistics Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 creator-stats-card">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Submissions</CardTitle>
                  <FileText className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{stats.totalSubmissions}</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {stats.approved} approved, {stats.pending} pending
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Attempts</CardTitle>
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{stats.totalAttempts}</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    On approved questions
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Avg Quality Rating</CardTitle>
                  <BarChart3 className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">
                    {stats.avgQuality ? stats.avgQuality.toFixed(1) : 'N/A'}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Out of 5
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Avg Difficulty</CardTitle>
                  <BarChart3 className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">
                    {stats.avgDifficulty ? stats.avgDifficulty.toFixed(1) : 'N/A'}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Student perception
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Status Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle>Submission Status</CardTitle>
                <CardDescription>Breakdown of your question submissions</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center">
                    <div className="flex items-center gap-2 flex-1">
                      <CheckCircle className="h-5 w-5 text-green-500" />
                      <span>Approved</span>
                    </div>
                    <span className="font-bold text-lg">{stats.approved}</span>
                  </div>
                  <div className="flex items-center">
                    <div className="flex items-center gap-2 flex-1">
                      <Clock className="h-5 w-5 text-yellow-500" />
                      <span>Pending Review</span>
                    </div>
                    <span className="font-bold text-lg">{stats.pending}</span>
                  </div>
                  <div className="flex items-center">
                    <div className="flex items-center gap-2 flex-1">
                      <FileText className="h-5 w-5 text-blue-500" />
                      <span>Drafts</span>
                    </div>
                    <span className="font-bold text-lg">{stats.drafts}</span>
                  </div>
                  <div className="flex items-center">
                    <div className="flex items-center gap-2 flex-1">
                      <XCircle className="h-5 w-5 text-red-500" />
                      <span>Rejected</span>
                    </div>
                    <span className="font-bold text-lg">{stats.rejected}</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Average Ratings */}
            {stats.avgConfidence !== null && (
              <Card>
                <CardHeader>
                  <CardTitle>Student Feedback</CardTitle>
                  <CardDescription>Average ratings from students who attempted your questions</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between mb-2">
                        <span className="text-sm font-medium">Question Quality</span>
                        <span className="text-sm font-bold">{stats.avgQuality?.toFixed(1) || 'N/A'} / 5</span>
                      </div>
                      <div className="w-full bg-secondary rounded-full h-2">
                        <div 
                          className="bg-primary h-2 rounded-full" 
                          style={{ width: `${((stats.avgQuality || 0) / 5) * 100}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between mb-2">
                        <span className="text-sm font-medium">Perceived Difficulty</span>
                        <span className="text-sm font-bold">{stats.avgDifficulty?.toFixed(1) || 'N/A'} / 5</span>
                      </div>
                      <div className="w-full bg-secondary rounded-full h-2">
                        <div 
                          className="bg-accent h-2 rounded-full" 
                          style={{ width: `${((stats.avgDifficulty || 0) / 5) * 100}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between mb-2">
                        <span className="text-sm font-medium">Student Confidence</span>
                        <span className="text-sm font-bold">{stats.avgConfidence?.toFixed(1) || 'N/A'} / 5</span>
                      </div>
                      <div className="w-full bg-secondary rounded-full h-2">
                        <div 
                          className="bg-green-500 h-2 rounded-full" 
                          style={{ width: `${((stats.avgConfidence || 0) / 5) * 100}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Unread Comments Section */}
            {userId && (
              <UnreadComments userId={userId} isAdmin={false} />
            )}
          </TabsContent>

          {/* Submissions Tab */}
          <TabsContent value="submissions" className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle>All Submissions</CardTitle>
                    <CardDescription>View and track all your question submissions</CardDescription>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant={statusFilter === 'all' ? 'default' : 'outline'}
                      onClick={() => setStatusFilter('all')}
                    >
                      All
                    </Button>
                    <Button
                      size="sm"
                      variant={statusFilter === 'pending' ? 'default' : 'outline'}
                      onClick={() => setStatusFilter('pending')}
                    >
                      Pending
                    </Button>
                    <Button
                      size="sm"
                      variant={statusFilter === 'approved' ? 'default' : 'outline'}
                      onClick={() => setStatusFilter('approved')}
                    >
                      Approved
                    </Button>
                    <Button
                      size="sm"
                      variant={statusFilter === 'rejected' ? 'default' : 'outline'}
                      onClick={() => setStatusFilter('rejected')}
                    >
                      Rejected
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {submissions.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <FileText className="h-12 w-12 mx-auto mb-4 opacity-20" />
                    <p>No submissions yet</p>
                    <Button 
                      variant="outline" 
                      className="mt-4"
                      onClick={() => setActiveTab("create")}
                    >
                      Create Your First Question
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {submissions
                      .filter(s => s.status !== 'draft')
                      .filter(s => statusFilter === 'all' || s.status === statusFilter)
                      .map((submission) => {
                      const topicName = submission.topics?.name || 'No topic';
                      
                      const isRevision = !!submission.original_submission_id;
                      
                      return (
                        <Card key={submission.id} className="border-l-4 border-l-primary/20">
                          <CardHeader>
                            <div className="flex items-start justify-between">
                              <div className="flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <CardTitle className="text-lg">{submission.title}</CardTitle>
                                  {(submission as any).multipart_count && (
                                    <Badge variant="outline" className="text-xs">
                                      {(submission as any).multipart_count} Parts
                                    </Badge>
                                  )}
                                  {isRevision && (
                                    <Badge variant="secondary" className="text-xs">
                                      Revision
                                    </Badge>
                                  )}
                                </div>
                                <CardDescription className="mt-1">
                                  {topicName}
                                </CardDescription>
                              </div>
                              {getStatusBadge(submission.status)}
                            </div>
                          </CardHeader>
                          <CardContent>
                            <div className="flex items-center justify-between text-sm text-muted-foreground">
                              <div>
                                Difficulty: {submission.difficulty_hint}/5
                              </div>
                              <div>
                                Submitted: {new Date(submission.created_at).toLocaleDateString()}
                              </div>
                            </div>
                            {submission.admin_comment && (
                              <div className="mt-4 p-3 bg-muted rounded-md">
                                <p className="text-sm font-medium mb-1">Admin Feedback:</p>
                                <p className="text-sm text-muted-foreground">{submission.admin_comment}</p>
                              </div>
                            )}

                            {/* Question Content */}
                            <div className="mt-4 space-y-4">
                              <div>
                                <h4 className="font-semibold text-sm mb-2">Question:</h4>
                                <ContentRenderer
                                  text={submission.question_text}
                                  format={(submission.question_format as 'plain' | 'latex') || 'plain'}
                                  images={submission.question_images || []}
                                />
                              </div>

                              {/* Collapsible Hints & Answer Section */}
                              <Accordion type="single" collapsible>
                                <AccordionItem value="details">
                                  <AccordionTrigger className="text-sm">View Hints & Answer</AccordionTrigger>
                                  <AccordionContent className="space-y-4">
                                    {/* Hints Section */}
                                    {submission.hints && Array.isArray(submission.hints) && submission.hints.length > 0 && (
                                      <div className="space-y-2">
                                        <h4 className="font-semibold text-sm">Hints:</h4>
                                        {submission.hints.map((hint: any, idx: number) => (
                                          <div key={idx} className="pl-4 border-l-2 border-muted">
                                            <ContentRenderer
                                              text={hint.text || ''}
                                              format={(hint.format as 'plain' | 'latex') || 'plain'}
                                              images={hint.images || []}
                                            />
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {/* Model Answer Section */}
                                    <div>
                                      <h4 className="font-semibold text-sm mb-2">Model Answer:</h4>
                                      <ContentRenderer
                                        text={submission.model_answer}
                                        format={(submission.answer_format as 'plain' | 'latex') || 'plain'}
                                        images={submission.answer_images || []}
                                      />
                                    </div>
                                  </AccordionContent>
                                </AccordionItem>
                              </Accordion>
                            </div>

                            {/* Edit button for all submissions */}
                            {submission.status !== 'approved' ? (
                              <div className="mt-4">
                                <Button
                                  size="sm"
                                  onClick={async () => {
                                setEditingSubmissionId(submission.id);
                                setEditingOriginalStatus(submission.status);
                                
                                setTitle(submission.title);
                                // Subject selection removed - now course-based
                                setTopicId(submission.topic_id);
                                setDifficultyHint(submission.difficulty_hint?.toString() || '3');
                                
                                  // Load parts - check if multipart via submission_group_id
                                  if (submission.submission_group_id) {
                                    const { data: allParts } = await supabase
                                      .from("creator_submissions")
                                      .select("*")
                                      .eq("submission_group_id", submission.submission_group_id)
                                      .order("part_number");
                                    
                                    if (allParts && allParts.length > 0) {
                                      setParentQuestionText(allParts[0].parent_question_text || '');
                                      setParentQuestionFormat((allParts[0].parent_question_format || 'plain') as 'plain' | 'latex');
                                      
                                      setParts(allParts.map(part => ({
                                        partNumber: part.part_number || 1,
                                        questionText: part.question_text || '',
                                        questionFormat: (part.question_format || 'plain') as 'plain' | 'latex',
                                        questionImages: part.question_images || [],
                                        hints: (Array.isArray(part.hints) ? part.hints : [{ text: "", format: 'plain', images: [] }]) as Array<{ text: string; format: 'plain' | 'latex'; images: string[] }>,
                                        modelAnswer: part.model_answer || '',
                                        answerFormat: (part.answer_format || 'plain') as 'plain' | 'latex',
                                        answerImages: part.answer_images || [],
                                        notesToGpt: part.notes_to_gpt || '',
                                      })));
                                    }
                                  } else {
                                    // Single question - create Part 1 from submission data
                                    setParts([{
                                      partNumber: 1,
                                      questionText: submission.question_text || '',
                                      questionFormat: (submission.question_format || 'plain') as 'plain' | 'latex',
                                      questionImages: submission.question_images || [],
                                      hints: (Array.isArray(submission.hints) ? submission.hints : [{ text: "", format: 'plain', images: [] }]) as Array<{ text: string; format: 'plain' | 'latex'; images: string[] }>,
                                      modelAnswer: submission.model_answer || '',
                                      answerFormat: (submission.answer_format || 'plain') as 'plain' | 'latex',
                                      answerImages: submission.answer_images || [],
                                      notesToGpt: submission.notes_to_gpt || '',
                                    }]);
                                  }
                                
                                // Load extract fields
                                setHasExtract(submission.has_extract || false);
                                setExtractTitle(submission.extract_title || '');
                                setExtractContent(submission.extract_content || '');
                                setExtractEditorMode('rich');
                                setExtractUrl(submission.extract_url || '');
                                setExtractDescription(submission.extract_description || '');
                                setExtractSubscriptionNeeded(submission.extract_subscription_needed || false);
                                setExtractSubscriptionDetails(submission.extract_subscription_details || '');
                                setExtractTimeMinutes(submission.extract_time_minutes?.toString() || '10');
                                setExtractInstructions(submission.extract_instructions || '');
                                
                                setActiveTab("create");
                                    
                                    toast.info(submission.status === 'rejected' 
                                      ? "Form populated with submission data. Make your improvements and resubmit."
                                      : "Editing submission. Update and resubmit when ready."
                                    );
                                  }}
                                  className="flex items-center gap-2"
                                >
                                  <Edit className="h-4 w-4" />
                                  {submission.status === 'rejected' ? 'Edit & Resubmit' : 'Edit'}
                                </Button>
                              </div>
                            ) : (
                              <div className="mt-4">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={async () => {
                                    setEditingSubmissionId(submission.id);
                                    setEditingOriginalStatus(submission.status);
                                    
                                    setTitle(submission.title);
                                    // Subject selection removed - now course-based
                                    setTopicId(submission.topic_id);
                                    setDifficultyHint(submission.difficulty_hint?.toString() || '3');
                                    
                                    // Load parts - check if multipart via submission_group_id
                                    if (submission.submission_group_id) {
                                      const { data: allParts } = await supabase
                                        .from("creator_submissions")
                                        .select("*")
                                        .eq("submission_group_id", submission.submission_group_id)
                                        .order("part_number");
                                      
                                      if (allParts && allParts.length > 0) {
                                        setParentQuestionText(allParts[0].parent_question_text || '');
                                        setParentQuestionFormat((allParts[0].parent_question_format || 'plain') as 'plain' | 'latex');
                                        
                                        setParts(allParts.map(part => ({
                                          partNumber: part.part_number || 1,
                                          questionText: part.question_text || '',
                                          questionFormat: (part.question_format || 'plain') as 'plain' | 'latex',
                                          questionImages: part.question_images || [],
                                          hints: (Array.isArray(part.hints) ? part.hints : [{ text: "", format: 'plain', images: [] }]) as Array<{ text: string; format: 'plain' | 'latex'; images: string[] }>,
                                          modelAnswer: part.model_answer || '',
                                          answerFormat: (part.answer_format || 'plain') as 'plain' | 'latex',
                                          answerImages: part.answer_images || [],
                                          notesToGpt: part.notes_to_gpt || '',
                                        })));
                                      }
                                    } else {
                                      // Single question - create Part 1 from submission data
                                      setParts([{
                                        partNumber: 1,
                                        questionText: submission.question_text || '',
                                        questionFormat: (submission.question_format || 'plain') as 'plain' | 'latex',
                                        questionImages: submission.question_images || [],
                                        hints: (Array.isArray(submission.hints) ? submission.hints : [{ text: "", format: 'plain', images: [] }]) as Array<{ text: string; format: 'plain' | 'latex'; images: string[] }>,
                                        modelAnswer: submission.model_answer || '',
                                        answerFormat: (submission.answer_format || 'plain') as 'plain' | 'latex',
                                        answerImages: submission.answer_images || [],
                                        notesToGpt: submission.notes_to_gpt || '',
                                      }]);
                                    }
                                    
                                    // Load extract fields
                                    setHasExtract(submission.has_extract || false);
                                    setExtractTitle(submission.extract_title || '');
                                    setExtractContent(submission.extract_content || '');
                                    setExtractEditorMode('rich');
                                    setExtractUrl(submission.extract_url || '');
                                    setExtractDescription(submission.extract_description || '');
                                    setExtractSubscriptionNeeded(submission.extract_subscription_needed || false);
                                    setExtractSubscriptionDetails(submission.extract_subscription_details || '');
                                    setExtractTimeMinutes(submission.extract_time_minutes?.toString() || '10');
                                    setExtractInstructions(submission.extract_instructions || '');
                                    
                                    setActiveTab("create");
                                    
                                    toast.info("Editing approved question. Your changes will create a new submission that needs approval.");
                                  }}
                                  className="flex items-center gap-2"
                                >
                                  <Edit className="h-4 w-4" />
                                  Edit (Requires Re-approval)
                                </Button>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Drafts Tab */}
          <TabsContent value="drafts" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Draft Submissions</CardTitle>
                <CardDescription>View and continue working on your draft questions</CardDescription>
              </CardHeader>
              <CardContent>
                {(() => {
                  const drafts = submissions.filter(s => s.status === 'draft');
                  
                  // Group drafts by submission_group_id to show only one card per multipart question
                  const uniqueDrafts: Submission[] = [];
                  const seenGroups = new Set<string>();
                  
                  drafts.forEach(draft => {
                    if (draft.submission_group_id) {
                      // For multipart questions, only show the first part
                      if (!seenGroups.has(draft.submission_group_id)) {
                        uniqueDrafts.push(draft);
                        seenGroups.add(draft.submission_group_id);
                      }
                    } else {
                      // For single questions, always show
                      uniqueDrafts.push(draft);
                    }
                  });
                  
                  return uniqueDrafts.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground">
                      <FileText className="h-12 w-12 mx-auto mb-4 opacity-20" />
                      <p>No drafts yet</p>
                      <p className="text-sm mt-2">Save questions as drafts to work on them later</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {uniqueDrafts.map((submission) => {
                      const topicName = submission.topics?.name || 'No topic';
                      
                      return (
                        <Card key={submission.id} className="border-l-4 border-l-blue-500/50">
                          <CardHeader>
                            <div className="flex items-start justify-between">
                              <div className="flex-1">
                                <div className="flex items-center gap-2">
                                  <CardTitle className="text-lg">{submission.title}</CardTitle>
                                  {submission.submission_group_id && (
                                    <Badge variant="outline" className="text-xs">
                                      Multipart
                                    </Badge>
                                  )}
                                </div>
                                <CardDescription className="mt-1">
                                  {topicName}
                                </CardDescription>
                              </div>
                              {getStatusBadge(submission.status)}
                            </div>
                          </CardHeader>
                          <CardContent>
                            <div className="flex items-center justify-between text-sm text-muted-foreground mb-4">
                              <div>
                                Difficulty: {submission.difficulty_hint}/5
                              </div>
                              <div>
                                Last saved: {new Date(submission.created_at).toLocaleDateString()}
                              </div>
                            </div>

                            {/* Question Content Preview */}
                            <div className="space-y-4">
                              <div>
                                <h4 className="font-semibold text-sm mb-2">Question Preview:</h4>
                                <div className="p-3 bg-muted/30 rounded-md">
                                  <ContentRenderer
                                    text={submission.question_text.substring(0, 200) + (submission.question_text.length > 200 ? '...' : '')}
                                    format={(submission.question_format as 'plain' | 'latex') || 'plain'}
                                    images={[]}
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="mt-4 flex gap-2">
                              <Button
                                size="sm"
                                onClick={async () => {
                                  setEditingSubmissionId(submission.id);
                                  setEditingOriginalStatus(submission.status);
                                  
                                  setTitle(submission.title);
                                  setTopicId(submission.topic_id);
                                  setDifficultyHint(submission.difficulty_hint?.toString() || '3');
                                  
                                  // Load parts - check if multipart via submission_group_id
                                  if (submission.submission_group_id) {
                                    const { data: allParts } = await supabase
                                      .from("creator_submissions")
                                      .select("*")
                                      .eq("submission_group_id", submission.submission_group_id)
                                      .order("part_number");
                                    
                                    if (allParts && allParts.length > 0) {
                                      setParentQuestionText(allParts[0].parent_question_text || '');
                                      setParentQuestionFormat((allParts[0].parent_question_format || 'plain') as 'plain' | 'latex');
                                      
                                      setParts(allParts.map(part => ({
                                        partNumber: part.part_number || 1,
                                        questionText: part.question_text || '',
                                        questionFormat: (part.question_format || 'plain') as 'plain' | 'latex',
                                        questionImages: part.question_images || [],
                                        hints: (Array.isArray(part.hints) ? part.hints : [{ text: "", format: 'plain', images: [] }]) as Array<{ text: string; format: 'plain' | 'latex'; images: string[] }>,
                                        modelAnswer: part.model_answer || '',
                                        answerFormat: (part.answer_format || 'plain') as 'plain' | 'latex',
                                        answerImages: part.answer_images || [],
                                        notesToGpt: part.notes_to_gpt || '',
                                      })));
                                    }
                                  } else {
                                    // Single question - create Part 1 from submission data
                                    setParts([{
                                      partNumber: 1,
                                      questionText: submission.question_text || '',
                                      questionFormat: (submission.question_format || 'plain') as 'plain' | 'latex',
                                      questionImages: submission.question_images || [],
                                      hints: (Array.isArray(submission.hints) ? submission.hints : [{ text: "", format: 'plain', images: [] }]) as Array<{ text: string; format: 'plain' | 'latex'; images: string[] }>,
                                      modelAnswer: submission.model_answer || '',
                                      answerFormat: (submission.answer_format || 'plain') as 'plain' | 'latex',
                                      answerImages: submission.answer_images || [],
                                      notesToGpt: submission.notes_to_gpt || '',
                                    }]);
                                  }
                                  
                                  // Load extract fields
                                  setHasExtract(submission.has_extract || false);
                                  setExtractTitle(submission.extract_title || '');
                                  setExtractContent(submission.extract_content || '');
                                  setExtractEditorMode('rich');
                                  setExtractUrl(submission.extract_url || '');
                                  setExtractDescription(submission.extract_description || '');
                                  setExtractSubscriptionNeeded(submission.extract_subscription_needed || false);
                                  setExtractSubscriptionDetails(submission.extract_subscription_details || '');
                                  setExtractTimeMinutes(submission.extract_time_minutes?.toString() || '10');
                                  setExtractInstructions(submission.extract_instructions || '');
                                  
                                  setActiveTab("create");
                                  
                                  toast.info("Draft loaded. Continue editing and submit when ready.");
                                }}
                                className="flex items-center gap-2"
                              >
                                <Edit className="h-4 w-4" />
                                Continue Editing
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => setDeletingDraftId(submission.id)}
                                className="flex items-center gap-2"
                              >
                                <Trash2 className="h-4 w-4" />
                                Delete
                              </Button>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                  );
                })()}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Create Tab */}
          <TabsContent value="create">
            {/* Editing Banner */}
            {(editingSubmissionId || editingQuestionId) && (
              <Card className="mb-6 border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/20">
                <CardContent className="pt-6">
                  <div className="flex gap-3">
                    <Edit className="h-5 w-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                    <div className="space-y-2 text-sm">
                      <p className="font-medium text-amber-900 dark:text-amber-100">
                        {editingQuestionId
                          ? 'Editing Question'
                          : editingOriginalStatus === 'approved' 
                          ? 'Editing Approved Question' 
                          : editingOriginalStatus === 'rejected'
                          ? 'Editing Rejected Submission'
                          : editingOriginalStatus === 'draft'
                          ? 'Editing Draft'
                          : 'Editing Submission'}
                      </p>
                      <p className="text-amber-800 dark:text-amber-200">
                        {editingQuestionId
                          ? 'You are editing an existing question. Changes will be saved immediately when you submit.'
                          : editingOriginalStatus === 'approved' 
                          ? 'Changes to approved questions will create a new submission that requires admin approval. The original question will remain active until the revision is approved.'
                          : editingOriginalStatus === 'rejected'
                          ? "You're updating a previously rejected submission. Make your improvements based on the admin feedback and resubmit."
                          : editingOriginalStatus === 'draft'
                          ? 'Continue editing your draft. You can save it again as a draft or submit it for review.'
                          : "You're editing this submission. Make your changes and resubmit when ready."}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* KaTeX Info Note */}
            <Card className="mb-6 border-blue-200 bg-blue-50/50 dark:border-blue-900 dark:bg-blue-950/20">
              <CardContent className="pt-6">
                <div className="flex gap-3">
                  <Info className="h-5 w-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
                  <div className="space-y-2 text-sm">
                    <p className="font-medium text-blue-900 dark:text-blue-100">
                      LaTeX Rendering Information
                    </p>
                    <p className="text-blue-800 dark:text-blue-200">
                      This platform uses <strong>KaTeX</strong> for math rendering, which has slightly different syntax than full LaTeX. 
                      Most math commands work identically, but advanced features like TikZ diagrams, complex tables, or document structure commands are not supported.
                    </p>
                    <p className="text-blue-800 dark:text-blue-200">
                      <strong>If your LaTeX isn&apos;t rendering correctly:</strong> Try encasing it in $ either side. 
                      For example, <code className="bg-background px-1 rounded">\textbf{"{High Price}"}</code> doesn&apos;t work, whereas <code className="bg-background px-1 rounded">$\textbf{"{High Price}"}$</code> does.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <form onSubmit={handleSubmit} className="space-y-6">
          {/* Basic Information */}
          <Card className="basic-info-card">
            <CardHeader>
              <CardTitle>Basic Information</CardTitle>
              <CardDescription>Provide the title and categorization for your question</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Multipart Question Section - MOVED TO TOP */}
              <div className="space-y-4 pb-4 border-b">
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <Label>This is a multipart question</Label>
                    <p className="text-sm text-muted-foreground">
                      Create all parts at once - they'll be submitted together for review
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="title">Question Title *</Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Elasticity of Demand Analysis"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Course</Label>
                  <Select value={selectedCourseId} onValueChange={setSelectedCourseId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select course" />
                    </SelectTrigger>
                    <SelectContent>
                      {courses.map((course) => (
                        <SelectItem key={course.id} value={course.id} className={course.is_archived ? "opacity-60" : undefined}>
                          {course.title}
                          {course.is_archived && <Badge variant="secondary" className="ml-2">Archived</Badge>}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="topic">Topic *</Label>
                  <Select value={topicId} onValueChange={(value) => {
                    if (value === "__create_new__") {
                      setShowCreateTopicDialog(true);
                    } else {
                      setTopicId(value);
                    }
                  }} required disabled={!selectedCourseId}>
                    <SelectTrigger id="topic">
                      <SelectValue placeholder="Select topic" />
                    </SelectTrigger>
                    <SelectContent>
                      {filteredTopics.map((topic) => (
                        <SelectItem key={topic.id} value={topic.id}>
                          {topic.name}
                        </SelectItem>
                      ))}
                      {selectedCourseId && (
                        <SelectItem value="__create_new__" className="text-primary font-medium">
                          <span className="flex items-center gap-2">
                            <Plus className="h-4 w-4" />
                            Create New Topic
                          </span>
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>

                <div className="space-y-2">
                  <Label htmlFor="difficulty">Difficulty Hint (1-5)</Label>
                  <Select value={difficultyHint} onValueChange={setDifficultyHint}>
                    <SelectTrigger id="difficulty">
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

                {/* Syllabus Item Selector - show when course is selected */}
                {selectedCourseId && (
                  <div className="pt-4 border-t">
                    <SyllabusItemSelector
                      courseId={selectedCourseId}
                      questionId={editingQuestionId || "new"}
                      selectedItems={syllabusMappings}
                      onChange={setSyllabusMappings}
                    />
                  </div>
                )}
            </CardContent>
          </Card>

          {/* Extract Question Section */}
          <Card className="border-purple-200 dark:border-purple-900">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <FileText className="h-5 w-5 text-purple-600" />
                    Extract Question
                  </CardTitle>
                  <CardDescription>
                    Add pre-reading material for students to review before answering
                  </CardDescription>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="hasExtract"
                    checked={hasExtract}
                    onChange={(e) => setHasExtract(e.target.checked)}
                    className="rounded border-gray-300"
                  />
                  <Label htmlFor="hasExtract" className="font-normal cursor-pointer">
                    This question comes with an extract
                  </Label>
                </div>
              </div>
            </CardHeader>

            {hasExtract && (
              <CardContent className="space-y-4">
                <div className="p-4 bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-900 rounded-md">
                  <div className="flex gap-2 text-sm text-purple-900 dark:text-purple-100">
                    <Info className="h-4 w-4 mt-0.5 flex-shrink-0" />
                    <p>
                      Students will see the extract with a countdown timer before they can start the question. 
                      Provide either the full extract text OR a link to an external document.
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="extractTitle">Extract Title</Label>
                  <Input
                    id="extractTitle"
                    value={extractTitle}
                    onChange={(e) => setExtractTitle(e.target.value)}
                    placeholder="E.g., 'The Economist: Trade Wars'"
                  />
                  <p className="text-xs text-muted-foreground">
                    A title for the extract that will appear in the header
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Extract Text (if providing directly)</Label>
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
                      placeholder="Enter the full extract text here that students need to read. You can use LaTeX for mathematical content..."
                      rows={10}
                    />
                  ) : (
                    <Textarea
                      value={extractContent}
                      onChange={(e) => setExtractContent(e.target.value)}
                      placeholder="Enter LaTeX (use $...$ for inline maths, $$...$$ for display)"
                      rows={10}
                      className="font-mono"
                    />
                  )}
                  {extractContent?.trim() && (
                    <div className="mt-2 p-4 border rounded-md bg-muted/30">
                      <p className="text-xs text-muted-foreground mb-2">Preview:</p>
                      <LatexRenderer content={extractContent} />
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Alternatively, you can provide a URL below instead of pasting the text
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="extractUrl">Extract URL/Link (alternative to text above)</Label>
                  <Input
                    id="extractUrl"
                    type="url"
                    value={extractUrl}
                    onChange={(e) => setExtractUrl(e.target.value)}
                    placeholder="https://example.com/document.pdf"
                  />
                  <p className="text-xs text-muted-foreground">
                    Link to an external document (PDF, Google Doc, etc.)
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="extractTime">Reading Time (minutes) *</Label>
                    <Input
                      id="extractTime"
                      type="number"
                      min="1"
                      max="60"
                      value={extractTimeMinutes}
                      onChange={(e) => setExtractTimeMinutes(e.target.value)}
                      required={hasExtract}
                    />
                    <p className="text-xs text-muted-foreground">
                      How many minutes students have to read the extract
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label>Preview</Label>
                    <div className="h-10 flex items-center text-sm text-muted-foreground border rounded-md px-3">
                      {extractTimeMinutes ? `${extractTimeMinutes} minute${parseInt(extractTimeMinutes) !== 1 ? 's' : ''} allocated` : 'Set time above'}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="extractInstructions">Special Instructions (optional)</Label>
                  <Textarea
                    id="extractInstructions"
                    value={extractInstructions}
                    onChange={(e) => setExtractInstructions(e.target.value)}
                    placeholder="e.g., Pay particular attention to the methodology section. Focus on identifying key assumptions made by the author..."
                    rows={4}
                  />
                  <p className="text-xs text-muted-foreground">
                    Guidance for students on what to focus on while reading
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="extractDescription">Extract Description (if link is provided)</Label>
                  <Textarea
                    id="extractDescription"
                    value={extractDescription}
                    onChange={(e) => setExtractDescription(e.target.value)}
                    placeholder="Brief description of what the extract contains, in case the link doesn't work..."
                    rows={3}
                  />
                  <p className="text-xs text-muted-foreground">
                    Provide a summary or description that students can see if the external link is unavailable
                  </p>
                </div>

                <div className="space-y-4 p-4 border rounded-md">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <Label htmlFor="extractSubscriptionNeeded">Subscription Required</Label>
                      <p className="text-xs text-muted-foreground">
                        Check if the extract link requires a paid subscription to access
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      id="extractSubscriptionNeeded"
                      checked={extractSubscriptionNeeded}
                      onChange={(e) => setExtractSubscriptionNeeded(e.target.checked)}
                      className="rounded border-gray-300"
                    />
                  </div>

                  {extractSubscriptionNeeded && (
                    <div className="space-y-2 pt-2">
                      <Label htmlFor="extractSubscriptionDetails">Subscription Details</Label>
                      <Textarea
                        id="extractSubscriptionDetails"
                        value={extractSubscriptionDetails}
                        onChange={(e) => setExtractSubscriptionDetails(e.target.value)}
                        placeholder="e.g., Requires Financial Times subscription, Available through university library access..."
                        rows={3}
                      />
                      <p className="text-xs text-muted-foreground">
                        Explain what subscription is needed and how students might access it
                      </p>
                    </div>
                  )}
                </div>
              </CardContent>
            )}
          </Card>

          {/* Always render MultipartQuestionForm */}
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

          {/* Submit Button */}
          <div className="flex justify-end gap-4">
            <Button type="button" variant="outline" asChild>
              <Link to="/dashboard">Cancel</Link>
            </Button>
            <Button type="button" variant="ghost" onClick={downloadQuestionAsTxt}>
              <Download className="h-4 w-4 mr-2" />
              Download .txt
            </Button>
            <Button 
              type="button" 
              variant="secondary" 
              disabled={submitting}
              onClick={(e) => handleSubmit(e as any, true)}
              className="save-draft-button"
            >
              {submitting ? "Saving..." : "Save as Draft"}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Submitting..." : (editingSubmissionId ? "Submit for Review" : (parts.length > 1 ? "Submit All Parts" : "Submit Question"))}
            </Button>
          </div>
        </form>
        </TabsContent>
      </Tabs>
    </main>

      {/* Delete Draft Confirmation Dialog */}
      <Dialog open={!!deletingDraftId} onOpenChange={() => setDeletingDraftId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Draft</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this draft? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingDraftId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (!deletingDraftId) return;
                
                try {
                  // Find the submission to check if it's multipart
                  const draftToDelete = submissions.find(s => s.id === deletingDraftId);
                  
                  if (draftToDelete?.submission_group_id) {
                    // This is a multipart question - delete all parts with the same submission_group_id
                    const { error } = await supabase
                      .from("creator_submissions")
                      .delete()
                      .eq("submission_group_id", draftToDelete.submission_group_id);
                    
                    if (error) {
                      console.error("Delete error:", error);
                      toast.error("Failed to delete draft");
                      return;
                    }
                    
                    // Count how many parts were deleted for stats
                    const deletedCount = submissions.filter(
                      s => s.submission_group_id === draftToDelete.submission_group_id
                    ).length;
                    
                    // Update local state to remove all parts
                    setSubmissions(prev => prev.filter(
                      s => s.submission_group_id !== draftToDelete.submission_group_id
                    ));
                    
                    // Update stats
                    setStats(prev => ({
                      ...prev,
                      drafts: prev.drafts - deletedCount,
                      totalSubmissions: prev.totalSubmissions - deletedCount
                    }));
                  } else {
                    // Single question - delete normally
                    const { error } = await supabase
                      .from("creator_submissions")
                      .delete()
                      .eq("id", deletingDraftId);
                    
                    if (error) {
                      console.error("Delete error:", error);
                      toast.error("Failed to delete draft");
                      return;
                    }
                    
                    // Update local state
                    setSubmissions(prev => prev.filter(s => s.id !== deletingDraftId));
                    
                    // Update stats
                    setStats(prev => ({
                      ...prev,
                      drafts: prev.drafts - 1,
                      totalSubmissions: prev.totalSubmissions - 1
                    }));
                  }
                  
                  toast.success("Draft deleted");
                  setDeletingDraftId(null);
                  
                  // Reload data to ensure consistency
                  await loadData();
                } catch (err) {
                  console.error("Unexpected error:", err);
                  toast.error("Failed to delete draft");
                }
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create New Topic Dialog */}
      <Dialog open={showCreateTopicDialog} onOpenChange={setShowCreateTopicDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Topic</DialogTitle>
            <DialogDescription>
              Add a new topic for the selected subject(s). The topic will need to be activated by an admin before it appears for students.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="newTopicName">Topic Name</Label>
              <Input 
                id="newTopicName" 
                value={newTopicName}
                onChange={(e) => setNewTopicName(e.target.value)}
                placeholder="e.g., Integration by Parts" 
              />
            </div>
            <div className="text-sm text-muted-foreground">
              This topic will be created for the selected course.
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setShowCreateTopicDialog(false);
              setNewTopicName("");
            }}>
              Cancel
            </Button>
            <Button 
              disabled={!newTopicName.trim() || creatingTopic || !selectedCourseId}
              onClick={async () => {
                if (!newTopicName.trim() || !selectedCourseId) return;
                setCreatingTopic(true);
                try {
                  const { data, error } = await supabase
                    .from("topics")
                    .insert({ 
                      name: newTopicName.trim(), 
                      course_id: selectedCourseId,
                      is_active: false 
                    })
                    .select()
                    .single();
                  
                  if (error) throw error;
                  
                  setTopics(prev => [...prev, data]);
                  setTopicId(data.id);
                  toast.success("Topic created! It will be available once an admin activates it.");
                  setShowCreateTopicDialog(false);
                  setNewTopicName("");
                } catch (error) {
                  console.error("Error creating topic:", error);
                  toast.error("Failed to create topic");
                } finally {
                  setCreatingTopic(false);
                }
              }}
            >
              {creatingTopic ? "Creating..." : "Create Topic"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </>
  );
};

export default Creator;
