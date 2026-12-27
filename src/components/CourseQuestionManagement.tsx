import { QUESTION_COLUMNS } from "@/lib/questionColumns";
import { withQuestionSecrets } from "@/lib/questionSecrets";
import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Edit, Trash2, Plus, FileText, Download, Copy, Eye, EyeOff } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { BulkQuestionUpload } from "@/components/BulkQuestionUpload";
import { CourseCopyDialog } from "@/components/CourseCopyDialog";

interface CourseQuestionManagementProps {
  courseId: string;
}

interface Topic {
  id: string;
  name: string;
}

interface Question {
  id: string;
  title: string;
  question_text: string;
  model_answer?: string; // not loaded with the list; fetched on export
  question_format: "plain" | "latex";
  answer_format: "plain" | "latex";
  difficulty_hint: number;
  status: string;
  topic_id: string;
  topics?: { name: string };
  notes_to_gpt?: string;
  parent_question_id?: string;
  part_number?: number;
  avg_time?: number;
  parts_count?: number;
  hints?: any;
  has_extract?: boolean;
  is_free_preview?: boolean;
}

export const CourseQuestionManagement = ({ courseId }: CourseQuestionManagementProps) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  
  const [topicFilter, setTopicFilter] = useState<string>("all");
  const [deletingQuestionId, setDeletingQuestionId] = useState<string | null>(null);
  const [showCopyDialog, setShowCopyDialog] = useState(false);
  const [userId, setUserId] = useState<string>("");
  const [updatingFreePreview, setUpdatingFreePreview] = useState(false);

  useEffect(() => {
    loadData();
    loadUserId();
  }, [courseId]);

  const loadUserId = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) setUserId(user.id);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      // Load topics for this course
      const { data: topicsData } = await supabase
        .from("topics")
        .select("id, name")
        .eq("course_id", courseId)
        .order("name");

      setTopics(topicsData || []);

      if (!topicsData || topicsData.length === 0) {
        setQuestions([]);
        setLoading(false);
        return;
      }

      const topicIds = topicsData.map(t => t.id);

      // Load questions for these topics
      const { data: questionsData } = await supabase
        .from("questions")
        .select(`${QUESTION_COLUMNS}, topics(name)` as const)
        .in("topic_id", topicIds)
        .order("title");

      if (!questionsData) {
        setQuestions([]);
        setLoading(false);
        return;
      }

      // Fetch average times for questions
      const { data: avgTimesData } = await supabase
        .from("attempts")
        .select("question_id, duration_seconds")
        .in("question_id", questionsData.map(q => q.id));

      const avgTimeMap = new Map<string, { total: number; count: number }>();
      avgTimesData?.forEach(attempt => {
        if (attempt.duration_seconds) {
          const current = avgTimeMap.get(attempt.question_id) || { total: 0, count: 0 };
          avgTimeMap.set(attempt.question_id, {
            total: current.total + attempt.duration_seconds,
            count: current.count + 1
          });
        }
      });

      // Count parts for multi-part questions
      const partsCountMap = new Map<string, number>();
      questionsData.forEach(q => {
        if (q.parent_question_id) {
          partsCountMap.set(q.parent_question_id, (partsCountMap.get(q.parent_question_id) || 0) + 1);
        }
      });

      const enrichedQuestions = questionsData.map(q => {
        const avgData = avgTimeMap.get(q.id);
        return {
          ...q,
          avg_time: avgData ? Math.round(avgData.total / avgData.count) : undefined,
          parts_count: partsCountMap.get(q.id) || 0
        };
      });

      setQuestions(enrichedQuestions as Question[]);
    } catch (error) {
      console.error("Error loading questions:", error);
      toast.error("Failed to load questions");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    try {
      // First delete any child parts
      const { error: partsError } = await supabase
        .from("questions")
        .delete()
        .eq("parent_question_id", questionId);

      if (partsError) throw partsError;

      // Then delete the parent question
      const { error } = await supabase
        .from("questions")
        .delete()
        .eq("id", questionId);

      if (error) throw error;

      toast.success("Question deleted successfully");
      setDeletingQuestionId(null);
      loadData();
    } catch (error) {
      console.error("Error deleting question:", error);
      toast.error("Failed to delete question");
    }
  };

  const exportQuestions = async () => {
    const filteredQuestions = questions
      .filter(q => topicFilter === "all" || q.topic_id === topicFilter)
      .filter(q => !q.parent_question_id);

    // The answers are not in the list rows; the server releases them to editors on request
    let withAnswers;
    try {
      withAnswers = await withQuestionSecrets(filteredQuestions);
    } catch (e) {
      console.error("Export: could not load answers", e);
      toast.error("Could not load the answers for the export");
      return;
    }
    const exportData = withAnswers.map(q => ({
      title: q.title,
      topic: q.topics?.name,
      question_text: q.question_text,
      model_answer: q.model_answer,
      hints: q.hints,
      difficulty: q.difficulty_hint,
      has_extract: q.has_extract,
      question_format: q.question_format,
      answer_format: q.answer_format,
      parts_count: q.parts_count || 0,
      notes_to_gpt: q.notes_to_gpt
    }));

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `course-questions-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${exportData.length} questions`);
  };

  const handleBulkFreePreviewToggle = async (makeFree: boolean) => {
    const targetQuestions = questions.filter(q => 
      (topicFilter === "all" || q.topic_id === topicFilter)
    );
    
    if (targetQuestions.length === 0) {
      toast.error("No questions to update");
      return;
    }

    setUpdatingFreePreview(true);
    try {
      const questionIds = targetQuestions.map(q => q.id);
      
      const { error } = await supabase
        .from("questions")
        .update({ is_free_preview: makeFree })
        .in("id", questionIds);

      if (error) throw error;

      toast.success(`${targetQuestions.length} questions marked as ${makeFree ? 'free preview' : 'paid only'}`);
      loadData();
    } catch (error) {
      console.error("Error updating free preview status:", error);
      toast.error("Failed to update questions");
    } finally {
      setUpdatingFreePreview(false);
    }
  };

  // Calculate if all filtered questions are free
  const allQuestionsAreFree = questions
    .filter(q => topicFilter === "all" || q.topic_id === topicFilter)
    .every(q => q.is_free_preview);
  
  const freeQuestionCount = questions
    .filter(q => topicFilter === "all" || q.topic_id === topicFilter)
    .filter(q => q.is_free_preview).length;
  
  const totalFilteredCount = questions
    .filter(q => topicFilter === "all" || q.topic_id === topicFilter).length;

  const handleToggleSingleFreePreview = async (questionId: string, isFree: boolean) => {
    try {
      // Update parent question
      const { error } = await supabase
        .from("questions")
        .update({ is_free_preview: isFree })
        .eq("id", questionId);

      if (error) throw error;

      // Also update any child parts
      await supabase
        .from("questions")
        .update({ is_free_preview: isFree })
        .eq("parent_question_id", questionId);

      // Update local state immediately for responsiveness
      setQuestions(prev => prev.map(q => 
        (q.id === questionId || q.parent_question_id === questionId) 
          ? { ...q, is_free_preview: isFree } 
          : q
      ));

      toast.success(`Question marked as ${isFree ? 'free preview' : 'paid only'}`);
    } catch (error) {
      console.error("Error updating free preview status:", error);
      toast.error("Failed to update question");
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

  const filteredQuestions = questions
    .filter(q => topicFilter === "all" || q.topic_id === topicFilter)
    .filter(q => !q.parent_question_id);

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex justify-between items-start">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Question Management
              </CardTitle>
              <CardDescription>View and manage questions for this course</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setShowCopyDialog(true)}>
                <Copy className="h-4 w-4 mr-2" />
                Copy from Course
              </Button>
              <BulkQuestionUpload
                courseId={courseId}
                topics={topics}
                onUploadComplete={loadData}
              />

              <Button variant="outline" onClick={exportQuestions}>
                <Download className="h-4 w-4 mr-2" />
                Export
              </Button>
              <Button asChild>
                <Link to={`/creator?courseId=${courseId}`}>
                  <Plus className="h-4 w-4 mr-2" />
                  Create Question
                </Link>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Filters and Bulk Actions */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium whitespace-nowrap">Topic:</label>
              <Select value={topicFilter} onValueChange={setTopicFilter}>
                <SelectTrigger className="w-[200px]">
                  <SelectValue placeholder="All topics" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Topics</SelectItem>
                  {topics.map((topic) => (
                    <SelectItem key={topic.id} value={topic.id}>
                      {topic.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Free Preview Toggle */}
            {totalFilteredCount > 0 && (
              <div className="flex items-center gap-3 ml-auto p-2 bg-muted/50 rounded-lg">
                <div className="flex items-center gap-2">
                  {allQuestionsAreFree ? (
                    <Eye className="h-4 w-4 text-green-600" />
                  ) : (
                    <EyeOff className="h-4 w-4 text-muted-foreground" />
                  )}
                  <Label className="text-sm">
                    Free Preview: {freeQuestionCount}/{totalFilteredCount}
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={allQuestionsAreFree}
                    onCheckedChange={(checked) => handleBulkFreePreviewToggle(checked)}
                    disabled={updatingFreePreview}
                  />
                  <span className="text-xs text-muted-foreground">
                    {allQuestionsAreFree ? "All free" : "Make all free"}
                  </span>
                </div>
              </div>
            )}
          </div>

          {topics.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No topics created yet. Create topics first to add questions.
            </div>
          ) : filteredQuestions.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No questions yet. Create your first question!
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Topic</TableHead>
                  <TableHead>Parts</TableHead>
                  <TableHead>Avg Time</TableHead>
                  <TableHead>Difficulty</TableHead>
                  <TableHead>Free</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredQuestions.map((question) => (
                  <TableRow key={question.id}>
                    <TableCell className="font-medium max-w-md truncate">
                      {question.title}
                    </TableCell>
                    <TableCell>{question.topics?.name}</TableCell>
                    <TableCell>
                      {question.parts_count ? (
                        <Badge variant="secondary">{question.parts_count} parts</Badge>
                      ) : (
                        <span className="text-muted-foreground">Single</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {question.avg_time ? (
                        <span className="text-sm">
                          {Math.floor(question.avg_time / 60)}m {question.avg_time % 60}s
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-sm">No data</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{question.difficulty_hint}/5</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={question.is_free_preview || false}
                          onCheckedChange={(checked) => handleToggleSingleFreePreview(question.id, checked)}
                          className="data-[state=checked]:bg-green-600"
                        />
                        <span className="text-xs text-muted-foreground">
                          {question.is_free_preview ? "Free" : "Paid"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={question.status === "approved" ? "default" : "secondary"}>
                        {question.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          asChild
                        >
                          <Link to={`/creator?editQuestion=${question.id}`}>
                            <Edit className="h-3 w-3 mr-1" />
                            Edit
                          </Link>
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => setDeletingQuestionId(question.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deletingQuestionId} onOpenChange={() => setDeletingQuestionId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Question</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this question? This action cannot be undone.
              All associated attempts and ratings will also be affected.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingQuestionId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deletingQuestionId && handleDeleteQuestion(deletingQuestionId)}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Copy from Course Dialog */}
      {userId && (
        <CourseCopyDialog
          open={showCopyDialog}
          onOpenChange={setShowCopyDialog}
          targetCourseId={courseId}
          userId={userId}
          onCopyComplete={loadData}
        />
      )}
    </>
  );
};
