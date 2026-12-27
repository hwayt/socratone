import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, Trash2, FileText, Info, ChevronDown, ChevronRight, ArrowUp, ArrowDown, Type } from "lucide-react";
import { ImageUpload } from "@/components/ImageUpload";
import { ContentRenderer } from "@/components/ContentRenderer";
import { LatexRenderer } from "@/components/LatexRenderer";
import RichTextContent from "@/components/RichTextContent";
import RichTextEditorCompact from "@/components/RichTextEditorCompact";

interface Hint {
  text: string;
  format: 'plain' | 'latex';
  images: string[];
}

export interface SharedTextSection {
  text: string;
  format: 'plain' | 'latex';
  appliesTo: 'all' | number[]; // 'all' or array of part numbers (1-indexed)
}

export interface QuestionPart {
  id?: string; // Database ID - must be preserved for existing parts
  partNumber: number;
  questionText: string;
  questionFormat: 'plain' | 'latex';
  questionImages: string[];
  hints: Hint[];
  modelAnswer: string;
  answerFormat: 'plain' | 'latex';
  answerImages: string[];
  notesToGpt?: string;
}

interface MultipartQuestionFormProps {
  parts: QuestionPart[];
  onPartsChange: (parts: QuestionPart[]) => void;
  // Legacy single shared text (for backwards compatibility)
  parentQuestionText: string;
  onParentQuestionTextChange: (text: string) => void;
  parentQuestionFormat: 'plain' | 'latex';
  onParentQuestionFormatChange: (format: 'plain' | 'latex') => void;
  // New multiple shared text sections
  sharedTextSections?: SharedTextSection[];
  onSharedTextSectionsChange?: (sections: SharedTextSection[]) => void;
}

export const MultipartQuestionForm = ({ 
  parts, 
  onPartsChange, 
  parentQuestionText, 
  onParentQuestionTextChange,
  parentQuestionFormat,
  onParentQuestionFormatChange,
  sharedTextSections = [],
  onSharedTextSectionsChange
}: MultipartQuestionFormProps) => {
  const [expandedParts, setExpandedParts] = useState<Set<number>>(new Set(parts.map((_, i) => i)));
  const [expandedSharedSections, setExpandedSharedSections] = useState<Set<number>>(new Set([0]));

  // Editor mode is UI-only: "Rich" (WYSIWYG) vs "LaTeX" (raw)
  const [questionEditorModes, setQuestionEditorModes] = useState<Record<number, 'rich' | 'latex'>>({});
  const [answerEditorModes, setAnswerEditorModes] = useState<Record<number, 'rich' | 'latex'>>({});
  // Hint editor modes: keyed by "partIndex-hintIndex"
  const [hintEditorModes, setHintEditorModes] = useState<Record<string, 'rich' | 'latex'>>({});
  // Shared text section editor modes
  const [sharedTextEditorModes, setSharedTextEditorModes] = useState<Record<number, 'rich' | 'latex'>>({});

  const togglePart = (index: number) => {
    setExpandedParts(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const toggleSharedSection = (index: number) => {
    setExpandedSharedSections(prev => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const collapseAll = () => setExpandedParts(new Set());
  const expandAll = () => setExpandedParts(new Set(parts.map((_, i) => i)));

  const addPart = () => {
    const newPart: QuestionPart = {
      partNumber: parts.length + 1,
      questionText: "",
      questionFormat: 'plain',
      questionImages: [],
      hints: [{ text: "", format: 'plain', images: [] }],
      modelAnswer: "",
      answerFormat: 'plain',
      answerImages: [],
      notesToGpt: "",
    };
    onPartsChange([...parts, newPart]);
    setExpandedParts(prev => new Set([...prev, parts.length]));
  };

  const removePart = (index: number) => {
    if (parts.length > 1) {
      const updatedParts = parts.filter((_, i) => i !== index);
      // Renumber parts - but preserve IDs
      updatedParts.forEach((part, i) => {
        part.partNumber = i + 1;
        // ID stays with the part, only partNumber changes
      });
      onPartsChange(updatedParts);
      
      // Update shared text sections to remove references to deleted part
      if (onSharedTextSectionsChange && sharedTextSections.length > 0) {
        const oldPartNumber = parts[index].partNumber;
        const updatedSections = sharedTextSections.map(section => {
          if (section.appliesTo === 'all') return section;
          // Remove the deleted part number and adjust higher numbers down
          const newAppliesTo = (section.appliesTo as number[])
            .filter(n => n !== oldPartNumber)
            .map(n => n > oldPartNumber ? n - 1 : n);
          return { ...section, appliesTo: newAppliesTo.length > 0 ? newAppliesTo : 'all' as const };
        });
        onSharedTextSectionsChange(updatedSections);
      }
    }
  };

  const movePart = (index: number, direction: 'up' | 'down') => {
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= parts.length) return;
    
    // Create a deep copy to avoid mutation issues - PRESERVE id field
    const updatedParts = parts.map(part => ({ 
      ...part, 
      id: part.id, // Explicitly preserve database ID
      hints: [...part.hints.map(h => ({ ...h, images: [...h.images] }))] 
    }));
    
    // Swap the parts
    const temp = updatedParts[index];
    updatedParts[index] = updatedParts[newIndex];
    updatedParts[newIndex] = temp;
    
    // Renumber parts (on the new copies) - IDs stay with original parts
    updatedParts.forEach((part, i) => {
      part.partNumber = i + 1;
    });
    
    onPartsChange(updatedParts);
    
    // Update expanded state to follow the moved part
    setExpandedParts(prev => {
      const next = new Set<number>();
      prev.forEach(i => {
        if (i === index) next.add(newIndex);
        else if (i === newIndex) next.add(index);
        else next.add(i);
      });
      return next;
    });
  };

  const updatePart = (index: number, field: keyof QuestionPart, value: any) => {
    const updatedParts = [...parts];
    updatedParts[index] = { ...updatedParts[index], [field]: value };
    onPartsChange(updatedParts);
  };

  const addHintToPart = (partIndex: number) => {
    const updatedParts = [...parts];
    updatedParts[partIndex].hints.push({ text: "", format: 'plain', images: [] });
    onPartsChange(updatedParts);
  };

  const removeHintFromPart = (partIndex: number, hintIndex: number) => {
    const updatedParts = [...parts];
    updatedParts[partIndex].hints = updatedParts[partIndex].hints.filter((_, i) => i !== hintIndex);
    // If no hints left, add an empty one
    if (updatedParts[partIndex].hints.length === 0) {
      updatedParts[partIndex].hints = [{ text: "", format: 'plain', images: [] }];
    }
    onPartsChange(updatedParts);
  };

  const updateHint = (partIndex: number, hintIndex: number, field: keyof Hint, value: any) => {
    const updatedParts = [...parts];
    updatedParts[partIndex].hints[hintIndex] = {
      ...updatedParts[partIndex].hints[hintIndex],
      [field]: value
    };
    onPartsChange(updatedParts);
  };

  // Shared text section handlers
  const addSharedTextSection = () => {
    if (!onSharedTextSectionsChange) return;
    const newSection: SharedTextSection = {
      text: "",
      format: 'plain',
      appliesTo: 'all'
    };
    const newSections = [...sharedTextSections, newSection];
    onSharedTextSectionsChange(newSections);
    setExpandedSharedSections(prev => new Set([...prev, newSections.length - 1]));
  };

  const removeSharedTextSection = (index: number) => {
    if (!onSharedTextSectionsChange) return;
    const updatedSections = sharedTextSections.filter((_, i) => i !== index);
    onSharedTextSectionsChange(updatedSections);
  };

  const updateSharedTextSection = (index: number, field: keyof SharedTextSection, value: any) => {
    if (!onSharedTextSectionsChange) return;
    const updatedSections = [...sharedTextSections];
    updatedSections[index] = { ...updatedSections[index], [field]: value };
    onSharedTextSectionsChange(updatedSections);
  };

  const patchSharedTextSection = (index: number, patch: Partial<SharedTextSection>) => {
    if (!onSharedTextSectionsChange) return;
    const updatedSections = [...sharedTextSections];
    updatedSections[index] = { ...updatedSections[index], ...patch };
    onSharedTextSectionsChange(updatedSections);
  };

  const togglePartForSection = (sectionIndex: number, partNumber: number) => {
    if (!onSharedTextSectionsChange) return;
    const section = sharedTextSections[sectionIndex];
    
    if (section.appliesTo === 'all') {
      // If currently "all", switch to all parts except this one
      const allExceptThis = parts.map(p => p.partNumber).filter(n => n !== partNumber);
      updateSharedTextSection(sectionIndex, 'appliesTo', allExceptThis);
    } else {
      const currentParts = section.appliesTo as number[];
      if (currentParts.includes(partNumber)) {
        // Remove this part
        const newParts = currentParts.filter(n => n !== partNumber);
        updateSharedTextSection(sectionIndex, 'appliesTo', newParts.length > 0 ? newParts : 'all');
      } else {
        // Add this part
        updateSharedTextSection(sectionIndex, 'appliesTo', [...currentParts, partNumber].sort((a, b) => a - b));
      }
    }
  };

  const setAllPartsForSection = (sectionIndex: number) => {
    if (!onSharedTextSectionsChange) return;
    updateSharedTextSection(sectionIndex, 'appliesTo', 'all');
  };

  const isPartSelectedForSection = (section: SharedTextSection, partNumber: number): boolean => {
    if (section.appliesTo === 'all') return true;
    return (section.appliesTo as number[]).includes(partNumber);
  };

  // Check if we're using the new shared text sections system
  const useNewSharedTextSystem = onSharedTextSectionsChange !== undefined;

  return (
    <div className="space-y-6">
      <Card className="border-blue-200 bg-blue-50/50 dark:border-blue-900 dark:bg-blue-950/20">
        <CardContent className="pt-6">
          <div className="flex gap-3">
            <Info className="h-5 w-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
            <div className="space-y-2 text-sm">
              <p className="font-medium text-blue-900 dark:text-blue-100">
                Creating Multipart Questions
              </p>
              <p className="text-blue-800 dark:text-blue-200">
                Add all parts of your question below. You can add shared context text that appears before specific parts. Each part has its own question text that is distinct from the shared context.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Shared Question Text Sections */}
      {useNewSharedTextSystem ? (
        <Card className="border-primary/20">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Type className="h-5 w-5" />
                  Shared Context Text
                </CardTitle>
                <CardDescription className="mt-1.5">
                  Add context or question stems that appear before specific parts. This is NOT the question itself - each part has its own question text below.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addSharedTextSection}
              >
                <Plus className="h-4 w-4 mr-1" />
                Add Shared Text
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {sharedTextSections.length === 0 ? (
              <div className="text-center py-6 text-muted-foreground border-2 border-dashed rounded-lg">
                <Type className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p>No shared context text yet.</p>
                <p className="text-sm">Add shared text that will appear before question parts.</p>
              </div>
            ) : (
              sharedTextSections.map((section, sectionIndex) => (
                <Collapsible
                  key={sectionIndex}
                  open={expandedSharedSections.has(sectionIndex)}
                  onOpenChange={() => toggleSharedSection(sectionIndex)}
                >
                  <Card className="border-primary/10 bg-primary/5">
                    <CollapsibleTrigger asChild>
                      <CardHeader className="cursor-pointer select-none py-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 flex-1">
                            {expandedSharedSections.has(sectionIndex) ? (
                              <ChevronDown className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-muted-foreground" />
                            )}
                            <span className="font-medium text-sm">
                              Shared Text {sectionIndex + 1}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {section.appliesTo === 'all' 
                                ? '(All parts)' 
                                : `(Parts ${(section.appliesTo as number[]).join(', ')})`}
                            </span>
                            {!expandedSharedSections.has(sectionIndex) && section.text && (
                              <span className="text-sm text-muted-foreground truncate max-w-[250px]">
                                — {section.text.slice(0, 40)}{section.text.length > 40 ? '...' : ''}
                              </span>
                            )}
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeSharedTextSection(sectionIndex);
                            }}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardHeader>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <CardContent className="space-y-4 pt-0">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Label>Shared Context Text</Label>
                            <Select
                              value={sharedTextEditorModes[sectionIndex] ?? 'rich'}
                              onValueChange={(value: 'rich' | 'latex') => {
                                setSharedTextEditorModes((prev) => ({ ...prev, [sectionIndex]: value }));
                                if (section.format !== 'latex') updateSharedTextSection(sectionIndex, 'format', 'latex');
                              }}
                            >
                              <SelectTrigger className="w-[140px]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="z-50 bg-popover">
                                <SelectItem value="rich">Rich</SelectItem>
                                <SelectItem value="latex">LaTeX</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          {(sharedTextEditorModes[sectionIndex] ?? 'rich') === 'rich' ? (
                            <RichTextEditorCompact
                              content={section.text}
                              onChange={(text) => {
                                patchSharedTextSection(sectionIndex, { text, format: 'latex' });
                              }}
                              placeholder="E.g., 'Consider the function f(x) = x² + 3x - 4' - This context will show before the selected parts"
                              rows={4}
                            />
                          ) : (
                            <Textarea
                              value={section.text || ''}
                              onChange={(e) => {
                                patchSharedTextSection(sectionIndex, { text: e.target.value, format: 'latex' });
                              }}
                              placeholder="Enter LaTeX (use $...$ for inline maths, $$...$$ for display)"
                              rows={6}
                              className="font-mono min-h-[150px]"
                            />
                          )}

                          {section.text?.trim() && (
                            <div className="mt-2 p-4 border rounded-md bg-muted/30">
                              <p className="text-xs text-muted-foreground mb-2">Preview:</p>
                              <ContentRenderer text={section.text} format="latex" images={[]} />
                            </div>
                          )}
                        </div>

                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <Label>Show this text before:</Label>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setAllPartsForSection(sectionIndex)}
                              className={section.appliesTo === 'all' ? 'bg-primary/10' : ''}
                            >
                              All Parts
                            </Button>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {parts.map((part) => (
                              <label
                                key={part.partNumber}
                                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border cursor-pointer transition-colors ${
                                  isPartSelectedForSection(section, part.partNumber)
                                    ? 'bg-primary/10 border-primary/30 text-primary'
                                    : 'bg-muted/30 border-border hover:bg-muted/50'
                                }`}
                              >
                                <Checkbox
                                  checked={isPartSelectedForSection(section, part.partNumber)}
                                  onCheckedChange={() => togglePartForSection(sectionIndex, part.partNumber)}
                                />
                                <span className="text-sm font-medium">Part {part.partNumber}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      </CardContent>
                    </CollapsibleContent>
                  </Card>
                </Collapsible>
              ))
            )}
          </CardContent>
        </Card>
      ) : (
        /* Legacy single shared question text */
        <Card className="border-primary/20">
          <CardHeader>
            <CardTitle>Shared Question Text</CardTitle>
            <CardDescription>
              This text will appear at the top of every part. Use this for the main question stem that applies to all parts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Format</Label>
              <Select
                value={parentQuestionFormat}
                onValueChange={onParentQuestionFormatChange}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="plain">Plain Text</SelectItem>
                  <SelectItem value="latex">LaTeX</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Shared Question Text (Optional)</Label>
              <Textarea
                value={parentQuestionText}
                onChange={(e) => onParentQuestionTextChange(e.target.value)}
                placeholder="E.g., 'Consider the function f(x) = x² + 3x - 4' - This will show before each part"
                rows={6}
              />
              {parentQuestionText && (
                <div className="mt-2 p-4 border rounded-md bg-muted/30">
                  <p className="text-xs text-muted-foreground mb-2">Preview:</p>
                  <ContentRenderer
                    text={parentQuestionText}
                    format={parentQuestionFormat}
                    images={[]}
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Collapse/Expand All buttons */}
      {parts.length > 1 && (
        <div className="flex gap-2 justify-end">
          <Button type="button" variant="outline" size="sm" onClick={collapseAll}>
            Collapse All
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={expandAll}>
            Expand All
          </Button>
        </div>
      )}

      {parts.map((part, partIndex) => (
        <Collapsible
          key={partIndex}
          open={expandedParts.has(partIndex)}
          onOpenChange={() => togglePart(partIndex)}
        >
          <Card>
            <CollapsibleTrigger asChild>
              <CardHeader className="cursor-pointer select-none">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 flex-1">
                    {expandedParts.has(partIndex) ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    )}
                    <FileText className="h-5 w-5" />
                    <CardTitle className="text-base">Part {part.partNumber}</CardTitle>
                    {!expandedParts.has(partIndex) && part.questionText && (
                      <span className="text-sm text-muted-foreground truncate max-w-[300px]">
                        — {part.questionText.slice(0, 50)}{part.questionText.length > 50 ? '...' : ''}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {/* Move buttons - only show when collapsed and multiple parts */}
                    {!expandedParts.has(partIndex) && parts.length > 1 && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            movePart(partIndex, 'up');
                          }}
                          disabled={partIndex === 0}
                          className="h-8 w-8 p-0"
                          title="Move up"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            movePart(partIndex, 'down');
                          }}
                          disabled={partIndex === parts.length - 1}
                          className="h-8 w-8 p-0"
                          title="Move down"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                    {parts.length > 1 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          removePart(partIndex);
                        }}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
                {expandedParts.has(partIndex) && (
                  <CardDescription>The specific question text and answer for Part {part.partNumber} (distinct from shared context above)</CardDescription>
                )}
              </CardHeader>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent className="space-y-6 pt-0">
                {/* Question Section */}
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label>Part {part.partNumber} Question Text *</Label>
                      <Select
                        value={questionEditorModes[partIndex] ?? 'rich'}
                        onValueChange={(value: 'rich' | 'latex') => {
                          setQuestionEditorModes((prev) => ({ ...prev, [partIndex]: value }));
                          // Persist as LaTeX either way (Rich is just a nicer editor for LaTeX)
                          if (part.questionFormat !== 'latex') updatePart(partIndex, 'questionFormat', 'latex');
                        }}
                      >
                        <SelectTrigger className="w-[140px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="z-50 bg-popover">
                          <SelectItem value="rich">Rich</SelectItem>
                          <SelectItem value="latex">LaTeX</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {(questionEditorModes[partIndex] ?? 'rich') === 'rich' ? (
                      <RichTextEditorCompact
                        content={part.questionText}
                        onChange={(text) => updatePart(partIndex, 'questionText', text)}
                        placeholder="Enter the specific question for this part..."
                        rows={6}
                      />
                    ) : (
                      <Textarea
                        value={part.questionText}
                        onChange={(e) => updatePart(partIndex, 'questionText', e.target.value)}
                        placeholder="Enter LaTeX (use $...$ for inline maths, $$...$$ for display)"
                        rows={6}
                        className="font-mono"
                      />
                    )}

                    {part.questionText?.trim() && (
                      <div className="mt-2 p-4 border rounded-md bg-muted/30">
                        <p className="text-xs text-muted-foreground mb-2">Preview:</p>
                        <ContentRenderer text={part.questionText} format="latex" images={[]} />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>Question Images (Optional)</Label>
                    <ImageUpload
                      images={part.questionImages}
                      onImagesChange={(images) => updatePart(partIndex, 'questionImages', images)}
                      maxImages={5}
                    />
                  </div>
                </div>

                {/* Hints Section */}
                <div className="space-y-4 border-t pt-4">
                  <div className="flex items-center justify-between">
                    <Label>Hints (Optional)</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => addHintToPart(partIndex)}
                    >
                      <Plus className="h-4 w-4 mr-1" />
                      Add Hint
                    </Button>
                  </div>

                  {part.hints.map((hint, hintIndex) => {
                    const hintKey = `${partIndex}-${hintIndex}`;
                    const hintEditorMode = hintEditorModes[hintKey] ?? 'rich';
                    return (
                      <Card key={hintIndex} className="bg-muted/30">
                        <CardContent className="pt-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium">Hint {hintIndex + 1}</span>
                            <div className="flex items-center gap-2">
                              <Select
                                value={hintEditorMode}
                                onValueChange={(value: 'rich' | 'latex') => {
                                  setHintEditorModes((prev) => ({ ...prev, [hintKey]: value }));
                                  // Always store as 'latex' format
                                  if (hint.format !== 'latex') updateHint(partIndex, hintIndex, 'format', 'latex');
                                }}
                              >
                                <SelectTrigger className="w-[100px] h-8">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="z-50 bg-popover">
                                  <SelectItem value="rich">Rich</SelectItem>
                                  <SelectItem value="latex">LaTeX</SelectItem>
                                </SelectContent>
                              </Select>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => removeHintFromPart(partIndex, hintIndex)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>

                          {hintEditorMode === 'rich' ? (
                            <RichTextEditorCompact
                              content={hint.text}
                              onChange={(text) => {
                                updateHint(partIndex, hintIndex, 'text', text);
                                updateHint(partIndex, hintIndex, 'format', 'latex');
                              }}
                              placeholder="Enter hint text..."
                              rows={3}
                            />
                          ) : (
                            <Textarea
                              value={hint.text}
                              onChange={(e) => {
                                updateHint(partIndex, hintIndex, 'text', e.target.value);
                                updateHint(partIndex, hintIndex, 'format', 'latex');
                              }}
                              placeholder="Enter LaTeX (use $...$ for inline maths, $$...$$ for display)"
                              rows={3}
                              className="font-mono"
                            />
                          )}
                          {hint.text?.trim() && (
                            <div className="mt-2 p-4 border rounded-md bg-muted/30">
                              <p className="text-xs text-muted-foreground mb-2">Preview:</p>
                              <LatexRenderer content={hint.text} />
                            </div>
                          )}

                          <ImageUpload
                            images={hint.images}
                            onImagesChange={(images) => updateHint(partIndex, hintIndex, 'images', images)}
                            maxImages={3}
                          />
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>

                {/* Model Answer Section */}
                <div className="space-y-4 border-t pt-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label>Model Answer *</Label>
                      <Select
                        value={answerEditorModes[partIndex] ?? 'rich'}
                        onValueChange={(value: 'rich' | 'latex') => {
                          setAnswerEditorModes((prev) => ({ ...prev, [partIndex]: value }));
                          // Persist as LaTeX either way (Rich is just a nicer editor for LaTeX)
                          if (part.answerFormat !== 'latex') updatePart(partIndex, 'answerFormat', 'latex');
                        }}
                      >
                        <SelectTrigger className="w-[140px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="z-50 bg-popover">
                          <SelectItem value="rich">Rich</SelectItem>
                          <SelectItem value="latex">LaTeX</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {(answerEditorModes[partIndex] ?? 'rich') === 'rich' ? (
                      <RichTextEditorCompact
                        content={part.modelAnswer}
                        onChange={(text) => updatePart(partIndex, 'modelAnswer', text)}
                        placeholder="Enter the model answer..."
                        rows={8}
                      />
                    ) : (
                      <Textarea
                        value={part.modelAnswer}
                        onChange={(e) => updatePart(partIndex, 'modelAnswer', e.target.value)}
                        placeholder="Enter LaTeX (use $...$ for inline maths, $$...$$ for display)"
                        rows={8}
                        className="font-mono"
                      />
                    )}

                    {part.modelAnswer?.trim() && (
                      <div className="mt-2 p-4 border rounded-md bg-muted/30">
                        <p className="text-xs text-muted-foreground mb-2">Preview:</p>
                        <ContentRenderer text={part.modelAnswer} format="latex" images={[]} />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>Answer Images (Optional)</Label>
                    <ImageUpload
                      images={part.answerImages}
                      onImagesChange={(images) => updatePart(partIndex, 'answerImages', images)}
                      maxImages={5}
                    />
                  </div>
                </div>

                {/* Notes to GPT Section */}
                <div className="space-y-4 border-t pt-4">
                  <div className="space-y-2">
                    <Label>Notes to GPT (Optional)</Label>
                    <Textarea
                      value={part.notesToGpt || ""}
                      onChange={(e) => updatePart(partIndex, 'notesToGpt', e.target.value)}
                      placeholder="Add any specific instructions for the AI tutor about this part..."
                      rows={4}
                    />
                  </div>
                </div>
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>
      ))}

      <Button
        type="button"
        variant="outline"
        onClick={addPart}
        className="w-full"
      >
        <Plus className="h-4 w-4 mr-2" />
        Add Part {parts.length + 1}
      </Button>
    </div>
  );
};
