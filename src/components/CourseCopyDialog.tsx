import { QUESTION_COLUMNS } from "@/lib/questionColumns";
import { withQuestionSecretsStrict } from "@/lib/questionSecrets";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Copy, BookOpen, FileText } from "lucide-react";
import { Progress } from "@/components/ui/progress";

interface AdminCourse {
  id: string;
  title: string;
  topic_count: number;
  question_count: number;
}

interface Topic {
  id: string;
  name: string;
  is_active: boolean;
  guide_text: string | null;
  topic_prompt: string | null;
  feedback_topic_prompt: string | null;
  termination_topic_prompt: string | null;
}

interface CourseCopyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetCourseId: string;
  userId: string;
  onCopyComplete: () => void;
}

export const CourseCopyDialog = ({
  open,
  onOpenChange,
  targetCourseId,
  userId,
  onCopyComplete,
}: CourseCopyDialogProps) => {
  const [adminCourses, setAdminCourses] = useState<AdminCourse[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<string>("");
  const [topics, setTopics] = useState<(Topic & { selected: boolean; questionCount: number })[]>([]);
  const [loading, setLoading] = useState(false);
  const [copying, setCopying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState("");

  useEffect(() => {
    if (open) {
      loadAdminCourses();
    }
  }, [open, userId]);

  useEffect(() => {
    if (selectedCourse) {
      loadTopicsForCourse(selectedCourse);
    } else {
      setTopics([]);
    }
  }, [selectedCourse]);

  const loadAdminCourses = async () => {
    setLoading(true);
    try {
      // Get courses where user is admin
      const { data: memberships, error: memberError } = await supabase
        .from("course_members")
        .select("course_id")
        .eq("user_id", userId)
        .eq("role", "course_admin");

      if (memberError) throw memberError;

      const courseIds = memberships?.map((m) => m.course_id).filter((id) => id !== targetCourseId) || [];

      if (courseIds.length === 0) {
        setAdminCourses([]);
        return;
      }

      // Get course details
      const { data: courses, error: courseError } = await supabase
        .from("courses")
        .select("id, title")
        .in("id", courseIds)
        .order("title");

      if (courseError) throw courseError;

      // Get topic and question counts
      const coursesWithCounts = await Promise.all(
        (courses || []).map(async (course) => {
          const { count: topicCount } = await supabase
            .from("topics")
            .select("*", { count: "exact", head: true })
            .eq("course_id", course.id);

          // Get topics to count questions
          const { data: courseTopics } = await supabase
            .from("topics")
            .select("id")
            .eq("course_id", course.id);

          let questionCount = 0;
          if (courseTopics && courseTopics.length > 0) {
            const { count } = await supabase
              .from("questions")
              .select("id", { count: "exact", head: true })
              .in(
                "topic_id",
                courseTopics.map((t) => t.id)
              );
            questionCount = count || 0;
          }

          return {
            ...course,
            topic_count: topicCount || 0,
            question_count: questionCount,
          };
        })
      );

      setAdminCourses(coursesWithCounts);
    } catch (error) {
      console.error("Error loading admin courses:", error);
      toast.error("Failed to load your courses");
    } finally {
      setLoading(false);
    }
  };

  const loadTopicsForCourse = async (courseId: string) => {
    try {
      const { data: topicsData, error } = await supabase
        .from("topics")
        .select("*")
        .eq("course_id", courseId)
        .order("name");

      if (error) throw error;

      // Get question counts for each topic
      const topicsWithCounts = await Promise.all(
        (topicsData || []).map(async (topic) => {
          const { count } = await supabase
            .from("questions")
            .select("id", { count: "exact", head: true })
            .eq("topic_id", topic.id);

          return {
            ...topic,
            selected: true,
            questionCount: count || 0,
          };
        })
      );

      setTopics(topicsWithCounts);
    } catch (error) {
      console.error("Error loading topics:", error);
      toast.error("Failed to load topics");
    }
  };

  const toggleTopic = (topicId: string) => {
    setTopics((prev) =>
      prev.map((t) => (t.id === topicId ? { ...t, selected: !t.selected } : t))
    );
  };

  const selectAll = () => {
    setTopics((prev) => prev.map((t) => ({ ...t, selected: true })));
  };

  const deselectAll = () => {
    setTopics((prev) => prev.map((t) => ({ ...t, selected: false })));
  };

  const handleCopy = async () => {
    const selectedTopics = topics.filter((t) => t.selected);
    if (selectedTopics.length === 0) {
      toast.error("Please select at least one topic to copy");
      return;
    }

    setCopying(true);
    setProgress(0);

    try {
      let completed = 0;
      const total = selectedTopics.reduce((sum, t) => sum + 1 + t.questionCount, 0);

      for (const topic of selectedTopics) {
        setProgressText(`Copying topic: ${topic.name}`);

        // Create new topic
        const { data: newTopic, error: topicError } = await supabase
          .from("topics")
          .insert({
            name: topic.name,
            course_id: targetCourseId,
            is_active: topic.is_active,
            guide_text: topic.guide_text,
            topic_prompt: topic.topic_prompt,
            feedback_topic_prompt: topic.feedback_topic_prompt,
            termination_topic_prompt: topic.termination_topic_prompt,
          })
          .select()
          .single();

        if (topicError) throw topicError;

        completed++;
        setProgress((completed / total) * 100);

        // Get questions for this topic (only parent questions, not parts)
        const { data: questionRows, error: questionsError } = await supabase
          .from("questions")
          .select(QUESTION_COLUMNS)
          .eq("topic_id", topic.id)
          .is("parent_question_id", null);

        if (questionsError) throw questionsError;

        // model_answer / hints / notes_to_gpt come from the server; stop rather than copy blanks
        const questions = questionRows ? ((await withQuestionSecretsStrict(questionRows as any[])) as any[]) : questionRows;

        // Copy each question
        for (const question of questions || []) {
          setProgressText(`Copying question: ${question.title}`);

          const { data: newQuestion, error: newQError } = await supabase
            .from("questions")
            .insert({
              title: question.title,
              question_text: question.question_text,
              model_answer: question.model_answer,
              topic_id: newTopic.id,
              status: question.status,
              hints: question.hints,
              notes_to_gpt: question.notes_to_gpt,
              difficulty_hint: question.difficulty_hint,
              question_format: question.question_format,
              answer_format: question.answer_format,
              question_images: question.question_images,
              answer_images: question.answer_images,
              hint_images: question.hint_images,
              has_extract: question.has_extract,
              extract_title: question.extract_title,
              extract_content: question.extract_content,
              extract_format: question.extract_format,
              extract_description: question.extract_description,
              extract_url: question.extract_url,
              extract_time_minutes: question.extract_time_minutes,
              extract_instructions: question.extract_instructions,
              extract_subscription_needed: question.extract_subscription_needed,
              extract_subscription_details: question.extract_subscription_details,
              parent_question_text: question.parent_question_text,
              parent_question_format: question.parent_question_format,
              shared_text_sections: question.shared_text_sections,
              creator_id: userId,
            })
            .select("id")
            .single();

          if (newQError) throw newQError;

          // Get and copy child questions (parts)
          const { data: childRows } = await supabase
            .from("questions")
            .select(QUESTION_COLUMNS)
            .eq("parent_question_id", question.id)
            .order("part_number");
          const childQuestions = childRows ? ((await withQuestionSecretsStrict(childRows as any[])) as any[]) : childRows;

          for (const child of childQuestions || []) {
            await supabase.from("questions").insert({
              title: child.title,
              question_text: child.question_text,
              model_answer: child.model_answer,
              topic_id: newTopic.id,
              status: child.status,
              hints: child.hints,
              notes_to_gpt: child.notes_to_gpt,
              difficulty_hint: child.difficulty_hint,
              question_format: child.question_format,
              answer_format: child.answer_format,
              question_images: child.question_images,
              answer_images: child.answer_images,
              hint_images: child.hint_images,
              parent_question_id: newQuestion.id,
              part_number: child.part_number,
              parent_question_text: child.parent_question_text,
              parent_question_format: child.parent_question_format,
              shared_text_sections: child.shared_text_sections,
              creator_id: userId,
            });
          }

          completed++;
          setProgress((completed / total) * 100);
        }
      }

      setProgress(100);
      setProgressText("Copy complete!");
      toast.success(
        `Successfully copied ${selectedTopics.length} topics and their questions`
      );

      setTimeout(() => {
        onOpenChange(false);
        onCopyComplete();
      }, 1000);
    } catch (error: any) {
      console.error("Error copying content:", error);
      toast.error(error.message || "Failed to copy content");
    } finally {
      setCopying(false);
    }
  };

  const selectedCount = topics.filter((t) => t.selected).length;
  const selectedQuestionCount = topics
    .filter((t) => t.selected)
    .reduce((sum, t) => sum + t.questionCount, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Copy className="h-5 w-5" />
            Copy from Another Course
          </DialogTitle>
          <DialogDescription>
            Select a course you admin to copy topics and questions from.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-8 text-center text-muted-foreground">
            Loading your courses...
          </div>
        ) : adminCourses.length === 0 ? (
          <div className="py-8 text-center text-muted-foreground">
            <p>No other courses found where you are an admin.</p>
            <p className="text-sm mt-2">
              Create more courses or get admin access to copy content.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Source Course</Label>
              <Select
                value={selectedCourse}
                onValueChange={setSelectedCourse}
                disabled={copying}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a course to copy from" />
                </SelectTrigger>
                <SelectContent>
                  {adminCourses.map((course) => (
                    <SelectItem key={course.id} value={course.id}>
                      <div className="flex items-center gap-2">
                        <span>{course.title}</span>
                        <span className="text-xs text-muted-foreground">
                          ({course.topic_count} topics, {course.question_count}{" "}
                          questions)
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedCourse && topics.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Topics to Copy</Label>
                  <div className="flex gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={selectAll}
                      disabled={copying}
                    >
                      Select All
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={deselectAll}
                      disabled={copying}
                    >
                      Deselect All
                    </Button>
                  </div>
                </div>

                <div className="border rounded-lg max-h-64 overflow-y-auto">
                  {topics.map((topic) => (
                    <div
                      key={topic.id}
                      className="flex items-center gap-3 p-3 border-b last:border-b-0 hover:bg-muted/50"
                    >
                      <Checkbox
                        id={topic.id}
                        checked={topic.selected}
                        onCheckedChange={() => toggleTopic(topic.id)}
                        disabled={copying}
                      />
                      <Label
                        htmlFor={topic.id}
                        className="flex-1 cursor-pointer flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2">
                          <BookOpen className="h-4 w-4 text-muted-foreground" />
                          <span>{topic.name}</span>
                        </div>
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <FileText className="h-3 w-3" />
                          {topic.questionCount} questions
                        </span>
                      </Label>
                    </div>
                  ))}
                </div>

                <div className="text-sm text-muted-foreground">
                  Selected: {selectedCount} topics, {selectedQuestionCount}{" "}
                  questions
                </div>
              </div>
            )}

            {selectedCourse && topics.length === 0 && (
              <div className="py-4 text-center text-muted-foreground">
                This course has no topics to copy.
              </div>
            )}

            {copying && (
              <div className="space-y-2">
                <Progress value={progress} />
                <p className="text-sm text-muted-foreground text-center">
                  {progressText}
                </p>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={copying}
          >
            {copying ? "Please wait..." : "Skip"}
          </Button>
          <Button
            onClick={handleCopy}
            disabled={
              copying || !selectedCourse || selectedCount === 0 || loading
            }
          >
            {copying ? "Copying..." : `Copy ${selectedCount} Topics`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
