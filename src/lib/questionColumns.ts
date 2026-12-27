/**
 * Every column of public.questions that clients may SELECT.
 *
 * model_answer, hints and notes_to_gpt are NOT here: they are not selectable through the REST table
 * (column privileges, see supabase/migrations/20261226000000_close_rls_gaps.sql). A `select("*")` on
 * questions, or an embedded select of every column, now fails with "permission denied", so always select
 * QUESTION_COLUMNS instead, and load the three protected columns with getQuestionSecrets().
 *
 * When a column is added to questions, add it here AND to the GRANT SELECT (...) list in a new migration
 * (supabase/tests/rls_gaps.test.sql fails if the grant is missed).
 */
// A literal (not built at runtime) so the typed Supabase client can still work out the row type.
export const QUESTION_COLUMNS =
  "id, topic_id, title, question_text, difficulty_hint, status, creator_id, created_at, question_format, answer_format, question_images, hint_images, answer_images, parent_question_id, part_number, has_extract, extract_content, extract_url, extract_time_minutes, extract_instructions, extract_description, extract_subscription_needed, extract_subscription_details, parent_question_text, parent_question_format, shared_text_sections, extract_title, extract_format, is_free_preview, slug" as const;
