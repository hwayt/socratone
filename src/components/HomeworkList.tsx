import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ClipboardList, Calendar, Clock, CheckCircle2, AlertTriangle, Play } from "lucide-react";
import { format, isPast, formatDistanceToNow } from "date-fns";

interface HomeworkListProps {
  courseId: string;
}

interface Homework {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  available_from: string;
  question_count: number;
  completed_count: number;
  late_count: number;
}

export const HomeworkList = ({ courseId }: HomeworkListProps) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [homework, setHomework] = useState<Homework[]>([]);

  useEffect(() => {
    loadHomework();
  }, [courseId]);

  const loadHomework = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Get active homework for this course
      const { data: homeworkData } = await supabase
        .from("homework_assignments")
        .select("id, title, description, due_date, available_from")
        .eq("course_id", courseId)
        .eq("is_active", true)
        .lte("available_from", new Date().toISOString())
        .order("due_date", { ascending: true, nullsFirst: false });

      // Get question counts and submission progress for each homework
      const homeworkWithProgress = await Promise.all(
        (homeworkData || []).map(async (hw) => {
          const { count: questionCount } = await supabase
            .from("homework_questions")
            .select("*", { count: "exact", head: true })
            .eq("homework_id", hw.id);

          const { data: submissions } = await supabase
            .from("homework_submissions")
            .select("is_late, submitted_at")
            .eq("homework_id", hw.id)
            .eq("user_id", user.id)
            .not("submitted_at", "is", null);

          const completedCount = submissions?.length || 0;
          const lateCount = submissions?.filter(s => s.is_late).length || 0;

          return {
            ...hw,
            question_count: questionCount || 0,
            completed_count: completedCount,
            late_count: lateCount
          };
        })
      );

      setHomework(homeworkWithProgress);
    } catch (error) {
      console.error("Error loading homework:", error);
    } finally {
      setLoading(false);
    }
  };

  const getStatus = (hw: Homework) => {
    if (hw.completed_count === hw.question_count && hw.question_count > 0) {
      return "completed";
    }
    if (hw.completed_count > 0) {
      return "in_progress";
    }
    if (hw.due_date && isPast(new Date(hw.due_date))) {
      return "overdue";
    }
    return "not_started";
  };

  const getStatusBadge = (status: string, lateCount: number) => {
    switch (status) {
      case "completed":
        return (
          <Badge className="bg-green-500 hover:bg-green-600">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Completed {lateCount > 0 && `(${lateCount} late)`}
          </Badge>
        );
      case "in_progress":
        return (
          <Badge variant="secondary">
            <Clock className="h-3 w-3 mr-1" />
            In Progress
          </Badge>
        );
      case "overdue":
        return (
          <Badge variant="destructive">
            <AlertTriangle className="h-3 w-3 mr-1" />
            Overdue
          </Badge>
        );
      default:
        return <Badge variant="outline">Not Started</Badge>;
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="flex items-center justify-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (homework.length === 0) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center text-muted-foreground">
            <ClipboardList className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No homework assignments available</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5" />
          Homework
        </CardTitle>
        <CardDescription>Complete your assigned homework</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {homework.map((hw) => {
          const status = getStatus(hw);
          const progress = hw.question_count > 0 
            ? Math.round((hw.completed_count / hw.question_count) * 100) 
            : 0;

          return (
            <Card key={hw.id} className="overflow-hidden">
              <div className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-semibold truncate">{hw.title}</h3>
                      {getStatusBadge(status, hw.late_count)}
                    </div>
                    {hw.description && (
                      <p className="text-sm text-muted-foreground mb-2 line-clamp-2">
                        {hw.description}
                      </p>
                    )}
                    <div className="flex items-center gap-4 text-sm text-muted-foreground">
                      <span>{hw.question_count} questions</span>
                      {hw.due_date && (
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {isPast(new Date(hw.due_date)) ? (
                            <span className="text-destructive">
                              Due {formatDistanceToNow(new Date(hw.due_date), { addSuffix: true })}
                            </span>
                          ) : (
                            <span>
                              Due {format(new Date(hw.due_date), "MMM d, HH:mm")}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                  <Button
                    onClick={() => navigate(`/courses/${courseId}/homework/${hw.id}`)}
                    disabled={status === "completed" || hw.question_count === 0}
                    variant={status === "completed" ? "secondary" : "default"}
                  >
                    {status === "completed" ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 mr-2" />
                        Done
                      </>
                    ) : status === "in_progress" ? (
                      <>
                        <Play className="h-4 w-4 mr-2" />
                        Continue
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4 mr-2" />
                        Start
                      </>
                    )}
                  </Button>
                </div>
                
                {/* Progress bar */}
                <div className="mt-4 space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Progress</span>
                    <span className="font-medium">{hw.completed_count} / {hw.question_count}</span>
                  </div>
                  <Progress value={progress} className="h-2" />
                </div>
              </div>
            </Card>
          );
        })}
      </CardContent>
    </Card>
  );
};
