// Optional student surveys (grant items 7-9). Allowed values must match the validator in
// public.validate_survey_response (supabase/migrations/2026110606*, 07*, 08*).
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export const SURVEY_PURPOSE =
  "Optional, and every question has \"Prefer not to say\". We use your answers to improve Socratone and to report anonymous totals (for example to funders), where no individual can be identified. Other students never see them.";

export const TARGET_UNIVERSITIES = [
  { value: "cambridge", label: "Cambridge" },
  { value: "oxford", label: "Oxford" },
  { value: "other", label: "Another university" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export const SUBJECTS = [
  { value: "economics", label: "Economics" },
  { value: "mathematics", label: "Mathematics" },
  { value: "land_economy", label: "Land Economy" },
  { value: "natural_sciences", label: "Natural Sciences" },
  { value: "engineering", label: "Engineering" },
  { value: "computer_science", label: "Computer Science" },
  { value: "physics", label: "Physics" },
  { value: "ppe", label: "PPE" },
  { value: "law", label: "Law" },
  { value: "medicine", label: "Medicine" },
  { value: "history", label: "History" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export const SCHOOL_TYPES = [
  { value: "state", label: "State school or college" },
  { value: "grammar", label: "Grammar school" },
  { value: "independent", label: "Independent (private) school" },
  { value: "international", label: "International school" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export const YEAR_GROUPS = [
  { value: "year_12", label: "Year 12 (or equivalent)" },
  { value: "year_13", label: "Year 13 (or equivalent)" },
  { value: "gap_year", label: "Gap year" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export const CONFIDENCE_LABELS: Record<number, string> = {
  1: "Not at all confident",
  2: "Slightly confident",
  3: "Somewhat confident",
  4: "Confident",
  5: "Very confident",
};

export const OFFER_OUTCOMES = [
  { value: "offer", label: "I got an offer" },
  { value: "no_offer", label: "I didn't get an offer" },
  { value: "waiting", label: "Still waiting" },
  { value: "didnt_apply", label: "I didn't apply this year" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export const OFFER_UNIVERSITIES = [
  { value: "cambridge", label: "Cambridge" },
  { value: "oxford", label: "Oxford" },
  { value: "both", label: "Both" },
  { value: "other", label: "Another university" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export type SurveyKey = "onboarding_v1" | "confidence_after_5" | "offer_outcome_2026";

export async function getMySurveyResponse(userId: string, key: SurveyKey) {
  const { data, error } = await supabase
    .from("student_survey_responses")
    .select("response")
    .eq("user_id", userId)
    .eq("survey_key", key)
    .maybeSingle();
  if (error) throw error;
  return (data?.response ?? null) as Record<string, unknown> | null;
}

/** Saves (or replaces) this user's answer. Pass {skipped: true} to record a skip. */
export async function saveSurveyResponse(userId: string, key: SurveyKey, response: Record<string, unknown>) {
  const { error } = await supabase
    .from("student_survey_responses")
    .upsert({ user_id: userId, survey_key: key, response: response as Json }, { onConflict: "user_id,survey_key" });
  if (error) throw error;
}
