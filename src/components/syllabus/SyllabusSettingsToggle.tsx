import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { BookOpen, Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

interface SyllabusSettingsToggleProps {
  courseId: string;
  onUpdate?: () => void;
}

export const SyllabusSettingsToggle = ({ courseId, onUpdate }: SyllabusSettingsToggleProps) => {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadSetting();
  }, [courseId]);

  const loadSetting = async () => {
    try {
      const { data, error } = await supabase
        .from("courses")
        .select("enable_syllabus_tracking")
        .eq("id", courseId)
        .single();

      if (error) throw error;
      setEnabled(data?.enable_syllabus_tracking || false);
    } catch (error) {
      console.error("Error loading syllabus setting:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = async (value: boolean) => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from("courses")
        .update({ enable_syllabus_tracking: value })
        .eq("id", courseId);

      if (error) throw error;

      setEnabled(value);
      toast.success(value ? "Syllabus tracking enabled" : "Syllabus tracking disabled");
      onUpdate?.();
    } catch (error) {
      console.error("Error updating syllabus setting:", error);
      toast.error("Failed to update setting");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-4">
          <div className="animate-pulse h-6 w-48 bg-muted rounded"></div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookOpen className="h-5 w-5" />
          Syllabus Mastery Tracking
        </CardTitle>
        <CardDescription>
          Track student progress through structured learning objectives
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label htmlFor="syllabus-toggle" className="text-base font-medium">
              Enable Syllabus Tracking
            </Label>
            <p className="text-sm text-muted-foreground">
              {enabled 
                ? "Students can view their progress and practice weak areas" 
                : "Syllabus features are hidden from students"}
            </p>
          </div>
          <Switch
            id="syllabus-toggle"
            checked={enabled}
            onCheckedChange={handleToggle}
            disabled={saving}
          />
        </div>

        {enabled && (
          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription>
              When enabled, you can:
              <ul className="list-disc list-inside mt-2 space-y-1">
                <li>Create learning objectives in the Syllabus Builder</li>
                <li>Link questions to syllabus items</li>
                <li>Students see their mastery progress and can practice weak areas</li>
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {!enabled && (
          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription>
              Syllabus tracking is off. Enable it to:
              <ul className="list-disc list-inside mt-2 space-y-1">
                <li>Define structured learning objectives</li>
                <li>Track student mastery per objective</li>
                <li>Help students identify and practice weak areas</li>
              </ul>
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
};
