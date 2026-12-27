import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Pencil, Trash2, Eye, Calendar, ClipboardList } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { HomeworkQuestionSelector } from "./HomeworkQuestionSelector";
import { HomeworkSubmissionStats } from "./HomeworkSubmissionStats";

interface HomeworkManagementProps {
  courseId: string;
}

interface Homework {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  available_from: string;
  is_active: boolean;
  created_at: string;
  question_count?: number;
  submission_count?: number;
}

export const HomeworkManagement = ({ courseId }: HomeworkManagementProps) => {
  const [loading, setLoading] = useState(true);
  const [homework, setHomework] = useState<Homework[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingHomework, setEditingHomework] = useState<Homework | null>(null);
  const [questionSelectorOpen, setQuestionSelectorOpen] = useState(false);
  const [selectedHomeworkId, setSelectedHomeworkId] = useState<string | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [statsHomeworkId, setStatsHomeworkId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    due_date: "",
    available_from: "",
    is_active: true
  });

  useEffect(() => {
    loadHomework();
  }, [courseId]);

  const loadHomework = async () => {
    try {
      const { data: homeworkData, error } = await supabase
        .from("homework_assignments")
        .select("*")
        .eq("course_id", courseId)
        .order("created_at", { ascending: false });

      if (error) throw error;

      // Get question counts and submission counts for each homework
      const homeworkWithCounts = await Promise.all(
        (homeworkData || []).map(async (hw) => {
          const { count: questionCount } = await supabase
            .from("homework_questions")
            .select("*", { count: "exact", head: true })
            .eq("homework_id", hw.id);

          const { count: submissionCount } = await supabase
            .from("homework_submissions")
            .select("*", { count: "exact", head: true })
            .eq("homework_id", hw.id);

          return {
            ...hw,
            question_count: questionCount || 0,
            submission_count: submissionCount || 0
          };
        })
      );

      setHomework(homeworkWithCounts);
    } catch (error) {
      console.error("Error loading homework:", error);
      toast.error("Failed to load homework assignments");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!formData.title.trim()) {
      toast.error("Title is required");
      return;
    }

    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const payload = {
        course_id: courseId,
        title: formData.title.trim(),
        description: formData.description.trim() || null,
        due_date: formData.due_date || null,
        available_from: formData.available_from || new Date().toISOString(),
        is_active: formData.is_active
      };

      if (editingHomework) {
        const { error } = await supabase
          .from("homework_assignments")
          .update(payload)
          .eq("id", editingHomework.id);

        if (error) throw error;
        toast.success("Homework updated");
      } else {
        const { data, error } = await supabase
          .from("homework_assignments")
          .insert({ ...payload, created_by: user.id })
          .select()
          .single();

        if (error) throw error;
        toast.success("Homework created");
        
        // Open question selector for new homework
        setSelectedHomeworkId(data.id);
        setQuestionSelectorOpen(true);
      }

      resetForm();
      setDialogOpen(false);
      loadHomework();
    } catch (error) {
      console.error("Error saving homework:", error);
      toast.error("Failed to save homework");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (hw: Homework) => {
    setEditingHomework(hw);
    setFormData({
      title: hw.title,
      description: hw.description || "",
      due_date: hw.due_date ? hw.due_date.slice(0, 16) : "",
      available_from: hw.available_from ? hw.available_from.slice(0, 16) : "",
      is_active: hw.is_active
    });
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this homework? All submissions will be lost.")) {
      return;
    }

    try {
      const { error } = await supabase
        .from("homework_assignments")
        .delete()
        .eq("id", id);

      if (error) throw error;
      toast.success("Homework deleted");
      loadHomework();
    } catch (error) {
      console.error("Error deleting homework:", error);
      toast.error("Failed to delete homework");
    }
  };

  const resetForm = () => {
    setFormData({
      title: "",
      description: "",
      due_date: "",
      available_from: "",
      is_active: true
    });
    setEditingHomework(null);
  };

  const openQuestionSelector = (homeworkId: string) => {
    setSelectedHomeworkId(homeworkId);
    setQuestionSelectorOpen(true);
  };

  const openStats = (homeworkId: string) => {
    setStatsHomeworkId(homeworkId);
    setStatsOpen(true);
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

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ClipboardList className="h-5 w-5" />
                Homework Assignments
              </CardTitle>
              <CardDescription>Create and manage homework for your students</CardDescription>
            </div>
            <Dialog open={dialogOpen} onOpenChange={(open) => {
              setDialogOpen(open);
              if (!open) resetForm();
            }}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="h-4 w-4 mr-2" />
                  New Homework
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg">
                <DialogHeader>
                  <DialogTitle>{editingHomework ? "Edit Homework" : "Create Homework"}</DialogTitle>
                  <DialogDescription>
                    {editingHomework ? "Update homework details" : "Create a new homework assignment"}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <Label htmlFor="title">Title *</Label>
                    <Input
                      id="title"
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      placeholder="e.g., Week 3 Practice"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="description">Description</Label>
                    <Textarea
                      id="description"
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="Optional instructions for students"
                      rows={3}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="available_from">Available From</Label>
                      <Input
                        id="available_from"
                        type="datetime-local"
                        value={formData.available_from}
                        onChange={(e) => setFormData({ ...formData, available_from: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="due_date">Due Date</Label>
                      <Input
                        id="due_date"
                        type="datetime-local"
                        value={formData.due_date}
                        onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="is_active">Active</Label>
                    <Switch
                      id="is_active"
                      checked={formData.is_active}
                      onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={handleSubmit} disabled={saving}>
                    {saving ? "Saving..." : editingHomework ? "Update" : "Create"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          {homework.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <ClipboardList className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No homework assignments yet</p>
              <p className="text-sm">Create your first homework to get started</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Questions</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Submissions</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {homework.map((hw) => (
                  <TableRow key={hw.id}>
                    <TableCell className="font-medium">{hw.title}</TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openQuestionSelector(hw.id)}
                        className="h-auto py-1"
                      >
                        {hw.question_count} questions
                        <Pencil className="h-3 w-3 ml-1" />
                      </Button>
                    </TableCell>
                    <TableCell>
                      {hw.due_date ? (
                        <div className="flex items-center gap-1 text-sm">
                          <Calendar className="h-3 w-3" />
                          {format(new Date(hw.due_date), "MMM d, yyyy HH:mm")}
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-sm">No deadline</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={hw.is_active ? "default" : "secondary"}>
                        {hw.is_active ? "Active" : "Hidden"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openStats(hw.id)}
                        className="h-auto py-1"
                      >
                        {hw.submission_count} submissions
                        <Eye className="h-3 w-3 ml-1" />
                      </Button>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleEdit(hw)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(hw.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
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

      {/* Question Selector Dialog */}
      <Dialog open={questionSelectorOpen} onOpenChange={setQuestionSelectorOpen}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Select Questions</DialogTitle>
            <DialogDescription>
              Choose questions to include in this homework assignment
            </DialogDescription>
          </DialogHeader>
          {selectedHomeworkId && (
            <HomeworkQuestionSelector
              courseId={courseId}
              homeworkId={selectedHomeworkId}
              onClose={() => {
                setQuestionSelectorOpen(false);
                loadHomework();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Submission Stats Dialog */}
      <Dialog open={statsOpen} onOpenChange={setStatsOpen}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Submission Statistics</DialogTitle>
            <DialogDescription>
              View student progress and submissions
            </DialogDescription>
          </DialogHeader>
          {statsHomeworkId && (
            <HomeworkSubmissionStats
              homeworkId={statsHomeworkId}
              onClose={() => setStatsOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};
