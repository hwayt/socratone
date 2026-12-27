// Dashboard card for follow-up surveys (grant items 8 and 9). The server decides which surveys, if
// any, are due (get_my_survey_prompts); they're shown one at a time. "Not now" records a skip so
// that survey isn't shown again.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { ConfidenceScale } from "@/components/ConfidenceScale";
import { OFFER_OUTCOMES, OFFER_UNIVERSITIES, SURVEY_PURPOSE, saveSurveyResponse, type SurveyKey } from "@/lib/surveys";

interface SurveyPromptCardProps {
  userId: string;
}

const KNOWN: SurveyKey[] = ["offer_outcome_2026", "confidence_after_5"];
const MAX_COMMENT = 1000;

export const SurveyPromptCard = ({ userId }: SurveyPromptCardProps) => {
  const [due, setDue] = useState<SurveyKey[]>([]);
  const [saving, setSaving] = useState(false);
  // confidence_after_5
  const [confidence, setConfidence] = useState<number | null>(null);
  // offer_outcome_2026
  const [outcome, setOutcome] = useState("");
  const [university, setUniversity] = useState("");
  const [comment, setComment] = useState("");
  const [quoteConsent, setQuoteConsent] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc("get_my_survey_prompts").then(({ data, error }) => {
      // Any error (e.g. not deployed yet): show nothing
      if (cancelled || error || !data) return;
      setDue(data.map((d) => d.survey_key as SurveyKey).filter((k) => KNOWN.includes(k)));
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const current = due[0];

  const submit = async (response: Record<string, unknown>) => {
    if (!current) return;
    setSaving(true);
    try {
      await saveSurveyResponse(userId, current, response);
      if (!response.skipped) toast.success("Thanks, saved");
      setDue((d) => d.slice(1));
    } catch (e) {
      console.error("Couldn't save survey:", e);
      toast.error("That didn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!current) return null;

  const skip = () => submit({ skipped: true });
  const trimmed = comment.trim();

  const header = current === "confidence_after_5"
    ? { title: "You've completed 5 practice questions", lead: "How confident do you feel about your interview now?" }
    : { title: "How did your interviews go?", lead: "If you applied this year, we'd love to know the outcome." };

  return (
    <Card className="mb-8 border-primary/30">
      <CardHeader className="flex flex-row items-start justify-between gap-4 pb-2">
        <div className="space-y-1">
          <CardTitle className="text-base">{header.title}</CardTitle>
          <CardDescription>{header.lead} {SURVEY_PURPOSE}</CardDescription>
        </div>
        <Button variant="ghost" size="icon" aria-label="Not now" onClick={skip} disabled={saving}>
          <X className="h-4 w-4" />
        </Button>
      </CardHeader>

      {current === "confidence_after_5" && (
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="confidence-after-5" className="sr-only">Interview confidence, 1 to 5</Label>
            <ConfidenceScale id="confidence-after-5" value={confidence} onChange={setConfidence} />
          </div>
          <Button onClick={() => submit({ confidence })} disabled={saving || !confidence}>
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Save
          </Button>
          <Button variant="ghost" onClick={skip} disabled={saving}>Not now</Button>
        </CardContent>
      )}

      {current === "offer_outcome_2026" && (
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="offer-outcome">Outcome</Label>
              <Select value={outcome} onValueChange={setOutcome}>
                <SelectTrigger id="offer-outcome"><SelectValue placeholder="Choose" /></SelectTrigger>
                <SelectContent>
                  {OFFER_OUTCOMES.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="offer-university">University (optional)</Label>
              <Select value={university} onValueChange={setUniversity}>
                <SelectTrigger id="offer-university"><SelectValue placeholder="Choose (optional)" /></SelectTrigger>
                <SelectContent>
                  {OFFER_UNIVERSITIES.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="offer-comment">Anything you'd like to tell us about Socratone? (optional)</Label>
            <Textarea
              id="offer-comment"
              value={comment}
              maxLength={MAX_COMMENT}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Please don't include your name or anything that identifies you."
              className="min-h-[80px]"
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              checked={quoteConsent && trimmed.length > 0}
              disabled={trimmed.length === 0}
              onCheckedChange={(c) => setQuoteConsent(c === true)}
              className="mt-0.5"
            />
            <span>
              You may quote my comment anonymously. We'd remove anything that could identify you, and never use your name.
            </span>
          </label>
          <div className="flex gap-2">
            <Button
              onClick={() => submit({
                outcome,
                ...(university ? { university } : {}),
                ...(trimmed ? { comment: trimmed, quote_consent: quoteConsent } : {}),
              })}
              disabled={saving || !outcome}
            >
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save
            </Button>
            <Button variant="ghost" onClick={skip} disabled={saving}>Not now</Button>
          </div>
        </CardContent>
      )}
    </Card>
  );
};
