import { useEffect, useState, useRef, useCallback, lazy, Suspense } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useRouteIds } from "@/lib/routeResolver";
import { useBackFallback } from "@/hooks/useGoBack";
import { supabase } from "@/integrations/supabase/client";
import { getSignedUrl } from "@/hooks/useSignedUrl";
import { getAvailableQuestions, getAttemptedQuestionIds } from "@/lib/questionAccess";
import { useNavigationBlocker } from "@/contexts/NavigationBlockerContext";
import { useSubscriptionAccess } from "@/hooks/useSubscriptionAccess";
import { usePurchaseRefresh } from "@/hooks/usePurchaseRefresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { 
  Lightbulb, 
  Edit,
  ChevronRight,
  Eye,
  AlertCircle,
  Flag,
  Send
} from "lucide-react";
import { toast } from "sonner";
import { LatexRenderer } from "@/components/LatexRenderer";
import { ContentRenderer } from "@/components/ContentRenderer";
import { Stopwatch } from "@/components/Stopwatch";
import { ImageUpload } from "@/components/ImageUpload";
import { usePhoneUploadSync } from "@/hooks/usePhoneUploadSync";
import { QuestionDiscussion } from "@/components/QuestionDiscussion";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { MultipartPracticeInterface } from "@/components/MultipartPracticeInterface";
import { ExtractReader } from "@/components/ExtractReader";

import { TextAnswerSubmission } from "@/components/TextAnswerSubmission";
import { CoursePaywall } from "@/components/CoursePaywall";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MessageSquare, Keyboard } from "lucide-react";
import { startOrResumeAttempt } from "@/lib/attempts";
import { QUESTION_COLUMNS } from "@/lib/questionColumns";
import { getQuestionSecrets } from "@/lib/questionSecrets";
import { DraftBadge } from "@/components/DraftBadge";

const QuestionEditor = lazy(() => import("@/components/QuestionEditor").then((m) => ({ default: m.QuestionEditor })));
const VoiceTutor = lazy(() => import("@/components/VoiceTutor").then((m) => ({ default: m.VoiceTutor })));
const CameraUpload = lazy(() => import("@/components/CameraUpload").then((m) => ({ default: m.CameraUpload })));
const CameraTokenModal = lazy(() => import("@/components/CameraTokenModal").then((m) => ({ default: m.CameraTokenModal })));

interface Question {
  id: string;
  title: string;
  question_text: string;
  hints: Array<{ text: string; format?: string }>;
  hint_images?: any;
  model_answer: string;
  answer_images?: string[];
  answer_format?: 'plain' | 'latex';
  difficulty_hint: number;
  parent_question_id?: string;
  parent_question_text?: string | null;
  parent_question_format?: string | null;
  part_number?: number;
  topic_id: string;
  has_extract?: boolean;
  extract_title?: string | null;
  extract_content?: string | null;
  extract_url?: string | null;
  extract_description?: string | null;
  extract_subscription_needed?: boolean | null;
  extract_subscription_details?: string | null;
  extract_time_minutes?: number | null;
  extract_instructions?: string | null;
  notes_to_gpt?: string | null;
}

const Practice = () => {
  const { topicId, questionId: routeQuestionId } = useRouteIds();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const recognitionRef = useRef<any>(null);
  const [userId, setUserId] = useState<string>("");
  const [userRole, setUserRole] = useState<string>("");
  const [question, setQuestion] = useState<Question | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [currentHintIndex, setCurrentHintIndex] = useState(-1);
  const [transcript, setTranscript] = useState<Array<{role: string, text: string}>>([]);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [startTime, setStartTime] = useState(Date.now());
  // Ref, not state: the stopwatch ticks every second and must not re-render this page or retrigger auto-save
  const currentDurationRef = useRef(0);
  const handleTimeUpdate = useCallback((seconds: number) => { currentDurationRef.current = seconds; }, []);
  const [initialElapsedSeconds, setInitialElapsedSeconds] = useState(0);
  const [isResumedAttempt, setIsResumedAttempt] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<any>(null);
  const [interviewQuestions, setInterviewQuestions] = useState<string[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [currentPartNumber, setCurrentPartNumber] = useState<number>(1);
  const [totalParts, setTotalParts] = useState<number>(1);
  const [parentQuestionId, setParentQuestionId] = useState<string | null>(null);
  const [conversationStarted, setConversationStarted] = useState(false);
  const [aiModeEnabled, setAiModeEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem('aiModeEnabled');
    return saved === null ? true : saved === 'true';
  });
  const [readQuestionAtStart, setReadQuestionAtStart] = useState<boolean>(() => {
    const saved = localStorage.getItem('readQuestionAtStart');
    return saved === null ? true : saved === 'true';
  });
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [reportDescription, setReportDescription] = useState('');
  const { setShouldBlock, setBlockMessage } = useNavigationBlocker();
  const [questionParts, setQuestionParts] = useState<any[]>([]);
  const [isMultipartQuestion, setIsMultipartQuestion] = useState(false);
  const [showingExtract, setShowingExtract] = useState(false);
  const [hasExtract, setHasExtract] = useState(false);
  const [hasBeenAttempted, setHasBeenAttempted] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraPhotos, setCameraPhotos] = useState<string[]>([]);
  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  const sendImageToTutorRef = useRef<((imageBase64: string) => Promise<void>) | null>(null);
  const [answerMode, setAnswerMode] = useState<'voice' | 'text'>('voice');
  const [textAnswerCompleted, setTextAnswerCompleted] = useState(false);
  const [courseId, setCourseId] = useState<string | undefined>(undefined);
  const [courseInfo, setCourseInfo] = useState<{
    title: string;
    monthly_price_cents?: number;
    annual_price_cents?: number;
    free_trial_days?: number;
  } | null>(null);

  // Subscription access check
  const questionId = routeQuestionId ?? searchParams.get("question") ?? undefined;
  // Random and interview picks have no ?question=, but a free one must still skip the paywall
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | undefined>(undefined);
  const { hasAccess, isLoading: accessLoading, isPaid, isFreePreview, refetch: refetchAccess } = useSubscriptionAccess(courseId, questionId || selectedQuestionId);
  usePurchaseRefresh(courseId, refetchAccess);
  const courseHome = courseId ? `/course/${courseId}` : "/dashboard";
  useBackFallback(courseHome);

  // Photos the student removed from this attempt (the stored rows stay, so later reads skip them)
  const hiddenPhotosRef = useRef<Set<string>>(new Set());

  const mergePhotos = (current: string[], incoming: string[]) =>
    [...new Set([...current, ...incoming])].filter((p) => !hiddenPhotosRef.current.has(p));

  const cameraPhotosRef = useRef(cameraPhotos);
  cameraPhotosRef.current = cameraPhotos;

  /**
   * Shows this attempt's photos, including any just sent from a phone. Only photo rows for the
   * current attempt are read, so a new attempt never shows an earlier attempt's photos.
   * Resolves to how many photos were new; throws if they couldn't be read.
   */
  const fetchPhotosForQuestion = async (): Promise<number> => {
    if (!question?.id || !attemptId) {
      setCameraPhotos([]);
      return 0;
    }
    const forAttempt = attemptId;

    const { data, error } = await supabase
      .from('photo_uploads')
      .select('image_url')
      .eq('question_id', question.id)
      .eq('attempt_id', forAttempt)
      .order('created_at', { ascending: true });

    if (error) throw error;
    if (latestAttemptIdRef.current !== forAttempt) return 0; // moved on while this was loading

    const urls = (data ?? []).map(p => p.image_url);
    const added = urls.filter((u) => !cameraPhotosRef.current.includes(u) && !hiddenPhotosRef.current.has(u)).length;
    setCameraPhotos(prev => mergePhotos(prev, urls));
    setUploadedImages(prev => mergePhotos(prev, urls));
    return added;
  };
  const latestAttemptIdRef = useRef(attemptId);
  latestAttemptIdRef.current = attemptId;
  // Set when the student submits the attempt: no more phone photos are looked for after that
  const [endedAttemptId, setEndedAttemptId] = useState<string | null>(null);
  const { startSync: startPhoneSync, refresh: refreshPhotos } = usePhoneUploadSync(fetchPhotosForQuestion, {
    enabled: !!attemptId && endedAttemptId !== attemptId,
    resetKey: attemptId,
  });

  // Save progress function (for pausing without ending)
  // Latest values kept in a ref so the save effects below depend only on attemptId
  // (previously every transcript change / stopwatch tick re-ran them and wrote to the DB).
  const latestProgressRef = useRef({ transcript, uploadedImages, aiModeEnabled });
  latestProgressRef.current = { transcript, uploadedImages, aiModeEnabled };

  const saveProgress = async () => {
    if (!attemptId) return;
    const latest = latestProgressRef.current;

    try {
      await supabase
        .from("attempts")
        .update({
          duration_seconds: currentDurationRef.current,
          transcript: JSON.stringify(latest.transcript),
          images: latest.uploadedImages,
          ai_mode_enabled: latest.aiModeEnabled,
        })
        .eq("id", attemptId);
    } catch (error) {
      console.error("Error saving progress:", error);
    }
  };

  useEffect(() => {
    loadQuestion();
    initializeSpeechRecognition();
    
    return () => {
      // Cleanup speech recognition on unmount
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, [topicId]);

  // Auto-save progress when leaving the page
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      // Progress is saved by the auto-save effect's cleanup (sendBeacon can't do DB updates)
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "Your progress will be saved, but you can resume this attempt later. Are you sure you want to leave?";
        return e.returnValue;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // Save progress periodically and on unmount
  useEffect(() => {
    // Auto-save every 30 seconds
    const autoSaveInterval = setInterval(() => {
      if (attemptId && latestProgressRef.current.transcript.length > 1) {
        saveProgress();
      }
    }, 30000);

    return () => {
      clearInterval(autoSaveInterval);
      // Save progress on unmount
      if (attemptId) {
        saveProgress();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId]);

  // Update navigation blocker context
  useEffect(() => {
    setShouldBlock(hasUnsavedChanges);
    setBlockMessage("Your progress will be saved and you can resume this attempt later. Are you sure you want to leave?");
    return () => {
      setShouldBlock(false);
      setBlockMessage("");
    };
  }, [hasUnsavedChanges, setShouldBlock, setBlockMessage]);

  // Load this attempt's photos when the question or attempt changes. Photos sent from a phone are
  // picked up by usePhoneUploadSync (Realtime isn't enabled for photo_uploads).
  useEffect(() => {
    hiddenPhotosRef.current = new Set();
    setCameraPhotos([]);
    if (question?.id) fetchPhotosForQuestion().catch((e) => console.error('Error fetching photos:', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question?.id, attemptId]);

  useEffect(() => {
    localStorage.setItem('aiModeEnabled', aiModeEnabled.toString());
  }, [aiModeEnabled]);

  useEffect(() => {
    localStorage.setItem('readQuestionAtStart', readQuestionAtStart.toString());
  }, [readQuestionAtStart]);

  // Reset hint state when question changes (important for interview mode)
  useEffect(() => {
    setCurrentHintIndex(-1);
    setConversationStarted(false);
    setHasUnsavedChanges(false);
  }, [question?.id]);

  const initializeSpeechRecognition = () => {
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = (window as any).webkitSpeechRecognition || (window as any).SpeechRecognition;
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = false;
      recognitionRef.current.lang = 'en-US';

      recognitionRef.current.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setTranscript(prev => [...prev, {
          role: "user",
          text: transcript
        }]);
        setIsRecording(false);
        toast.success("Recorded: " + transcript);
      };

      recognitionRef.current.onerror = (event: any) => {
        console.error('Speech recognition error:', event.error);
        setIsRecording(false);
        if (event.error !== 'no-speech') {
          toast.error('Voice recognition error. Please try again.');
        }
      };

      recognitionRef.current.onend = () => {
        setIsRecording(false);
      };
    } else {
      console.warn('Speech recognition not supported in this browser.');
    }
  };

  const loadQuestion = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate("/auth");
        return;
      }

      setUserId(user.id);
      
      // Check if user is admin
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();
      
      setIsAdmin(profile?.role === "admin");
      setUserRole(profile?.role || "");

      const questionsParam = searchParams.get("questions");
      const currentParam = searchParams.get("current");
      const questionId = routeQuestionId ?? searchParams.get("question");
      const mode = searchParams.get("mode");
      
      let selectedQuestion;
      
      // Handle interview mode with multiple questions
      if (questionsParam && mode === "interview") {
        const questionIds = questionsParam.split(',');
        setInterviewQuestions(questionIds);
        const currentIndex = parseInt(currentParam || "0");
        setCurrentQuestionIndex(currentIndex);
        
        // Initialize interview attempts tracking
        if (currentIndex === 0) {
          sessionStorage.removeItem('interviewAttempts');
        }
        
        const { data } = await supabase
          .from("questions")
          .select(QUESTION_COLUMNS)
          .eq("id", questionIds[currentIndex])
          .eq("status", "approved")
          .is("parent_question_id", null) // Only load parent questions in interview mode
          .single();

        if (!data) {
          toast.error("Question not found");
          navigate("/dashboard");
          return;
        }
        selectedQuestion = data;
      } else if (questionId) {
        // Load specific question
        // No status filter: RLS shows students approved questions only, while admins and course
        // editors can also open drafts to preview a course before launch
        const { data } = await supabase
          .from("questions")
          .select(QUESTION_COLUMNS)
          .eq("id", questionId)
          .single();

        if (!data) {
          toast.error("Question not found");
          navigate("/dashboard");
          return;
        }
        selectedQuestion = data;
      } else {
        // Only questions this user can be offered: free ones, plus paid ones if they have access
        const allQuestions = await getAvailableQuestions([topicId as string]);

        if (allQuestions.length === 0) {
          const { data: topicData } = await supabase
            .from("topics")
            .select("course_id, courses(is_paid)")
            .eq("id", topicId)
            .single();
          const course = topicData?.courses as { is_paid?: boolean } | null;

          if (course?.is_paid && topicData?.course_id) {
            toast.info("This topic has no free questions. Subscribe to unlock them.");
            navigate(`/subscribe/${topicData.course_id}`, { replace: true });
          } else {
            toast.error("No questions available for this topic yet");
            navigate("/dashboard", { replace: true });
          }
          return;
        }

        // Get user's previous attempts for this topic
        const attemptedQuestionIds = await getAttemptedQuestionIds(user.id);

        // Filter for unattempted questions
        const unattemptedQuestions = allQuestions.filter(q => !attemptedQuestionIds.has(q.id));

        const questionsToChooseFrom = unattemptedQuestions.length > 0
          ? unattemptedQuestions
          : allQuestions;

        const randomQuestion = questionsToChooseFrom[Math.floor(Math.random() * questionsToChooseFrom.length)];
        
        // Fetch the full question data
        const { data: questionData } = await supabase
          .from("questions")
          .select(QUESTION_COLUMNS)
          .eq("id", randomQuestion.id)
          .single();

        if (!questionData) {
          toast.error("Failed to load question");
          navigate("/dashboard");
          return;
        }
        selectedQuestion = questionData;
      }
      
      // Load all parts (children) for this question container
      const { data: parts } = await (supabase as any)
        .from("questions")
        .select(QUESTION_COLUMNS)
        .eq("parent_question_id", selectedQuestion.id)
        .order("part_number");

      // All questions now have children (unified architecture)
      const allParts = parts || [];
      
      if (allParts.length > 0) {
        setIsMultipartQuestion(true);
        setQuestionParts(allParts);
      } else {
        // Fallback for any legacy questions without children
        setIsMultipartQuestion(false);
        setQuestionParts([]);
      }

      const totalPartsCount = allParts.length || 1;
      setTotalParts(totalPartsCount);
      setCurrentPartNumber(1);
      setParentQuestionId(selectedQuestion.id);
      setSelectedQuestionId(selectedQuestion.id);

      // Store the parent/container question for metadata (title, topic, etc.)
      setQuestion({
        ...selectedQuestion,
        model_answer: "",
        hints: []
      });

      // Check if this question has been attempted before by the user
      const { data: previousAttempts } = await supabase
        .from("attempts")
        .select("id")
        .eq("user_id", user.id)
        .eq("question_id", selectedQuestion.id)
        .limit(1);
      
      setHasBeenAttempted((previousAttempts?.length || 0) > 0);

      // Check if question has an extract
      if (selectedQuestion.has_extract) {
        setHasExtract(true);
        setShowingExtract(true);
      } else {
        setHasExtract(false);
        setShowingExtract(false);
      }

      // Course info for the paywall. The voice tutor's prompts are loaded by the server from the question id.
      const topicData = await (supabase as any).from("topics").select("course_id, courses(id, title, is_paid, monthly_price_cents, annual_price_cents, free_trial_days)").eq("id", selectedQuestion.topic_id).maybeSingle();

      // Set course info for paywall
      if (topicData.data?.courses) {
        setCourseId(topicData.data.courses.id);
        setCourseInfo({
          title: topicData.data.courses.title,
          monthly_price_cents: topicData.data.courses.monthly_price_cents,
          annual_price_cents: topicData.data.courses.annual_price_cents,
          free_trial_days: topicData.data.courses.free_trial_days,
        });
      }

      // Multi-part questions record attempts on each part, in MultipartPracticeInterface
      if (allParts.length > 0) return;

      // Resume the paused attempt (ended_at is null) or create one, in one server call that can't
      // create duplicates (falls back to the old select-then-insert until the RPC is deployed)
      const started = await startOrResumeAttempt(user.id, selectedQuestion.id, aiModeEnabled);
      const existingPausedAttempt = started?.resumed ? started.attempt : null;

      if (existingPausedAttempt) {
        // Resume the paused attempt
        setAttemptId(existingPausedAttempt.id);
        setIsResumedAttempt(true);
        
        // Restore the timer from where it left off
        const savedDuration = existingPausedAttempt.duration_seconds || 0;
        setInitialElapsedSeconds(savedDuration);
        setStartTime(Date.now()); // Reset start time, we'll add savedDuration via initialElapsedSeconds
        
        // Restore the transcript if available
        if (existingPausedAttempt.transcript) {
          try {
            const parsedTranscript = JSON.parse(existingPausedAttempt.transcript);
            if (Array.isArray(parsedTranscript) && parsedTranscript.length > 0) {
              setTranscript(parsedTranscript);
              setConversationStarted(true);
              toast.info("Resuming your previous attempt");
            } else {
              // Set default greeting if no valid transcript
              setTranscript([{
                role: "assistant",
                text: `Hello! Let's work through this question together. Take your time to read it carefully. When you're ready, click the microphone to begin your answer, or use the hint button if you need guidance.`
              }]);
            }
          } catch (e) {
            // If parsing fails, set default greeting
            setTranscript([{
              role: "assistant",
              text: `Hello! Let's work through this question together. Take your time to read it carefully. When you're ready, click the microphone to begin your answer, or use the hint button if you need guidance.`
            }]);
          }
        } else {
          setTranscript([{
            role: "assistant",
            text: `Hello! Let's work through this question together. Take your time to read it carefully. When you're ready, click the microphone to begin your answer, or use the hint button if you need guidance.`
          }]);
        }
        
        // Restore this attempt's own saved images (never another attempt's)
        setUploadedImages(Array.isArray(existingPausedAttempt.images) ? existingPausedAttempt.images : []);
      } else {
        // A new attempt record (created by startOrResumeAttempt above)
        if (started) {
          setAttemptId(started.attempt.id);
        }
        
        setIsResumedAttempt(false);
        setUploadedImages([]); // a new attempt starts with no photos
        setInitialElapsedSeconds(0);
        setStartTime(Date.now());

        // Add initial AI greeting to transcript
        setTranscript([{
          role: "assistant",
          text: `Hello! Let's work through this question together. Take your time to read it carefully. When you're ready, click the microphone to begin your answer, or use the hint button if you need guidance.`
        }]);
      }

    } catch (error) {
      console.error("Error loading question:", error);
      toast.error("Failed to load question");
    } finally {
      setLoading(false);
    }
  };


  const toggleRecording = () => {
    if (!recognitionRef.current) {
      toast.error('Voice recognition not supported in this browser.');
      return;
    }

    if (!isRecording) {
      try {
        recognitionRef.current.start();
        setIsRecording(true);
        toast.success("Recording started - speak now");
      } catch (error) {
        console.error('Error starting recognition:', error);
        toast.error('Failed to start recording');
      }
    } else {
      recognitionRef.current.stop();
      setIsRecording(false);
      toast.info("Recording stopped");
    }
  };

  // model_answer and hints are not in the question rows any more: the server hands them out once this
  // student has an attempt on the question (see get_question_secrets). Merge them in when that is true.
  const secretsLoadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!attemptId || !question?.id) return;
    const key = `${question.id}:${attemptId}`;
    if (secretsLoadedFor.current === key) return;
    secretsLoadedFor.current = key;
    const forQuestion = question.id;
    getQuestionSecrets([forQuestion])
      .then((secrets) => {
        const s = secrets.get(forQuestion);
        if (!s) return;
        setQuestion((prev) =>
          prev && prev.id === forQuestion
            ? {
                ...prev,
                model_answer: s.model_answer ?? prev.model_answer ?? "",
                hints: Array.isArray(s.hints) ? (s.hints as any) : prev.hints,
                notes_to_gpt: s.notes_to_gpt ?? prev.notes_to_gpt,
              }
            : prev
        );
      })
      .catch((e) => console.error("Could not load hints / model answer:", e));
  }, [attemptId, question?.id]);

  const showNextHint = () => {
    if (!question) return;

    const nextIndex = currentHintIndex + 1;
    if (nextIndex < question.hints.length) {
      setCurrentHintIndex(nextIndex);
      setTranscript(prev => [...prev, {
        role: "hint",
        text: typeof question.hints[nextIndex] === 'string' 
          ? question.hints[nextIndex] 
          : question.hints[nextIndex].text
      }]);
      toast.info(`Hint ${nextIndex + 1} of ${question.hints.length}`);
    } else {
      toast.info("No more hints available");
    }
  };

  const handleStuck = () => {
    if (!question) return;
    
    setTranscript(prev => [...prev, {
      role: "assistant",
      text: "I understand you're stuck. Let me provide some guidance. Have you considered breaking the problem down into smaller steps? Try working through the hints one at a time."
    }]);
  };

  const endQuestion = async (navigateToFeedback: boolean = false) => {
    if (!attemptId || !question) return;
    setEndedAttemptId(attemptId);

    const homeworkId = searchParams.get("homework");
    const homeworkCourseId = searchParams.get("courseId");

    try {
      await supabase
        .from("attempts")
        .update({
          ended_at: new Date().toISOString(),
          duration_seconds: currentDurationRef.current,
          transcript: JSON.stringify(transcript),
          images: uploadedImages,
          ai_mode_enabled: aiModeEnabled,
        })
        .eq("id", attemptId);

      // If this is a homework question, create/update submission record
      if (homeworkId) {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          // Check if submission after due date
          const { data: homework } = await supabase
            .from("homework_assignments")
            .select("due_date")
            .eq("id", homeworkId)
            .single();

          const isLate = homework?.due_date ? new Date() > new Date(homework.due_date) : false;

          // Upsert homework submission
          await supabase
            .from("homework_submissions")
            .upsert({
              homework_id: homeworkId,
              user_id: user.id,
              question_id: question.id,
              attempt_id: attemptId,
              submitted_at: new Date().toISOString(),
              is_late: isLate
            }, {
              onConflict: "homework_id,user_id,question_id"
            });
        }
      }

      if (navigateToFeedback) {
        navigate(`/review/${attemptId}?topicId=${topicId}`, { replace: true });
        return;
      }

      setHasUnsavedChanges(true);
      toast.success("Question completed!");
      
      // Track attempt IDs for interview mode
      const isInterviewMode = interviewQuestions.length > 0;
      if (isInterviewMode) {
        const storedAttempts = sessionStorage.getItem('interviewAttempts');
        const attemptIds = storedAttempts ? JSON.parse(storedAttempts) : [];
        attemptIds.push(attemptId);
        sessionStorage.setItem('interviewAttempts', JSON.stringify(attemptIds));
      }
      
      // Check if there's a next part in a multi-part question
      if (currentPartNumber < totalParts) {
        // Load the next part
        const { data: nextPart } = await (supabase as any)
          .from("questions")
          .select(QUESTION_COLUMNS)
          .eq("parent_question_id", parentQuestionId)
          .eq("part_number", currentPartNumber + 1)
          .single();
        
        if (nextPart) {
          toast.info(`Moving to part ${currentPartNumber + 1} of ${totalParts}`);
          
          // Reset state for next part
          setQuestion({
            ...nextPart,
            model_answer: "",
            hints: []
          });
          setCurrentPartNumber(currentPartNumber + 1);
          setTranscript([]);
          setCurrentHintIndex(-1);
          setUploadedImages([]);
          setConversationStarted(false);
          setHasUnsavedChanges(false);
          
          // Attempt for this part (resumes an open one if there is one; a fresh insert could clash
          // with it once only one open attempt per question is allowed)
          const partUserId = (await supabase.auth.getUser()).data.user?.id;
          const newAttempt = partUserId ? await startOrResumeAttempt(partUserId, nextPart.id) : null;

          if (newAttempt) {
            setAttemptId(newAttempt.attempt.id);
          }
          
          return;
        }
      }
      
      // Check if there are more questions in interview mode
      if (isInterviewMode && currentQuestionIndex < interviewQuestions.length - 1) {
        // Move to next question
        const nextIndex = currentQuestionIndex + 1;
        const questionIds = interviewQuestions.join(',');
        navigate(`/practice/${topicId}?questions=${questionIds}&mode=interview&current=${nextIndex}`, { replace: true });
        window.location.reload(); // Reload to reset state
      } else if (isInterviewMode) {
        // Interview complete - navigate to first review with all attempt IDs
        const storedAttempts = sessionStorage.getItem('interviewAttempts');
        const attemptIds = storedAttempts ? JSON.parse(storedAttempts) : [];
        navigate(`/review/${attemptIds[0]}?interview=true&attempts=${attemptIds.join(',')}&current=0&topicId=${topicId}`, { replace: true });
      } else if (homeworkId && homeworkCourseId) {
        // Homework mode - go through the same rate-then-feedback steps as any other question, so
        // homework attempts get AI feedback too. Feedback is locked until the question is rated.
        // The homework ids ride along so Feedback can return to the homework page at the end.
        toast.success("Question completed!");
        navigate(`/review/${attemptId}?topicId=${topicId}&homework=${homeworkId}&courseId=${homeworkCourseId}`, { replace: true });
      } else {
        // Single question mode - navigate to review with topic context
        navigate(`/review/${attemptId}?topicId=${topicId}`, { replace: true });
      }
    } catch (error) {
      console.error("Error ending question:", error);
      toast.error("Failed to save attempt");
    }
  };

  const handleReportSubmit = async () => {
    if (!reportDescription.trim()) {
      toast.error("Please describe the issue");
      return;
    }

    if (!question) return;

    try {
      const { data: { user } } = await supabase.auth.getUser();
      
      const { error } = await supabase
        .from('question_reports')
        .insert({
          question_id: question.id,
          user_id: user?.id || null,
          issue_description: reportDescription,
          status: 'open'
        });

      if (error) throw error;

      toast.success("Issue reported successfully. Thank you for your feedback!");
      setReportDialogOpen(false);
      setReportDescription('');
    } catch (error) {
      console.error("Error submitting report:", error);
      toast.error("Failed to submit report. Please try again.");
    }
  };

  if (loading || accessLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading question...</p>
        </div>
      </div>
    );
  }

  if (!question) {
    return null;
  }

  // Show paywall if user doesn't have access to paid content
  if (isPaid && !hasAccess && courseInfo) {
    return (
      <div className="min-h-screen bg-background">
        <header className="border-b bg-card">
          <div className="container mx-auto px-4 py-3">
            <div className="flex items-center gap-4 pl-24">
              <div>
                <h1 className="text-lg font-bold">{question.title}</h1>
                <p className="text-sm text-muted-foreground">{courseInfo.title}</p>
              </div>
            </div>
          </div>
        </header>
        <div className="container mx-auto px-4 py-12 max-w-lg">
          <CoursePaywall
            courseId={courseId!}
            courseTitle={courseInfo.title}
            monthlyPriceCents={courseInfo.monthly_price_cents}
            annualPriceCents={courseInfo.annual_price_cents}
            freeTrialDays={courseInfo.free_trial_days}
          />
        </div>
      </div>
    );
  }

  // If showing extract, render ExtractReader
  if (showingExtract && hasExtract && question) {
    return (
      <ExtractReader
        extractTitle={question.extract_title}
        extractContent={question.extract_content}
        extractUrl={question.extract_url}
        extractDescription={question.extract_description}
        extractSubscriptionNeeded={question.extract_subscription_needed}
        extractSubscriptionDetails={question.extract_subscription_details}
        extractTimeMinutes={question.extract_time_minutes || 10}
        extractInstructions={question.extract_instructions}
        onComplete={() => setShowingExtract(false)}
      />
    );
  }

  // If multipart question, use the new interface
  if (isMultipartQuestion && !loading) {
    const homeworkId = searchParams.get("homework");
    const homeworkCourseId = searchParams.get("courseId");
    
    return (
      <MultipartPracticeInterface
        mainQuestion={{
          id: question.id,
          title: question.title,
          parent_question_text: (question as any).parent_question_text || null,
          parent_question_format: (question as any).parent_question_format || null,
          shared_text_sections: (question as any).shared_text_sections || null,
          topic_id: question.topic_id,
          status: (question as any).status ?? null,
        }}
        parts={questionParts}
        onComplete={() => {
          if (interviewQuestions.length > 0) {
            if (currentQuestionIndex < interviewQuestions.length - 1) {
              const nextIndex = currentQuestionIndex + 1;
              navigate(`/practice/${topicId}?questions=${interviewQuestions.join(',')}&mode=interview&current=${nextIndex}`, { replace: true });
              window.location.reload(); // Reload to reset state
              return;
            }
            // Single-part questions in the interview are rated together at the end. Multi-part
            // ones were rated on their own screens, so if there are none of the former we're done.
            const storedAttempts = sessionStorage.getItem('interviewAttempts');
            const attemptIds: string[] = storedAttempts ? JSON.parse(storedAttempts) : [];
            if (attemptIds.length > 0) {
              navigate(`/review/${attemptIds[0]}?interview=true&attempts=${attemptIds.join(',')}&current=0&topicId=${topicId}`, { replace: true });
            } else {
              sessionStorage.removeItem('interviewAttempts');
              toast.success("Interview complete!");
              navigate(courseHome);
            }
          } else if (homeworkId && homeworkCourseId) {
            toast.success("Question completed!");
            navigate(`/courses/${homeworkCourseId}/homework/${homeworkId}`);
          } else {
            navigate(courseHome);
          }
        }}
        homeworkId={homeworkId || undefined}
        courseId={homeworkCourseId || courseId}
        isFreePreview={isFreePreview}
        isPaidCourse={isPaid}
        interviewProgress={
          interviewQuestions.length > 0
            ? { current: currentQuestionIndex, total: interviewQuestions.length }
            : undefined
        }
      />
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-10">
        <div className="container mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4 pl-24">
              <div>
                <h1 className="text-lg font-bold">{question.title}</h1>
                <div className="flex gap-2 mt-1">
                  <DraftBadge status={(question as any).status} />
                  {hasBeenAttempted && (
                    <Badge variant="outline" className="text-xs bg-muted">
                      Previously Attempted
                    </Badge>
                  )}
                  {totalParts > 1 && (
                    <Badge variant="secondary" className="text-xs">
                      Part {currentPartNumber} of {totalParts}
                    </Badge>
                  )}
                  {interviewQuestions.length > 0 && (
                    <Badge variant="outline" className="text-xs">
                      Question {currentQuestionIndex + 1} of {interviewQuestions.length}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 border rounded-lg px-3 py-1.5 bg-card ai-mode-toggle">
                <Label htmlFor="ai-mode" className="text-sm cursor-pointer">
                  AI Tutor Mode
                </Label>
                <Switch
                  id="ai-mode"
                  checked={aiModeEnabled}
                  onCheckedChange={setAiModeEnabled}
                />
              </div>
              <Badge variant="secondary">
                Difficulty: {question.difficulty_hint}/5
              </Badge>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReportDialogOpen(true)}
              >
                <Flag className="h-4 w-4 mr-2" />
                Report Issue
              </Button>
              {isAdmin && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingQuestion(question)}
                >
                  <Edit className="h-4 w-4 mr-2" />
                  Edit
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Free Preview Banner */}
      {isFreePreview && isPaid && courseId && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border-b border-emerald-200 dark:border-emerald-800">
          <div className="container mx-auto px-4 py-3">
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

      <div className="container mx-auto px-4 py-6">
        {/* AI Mode Disclaimer */}
        <Alert className="mb-6 bg-amber-50 border-amber-200 dark:bg-amber-950 dark:border-amber-800">
          <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <AlertDescription className="text-sm text-amber-800 dark:text-amber-200">
            <strong>Note:</strong> AI Tutor Mode is currently in development. You may experience bugs or unexpected behavior. 
            For the most reliable experience, consider disabling AI Mode using the toggle above.
          </AlertDescription>
        </Alert>

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Left Column - Transcript and Controls */}
          <div className="space-y-4">
            {/* Stopwatch */}
                    <Stopwatch 
                      startTime={startTime} 
                      initialSeconds={initialElapsedSeconds}
                      onTimeUpdate={handleTimeUpdate}
                    />

            {/* Answer Mode Toggle */}
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2 border rounded-lg px-3 py-2 bg-card">
                <Label className="text-sm">Answer Mode:</Label>
                <ToggleGroup 
                  type="single" 
                  value={answerMode} 
                  onValueChange={(val) => val && setAnswerMode(val as 'voice' | 'text')}
                  className="gap-1"
                >
                  <ToggleGroupItem value="voice" aria-label="Voice Tutor" className="gap-1.5 px-3">
                    <MessageSquare className="h-4 w-4" />
                    <span className="hidden sm:inline">AI Tutor</span>
                  </ToggleGroupItem>
                  <ToggleGroupItem value="text" aria-label="Text Answer" className="gap-1.5 px-3">
                    <Keyboard className="h-4 w-4" />
                    <span className="hidden sm:inline">Text Answer</span>
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              {/* AI Reads Question Toggle - only show for voice mode */}
              {answerMode === 'voice' && (
                <div className="flex items-center gap-2 border rounded-lg px-3 py-2 bg-card">
                  <Label htmlFor="read-question" className="text-sm cursor-pointer">
                    AI Reads Question at Start
                  </Label>
                  <Switch
                    id="read-question"
                    checked={readQuestionAtStart}
                    onCheckedChange={setReadQuestionAtStart}
                  />
                </div>
              )}
            </div>

            {/* Question Card */}
            <Card className="question-content">
              <CardContent className="pt-6">
                <h2 className="text-xl font-bold mb-3">{question.title}</h2>
                <div className="prose prose-sm max-w-none space-y-4">
                  {question.parent_question_text && (
                    <div className="p-4 bg-muted/30 rounded-lg border border-border">
                      <p className="text-xs font-medium text-muted-foreground mb-2">Shared Question Context:</p>
                      <LatexRenderer content={question.parent_question_text} />
                    </div>
                  )}
                  {question.part_number && (
                    <p className="font-semibold text-primary">Part {question.part_number}:</p>
                  )}
                  <LatexRenderer content={question.question_text} />
                </div>
              </CardContent>
            </Card>

            {/* AI Tutor (only if voice mode and enabled) */}
            {answerMode === 'voice' && aiModeEnabled && (
              <>
                {!conversationStarted ? (
                  <Card>
                    <CardContent className="pt-6 text-center">
                      <h2 className="text-xl font-bold mb-4">Ready to start AI Tutor?</h2>
                      <p className="text-muted-foreground mb-6">
                        Click below to begin the conversation. The AI tutor will guide you through the question.
                      </p>
                      <Button 
                        size="lg"
                        onClick={() => setConversationStarted(true)}
                      >
                        Begin AI Conversation
                      </Button>
                    </CardContent>
                  </Card>
                ) : (
                  <Card className="ai-tutor-card">
                    <CardContent className="pt-6">
                      <Suspense fallback={<div className="py-8 text-center text-sm text-muted-foreground">Loading tutor...</div>}>
                      <VoiceTutor
                        questionText={question.question_text}
                        onTranscriptUpdate={(newTranscript) => setTranscript(newTranscript)}
                        onDone={() => endQuestion(true)}
                        autoStart={true}
                        whiteboardImageRef={sendImageToTutorRef}
                        readQuestionAtStart={readQuestionAtStart}
                        questionId={question.id}
                      />
                      </Suspense>
                    </CardContent>
                  </Card>
                )}

              </>
            )}

            {/* Text Answer Submission (if text mode selected) */}
            {answerMode === 'text' && !textAnswerCompleted && (
              <TextAnswerSubmission
                questionText={question.question_text}
                modelAnswer={question.model_answer}
                questionType="explanation"
                attemptId={attemptId ?? undefined}
                onComplete={(isCorrect, feedback, answerText) => {
                  // Store in transcript for feedback page: the student's actual answer, not a placeholder
                  setTranscript([{ role: 'user', text: answerText }, { role: 'assistant', text: feedback.message || 'Evaluated' }]);
                }}
                onContinue={() => {
                  setTextAnswerCompleted(true);
                  endQuestion(false);
                }}
              />
            )}

            {/* Hints and Answer Section */}
            <Card className="hints-answer-section">
              <CardContent className="pt-6">
                <h3 className="font-semibold mb-4">Hints</h3>
                
                {/* Hint Button */}
                <div className="space-y-4">
                  <div>
                    <Button
                      variant="outline"
                      onClick={showNextHint}
                      disabled={!question.hints || question.hints.length === 0 || currentHintIndex >= question.hints.length - 1}
                      className="w-full sm:w-auto"
                    >
                      <Lightbulb className="h-4 w-4 mr-2" />
                      {currentHintIndex === -1 
                        ? `Show First Hint (1/${question.hints.length})`
                        : currentHintIndex < question.hints.length - 1 
                          ? `Show Next Hint (${currentHintIndex + 2}/${question.hints.length})`
                          : 'All Hints Revealed'}
                    </Button>

                    {/* Display revealed hints */}
                    {currentHintIndex >= 0 && (
                      <div className="mt-4 space-y-3">
                        {question.hints.slice(0, currentHintIndex + 1).map((hint, index) => {
                          const hintText = typeof hint === 'string' ? hint : hint.text;
                          const hintFormat = typeof hint === 'string' ? 'plain' : (hint.format || 'plain');
                          const hintImages = question.hint_images?.[index] || [];
                          
                          return (
                            <div key={index} className="p-4 bg-accent/10 border border-accent/20 rounded-lg">
                              <h4 className="font-semibold text-sm mb-2 text-accent-foreground">
                                Hint {index + 1}:
                              </h4>
                              <ContentRenderer 
                                text={hintText}
                                format={hintFormat as 'plain' | 'latex'}
                                images={hintImages}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Submit Button */}
                  <div className="pt-4 border-t">
                    <Button
                      onClick={() => endQuestion(false)}
                      className="w-full feedback-submit-button"
                      size="lg"
                    >
                      {interviewQuestions.length > 0 && currentQuestionIndex < interviewQuestions.length - 1 
                        ? 'Submit & Next Question' 
                        : interviewQuestions.length > 0 
                          ? 'Submit & Complete Interview'
                          : 'Review, Feedback, and Reveal Answer'}
                      <ChevronRight className="h-4 w-4 ml-2" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Column - Camera Upload */}
          <div className="space-y-4">
            <Card className="photo-upload-section">
              <CardContent className="pt-6">
                <h3 className="font-semibold mb-4">
                  Upload Your Work
                </h3>
                
                {!isMobile && (
                  <div className="mb-4">
                    <Button
                      variant="default"
                      onClick={() => setShowCameraModal(true)}
                      className="w-full"
                      size="lg"
                    >
                      Open Camera on Phone
                    </Button>
                    <p className="text-xs text-muted-foreground text-center mt-2">
                      Scan QR code with your phone to upload photos
                    </p>
                  </div>
                )}
                
                <Suspense fallback={null}>
                <CameraUpload
                  questionId={question.id}
                  attemptId={attemptId ?? undefined}
                  photos={cameraPhotos}
                  onPhotosChange={(urls) => {
                    const removed = cameraPhotos.filter((p) => !urls.includes(p));
                    removed.forEach((p) => hiddenPhotosRef.current.add(p));
                    setCameraPhotos(urls);
                    setUploadedImages(prev => mergePhotos(prev.filter((p) => !removed.includes(p)), urls));
                  }}
                  onSync={() => refreshPhotos()}
                  onSendToTutor={async (photoUrl) => {
                    if (!sendImageToTutorRef.current) {
                      toast.error("AI Tutor is not connected");
                      return;
                    }

                    try {
                      toast.info("Sending image to AI Tutor...");
                      const response = await fetch(await getSignedUrl(photoUrl));
                      const blob = await response.blob();
                      const reader = new FileReader();
                      
                      await new Promise<void>((resolve, reject) => {
                        reader.onloadend = async () => {
                          const base64 = reader.result as string;
                          try {
                            await sendImageToTutorRef.current?.(base64);
                            resolve();
                          } catch (err) {
                            reject(err);
                          }
                        };
                        reader.onerror = reject;
                        reader.readAsDataURL(blob);
                      });
                      
                      toast.success("📸 Image sent to AI Tutor successfully!");
                    } catch (error) {
                      console.error('Error sending photo:', error);
                      toast.error('Failed to send photo to tutor');
                    }
                  }}
                  aiModeEnabled={aiModeEnabled && conversationStarted}
                />
                </Suspense>

                <p className="text-xs text-muted-foreground mt-2">
                  {isMobile 
                    ? "Use your camera to capture your work"
                    : "Scan QR code with your phone to upload photos"}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Discussion Section */}
        <QuestionDiscussion questionId={question.id} />
      </div>

      {editingQuestion && (
        <Suspense fallback={null}>
          <QuestionEditor
            question={editingQuestion}
            open={!!editingQuestion}
            onOpenChange={(open) => !open && setEditingQuestion(null)}
            onSuccess={() => {
              setEditingQuestion(null);
              loadQuestion();
            }}
          />
        </Suspense>
      )}

      {showCameraModal && attemptId && (
        <Suspense fallback={null}>
          <CameraTokenModal
            questionId={question.id}
            attemptId={attemptId}
            open={showCameraModal}
            onOpenChange={setShowCameraModal}
            onLinkCreated={startPhoneSync}
          />
        </Suspense>
      )}

      <Dialog open={reportDialogOpen} onOpenChange={setReportDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Report Issue with Question</DialogTitle>
            <DialogDescription>
              Please describe the issue you've encountered with this question. Our team will review your report and make necessary corrections.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="issue-description" className="text-sm font-medium">
                Issue Description
              </Label>
              <Textarea
                id="issue-description"
                placeholder="Please describe the issue in detail..."
                value={reportDescription}
                onChange={(e) => setReportDescription(e.target.value)}
                rows={6}
                className="mt-2"
              />
            </div>
            <div className="bg-muted p-3 rounded-md">
              <p className="text-xs text-muted-foreground">
                <strong>Question:</strong> {question?.title}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                <strong>ID:</strong> {question?.id}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setReportDialogOpen(false);
                setReportDescription('');
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleReportSubmit}>
              Submit Report
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Practice;
