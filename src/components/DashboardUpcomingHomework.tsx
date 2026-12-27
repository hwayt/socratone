import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { CalendarClock, AlertCircle, CheckCircle2 } from "lucide-react";
import { format, formatDistanceToNow, isPast, isWithinInterval, addDays } from "date-fns";

interface HomeworkAssignment {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  available_from: string;
  course_id: string;
  course_title: string;
  total_questions: number;
  submitted_questions: number;
}

interface UpcomingHomeworkProps {
  userId: string;
  enrolledCourseIds: string[];
}

export const DashboardUpcomingHomework = ({ userId, enrolledCourseIds }: UpcomingHomeworkProps) => {
  const [homework, setHomework] = useState<HomeworkAssignment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadHomework = async () => {
      if (enrolledCourseIds.length === 0) {
        setLoading(false);
        return;
      }

      try {
        // Get active homework assignments for enrolled courses
        const { data: assignments } = await supabase
          .from("homework_assignments")
          .select(`
            id,
            title,
            description,
            due_date,
            available_from,
            course_id,
            courses!inner(title)
          `)
          .in("course_id", enrolledCourseIds)
          .eq("is_active", true)
          .lte("available_from", new Date().toISOString())
          .order("due_date", { ascending: true, nullsFirst: false });

        if (!assignments || assignments.length === 0) {
          setHomework([]);
          setLoading(false);
          return;
        }

        // Get question counts and submission status for each assignment
        const homeworkWithProgress = await Promise.all(
          assignments.map(async (assignment) => {
            // Get total questions
            const { count: totalQuestions } = await supabase
              .from("homework_questions")
              .select("*", { count: "exact", head: true })
              .eq("homework_id", assignment.id);

            // Get submitted questions for this user
            const { count: submittedQuestions } = await supabase
              .from("homework_submissions")
              .select("*", { count: "exact", head: true })
              .eq("homework_id", assignment.id)
              .eq("user_id", userId)
              .not("submitted_at", "is", null);

            return {
              id: assignment.id,
              title: assignment.title,
              description: assignment.description,
              due_date: assignment.due_date,
              available_from: assignment.available_from,
              course_id: assignment.course_id,
              course_title: (assignment.courses as any).title,
              total_questions: totalQuestions || 0,
              submitted_questions: submittedQuestions || 0,
            };
          })
        );

        // Filter to show only incomplete or recently due homework
        const relevantHomework = homeworkWithProgress.filter(hw => {
          const isComplete = hw.submitted_questions >= hw.total_questions;
          if (!hw.due_date) return !isComplete;
          
          const dueDate = new Date(hw.due_date);
          const now = new Date();
          
          // Show if not complete, or if completed and due within last 3 days
          if (!isComplete) return true;
          return isWithinInterval(dueDate, { start: addDays(now, -3), end: now });
        });

        setHomework(relevantHomework.slice(0, 5)); // Show max 5
      } catch (error) {
        console.error("Error loading homework:", error);
      } finally {
        setLoading(false);
      }
    };

    loadHomework();
  }, [userId, enrolledCourseIds]);

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5" />
            Upcoming Homework
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[...Array(2)].map((_, i) => (
              <div key={i} className="animate-pulse flex items-center justify-between p-3 border rounded-lg">
                <div className="space-y-2">
                  <div className="h-4 bg-muted rounded w-32"></div>
                  <div className="h-3 bg-muted rounded w-24"></div>
                </div>
                <div className="h-8 bg-muted rounded w-20"></div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (homework.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5" />
            Upcoming Homework
          </CardTitle>
          <CardDescription>No homework assignments at the moment</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground text-center py-4">
            You're all caught up! 🎉
          </p>
        </CardContent>
      </Card>
    );
  }

  const getStatusBadge = (hw: HomeworkAssignment) => {
    const isComplete = hw.submitted_questions >= hw.total_questions;
    
    if (isComplete) {
      return <Badge variant="default" className="bg-green-500"><CheckCircle2 className="h-3 w-3 mr-1" /> Complete</Badge>;
    }
    
    if (hw.due_date && isPast(new Date(hw.due_date))) {
      return <Badge variant="destructive"><AlertCircle className="h-3 w-3 mr-1" /> Overdue</Badge>;
    }
    
    if (hw.due_date) {
      const dueDate = new Date(hw.due_date);
      const now = new Date();
      const hoursUntilDue = (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60);
      
      if (hoursUntilDue < 24) {
        return <Badge variant="destructive">Due soon</Badge>;
      }
      if (hoursUntilDue < 72) {
        return <Badge variant="secondary" className="bg-amber-100 text-amber-800">Due in {Math.ceil(hoursUntilDue / 24)} days</Badge>;
      }
    }
    
    return <Badge variant="outline">In progress</Badge>;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5" />
          Upcoming Homework
        </CardTitle>
        <CardDescription>Your pending assignments</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {homework.map((hw) => (
            <div 
              key={hw.id} 
              className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors"
            >
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium truncate">{hw.title}</span>
                  {getStatusBadge(hw)}
                </div>
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                  <span className="truncate">{hw.course_title}</span>
                  <span>•</span>
                  <span>{hw.submitted_questions}/{hw.total_questions} completed</span>
                  {hw.due_date && (
                    <>
                      <span>•</span>
                      <span>
                        {isPast(new Date(hw.due_date)) 
                          ? `Was due ${formatDistanceToNow(new Date(hw.due_date))} ago`
                          : `Due ${formatDistanceToNow(new Date(hw.due_date), { addSuffix: true })}`
                        }
                      </span>
                    </>
                  )}
                </div>
              </div>
              <Button size="sm" variant="outline" asChild>
                <Link to={`/courses/${hw.course_id}/homework/${hw.id}`}>
                  View
                </Link>
              </Button>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};
