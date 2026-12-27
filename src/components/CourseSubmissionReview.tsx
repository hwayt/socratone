import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Check, X, FileCheck } from "lucide-react";
import { ContentRenderer } from "@/components/ContentRenderer";
import { validateParts, formatValidationErrors } from "@/utils/multipartValidation";

interface CourseSubmissionReviewProps {
  courseId: string;
}

interface Submission {
  id: string;
  title: string;
  status: string;
  created_at: string;
  creator_id: string;
  question_text: string;
  model_answer: string;
  question_format: "plain" | "latex";
  answer_format: "plain" | "latex";
  hints: any;
  difficulty_hint?: number;
  topic_id: string;
  topics?: { name: string };
  profiles?: { name: string; email: string };
  isMultipart?: boolean;
  parts?: Submission[];
  submission_group_id?: string;
  part_number?: number;
}

export const CourseSubmissionReview = ({ courseId }: CourseSubmissionReviewProps) => {
  const [loading, setLoading] = useState(true);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [rejectingSubmission, setRejectingSubmission] = useState<Submission | null>(null);
  const [rejectionFeedback, setRejectionFeedback] = useState("");
  const [topicIds, setTopicIds] = useState<string[]>([]);

  useEffect(() => {
    loadData();
  }, [courseId]);

  const loadData = async () => {
    setLoading(true);
    try {
      // Load topics for this course
      const { data: topicsData } = await supabase
        .from("topics")
        .select("id")
        .eq("course_id", courseId);

      const ids = topicsData?.map(t => t.id) || [];
      setTopicIds(ids);

      if (ids.length === 0) {
        setSubmissions([]);
        setLoading(false);
        return;
      }

      // Load submissions for these topics
      const { data } = await supabase
        .from("creator_submissions")
        .select("*, profiles(name, email), topics(name)")
        .in("topic_id", ids)
        .order("created_at", { ascending: false });

      // Group multipart submissions
      const groupedSubmissions = new Map<string, any[]>();
      const standaloneSubmissions: any[] = [];

      data?.forEach((submission: any) => {
        if (submission.submission_group_id) {
          if (!groupedSubmissions.has(submission.submission_group_id)) {
            groupedSubmissions.set(submission.submission_group_id, []);
          }
          groupedSubmissions.get(submission.submission_group_id)!.push(submission);
        } else {
          standaloneSubmissions.push(submission);
        }
      });

      const displaySubmissions: any[] = [];

      groupedSubmissions.forEach((parts) => {
        parts.sort((a, b) => (a.part_number || 0) - (b.part_number || 0));
        displaySubmissions.push({
          ...parts[0],
          isMultipart: true,
          parts: parts,
        });
      });

      displaySubmissions.push(...standaloneSubmissions);
      displaySubmissions.sort((a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      setSubmissions(displaySubmissions);
    } catch (error) {
      console.error("Error loading submissions:", error);
      toast.error("Failed to load submissions");
    } finally {
      setLoading(false);
    }
  };

  const handleApproveSubmission = async (submission: Submission) => {
    try {
      if (submission.isMultipart && submission.parts) {
        // Validate part numbers before approval
        const partsForValidation = submission.parts.map(p => ({
          partNumber: p.part_number || 1,
          questionText: p.question_text,
          modelAnswer: p.model_answer
        }));
        const validationErrors = validateParts(partsForValidation);
        if (validationErrors.length > 0) {
          toast.error(`Cannot approve: ${formatValidationErrors(validationErrors)}`);
          return;
        }

        // For multipart submissions, create a parent question and child parts
        const { data: parentQuestion, error: parentError } = await supabase
          .from("questions")
          .insert({
            title: submission.title,
            question_text: submission.question_text || "",
            model_answer: "",
            topic_id: submission.topic_id,
            hints: [],
            difficulty_hint: submission.difficulty_hint || 3,
            status: "approved",
            creator_id: submission.creator_id,
          })
          .select("id")
          .single();

        if (parentError) throw parentError;

        // Create child parts
        for (const part of submission.parts) {
          const { error: partError } = await supabase
            .from("questions")
            .insert({
              title: `${submission.title} - Part ${part.part_number}`,
              question_text: part.question_text,
              model_answer: part.model_answer,
              question_format: part.question_format,
              answer_format: part.answer_format,
              topic_id: part.topic_id,
              hints: part.hints || [],
              difficulty_hint: part.difficulty_hint || 3,
              status: "approved",
              creator_id: part.creator_id,
              parent_question_id: parentQuestion.id,
              part_number: part.part_number,
            });

          if (partError) throw partError;

          // Update submission status
          await supabase
            .from("creator_submissions")
            .update({ status: "approved" })
            .eq("id", part.id);
        }
      } else {
        // Single question
        const { error: questionError } = await supabase
          .from("questions")
          .insert({
            title: submission.title,
            question_text: submission.question_text,
            model_answer: submission.model_answer,
            question_format: submission.question_format,
            answer_format: submission.answer_format,
            topic_id: submission.topic_id,
            hints: submission.hints || [],
            difficulty_hint: submission.difficulty_hint || 3,
            status: "approved",
            creator_id: submission.creator_id,
          });

        if (questionError) throw questionError;

        await supabase
          .from("creator_submissions")
          .update({ status: "approved" })
          .eq("id", submission.id);
      }

      toast.success("Submission approved and question created");
      loadData();
    } catch (error) {
      console.error("Error approving submission:", error);
      toast.error("Failed to approve submission");
    }
  };

  const handleRejectSubmission = async () => {
    if (!rejectingSubmission) return;

    try {
      if (rejectingSubmission.isMultipart && rejectingSubmission.parts) {
        for (const part of rejectingSubmission.parts) {
          await supabase
            .from("creator_submissions")
            .update({
              status: "rejected",
              admin_comment: rejectionFeedback,
            })
            .eq("id", part.id);
        }
      } else {
        await supabase
          .from("creator_submissions")
          .update({
            status: "rejected",
            admin_comment: rejectionFeedback,
          })
          .eq("id", rejectingSubmission.id);
      }

      toast.success("Submission rejected with feedback");
      setRejectingSubmission(null);
      setRejectionFeedback("");
      loadData();
    } catch (error) {
      console.error("Error rejecting submission:", error);
      toast.error("Failed to reject submission");
    }
  };

  const pendingSubmissions = submissions.filter(s => s.status === "pending");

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
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileCheck className="h-5 w-5" />
            Submission Review
            {pendingSubmissions.length > 0 && (
              <Badge variant="default" className="ml-2">
                {pendingSubmissions.length} pending
              </Badge>
            )}
          </CardTitle>
          <CardDescription>Review and approve question submissions from creators</CardDescription>
        </CardHeader>
        <CardContent>
          {pendingSubmissions.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No pending submissions to review
            </div>
          ) : (
            <div className="space-y-4">
              {pendingSubmissions.map((submission) => (
                <Card key={submission.id} className="border-2">
                  <CardHeader>
                    <div className="flex justify-between items-start">
                      <div>
                        <CardTitle className="text-lg">{submission.title}</CardTitle>
                        <CardDescription>
                          By {submission.profiles?.name || "Unknown"} ({submission.profiles?.email})
                          • {submission.topics?.name}
                          • {new Date(submission.created_at).toLocaleDateString()}
                        </CardDescription>
                      </div>
                      <div className="flex gap-2">
                        {submission.isMultipart && (
                          <Badge variant="secondary">
                            {submission.parts?.length} parts
                          </Badge>
                        )}
                        <Badge variant="outline">
                          Difficulty: {submission.difficulty_hint || 3}/5
                        </Badge>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                  <div>
                      <h4 className="font-medium mb-2">Question:</h4>
                      <div className="bg-muted/50 p-3 rounded-md">
                        <ContentRenderer
                          text={submission.question_text}
                          format={submission.question_format}
                        />
                      </div>
                    </div>
                    <div>
                      <h4 className="font-medium mb-2">Model Answer:</h4>
                      <div className="bg-muted/50 p-3 rounded-md">
                        <ContentRenderer
                          text={submission.model_answer}
                          format={submission.answer_format}
                        />
                      </div>
                    </div>
                    <div className="flex gap-2 pt-2">
                      <Button
                        onClick={() => handleApproveSubmission(submission)}
                        className="flex items-center gap-1"
                      >
                        <Check className="h-4 w-4" />
                        Approve
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => setRejectingSubmission(submission)}
                        className="flex items-center gap-1"
                      >
                        <X className="h-4 w-4" />
                        Reject
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Rejection Dialog */}
      <Dialog open={!!rejectingSubmission} onOpenChange={() => setRejectingSubmission(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Submission</DialogTitle>
            <DialogDescription>
              Provide feedback to the creator about why this submission was rejected.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={rejectionFeedback}
            onChange={(e) => setRejectionFeedback(e.target.value)}
            placeholder="Enter feedback for the creator..."
            rows={4}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectingSubmission(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleRejectSubmission}>
              Reject with Feedback
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
