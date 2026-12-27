import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { ContentRenderer } from "@/components/ContentRenderer";
import { ImageUpload } from "@/components/ImageUpload";
import { PartFeedbackCard } from "@/components/PartFeedbackCard";
import { PostQuestionSyllabusPanel } from "@/components/syllabus/PostQuestionSyllabusPanel";
import { withoutSharedContext } from "@/lib/sharedText";
import { useIsMobile } from "@/hooks/use-mobile";
import { CheckCircle, Circle, Lightbulb, Eye, Clock, Send, Smartphone, Loader2, Pencil, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getSignedUrl } from "@/hooks/useSignedUrl";
import { toast } from "sonner";

import { updateSyllabusMastery, estimateAttemptScore } from "@/utils/masteryUpdate";
import { startOrResumeAttempt } from "@/lib/attempts";
import { getQuestionSecrets, type QuestionSecrets } from "@/lib/questionSecrets";
import { SignedImage } from "@/components/SignedImage";
import { usePhoneUploadSync } from "@/hooks/usePhoneUploadSync";
import { DraftBadge } from "@/components/DraftBadge";

const VoiceTutor = lazy(() => import("@/components/VoiceTutor").then((m) => ({ default: m.VoiceTutor })));
const CameraUpload = lazy(() => import("@/components/CameraUpload").then((m) => ({ default: m.CameraUpload })));
const CameraTokenModal = lazy(() => import("@/components/CameraTokenModal").then((m) => ({ default: m.CameraTokenModal })));

interface QuestionPart {
  id: string;
  part_number: number;
  question_text: string;
  question_format: string;
  question_images: string[] | null;
  parent_question_id?: string | null;
  parent_question_text?: string | null;
  parent_question_format?: string | null;
  hints: any;
  model_answer: string;
  answer_format: string;
  answer_images: string[] | null;
  notes_to_gpt: string | null;
}

interface SharedTextSection {
  text: string;
  format: 'plain' | 'latex' | 'rich';
  appliesTo: 'all' | number[];
}

interface MultipartPracticeInterfaceProps {
  mainQuestion: {
    id: string;
    title: string;
    parent_question_text?: string | null;
    parent_question_format?: string | null;
    shared_text_sections?: SharedTextSection[] | null;
    topic_id: string;
    status?: string | null;
  };
  parts: QuestionPart[];
  onComplete: () => void;
  homeworkId?: string;
  courseId?: string;
  isFreePreview?: boolean;
  isPaidCourse?: boolean;
  /** Set during an interview: where this question sits in it, counting from 0 */
  interviewProgress?: { current: number; total: number };
}

export const MultipartPracticeInterface = ({
  mainQuestion,
  parts,
  onComplete,
  homeworkId,
  courseId,
  isFreePreview,
  isPaidCourse,
  interviewProgress,
}: MultipartPracticeInterfaceProps) => {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [currentPart, setCurrentPart] = useState(0);
  const [completedParts, setCompletedParts] = useState<Set<number>>(new Set());
  const [showingFeedback, setShowingFeedback] = useState(false);
  const [attemptIds, setAttemptIds] = useState<Map<string, string>>(new Map());
  // hints / model answers come from the server once this student has an attempt on each part
  const [secrets, setSecrets] = useState<Map<string, QuestionSecrets>>(new Map());
  const [transcripts, setTranscripts] = useState<Map<string, Array<{role: string, text: string}>>>(new Map());
  const [aiModeEnabled, setAiModeEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('aiModeEnabled');
    return saved === null ? true : saved === 'true';
  });
  const [readQuestionAtStart, setReadQuestionAtStart] = useState<boolean>(() => {
    const saved = localStorage.getItem('readQuestionAtStart');
    return saved === null ? true : saved === 'true';
  });
  const [currentHintIndices, setCurrentHintIndices] = useState<Map<string, number>>(new Map());
  const [showAnswers, setShowAnswers] = useState<Map<string, boolean>>(new Map());
  const [uploadedImages, setUploadedImages] = useState<Map<string, string[]>>(new Map());
  const [partDurations, setPartDurations] = useState<Map<string, number>>(new Map());
  // Parts whose rating and feedback step is finished; homework returns once every part is done
  const [submittedPartIds, setSubmittedPartIds] = useState<Set<string>>(new Set());
  // Parts whose attempt has ended (part completed, or the whole question finished)
  const [endedPartIds, setEndedPartIds] = useState<Set<string>>(new Set());

  const handlePartFeedbackSubmitted = (partId: string) => {
    const next = new Set(submittedPartIds).add(partId);
    setSubmittedPartIds(next);
    const partsToSubmit = allParts.filter((p) => attemptIds.has(p.id));
    if (homeworkId && partsToSubmit.length > 0 && partsToSubmit.every((p) => next.has(p.id))) {
      onComplete();
    }
  };
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [currentQuestionForCamera, setCurrentQuestionForCamera] = useState<{id: string, attemptId?: string} | null>(null);
  const [photos, setPhotos] = useState<Map<string, string[]>>(new Map());
  const whiteboardImageRef = useRef<((imageBase64: string) => Promise<void>) | null>(null);
  const [userId, setUserId] = useState<string>("");
  const [userRole, setUserRole] = useState<string>("");
  const [isFinishing, setIsFinishing] = useState(false);
  
  // Parts are now passed directly (all children including Part 1)
  // Add parent's shared text to each part for display
  const allParts: QuestionPart[] = parts.map(part => ({
    ...part,
    hints: secrets.get(part.id)?.hints ?? part.hints ?? [],
    model_answer: secrets.get(part.id)?.model_answer ?? part.model_answer ?? "",
    notes_to_gpt: secrets.get(part.id)?.notes_to_gpt ?? part.notes_to_gpt ?? null,
    // Use parent's shared text if part doesn't have its own
    parent_question_text: part.parent_question_text || mainQuestion.parent_question_text,
    parent_question_format: part.parent_question_format || mainQuestion.parent_question_format,
  }));

  // Shared text sections shown above a part. Where a question has none, its shared text is shown instead.
  const sectionsForPart = (partNumber: number) =>
    (mainQuestion.shared_text_sections ?? []).filter(section =>
      section.appliesTo === 'all' ||
      (Array.isArray(section.appliesTo) && section.appliesTo.includes(partNumber))
    );

  useEffect(() => {
    localStorage.setItem('aiModeEnabled', aiModeEnabled.toString());
  }, [aiModeEnabled]);

  useEffect(() => {
    localStorage.setItem('readQuestionAtStart', readQuestionAtStart.toString());
  }, [readQuestionAtStart]);

  useEffect(() => {
    // Create or resume attempts for all parts when component mounts
    const createOrResumeAttempts = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      setUserId(user.id);

      // Get user role
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();
      
      setUserRole(profile?.role || "");

      const newAttemptIds = new Map<string, string>();
      const restoredTranscripts = new Map<string, Array<{role: string, text: string}>>();
      const restoredDurations = new Map<string, number>();
      const restoredImages = new Map<string, string[]>();
      let hasResumed = false;
      
      for (const part of allParts) {
        // Resume this part's paused attempt or create one, in one call that can't create
        // duplicates. Resuming stamps last_resumed_at (the original started_at is kept), and
        // durations are timed from it, as before.
        const started = await startOrResumeAttempt(user.id, part.id);
        if (!started) continue;
        newAttemptIds.set(part.id, started.attempt.id);

        if (started.resumed) {
          hasResumed = true;
          const existingAttempt = started.attempt;

          // Restore transcript if available
          if (existingAttempt.transcript) {
            try {
              const parsedTranscript = JSON.parse(existingAttempt.transcript);
              if (Array.isArray(parsedTranscript) && parsedTranscript.length > 0) {
                restoredTranscripts.set(part.id, parsedTranscript);
              }
            } catch (e) {
              // Ignore parse errors
            }
          }

          // This attempt's own saved images, so auto-save doesn't overwrite them with an empty list
          if (Array.isArray(existingAttempt.images) && existingAttempt.images.length > 0) {
            restoredImages.set(part.id, existingAttempt.images);
          }

          // Don't restore old duration - start fresh from last_resumed_at
        }
      }
      
      setAttemptIds(newAttemptIds);
      // Attempts exist now, so the server will release this student's hints and model answers
      getQuestionSecrets(allParts.map((p) => p.id))
        .then(setSecrets)
        .catch((e) => console.error("Could not load hints / model answers:", e));
      // Photos and images belong to an attempt: start from this visit's attempts only
      setPhotos(new Map());
      setUploadedImages(restoredImages);
      
      if (restoredTranscripts.size > 0) {
        setTranscripts(restoredTranscripts);
      }
      
      if (restoredDurations.size > 0) {
        setPartDurations(restoredDurations);
      }
      
      if (hasResumed) {
        toast.info("Resuming your previous attempt");
      }
    };

    createOrResumeAttempts();
  }, []);

  // Load the current part's photos (that part's attempt only) when the part or attempts change
  useEffect(() => {
    const partId = allParts[currentPart]?.id;
    if (partId) loadPartPhotos(partId).catch((e) => console.error('Error loading photos:', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPart, attemptIds]);

  // Auto-save progress for all parts periodically
  useEffect(() => {
    const saveAllProgress = async () => {
      for (const [questionId, attemptId] of attemptIds) {
        const transcript = transcripts.get(questionId);
        const images = uploadedImages.get(questionId) || [];
        const duration = partDurations.get(questionId) || 0;
        
        // Only save if there's something to save and the part isn't completed
        if (transcript && transcript.length > 0 && !completedParts.has(allParts.findIndex(p => p.id === questionId))) {
          await supabase
            .from("attempts")
            .update({
              duration_seconds: duration,
              transcript: JSON.stringify(transcript),
              images: images.length > 0 ? images : null,
              ai_mode_enabled: aiModeEnabled,
            })
            .eq("id", attemptId);
        }
      }
    };

    // Auto-save every 30 seconds
    const autoSaveInterval = setInterval(() => {
      if (attemptIds.size > 0) {
        saveAllProgress();
      }
    }, 30000);

    return () => {
      clearInterval(autoSaveInterval);
      // Save progress on unmount
      if (attemptIds.size > 0) {
        saveAllProgress();
      }
    };
  }, [attemptIds, transcripts, uploadedImages, partDurations, aiModeEnabled, completedParts]);

  const handleTranscriptUpdate = (questionId: string, transcript: Array<{role: string, text: string}>) => {
    setTranscripts(prev => new Map(prev).set(questionId, transcript));
  };

  const handlePartComplete = async (partIndex: number, questionId: string) => {
    setCompletedParts(new Set([...completedParts, partIndex]));
    setEndedPartIds(prev => new Set(prev).add(questionId));
    
    // Update attempt with end time, transcript, and images
    const attemptId = attemptIds.get(questionId);
    const transcript = transcripts.get(questionId);
    const images = uploadedImages.get(questionId) || [];
    
    if (attemptId && transcript) {
      const endTime = new Date();
      // "*" rather than naming last_resumed_at, so this still works before that column exists
      const startTimeResult = await supabase
        .from("attempts")
        .select("*")
        .eq("id", attemptId)
        .single();

      if (startTimeResult.data) {
        const startTime = new Date(startTimeResult.data.last_resumed_at ?? startTimeResult.data.started_at);
        const durationSeconds = Math.floor((endTime.getTime() - startTime.getTime()) / 1000);

        // Store duration for later display
        setPartDurations(new Map(partDurations).set(questionId, durationSeconds));

        await supabase
          .from("attempts")
          .update({
            ended_at: endTime.toISOString(),
            duration_seconds: durationSeconds,
            transcript: JSON.stringify(transcript),
            images: images.length > 0 ? images : null,
            ai_mode_enabled: aiModeEnabled,
          })
          .eq("id", attemptId);

      }
    }
  };

  const showNextHint = (questionId: string, hints: any) => {
    const currentIndex = currentHintIndices.get(questionId) ?? -1;
    const hintsArray = Array.isArray(hints) ? hints : [];
    
    if (currentIndex < hintsArray.length - 1) {
      setCurrentHintIndices(new Map(currentHintIndices).set(questionId, currentIndex + 1));
      toast.success("Hint revealed!");
    } else {
      toast.info("No more hints available");
    }
  };

  const toggleAnswer = (questionId: string) => {
    const current = showAnswers.get(questionId) || false;
    setShowAnswers(new Map(showAnswers).set(questionId, !current));
  };

  const handleCameraUpload = (questionId: string, attemptId?: string) => {
    setCurrentQuestionForCamera({ id: questionId, attemptId });
    setCameraModalOpen(true);
  };

  const photosRef = useRef(photos);
  photosRef.current = photos;
  const attemptIdsRef = useRef(attemptIds);
  attemptIdsRef.current = attemptIds;

  /**
   * Shows a part's photos, including any sent from a phone: only photo rows for that part's current
   * attempt, so an earlier attempt's photos never appear. Resolves to how many were new; throws if
   * they couldn't be read.
   */
  const loadPartPhotos = async (partId: string): Promise<number> => {
    const partAttemptId = attemptIdsRef.current.get(partId);
    if (!partAttemptId) {
      setPhotos(prev => new Map(prev).set(partId, []));
      return 0;
    }

    const { data, error } = await supabase
      .from('photo_uploads')
      .select('image_url')
      .eq('question_id', partId)
      .eq('attempt_id', partAttemptId)
      .order('created_at', { ascending: true });

    if (error) throw error;
    if (attemptIdsRef.current.get(partId) !== partAttemptId) return 0; // attempt changed meanwhile

    const urls = (data ?? []).map(p => p.image_url);
    const shown = photosRef.current.get(partId) ?? [];
    const added = urls.filter((u) => !shown.includes(u)).length;
    setPhotos(prev => new Map(prev).set(partId, [...new Set([...(prev.get(partId) ?? []), ...urls])]));
    return added;
  };

  // Phone-link polling follows the part whose link is open
  const pollPhonePhotos = async () =>
    currentQuestionForCamera ? loadPartPhotos(currentQuestionForCamera.id) : 0;
  // Stops once the part with the open phone link is completed or the whole question is finished
  const { startSync: startPhoneSync, refresh: refreshPhotos, refreshing: refreshingPhotos } = usePhoneUploadSync(pollPhonePhotos, {
    enabled: !(currentQuestionForCamera && endedPartIds.has(currentQuestionForCamera.id)),
    resetKey: currentQuestionForCamera?.attemptId,
  });

  const sendPhotoToTutor = async (photoUrl: string) => {
    if (!whiteboardImageRef.current) {
      toast.error("AI Tutor is not connected");
      return;
    }

    try {
      const response = await fetch(await getSignedUrl(photoUrl));
      const blob = await response.blob();
      const reader = new FileReader();
      
      await new Promise<void>((resolve, reject) => {
        reader.onloadend = async () => {
          const base64 = reader.result as string;
          try {
            await whiteboardImageRef.current?.(base64);
            resolve();
          } catch (err) {
            reject(err);
          }
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      
      toast.success("Photo sent to AI Tutor");
    } catch (error) {
      console.error('Error sending photo:', error);
      toast.error('Failed to send photo to tutor');
    }
  };

  const handleFinishQuestion = async () => {
    setIsFinishing(true);
    setEndedPartIds(new Set(allParts.map((p) => p.id)));
    toast.info("Rate each part to see its feedback.");
    const endTime = new Date();
    
    // First, ensure all attempts are properly ended
    for (const part of allParts) {
      const attemptId = attemptIds.get(part.id);
      if (!attemptId) continue;
      
      // Check if attempt already has ended_at
      // "*" so this still works before last_resumed_at exists
      const { data: attemptData } = await supabase
        .from("attempts")
        .select("*")
        .eq("id", attemptId)
        .single();

      if (attemptData && !attemptData.ended_at) {
        // Mark as ended if not already; timed from the last resume, as before
        const startTime = new Date(attemptData.last_resumed_at ?? attemptData.started_at);
        const durationSeconds = Math.floor((endTime.getTime() - startTime.getTime()) / 1000);
        
        const transcript = transcripts.get(part.id);
        const images = uploadedImages.get(part.id) || [];
        
        await supabase
          .from("attempts")
          .update({
            ended_at: endTime.toISOString(),
            duration_seconds: durationSeconds,
            transcript: transcript ? JSON.stringify(transcript) : null,
            images: images.length > 0 ? images : null,
          })
          .eq("id", attemptId);
        
        // Store duration for display
        setPartDurations(prev => new Map(prev).set(part.id, durationSeconds));
      }
    }
    
    // If this is a homework question, create submission record for the parent question
    if (homeworkId && userId) {
      try {
        // Check if submission after due date
        const { data: homework } = await supabase
          .from("homework_assignments")
          .select("due_date")
          .eq("id", homeworkId)
          .single();

        const isLate = homework?.due_date ? new Date() > new Date(homework.due_date) : false;

        // Get the first part's attempt ID to link
        const firstPartAttemptId = attemptIds.get(allParts[0]?.id);

        // Create homework submission for the parent question (mainQuestion.id)
        await supabase
          .from("homework_submissions")
          .upsert({
            homework_id: homeworkId,
            user_id: userId,
            question_id: mainQuestion.id,
            attempt_id: firstPartAttemptId || null,
            submitted_at: new Date().toISOString(),
            is_late: isLate
          }, {
            onConflict: "homework_id,user_id,question_id"
          });
        
      } catch (error) {
        console.error("Error creating homework submission:", error);
      }
    }

    // Update syllabus mastery for all parts
    if (userId) {
      for (const part of allParts) {
        const transcript = transcripts.get(part.id);
        const attemptId = attemptIds.get(part.id);
        
        // Get AI feedback if available
        let aiFeedback: string | null = null;
        if (attemptId) {
          const { data: ratingData } = await supabase
            .from("ratings")
            .select("ai_feedback")
            .eq("attempt_id", attemptId)
            .maybeSingle();
          aiFeedback = ratingData?.ai_feedback || null;
        }

        // Estimate attempt score
        const attemptScore = estimateAttemptScore(aiFeedback, transcript || null);
        
        // Update mastery for this part's question
        await updateSyllabusMastery({
          userId,
          questionId: part.id,
          attemptScore,
        });
      }
    }

    toast.success("Session completed! Feedback generated and saved.");
    setIsFinishing(false);
    setShowingFeedback(true);
  };

  return (
    <div className="space-y-6 pt-16">
      
      {/* Free Preview Banner */}
      {isFreePreview && isPaidCourse && courseId && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg">
          <div className="px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white">Free Preview</Badge>
                <span className="text-sm text-emerald-800 dark:text-emerald-200">
                  You're viewing this question for free.
                </span>
              </div>
              <Button 
                size="sm" 
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => navigate(`/subscribe/${courseId}`)}
              >
                Subscribe to access all questions
              </Button>
            </div>
          </div>
        </div>
      )}
      
      {/* Question Title with AI Toggle */}
      <Card className="question-content">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-2xl">{mainQuestion.title}</CardTitle>
              {mainQuestion.status === "draft" && (
                <div className="mt-2">
                  <DraftBadge status={mainQuestion.status} />
                </div>
              )}
              {(allParts.length > 1 || interviewProgress) && (
                <div className="flex items-center gap-2 mt-2">
                  {interviewProgress && (
                    <Badge variant="outline">
                      Question {interviewProgress.current + 1} of {interviewProgress.total}
                    </Badge>
                  )}
                  {allParts.length > 1 && <Badge variant="outline">{allParts.length} Parts</Badge>}
                </div>
              )}
            </div>
            <div className="flex items-center gap-4">
              {(userRole === 'creator' || userRole === 'admin') && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const parentId = parts[0]?.parent_question_id || mainQuestion.id;
                    navigate(`/creator?editQuestion=${parentId}`);
                  }}
                >
                  <Pencil className="h-4 w-4 mr-1" />
                  Edit
                </Button>
              )}
              <div className="flex items-center gap-2 border rounded-lg px-3 py-2 ai-mode-toggle">
                <Label htmlFor="ai-mode" className="text-sm cursor-pointer">
                  AI Tutor Mode
                </Label>
                <Switch
                  id="ai-mode"
                  checked={aiModeEnabled}
                  onCheckedChange={setAiModeEnabled}
                />
              </div>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Part Navigation - only show if more than one part */}
      {allParts.length > 1 && (
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-wrap gap-2">
              {allParts.map((part, index) => (
                <Button
                  key={index}
                  variant={currentPart === index ? "default" : "outline"}
                  size="sm"
                  onClick={() => setCurrentPart(index)}
                  className="flex items-center gap-2"
                >
                  {completedParts.has(index) ? (
                    <CheckCircle className="h-4 w-4" />
                  ) : (
                    <Circle className="h-4 w-4" />
                  )}
                  Part {part.part_number}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Current Part Content */}
      {!showingFeedback ? (
        <Tabs value={`part-${currentPart}`} className="space-y-6">
          {allParts.map((part, index) => (
            <TabsContent key={index} value={`part-${index}`}>
              <div className="grid lg:grid-cols-2 gap-6">
                {/* Left Column */}
                <div className="space-y-4">
                  {/* AI Reads Question Toggle */}
                  <div className="flex items-center gap-2 border rounded-lg px-3 py-2 bg-card w-fit">
                    <Label htmlFor="read-question-multi" className="text-sm cursor-pointer">
                      AI Reads Question at Start
                    </Label>
                    <Switch
                      id="read-question-multi"
                      checked={readQuestionAtStart}
                      onCheckedChange={setReadQuestionAtStart}
                    />
                  </div>

                  <Card>
                    {allParts.length > 1 && (
                      <CardHeader>
                        <CardTitle>Part {part.part_number}</CardTitle>
                      </CardHeader>
                    )}
                    <CardContent className="space-y-6">
                      {/* Question Text */}
                      <div className="space-y-4">
                        {/* Render shared text sections that apply to this part */}
                        {sectionsForPart(part.part_number)
                          .map((section, sectionIndex) => (
                            <div key={sectionIndex} className="p-4 bg-muted/30 rounded-lg border border-border">
                              <p className="text-xs font-medium text-muted-foreground mb-2">Shared Context:</p>
                              <ContentRenderer
                                text={section.text}
                                format={(section.format === 'rich' ? 'plain' : section.format) || 'plain'}
                                images={[]}
                              />
                            </div>
                          ))
                        }
                        {/* Fallback to legacy parent_question_text if no shared_text_sections */}
                        {!mainQuestion.shared_text_sections?.length && part.parent_question_text && (
                          <div className="p-4 bg-muted/30 rounded-lg border border-border">
                            <p className="text-xs font-medium text-muted-foreground mb-2">Shared Question Context:</p>
                            <ContentRenderer
                              text={part.parent_question_text}
                              format={(part.parent_question_format as 'plain' | 'latex') || 'plain'}
                              images={[]}
                            />
                          </div>
                        )}
                        <div>
                          <ContentRenderer
                            text={withoutSharedContext(
                              part.question_text,
                              mainQuestion.shared_text_sections?.length
                                ? sectionsForPart(part.part_number).map(section => section.text)
                                : [part.parent_question_text]
                            )}
                            format={(part.question_format as 'plain' | 'latex') || 'plain'}
                            images={part.question_images || []}
                          />
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* AI Tutor */}
                  {aiModeEnabled && (
                    <Card className="ai-tutor-card">
                      <CardContent className="pt-6">
                        <Suspense fallback={<div className="py-8 text-center text-sm text-muted-foreground">Loading tutor...</div>}>
                        <VoiceTutor
                          questionText={
                            part.parent_question_text 
                              ? `${part.parent_question_text}\n\nPart ${part.part_number}: ${withoutSharedContext(part.question_text, [part.parent_question_text])}`
                              : part.question_text
                          }
                          readableQuestionText={
                            part.part_number === 1 && part.parent_question_text
                              ? `${part.parent_question_text}\n\nPart ${part.part_number}: ${withoutSharedContext(part.question_text, [part.parent_question_text])}`
                              : `Part ${part.part_number}: ${part.question_text}`
                          }
                          onTranscriptUpdate={(transcript) => handleTranscriptUpdate(part.id, transcript)}
                          onDone={() => handlePartComplete(index, part.id)}
                          whiteboardImageRef={whiteboardImageRef}
                          readQuestionAtStart={readQuestionAtStart}
                          questionId={part.id}
                        />
                        </Suspense>
                      </CardContent>
                    </Card>
                  )}

                  {/* Hints & Answer */}
                  <Card className="hints-answer-section">
                    <CardHeader>
                      <CardTitle className="text-lg">Hints & Answer</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {/* Hints */}
                      {Array.isArray(part.hints) && part.hints.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <h3 className="font-semibold text-sm">Hints</h3>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => showNextHint(part.id, part.hints)}
                              disabled={(currentHintIndices.get(part.id) ?? -1) >= part.hints.length - 1}
                            >
                              <Lightbulb className="h-4 w-4 mr-2" />
                              Show Next Hint
                            </Button>
                          </div>
                          {part.hints.map((hint: any, hintIndex: number) => {
                            const currentHintIndex = currentHintIndices.get(part.id) ?? -1;
                            if (hintIndex <= currentHintIndex) {
                              return (
                                <div key={hintIndex} className="p-3 bg-muted rounded-lg">
                                  <p className="text-sm font-medium mb-1">Hint {hintIndex + 1}:</p>
                                  <ContentRenderer
                                    text={hint.text}
                                    format={hint.format || 'plain'}
                                    images={[]}
                                  />
                                </div>
                              );
                            }
                            return null;
                          })}
                        </div>
                      )}

                      <Separator />

                      {/* Model Answer Toggle */}
                      <div className="space-y-3">
                        <Button
                          variant="outline"
                          onClick={() => toggleAnswer(part.id)}
                          className="w-full"
                        >
                          <Eye className="h-4 w-4 mr-2" />
                          {showAnswers.get(part.id) ? "Hide" : "Show"} Model Answer
                        </Button>
                        
                        {showAnswers.get(part.id) && (
                          <div className="p-4 bg-muted rounded-lg">
                            <ContentRenderer
                              text={part.model_answer}
                              format={(part.answer_format as 'plain' | 'latex') || 'plain'}
                              images={part.answer_images || []}
                            />
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>

                  {/* Navigation Buttons */}
                  <div className="flex justify-between pt-4">
                    <Button
                      variant="outline"
                      onClick={() => setCurrentPart(Math.max(0, currentPart - 1))}
                      disabled={currentPart === 0}
                    >
                      Previous Part
                    </Button>
                    
                    {currentPart < allParts.length - 1 ? (
                      <Button
                        onClick={() => setCurrentPart(currentPart + 1)}
                      >
                        Next Part
                      </Button>
                    ) : (
                      <Button
                        onClick={handleFinishQuestion}
                        className="feedback-submit-button"
                        disabled={isFinishing}
                      >
                        {isFinishing ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            Generating Feedback...
                          </>
                        ) : (
                          "Finish & View Feedback"
                        )}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Right Column - Photo Upload */}
                <div className="space-y-4">
                  {/* Camera Upload */}
                  <Card className="photo-upload-section">
                    <CardHeader>
                      <CardTitle className="text-lg">Photos</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {isMobile ? (
                        <Suspense fallback={null}>
                        <CameraUpload
                          questionId={part.id}
                          attemptId={attemptIds.get(part.id)}
                          photos={photos.get(part.id) ?? []}
                          onPhotosChange={(newPhotos) => {
                            setPhotos(prev => new Map(prev).set(part.id, newPhotos));
                          }}
                          onSync={() => refreshPhotos(() => loadPartPhotos(part.id))}
                        />
                        </Suspense>
                      ) : (
                        <div className="space-y-3">
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              className="flex-1"
                              onClick={() => handleCameraUpload(part.id, attemptIds.get(part.id))}
                            >
                              <Smartphone className="mr-2 h-4 w-4" />
                              Use Phone Camera
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => refreshPhotos(() => loadPartPhotos(part.id))}
                              disabled={refreshingPhotos}
                              aria-busy={refreshingPhotos}
                            >
                              {refreshingPhotos ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                              Refresh photos
                            </Button>
                          </div>

                          {/* Display uploaded photos */}
                          {photos.get(part.id) && photos.get(part.id)!.length > 0 && (
                            <div className="space-y-2">
                              <h4 className="text-sm font-medium">Uploaded Photos:</h4>
                              <div className="grid grid-cols-2 gap-2">
                                {photos.get(part.id)!.map((photo, index) => (
                                  <div key={index} className="relative group">
                                    <SignedImage
                                      src={photo}
                                      alt={`Photo ${index + 1}`}
                                      className="w-full h-32 object-cover rounded-lg border"
                                    />
                                    {aiModeEnabled && (
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        className="absolute bottom-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity"
                                        onClick={() => sendPhotoToTutor(photo)}
                                      >
                                        <Send className="h-3 w-3" />
                                      </Button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Legacy Image Upload */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Upload Images</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <ImageUpload
                        images={uploadedImages.get(part.id) || []}
                        studentWorkQuestionId={part.id}
                        onImagesChange={(images) => {
                          setUploadedImages(prev => new Map(prev).set(part.id, images));
                        }}
                        maxImages={5}
                      />
                      {(uploadedImages.get(part.id) || []).length > 0 && aiModeEnabled && (
                        <Button
                          variant="default"
                          size="sm"
                          onClick={async () => {
                            if (!whiteboardImageRef.current) {
                              toast.error("AI Tutor is not connected");
                              return;
                            }
                            
                            const images = uploadedImages.get(part.id) || [];
                            
                            try {
                              for (const imageUrl of images) {
                                await sendPhotoToTutor(imageUrl);
                              }
                              
                              toast.success(`Sent ${images.length} image(s) to AI Tutor`);
                            } catch (error) {
                              console.error('Error sending images:', error);
                              toast.error('Failed to send images to tutor');
                            }
                          }}
                          className="w-full mt-3"
                        >
                          <Send className="h-4 w-4 mr-2" />
                          Send {(uploadedImages.get(part.id) || []).length} Image(s) to Tutor
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </div>
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        /* Feedback View */
        <div className="space-y-4">
          {/* Post-Question Syllabus Panel */}
          {courseId && (
            <PostQuestionSyllabusPanel 
              questionId={mainQuestion.id} 
              courseId={courseId} 
            />
          )}

          <Card>
            <CardHeader>
              <CardTitle>Question Complete!</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground mb-4">
                You've completed all parts of this question. Click on each part below to review your work and see the model answers.
              </p>
              <Button onClick={onComplete}>
                {interviewProgress
                  ? interviewProgress.current < interviewProgress.total - 1
                    ? "Next Question"
                    : "Finish Interview"
                  : homeworkId
                    ? "Return to Homework"
                    : "Back to Course"}
              </Button>
            </CardContent>
          </Card>

          {/* Feedback Cards for Each Part */}
          <Accordion type="multiple" className="space-y-4">
            {allParts.map((part, index) => {
              const attemptId = attemptIds.get(part.id);
              const transcript = transcripts.get(part.id) || [];
              const images = uploadedImages.get(part.id) || [];
              
              return (
                <AccordionItem key={index} value={`part-${index}`} className="border rounded-lg">
                  <Card className="border-0">
                    <AccordionTrigger className="hover:no-underline px-6 py-4">
                      <div className="flex items-center gap-4 text-left w-full">
                        <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10">
                          <span className="font-semibold text-primary">
                            {part.part_number}
                          </span>
                        </div>
                        <div className="flex-1">
                          <h3 className="font-semibold text-lg">Part {part.part_number}</h3>
                          <p className="text-sm text-muted-foreground line-clamp-1">
                            {part.question_text.substring(0, 100)}...
                          </p>
                          {partDurations.get(part.id) !== undefined && (
                            <p className="text-xs text-muted-foreground mt-1">
                              <Clock className="inline h-3 w-3 mr-1" />
                              {Math.floor(partDurations.get(part.id)! / 60)}m {partDurations.get(part.id)! % 60}s
                            </p>
                          )}
                        </div>
                        <Badge variant={completedParts.has(index) ? "default" : "secondary"}>
                          {completedParts.has(index) ? "Completed" : "In Progress"}
                        </Badge>
                      </div>
                    </AccordionTrigger>
                    
                    <AccordionContent>
                      <PartFeedbackCard
                        part={part}
                        attemptId={attemptId}
                        transcript={transcript}
                        uploadedImages={images}
                        durationSeconds={partDurations.get(part.id)}
                        onFeedbackSubmitted={() => handlePartFeedbackSubmitted(part.id)}
                      />
                    </AccordionContent>
                  </Card>
                </AccordionItem>
              );
            })}
          </Accordion>
        </div>
      )}

      {/* Camera Token Modal */}
      {currentQuestionForCamera && (
        <Suspense fallback={null}>
          <CameraTokenModal
            open={cameraModalOpen}
            onOpenChange={setCameraModalOpen}
            questionId={currentQuestionForCamera.id}
            attemptId={currentQuestionForCamera.attemptId}
            onLinkCreated={startPhoneSync}
          />
        </Suspense>
      )}
    </div>
  );
};
