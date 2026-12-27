import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, CheckCircle, Link2, HelpCircle, FileQuestion } from "lucide-react";

interface SyllabusItem {
  id: string;
  title: string;
  section_id: string | null;
  difficulty: string | null;
}

interface CoverageData {
  syllabus_item_id: string;
  question_count: number;
  questions: Array<{ id: string; title: string }>;
}

interface Question {
  id: string;
  title: string;
  topic_id: string;
}

interface Topic {
  id: string;
  name: string;
}

interface SyllabusCoverageViewProps {
  courseId: string;
}

export const SyllabusCoverageView = ({ courseId }: SyllabusCoverageViewProps) => {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<SyllabusItem[]>([]);
  const [coverage, setCoverage] = useState<Map<string, CoverageData>>(new Map());
  const [allQuestions, setAllQuestions] = useState<Question[]>([]);
  const [linkedQuestionIds, setLinkedQuestionIds] = useState<Set<string>>(new Set());
  const [topics, setTopics] = useState<Topic[]>([]);
  const [selectedTopicFilter, setSelectedTopicFilter] = useState<string>("all");
  const [questionSyllabusLinks, setQuestionSyllabusLinks] = useState<Map<string, string[]>>(new Map());

  useEffect(() => {
    loadData();
  }, [courseId]);

  const loadData = async () => {
    try {
      // Load syllabus items
      const { data: itemsData, error: itemsError } = await supabase
        .from("syllabus_items")
        .select("id, title, section_id, difficulty")
        .eq("course_id", courseId)
        .eq("is_active", true)
        .order("order_index");

      if (itemsError) throw itemsError;
      setItems(itemsData || []);

      // Load topics for this course
      const { data: topicsData, error: topicsError } = await supabase
        .from("topics")
        .select("id, name")
        .eq("course_id", courseId)
        .eq("is_active", true)
        .order("display_order");

      if (topicsError) throw topicsError;

      setTopics(topicsData || []);
      const topicIds = (topicsData || []).map((t) => t.id);

      // Load all questions for this course via topics
      let questionsData: Question[] = [];
      if (topicIds.length > 0) {
        const { data: questions, error: questionsError } = await supabase
          .from("questions")
          .select("id, title, topic_id")
          .in("topic_id", topicIds)
          // Other parts of the app treat "approved" as the canonical published state.
          // Keep compatibility with older data that may still be "active".
          .in("status", ["approved", "active"]);

        if (questionsError) throw questionsError;
        questionsData = questions || [];
      }
      setAllQuestions(questionsData);

      // Load ALL question-syllabus mappings for questions in this course
      const questionIds = questionsData.map(q => q.id);
      const linkedIds = new Set<string>();
      const questionToSyllabus = new Map<string, string[]>();
      
      if (questionIds.length > 0) {
        const { data: allMappings } = await supabase
          .from("question_syllabus_map")
          .select("question_id, syllabus_item_id")
          .in("question_id", questionIds);
        
        (allMappings || []).forEach((m: any) => {
          linkedIds.add(m.question_id);
          const existing = questionToSyllabus.get(m.question_id) || [];
          existing.push(m.syllabus_item_id);
          questionToSyllabus.set(m.question_id, existing);
        });
      }
      
      setLinkedQuestionIds(linkedIds);
      setQuestionSyllabusLinks(questionToSyllabus);

      // Load mappings for syllabus coverage view
      const itemIds = (itemsData || []).map(i => i.id);
      const coverageMap = new Map<string, CoverageData>();
      
      // Initialize all items with 0 count
      itemIds.forEach(id => {
        coverageMap.set(id, { syllabus_item_id: id, question_count: 0, questions: [] });
      });
      
      if (itemIds.length > 0) {
        const { data: mappings } = await supabase
          .from("question_syllabus_map")
          .select(`
            syllabus_item_id,
            question_id,
            questions:question_id (
              id,
              title
            )
          `)
          .in("syllabus_item_id", itemIds);

        // Count questions per item
        (mappings || []).forEach((m: any) => {
          const existing = coverageMap.get(m.syllabus_item_id);
          if (existing && m.questions) {
            existing.question_count++;
            existing.questions.push(m.questions);
          }
        });
      }

      setCoverage(coverageMap);
    } catch (error) {
      console.error("Error loading coverage data:", error);
    } finally {
      setLoading(false);
    }
  };

  const itemsWithNoQuestions = items.filter(i => (coverage.get(i.id)?.question_count || 0) === 0);
  const totalQuestionLinks = Array.from(coverage.values()).reduce((sum, c) => sum + c.question_count, 0);
  const coveragePercentage = items.length > 0 
    ? ((items.length - itemsWithNoQuestions.length) / items.length) * 100 
    : 0;

  // Question linkage stats
  const questionsWithLinks = allQuestions.filter(q => linkedQuestionIds.has(q.id));
  const questionsWithoutLinks = allQuestions.filter(q => !linkedQuestionIds.has(q.id));
  const questionLinkagePercentage = allQuestions.length > 0
    ? (questionsWithLinks.length / allQuestions.length) * 100
    : 0;

  // Filtered questions for the list view
  const filteredQuestions = selectedTopicFilter === "all" 
    ? allQuestions 
    : allQuestions.filter(q => q.topic_id === selectedTopicFilter);

  // Helper to get syllabus item titles for a question
  const getSyllabusItemsForQuestion = (questionId: string): string[] => {
    const syllabusIds = questionSyllabusLinks.get(questionId) || [];
    return syllabusIds.map(id => {
      const item = items.find(i => i.id === id);
      return item?.title || "Unknown";
    });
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
    <div className="space-y-6">
      {/* Syllabus Coverage Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Link2 className="h-5 w-5" />
            Syllabus Coverage
          </CardTitle>
          <CardDescription>
            How well your questions cover syllabus items
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid md:grid-cols-3 gap-4">
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-3xl font-bold">{items.length}</div>
              <div className="text-sm text-muted-foreground">Syllabus Items</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-3xl font-bold">{totalQuestionLinks}</div>
              <div className="text-sm text-muted-foreground">Question Links</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-3xl font-bold">{Math.round(coveragePercentage)}%</div>
              <div className="text-sm text-muted-foreground">Items Covered</div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>Items with linked questions</span>
              <span>{items.length - itemsWithNoQuestions.length} / {items.length}</span>
            </div>
            <Progress value={coveragePercentage} className="h-2" />
          </div>
        </CardContent>
      </Card>

      {/* Question Linkage - The reverse view */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HelpCircle className="h-5 w-5" />
            Question Linkage
          </CardTitle>
          <CardDescription>
            How many of your questions are linked to syllabus items
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid md:grid-cols-3 gap-4">
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-3xl font-bold">{allQuestions.length}</div>
              <div className="text-sm text-muted-foreground">Total Questions</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-3xl font-bold">{questionsWithLinks.length}</div>
              <div className="text-sm text-muted-foreground">Linked to Syllabus</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-3xl font-bold">{Math.round(questionLinkagePercentage)}%</div>
              <div className="text-sm text-muted-foreground">Questions Linked</div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>Questions with syllabus links</span>
              <span>{questionsWithLinks.length} / {allQuestions.length}</span>
            </div>
            <Progress value={questionLinkagePercentage} className="h-2" />
          </div>
        </CardContent>
      </Card>

      {/* All Questions with Linkage Status */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileQuestion className="h-5 w-5" />
            All Questions
          </CardTitle>
          <CardDescription>
            View all questions and their syllabus linkage status
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Topic Filter */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Filter by topic:</span>
            <Select value={selectedTopicFilter} onValueChange={setSelectedTopicFilter}>
              <SelectTrigger className="w-[250px]">
                <SelectValue placeholder="All topics" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All topics ({allQuestions.length} questions)</SelectItem>
                {topics.map(topic => {
                  const count = allQuestions.filter(q => q.topic_id === topic.id).length;
                  return (
                    <SelectItem key={topic.id} value={topic.id}>
                      {topic.name} ({count})
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          {/* Questions List */}
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {filteredQuestions.length === 0 ? (
              <p className="text-center text-muted-foreground py-4">No questions found</p>
            ) : (
              filteredQuestions.map(question => {
                const isLinked = linkedQuestionIds.has(question.id);
                const linkedItems = getSyllabusItemsForQuestion(question.id);
                const topic = topics.find(t => t.id === question.topic_id);
                
                return (
                  <div 
                    key={question.id} 
                    className={`flex items-start justify-between p-3 border rounded-lg ${
                      isLinked ? 'bg-green-50 dark:bg-green-950/20' : 'bg-orange-50 dark:bg-orange-950/20'
                    }`}
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      {isLinked ? (
                        <CheckCircle className="h-5 w-5 text-green-600 flex-shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="h-5 w-5 text-orange-500 flex-shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="font-medium block truncate">{question.title}</span>
                        {topic && (
                          <span className="text-xs text-muted-foreground">{topic.name}</span>
                        )}
                        {isLinked && linkedItems.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {linkedItems.map((itemTitle, idx) => (
                              <Badge key={idx} variant="secondary" className="text-xs">
                                {itemTitle}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <Badge variant={isLinked ? "default" : "outline"} className="flex-shrink-0 ml-2">
                      {isLinked ? "Linked" : "Not linked"}
                    </Badge>
                  </div>
                );
              })
            )}
          </div>
        </CardContent>
      </Card>

      {/* Questions without syllabus links */}
      {questionsWithoutLinks.length > 0 && (
        <Card className="border-orange-500/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-orange-700 dark:text-orange-400">
              <HelpCircle className="h-5 w-5" />
              Questions Without Syllabus Links ({questionsWithoutLinks.length})
            </CardTitle>
            <CardDescription>
              These questions are not linked to any syllabus items
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {questionsWithoutLinks.map(question => {
                const topic = topics.find(t => t.id === question.topic_id);
                return (
                  <div key={question.id} className="flex items-center justify-between p-3 border rounded-lg bg-orange-50 dark:bg-orange-950/20">
                    <div>
                      <span className="font-medium">{question.title}</span>
                      {topic && (
                        <span className="text-xs text-muted-foreground ml-2">({topic.name})</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Items without questions */}
      {itemsWithNoQuestions.length > 0 && (
        <Card className="border-yellow-500/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-yellow-700 dark:text-yellow-400">
              <AlertTriangle className="h-5 w-5" />
              Items Without Questions ({itemsWithNoQuestions.length})
            </CardTitle>
            <CardDescription>
              These syllabus items have no linked questions
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {itemsWithNoQuestions.map(item => (
                <div key={item.id} className="flex items-center justify-between p-3 border rounded-lg bg-yellow-50 dark:bg-yellow-950/20">
                  <span className="font-medium">{item.title}</span>
                  {item.difficulty && (
                    <Badge variant="outline">{item.difficulty}</Badge>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* All items with coverage */}
      <Card>
        <CardHeader>
          <CardTitle>All Syllabus Items</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {items.map(item => {
              const itemCoverage = coverage.get(item.id);
              const questionCount = itemCoverage?.question_count || 0;
              const hasQuestions = questionCount > 0;

              return (
                <div 
                  key={item.id} 
                  className={`flex items-center justify-between p-3 border rounded-lg ${
                    hasQuestions ? 'bg-green-50 dark:bg-green-950/20' : 'bg-muted/50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {hasQuestions ? (
                      <CheckCircle className="h-5 w-5 text-green-600" />
                    ) : (
                      <AlertTriangle className="h-5 w-5 text-muted-foreground" />
                    )}
                    <span className="font-medium">{item.title}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.difficulty && (
                      <Badge variant="outline">{item.difficulty}</Badge>
                    )}
                    <Badge variant={hasQuestions ? "default" : "secondary"}>
                      {questionCount} question{questionCount !== 1 ? 's' : ''}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};