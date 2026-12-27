import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { MessageSquare, Flag, CheckCircle } from "lucide-react";
import { StarRating } from "@/components/StarRating";

interface CourseStudentFeedbackProps {
  courseId: string;
}

interface StudentFeedback {
  id: string;
  confidence: number | null;
  difficulty: number | null;
  question_quality: number | null;
  improvement_feedback: string | null;
  experience_text: string | null;
  ai_feedback_comments: string | null;
  admin_priority: boolean;
  admin_completed: boolean;
  created_at: string;
  attempts?: {
    id: string;
    question_id: string;
    questions?: {
      id: string;
      title: string;
      topic_id: string;
      topics?: { name: string };
    };
    profiles?: { name: string; email: string };
  };
}

export const CourseStudentFeedback = ({ courseId }: CourseStudentFeedbackProps) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<StudentFeedback[]>([]);
  const [filter, setFilter] = useState<'all' | 'unmarked' | 'priority' | 'completed'>('all');

  useEffect(() => {
    loadFeedback();
  }, [courseId]);

  const loadFeedback = async () => {
    setLoading(true);
    try {
      // Load topics for this course
      const { data: topicsData } = await supabase
        .from("topics")
        .select("id")
        .eq("course_id", courseId);

      const topicIds = topicsData?.map(t => t.id) || [];

      if (topicIds.length === 0) {
        setFeedback([]);
        setLoading(false);
        return;
      }

      // Load questions for these topics
      const { data: questionsData } = await supabase
        .from("questions")
        .select("id")
        .in("topic_id", topicIds);

      const questionIds = questionsData?.map(q => q.id) || [];

      if (questionIds.length === 0) {
        setFeedback([]);
        setLoading(false);
        return;
      }

      // Load ratings with written feedback
      const { data: ratingsData } = await supabase
        .from("ratings")
        .select(`
          id,
          confidence,
          difficulty,
          question_quality,
          improvement_feedback,
          experience_text,
          ai_feedback_comments,
          admin_priority,
          admin_completed,
          created_at,
          attempts!inner (
            id,
            question_id,
            questions!inner (
              id,
              title,
              topic_id,
              topics (name)
            ),
            profiles (name, email)
          )
        `)
        .in("attempts.question_id", questionIds)
        .or("improvement_feedback.neq.,experience_text.neq.,ai_feedback_comments.neq.")
        .order("created_at", { ascending: false });

      setFeedback((ratingsData as any) || []);
    } catch (error) {
      console.error("Error loading feedback:", error);
      toast.error("Failed to load feedback");
    } finally {
      setLoading(false);
    }
  };

  const handleTogglePriority = async (id: string, currentPriority: boolean) => {
    try {
      const { error } = await supabase
        .from("ratings")
        .update({ admin_priority: !currentPriority })
        .eq("id", id);

      if (error) throw error;
      toast.success(currentPriority ? "Priority removed" : "Marked as priority");
      loadFeedback();
    } catch (error) {
      console.error("Error updating priority:", error);
      toast.error("Failed to update priority");
    }
  };

  const handleToggleCompleted = async (id: string, currentCompleted: boolean) => {
    try {
      const { error } = await supabase
        .from("ratings")
        .update({ admin_completed: !currentCompleted })
        .eq("id", id);

      if (error) throw error;
      toast.success(currentCompleted ? "Marked as incomplete" : "Marked as completed");
      loadFeedback();
    } catch (error) {
      console.error("Error updating completed status:", error);
      toast.error("Failed to update status");
    }
  };

  const filteredFeedback = feedback.filter((f) => {
    if (filter === "all") return true;
    if (filter === "unmarked") return !f.admin_priority && !f.admin_completed;
    if (filter === "priority") return f.admin_priority;
    if (filter === "completed") return f.admin_completed;
    return true;
  });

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

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5" />
          Student Feedback
          {feedback.filter(f => !f.admin_completed).length > 0 && (
            <Badge variant="default" className="ml-2">
              {feedback.filter(f => !f.admin_completed).length} unreviewed
            </Badge>
          )}
        </CardTitle>
        <CardDescription>View written feedback from students on course questions</CardDescription>
      </CardHeader>
      <CardContent>
        {/* Filter buttons */}
        <div className="flex gap-2 mb-6 flex-wrap">
          <Button
            variant={filter === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("all")}
          >
            All ({feedback.length})
          </Button>
          <Button
            variant={filter === "unmarked" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("unmarked")}
          >
            Unmarked ({feedback.filter(f => !f.admin_priority && !f.admin_completed).length})
          </Button>
          <Button
            variant={filter === "priority" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("priority")}
          >
            Priority ({feedback.filter(f => f.admin_priority).length})
          </Button>
          <Button
            variant={filter === "completed" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("completed")}
          >
            Completed ({feedback.filter(f => f.admin_completed).length})
          </Button>
        </div>

        {filteredFeedback.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No student feedback available
          </div>
        ) : (
          <div className="space-y-4">
            {filteredFeedback.map((item) => (
              <Card
                key={item.id}
                className={`border-2 ${item.admin_priority ? "border-orange-500" : ""} ${item.admin_completed ? "opacity-60" : ""}`}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <CardTitle className="text-base">
                          {item.attempts?.questions?.title || "Unknown Question"}
                        </CardTitle>
                        {item.admin_priority && (
                          <Badge variant="destructive" className="text-xs">
                            Priority
                          </Badge>
                        )}
                        {item.admin_completed && (
                          <Badge variant="secondary" className="text-xs">
                            ✓ Completed
                          </Badge>
                        )}
                      </div>
                      <CardDescription>
                        {item.attempts?.profiles?.name || "Anonymous"} •{" "}
                        {item.attempts?.questions?.topics?.name} •{" "}
                        {new Date(item.created_at).toLocaleDateString()}
                      </CardDescription>
                    </div>
                    <div className="flex flex-col gap-2">
                      <div className="flex gap-2 flex-wrap">
                        {item.difficulty && (
                          <Badge variant="secondary" className="text-xs">
                            Difficulty: {item.difficulty}/5
                          </Badge>
                        )}
                        {item.question_quality && (
                          <Badge variant="secondary" className="text-xs">
                            Quality: {item.question_quality}/5
                          </Badge>
                        )}
                        {item.confidence && (
                          <Badge variant="secondary" className="text-xs">
                            Confidence: {item.confidence}/5
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {item.experience_text && (
                    <div>
                      <p className="text-xs font-medium text-muted-foreground mb-1">Experience:</p>
                      <p className="text-sm bg-muted/50 p-3 rounded-md">{item.experience_text}</p>
                    </div>
                  )}
                  {item.improvement_feedback && (
                    <div>
                      <p className="text-xs font-medium text-muted-foreground mb-1">
                        Improvement Suggestions:
                      </p>
                      <p className="text-sm bg-muted/50 p-3 rounded-md">{item.improvement_feedback}</p>
                    </div>
                  )}
                  {item.ai_feedback_comments && (
                    <div>
                      <p className="text-xs font-medium text-muted-foreground mb-1">
                        AI Feedback Comments:
                      </p>
                      <p className="text-sm bg-muted/50 p-3 rounded-md">{item.ai_feedback_comments}</p>
                    </div>
                  )}
                  <div className="flex gap-2 pt-2">
                    <Button
                      size="sm"
                      variant={item.admin_priority ? "destructive" : "outline"}
                      onClick={() => handleTogglePriority(item.id, item.admin_priority)}
                    >
                      <Flag className="h-3 w-3 mr-1" />
                      {item.admin_priority ? "Remove Priority" : "Mark Priority"}
                    </Button>
                    <Button
                      size="sm"
                      variant={item.admin_completed ? "secondary" : "outline"}
                      onClick={() => handleToggleCompleted(item.id, item.admin_completed)}
                    >
                      <CheckCircle className="h-3 w-3 mr-1" />
                      {item.admin_completed ? "Mark Incomplete" : "Mark Complete"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const topicId = item.attempts?.questions?.topic_id;
                        const questionId = item.attempts?.question_id;
                        if (topicId && questionId) {
                          navigate(`/practice/${topicId}?question=${questionId}`);
                        }
                      }}
                    >
                      View Question
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
