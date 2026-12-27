import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Trash2, GripVertical, Layers } from "lucide-react";
import RichTextEditor from "@/components/RichTextEditor";

type ColorTheme = 'pastel_blue' | 'pastel_green' | 'pastel_purple' | 'pastel_yellow' | 'pastel_pink' | 'neutral_grey';

interface AboutBlock {
  id: string;
  heading: string;
  body_content: string;
  color_theme: ColorTheme;
  display_order: number;
  is_enabled: boolean;
}

interface CourseAboutBlocksEditorProps {
  courseId: string;
  onUpdate?: () => void;
}

const COLOR_THEMES: { value: ColorTheme; label: string; preview: string }[] = [
  { value: 'pastel_blue', label: 'Blue', preview: 'bg-blue-50 dark:bg-blue-950/30' },
  { value: 'pastel_green', label: 'Green', preview: 'bg-emerald-50 dark:bg-emerald-950/30' },
  { value: 'pastel_purple', label: 'Purple', preview: 'bg-purple-50 dark:bg-purple-950/30' },
  { value: 'pastel_yellow', label: 'Yellow', preview: 'bg-amber-50 dark:bg-amber-950/30' },
  { value: 'pastel_pink', label: 'Pink', preview: 'bg-pink-50 dark:bg-pink-950/30' },
  { value: 'neutral_grey', label: 'Grey', preview: 'bg-slate-50 dark:bg-slate-900/30' },
];

const MAX_BLOCKS = 6;
const MAX_HEADING_LENGTH = 60;

export const CourseAboutBlocksEditor = ({ courseId, onUpdate }: CourseAboutBlocksEditorProps) => {
  const [blocks, setBlocks] = useState<AboutBlock[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  useEffect(() => {
    loadBlocks();
  }, [courseId]);

  const loadBlocks = async () => {
    try {
      const { data, error } = await supabase
        .from("course_about_blocks")
        .select("*")
        .eq("course_id", courseId)
        .order("display_order");

      if (error) throw error;
      setBlocks((data || []) as AboutBlock[]);
    } catch (error) {
      console.error("Error loading blocks:", error);
      toast.error("Failed to load about blocks");
    } finally {
      setLoading(false);
    }
  };

  const handleAddBlock = async () => {
    if (blocks.length >= MAX_BLOCKS) {
      toast.error(`Maximum ${MAX_BLOCKS} blocks allowed`);
      return;
    }

    try {
      const newOrder = blocks.length;
      const { data, error } = await supabase
        .from("course_about_blocks")
        .insert({
          course_id: courseId,
          heading: "New section",
          body_content: "",
          color_theme: "neutral_grey",
          display_order: newOrder,
          is_enabled: true,
        })
        .select()
        .single();

      if (error) throw error;
      setBlocks([...blocks, data as AboutBlock]);
      toast.success("Block added");
    } catch (error) {
      console.error("Error adding block:", error);
      toast.error("Failed to add block");
    }
  };

  const handleDeleteBlock = async (blockId: string) => {
    try {
      const { error } = await supabase
        .from("course_about_blocks")
        .delete()
        .eq("id", blockId);

      if (error) throw error;
      setBlocks(blocks.filter(b => b.id !== blockId));
      toast.success("Block deleted");
      onUpdate?.();
    } catch (error) {
      console.error("Error deleting block:", error);
      toast.error("Failed to delete block");
    }
  };

  const handleUpdateBlock = (blockId: string, field: keyof AboutBlock, value: any) => {
    setBlocks(blocks.map(b => 
      b.id === blockId ? { ...b, [field]: value } : b
    ));
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      for (const block of blocks) {
        const { error } = await supabase
          .from("course_about_blocks")
          .update({
            heading: block.heading.slice(0, MAX_HEADING_LENGTH),
            body_content: block.body_content,
            color_theme: block.color_theme,
            display_order: block.display_order,
            is_enabled: block.is_enabled,
          })
          .eq("id", block.id);

        if (error) throw error;
      }
      toast.success("About blocks saved");
      onUpdate?.();
    } catch (error) {
      console.error("Error saving blocks:", error);
      toast.error("Failed to save blocks");
    } finally {
      setSaving(false);
    }
  };

  const handleDragStart = (index: number) => {
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;

    const newBlocks = [...blocks];
    const draggedBlock = newBlocks[draggedIndex];
    newBlocks.splice(draggedIndex, 1);
    newBlocks.splice(index, 0, draggedBlock);
    
    // Update display_order
    newBlocks.forEach((block, i) => {
      block.display_order = i;
    });

    setBlocks(newBlocks);
    setDraggedIndex(index);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
  };

  const getColorPreviewClass = (theme: ColorTheme) => {
    return COLOR_THEMES.find(t => t.value === theme)?.preview || '';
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
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-primary" />
          <CardTitle>About This Course</CardTitle>
        </div>
        <CardDescription>
          Create content blocks to describe your course. Drag to reorder.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {blocks.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground border-2 border-dashed rounded-lg">
            <p>No about blocks yet. Add your first block to get started.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {blocks.map((block, index) => (
              <div
                key={block.id}
                draggable
                onDragStart={() => handleDragStart(index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDragEnd={handleDragEnd}
                className={`border rounded-lg p-4 ${getColorPreviewClass(block.color_theme)} ${
                  draggedIndex === index ? 'opacity-50' : ''
                } ${!block.is_enabled ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <div className="cursor-grab pt-2">
                    <GripVertical className="h-5 w-5 text-muted-foreground" />
                  </div>
                  
                  <div className="flex-1 space-y-4">
                    <div className="flex items-center gap-4 flex-wrap">
                      <div className="flex-1 min-w-[200px]">
                        <Label htmlFor={`heading-${block.id}`}>Heading</Label>
                        <Input
                          id={`heading-${block.id}`}
                          value={block.heading}
                          onChange={(e) => handleUpdateBlock(block.id, 'heading', e.target.value.slice(0, MAX_HEADING_LENGTH))}
                          placeholder="Section heading"
                          maxLength={MAX_HEADING_LENGTH}
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                          {block.heading.length}/{MAX_HEADING_LENGTH}
                        </p>
                      </div>
                      
                      <div className="w-32">
                        <Label>Color</Label>
                        <Select
                          value={block.color_theme}
                          onValueChange={(value: ColorTheme) => handleUpdateBlock(block.id, 'color_theme', value)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {COLOR_THEMES.map(theme => (
                              <SelectItem key={theme.value} value={theme.value}>
                                <div className="flex items-center gap-2">
                                  <div className={`w-4 h-4 rounded ${theme.preview}`}></div>
                                  {theme.label}
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="flex items-center gap-2">
                        <Switch
                          checked={block.is_enabled}
                          onCheckedChange={(checked) => handleUpdateBlock(block.id, 'is_enabled', checked)}
                        />
                        <Label className="text-sm">Enabled</Label>
                      </div>

                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDeleteBlock(block.id)}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    <div>
                      <Label>Content</Label>
                      <RichTextEditor
                        content={block.body_content}
                        onChange={(value) => handleUpdateBlock(block.id, 'body_content', value)}
                        placeholder="Describe this section..."
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between pt-4">
          <Button
            variant="outline"
            onClick={handleAddBlock}
            disabled={blocks.length >= MAX_BLOCKS}
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Block
            {blocks.length >= MAX_BLOCKS && ` (max ${MAX_BLOCKS})`}
          </Button>

          <Button onClick={handleSaveAll} disabled={saving}>
            {saving ? "Saving..." : "Save All Blocks"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
