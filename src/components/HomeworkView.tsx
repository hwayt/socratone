import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useRouteIds } from "@/lib/routeResolver";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, AlertTriangle, ClipboardList, Calendar } from "lucide-react";
import { toast } from "sonner";
import { format, isPast } from "date-fns";
import RichTextContent from "./RichTextContent";
import { LatexRenderer } from "./LatexRenderer";

interface HomeworkQuestion {
  id: string;
  question_id: string;
  display_order: number;
  question: {
    id: string;
    title: string;
    question_text: string;
    question_format: string;
  };
  submitted: boolean;
  is_late: boolean;
}

interface HomeworkInfo {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  course_id: string;
}

export const HomeworkView = () => {
  const { courseId, homeworkId } = useRouteIds();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [homework, setHomework] = useState<HomeworkInfo | null>(null);
  const [questions, setQuestions] = useState<HomeworkQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);

  const loadHomework = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate("/auth");
        return;
      }

      // Get homework info
      const { data: homeworkData, error: hwError } = await supabase
        .from("homework_assignments")
        .select("id, title, description, due_date, course_id")
        .eq("id", homeworkId)
        .single();

      if (hwError) throw hwError;
      setHomework(homeworkData);

      // Get homework questions with question details
      const { data: questionsData } = await supabase
        .from("homework_questions")
        .select(`
          id,
          question_id,
          display_order,
          questions(id, title, question_text, question_format)
        `)
        .eq("homework_id", homeworkId)
        .order("display_order");

      // Get user's submissions for this homework
      const { data: submissions } = await supabase
        .from("homework_submissions")
        .select("question_id, is_late, submitted_at")
        .eq("homework_id", homeworkId!)
        .eq("user_id", user.id);

      const submissionMap = new Map(
        (submissions || []).map(s => [s.question_id, { submitted: !!s.submitted_at, is_late: s.is_late }])
      );

      const questionsWithStatus: HomeworkQuestion[] = (questionsData || []).map((q) => ({
        id: q.id,
        question_id: q.question_id,
        display_order: q.display_order,
        question: q.questions as unknown as HomeworkQuestion["question"],
        submitted: submissionMap.get(q.question_id)?.submitted || false,
        is_late: submissionMap.get(q.question_id)?.is_late || false
      }));

      setQuestions(questionsWithStatus);

      // Find first incomplete question
      const firstIncomplete = questionsWithStatus.findIndex(q => !q.submitted);
      if (firstIncomplete !== -1) {
        setCurrentIndex(firstIncomplete);
      }
    } catch (error) {
      console.error("Error loading homework:", error);
      toast.error("Failed to load homework");
    } finally {
      setLoading(false);
    }
  }, [homeworkId, navigate]);

  useEffect(() => {
    if (homeworkId) {
      loadHomework();
    }
  }, [homeworkId, loadHomework]);

  const handleStartQuestion = async () => {
    if (!homework || !questions[currentIndex]) return;

    const hwQuestion = questions[currentIndex];
    
    // Navigate to practice with homework context - use the question's topic_id for the route
    // and pass the specific question ID as a query param
    const { data: questionData } = await supabase
      .from("questions")
      .select("topic_id")
      .eq("id", hwQuestion.question_id)
      .single();
    
    if (questionData) {
      navigate(`/practice/${questionData.topic_id}?question=${hwQuestion.question_id}&homework=${homeworkId}&courseId=${courseId}`);
    }
  };

  const completedCount = questions.filter(q => q.submitted).length;
  const progress = questions.length > 0 ? Math.round((completedCount / questions.length) * 100) : 0;
  const isOverdue = homework?.due_date && isPast(new Date(homework.due_date));

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!homework) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Card className="max-w-md">
          <CardContent className="py-8 text-center">
            <p className="text-muted-foreground mb-4">Homework not found</p>
            <Button onClick={() => navigate(`/course/${courseId}`)}>
              Back to Course
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Card className="max-w-md">
          <CardContent className="py-8 text-center">
            <ClipboardList className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
            <p className="text-muted-foreground mb-4">No questions in this homework yet</p>
            <Button onClick={() => navigate(`/course/${courseId}`)}>
              Back to Course
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary p-4 pt-20">
      <div className="container max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <Button variant="ghost" onClick={() => navigate(`/course/${courseId}`)}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Course
          </Button>
          {isOverdue && (
            <Badge variant="destructive">
              <AlertTriangle className="h-3 w-3 mr-1" />
              Submissions will be marked late
            </Badge>
          )}
        </div>

        {/* Homework Info */}
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardList className="h-5 w-5" />
                  {homework.title}
                </CardTitle>
                {homework.description && (
                  <CardDescription className="mt-2">{homework.description}</CardDescription>
                )}
              </div>
              {homework.due_date && (
                <div className="text-right">
                  <div className="flex items-center gap-1 text-sm text-muted-foreground">
                    <Calendar className="h-4 w-4" />
                    Due {format(new Date(homework.due_date), "MMM d, yyyy HH:mm")}
                  </div>
                </div>
              )}
            </div>
            
            {/* Progress */}
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span>Progress: {completedCount} / {questions.length} questions</span>
                <span className="font-medium">{progress}%</span>
              </div>
              <Progress value={progress} className="h-2" />
            </div>
          </CardHeader>
        </Card>

        {/* Question Navigation */}
        <div className="flex items-center justify-center gap-2 flex-wrap">
          {questions.map((q, index) => (
            <Button
              key={q.id}
              variant={index === currentIndex ? "default" : q.submitted ? "secondary" : "outline"}
              size="sm"
              onClick={() => setCurrentIndex(index)}
              className="w-10 h-10"
            >
              {q.submitted ? (
                <CheckCircle2 className={`h-4 w-4 ${q.is_late ? "text-orange-500" : "text-green-500"}`} />
              ) : (
                index + 1
              )}
            </Button>
          ))}
        </div>

        {/* Current Question */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg">
                Question {currentIndex + 1}: {currentQuestion.question.title}
              </CardTitle>
              {currentQuestion.submitted && (
                <Badge variant={currentQuestion.is_late ? "destructive" : "default"}>
                  {currentQuestion.is_late ? (
                    <>
                      <Clock className="h-3 w-3 mr-1" />
                      Submitted Late
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3 w-3 mr-1" />
                      Completed
                    </>
                  )}
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Question Text Preview */}
            <div className="prose prose-sm max-w-none dark:prose-invert">
              {currentQuestion.question.question_format === "latex" ? (
                <LatexRenderer content={currentQuestion.question.question_text} />
              ) : currentQuestion.question.question_format === "html" ? (
                <RichTextContent content={currentQuestion.question.question_text} />
              ) : (
                <p className="whitespace-pre-wrap">{currentQuestion.question.question_text}</p>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-between pt-4 border-t">
              <Button
                variant="outline"
                onClick={() => setCurrentIndex(prev => Math.max(0, prev - 1))}
                disabled={currentIndex === 0}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                Previous
              </Button>

              {currentQuestion.submitted ? (
                <Button
                  variant="secondary"
                  onClick={handleStartQuestion}
                >
                  View Answer
                </Button>
              ) : (
                <Button onClick={handleStartQuestion}>
                  Start Question
                </Button>
              )}

              <Button
                variant="outline"
                onClick={() => setCurrentIndex(prev => Math.min(questions.length - 1, prev + 1))}
                disabled={currentIndex === questions.length - 1}
              >
                Next
                <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Completion Status */}
        {completedCount === questions.length && (
          <Card className="bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800">
            <CardContent className="py-6 text-center">
              <CheckCircle2 className="h-12 w-12 mx-auto mb-4 text-green-500" />
              <h3 className="text-lg font-semibold text-green-700 dark:text-green-300">
                Homework Complete!
              </h3>
              <p className="text-green-600 dark:text-green-400 text-sm">
                You've completed all questions in this assignment.
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};
