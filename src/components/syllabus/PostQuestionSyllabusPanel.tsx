import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BookOpen, ChevronRight } from "lucide-react";

interface SyllabusItem {
  id: string;
  title: string;
}

interface PostQuestionSyllabusPanelProps {
  questionId: string;
  courseId: string;
}

export const PostQuestionSyllabusPanel = ({ questionId, courseId }: PostQuestionSyllabusPanelProps) => {
  const navigate = useNavigate();
  const [items, setItems] = useState<SyllabusItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syllabusEnabled, setSyllabusEnabled] = useState(false);

  useEffect(() => {
    loadData();
  }, [questionId, courseId]);

  const loadData = async () => {
    try {
      // Check if syllabus is enabled for this course
      const { data: course } = await supabase
        .from("courses")
        .select("enable_syllabus_tracking")
        .eq("id", courseId)
        .single();

      if (!course?.enable_syllabus_tracking) {
        setSyllabusEnabled(false);
        setLoading(false);
        return;
      }

      setSyllabusEnabled(true);

      // Get syllabus items linked to this question
      const { data: mappings } = await supabase
        .from("question_syllabus_map")
        .select(`
          syllabus_items:syllabus_item_id (
            id,
            title
          )
        `)
        .eq("question_id", questionId);

      const linkedItems: SyllabusItem[] = [];
      (mappings || []).forEach((m: any) => {
        if (m.syllabus_items) {
          linkedItems.push(m.syllabus_items);
        }
      });

      setItems(linkedItems);
    } catch (error) {
      console.error("Error loading syllabus items:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading || !syllabusEnabled || items.length === 0) {
    return null;
  }

  return (
    <Card className="bg-primary/5 border-primary/20">
      <CardContent className="py-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <BookOpen className="h-5 w-5 text-primary mt-0.5" />
            <div>
              <p className="text-sm font-medium text-primary">This question practised:</p>
              <div className="flex flex-wrap gap-2 mt-2">
                {items.map(item => (
                  <Badge key={item.id} variant="secondary" className="text-xs">
                    {item.title}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(`/course/${courseId}?tab=syllabus`)}
            className="shrink-0"
          >
            View Progress
            <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
