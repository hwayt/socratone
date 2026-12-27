import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { AlertCircle } from "lucide-react";

interface CourseQuestionReportsProps {
  courseId: string;
}

interface QuestionReport {
  id: string;
  question_id: string;
  user_id: string | null;
  issue_description: string;
  status: string;
  created_at: string;
  resolved_at: string | null;
  admin_notes: string | null;
  questions?: { title: string; topic_id: string };
  profiles?: { name: string; email: string };
}

export const CourseQuestionReports = ({ courseId }: CourseQuestionReportsProps) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [reports, setReports] = useState<QuestionReport[]>([]);

  useEffect(() => {
    loadReports();
  }, [courseId]);

  const loadReports = async () => {
    setLoading(true);
    try {
      // Load topics for this course
      const { data: topicsData } = await supabase
        .from("topics")
        .select("id")
        .eq("course_id", courseId);

      const topicIds = topicsData?.map(t => t.id) || [];

      if (topicIds.length === 0) {
        setReports([]);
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
        setReports([]);
        setLoading(false);
        return;
      }

      // Load reports for these questions
      const { data: reportsData } = await supabase
        .from("question_reports")
        .select("*, questions(title, topic_id), profiles(name, email)")
        .in("question_id", questionIds)
        .order("created_at", { ascending: false });

      setReports((reportsData as QuestionReport[]) || []);
    } catch (error) {
      console.error("Error loading reports:", error);
      toast.error("Failed to load reports");
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (reportId: string, newStatus: string) => {
    try {
      const updates: any = { status: newStatus };
      if (newStatus === "resolved") {
        updates.resolved_at = new Date().toISOString();
      }

      const { error } = await supabase
        .from("question_reports")
        .update(updates)
        .eq("id", reportId);

      if (error) throw error;
      toast.success("Report status updated");
      loadReports();
    } catch (error) {
      console.error("Error updating report:", error);
      toast.error("Failed to update report");
    }
  };

  const handleUpdateNotes = async (reportId: string, notes: string) => {
    try {
      const { error } = await supabase
        .from("question_reports")
        .update({ admin_notes: notes })
        .eq("id", reportId);

      if (error) throw error;
      toast.success("Notes saved");
    } catch (error) {
      console.error("Error saving notes:", error);
      toast.error("Failed to save notes");
    }
  };

  const openReports = reports.filter(r => r.status === "open");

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
          <AlertCircle className="h-5 w-5" />
          Question Reports
          {openReports.length > 0 && (
            <Badge variant="destructive" className="ml-2">
              {openReports.length} open
            </Badge>
          )}
        </CardTitle>
        <CardDescription>View and manage reported issues with course questions</CardDescription>
      </CardHeader>
      <CardContent>
        {reports.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No question reports
          </div>
        ) : (
          <div className="space-y-4">
            {reports.map((report) => (
              <Card
                key={report.id}
                className={`border-2 ${report.status === "open" ? "border-destructive" : ""}`}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <CardTitle className="text-base">
                        {report.questions?.title || "Unknown Question"}
                      </CardTitle>
                      <CardDescription>
                        Reported by {report.profiles?.name || "Anonymous"} •{" "}
                        {new Date(report.created_at).toLocaleDateString()}
                      </CardDescription>
                    </div>
                    <Badge
                      variant={
                        report.status === "open"
                          ? "destructive"
                          : report.status === "in_progress"
                          ? "default"
                          : "secondary"
                      }
                    >
                      {report.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1">Issue:</p>
                    <p className="text-sm bg-muted/50 p-3 rounded-md">{report.issue_description}</p>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1">Admin Notes:</p>
                    <Textarea
                      defaultValue={report.admin_notes || ""}
                      placeholder="Add notes about this report..."
                      className="text-sm"
                      onBlur={(e) => handleUpdateNotes(report.id, e.target.value)}
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <Select
                      value={report.status}
                      onValueChange={(value) => handleUpdateStatus(report.id, value)}
                    >
                      <SelectTrigger className="w-40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="open">Open</SelectItem>
                        <SelectItem value="in_progress">In Progress</SelectItem>
                        <SelectItem value="resolved">Resolved</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const topicId = report.questions?.topic_id;
                        if (topicId) {
                          navigate(`/practice/${topicId}?question=${report.question_id}`);
                        } else {
                          toast.error("Cannot navigate - missing topic information");
                        }
                      }}
                    >
                      View Question
                    </Button>
                  </div>

                  {report.resolved_at && (
                    <p className="text-sm text-muted-foreground">
                      Resolved on: {new Date(report.resolved_at).toLocaleDateString()}
                    </p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
