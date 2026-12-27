import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CheckCircle2, Clock, AlertCircle, User, MessageSquare, ChevronDown, ChevronRight } from "lucide-react";
import { format } from "date-fns";
import { ContentRenderer } from "./ContentRenderer";

interface HomeworkSubmissionStatsProps {
  homeworkId: string;
  onClose: () => void;
}

interface SubmissionDetail {
  question_id: string;
  question_title: string;
  attempt_id: string | null;
  submitted_at: string | null;
  is_late: boolean;
  ai_feedback: string | null;
  user_feedback: string | null;
  difficulty: number | null;
  confidence: number | null;
  duration_seconds: number | null;
}

interface StudentProgress {
  user_id: string;
  user_name: string;
  user_email: string;
  completed: number;
  total: number;
  late_count: number;
  last_submission: string | null;
  submissions: SubmissionDetail[];
}

interface HomeworkInfo {
  title: string;
  due_date: string | null;
  question_count: number;
}

export const HomeworkSubmissionStats = ({ homeworkId }: HomeworkSubmissionStatsProps) => {
  const [loading, setLoading] = useState(true);
  const [homeworkInfo, setHomeworkInfo] = useState<HomeworkInfo | null>(null);
  const [studentProgress, setStudentProgress] = useState<StudentProgress[]>([]);
  const [expandedStudents, setExpandedStudents] = useState<Set<string>>(new Set());
  const [selectedFeedback, setSelectedFeedback] = useState<SubmissionDetail | null>(null);

  useEffect(() => {
    loadStats();
  }, [homeworkId]);

  const loadStats = async () => {
    try {
      // Get homework info
      const { data: homework } = await supabase
        .from("homework_assignments")
        .select("title, due_date, course_id")
        .eq("id", homeworkId)
        .single();

      if (!homework) return;

      // Get homework questions with question details
      const { data: homeworkQuestions } = await supabase
        .from("homework_questions")
        .select("question_id, display_order, questions(id, title)")
        .eq("homework_id", homeworkId)
        .order("display_order");

      const questionCount = homeworkQuestions?.length || 0;

      setHomeworkInfo({
        title: homework.title,
        due_date: homework.due_date,
        question_count: questionCount
      });

      // Get enrolled students
      const { data: enrollments } = await supabase
        .from("course_enrollments")
        .select("user_id, profiles(id, name, email)")
        .eq("course_id", homework.course_id)
        .eq("status", "active");

      // Get all submissions with attempt details for this homework
      const { data: submissions } = await supabase
        .from("homework_submissions")
        .select(`
          user_id, 
          question_id,
          attempt_id,
          is_late, 
          submitted_at,
          attempts(id, ai_feedback, user_feedback, duration_seconds, ratings(difficulty, confidence))
        `)
        .eq("homework_id", homeworkId);

      // Calculate progress for each student
      const progress: StudentProgress[] = (enrollments || []).map((enrollment) => {
        const profile = enrollment.profiles as unknown as { id: string; name: string; email: string };
        const userSubmissions = (submissions || []).filter(s => s.user_id === enrollment.user_id);
        const completedSubmissions = userSubmissions.filter(s => s.submitted_at);
        const lateSubmissions = completedSubmissions.filter(s => s.is_late);
        const lastSubmission = completedSubmissions.length > 0
          ? completedSubmissions.reduce((latest, s) => 
              !latest || new Date(s.submitted_at!) > new Date(latest) ? s.submitted_at : latest, 
              null as string | null
            )
          : null;

        // Build submission details for each question
        const submissionDetails: SubmissionDetail[] = (homeworkQuestions || []).map(hq => {
          const question = hq.questions as unknown as { id: string; title: string };
          const submission = userSubmissions.find(s => s.question_id === hq.question_id);
          const attempt = submission?.attempts as unknown as { 
            id: string; 
            ai_feedback: string | null; 
            user_feedback: string | null;
            duration_seconds: number | null;
            ratings: { difficulty: number; confidence: number }[] | { difficulty: number; confidence: number } | null;
          } | null;
          // ratings is one-to-one with attempts, so PostgREST returns an object, not an array
          const rating = Array.isArray(attempt?.ratings) ? attempt?.ratings[0] : attempt?.ratings ?? undefined;

          return {
            question_id: hq.question_id,
            question_title: question?.title || "Unknown Question",
            attempt_id: submission?.attempt_id || null,
            submitted_at: submission?.submitted_at || null,
            is_late: submission?.is_late || false,
            ai_feedback: attempt?.ai_feedback || null,
            user_feedback: attempt?.user_feedback || null,
            difficulty: rating?.difficulty || null,
            confidence: rating?.confidence || null,
            duration_seconds: attempt?.duration_seconds || null
          };
        });

        return {
          user_id: enrollment.user_id,
          user_name: profile?.name || "Unknown",
          user_email: profile?.email || "",
          completed: completedSubmissions.length,
          total: questionCount,
          late_count: lateSubmissions.length,
          last_submission: lastSubmission,
          submissions: submissionDetails
        };
      });

      // Sort by completion (descending)
      progress.sort((a, b) => (b.completed / b.total) - (a.completed / a.total));

      setStudentProgress(progress);
    } catch (error) {
      console.error("Error loading stats:", error);
    } finally {
      setLoading(false);
    }
  };

  const toggleExpanded = (userId: string) => {
    setExpandedStudents(prev => {
      const next = new Set(prev);
      if (next.has(userId)) {
        next.delete(userId);
      } else {
        next.add(userId);
      }
      return next;
    });
  };

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return "-";
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!homeworkInfo) {
    return <div className="text-center py-8 text-muted-foreground">Homework not found</div>;
  }

  const completedCount = studentProgress.filter(s => s.completed === s.total && s.total > 0).length;
  const inProgressCount = studentProgress.filter(s => s.completed > 0 && s.completed < s.total).length;
  const notStartedCount = studentProgress.filter(s => s.completed === 0).length;

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-8 w-8 text-green-500" />
              <div>
                <p className="text-2xl font-bold">{completedCount}</p>
                <p className="text-sm text-muted-foreground">Completed</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <Clock className="h-8 w-8 text-yellow-500" />
              <div>
                <p className="text-2xl font-bold">{inProgressCount}</p>
                <p className="text-sm text-muted-foreground">In Progress</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-8 w-8 text-muted-foreground" />
              <div>
                <p className="text-2xl font-bold">{notStartedCount}</p>
                <p className="text-sm text-muted-foreground">Not Started</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Student Progress Table */}
      <div className="border rounded-lg">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8"></TableHead>
              <TableHead>Student</TableHead>
              <TableHead>Progress</TableHead>
              <TableHead>Late</TableHead>
              <TableHead>Last Activity</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {studentProgress.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                  No enrolled students
                </TableCell>
              </TableRow>
            ) : (
              studentProgress.map((student) => (
                <>
                  <TableRow 
                    key={student.user_id} 
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => toggleExpanded(student.user_id)}
                  >
                    <TableCell className="w-8">
                      {expandedStudents.has(student.user_id) ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <User className="h-4 w-4 text-muted-foreground" />
                        <div>
                          <p className="font-medium">{student.user_name}</p>
                          <p className="text-xs text-muted-foreground">{student.user_email}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span>{student.completed} / {student.total}</span>
                          <span className="text-muted-foreground">
                            {student.total > 0 ? Math.round((student.completed / student.total) * 100) : 0}%
                          </span>
                        </div>
                        <Progress 
                          value={student.total > 0 ? (student.completed / student.total) * 100 : 0} 
                          className="h-2"
                        />
                      </div>
                    </TableCell>
                    <TableCell>
                      {student.late_count > 0 ? (
                        <Badge variant="destructive">{student.late_count} late</Badge>
                      ) : (
                        <Badge variant="secondary">On time</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {student.last_submission ? (
                        <span className="text-sm text-muted-foreground">
                          {format(new Date(student.last_submission), "MMM d, HH:mm")}
                        </span>
                      ) : (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </TableCell>
                  </TableRow>
                  {/* Expanded submission details */}
                  {expandedStudents.has(student.user_id) && (
                    <TableRow key={`${student.user_id}-details`}>
                      <TableCell colSpan={5} className="bg-muted/30 p-0">
                        <div className="p-4 space-y-2">
                          <p className="text-sm font-medium mb-3">Question Submissions</p>
                          <div className="space-y-2">
                            {student.submissions.map((sub, idx) => (
                              <div 
                                key={sub.question_id}
                                className="flex items-center justify-between p-3 bg-background rounded-lg border"
                              >
                                <div className="flex items-center gap-3">
                                  <span className="text-sm text-muted-foreground w-6">Q{idx + 1}</span>
                                  <div>
                                    <p className="text-sm font-medium">{sub.question_title}</p>
                                    {sub.submitted_at ? (
                                      <p className="text-xs text-muted-foreground">
                                        Submitted {format(new Date(sub.submitted_at), "MMM d, HH:mm")}
                                        {sub.is_late && <span className="text-destructive ml-1">(late)</span>}
                                        {sub.duration_seconds && <span className="ml-2">• {formatDuration(sub.duration_seconds)}</span>}
                                      </p>
                                    ) : (
                                      <p className="text-xs text-muted-foreground">Not submitted</p>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  {sub.difficulty && (
                                    <Badge variant="outline" className="text-xs">
                                      Difficulty: {sub.difficulty}/5
                                    </Badge>
                                  )}
                                  {sub.confidence && (
                                    <Badge variant="outline" className="text-xs">
                                      Confidence: {sub.confidence}/5
                                    </Badge>
                                  )}
                                  {sub.ai_feedback && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedFeedback(sub);
                                      }}
                                    >
                                      <MessageSquare className="h-4 w-4 mr-1" />
                                      View Feedback
                                    </Button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Feedback Dialog */}
      <Dialog open={!!selectedFeedback} onOpenChange={() => setSelectedFeedback(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle>{selectedFeedback?.question_title}</DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[60vh]">
            <div className="space-y-4 pr-4">
              {selectedFeedback?.user_feedback && (
                <div>
                  <p className="text-sm font-medium mb-2">Student's Answer</p>
                  <div className="p-3 bg-muted rounded-lg text-sm">
                    <ContentRenderer text={selectedFeedback.user_feedback} format="plain" />
                  </div>
                </div>
              )}
              {selectedFeedback?.ai_feedback && (
                <div>
                  <p className="text-sm font-medium mb-2">AI Feedback</p>
                  <div className="p-3 bg-primary/5 border border-primary/20 rounded-lg text-sm">
                    <ContentRenderer text={selectedFeedback.ai_feedback} format="plain" />
                  </div>
                </div>
              )}
              <div className="flex gap-4 text-sm text-muted-foreground">
                {selectedFeedback?.difficulty && <span>Difficulty: {selectedFeedback.difficulty}/5</span>}
                {selectedFeedback?.confidence && <span>Confidence: {selectedFeedback.confidence}/5</span>}
                {selectedFeedback?.duration_seconds && <span>Time: {formatDuration(selectedFeedback.duration_seconds)}</span>}
              </div>
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
};
