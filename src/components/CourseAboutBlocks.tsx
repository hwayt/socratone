import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import RichTextContent from "@/components/RichTextContent";

type ColorTheme = 'pastel_blue' | 'pastel_green' | 'pastel_purple' | 'pastel_yellow' | 'pastel_pink' | 'neutral_grey';

interface AboutBlock {
  id: string;
  heading: string;
  body_content: string;
  color_theme: ColorTheme;
  display_order: number;
  is_enabled: boolean;
}

interface CourseAboutBlocksProps {
  courseId: string;
}

const getColorClasses = (theme: ColorTheme): string => {
  const themes: Record<ColorTheme, string> = {
    pastel_blue: 'bg-blue-50 dark:bg-blue-950/30 border-blue-100 dark:border-blue-900/50',
    pastel_green: 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900/50',
    pastel_purple: 'bg-purple-50 dark:bg-purple-950/30 border-purple-100 dark:border-purple-900/50',
    pastel_yellow: 'bg-amber-50 dark:bg-amber-950/30 border-amber-100 dark:border-amber-900/50',
    pastel_pink: 'bg-pink-50 dark:bg-pink-950/30 border-pink-100 dark:border-pink-900/50',
    neutral_grey: 'bg-slate-50 dark:bg-slate-900/30 border-slate-100 dark:border-slate-800/50',
  };
  return themes[theme] || themes.neutral_grey;
};

export const CourseAboutBlocks = ({ courseId }: CourseAboutBlocksProps) => {
  const [blocks, setBlocks] = useState<AboutBlock[]>([]);
  const [loading, setLoading] = useState(true);
  const [openBlocks, setOpenBlocks] = useState<Set<string>>(new Set());

  useEffect(() => {
    loadBlocks();
  }, [courseId]);

  const loadBlocks = async () => {
    try {
      const { data, error } = await supabase
        .from("course_about_blocks")
        .select("*")
        .eq("course_id", courseId)
        .eq("is_enabled", true)
        .order("display_order");

      if (error) throw error;
      // Filter out blocks with empty content
      const filledBlocks = (data || []).filter(b => b.body_content && b.body_content.trim() !== '');
      setBlocks(filledBlocks as AboutBlock[]);
    } catch (error) {
      console.error("Error loading about blocks:", error);
    } finally {
      setLoading(false);
    }
  };

  const toggleBlock = (blockId: string) => {
    setOpenBlocks(prev => {
      const next = new Set(prev);
      if (next.has(blockId)) {
        next.delete(blockId);
      } else {
        next.add(blockId);
      }
      return next;
    });
  };

  if (loading) {
    return null;
  }

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3 mb-8">
      {blocks.map((block) => (
        <Collapsible 
          key={block.id}
          open={openBlocks.has(block.id)}
          onOpenChange={() => toggleBlock(block.id)}
        >
          <div className={`rounded-lg border ${getColorClasses(block.color_theme)}`}>
            <CollapsibleTrigger className="w-full px-4 py-3 flex items-center justify-between text-left hover:opacity-80 transition-opacity">
              <span className="text-base font-semibold">{block.heading}</span>
              <ChevronDown 
                className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${
                  openBlocks.has(block.id) ? 'rotate-180' : ''
                }`} 
              />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="px-4 pb-4">
                <RichTextContent 
                  content={block.body_content} 
                  className="prose prose-sm dark:prose-invert max-w-none"
                />
              </div>
            </CollapsibleContent>
          </div>
        </Collapsible>
      ))}
    </div>
  );
};
