import { QUESTION_COLUMNS } from "@/lib/questionColumns";
import { withQuestionSecrets } from "@/lib/questionSecrets";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useRouteIds } from "@/lib/routeResolver";
import { useBackFallback } from "@/hooks/useGoBack";
import { supabase } from "@/integrations/supabase/client";
import { getAttemptedQuestionIds, getAvailableQuestions } from "@/lib/questionAccess";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";
import { Loader2, Home, ChevronRight, ChevronLeft } from "lucide-react";
import { LatexRenderer } from "@/components/LatexRenderer";
import { StarRating } from "@/components/StarRating";
import { z } from "zod";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { SignedImage } from "@/components/SignedImage";
import {
  MIN_STUDENT_WORDS,
  buildFeedbackRequest,
  functionErrorMessage,
  isUsableFeedback,
  parseTranscript,
  studentWordCount,
} from "@/lib/aiFeedback";

const feedbackSchema = z.object({
  confidence: z.number().min(0).max(5),
  improvementFeedback: z.string().trim().max(2000, { message: "Improvement feedback must be less than 2000 characters" }),
  experienceText: z.string().trim().max(2000, { message: "Experience text must be less than 2000 characters" }),
  aiFeedbackComments: z.string().trim().max(2000, { message: "AI feedback comments must be less than 2000 characters" })
});

const Feedback = () => {
  const { attemptId } = useRouteIds();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const homeworkId = searchParams.get('homework');
  const homeworkCourseId = searchParams.get('courseId');
  const homeworkParams = homeworkId && homeworkCourseId
    ? `&homework=${homeworkId}&courseId=${homeworkCourseId}`
    : '';
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [retryingFeedback, setRetryingFeedback] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string>("");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [confidence, setConfidence] = useState<number>(0);
  const [improvementFeedback, setImprovementFeedback] = useState<string>("");
  const [experienceText, setExperienceText] = useState<string>("");
  const [aiFeedbackComments, setAiFeedbackComments] = useState<string>("");
  const [attempt, setAttempt] = useState<any>(null);
  const [question, setQuestion] = useState<any>(null);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  
  // Interview mode state
  const isInterviewMode = searchParams.get('interview') === 'true';
  const allAttemptIds = searchParams.get('attempts')?.split(',') || [];
  const currentAttemptIndex = parseInt(searchParams.get('current') || '0');
  const topicId = searchParams.get('topicId');
  const [courseId, setCourseId] = useState<string | null>(null);
  const courseHome = courseId ? `/course/${courseId}` : "/dashboard";
  const backTopicId = topicId || question?.topic_id;
  useBackFallback(backTopicId ? `/topic/${backTopicId}` : courseHome);

  useEffect(() => {
    loadFeedback();
  }, [attemptId]);

  // Auto-save confidence rating when it changes
  useEffect(() => {
    if (confidence > 0 && attemptId) {
      const saveConfidence = async () => {
        try {
          const { data: existing, error: fetchError } = await supabase
            .from("ratings")
            .select("id")
            .eq("attempt_id", attemptId)
            .maybeSingle();
          
          if (fetchError) {
            console.error("Error checking rating:", fetchError);
            return;
          }
          
          if (existing) {
            const { error: updateError } = await supabase
              .from("ratings")
              .update({ confidence })
              .eq("attempt_id", attemptId);
            
            if (updateError) {
              console.error("Error updating confidence:", updateError);
            }
          } else {
            const { error: insertError } = await supabase
              .from("ratings")
              .insert({
                attempt_id: attemptId,
                confidence,
              });
            
            if (insertError) {
              console.error("Error inserting confidence rating:", insertError);
            }
          }
        } catch (error) {
          console.error("Error in saveConfidence:", error);
        }
      };
      saveConfidence();
    }
  }, [confidence, attemptId]);

  // Auto-save improvement feedback when it changes
  useEffect(() => {
    if (improvementFeedback.trim() && attemptId) {
      const timer = setTimeout(async () => {
        try {
          const { data: existing, error: fetchError } = await supabase
            .from("ratings")
            .select("id")
            .eq("attempt_id", attemptId)
            .maybeSingle();
          
          if (fetchError) {
            console.error("Error checking rating:", fetchError);
            return;
          }
          
          if (existing) {
            const { error: updateError } = await supabase
              .from("ratings")
              .update({ improvement_feedback: improvementFeedback })
              .eq("attempt_id", attemptId);
            
            if (updateError) {
              console.error("Error updating improvement feedback:", updateError);
            }
          } else {
            const { error: insertError } = await supabase
              .from("ratings")
              .insert({
                attempt_id: attemptId,
                improvement_feedback: improvementFeedback,
              });
            
            if (insertError) {
              console.error("Error inserting improvement feedback:", insertError);
            }
          }
        } catch (error) {
          console.error("Error in saveImprovementFeedback:", error);
        }
      }, 1000); // Debounce by 1 second
      return () => clearTimeout(timer);
    }
  }, [improvementFeedback, attemptId]);

  // Auto-save experience text when it changes
  useEffect(() => {
    if (experienceText.trim() && attemptId) {
      const timer = setTimeout(async () => {
        try {
          const { data: existing, error: fetchError } = await supabase
            .from("ratings")
            .select("id")
            .eq("attempt_id", attemptId)
            .maybeSingle();
          
          if (fetchError) {
            console.error("Error checking rating:", fetchError);
            return;
          }
          
          if (existing) {
            const { error: updateError } = await supabase
              .from("ratings")
              .update({ experience_text: experienceText })
              .eq("attempt_id", attemptId);
            
            if (updateError) {
              console.error("Error updating experience text:", updateError);
            }
          } else {
            const { error: insertError } = await supabase
              .from("ratings")
              .insert({
                attempt_id: attemptId,
                experience_text: experienceText,
              });
            
            if (insertError) {
              console.error("Error inserting experience text:", insertError);
            }
          }
        } catch (error) {
          console.error("Error in saveExperienceText:", error);
        }
      }, 1000); // Debounce by 1 second
      return () => clearTimeout(timer);
    }
  }, [experienceText, attemptId]);

  // Auto-save AI feedback comments when they change
  useEffect(() => {
    if (aiFeedbackComments.trim() && attemptId) {
      const timer = setTimeout(async () => {
        try {
          const { data: existing, error: fetchError } = await supabase
            .from("ratings")
            .select("id")
            .eq("attempt_id", attemptId)
            .maybeSingle();
          
          if (fetchError) {
            console.error("Error checking rating:", fetchError);
            return;
          }
          
          if (existing) {
            const { error: updateError } = await supabase
              .from("ratings")
              .update({ ai_feedback_comments: aiFeedbackComments })
              .eq("attempt_id", attemptId);
            
            if (updateError) {
              console.error("Error updating AI feedback comments:", updateError);
            }
          } else {
            const { error: insertError } = await supabase
              .from("ratings")
              .insert({
                attempt_id: attemptId,
                ai_feedback_comments: aiFeedbackComments,
              });
            
            if (insertError) {
              console.error("Error inserting AI feedback comments:", insertError);
            }
          }
        } catch (error) {
          console.error("Error in saveAiFeedbackComments:", error);
        }
      }, 1000); // Debounce by 1 second
      return () => clearTimeout(timer);
    }
  }, [aiFeedbackComments, attemptId]);

  const loadFeedback = async () => {
    try {
      // Load attempt details
      const { data: attemptData, error: attemptError } = await supabase
        .from("attempts")
        .select(`*, questions(${QUESTION_COLUMNS})` as const)
        .eq("id", attemptId)
        .single();

      if (attemptError) throw attemptError;

      const attemptTopicId = topicId || attemptData.questions?.topic_id;
      if (attemptTopicId) {
        const { data: topicRow } = await supabase
          .from("topics")
          .select("course_id")
          .eq("id", attemptTopicId)
          .maybeSingle();
        setCourseId(topicRow?.course_id ?? null);
      }

      const { data: { user } } = await supabase.auth.getUser();

      // Students rate before seeing feedback. Attempts that already had feedback before this
      // rule stay readable, and staff viewing someone else's attempt aren't asked to rate it.
      const idsToCheck = isInterviewMode && allAttemptIds.length > 0 ? allAttemptIds : [attemptId as string];
      const { data: gateRows } = await supabase
        .from("attempts")
        .select("id, ai_feedback, ratings(difficulty, question_quality, ai_feedback)")
        .in("id", idsToCheck);

      if (attemptData.user_id === user?.id) {
        const firstLocked = idsToCheck.findIndex((id) => {
          const row: any = gateRows?.find((r) => r.id === id);
          const rating = Array.isArray(row?.ratings) ? row.ratings[0] : row?.ratings;
          return !(rating?.difficulty && rating?.question_quality) && !row?.ai_feedback && !rating?.ai_feedback;
        });

        if (firstLocked !== -1) {
          toast.info("Please rate this question to unlock your feedback.");
          const params = isInterviewMode
            ? `interview=true&attempts=${allAttemptIds.join(',')}&current=${firstLocked}&topicId=${topicId || attemptData.questions?.topic_id}`
            : `topicId=${topicId || attemptData.questions?.topic_id}${homeworkParams}`;
          navigate(`/review/${idsToCheck[firstLocked]}?${params}`, { replace: true });
          return;
        }
      }

      setAttempt(attemptData);
      // Hints and the model answer are released by the server to the student who made this attempt
      // (and to staff); if they are not, show the feedback without them
      let questionWithAnswers = attemptData.questions;
      if (questionWithAnswers?.id) {
        try {
          [questionWithAnswers] = await withQuestionSecrets([questionWithAnswers]);
        } catch (e) {
          console.error("Could not load hints / model answer:", e);
        }
      }
      setQuestion(questionWithAnswers);

      // Show saved feedback rather than paying to regenerate and overwrite it on every load
      const thisRow: any = gateRows?.find((r) => r.id === attemptId);
      const thisRating = Array.isArray(thisRow?.ratings) ? thisRow.ratings[0] : thisRow?.ratings;
      const savedFeedback = attemptData.ai_feedback || thisRating?.ai_feedback;

      if (isUsableFeedback(savedFeedback)) {
        setAiFeedback(savedFeedback);
      } else if (attemptData.ai_mode_enabled) {
        await generateAIFeedback(attemptData);
      } else {
        setAiFeedback("AI feedback was not generated for this attempt as AI tutor mode was not enabled.");
      }
    } catch (error) {
      console.error("Error loading feedback:", error);
      toast.error("Failed to load feedback");
      navigate("/dashboard");
    } finally {
      setLoading(false);
    }
  };

  const generateAIFeedback = async (attemptData: any) => {
    setRetryingFeedback(true);
    setFeedbackError(null);
    try {
      const transcript = parseTranscript(attemptData.transcript);

      if (studentWordCount(transcript) < MIN_STUDENT_WORDS) {
        setAiFeedback("Insufficient conversation length to generate feedback.");
        return;
      }

      const response = await supabase.functions.invoke("ai-tutor", {
        body: {
          messages: [
            {
              role: "user",
              content: buildFeedbackRequest({
                transcript,
                imageCount: attemptData.images?.length ?? 0,
                usedWhiteboard: !!attemptData.whiteboard_png,
                durationSeconds: attemptData.duration_seconds,
              }),
            },
          ],
          questionId: attemptData.question_id,
          attemptId: attemptData.id ?? attemptId,
        },
      });

      if (response.error) throw response.error;
      const message: string = response.data?.message ?? "";
      if (!message.trim()) throw new Error("The feedback service returned an empty reply");

      // The ai-tutor function saves the feedback itself; students can't write it.
      setAiFeedback(message);
    } catch (error) {
      const reason = await functionErrorMessage(error);
      console.error("Error generating AI feedback:", reason, error);
      setAiFeedback("");
      setFeedbackError(reason);
    } finally {
      setRetryingFeedback(false);
    }
  };

  const handleSubmitFeedback = async () => {
    // Validate inputs
    const validation = feedbackSchema.safeParse({
      confidence,
      improvementFeedback,
      experienceText,
      aiFeedbackComments
    });

    if (!validation.success) {
      const issues = validation.error.issues;
      toast.error(issues[0]?.message || "Please check your inputs");
      return;
    }

    setSubmitting(true);
    try {
      // Check if rating exists, create if not (safety check)
      const { data: existing } = await supabase
        .from("ratings")
        .select("id")
        .eq("attempt_id", attemptId)
        .maybeSingle();

      if (existing) {
        // Update existing rating
        const { error: ratingError } = await supabase
          .from("ratings")
          .update({
            confidence: confidence || null,
            improvement_feedback: validation.data.improvementFeedback || null,
            experience_text: validation.data.experienceText || null,
            ai_feedback_comments: validation.data.aiFeedbackComments || null
          })
          .eq("attempt_id", attemptId);

        if (ratingError) throw ratingError;
      } else {
        // Create new rating if somehow it doesn't exist
        const { error: ratingError } = await supabase
          .from("ratings")
          .insert({
            attempt_id: attemptId,
            confidence: confidence || null,
            improvement_feedback: validation.data.improvementFeedback || null,
            experience_text: validation.data.experienceText || null,
            ai_feedback_comments: validation.data.aiFeedbackComments || null
          });

        if (ratingError) throw ratingError;
      }

      toast.success("Feedback submitted!");
      
      // Handle navigation based on mode
      if (isInterviewMode && currentAttemptIndex < allAttemptIds.length - 1) {
        // Move to next feedback in interview
        const nextIndex = currentAttemptIndex + 1;
        navigate(`/feedback/${allAttemptIds[nextIndex]}?interview=true&attempts=${allAttemptIds.join(',')}&current=${nextIndex}`);
        window.location.reload();
      } else if (isInterviewMode) {
        // Interview complete - clear session storage and go home
        sessionStorage.removeItem('interviewAttempts');
        toast.success("Interview complete!");
        navigate(courseHome);
      } else if (homeworkId && homeworkCourseId) {
        // Homework: the rating and feedback steps are done, so go back to the homework page
        navigate(`/courses/${homeworkCourseId}/homework/${homeworkId}`);
      } else {
        // Single question mode - mark as submitted and show navigation
        setFeedbackSubmitted(true);
        setSubmitting(false);
      }
    } catch (error) {
      console.error("Error submitting feedback:", error);
      toast.error("Failed to submit feedback");
      setSubmitting(false);
    }
  };

  const handleNextQuestion = async () => {
    const questionTopicId = topicId || question?.topic_id;
    if (!questionTopicId) return;
    
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Only questions this user can be offered: free ones, plus paid ones if they have access
      const allQuestions = await getAvailableQuestions([questionTopicId]);

      if (allQuestions.length === 0) {
        toast.error("No more questions available in this topic");
        return;
      }

      // An attempt at any part of a multi-part question counts for the whole question
      const attemptedQuestionIds = await getAttemptedQuestionIds(user.id);

      // Filter for unattempted questions
      const unattemptedQuestions = allQuestions.filter(q => !attemptedQuestionIds.has(q.id));
      
      // Pick from unattempted questions first, otherwise from all questions
      const questionsToChooseFrom = unattemptedQuestions.length > 0 
        ? unattemptedQuestions 
        : allQuestions;
      
      const randomQuestion = questionsToChooseFrom[Math.floor(Math.random() * questionsToChooseFrom.length)];
      navigate(`/practice/${questionTopicId}?question=${randomQuestion.id}`);
    } catch (error) {
      console.error("Error loading next question:", error);
      toast.error("Failed to load next question");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Generating your feedback...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-10">
        <div className="container mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="w-24"></div>
            <div className="text-center">
              <h1 className="text-lg font-bold">Session Feedback</h1>
              {isInterviewMode && (
                <p className="text-xs text-muted-foreground">
                  Interview Mode - Question {currentAttemptIndex + 1} of {allAttemptIds.length}
                </p>
              )}
            </div>
            <div className="w-24"></div>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6 max-w-4xl">
        <div className="space-y-6">
          {/* Question Summary */}
          <Card>
            <CardHeader>
              <CardTitle>Question</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-sm font-semibold mb-2 text-muted-foreground">
                {question?.title}
              </div>
              <LatexRenderer content={question?.question_text || ""} />
              <div className="mt-4 text-sm text-muted-foreground">
                Duration: {Math.floor(attempt?.duration_seconds / 60)} minutes {attempt?.duration_seconds % 60} seconds
              </div>
            </CardContent>
          </Card>

          {/* Hints and Model Answer - Collapsible */}
          {(question?.hints && Array.isArray(question.hints) && question.hints.length > 0) || question?.model_answer ? (
            <Accordion type="single" collapsible className="space-y-2">
              {question?.hints && Array.isArray(question.hints) && question.hints.length > 0 && (
                <AccordionItem value="hints" className="border rounded-lg bg-card">
                  <AccordionTrigger className="px-6 hover:no-underline">
                    <CardTitle className="text-base">Hints</CardTitle>
                  </AccordionTrigger>
                  <AccordionContent className="px-6 pb-6">
                    <div className="space-y-4 mt-2">
                      {question.hints.map((hint: any, index: number) => (
                        <div key={index} className="space-y-2 p-4 bg-accent/10 rounded-lg">
                          <p className="text-sm font-medium text-muted-foreground">Hint {index + 1}</p>
                          <div className="text-sm">
                            <LatexRenderer content={typeof hint === 'string' ? hint : (hint.text || '')} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              )}

              {question?.model_answer && (
                <AccordionItem value="model-answer" className="border rounded-lg bg-card">
                  <AccordionTrigger className="px-6 hover:no-underline">
                    <CardTitle className="text-base">Model Answer</CardTitle>
                  </AccordionTrigger>
                  <AccordionContent className="px-6 pb-6">
                    <div className="mt-2 text-sm p-4 bg-primary/10 rounded-lg">
                      <LatexRenderer content={question.model_answer} />
                    </div>
                  </AccordionContent>
                </AccordionItem>
              )}
            </Accordion>
          ) : null}

          {/* Interview Transcript */}
          {attempt?.transcript && (
            <Card>
              <CardHeader>
                <CardTitle>Interview Transcript</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3 max-h-96 overflow-y-auto">
                  {JSON.parse(attempt.transcript).map((message: any, index: number) => (
                    <div
                      key={index}
                      className={`p-3 rounded-lg ${
                        message.role === 'user'
                          ? 'bg-primary/10 ml-8'
                          : 'bg-secondary/50 mr-8'
                      }`}
                    >
                      <div className="text-xs font-semibold mb-1 text-muted-foreground uppercase">
                        {message.role === 'user' ? 'You' : 'AI Tutor'}
                      </div>
                      <div className="text-sm whitespace-pre-wrap">{message.text}</div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Whiteboard */}
          {attempt?.whiteboard_png && (
            <Card>
              <CardHeader>
                <CardTitle>Your Whiteboard</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="border rounded-lg overflow-hidden bg-white">
                  <img
                    src={attempt.whiteboard_png}
                    alt="Final whiteboard"
                    className="w-full h-auto"
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {/* Uploaded Images */}
          {attempt?.images && attempt.images.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Uploaded Images</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {attempt.images.map((imageUrl: string, index: number) => (
                    <div key={index} className="border rounded-lg overflow-hidden bg-white">
                      <SignedImage
                        src={imageUrl}
                        alt={`Uploaded image ${index + 1}`}
                        className="w-full h-auto"
                      />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* AI Feedback */}
          <Card>
            <CardHeader>
              <CardTitle>AI Tutor Feedback</CardTitle>
            </CardHeader>
            <CardContent>
              <Alert className="mb-4">
                <AlertDescription>
                  <strong>Disclaimer on Automated Feedback</strong>
                  <p className="mt-2">
                    Our feedback is generated by large language models. These models naturally produce a mix of positive and constructive comments, even when an answer is very strong or very weak. Treat the points as prompts to think about rather than definitive judgements. Focus on whether each point feels relevant to you, then move on. The real value of this tool is practising how to think and communicate under pressure, not scrutinising every line of automated feedback.
                  </p>
                </AlertDescription>
              </Alert>
              {retryingFeedback ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  <span className="ml-2 text-muted-foreground">Generating feedback...</span>
                </div>
              ) : (
                <>
                  {aiFeedback && (
                    <div className="prose prose-sm max-w-none whitespace-pre-wrap">
                      {aiFeedback}
                    </div>
                  )}
                  {feedbackError && (
                    <Alert variant="destructive">
                      <AlertDescription>
                        <p>We couldn't generate your feedback: {feedbackError}</p>
                        <Button
                          className="mt-3"
                          onClick={() => generateAIFeedback(attempt)}
                          variant="outline"
                          size="sm"
                        >
                          Try again
                        </Button>
                      </AlertDescription>
                    </Alert>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* User Feedback Form */}
          <Card>
            <CardHeader>
              <CardTitle>Your Feedback on this Question</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Star Rating - Confidence only, optional */}
              <div className="space-y-2">
                <StarRating
                  rating={confidence}
                  onRatingChange={setConfidence}
                  label="How confident do you feel now? (optional)"
                />
              </div>

              {/* Improvement Feedback */}
              <div className="space-y-2">
                <Label htmlFor="improvementFeedback">
                  Suggestions for improving the hints or model answer (optional)
                </Label>
                <Textarea
                  id="improvementFeedback"
                  placeholder="The hints could be clearer by..."
                  value={improvementFeedback}
                  onChange={(e) => setImprovementFeedback(e.target.value)}
                  rows={4}
                  maxLength={2000}
                />
                <p className="text-xs text-muted-foreground">
                  {improvementFeedback.length}/2000 characters
                </p>
              </div>

              {/* Experience Text */}
              <div className="space-y-2">
                <Label htmlFor="experienceText">
                  How did you find this practice session? (optional)
                </Label>
                <p className="text-sm text-muted-foreground">
                  This helps us tailor future questions to your level and interests.
                </p>
                <Textarea
                  id="experienceText"
                  placeholder="I found this question challenging because... I would like to see more questions on..."
                  value={experienceText}
                  onChange={(e) => setExperienceText(e.target.value)}
                  rows={4}
                  maxLength={2000}
                />
                <p className="text-xs text-muted-foreground">
                  {experienceText.length}/2000 characters
                </p>
              </div>

              {/* AI Feedback Comments */}
              <div className="space-y-2">
                <Label htmlFor="aiFeedbackComments">
                  Comments on the AI Tutor feedback (optional)
                </Label>
                <p className="text-sm text-muted-foreground">
                  The feedback above is generated by a language model. We're constantly working to improve it, 
                  and your feedback helps us make it better. Please share any thoughts on accuracy, helpfulness, or areas for improvement.
                </p>
                <Textarea
                  id="aiFeedbackComments"
                  placeholder="The feedback was helpful but... The AI could improve by... I noticed that..."
                  value={aiFeedbackComments}
                  onChange={(e) => setAiFeedbackComments(e.target.value)}
                  rows={4}
                  maxLength={2000}
                />
                <p className="text-xs text-muted-foreground">
                  {aiFeedbackComments.length}/2000 characters
                </p>
              </div>

              {/* Submit Button - only show if not yet submitted in single mode */}
              {(!feedbackSubmitted || isInterviewMode) && (
                <Button 
                  onClick={handleSubmitFeedback} 
                  disabled={submitting}
                  className="w-full"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Submitting...
                    </>
                  ) : isInterviewMode ? (
                    currentAttemptIndex < allAttemptIds.length - 1 ? (
                      <>
                        Submit & Next Question
                        <ChevronRight className="h-4 w-4 ml-2" />
                      </>
                    ) : (
                      "Submit & Complete Interview"
                    )
                  ) : (
                    "Submit Feedback"
                  )}
                </Button>
              )}

              {/* Single Question Mode Navigation - show after submission */}
              {!isInterviewMode && feedbackSubmitted && (
                <div className="space-y-3">
                  <div className="text-center text-sm text-muted-foreground">
                    Thank you for your feedback!
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <Button 
                      variant="outline" 
                      asChild
                      className="w-full"
                    >
                      <Link to={courseHome}>
                        <Home className="h-4 w-4 mr-2" />
                        Back to Course
                      </Link>
                    </Button>
                    <Button 
                      onClick={handleNextQuestion}
                      className="w-full"
                    >
                      Next Question
                      <ChevronRight className="h-4 w-4 ml-2" />
                    </Button>
                  </div>
                </div>
              )}

              {/* Interview Mode Progress */}
              {isInterviewMode && (
                <div className="mt-4 text-center text-sm text-muted-foreground">
                  Question {currentAttemptIndex + 1} of {allAttemptIds.length}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default Feedback;
