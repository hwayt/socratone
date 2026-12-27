import { getQuestionSecrets } from "@/lib/questionSecrets";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MessageSquare, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { StarRating } from "@/components/StarRating";
import { Skeleton } from "@/components/ui/skeleton";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { LatexRenderer } from "@/components/LatexRenderer";
import { SignedImage } from "@/components/SignedImage";

interface AttemptFeedback {
  id: string;
  question_id: string;
  question_title: string;
  question_text: string;
  hints: any;
  model_answer: string;
  started_at: string;
  duration_seconds: number | null;
  transcript: string | null;
  images: string[] | null;
  rating?: {
    ai_feedback: string | null;
    confidence: number | null;
    difficulty: number | null;
    question_quality: number | null;
    experience_text: string | null;
    improvement_feedback: string | null;
    ai_feedback_comments: string | null;
  };
}

interface CourseMyFeedbackProps {
  courseId: string;
}

export const CourseMyFeedback = ({ courseId }: CourseMyFeedbackProps) => {
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState<AttemptFeedback[]>([]);

  useEffect(() => {
    loadFeedback();
    
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        loadFeedback();
      }
    };
    
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [courseId]);

  const loadFeedback = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Get all completed attempts with ratings for this course
      const { data: ratingsData, error: ratingsError } = await supabase
        .from("ratings")
        .select(`
          *,
          attempts!inner(
            id,
            question_id,
            started_at,
            ended_at,
            duration_seconds,
            transcript,
            images,
            user_id,
            questions!inner(
              id,
              title,
              question_text,
              topics!inner(
                course_id
              )
            )
          )
        `)
        .eq("attempts.user_id", user.id)
        .eq("attempts.questions.topics.course_id", courseId)
        .not("attempts.ended_at", "is", null);

      if (ratingsError) throw ratingsError;

      const sortedRatings = (ratingsData || []).sort((a: any, b: any) => {
        const dateA = new Date(a.attempts.started_at).getTime();
        const dateB = new Date(b.attempts.started_at).getTime();
        return dateB - dateA;
      });

      const formattedAttempts: AttemptFeedback[] = sortedRatings.map((rating: any) => ({
        id: rating.attempts.id,
        question_id: rating.attempts.question_id,
        question_title: rating.attempts.questions.title,
        question_text: rating.attempts.questions.question_text,
        hints: null,
        model_answer: "",
        started_at: rating.attempts.started_at,
        duration_seconds: rating.attempts.duration_seconds,
        transcript: rating.attempts.transcript,
        images: rating.attempts.images,
        rating: {
          ai_feedback: rating.ai_feedback,
          confidence: rating.confidence,
          difficulty: rating.difficulty,
          question_quality: rating.question_quality,
          experience_text: rating.experience_text,
          improvement_feedback: rating.improvement_feedback,
          ai_feedback_comments: rating.ai_feedback_comments
        }
      }));

      // hints / model answers are released by the server for questions this student has attempted
      try {
        const secrets = await getQuestionSecrets(formattedAttempts.map((a) => a.question_id));
        for (const a of formattedAttempts) {
          const s = secrets.get(a.question_id);
          if (s) {
            a.hints = s.hints;
            a.model_answer = s.model_answer ?? "";
          }
        }
      } catch (e) {
        console.error("Could not load hints / model answers:", e);
      }

      setAttempts(formattedAttempts);
    } catch (error) {
      console.error("Error loading feedback:", error);
      toast.error("Failed to load feedback");
    } finally {
      setLoading(false);
    }
  };

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return "N/A";
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-20 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">My Completed Questions</h2>
          <p className="text-sm text-muted-foreground">Your feedback and AI tutor insights for this course</p>
        </div>
        <Button variant="outline" size="sm" onClick={loadFeedback} disabled={loading}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {attempts.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No Completed Questions Yet</CardTitle>
            <CardDescription>
              Complete some practice questions in this course to see your feedback and AI tutor insights here.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {attempts.length} completed question{attempts.length !== 1 ? "s" : ""}
          </p>

          <Accordion type="single" collapsible className="space-y-4">
            {attempts.map((attempt) => (
              <AccordionItem key={attempt.id} value={attempt.id} className="border rounded-lg bg-card">
                <AccordionTrigger className="px-6 hover:no-underline">
                  <div className="flex flex-col items-start text-left gap-2 w-full">
                    <div className="flex items-center justify-between w-full">
                      <h3 className="font-semibold text-lg">{attempt.question_title}</h3>
                      <span className="text-xs text-muted-foreground ml-4">
                        {formatDate(attempt.started_at)}
                      </span>
                    </div>
                    <div className="flex gap-4 text-sm text-muted-foreground">
                      <span>Duration: {formatDuration(attempt.duration_seconds)}</span>
                      {attempt.rating?.confidence && (
                        <div className="flex items-center gap-1">
                          <span>Confidence:</span>
                          <StarRating rating={attempt.rating.confidence} readonly size="sm" />
                        </div>
                      )}
                    </div>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-6 pb-6">
                  <div className="space-y-6 mt-4">
                    {/* Question Text */}
                    <div>
                      <h4 className="font-medium mb-2">Question</h4>
                      <div className="text-sm text-muted-foreground">
                        <LatexRenderer content={attempt.question_text} />
                      </div>
                    </div>

                    {/* Your Self-Reflection */}
                    {attempt.rating && (
                      <Card className="bg-accent/5">
                        <CardHeader>
                          <CardTitle className="text-base flex items-center gap-2">
                            <MessageSquare className="h-4 w-4" />
                            Your Self-Reflection
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {attempt.rating.difficulty !== null && (
                              <div>
                                <p className="text-sm font-medium mb-1">Difficulty</p>
                                <StarRating rating={attempt.rating.difficulty} readonly />
                              </div>
                            )}
                            {attempt.rating.question_quality !== null && (
                              <div>
                                <p className="text-sm font-medium mb-1">Question Quality</p>
                                <StarRating rating={attempt.rating.question_quality} readonly />
                              </div>
                            )}
                            {attempt.rating.confidence !== null && (
                              <div>
                                <p className="text-sm font-medium mb-1">Confidence</p>
                                <StarRating rating={attempt.rating.confidence} readonly />
                              </div>
                            )}
                          </div>

                          {attempt.rating.experience_text && (
                            <div>
                              <p className="text-sm font-medium mb-1">Your Experience</p>
                              <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                                {attempt.rating.experience_text}
                              </p>
                            </div>
                          )}

                          {attempt.rating.improvement_feedback && (
                            <div>
                              <p className="text-sm font-medium mb-1">Areas for Improvement</p>
                              <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                                {attempt.rating.improvement_feedback}
                              </p>
                            </div>
                          )}

                          {attempt.rating.ai_feedback_comments && (
                            <div>
                              <p className="text-sm font-medium mb-1">Comments on AI Feedback</p>
                              <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                                {attempt.rating.ai_feedback_comments}
                              </p>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    )}

                    {/* AI Tutor Feedback */}
                    {attempt.rating?.ai_feedback ? (
                      <Card className="bg-primary/5">
                        <CardHeader>
                          <CardTitle className="text-base">AI Tutor Feedback</CardTitle>
                          <CardDescription className="text-xs">
                            This feedback is AI-generated and may contain inaccuracies
                          </CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="text-sm">
                            <LatexRenderer content={attempt.rating.ai_feedback} />
                          </div>
                        </CardContent>
                      </Card>
                    ) : (
                      <Card className="bg-muted/50">
                        <CardHeader>
                          <CardTitle className="text-base">AI Tutor Feedback</CardTitle>
                          <CardDescription className="text-xs">
                            No feedback has been stored for this attempt
                          </CardDescription>
                        </CardHeader>
                        <CardContent>
                          <p className="text-sm text-muted-foreground">
                            No feedback stored
                          </p>
                        </CardContent>
                      </Card>
                    )}

                    {/* Hints */}
                    {attempt.hints && Array.isArray(attempt.hints) && attempt.hints.length > 0 && (
                      <Card className="bg-accent/10">
                        <CardHeader>
                          <CardTitle className="text-base">Hints</CardTitle>
                          <CardDescription className="text-xs">
                            These hints were available during the question
                          </CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="space-y-3">
                            {attempt.hints.map((hint: any, index: number) => (
                              <div key={index} className="space-y-2">
                                <p className="text-sm font-medium">Hint {index + 1}</p>
                                <div className="text-sm text-muted-foreground">
                                  <LatexRenderer content={hint.text || hint} />
                                </div>
                              </div>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    )}

                    {/* Model Answer */}
                    {attempt.model_answer && (
                      <Card className="bg-primary/10">
                        <CardHeader>
                          <CardTitle className="text-base">Model Answer</CardTitle>
                          <CardDescription className="text-xs">
                            The suggested approach to this question
                          </CardDescription>
                        </CardHeader>
                        <CardContent>
                          <div className="text-sm">
                            <LatexRenderer content={attempt.model_answer} />
                          </div>
                        </CardContent>
                      </Card>
                    )}

                    {/* Uploaded Images */}
                    {attempt.images && attempt.images.length > 0 && (
                      <div>
                        <h4 className="font-medium mb-2">Uploaded Images</h4>
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                          {attempt.images.map((imageUrl, index) => (
                            <SignedImage
                              key={index}
                              src={imageUrl}
                              alt={`Uploaded ${index + 1}`}
                              className="rounded-lg border w-full h-32 object-cover"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      )}
    </div>
  );
};