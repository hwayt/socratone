import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Search, GripVertical } from "lucide-react";
import { toast } from "sonner";

interface HomeworkQuestionSelectorProps {
  courseId: string;
  homeworkId: string;
  onClose: () => void;
}

interface Topic {
  id: string;
  name: string;
}

interface Question {
  id: string;
  title: string;
  topic_id: string;
  topic_name?: string;
  difficulty_hint: number | null;
}

interface SelectedQuestion {
  question_id: string;
  display_order: number;
}

export const HomeworkQuestionSelector = ({ courseId, homeworkId, onClose }: HomeworkQuestionSelectorProps) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedQuestions, setSelectedQuestions] = useState<SelectedQuestion[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [topicFilter, setTopicFilter] = useState<string>("all");

  useEffect(() => {
    loadData();
  }, [courseId, homeworkId]);

  const loadData = async () => {
    try {
      // Load topics for this course
      const { data: topicsData } = await supabase
        .from("topics")
        .select("id, name")
        .eq("course_id", courseId)
        .eq("is_active", true)
        .order("name");

      setTopics(topicsData || []);

      const topicIds = (topicsData || []).map(t => t.id);

      // Load questions for these topics
      const { data: questionsData } = await supabase
        .from("questions")
        .select("id, title, topic_id, difficulty_hint")
        .in("topic_id", topicIds)
        .eq("status", "approved")
        .is("parent_question_id", null)
        .order("title");

      const questionsWithTopics = (questionsData || []).map(q => ({
        ...q,
        topic_name: topicsData?.find(t => t.id === q.topic_id)?.name
      }));

      setQuestions(questionsWithTopics);

      // Load currently selected questions
      const { data: selectedData } = await supabase
        .from("homework_questions")
        .select("question_id, display_order")
        .eq("homework_id", homeworkId)
        .order("display_order");

      setSelectedQuestions(selectedData || []);
    } catch (error) {
      console.error("Error loading data:", error);
      toast.error("Failed to load questions");
    } finally {
      setLoading(false);
    }
  };

  const toggleQuestion = (questionId: string) => {
    setSelectedQuestions(prev => {
      const exists = prev.find(q => q.question_id === questionId);
      if (exists) {
        return prev.filter(q => q.question_id !== questionId);
      } else {
        const maxOrder = prev.length > 0 ? Math.max(...prev.map(q => q.display_order)) : -1;
        return [...prev, { question_id: questionId, display_order: maxOrder + 1 }];
      }
    });
  };

  const isSelected = (questionId: string) => {
    return selectedQuestions.some(q => q.question_id === questionId);
  };

  const moveQuestion = (questionId: string, direction: "up" | "down") => {
    setSelectedQuestions(prev => {
      const sorted = [...prev].sort((a, b) => a.display_order - b.display_order);
      const index = sorted.findIndex(q => q.question_id === questionId);
      if (index === -1) return prev;
      
      if (direction === "up" && index > 0) {
        const temp = sorted[index].display_order;
        sorted[index].display_order = sorted[index - 1].display_order;
        sorted[index - 1].display_order = temp;
      } else if (direction === "down" && index < sorted.length - 1) {
        const temp = sorted[index].display_order;
        sorted[index].display_order = sorted[index + 1].display_order;
        sorted[index + 1].display_order = temp;
      }
      
      return sorted;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // Diff against what is stored instead of delete-all-then-insert, so a failed
      // write can never leave the homework with no questions.
      const { data: existing, error: existingError } = await supabase
        .from("homework_questions")
        .select("id, question_id, display_order")
        .eq("homework_id", homeworkId);
      if (existingError) throw existingError;

      const existingByQuestion = new Map((existing || []).map(r => [r.question_id, r]));
      const selectedIds = new Set(selectedQuestions.map(q => q.question_id));

      // 1. Insert newly added questions
      const toInsert = selectedQuestions.filter(q => !existingByQuestion.has(q.question_id));
      if (toInsert.length > 0) {
        const { error } = await supabase
          .from("homework_questions")
          .insert(
            toInsert.map(q => ({
              homework_id: homeworkId,
              question_id: q.question_id,
              display_order: q.display_order
            }))
          );
        if (error) throw error;
      }

      // 2. Remove questions that were deselected
      const toRemove = (existing || []).filter(r => !selectedIds.has(r.question_id)).map(r => r.id);
      if (toRemove.length > 0) {
        const { error } = await supabase
          .from("homework_questions")
          .delete()
          .in("id", toRemove);
        if (error) throw error;
      }

      // 3. Update order of kept questions whose position changed
      for (const q of selectedQuestions) {
        const prev = existingByQuestion.get(q.question_id);
        if (prev && prev.display_order !== q.display_order) {
          const { error } = await supabase
            .from("homework_questions")
            .update({ display_order: q.display_order })
            .eq("id", prev.id);
          if (error) throw error;
        }
      }

      toast.success("Questions saved");
      onClose();
    } catch (error) {
      console.error("Error saving questions:", error);
      toast.error("Failed to save questions");
    } finally {
      setSaving(false);
    }
  };

  const filteredQuestions = questions.filter(q => {
    const matchesSearch = q.title.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesTopic = topicFilter === "all" || q.topic_id === topicFilter;
    return matchesSearch && matchesTopic;
  });

  const getDifficultyColor = (difficulty: number | null) => {
    if (!difficulty) return "secondary";
    if (difficulty <= 2) return "default";
    if (difficulty <= 3) return "secondary";
    return "destructive";
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="flex gap-4">
        <div className="flex-1">
          <Label className="sr-only">Search</Label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search questions..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>
        <div className="w-48">
          <Select value={topicFilter} onValueChange={setTopicFilter}>
            <SelectTrigger>
              <SelectValue placeholder="All topics" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All topics</SelectItem>
              {topics.map((topic) => (
                <SelectItem key={topic.id} value={topic.id}>
                  {topic.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Selected questions summary */}
      <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
        <span className="text-sm font-medium">
          {selectedQuestions.length} question{selectedQuestions.length !== 1 ? "s" : ""} selected
        </span>
        {selectedQuestions.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setSelectedQuestions([])}>
            Clear all
          </Button>
        )}
      </div>

      {/* Questions table */}
      <div className="border rounded-lg max-h-96 overflow-y-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12"></TableHead>
              <TableHead>Question</TableHead>
              <TableHead className="w-32">Topic</TableHead>
              <TableHead className="w-24">Difficulty</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredQuestions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="text-center py-8 text-muted-foreground">
                  No questions found
                </TableCell>
              </TableRow>
            ) : (
              filteredQuestions.map((question) => (
                <TableRow 
                  key={question.id}
                  className={isSelected(question.id) ? "bg-primary/5" : ""}
                >
                  <TableCell>
                    <Checkbox
                      checked={isSelected(question.id)}
                      onCheckedChange={() => toggleQuestion(question.id)}
                    />
                  </TableCell>
                  <TableCell className="font-medium">{question.title}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-xs">
                      {question.topic_name}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={getDifficultyColor(question.difficulty_hint)}>
                      {question.difficulty_hint || "?"}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Selected questions order */}
      {selectedQuestions.length > 0 && (
        <div className="space-y-2">
          <Label>Question Order</Label>
          <div className="border rounded-lg divide-y">
            {selectedQuestions
              .sort((a, b) => a.display_order - b.display_order)
              .map((sq, index) => {
                const question = questions.find(q => q.id === sq.question_id);
                if (!question) return null;
                return (
                  <div key={sq.question_id} className="flex items-center gap-3 p-3">
                    <GripVertical className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium w-6">{index + 1}.</span>
                    <span className="flex-1 text-sm">{question.title}</span>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => moveQuestion(sq.question_id, "up")}
                        disabled={index === 0}
                      >
                        ↑
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => moveQuestion(sq.question_id, "down")}
                        disabled={index === selectedQuestions.length - 1}
                      >
                        ↓
                      </Button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex justify-end gap-3">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={handleSave} disabled={saving}>
          {saving ? "Saving..." : "Save Questions"}
        </Button>
      </div>
    </div>
  );
};
