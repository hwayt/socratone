import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BookOpen, Target, TrendingUp, AlertCircle, CheckCircle, Play } from "lucide-react";
import { toast } from "sonner";
import RichTextContent from "@/components/RichTextContent";

interface SyllabusSection {
  id: string;
  title: string;
  description: string | null;
  order_index: number;
}

interface SyllabusItem {
  id: string;
  section_id: string | null;
  title: string;
  description: string;
  why_important: string;
  difficulty: 'intro' | 'core' | 'stretch' | null;
  order_index: number;
}

interface MasteryData {
  syllabus_item_id: string;
  mastery_score: number;
  status: 'not_started' | 'learning' | 'secure' | 'needs_review';
  attempt_count: number;
  last_attempt_at: string | null;
}

interface StudentSyllabusDashboardProps {
  courseId: string;
  userId: string;
}

export const StudentSyllabusDashboard = ({ courseId, userId }: StudentSyllabusDashboardProps) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [sections, setSections] = useState<SyllabusSection[]>([]);
  const [items, setItems] = useState<SyllabusItem[]>([]);
  const [mastery, setMastery] = useState<Map<string, MasteryData>>(new Map());
  const [filter, setFilter] = useState<string>("all");

  useEffect(() => {
    loadData();
  }, [courseId, userId]);

  const loadData = async () => {
    try {
      // Load sections
      const { data: sectionsData } = await supabase
        .from("syllabus_sections")
        .select("*")
        .eq("course_id", courseId)
        .eq("is_active", true)
        .order("order_index");

      setSections(sectionsData || []);

      // Load items
      const { data: itemsData } = await supabase
        .from("syllabus_items")
        .select("*")
        .eq("course_id", courseId)
        .eq("is_active", true)
        .order("order_index");

      setItems((itemsData || []).map(i => ({
        ...i,
        difficulty: i.difficulty as 'intro' | 'core' | 'stretch' | null
      })));

      // Load mastery data
      const { data: masteryData } = await supabase
        .from("user_syllabus_mastery")
        .select("*")
        .eq("user_id", userId)
        .eq("course_id", courseId);

      const masteryMap = new Map<string, MasteryData>();
      (masteryData || []).forEach(m => {
        masteryMap.set(m.syllabus_item_id, {
          syllabus_item_id: m.syllabus_item_id,
          mastery_score: m.mastery_score,
          status: m.status as MasteryData['status'],
          attempt_count: m.attempt_count,
          last_attempt_at: m.last_attempt_at
        });
      });
      setMastery(masteryMap);

    } catch (error) {
      console.error("Error loading syllabus data:", error);
      toast.error("Failed to load syllabus");
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: MasteryData['status'] | undefined) => {
    switch (status) {
      case 'secure':
        return <Badge className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">Secure</Badge>;
      case 'learning':
        return <Badge className="bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400">Learning</Badge>;
      case 'needs_review':
        return <Badge className="bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400">Needs Review</Badge>;
      default:
        return <Badge variant="outline">Not Started</Badge>;
    }
  };

  const getStatusIcon = (status: MasteryData['status'] | undefined) => {
    switch (status) {
      case 'secure':
        return <CheckCircle className="h-5 w-5 text-green-600" />;
      case 'learning':
        return <TrendingUp className="h-5 w-5 text-blue-600" />;
      case 'needs_review':
        return <AlertCircle className="h-5 w-5 text-orange-600" />;
      default:
        return <Target className="h-5 w-5 text-muted-foreground" />;
    }
  };

  const handlePracticeWeakAreas = async () => {
    try {
      // Get all items sorted by mastery (lowest first)
      const itemsWithMastery = items.map(item => ({
        ...item,
        mastery: mastery.get(item.id)
      }));

      // Priority order: not_started, needs_review, learning, secure
      const priority = { 'not_started': 0, 'needs_review': 1, 'learning': 2, 'secure': 3 };
      
      const sorted = itemsWithMastery.sort((a, b) => {
        const statusA = a.mastery?.status || 'not_started';
        const statusB = b.mastery?.status || 'not_started';
        
        if (priority[statusA] !== priority[statusB]) {
          return priority[statusA] - priority[statusB];
        }
        
        // Within same status, sort by mastery score (lowest first)
        const scoreA = a.mastery?.mastery_score || 0;
        const scoreB = b.mastery?.mastery_score || 0;
        return scoreA - scoreB;
      });

      // Get the weakest item
      const targetItem = sorted[0];
      if (!targetItem) {
        toast.info("No syllabus items to practice");
        return;
      }

      // Find questions linked to this item
      const { data: mappings } = await supabase
        .from("question_syllabus_map")
        .select("question_id")
        .eq("syllabus_item_id", targetItem.id);

      if (!mappings || mappings.length === 0) {
        toast.info("No questions linked to your weakest areas yet");
        return;
      }

      // Get the first question's topic
      const { data: question } = await supabase
        .from("questions")
        .select("id, topic_id")
        .eq("id", mappings[0].question_id)
        .single();

      if (question) {
        navigate(`/practice/${question.topic_id}?questions=${question.id}&mode=syllabus`);
      } else {
        toast.info("Subscribe to practise this topic");
      }
    } catch (error) {
      console.error("Error starting practice:", error);
      toast.error("Failed to start practice");
    }
  };

  const filteredItems = items.filter(item => {
    if (filter === "all") return true;
    const itemMastery = mastery.get(item.id);
    const status = itemMastery?.status || 'not_started';
    return status === filter;
  });

  const unsectionedItems = filteredItems.filter(i => !i.section_id);

  // Calculate overall stats
  const totalItems = items.length;
  const secureCount = Array.from(mastery.values()).filter(m => m.status === 'secure').length;
  const learningCount = Array.from(mastery.values()).filter(m => m.status === 'learning').length;
  const needsReviewCount = Array.from(mastery.values()).filter(m => m.status === 'needs_review').length;
  const notStartedCount = totalItems - secureCount - learningCount - needsReviewCount;
  const overallProgress = totalItems > 0 ? (secureCount / totalItems) * 100 : 0;

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
        </CardContent>
      </Card>
    );
  }

  if (items.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <BookOpen className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <p className="text-muted-foreground">No syllabus available for this course yet.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Overview Stats */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="h-5 w-5" />
            Your Syllabus Progress
          </CardTitle>
          <CardDescription>
            Track your mastery across {totalItems} learning objectives
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>Overall Mastery</span>
              <span>{Math.round(overallProgress)}%</span>
            </div>
            <Progress value={overallProgress} className="h-3" />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="text-center p-3 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold">{notStartedCount}</div>
              <div className="text-sm text-muted-foreground">Not Started</div>
            </div>
            <div className="text-center p-3 rounded-lg bg-blue-100 dark:bg-blue-900/30">
              <div className="text-2xl font-bold text-blue-700 dark:text-blue-300">{learningCount}</div>
              <div className="text-sm text-blue-600 dark:text-blue-400">Learning</div>
            </div>
            <div className="text-center p-3 rounded-lg bg-orange-100 dark:bg-orange-900/30">
              <div className="text-2xl font-bold text-orange-700 dark:text-orange-300">{needsReviewCount}</div>
              <div className="text-sm text-orange-600 dark:text-orange-400">Needs Review</div>
            </div>
            <div className="text-center p-3 rounded-lg bg-green-100 dark:bg-green-900/30">
              <div className="text-2xl font-bold text-green-700 dark:text-green-300">{secureCount}</div>
              <div className="text-sm text-green-600 dark:text-green-400">Secure</div>
            </div>
          </div>

          <Button onClick={handlePracticeWeakAreas} className="w-full" size="lg">
            <Play className="h-5 w-5 mr-2" />
            Practice Weak Areas
          </Button>
        </CardContent>
      </Card>

      {/* Filters */}
      <div className="flex items-center gap-4">
        <span className="text-sm font-medium">Filter:</span>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Items</SelectItem>
            <SelectItem value="not_started">Not Started</SelectItem>
            <SelectItem value="learning">Learning</SelectItem>
            <SelectItem value="needs_review">Needs Review</SelectItem>
            <SelectItem value="secure">Secure</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Syllabus Items */}
      <Card>
        <CardHeader>
          <CardTitle>Learning Objectives</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {sections.map(section => {
            const sectionItems = filteredItems.filter(i => i.section_id === section.id);
            if (sectionItems.length === 0) return null;

            return (
              <Accordion key={section.id} type="single" collapsible defaultValue={section.id}>
                <AccordionItem value={section.id} className="border rounded-lg px-4">
                  <AccordionTrigger className="hover:no-underline">
                    <div className="flex items-center gap-3">
                      <span className="font-semibold">{section.title}</span>
                      <Badge variant="outline">{sectionItems.length} items</Badge>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="space-y-3 pt-2">
                    {section.description && (
                      <p className="text-sm text-muted-foreground mb-4">{section.description}</p>
                    )}
                    {sectionItems.map(item => (
                      <SyllabusItemRow
                        key={item.id}
                        item={item}
                        mastery={mastery.get(item.id)}
                        getStatusBadge={getStatusBadge}
                        getStatusIcon={getStatusIcon}
                      />
                    ))}
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            );
          })}

          {unsectionedItems.length > 0 && (
            <div className="space-y-3">
              {sections.length > 0 && (
                <h4 className="font-medium text-muted-foreground">Other Items</h4>
              )}
              {unsectionedItems.map(item => (
                <SyllabusItemRow
                  key={item.id}
                  item={item}
                  mastery={mastery.get(item.id)}
                  getStatusBadge={getStatusBadge}
                  getStatusIcon={getStatusIcon}
                />
              ))}
            </div>
          )}

          {filteredItems.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              No items match the selected filter
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

interface SyllabusItemRowProps {
  item: SyllabusItem;
  mastery: MasteryData | undefined;
  getStatusBadge: (status: MasteryData['status'] | undefined) => React.ReactNode;
  getStatusIcon: (status: MasteryData['status'] | undefined) => React.ReactNode;
}

const SyllabusItemRow = ({ item, mastery, getStatusBadge, getStatusIcon }: SyllabusItemRowProps) => {
  const [expanded, setExpanded] = useState(false);
  const progressPercent = (mastery?.mastery_score || 0) * 100;

  return (
    <div className="border rounded-lg p-4 space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          {getStatusIcon(mastery?.status)}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 
                className="font-medium cursor-pointer hover:underline"
                onClick={() => setExpanded(!expanded)}
              >
                {item.title}
              </h4>
              {getStatusBadge(mastery?.status)}
              {item.difficulty && (
                <Badge variant="outline" className="text-xs">
                  {item.difficulty}
                </Badge>
              )}
            </div>
            <div className="mt-2">
              <Progress value={progressPercent} className="h-2" />
            </div>
            {mastery && mastery.attempt_count > 0 && (
              <p className="text-xs text-muted-foreground mt-1">
                {mastery.attempt_count} attempt{mastery.attempt_count !== 1 ? 's' : ''}
                {mastery.last_attempt_at && ` • Last: ${new Date(mastery.last_attempt_at).toLocaleDateString()}`}
              </p>
            )}
          </div>
        </div>
      </div>

      {expanded && (
        <div className="pl-8 space-y-2 border-t pt-3">
          <div>
            <p className="text-sm font-medium">What this covers:</p>
            <RichTextContent content={item.description} className="text-sm text-muted-foreground" />
          </div>
          {item.why_important && (
            <div>
              <p className="text-sm font-medium">Why it's important:</p>
              <RichTextContent content={item.why_important} className="text-sm text-muted-foreground" />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
