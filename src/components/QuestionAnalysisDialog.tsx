import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Loader2, FileQuestion, CheckCircle2, Target } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

interface SyllabusItem {
  id: string;
  topic_text: string;
  status: string;
}

interface AnalysisResult {
  relevant_items: {
    id: string;
    topic_text: string;
    relevance: "high" | "medium" | "low";
    explanation: string;
  }[];
  summary: string;
  topics_not_covered: string[];
}

interface QuestionAnalysisDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  syllabusItems: SyllabusItem[];
  onHighlightItems?: (itemIds: string[]) => void;
}

export function QuestionAnalysisDialog({
  open,
  onOpenChange,
  syllabusItems,
  onHighlightItems,
}: QuestionAnalysisDialogProps) {
  const [questionText, setQuestionText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);

  const handleAnalyze = async () => {
    if (!questionText.trim()) {
      toast({ title: "Please enter a question", variant: "destructive" });
      return;
    }

    setIsAnalyzing(true);
    try {
      const { data, error } = await supabase.functions.invoke("analyze-question-syllabus", {
        body: {
          questionText: questionText.trim(),
          syllabusItems: syllabusItems.map(item => ({
            id: item.id,
            topic_text: item.topic_text,
          })),
        },
      });

      if (error) throw error;

      if (data.error) {
        toast({ title: "Analysis Error", description: data.error, variant: "destructive" });
        return;
      }

      setResult(data);
      
      // Highlight relevant items in the main view
      if (onHighlightItems && data.relevant_items?.length > 0) {
        onHighlightItems(data.relevant_items.map((item: any) => item.id));
      }
    } catch (error) {
      console.error("Analysis error:", error);
      toast({ title: "Error", description: "Failed to analyze question", variant: "destructive" });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleReset = () => {
    setQuestionText("");
    setResult(null);
    if (onHighlightItems) {
      onHighlightItems([]);
    }
  };

  const handleClose = (open: boolean) => {
    if (!open) {
      handleReset();
    }
    onOpenChange(open);
  };

  const getRelevanceBadgeVariant = (relevance: string) => {
    switch (relevance) {
      case "high": return "default";
      case "medium": return "secondary";
      case "low": return "outline";
      default: return "outline";
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileQuestion className="h-5 w-5" />
            Analyze Question
          </DialogTitle>
          <DialogDescription>
            Paste an example question to see which syllabus topics are relevant for answering it.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-hidden flex flex-col gap-4">
          {!result ? (
            <>
              <Textarea
                placeholder="Paste your example question here...&#10;&#10;For example:&#10;'Discuss the causes and consequences of the French Revolution, focusing on the role of the Enlightenment and economic factors.'"
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                className="min-h-[200px] resize-none"
                disabled={isAnalyzing}
              />
              <p className="text-xs text-muted-foreground">
                Tip: You can paste multiple questions separated by line breaks to analyze them together.
              </p>
            </>
          ) : (
            <ScrollArea className="flex-1 pr-4">
              <div className="space-y-6">
                {/* Summary */}
                <div className="p-4 rounded-lg bg-muted/50">
                  <h4 className="font-medium mb-2 flex items-center gap-2">
                    <Target className="h-4 w-4" />
                    Analysis Summary
                  </h4>
                  <p className="text-sm text-muted-foreground">{result.summary}</p>
                </div>

                {/* Relevant Topics */}
                {result.relevant_items.length > 0 && (
                  <div>
                    <h4 className="font-medium mb-3 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-green-500" />
                      Relevant Syllabus Topics ({result.relevant_items.length})
                    </h4>
                    <div className="space-y-2">
                      {result.relevant_items.map((item, idx) => (
                        <div
                          key={item.id || idx}
                          className="p-3 rounded-lg border bg-card"
                        >
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <p className="text-sm font-medium">{item.topic_text}</p>
                            <Badge variant={getRelevanceBadgeVariant(item.relevance)}>
                              {item.relevance}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">{item.explanation}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Topics Not Covered */}
                {result.topics_not_covered && result.topics_not_covered.length > 0 && (
                  <div>
                    <h4 className="font-medium mb-3 text-amber-600 dark:text-amber-400">
                      Topics Not in Your Syllabus
                    </h4>
                    <p className="text-sm text-muted-foreground mb-2">
                      The question may require knowledge of these topics which aren't currently in your syllabus:
                    </p>
                    <ul className="list-disc list-inside space-y-1">
                      {result.topics_not_covered.map((topic, idx) => (
                        <li key={idx} className="text-sm">{topic}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Original Question */}
                <div className="border-t pt-4">
                  <h4 className="text-xs font-medium text-muted-foreground mb-2">Your Question:</h4>
                  <p className="text-sm whitespace-pre-wrap">{questionText}</p>
                </div>
              </div>
            </ScrollArea>
          )}
        </div>

        <DialogFooter className="gap-2">
          {result ? (
            <>
              <Button variant="outline" onClick={handleReset}>
                Analyze Another
              </Button>
              <Button onClick={() => handleClose(false)}>
                Done
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => handleClose(false)}>
                Cancel
              </Button>
              <Button onClick={handleAnalyze} disabled={isAnalyzing || !questionText.trim()}>
                {isAnalyzing && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {isAnalyzing ? "Analyzing..." : "Analyze Question"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
