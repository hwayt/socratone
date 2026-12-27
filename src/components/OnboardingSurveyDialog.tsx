// Optional "about you" survey (grant item 7): target universities, subject, school type, year group
// and baseline interview confidence. Shown once after the disclaimer; Skip is recorded so it
// doesn't come back, and the dashboard has a link to reopen it.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfidenceScale } from "@/components/ConfidenceScale";
import {
  SCHOOL_TYPES, SUBJECTS, SURVEY_PURPOSE, TARGET_UNIVERSITIES, YEAR_GROUPS, getMySurveyResponse, saveSurveyResponse,
} from "@/lib/surveys";

interface OnboardingSurveyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  /** First automatic showing: closing the dialog counts as Skip so it isn't shown again. */
  closeMeansSkip?: boolean;
}

const pick = (v: unknown) => (typeof v === "string" ? v : "");

export const OnboardingSurveyDialog = ({ open, onOpenChange, userId, closeMeansSkip = false }: OnboardingSurveyDialogProps) => {
  const [targets, setTargets] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [schoolType, setSchoolType] = useState("");
  const [yearGroup, setYearGroup] = useState("");
  const [confidence, setConfidence] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  // Reopened from the dashboard: show what they said before.
  useEffect(() => {
    if (!open || !userId) return;
    getMySurveyResponse(userId, "onboarding_v1")
      .then((r) => {
        if (!r || r.skipped) return;
        setTargets(Array.isArray(r.target_universities) ? (r.target_universities as string[]) : []);
        setSubject(pick(r.subject));
        setSchoolType(pick(r.school_type));
        setYearGroup(pick(r.year_group));
        setConfidence(typeof r.baseline_confidence === "number" ? r.baseline_confidence : null);
      })
      .catch(() => undefined);
  }, [open, userId]);

  const toggleTarget = (value: string, checked: boolean) => {
    setTargets((prev) => {
      if (value === "prefer_not_to_say") return checked ? ["prefer_not_to_say"] : [];
      const rest = prev.filter((t) => t !== "prefer_not_to_say" && t !== value);
      return checked ? [...rest, value] : rest;
    });
  };

  const save = async (skip: boolean) => {
    setSaving(true);
    try {
      const response: Record<string, unknown> = skip
        ? { skipped: true }
        : {
            ...(targets.length ? { target_universities: targets } : {}),
            ...(subject ? { subject } : {}),
            ...(schoolType ? { school_type: schoolType } : {}),
            ...(yearGroup ? { year_group: yearGroup } : {}),
            ...(confidence ? { baseline_confidence: confidence } : {}),
          };
      await saveSurveyResponse(userId, "onboarding_v1", response);
      if (!skip) toast.success("Thanks, saved");
      onOpenChange(false);
    } catch (e) {
      console.error("Couldn't save survey:", e);
      toast.error("That didn't save. You can try again from your dashboard.");
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const selectField = (id: string, label: string, value: string, set: (v: string) => void, options: { value: string; label: string }[]) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={set}>
        <SelectTrigger id={id}><SelectValue placeholder="Choose (optional)" /></SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (saving) return;
        if (!o && closeMeansSkip) save(true);
        else onOpenChange(o);
      }}
    >
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>A bit about you (optional)</DialogTitle>
          <DialogDescription>{SURVEY_PURPOSE}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Where are you applying?</legend>
            <div className="grid grid-cols-2 gap-2">
              {TARGET_UNIVERSITIES.map((u) => (
                <label key={u.value} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={targets.includes(u.value)} onCheckedChange={(c) => toggleTarget(u.value, c === true)} />
                  {u.label}
                </label>
              ))}
            </div>
          </fieldset>

          {selectField("survey-subject", "Subject you're applying for", subject, setSubject, SUBJECTS)}
          {selectField("survey-school", "Type of school", schoolType, setSchoolType, SCHOOL_TYPES)}
          {selectField("survey-year", "Year group", yearGroup, setYearGroup, YEAR_GROUPS)}

          <div className="space-y-1.5">
            <Label htmlFor="survey-confidence">How confident do you feel about your interview right now?</Label>
            <ConfidenceScale id="survey-confidence" value={confidence} onChange={setConfidence} />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => save(true)} disabled={saving}>Skip</Button>
          <Button onClick={() => save(false)} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
