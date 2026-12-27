import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Check, X, Send, ChevronRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { LatexRenderer } from "@/components/LatexRenderer";

interface TextAnswerSubmissionProps {
  questionText: string;
  modelAnswer: string;
  questionType?: 'formula' | 'short_math' | 'explanation';
  /** When given, the server checks it's the student's own attempt and stores isCorrect/score for analytics. */
  attemptId?: string;
  onComplete: (isCorrect: boolean, feedback: any, answerText: string) => void;
  onContinue: () => void;
}

interface EvaluationResult {
  isCorrect: boolean;
  isPartial?: boolean;
  feedbackType: 'binary' | 'partial';
  score?: number;
  correctPoints?: string[];
  missingPoints?: string[];
  message?: string;
}

export const TextAnswerSubmission = ({
  questionText,
  modelAnswer,
  questionType = 'explanation',
  attemptId,
  onComplete,
  onContinue
}: TextAnswerSubmissionProps) => {
  const [answer, setAnswer] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [showModelAnswer, setShowModelAnswer] = useState(false);

  const handleSubmit = async () => {
    if (!answer.trim()) {
      toast.error("Please enter an answer");
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke('evaluate-answer', {
        body: {
          studentAnswer: answer,
          questionText,
          modelAnswer,
          questionType,
          ...(attemptId ? { attemptId } : {}),
        }
      });

      if (error) throw error;

      setEvaluation(data);
      onComplete(data.isCorrect, data, answer);
      
      if (data.isCorrect && data.feedbackType === 'binary') {
        // Auto-show continue for binary correct answers
      }
    } catch (error) {
      console.error("Error evaluating answer:", error);
      toast.error("Failed to evaluate answer. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && e.ctrlKey) {
      handleSubmit();
    }
  };

  // Success state with big green tick
  if (evaluation?.isCorrect && evaluation.feedbackType === 'binary') {
    return (
      <Card className="border-green-500/50 bg-green-500/5">
        <CardContent className="pt-6">
          <div className="flex flex-col items-center justify-center py-8 space-y-6">
            <div className="w-24 h-24 rounded-full bg-green-500 flex items-center justify-center animate-in zoom-in duration-300">
              <Check className="w-14 h-14 text-white" strokeWidth={3} />
            </div>
            <div className="text-center space-y-2">
              <h3 className="text-2xl font-bold text-green-600">Correct!</h3>
              <p className="text-muted-foreground">Great job on this answer</p>
            </div>
            <Button onClick={onContinue} size="lg" className="mt-4">
              Continue to Next Question
              <ChevronRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Partial credit / explanation feedback
  if (evaluation) {
    const isPartiallyCorrect = evaluation.isPartial || (evaluation.score && evaluation.score >= 50);
    
    return (
      <Card className={cn(
        "border-2",
        evaluation.isCorrect 
          ? "border-green-500/50 bg-green-500/5"
          : isPartiallyCorrect
            ? "border-yellow-500/50 bg-yellow-500/5"
            : "border-red-500/50 bg-red-500/5"
      )}>
        <CardContent className="pt-6 space-y-6">
          {/* Score indicator */}
          <div className="flex items-center gap-4">
            <div className={cn(
              "w-16 h-16 rounded-full flex items-center justify-center",
              evaluation.isCorrect 
                ? "bg-green-500"
                : isPartiallyCorrect
                  ? "bg-yellow-500"
                  : "bg-red-500"
            )}>
              {evaluation.isCorrect ? (
                <Check className="w-8 h-8 text-white" strokeWidth={3} />
              ) : (
                <X className="w-8 h-8 text-white" strokeWidth={3} />
              )}
            </div>
            <div>
              <h3 className={cn(
                "text-xl font-bold",
                evaluation.isCorrect 
                  ? "text-green-600"
                  : isPartiallyCorrect
                    ? "text-yellow-600"
                    : "text-red-600"
              )}>
                {evaluation.isCorrect 
                  ? "Correct!" 
                  : isPartiallyCorrect 
                    ? "Partially Correct" 
                    : "Not Quite Right"}
              </h3>
              {evaluation.score !== undefined && (
                <p className="text-muted-foreground">Score: {evaluation.score}%</p>
              )}
            </div>
          </div>

          {/* Feedback message */}
          {evaluation.message && (
            <div className="p-4 bg-muted/50 rounded-lg">
              <p className="text-foreground">{evaluation.message}</p>
            </div>
          )}

          {/* Correct points */}
          {evaluation.correctPoints && evaluation.correctPoints.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-semibold text-green-600 flex items-center gap-2">
                <Check className="w-4 h-4" /> What you got right:
              </h4>
              <ul className="list-disc list-inside space-y-1 text-muted-foreground pl-2">
                {evaluation.correctPoints.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Missing points */}
          {evaluation.missingPoints && evaluation.missingPoints.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-semibold text-amber-600 flex items-center gap-2">
                <X className="w-4 h-4" /> What was missing:
              </h4>
              <ul className="list-disc list-inside space-y-1 text-muted-foreground pl-2">
                {evaluation.missingPoints.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Model answer reveal */}
          <div className="pt-4 border-t">
            <Button 
              variant="outline" 
              onClick={() => setShowModelAnswer(!showModelAnswer)}
              className="w-full"
            >
              {showModelAnswer ? "Hide Model Answer" : "Show Model Answer"}
            </Button>
            {showModelAnswer && (
              <div className="mt-4 p-4 bg-muted rounded-lg">
                <h4 className="font-semibold mb-2">Model Answer:</h4>
                <LatexRenderer content={modelAnswer} />
              </div>
            )}
          </div>

          {/* Continue button */}
          <Button onClick={onContinue} size="lg" className="w-full">
            Continue to Next Question
            <ChevronRight className="ml-2 h-4 w-4" />
          </Button>
        </CardContent>
      </Card>
    );
  }

  // Input state
  return (
    <Card>
      <CardContent className="pt-6 space-y-4">
        <div>
          <h3 className="font-semibold mb-2">Your Answer</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Type your answer below. Use Ctrl+Enter to submit quickly.
          </p>
          <Textarea
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              questionType === 'formula' || questionType === 'short_math'
                ? "Enter your mathematical answer (e.g., x^2 + 2x + 1 or use LaTeX like \\frac{1}{2})"
                : "Type your explanation here..."
            }
            className="min-h-[120px] font-mono"
            disabled={isSubmitting}
          />
        </div>

        <Button 
          onClick={handleSubmit} 
          disabled={isSubmitting || !answer.trim()}
          className="w-full"
          size="lg"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Evaluating...
            </>
          ) : (
            <>
              <Send className="mr-2 h-4 w-4" />
              Submit Answer
            </>
          )}
        </Button>
      </CardContent>
    </Card>
  );
};
