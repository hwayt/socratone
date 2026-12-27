import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { BookOpen, Plus, Pencil, Trash2, GripVertical } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

interface Topic {
  id: string;
  name: string;
  guide_text: string | null;
  is_active: boolean;
  display_order: number;
  questionCount?: number;
}

interface TopicManagementProps {
  courseId: string;
}

export const TopicManagement = ({ courseId }: TopicManagementProps) => {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDialog, setShowDialog] = useState(false);
  const [editingTopic, setEditingTopic] = useState<Topic | null>(null);
  const [saving, setSaving] = useState(false);
  const [draggedTopic, setDraggedTopic] = useState<Topic | null>(null);
  
  // Form state
  const [name, setName] = useState("");
  const [guideText, setGuideText] = useState("");
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    loadTopics();
  }, [courseId]);

  const loadTopics = async () => {
    try {
      const { data, error } = await supabase
        .from("topics")
        .select("id, name, guide_text, is_active, display_order")
        .eq("course_id", courseId)
        .order("display_order")
        .order("name");

      if (error) throw error;

      // Get question counts for each topic
      const topicsWithCounts = await Promise.all(
        (data || []).map(async (topic) => {
          const { count } = await supabase
            .from("questions")
            .select("id", { count: "exact", head: true })
            .eq("topic_id", topic.id)
            .eq("status", "approved");
          
          return { ...topic, questionCount: count || 0, display_order: topic.display_order || 0 };
        })
      );

      setTopics(topicsWithCounts);
    } catch (error) {
      console.error("Error loading topics:", error);
      toast.error("Failed to load topics");
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setName("");
    setGuideText("");
    setIsActive(true);
    setEditingTopic(null);
  };

  const openCreateDialog = () => {
    resetForm();
    setShowDialog(true);
  };

  const openEditDialog = (topic: Topic) => {
    setEditingTopic(topic);
    setName(topic.name);
    setGuideText(topic.guide_text || "");
    setIsActive(topic.is_active);
    setShowDialog(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("Topic name is required");
      return;
    }

    setSaving(true);
    try {
      if (editingTopic) {
        // Update existing topic
        const { error } = await supabase
          .from("topics")
          .update({
            name: name.trim(),
            guide_text: guideText.trim() || null,
            is_active: isActive
          })
          .eq("id", editingTopic.id);

        if (error) throw error;
        toast.success("Topic updated");
      } else {
        // Create new topic
        const { error } = await supabase
          .from("topics")
          .insert({
            name: name.trim(),
            guide_text: guideText.trim() || null,
            is_active: isActive,
            course_id: courseId
          });

        if (error) throw error;
        toast.success("Topic created");
      }

      setShowDialog(false);
      resetForm();
      loadTopics();
    } catch (error) {
      console.error("Error saving topic:", error);
      toast.error("Failed to save topic");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (topicId: string) => {
    try {
      const { error } = await supabase
        .from("topics")
        .delete()
        .eq("id", topicId);

      if (error) throw error;

      toast.success("Topic deleted");
      loadTopics();
    } catch (error: any) {
      console.error("Error deleting topic:", error);
      if (error.message?.includes("violates foreign key")) {
        toast.error("Cannot delete topic with existing questions");
      } else {
        toast.error("Failed to delete topic");
      }
    }
  };

  const handleDragStart = (e: React.DragEvent, topic: Topic) => {
    setDraggedTopic(topic);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = async (e: React.DragEvent, targetTopic: Topic) => {
    e.preventDefault();
    if (!draggedTopic || draggedTopic.id === targetTopic.id) {
      setDraggedTopic(null);
      return;
    }

    const oldIndex = topics.findIndex(t => t.id === draggedTopic.id);
    const newIndex = topics.findIndex(t => t.id === targetTopic.id);

    // Reorder locally first for immediate feedback
    const newTopics = [...topics];
    newTopics.splice(oldIndex, 1);
    newTopics.splice(newIndex, 0, draggedTopic);
    
    // Update display_order values
    const updatedTopics = newTopics.map((t, idx) => ({ ...t, display_order: idx + 1 }));
    setTopics(updatedTopics);
    setDraggedTopic(null);

    // Persist to database
    try {
      const updates = updatedTopics.map(t => ({
        id: t.id,
        display_order: t.display_order
      }));

      for (const update of updates) {
        const { error } = await supabase
          .from("topics")
          .update({ display_order: update.display_order })
          .eq("id", update.id);
        
        if (error) throw error;
      }
      
      toast.success("Topic order updated");
    } catch (error) {
      console.error("Error updating topic order:", error);
      toast.error("Failed to update topic order");
      loadTopics(); // Reload to restore original order
    }
  };

  const handleDragEnd = () => {
    setDraggedTopic(null);
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" />
              <CardTitle>Topics</CardTitle>
            </div>
            <Button size="sm" onClick={openCreateDialog}>
              <Plus className="h-4 w-4 mr-2" />
              Add Topic
            </Button>
          </div>
          <CardDescription>
            Manage the topics and content structure for this course. Drag to reorder topics for the booklet.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {topics.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No topics yet. Create your first topic to get started.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {topics.map((topic) => (
                <div
                  key={topic.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, topic)}
                  onDragOver={handleDragOver}
                  onDrop={(e) => handleDrop(e, topic)}
                  onDragEnd={handleDragEnd}
                  className={`flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-muted/50 transition-colors ${
                    draggedTopic?.id === topic.id ? "opacity-50" : ""
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <GripVertical className="h-4 w-4 text-muted-foreground cursor-grab active:cursor-grabbing" />
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-medium">{topic.name}</p>
                        {!topic.is_active && (
                          <span className="text-xs bg-muted px-2 py-0.5 rounded">Inactive</span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {topic.questionCount} question{topic.questionCount !== 1 ? "s" : ""}
                        {topic.guide_text && " • Has guide"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openEditDialog(topic)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="icon" className="text-destructive">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Delete Topic</AlertDialogTitle>
                          <AlertDialogDescription>
                            Are you sure you want to delete "{topic.name}"? 
                            {topic.questionCount && topic.questionCount > 0 && (
                              <span className="block mt-2 text-destructive">
                                This topic has {topic.questionCount} question(s) and cannot be deleted.
                              </span>
                            )}
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => handleDelete(topic.id)}
                            className="bg-destructive text-destructive-foreground"
                            disabled={topic.questionCount && topic.questionCount > 0}
                          >
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingTopic ? "Edit Topic" : "Create Topic"}</DialogTitle>
            <DialogDescription>
              {editingTopic ? "Update the topic details" : "Add a new topic to this course"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="topicName">Topic Name</Label>
              <Input
                id="topicName"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Microeconomics Basics"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="guideText">Preparation Guide (optional)</Label>
              <Textarea
                id="guideText"
                value={guideText}
                onChange={(e) => setGuideText(e.target.value)}
                placeholder="Add guidance notes, readings, or preparation materials..."
                rows={6}
              />
              <p className="text-xs text-muted-foreground">
                This will be shown to students before they start practicing
              </p>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-4">
              <div className="space-y-0.5">
                <Label>Active</Label>
                <p className="text-sm text-muted-foreground">
                  Inactive topics are hidden from students
                </p>
              </div>
              <Switch
                checked={isActive}
                onCheckedChange={setIsActive}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : editingTopic ? "Update Topic" : "Create Topic"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};