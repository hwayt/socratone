import { Badge } from "@/components/ui/badge";

/**
 * Marks a draft question. Only admins and course editors can load drafts (the questions RLS shows
 * students approved questions only), so this badge is seen only by people previewing a course.
 */
export const DraftBadge = ({ status }: { status?: string | null }) =>
  status === "draft" ? (
    <Badge
      variant="outline"
      className="text-xs border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100"
    >
      Draft: hidden from students
    </Badge>
  ) : null;
