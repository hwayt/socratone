import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { X, ChevronDown, Link2 } from "lucide-react";
import { toast } from "sonner";

interface SyllabusItem {
  id: string;
  title: string;
  section_id: string | null;
  difficulty: string | null;
}

interface SyllabusMapping {
  syllabus_item_id: string;
  weight: number;
  coverage_type: 'introduces' | 'practises' | 'tests' | null;
}

interface SyllabusItemSelectorProps {
  courseId: string;
  questionId: string;
  selectedItems: SyllabusMapping[];
  onChange: (items: SyllabusMapping[]) => void;
  showAdvanced?: boolean;
}

export const SyllabusItemSelector = ({
  courseId,
  questionId,
  selectedItems,
  onChange,
  showAdvanced = false
}: SyllabusItemSelectorProps) => {
  const [items, setItems] = useState<SyllabusItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [showWeights, setShowWeights] = useState(showAdvanced);

  useEffect(() => {
    loadItems();
  }, [courseId]);

  const loadItems = async () => {
    try {
      const { data, error } = await supabase
        .from("syllabus_items")
        .select("id, title, section_id, difficulty")
        .eq("course_id", courseId)
        .eq("is_active", true)
        .order("order_index");

      if (error) throw error;
      setItems(data || []);
    } catch (error) {
      console.error("Error loading syllabus items:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSelect = (itemId: string) => {
    if (selectedItems.find(s => s.syllabus_item_id === itemId)) {
      // Already selected - remove it
      onChange(selectedItems.filter(s => s.syllabus_item_id !== itemId));
    } else {
      // Add new selection (max 5)
      if (selectedItems.length >= 5) {
        toast.error("Maximum 5 syllabus items per question");
        return;
      }
      onChange([...selectedItems, { syllabus_item_id: itemId, weight: 1.0, coverage_type: null }]);
    }
  };

  const handleWeightChange = (itemId: string, weight: number) => {
    onChange(selectedItems.map(s => 
      s.syllabus_item_id === itemId ? { ...s, weight } : s
    ));
  };

  const handleCoverageChange = (itemId: string, coverage_type: 'introduces' | 'practises' | 'tests' | null) => {
    onChange(selectedItems.map(s =>
      s.syllabus_item_id === itemId ? { ...s, coverage_type } : s
    ));
  };

  const handleRemove = (itemId: string) => {
    onChange(selectedItems.filter(s => s.syllabus_item_id !== itemId));
  };

  const getItemById = (id: string) => items.find(i => i.id === id);

  const getDifficultyColor = (difficulty: string | null) => {
    switch (difficulty) {
      case 'intro': return 'bg-green-100 text-green-800';
      case 'core': return 'bg-blue-100 text-blue-800';
      case 'stretch': return 'bg-purple-100 text-purple-800';
      default: return 'bg-muted';
    }
  };

  if (loading) {
    return <div className="text-sm text-muted-foreground">Loading syllabus items...</div>;
  }

  if (items.length === 0) {
    return (
      <div className="text-sm text-muted-foreground italic">
        No syllabus items available. Create syllabus items first in the Syllabus Builder.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Label className="flex items-center gap-2">
          <Link2 className="h-4 w-4" />
          Link to Syllabus Items
        </Label>
        {selectedItems.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowWeights(!showWeights)}
          >
            {showWeights ? "Hide Weights" : "Show Weights"}
          </Button>
        )}
      </div>

      {/* Item Selector */}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="w-full justify-between">
            Select syllabus items ({selectedItems.length}/5)
            <ChevronDown className="h-4 w-4 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[400px] p-0" align="start">
          <Command>
            <CommandInput placeholder="Search syllabus items..." />
            <CommandList>
              <CommandEmpty>No items found.</CommandEmpty>
              <CommandGroup>
                {items.map(item => {
                  const isSelected = selectedItems.some(s => s.syllabus_item_id === item.id);
                  return (
                    <CommandItem
                      key={item.id}
                      value={item.title}
                      onSelect={() => handleSelect(item.id)}
                      className="flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          readOnly
                          className="h-4 w-4"
                        />
                        <span className="truncate">{item.title}</span>
                      </div>
                      {item.difficulty && (
                        <Badge className={getDifficultyColor(item.difficulty)} variant="secondary">
                          {item.difficulty}
                        </Badge>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {/* Selected Items as Chips */}
      {selectedItems.length > 0 && (
        <div className="space-y-3">
          {selectedItems.map(mapping => {
            const item = getItemById(mapping.syllabus_item_id);
            if (!item) return null;

            return (
              <div key={mapping.syllabus_item_id} className="p-3 border rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <Badge 
                      variant="secondary" 
                      className={`shrink-0 ${getDifficultyColor(item.difficulty)}`}
                    >
                      {item.difficulty || 'N/A'}
                    </Badge>
                    <span className="font-medium truncate">{item.title}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemove(mapping.syllabus_item_id)}
                    className="shrink-0"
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
                        onValueChange={([v]) => handleWeightChange(mapping.syllabus_item_id, v)}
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
                              mapping.syllabus_item_id, 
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
    </div>
  );
};
