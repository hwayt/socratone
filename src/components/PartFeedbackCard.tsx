import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2 } from "lucide-react";
import { ContentRenderer } from "@/components/ContentRenderer";
import { StarRating } from "@/components/StarRating";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { z } from "zod";
import {
  MIN_STUDENT_WORDS,
  buildFeedbackRequest,
  functionErrorMessage,
  isUsableFeedback,
  studentWordCount,
} from "@/lib/aiFeedback";

const feedbackSchema = z.object({
  difficulty: z.number().min(1).max(5),
  questionQuality: z.number().min(1).max(5),
  confidence: z.number().min(1).max(5),
  improvementFeedback: z.string().trim().max(2000),
  experienceText: z.string().trim().max(2000),
  aiFeedbackComments: z.string().trim().max(2000)
});

interface PartFeedbackCardProps {
  part: {
    id: string;
    part_number: number;
    question_text: string;
    question_format: string;
    question_images: string[] | null;
    model_answer: string;
    answer_format: string;
    answer_images: string[] | null;
  };
  attemptId?: string;
  transcript: Array<{role: string, text: string}>;
  uploadedImages: string[];
  durationSeconds?: number;
  onFeedbackSubmitted?: () => void;
}

export const PartFeedbackCard = ({
  part,
  attemptId,
  transcript,
  uploadedImages,
  durationSeconds,
  onFeedbackSubmitted
}: PartFeedbackCardProps) => {
  const [aiFeedback, setAiFeedback] = useState<string>("");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [loadingAiFeedback, setLoadingAiFeedback] = useState(true);
  const [difficulty, setDifficulty] = useState<number>(0);
  const [questionQuality, setQuestionQuality] = useState<number>(0);
  const [confidence, setConfidence] = useState<number>(0);
  const [improvementFeedback, setImprovementFeedback] = useState<string>("");
  const [experienceText, setExperienceText] = useState<string>("");
  const [aiFeedbackComments, setAiFeedbackComments] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [isRated, setIsRated] = useState(false);
  const [savingRating, setSavingRating] = useState(false);

  // Feedback is only generated once the part has been rated
  const loadFeedback = async (existingFeedback?: string | null) => {
    if (isUsableFeedback(existingFeedback)) {
      setAiFeedback(existingFeedback);
      setLoadingAiFeedback(false);
      return;
    }

    const { data: attemptData } = await supabase
      .from("attempts")
      .select("ai_mode_enabled, ai_feedback")
      .eq("id", attemptId)
      .single();

    // ai-tutor saves to the attempt even when the rating row missed the update
    if (isUsableFeedback(attemptData?.ai_feedback)) {
      setAiFeedback(attemptData.ai_feedback);
      setLoadingAiFeedback(false);
    } else if (attemptData?.ai_mode_enabled) {
      generateAIFeedback();
    } else {
      setAiFeedback("AI feedback was not generated for this part as AI tutor mode was not enabled.");
      setLoadingAiFeedback(false);
    }
  };

  useEffect(() => {
    const loadExistingRating = async () => {
      if (!attemptId) return;

      const { data } = await supabase
        .from("ratings")
        .select("ai_feedback, difficulty, question_quality")
        .eq("attempt_id", attemptId)
        .maybeSingle();

      if (data?.difficulty) setDifficulty(data.difficulty);
      if (data?.question_quality) setQuestionQuality(data.question_quality);

      if (data?.difficulty && data?.question_quality) {
        setIsRated(true);
        loadFeedback(data.ai_feedback);
      }
    };

    if (attemptId) {
      loadExistingRating();
    }
  }, [attemptId]);

  const handleSaveRating = async () => {
    if (!attemptId || difficulty === 0 || questionQuality === 0) return;

    setSavingRating(true);
    const { error } = await supabase
      .from("ratings")
      .upsert(
        { attempt_id: attemptId, difficulty, question_quality: questionQuality },
        { onConflict: "attempt_id" }
      );
    setSavingRating(false);

    if (error) {
      console.error("Error saving rating:", error);
      toast.error("Your rating didn't save, so your feedback is still locked. Please try again.");
      return;
    }

    setIsRated(true);
    setLoadingAiFeedback(true);
    loadFeedback();
  };

  const generateAIFeedback = async () => {
    setFeedbackError(null);
    try {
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
                imageCount: uploadedImages.length,
                durationSeconds,
              }),
            },
          ],
          questionId: part.id,
          attemptId,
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
      setLoadingAiFeedback(false);
    }
  };

  const handleSubmitFeedback = async () => {
    const validation = feedbackSchema.safeParse({
      difficulty,
      questionQuality,
      confidence,
      improvementFeedback,
      experienceText,
      aiFeedbackComments
    });

    if (!validation.success) {
      if (difficulty === 0 || questionQuality === 0 || confidence === 0) {
        toast.error("Please provide ratings for difficulty, quality, and confidence");
      } else {
        toast.error(validation.error.issues[0]?.message || "Please check your inputs");
      }
      return;
    }

    if (!attemptId) {
      toast.error("No attempt ID found");
      return;
    }

    setSubmitting(true);
    try {
      // Use upsert to either update existing record or create new one
      const { error: upsertError } = await supabase
        .from("ratings")
        .upsert(
          {
            attempt_id: attemptId,
            difficulty: validation.data.difficulty,
            question_quality: validation.data.questionQuality,
            confidence: validation.data.confidence,
            improvement_feedback: validation.data.improvementFeedback || null,
            experience_text: validation.data.experienceText || null,
            ai_feedback_comments: validation.data.aiFeedbackComments || null
          },
          {
            onConflict: "attempt_id",
          }
        );

      if (upsertError) throw upsertError;

      toast.success("Feedback submitted!");
      setSubmitted(true);
      onFeedbackSubmitted?.();
    } catch (error) {
      console.error("Error submitting feedback:", error);
      toast.error("Failed to submit feedback");
    } finally {
      setSubmitting(false);
    }
  };

  const formatDuration = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds}s`;
  };

  return (
    <div className="space-y-6">
      {/* Question */}
      <div>
        <h4 className="font-semibold mb-3">Question:</h4>
        <ContentRenderer
          text={part.question_text}
          format={(part.question_format as 'plain' | 'latex') || 'plain'}
          images={part.question_images || []}
        />
        {durationSeconds !== undefined && (
          <div className="mt-3 text-sm text-muted-foreground">
            Duration: {formatDuration(durationSeconds)}
          </div>
        )}
      </div>

      <Separator />

      {/* Transcript */}
      {transcript.length > 0 && (
        <>
          <div>
            <h4 className="font-semibold mb-3">Your Conversation:</h4>
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {transcript.map((message: any, idx: number) => (
                <div
                  key={idx}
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
          </div>
          <Separator />
        </>
      )}

      {/* Uploaded Images */}
      {uploadedImages.length > 0 && (
        <>
          <div>
            <h4 className="font-semibold mb-3">Your Uploaded Images:</h4>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {uploadedImages.map((image, idx) => (
                <div key={idx} className="border rounded-lg overflow-hidden">
                  <img
                    loading="lazy"
                    src={image}
                    alt={`Uploaded ${idx + 1}`}
                    className="w-full h-auto"
                  />
                </div>
              ))}
            </div>
          </div>
          <Separator />
        </>
      )}

      {attemptId && !isRated ? (
        <Card className="border-primary/30">
          <CardHeader>
            <CardTitle className="text-lg">Rate this part to unlock your feedback</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <p className="text-sm text-muted-foreground">
              Your AI feedback and the model answer appear once your rating is saved. Your ratings help us improve the questions.
            </p>
            <div className="grid md:grid-cols-2 gap-6">
              <StarRating
                rating={difficulty}
                onRatingChange={setDifficulty}
                label="How difficult was this part?"
              />
              <StarRating
                rating={questionQuality}
                onRatingChange={setQuestionQuality}
                label="How was the question quality?"
              />
            </div>
            <Button
              onClick={handleSaveRating}
              disabled={savingRating || difficulty === 0 || questionQuality === 0}
              className="w-full"
            >
              {savingRating ? "Saving..." : "Save Rating and Show Feedback"}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
      {/* AI Feedback */}
      <Card className="bg-muted/50">
        <CardHeader>
          <CardTitle className="text-lg">AI Tutor Feedback</CardTitle>
        </CardHeader>
        <CardContent>
          {loadingAiFeedback ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="ml-2 text-muted-foreground">Generating feedback...</span>
            </div>
          ) : (
            <>
              <Alert className="mb-4">
                <AlertDescription>
                  <strong>Disclaimer on Automated Feedback</strong>
                  <p className="mt-2">
                    Our feedback is generated by large language models. These models naturally produce a mix of positive and constructive comments, even when an answer is very strong or very weak. Treat the points as prompts to think about rather than definitive judgements. Focus on whether each point feels relevant to you, then move on. The real value of this tool is practising how to think and communicate under pressure, not scrutinising every line of automated feedback.
                  </p>
                </AlertDescription>
              </Alert>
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
                      onClick={() => {
                        setLoadingAiFeedback(true);
                        generateAIFeedback();
                      }}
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

      <Separator />

      {/* Model Answer */}
      <div>
        <h4 className="font-semibold mb-3">Model Answer:</h4>
        <div className="p-4 bg-muted rounded-lg">
          <ContentRenderer
            text={part.model_answer}
            format={(part.answer_format as 'plain' | 'latex') || 'plain'}
            images={part.answer_images || []}
          />
        </div>
      </div>

      <Separator />

      {/* User Feedback Form */}
      {!submitted && (
        <Card>
          <CardHeader>
            <CardTitle>Your Feedback on this Part</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Star Ratings */}
            <div className="grid md:grid-cols-3 gap-6">
              <StarRating
                rating={difficulty}
                onRatingChange={setDifficulty}
                label="How difficult was this part?"
              />
              <StarRating
                rating={questionQuality}
                onRatingChange={setQuestionQuality}
                label="How was the question quality?"
              />
              <StarRating
                rating={confidence}
                onRatingChange={setConfidence}
                label="How confident do you feel now?"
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
                How did you find this part? (optional)
              </Label>
              <Textarea
                id="experienceText"
                placeholder="I found this part challenging because..."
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

            {/* Submit Button */}
            <Button 
              onClick={handleSubmitFeedback} 
              disabled={submitting || difficulty === 0 || questionQuality === 0 || confidence === 0}
              className="w-full"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Submitting...
                </>
              ) : (
                "Submit Feedback for this Part"
              )}
            </Button>
          </CardContent>
        </Card>
      )}
        </>
      )}

      {submitted && (
        <div className="text-center p-4 bg-green-50 dark:bg-green-950 rounded-lg">
          <p className="text-sm font-medium text-green-900 dark:text-green-100">
            ✓ Feedback submitted for Part {part.part_number}
          </p>
        </div>
      )}
    </div>
  );
};
