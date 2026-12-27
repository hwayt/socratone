import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { X, Link2, Check, FileQuestion, Filter } from "lucide-react";

interface Question {
  id: string;
  title: string;
  part_number: number | null;
  parent_question_id: string | null;
  difficulty_hint: number | null;
  topic_name?: string;
}

interface QuestionMapping {
  question_id: string;
  weight: number;
  coverage_type: 'introduces' | 'practises' | 'tests' | null;
}

interface SyllabusQuestionSelectorProps {
  syllabusItemId: string;
  syllabusItemTitle: string;
  courseId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: () => void;
}

export const SyllabusQuestionSelector = ({
  syllabusItemId,
  syllabusItemTitle,
  courseId,
  open,
  onOpenChange,
  onSave
}: SyllabusQuestionSelectorProps) => {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedQuestions, setSelectedQuestions] = useState<QuestionMapping[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showWeights, setShowWeights] = useState(false);
  const [selectedTopicFilter, setSelectedTopicFilter] = useState<string>("all");

  // Get unique topics from questions
  const uniqueTopics = useMemo(() => {
    const topics = new Set<string>();
    questions.forEach(q => {
      if (q.topic_name) topics.add(q.topic_name);
    });
    return Array.from(topics).sort();
  }, [questions]);

  // Filter questions by selected topic
  const filteredQuestions = useMemo(() => {
    if (selectedTopicFilter === "all") return questions;
    return questions.filter(q => q.topic_name === selectedTopicFilter);
  }, [questions, selectedTopicFilter]);

  useEffect(() => {
    if (open) {
      loadData();
    }
  }, [open, syllabusItemId, courseId]);

  const loadData = async () => {
    setLoading(true);
    try {
      // Get all parent questions for this course (not child parts)
      const { data: questionsData, error: questionsError } = await supabase
        .from("questions")
        .select(`
          id, 
          title, 
          part_number, 
          parent_question_id, 
          difficulty_hint,
          topics!inner(name, course_id)
        `)
        .eq("topics.course_id", courseId)
        .is("parent_question_id", null)
        .eq("status", "approved")
        .order("title");

      if (questionsError) throw questionsError;

      const formattedQuestions = (questionsData || []).map(q => ({
        id: q.id,
        title: q.title,
        part_number: q.part_number,
        parent_question_id: q.parent_question_id,
        difficulty_hint: q.difficulty_hint,
        topic_name: (q.topics as any)?.name
      }));
      setQuestions(formattedQuestions);

      // Get existing mappings for this syllabus item
      const { data: mappingsData, error: mappingsError } = await supabase
        .from("question_syllabus_map")
        .select("question_id, weight, coverage_type")
        .eq("syllabus_item_id", syllabusItemId);

      if (mappingsError) throw mappingsError;
      setSelectedQuestions(mappingsData || []);
    } catch (error) {
      console.error("Error loading data:", error);
      toast.error("Failed to load questions");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleQuestion = (questionId: string) => {
    const existing = selectedQuestions.find(q => q.question_id === questionId);
    if (existing) {
      setSelectedQuestions(selectedQuestions.filter(q => q.question_id !== questionId));
    } else {
      setSelectedQuestions([...selectedQuestions, { question_id: questionId, weight: 1.0, coverage_type: null }]);
    }
  };

  const handleWeightChange = (questionId: string, weight: number) => {
    setSelectedQuestions(selectedQuestions.map(q =>
      q.question_id === questionId ? { ...q, weight } : q
    ));
  };

  const handleCoverageChange = (questionId: string, coverage_type: 'introduces' | 'practises' | 'tests' | null) => {
    setSelectedQuestions(selectedQuestions.map(q =>
      q.question_id === questionId ? { ...q, coverage_type } : q
    ));
  };

  const handleRemove = (questionId: string) => {
    setSelectedQuestions(selectedQuestions.filter(q => q.question_id !== questionId));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // Upsert first, then remove deselected links, so a failed write can never
      // leave the syllabus item with no links (PK is question_id + syllabus_item_id).
      if (selectedQuestions.length > 0) {
        const mappingsToUpsert = selectedQuestions.map(q => ({
          syllabus_item_id: syllabusItemId,
          question_id: q.question_id,
          weight: q.weight,
          coverage_type: q.coverage_type
        }));

        const { error: upsertError } = await supabase
          .from("question_syllabus_map")
          .upsert(mappingsToUpsert, { onConflict: "question_id,syllabus_item_id" });

        if (upsertError) throw upsertError;
      }

      const { data: existing, error: existingError } = await supabase
        .from("question_syllabus_map")
        .select("question_id")
        .eq("syllabus_item_id", syllabusItemId);
      if (existingError) throw existingError;

      const keep = new Set(selectedQuestions.map(q => q.question_id));
      const toRemove = (existing || []).map(r => r.question_id).filter(id => !keep.has(id));
      if (toRemove.length > 0) {
        const { error: deleteError } = await supabase
          .from("question_syllabus_map")
          .delete()
          .eq("syllabus_item_id", syllabusItemId)
          .in("question_id", toRemove);
        if (deleteError) throw deleteError;
      }

      toast.success("Questions linked successfully");
      onSave();
      onOpenChange(false);
    } catch (error) {
      console.error("Error saving mappings:", error);
      toast.error("Failed to save question links");
    } finally {
      setSaving(false);
    }
  };

  const getQuestionById = (id: string) => questions.find(q => q.id === id);

  const getDifficultyLabel = (difficulty: number | null) => {
    switch (difficulty) {
      case 1: return 'Very Easy';
      case 2: return 'Easy';
      case 3: return 'Medium';
      case 4: return 'Hard';
      case 5: return 'Very Hard';
      default: return 'N/A';
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-5 w-5" />
            Link Questions to Syllabus Item
          </DialogTitle>
          <DialogDescription>
            Select questions that cover "{syllabusItemTitle}"
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex-1 flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          </div>
        ) : (
          <div className="flex-1 overflow-hidden flex flex-col gap-4">
            {/* Topic Filter */}
            <div className="flex items-center gap-2 mb-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <Label className="text-sm text-muted-foreground">Filter by topic:</Label>
              <Select value={selectedTopicFilter} onValueChange={setSelectedTopicFilter}>
                <SelectTrigger className="w-[200px] h-8">
                  <SelectValue placeholder="All topics" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All topics</SelectItem>
                  {uniqueTopics.map(topic => (
                    <SelectItem key={topic} value={topic}>{topic}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Question Search/Select */}
            <div className="border rounded-lg">
              <Command className="rounded-lg">
                <CommandInput placeholder="Search questions..." />
                <CommandList>
                  <CommandEmpty>No questions found.</CommandEmpty>
                  <CommandGroup>
                    <ScrollArea className="h-[200px]">
                      {filteredQuestions.map(question => {
                        const isSelected = selectedQuestions.some(q => q.question_id === question.id);
                        return (
                          <CommandItem
                            key={question.id}
                            value={question.title}
                            onSelect={() => handleToggleQuestion(question.id)}
                            className="flex items-center gap-2"
                          >
                            <div className={`h-4 w-4 border rounded flex items-center justify-center ${isSelected ? 'bg-primary border-primary' : 'border-input'}`}>
                              {isSelected && <Check className="h-3 w-3 text-primary-foreground" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <span className="truncate block">{question.title}</span>
                              {question.topic_name && (
                                <span className="text-xs text-muted-foreground">{question.topic_name}</span>
                              )}
                            </div>
                            <Badge variant="outline" className="shrink-0">
                              {getDifficultyLabel(question.difficulty_hint)}
                            </Badge>
                          </CommandItem>
                        );
                      })}
                    </ScrollArea>
                  </CommandGroup>
                </CommandList>
              </Command>
            </div>

            {/* Selected Questions */}
            <div className="flex-1 overflow-hidden flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <Label className="flex items-center gap-2">
                  <FileQuestion className="h-4 w-4" />
                  Selected Questions ({selectedQuestions.length})
                </Label>
                {selectedQuestions.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowWeights(!showWeights)}
                  >
                    {showWeights ? "Hide Weights" : "Show Weights"}
                  </Button>
                )}
              </div>
              
              <ScrollArea className="flex-1 border rounded-lg p-2">
                {selectedQuestions.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <FileQuestion className="h-8 w-8 mx-auto mb-2 opacity-50" />
                    <p className="text-sm">No questions selected</p>
                    <p className="text-xs">Click on questions above to link them</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedQuestions.map(mapping => {
                      const question = getQuestionById(mapping.question_id);
                      if (!question) return null;

                      return (
                        <div key={mapping.question_id} className="p-3 border rounded-lg space-y-2 bg-muted/30">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <span className="font-medium truncate block">{question.title}</span>
                              {question.topic_name && (
                                <span className="text-xs text-muted-foreground">{question.topic_name}</span>
                              )}
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemove(mapping.question_id)}
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>

                          {showWeights && (
                            <div className="space-y-3 pt-2 border-t">
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <Label className="text-sm">Weight</Label>
                                  <span className="text-sm font-mono">{mapping.weight.toFixed(2)}</span>
                                </div>
                                <Slider
                                  value={[mapping.weight]}
                                  onValueChange={([v]) => handleWeightChange(mapping.question_id, v)}
                                  min={0.25}
                                  max={1.5}
                                  step={0.05}
                                  className="w-full"
                                />
                              </div>
                              <div className="space-y-2">
                                <Label className="text-sm">Coverage Type</Label>
                                <div className="flex gap-2">
                                  {(['introduces', 'practises', 'tests'] as const).map(type => (
                                    <Button
                                      key={type}
                                      variant={mapping.coverage_type === type ? "default" : "outline"}
                                      size="sm"
                                      onClick={() => handleCoverageChange(
                                        mapping.question_id,
                                        mapping.coverage_type === type ? null : type
                                      )}
                                    >
                                      {type}
                                    </Button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </ScrollArea>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save Links"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};