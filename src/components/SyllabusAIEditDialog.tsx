import { useState, useEffect } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Loader2, Trash2, Edit2, Sparkles, Check, X } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";

interface ProposedChange {
  action: "delete" | "modify" | "keep";
  id: string;
  original_text: string;
  new_text?: string;
  reason: string;
  selected?: boolean;
}

interface SyllabusAIEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmitPrompt: (prompt: string) => Promise<void>;
  onApplyChanges: (changes: ProposedChange[]) => Promise<void>;
  proposedChanges: ProposedChange[] | null;
  summary: string | null;
  isLoading: boolean;
  isApplying: boolean;
}

export function SyllabusAIEditDialog({
  open,
  onOpenChange,
  onSubmitPrompt,
  onApplyChanges,
  proposedChanges,
  summary,
  isLoading,
  isApplying,
}: SyllabusAIEditDialogProps) {
  const [prompt, setPrompt] = useState("");
  const [selectedChanges, setSelectedChanges] = useState<Set<string>>(new Set());

  // Filter to only show actionable changes (delete or modify, not keep)
  const actionableChanges = proposedChanges?.filter(c => c.action !== "keep") ?? [];

  const handleSubmit = async () => {
    if (!prompt.trim()) return;
    await onSubmitPrompt(prompt);
  };

  const handleApply = async () => {
    if (!actionableChanges.length) return;
    const changesToApply = actionableChanges.filter(c => selectedChanges.has(c.id));
    await onApplyChanges(changesToApply);
    setPrompt("");
    setSelectedChanges(new Set());
  };

  const handleReset = () => {
    setPrompt("");
    setSelectedChanges(new Set());
  };

  const toggleChange = (id: string) => {
    const newSelected = new Set(selectedChanges);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedChanges(newSelected);
  };

  const selectAll = () => {
    setSelectedChanges(new Set(actionableChanges.map(c => c.id)));
  };

  const deselectAll = () => {
    setSelectedChanges(new Set());
  };

  // Initialize selection when actionable changes come in
  useEffect(() => {
    if (actionableChanges.length > 0) {
      setSelectedChanges(new Set(actionableChanges.map(c => c.id)));
    }
  }, [proposedChanges]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Edit Syllabus with AI
          </DialogTitle>
          <DialogDescription>
            Describe how you'd like to modify your syllabus. The AI will suggest changes for your approval.
          </DialogDescription>
        </DialogHeader>

        {!proposedChanges ? (
          // Prompt input view
          <div className="space-y-4 py-4">
            <Textarea
              placeholder="e.g., 'Remove all items about audio/visual RGB representation' or 'Focus only on binary arithmetic topics' or 'Simplify items about data conversion'"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="min-h-[120px]"
              disabled={isLoading}
            />
            <div className="text-xs text-muted-foreground">
              <strong>Examples:</strong>
              <ul className="list-disc list-inside mt-1 space-y-1">
                <li>"We don't need to know about floating point representation"</li>
                <li>"Remove anything related to networking"</li>
                <li>"Keep only topics about binary and hexadecimal"</li>
              </ul>
            </div>
          </div>
        ) : (
          // Changes preview view
          <div className="flex-1 min-h-0 space-y-4 py-4">
            {summary && (
              <div className="p-3 rounded-lg bg-muted text-sm">
                <strong>Summary:</strong> {summary}
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                {actionableChanges.length} change{actionableChanges.length !== 1 ? "s" : ""} proposed
              </span>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={selectAll}>
                  Select All
                </Button>
                <Button variant="ghost" size="sm" onClick={deselectAll}>
                  Deselect All
                </Button>
              </div>
            </div>

            <ScrollArea className="h-[300px] pr-4">
              <div className="space-y-3">
                {actionableChanges.map((change) => (
                  <div
                    key={change.id}
                    className={`p-3 rounded-lg border transition-colors ${
                      selectedChanges.has(change.id) 
                        ? "border-primary bg-primary/5" 
                        : "border-border bg-card"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <Checkbox
                        checked={selectedChanges.has(change.id)}
                        onCheckedChange={() => toggleChange(change.id)}
                        className="mt-1"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2">
                          {change.action === "delete" ? (
                            <Badge variant="destructive" className="gap-1">
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="gap-1">
                              <Edit2 className="h-3 w-3" />
                              Modify
                            </Badge>
                          )}
                        </div>
                        
                        <div className="space-y-2 text-sm">
                          <div className={change.action === "delete" ? "line-through text-muted-foreground" : ""}>
                            <span className="text-xs text-muted-foreground">Original: </span>
                            {change.original_text}
                          </div>
                          
                          {change.action === "modify" && change.new_text && (
                            <div className="text-primary">
                              <span className="text-xs text-muted-foreground">New: </span>
                              {change.new_text}
                            </div>
                          )}
                          
                          <div className="text-xs text-muted-foreground italic">
                            {change.reason}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>
        )}

        <DialogFooter className="gap-2">
          {proposedChanges ? (
            <>
              <Button variant="outline" onClick={handleReset} disabled={isApplying}>
                <X className="h-4 w-4 mr-2" />
                Start Over
              </Button>
              <Button 
                onClick={handleApply} 
                disabled={selectedChanges.size === 0 || isApplying}
              >
                {isApplying ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Check className="h-4 w-4 mr-2" />
                )}
                Apply {selectedChanges.size} Change{selectedChanges.size !== 1 ? "s" : ""}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
                Cancel
              </Button>
              <Button onClick={handleSubmit} disabled={!prompt.trim() || isLoading}>
                {isLoading ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 mr-2" />
                )}
                Analyze Syllabus
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
