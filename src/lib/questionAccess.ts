import { supabase } from "@/integrations/supabase/client";

export interface AvailableQuestion {
  id: string;
  topic_id: string;
  title: string;
  is_free_preview: boolean;
}

export interface TopicQuestionCounts {
  topic_id: string;
  total_questions: number;
  free_questions: number;
  completed_questions: number;
  completed_free_questions: number;
}

// Not in the generated Supabase types until they are regenerated
const rpc = supabase.rpc.bind(supabase) as unknown as (
  name: string,
  args: Record<string, unknown>
) => Promise<{ data: unknown; error: { message: string } | null }>;

/**
 * The whole questions this user can be offered in these topics: free ones, plus paid ones if they
 * have access. Use this for every question list and random picker.
 */
export async function getAvailableQuestions(topicIds: string[]): Promise<AvailableQuestion[]> {
  if (topicIds.length === 0) return [];
  const { data, error } = await rpc("get_available_questions", { p_topic_ids: topicIds });
  if (error) throw new Error(error.message);
  return (data as AvailableQuestion[]) ?? [];
}

export interface DemoQuestion {
  id: string;
  title: string;
  question_text: string;
  question_format: string | null;
  hints: unknown;
  hint_images: unknown;
  model_answer: string;
  answer_format: string | null;
  difficulty_hint: number | null;
}

/** A question from the homepage demo. Works without an account, and returns null for anything else. */
export async function getDemoQuestion(questionId: string): Promise<DemoQuestion | null> {
  const { data, error } = await rpc("get_demo_question", { p_question_id: questionId });
  if (error) throw new Error(error.message);
  return (data as DemoQuestion[])?.[0] ?? null;
}

/**
 * Question counts per topic, paid questions included. A question is a part, or a top-level question
 * with no parts; a top-level question that has parts is only a container and is not counted.
 * Works for free and logged-out users, since it only returns numbers.
 */
export async function getCourseQuestionCounts(courseId: string): Promise<TopicQuestionCounts[]> {
  const { data, error } = await rpc("get_course_question_counts", { p_course_id: courseId });
  if (error) throw new Error(error.message);
  return (data as TopicQuestionCounts[]) ?? [];
}

/** Total questions per course, counted the same way, for the course cards. Courses with none are left out. */
export async function getCoursesQuestionCounts(courseIds: string[]): Promise<Map<string, number>> {
  if (courseIds.length === 0) return new Map();
  const { data, error } = await rpc("get_courses_question_counts", { p_course_ids: courseIds });
  if (error) throw new Error(error.message);
  const rows = (data as { course_id: string; total_questions: number }[]) ?? [];
  return new Map(rows.map((r) => [r.course_id, r.total_questions]));
}

/**
 * Ids of the whole questions this user has attempted. An attempt at any part of a multi-part
 * question counts as an attempt at the whole question.
 */
export async function getAttemptedQuestionIds(userId: string): Promise<Set<string>> {
  const ids = new Set<string>();
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("attempts")
      .select("question_id, questions!attempts_question_id_fkey(parent_question_id)")
      .eq("user_id", userId)
      .range(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const parent = (row.questions as { parent_question_id: string | null } | null)?.parent_question_id;
      ids.add(parent ?? row.question_id);
    }
    if (!data || data.length < pageSize) break;
  }
  return ids;
}

export interface MyQuickStats {
  totalAttempts: number;
  questionsThisWeek: number;
  totalTimeMinutes: number;
  avgConfidence: number | null;
}

/** The dashboard's headline numbers, counted in the database. */
export async function getMyQuickStats(): Promise<MyQuickStats> {
  const { data, error } = await rpc("get_my_quick_stats", {});
  if (error) throw new Error(error.message);
  const row = (data as Record<string, number | string | null>[])?.[0];
  return {
    totalAttempts: Number(row?.total_attempts ?? 0),
    questionsThisWeek: Number(row?.questions_this_week ?? 0),
    totalTimeMinutes: Number(row?.total_time_minutes ?? 0),
    avgConfidence: row?.avg_confidence == null ? null : Number(row.avg_confidence),
  };
}

export interface CreatorRatingStats {
  totalAttempts: number;
  avgConfidence: number | null;
  avgDifficulty: number | null;
  avgQuality: number | null;
}

/** Attempt count and average ratings across the signed-in creator's questions. */
export async function getCreatorRatingStats(): Promise<CreatorRatingStats> {
  const { data, error } = await rpc("get_creator_rating_stats", {});
  if (error) throw new Error(error.message);
  const row = (data as Record<string, number | string | null>[])?.[0];
  const num = (v: number | string | null | undefined) => (v == null ? null : Number(v));
  return {
    totalAttempts: Number(row?.total_attempts ?? 0),
    avgConfidence: num(row?.avg_confidence),
    avgDifficulty: num(row?.avg_difficulty),
    avgQuality: num(row?.avg_quality),
  };
}

export interface QuestionFeedbackSummaryRow {
  question_id: string;
  title: string;
  creator_id: string | null;
  total_ratings: number;
  avg_difficulty: number;
  avg_quality: number;
  avg_confidence: number;
  avg_duration_seconds: number;
  improvement_suggestions: string[];
  student_experiences: string[];
}

/** Per-question rating summaries: your own questions, or all of them for platform admins. */
export async function getQuestionFeedbackSummary(): Promise<QuestionFeedbackSummaryRow[]> {
  const { data, error } = await rpc("get_question_feedback_summary", {});
  if (error) throw new Error(error.message);
  return ((data as Record<string, unknown>[]) ?? []).map((r) => ({
    question_id: r.question_id as string,
    title: r.title as string,
    creator_id: (r.creator_id as string | null) ?? null,
    total_ratings: Number(r.total_ratings),
    avg_difficulty: Number(r.avg_difficulty),
    avg_quality: Number(r.avg_quality),
    avg_confidence: Number(r.avg_confidence),
    avg_duration_seconds: Number(r.avg_duration_seconds),
    improvement_suggestions: (r.improvement_suggestions as string[]) ?? [],
    student_experiences: (r.student_experiences as string[]) ?? [],
  }));
}

/** Average confidence per topic, in one request: your own ratings, or everyone's if you edit the course. */
export async function getTopicConfidence(topicIds: string[]): Promise<Map<string, number>> {
  if (topicIds.length === 0) return new Map();
  const { data, error } = await rpc("get_topic_confidence", { p_topic_ids: topicIds });
  if (error) throw new Error(error.message);
  const rows = (data as { topic_id: string; avg_confidence: number | string }[]) ?? [];
  return new Map(rows.map((row) => [row.topic_id, Number(row.avg_confidence)]));
}

export interface AdminUserRatingStats {
  avg_difficulty: number | null;
  avg_quality: number | null;
  avg_confidence: number | null;
  questions_reviewed: number;
}

/** Per-user rating averages for the admin Users tab, computed in the database. Admins only. */
export async function getAdminUserRatingStats(): Promise<Map<string, AdminUserRatingStats>> {
  const { data, error } = await rpc("get_admin_user_rating_stats", {});
  if (error) throw new Error(error.message);
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const rows = (data as Record<string, unknown>[]) ?? [];
  return new Map(
    rows.map((r) => [
      r.user_id as string,
      {
        avg_difficulty: num(r.avg_difficulty),
        avg_quality: num(r.avg_quality),
        avg_confidence: num(r.avg_confidence),
        questions_reviewed: Number(r.questions_reviewed ?? 0),
      },
    ])
  );
}
