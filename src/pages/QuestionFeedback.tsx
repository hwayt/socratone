import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useBackFallback } from "@/hooks/useGoBack";
import { supabase } from "@/integrations/supabase/client";
import { getQuestionFeedbackSummary } from "@/lib/questionAccess";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Star, Clock, Users, TrendingUp, MessageSquare, Flag, AlertCircle } from "lucide-react";
import { toast } from "sonner";

interface FeedbackSummary {
  question_id: string;
  title: string;
  creator_id: string;
  total_ratings: number;
  avg_difficulty: number;
  avg_quality: number;
  avg_confidence: number;
  avg_duration_seconds: number;
  improvement_suggestions: string[];
  student_experiences: string[];
}

interface QuestionReport {
  id: string;
  question_id: string;
  issue_description: string;
  status: string;
  created_at: string;
  profiles?: { name: string; email: string };
}

const QuestionFeedback = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [feedbackData, setFeedbackData] = useState<FeedbackSummary[]>([]);
  const [reports, setReports] = useState<Record<string, QuestionReport[]>>({});
  const [isAdmin, setIsAdmin] = useState(false);
  useBackFallback(isAdmin ? "/admin" : "/dashboard");
  const [userId, setUserId] = useState<string>("");

  useEffect(() => {
    checkAuthAndLoadData();
  }, []);

  const checkAuthAndLoadData = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate("/auth");
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate("/auth");
        return;
      }

      setUserId(user.id);

      // Check if user is admin using the is_admin function
      const { data: adminCheck } = await (supabase as any).rpc('is_admin', { user_id: user.id });
      const userIsAdmin = adminCheck === true;

      // Check if user has any course admin/creator roles
      const { data: courseRoles } = await supabase
        .from('course_members')
        .select('role')
        .eq('user_id', user.id)
        .in('role', ['course_admin', 'creator']);
      
      const hasCourseAdminRole = (courseRoles && courseRoles.length > 0);

      setIsAdmin(userIsAdmin);

      if (!userIsAdmin && !hasCourseAdminRole) {
        toast.error("You don't have permission to view this page");
        navigate("/dashboard");
        return;
      }

      await loadFeedbackData(user.id, userIsAdmin);
    } catch (error) {
      console.error("Error checking auth:", error);
      toast.error("Failed to load page");
      navigate("/dashboard");
    }
  };

  const loadFeedbackData = async (currentUserId: string, currentIsAdmin: boolean) => {
    try {
      // Per-question averages come from the database. Creators get their own questions; admins get all.
      const transformed: FeedbackSummary[] = await getQuestionFeedbackSummary();

      setFeedbackData(transformed);
      
      // Load reports for these questions
      await loadReports(transformed.map(q => q.question_id), currentUserId, currentIsAdmin);
    } catch (error) {
      console.error("Error loading feedback:", error);
      toast.error("Failed to load feedback data");
    } finally {
      setLoading(false);
    }
  };

  const loadReports = async (questionIds: string[], currentUserId: string, currentIsAdmin: boolean) => {
    try {
      let query = supabase
        .from('question_reports')
        .select('*, profiles(name, email)')
        .in('question_id', questionIds);

      const { data, error } = await query;

      if (error) throw error;

      // Group reports by question_id
      const reportsByQuestion: Record<string, QuestionReport[]> = {};
      (data || []).forEach((report: any) => {
        if (!reportsByQuestion[report.question_id]) {
          reportsByQuestion[report.question_id] = [];
        }
        reportsByQuestion[report.question_id].push(report);
      });

      setReports(reportsByQuestion);
    } catch (error) {
      console.error("Error loading reports:", error);
    }
  };

  const formatDuration = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds}s`;
  };

  const renderStars = (rating: number) => {
    return (
      <div className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={`h-4 w-4 ${
              star <= rating
                ? "fill-primary text-primary"
                : "fill-muted text-muted-foreground"
            }`}
          />
        ))}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading feedback data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-10">
        <div className="container mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4 pl-24">
              <div>
                <h1 className="text-lg font-bold">Question Feedback & Analytics</h1>
                <p className="text-sm text-muted-foreground">
                  {isAdmin ? "All questions" : "Your questions"}
                </p>
              </div>
            </div>
            <Badge variant="secondary">
              {feedbackData.length} Question{feedbackData.length !== 1 ? "s" : ""}
            </Badge>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6">
        {feedbackData.length === 0 ? (
          <Card>
            <CardContent className="pt-6">
              <div className="text-center py-12">
                <MessageSquare className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="text-lg font-semibold mb-2">No Feedback Yet</h3>
                <p className="text-muted-foreground">
                  Questions will appear here once students complete them and submit feedback.
                </p>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {feedbackData.map((question) => (
              <Card key={question.question_id}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <CardTitle className="text-xl mb-2">{question.title}</CardTitle>
                      <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <Users className="h-4 w-4" />
                          {question.total_ratings} attempt{question.total_ratings !== 1 ? "s" : ""}
                        </div>
                        <div className="flex items-center gap-1">
                          <Clock className="h-4 w-4" />
                          Avg: {formatDuration(question.avg_duration_seconds)}
                        </div>
                      </div>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-6">
                  {/* Metrics Grid */}
                  <div className="grid md:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <div className="text-sm font-medium text-muted-foreground">
                        Difficulty Rating
                      </div>
                      <div className="flex items-center gap-2">
                        {renderStars(Math.round(question.avg_difficulty))}
                        <span className="text-lg font-semibold">
                          {question.avg_difficulty?.toFixed(1) || "N/A"}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-sm font-medium text-muted-foreground">
                        Question Quality
                      </div>
                      <div className="flex items-center gap-2">
                        {renderStars(Math.round(question.avg_quality))}
                        <span className="text-lg font-semibold">
                          {question.avg_quality?.toFixed(1) || "N/A"}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-sm font-medium text-muted-foreground">
                        Student Confidence
                      </div>
                      <div className="flex items-center gap-2">
                        {renderStars(Math.round(question.avg_confidence || 0))}
                        <span className="text-lg font-semibold">
                          {question.avg_confidence?.toFixed(1) || "N/A"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Improvement Suggestions */}
                  {question.improvement_suggestions && question.improvement_suggestions.length > 0 && (
                    <>
                      <Separator />
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <TrendingUp className="h-5 w-5 text-primary" />
                          <h4 className="font-semibold">Improvement Suggestions</h4>
                          <Badge variant="secondary">{question.improvement_suggestions.length}</Badge>
                        </div>
                        <div className="space-y-2">
                          {question.improvement_suggestions.map((suggestion, idx) => (
                            <Card key={idx} className="bg-muted/50">
                              <CardContent className="pt-4">
                                <p className="text-sm">{suggestion}</p>
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Student Experiences */}
                  {question.student_experiences && question.student_experiences.length > 0 && (
                    <>
                      <Separator />
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <MessageSquare className="h-5 w-5 text-primary" />
                          <h4 className="font-semibold">Student Experiences</h4>
                          <Badge variant="secondary">{question.student_experiences.length}</Badge>
                        </div>
                        <div className="space-y-2">
                          {question.student_experiences.map((experience, idx) => (
                            <Card key={idx} className="bg-muted/50">
                              <CardContent className="pt-4">
                                <p className="text-sm">{experience}</p>
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Issue Reports */}
                  {reports[question.question_id] && reports[question.question_id].length > 0 && (
                    <>
                      <Separator />
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <Flag className="h-5 w-5 text-primary" />
                          <h4 className="font-semibold">Reported Issues</h4>
                          <Badge variant="secondary">{reports[question.question_id].length}</Badge>
                        </div>
                        <div className="space-y-2">
                          {reports[question.question_id].map((report) => (
                            <Card key={report.id} className="bg-muted/50 border-amber-200">
                              <CardContent className="pt-4 space-y-2">
                                <div className="flex items-start justify-between">
                                  <div className="flex-1">
                                    <p className="text-sm whitespace-pre-wrap">{report.issue_description}</p>
                                  </div>
                                  <Badge
                                    variant={
                                      report.status === "resolved"
                                        ? "default"
                                        : report.status === "in_progress"
                                        ? "secondary"
                                        : "destructive"
                                    }
                                    className="ml-2"
                                  >
                                    {report.status}
                                  </Badge>
                                </div>
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                  <span>
                                    Reported by: {report.profiles?.name || "Anonymous"}
                                  </span>
                                  <span>•</span>
                                  <span>{new Date(report.created_at).toLocaleDateString()}</span>
                                </div>
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default QuestionFeedback;
