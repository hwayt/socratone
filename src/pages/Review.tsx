import { QUESTION_COLUMNS } from "@/lib/questionColumns";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useRouteIds } from "@/lib/routeResolver";
import { useBackFallback } from "@/hooks/useGoBack";
import { supabase } from "@/integrations/supabase/client";
import { useNavigationBlocker } from "@/contexts/NavigationBlockerContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2, ChevronRight } from "lucide-react";
import { LatexRenderer } from "@/components/LatexRenderer";
import { StarRating } from "@/components/StarRating";

const Review = () => {
  const { attemptId } = useRouteIds();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [difficulty, setDifficulty] = useState<number>(0);
  const [questionQuality, setQuestionQuality] = useState<number>(0);
  const [attempt, setAttempt] = useState<any>(null);
  const [question, setQuestion] = useState<any>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(true);
  const { setShouldBlock, setBlockMessage } = useNavigationBlocker();
  
  // Interview mode state
  const isInterviewMode = searchParams.get('interview') === 'true';
  const allAttemptIds = searchParams.get('attempts')?.split(',') || [];
  const currentAttemptIndex = parseInt(searchParams.get('current') || '0');
  const topicId = searchParams.get('topicId');
  const backTopicId = topicId || question?.topic_id;
  useBackFallback(backTopicId ? `/topic/${backTopicId}` : "/dashboard");

  useEffect(() => {
    loadAttempt();
  }, [attemptId]);

  // Auto-save difficulty rating when it changes
  useEffect(() => {
    if (difficulty > 0 && attemptId) {
      const saveRating = async () => {
        try {
          // First check if rating exists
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
            // Only update if rating already exists
            const { error: updateError } = await supabase
              .from("ratings")
              .update({ difficulty })
              .eq("attempt_id", attemptId);
            
            if (updateError) {
              console.error("Error updating difficulty:", updateError);
            }
          } else {
            // Create new rating with both difficulty and attempt_id
            const { error: insertError } = await supabase
              .from("ratings")
              .insert({
                attempt_id: attemptId,
                difficulty,
              });
            
            if (insertError) {
              console.error("Error inserting difficulty rating:", insertError);
            }
          }
        } catch (error) {
          console.error("Error in saveRating:", error);
        }
      };
      saveRating();
    }
  }, [difficulty, attemptId]);

  // Auto-save question quality rating when it changes
  useEffect(() => {
    if (questionQuality > 0 && attemptId) {
      const saveRating = async () => {
        try {
          // First check if rating exists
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
            // Only update if rating already exists
            const { error: updateError } = await supabase
              .from("ratings")
              .update({ question_quality: questionQuality })
              .eq("attempt_id", attemptId);
            
            if (updateError) {
              console.error("Error updating question quality:", updateError);
            }
          } else {
            // Create new rating with both question_quality and attempt_id
            const { error: insertError } = await supabase
              .from("ratings")
              .insert({
                attempt_id: attemptId,
                question_quality: questionQuality,
              });
            
            if (insertError) {
              console.error("Error inserting question quality rating:", insertError);
            }
          }
        } catch (error) {
          console.error("Error in saveRating:", error);
        }
      };
      saveRating();
    }
  }, [questionQuality, attemptId]);

  // Add beforeunload warning
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "This attempt will not be saved if the question is not reviewed.";
        return e.returnValue;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // Update navigation blocker context
  useEffect(() => {
    setShouldBlock(hasUnsavedChanges);
    setBlockMessage("This attempt will not be saved if the question is not reviewed. Are you sure you want to leave?");
    return () => {
      setShouldBlock(false);
      setBlockMessage("");
    };
  }, [hasUnsavedChanges, setShouldBlock, setBlockMessage]);

  const loadAttempt = async () => {
    try {
      setLoading(true);
      setHasUnsavedChanges(true);
      setSubmitting(false);

      const { data: attemptData, error: attemptError } = await supabase
        .from("attempts")
        .select(`*, questions(${QUESTION_COLUMNS})` as const)
        .eq("id", attemptId)
        .single();

      if (attemptError) throw attemptError;

      const { data: savedRating } = await supabase
        .from("ratings")
        .select("difficulty, question_quality")
        .eq("attempt_id", attemptId)
        .maybeSingle();

      setDifficulty(savedRating?.difficulty || 0);
      setQuestionQuality(savedRating?.question_quality || 0);
      setAttempt(attemptData);
      setQuestion(attemptData.questions);
    } catch (error) {
      console.error("Error loading attempt:", error);
      toast.error("Failed to load attempt");
      navigate("/dashboard");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitReview = async () => {
    if (difficulty === 0 || questionQuality === 0) {
      toast.error("Please rate both difficulty and question quality");
      return;
    }

    try {
      setSubmitting(true);

      // The rating must be saved before any feedback unlocks
      const { error: ratingError } = await supabase
        .from("ratings")
        .upsert(
          { attempt_id: attemptId, difficulty, question_quality: questionQuality },
          { onConflict: "attempt_id" }
        );

      if (ratingError) throw ratingError;

      setHasUnsavedChanges(false);
      
      if (isInterviewMode) {
        // Every question in the interview is rated before any feedback is shown
        const interviewParams = `interview=true&attempts=${allAttemptIds.join(',')}&topicId=${topicId || question?.topic_id}`;
        const { data: savedRatings, error: savedRatingsError } = await supabase
          .from("ratings")
          .select("attempt_id, difficulty, question_quality")
          .in("attempt_id", allAttemptIds);

        if (savedRatingsError) throw savedRatingsError;

        const isRated = (id: string) =>
          savedRatings?.some(r => r.attempt_id === id && r.difficulty && r.question_quality);
        const nextUnrated = allAttemptIds.findIndex(id => !isRated(id));

        if (nextUnrated !== -1) {
          navigate(`/review/${allAttemptIds[nextUnrated]}?${interviewParams}&current=${nextUnrated}`);
        } else {
          navigate(`/feedback/${allAttemptIds[0]}?${interviewParams}&current=0`);
        }
        return;
      }

      const homeworkId = searchParams.get('homework');
      const homeworkCourseId = searchParams.get('courseId');
      const homeworkParams = homeworkId && homeworkCourseId
        ? `&homework=${homeworkId}&courseId=${homeworkCourseId}`
        : '';
      navigate(`/feedback/${attemptId}?topicId=${topicId || question?.topic_id}${homeworkParams}`);
    } catch (error) {
      console.error("Error submitting review:", error);
      toast.error("Failed to submit review");
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Loading question review...</p>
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
              <h1 className="text-lg font-bold">Review Your Attempt</h1>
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

          {/* Review Form */}
          <Card>
            <CardHeader>
              <CardTitle>Rate Your Experience</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <p className="text-sm text-muted-foreground">
                {isInterviewMode && allAttemptIds.length > 1
                  ? `Question ${currentAttemptIndex + 1} of ${allAttemptIds.length}. Your feedback and the model answers appear once you've rated every question.`
                  : "Your feedback and the model answer appear once your rating is saved."}
              </p>
              <div className="grid md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <StarRating
                    rating={difficulty}
                    onRatingChange={setDifficulty}
                    label="How difficult was this question?"
                  />
                  <p className="text-xs text-muted-foreground">
                    1 = Very Easy • 2 = Easy • 3 = Medium • 4 = Hard • 5 = Very Hard
                  </p>
                </div>
                <StarRating
                  rating={questionQuality}
                  onRatingChange={setQuestionQuality}
                  label="How was the question quality?"
                />
              </div>

              <Button 
                onClick={handleSubmitReview} 
                disabled={submitting || difficulty === 0 || questionQuality === 0}
                className="w-full"
                size="lg"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Saving Review...
                  </>
                ) : (
                  <>
                    {isInterviewMode && allAttemptIds.some((id, index) => index !== currentAttemptIndex && id !== attemptId)
                      ? "Save Rating and Continue"
                      : "View Feedback and Answer"}
                    <ChevronRight className="h-4 w-4 ml-2" />
                  </>
                )}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default Review;
