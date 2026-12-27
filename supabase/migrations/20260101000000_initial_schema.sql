-- =====================================================================
-- Socratone: initial schema (public portfolio version)
--
-- Tables, functions, triggers and Row Level Security policies only.
-- No course content, no user data, no seed rows. See supabase/seed.sql for
-- three invented demo questions.
--
-- Not included in this public version (they exist in the production app):
--   * analytics / grant-reporting views and the admin_grant_* RPCs
--   * Stripe orphan-subscription claim RPCs (claim_orphan_subscription, find_orphan_subscriptions, ...)
--   * survey prompt RPCs, route resolver (resolve_route), personal-data purge job
--   * storage bucket policies (create your own buckets; see README)
-- The generated TypeScript types in src/integrations/supabase/types.ts still list
-- those functions, so the admin screens that call them will not work against this schema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TYPES, TABLES, CONSTRAINTS, INDEXES, VIEW
-- (table structure written out from the table definitions; RLS enabled on every table)
-- ---------------------------------------------------------------------

CREATE TYPE public.about_block_color_theme AS ENUM (
    'pastel_blue',
    'pastel_green',
    'pastel_purple',
    'pastel_yellow',
    'pastel_pink',
    'neutral_grey'
);

CREATE TYPE public.app_role AS ENUM (
    'student',
    'creator',
    'admin'
);

CREATE TYPE public.course_role AS ENUM (
    'student',
    'creator',
    'course_admin'
);

CREATE TYPE public.mastery_status AS ENUM (
    'not_started',
    'learning',
    'secure',
    'needs_review'
);

CREATE TYPE public.syllabus_coverage_type AS ENUM (
    'introduces',
    'practises',
    'tests'
);

CREATE TYPE public.syllabus_difficulty AS ENUM (
    'intro',
    'core',
    'stretch'
);

CREATE TABLE public.course_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    role public.course_role NOT NULL
);

CREATE TABLE public.courses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    slug text NOT NULL,
    description text,
    cover_image_url text,
    is_active boolean DEFAULT true NOT NULL,
    is_public boolean DEFAULT false NOT NULL,
    access_type text DEFAULT 'free'::text NOT NULL,
    creator_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    show_practice_mode boolean DEFAULT true NOT NULL,
    disclaimer_text text,
    subject_prompt text,
    feedback_subject_prompt text,
    termination_subject_prompt text,
    is_paid boolean DEFAULT false,
    monthly_price_cents integer,
    annual_price_cents integer,
    free_trial_days integer DEFAULT 0,
    stripe_product_id text,
    annual_auto_renew boolean DEFAULT true,
    description_format text DEFAULT 'plain'::text NOT NULL,
    short_description text,
    show_homework boolean DEFAULT true,
    enable_syllabus_tracking boolean DEFAULT false,
    contact_email text,
    is_archived boolean DEFAULT false NOT NULL,
    CONSTRAINT courses_access_type_check CHECK ((access_type = ANY (ARRAY['free'::text, 'paid'::text, 'invite_only'::text])))
);

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    email text NOT NULL,
    name text NOT NULL,
    role public.app_role DEFAULT 'student'::public.app_role NOT NULL,
    requested_role text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    terms_accepted boolean DEFAULT false NOT NULL,
    terms_accepted_at timestamp with time zone,
    onboarding_completed boolean DEFAULT false NOT NULL,
    contribution_dialog_seen_at timestamp with time zone,
    signup_source text DEFAULT 'unknown'::text NOT NULL,
    CONSTRAINT profiles_signup_source_check CHECK ((signup_source = ANY (ARRAY['demo'::text, 'landing'::text, 'course'::text, 'invite'::text, 'other'::text, 'unknown'::text])))
);

CREATE TABLE public.student_survey_responses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    survey_key text NOT NULL,
    response jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role public.app_role NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.user_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    plan_id uuid,
    course_id uuid NOT NULL,
    stripe_subscription_id text,
    stripe_customer_id text,
    status text NOT NULL,
    current_period_start timestamp with time zone,
    current_period_end timestamp with time zone,
    cancel_at_period_end boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    price_cents integer,
    billing_interval text,
    CONSTRAINT user_subscriptions_status_check CHECK ((status = ANY (ARRAY['active'::text, 'cancelled'::text, 'past_due'::text, 'trialing'::text, 'expired'::text])))
);

CREATE TABLE public.attempts (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    user_id uuid NOT NULL,
    question_id uuid NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone,
    duration_seconds integer,
    transcript text,
    whiteboard_png text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    images text[] DEFAULT ARRAY[]::text[],
    user_feedback text,
    ai_feedback text,
    ai_mode_enabled boolean DEFAULT false,
    completed_at timestamp with time zone,
    completed_at_from_client boolean DEFAULT false NOT NULL,
    last_resumed_at timestamp with time zone
);

CREATE TABLE public.questions (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    topic_id uuid NOT NULL,
    title text NOT NULL,
    question_text text NOT NULL,
    hints jsonb DEFAULT '[]'::jsonb NOT NULL,
    model_answer text NOT NULL,
    difficulty_hint integer DEFAULT 3,
    status text DEFAULT 'approved'::text NOT NULL,
    creator_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    notes_to_gpt text,
    question_format text DEFAULT 'plain'::text,
    answer_format text DEFAULT 'plain'::text,
    question_images text[],
    hint_images jsonb DEFAULT '[]'::jsonb,
    answer_images text[],
    parent_question_id uuid,
    part_number integer,
    has_extract boolean DEFAULT false,
    extract_content text,
    extract_url text,
    extract_time_minutes integer,
    extract_instructions text,
    extract_description text,
    extract_subscription_needed boolean DEFAULT false,
    extract_subscription_details text,
    parent_question_text text,
    parent_question_format text DEFAULT 'plain'::text,
    shared_text_sections jsonb DEFAULT '[]'::jsonb,
    extract_title text,
    extract_format text DEFAULT 'plain'::text,
    is_free_preview boolean DEFAULT false,
    slug text,
    CONSTRAINT check_part_number_positive CHECK (((part_number IS NULL) OR (part_number > 0))),
    CONSTRAINT chk_part_number_positive CHECK (((part_number IS NULL) OR (part_number > 0))),
    CONSTRAINT questions_answer_format_check CHECK ((answer_format = ANY (ARRAY['plain'::text, 'latex'::text]))),
    CONSTRAINT questions_difficulty_hint_check CHECK (((difficulty_hint >= 1) AND (difficulty_hint <= 5))),
    CONSTRAINT questions_parent_question_format_check CHECK ((parent_question_format = ANY (ARRAY['plain'::text, 'latex'::text]))),
    CONSTRAINT questions_question_format_check CHECK ((question_format = ANY (ARRAY['plain'::text, 'latex'::text])))
);

CREATE TABLE public.ratings (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    attempt_id uuid NOT NULL,
    question_quality integer,
    difficulty integer,
    confidence integer,
    improvement_feedback text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    experience_text text,
    ai_feedback_comments text,
    ai_feedback text,
    admin_priority boolean DEFAULT false,
    admin_completed boolean DEFAULT false,
    CONSTRAINT ratings_confidence_check CHECK (((confidence >= 1) AND (confidence <= 5))),
    CONSTRAINT ratings_difficulty_check CHECK (((difficulty >= 1) AND (difficulty <= 5))),
    CONSTRAINT ratings_question_quality_check CHECK (((question_quality >= 1) AND (question_quality <= 5)))
);

CREATE TABLE public.topics (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    topic_prompt text,
    guide_text text,
    feedback_topic_prompt text,
    termination_topic_prompt text,
    course_id uuid,
    display_order integer DEFAULT 0,
    slug text
);

CREATE TABLE public.attempt_assessments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    attempt_id uuid NOT NULL,
    user_id uuid NOT NULL,
    question_id uuid NOT NULL,
    source text NOT NULL,
    rubric_version text NOT NULL,
    overall smallint,
    scores jsonb DEFAULT '{}'::jsonb NOT NULL,
    reached_answer boolean,
    model text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT attempt_assessments_overall_check CHECK (((overall >= 1) AND (overall <= 5))),
    CONSTRAINT attempt_assessments_rubric_has_overall CHECK (((source = 'text_eval'::text) OR (overall IS NOT NULL))),
    CONSTRAINT attempt_assessments_source_check CHECK ((source = ANY (ARRAY['ai_rubric_live'::text, 'ai_rubric_backfill'::text, 'ai_rubric_feedback_only'::text, 'text_eval'::text])))
);

CREATE TABLE public.openai_api_usage (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    model text NOT NULL,
    prompt_tokens integer NOT NULL,
    completion_tokens integer NOT NULL,
    total_tokens integer NOT NULL,
    estimated_cost_usd numeric(10,6) NOT NULL,
    endpoint text DEFAULT 'chat_completions'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid,
    question_id uuid,
    use_case text DEFAULT 'conversation'::text
);

CREATE TABLE public.analytics_daily_question (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    question_id uuid NOT NULL,
    date date DEFAULT CURRENT_DATE NOT NULL,
    attempts_count integer DEFAULT 0,
    avg_quality numeric(3,2),
    avg_difficulty numeric(3,2),
    avg_confidence numeric(3,2),
    avg_time_seconds numeric(10,2),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.auth_otp_codes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    code_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    attempts integer DEFAULT 0 NOT NULL
);

CREATE TABLE public.auth_rate_limits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    action text NOT NULL,
    attempt_count integer DEFAULT 1 NOT NULL,
    window_start timestamp with time zone DEFAULT now() NOT NULL,
    last_attempt timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.course_about_blocks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    heading character varying(60) NOT NULL,
    body_content text DEFAULT ''::text NOT NULL,
    color_theme public.about_block_color_theme DEFAULT 'neutral_grey'::public.about_block_color_theme NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    is_enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.course_disclaimer_acceptances (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    course_id uuid NOT NULL,
    accepted_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.course_discount_codes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    code text NOT NULL,
    billing_interval text NOT NULL,
    discount_type text NOT NULL,
    discount_value integer NOT NULL,
    stripe_coupon_id text,
    max_uses integer,
    use_count integer DEFAULT 0,
    is_active boolean DEFAULT true,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT course_discount_codes_billing_interval_check CHECK ((billing_interval = ANY (ARRAY['month'::text, 'year'::text, 'both'::text]))),
    CONSTRAINT course_discount_codes_discount_type_check CHECK ((discount_type = ANY (ARRAY['percent'::text, 'amount'::text])))
);

CREATE TABLE public.course_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    title text NOT NULL,
    content text NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    content_format text DEFAULT 'plain'::text NOT NULL,
    requires_subscription boolean DEFAULT true NOT NULL,
    slug text
);

CREATE TABLE public.course_email_invites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    email text NOT NULL,
    token text NOT NULL,
    invited_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL,
    accepted_at timestamp with time zone,
    status text DEFAULT 'pending'::text NOT NULL
);

CREATE TABLE public.course_enrollments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    course_id uuid NOT NULL,
    enrolled_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    CONSTRAINT course_enrollments_status_check CHECK ((status = ANY (ARRAY['active'::text, 'expired'::text, 'cancelled'::text])))
);

CREATE TABLE public.course_invite_codes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    code text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone,
    max_uses integer,
    use_count integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);

CREATE TABLE public.course_reviews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    user_id uuid NOT NULL,
    rating integer NOT NULL,
    review_text text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_anonymous boolean DEFAULT false NOT NULL,
    CONSTRAINT course_reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)))
);

CREATE TABLE public.creator_submissions (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    creator_id uuid NOT NULL,
    topic_id uuid NOT NULL,
    title text NOT NULL,
    question_text text NOT NULL,
    hints jsonb DEFAULT '[]'::jsonb NOT NULL,
    model_answer text NOT NULL,
    difficulty_hint integer DEFAULT 3,
    attachment_url text,
    status text DEFAULT 'pending'::text NOT NULL,
    admin_comment text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    notes_to_gpt text,
    question_format text DEFAULT 'plain'::text,
    answer_format text DEFAULT 'plain'::text,
    question_images text[],
    hint_images jsonb DEFAULT '[]'::jsonb,
    answer_images text[],
    part_number integer,
    parent_question_id uuid,
    submission_group_id uuid,
    has_extract boolean DEFAULT false,
    extract_content text,
    extract_url text,
    extract_time_minutes integer,
    extract_instructions text,
    original_submission_id uuid,
    extract_description text,
    extract_subscription_needed boolean DEFAULT false,
    extract_subscription_details text,
    parent_question_text text,
    parent_question_format text DEFAULT 'plain'::text,
    shared_text_sections jsonb DEFAULT '[]'::jsonb,
    extract_title text,
    extract_format text DEFAULT 'plain'::text,
    CONSTRAINT creator_submissions_answer_format_check CHECK ((answer_format = ANY (ARRAY['plain'::text, 'latex'::text]))),
    CONSTRAINT creator_submissions_difficulty_hint_check CHECK (((difficulty_hint >= 1) AND (difficulty_hint <= 5))),
    CONSTRAINT creator_submissions_parent_question_format_check CHECK ((parent_question_format = ANY (ARRAY['plain'::text, 'latex'::text]))),
    CONSTRAINT creator_submissions_question_format_check CHECK ((question_format = ANY (ARRAY['plain'::text, 'latex'::text])))
);

CREATE TABLE public.demo_questions (
    question_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.discussion_reply_reads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    reply_id uuid NOT NULL,
    read_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.homework_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    created_by uuid,
    due_date timestamp with time zone,
    available_from timestamp with time zone DEFAULT now() NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    slug text
);

CREATE TABLE public.homework_questions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    homework_id uuid NOT NULL,
    question_id uuid NOT NULL,
    display_order integer DEFAULT 0 NOT NULL
);

CREATE TABLE public.homework_submissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    homework_id uuid NOT NULL,
    user_id uuid NOT NULL,
    question_id uuid NOT NULL,
    attempt_id uuid,
    submitted_at timestamp with time zone,
    is_late boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.login_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    email text NOT NULL,
    event_type text NOT NULL,
    ip_address text,
    user_agent text,
    device_info text,
    success boolean DEFAULT true NOT NULL,
    failure_reason text,
    metadata jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.photo_uploads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    question_id uuid NOT NULL,
    attempt_id uuid,
    image_url text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.platform_ai_settings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    scope_type text DEFAULT 'platform'::text NOT NULL,
    scope_id uuid,
    text_provider text DEFAULT 'openai'::text NOT NULL,
    voice_provider text DEFAULT 'openai_realtime'::text NOT NULL,
    openai_realtime_model text DEFAULT 'gpt-realtime-1.5'::text NOT NULL,
    xai_realtime_model text DEFAULT 'grok-3'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT platform_ai_settings_scope_type_check CHECK ((scope_type = ANY (ARRAY['platform'::text, 'course'::text]))),
    CONSTRAINT platform_ai_settings_text_provider_check CHECK ((text_provider = ANY (ARRAY['openai'::text, 'anthropic'::text, 'xai'::text]))),
    CONSTRAINT platform_ai_settings_voice_provider_check CHECK ((voice_provider = ANY (ARRAY['openai_realtime'::text, 'xai_realtime'::text])))
);

CREATE TABLE public.question_discussion_reads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    discussion_id uuid NOT NULL,
    reader_id uuid NOT NULL,
    read_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.question_discussions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    question_id uuid NOT NULL,
    user_id uuid NOT NULL,
    comment_text text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_anonymous boolean DEFAULT false NOT NULL,
    parent_comment_id uuid
);

CREATE VIEW public.question_feedback_summary WITH (security_invoker='true') AS
 SELECT q.id AS question_id,
    q.title,
    q.creator_id,
    count(r.id) AS total_ratings,
    round(avg(r.difficulty), 2) AS avg_difficulty,
    round(avg(r.question_quality), 2) AS avg_quality,
    round(avg(r.confidence), 2) AS avg_confidence,
    round(avg(a.duration_seconds), 0) AS avg_duration_seconds,
    array_agg(DISTINCT r.improvement_feedback) FILTER (WHERE (r.improvement_feedback IS NOT NULL)) AS improvement_suggestions,
    array_agg(DISTINCT r.experience_text) FILTER (WHERE (r.experience_text IS NOT NULL)) AS student_experiences
   FROM ((public.questions q
     LEFT JOIN public.attempts a ON ((a.question_id = q.id)))
     LEFT JOIN public.ratings r ON ((r.attempt_id = a.id)))
  GROUP BY q.id, q.title, q.creator_id;

CREATE TABLE public.question_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    question_id uuid NOT NULL,
    user_id uuid,
    issue_description text NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    admin_notes text
);

CREATE TABLE public.question_syllabus_map (
    question_id uuid NOT NULL,
    syllabus_item_id uuid NOT NULL,
    weight numeric DEFAULT 1.0 NOT NULL,
    coverage_type public.syllabus_coverage_type,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT question_syllabus_map_weight_check CHECK (((weight >= 0.25) AND (weight <= 1.5)))
);

CREATE TABLE public.questions_backup (
    id uuid NOT NULL,
    title text NOT NULL,
    question_text text NOT NULL,
    model_answer text NOT NULL,
    question_format text DEFAULT 'plain'::text,
    answer_format text DEFAULT 'plain'::text,
    question_images text[],
    answer_images text[],
    topic_id uuid NOT NULL,
    hints jsonb DEFAULT '[]'::jsonb NOT NULL,
    hint_images jsonb DEFAULT '[]'::jsonb,
    difficulty_hint integer DEFAULT 3,
    notes_to_gpt text,
    has_extract boolean DEFAULT false,
    extract_content text,
    extract_url text,
    extract_instructions text,
    extract_description text,
    extract_subscription_details text,
    extract_time_minutes integer,
    extract_subscription_needed boolean DEFAULT false,
    parent_question_id uuid,
    parent_question_text text,
    parent_question_format text DEFAULT 'plain'::text,
    part_number integer,
    status text DEFAULT 'approved'::text NOT NULL,
    creator_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    backed_up_at timestamp with time zone DEFAULT now() NOT NULL,
    shared_text_sections jsonb DEFAULT '[]'::jsonb,
    extract_title text,
    extract_format text DEFAULT 'plain'::text
);

CREATE TABLE public.settings (
    id uuid DEFAULT extensions.uuid_generate_v4() NOT NULL,
    key text NOT NULL,
    value text NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.student_feedback_replies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    rating_id uuid NOT NULL,
    reply_text text NOT NULL,
    replied_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    parent_reply_id uuid
);

CREATE TABLE public.student_feedback_reply_reads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reply_id uuid NOT NULL,
    user_id uuid NOT NULL,
    read_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.subscription_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    stripe_event_id text NOT NULL,
    source text NOT NULL,
    event_type text NOT NULL,
    stripe_object_id text,
    user_id uuid,
    course_id uuid,
    status text,
    event_created_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT subscription_events_source_check CHECK ((source = ANY (ARRAY['stripe_webhook'::text, 'verify_checkout'::text, 'snapshot'::text, 'claim'::text])))
);

CREATE TABLE public.subscription_plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid,
    name text NOT NULL,
    billing_interval text NOT NULL,
    price_cents integer NOT NULL,
    currency text DEFAULT 'gbp'::text,
    stripe_price_id text,
    features jsonb DEFAULT '[]'::jsonb,
    is_active boolean DEFAULT true,
    trial_days integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT subscription_plans_billing_interval_check CHECK ((billing_interval = ANY (ARRAY['month'::text, 'year'::text, 'one_time'::text])))
);

CREATE TABLE public.syllabus_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    section_id uuid,
    title text NOT NULL,
    description text NOT NULL,
    why_important text NOT NULL,
    order_index integer DEFAULT 0 NOT NULL,
    difficulty public.syllabus_difficulty,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT syllabus_items_title_check CHECK ((char_length(title) <= 80))
);

CREATE TABLE public.syllabus_sections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    course_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    order_index integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.topic_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    topic_id uuid NOT NULL,
    title text NOT NULL,
    content text NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    content_format text DEFAULT 'plain'::text NOT NULL,
    requires_subscription boolean DEFAULT true NOT NULL,
    slug text
);

CREATE TABLE public.upload_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    token text NOT NULL,
    question_id uuid NOT NULL,
    attempt_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    user_id uuid DEFAULT auth.uid(),
    CONSTRAINT valid_expiry CHECK ((expires_at > created_at))
);

CREATE TABLE public.user_feedback (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    user_email text,
    feedback_type text DEFAULT 'feature_request'::text NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    admin_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.user_feedback_replies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    feedback_id uuid NOT NULL,
    reply_text text NOT NULL,
    replied_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    parent_reply_id uuid
);

CREATE TABLE public.user_feedback_reply_reads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reply_id uuid NOT NULL,
    user_id uuid NOT NULL,
    read_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.user_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    session_token text NOT NULL,
    device_info text,
    ip_address text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_active_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    invalidated_at timestamp with time zone,
    invalidated_reason text
);

CREATE TABLE public.user_syllabus_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    course_id uuid NOT NULL,
    syllabus_item_id uuid NOT NULL,
    question_attempt_id uuid,
    delta numeric NOT NULL,
    new_mastery_score numeric NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.user_syllabus_mastery (
    user_id uuid NOT NULL,
    course_id uuid NOT NULL,
    syllabus_item_id uuid NOT NULL,
    mastery_score numeric DEFAULT 0 NOT NULL,
    confidence_score numeric,
    status public.mastery_status DEFAULT 'not_started'::public.mastery_status NOT NULL,
    attempt_count integer DEFAULT 0 NOT NULL,
    last_attempt_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_syllabus_mastery_confidence_score_check CHECK (((confidence_score >= (0)::numeric) AND (confidence_score <= (1)::numeric))),
    CONSTRAINT user_syllabus_mastery_mastery_score_check CHECK (((mastery_score >= (0)::numeric) AND (mastery_score <= (1)::numeric)))
);

ALTER TABLE ONLY public.analytics_daily_question
    ADD CONSTRAINT analytics_daily_question_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.analytics_daily_question
    ADD CONSTRAINT analytics_daily_question_question_id_date_key UNIQUE (question_id, date);

ALTER TABLE ONLY public.attempt_assessments
    ADD CONSTRAINT attempt_assessments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.attempt_assessments
    ADD CONSTRAINT attempt_assessments_unique UNIQUE (attempt_id, source, rubric_version);

ALTER TABLE ONLY public.attempts
    ADD CONSTRAINT attempts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.auth_otp_codes
    ADD CONSTRAINT auth_otp_codes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.auth_rate_limits
    ADD CONSTRAINT auth_rate_limits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.course_about_blocks
    ADD CONSTRAINT course_about_blocks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.course_disclaimer_acceptances
    ADD CONSTRAINT course_disclaimer_acceptances_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.course_disclaimer_acceptances
    ADD CONSTRAINT course_disclaimer_acceptances_user_id_course_id_key UNIQUE (user_id, course_id);

ALTER TABLE ONLY public.course_discount_codes
    ADD CONSTRAINT course_discount_codes_course_id_code_key UNIQUE (course_id, code);

ALTER TABLE ONLY public.course_discount_codes
    ADD CONSTRAINT course_discount_codes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.course_documents
    ADD CONSTRAINT course_documents_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.course_email_invites
    ADD CONSTRAINT course_email_invites_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.course_email_invites
    ADD CONSTRAINT course_email_invites_token_key UNIQUE (token);

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT course_enrollments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT course_enrollments_user_id_course_id_key UNIQUE (user_id, course_id);

ALTER TABLE ONLY public.course_invite_codes
    ADD CONSTRAINT course_invite_codes_code_key UNIQUE (code);

ALTER TABLE ONLY public.course_invite_codes
    ADD CONSTRAINT course_invite_codes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.course_members
    ADD CONSTRAINT course_members_course_id_user_id_key UNIQUE (course_id, user_id);

ALTER TABLE ONLY public.course_members
    ADD CONSTRAINT course_members_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.course_reviews
    ADD CONSTRAINT course_reviews_course_id_user_id_key UNIQUE (course_id, user_id);

ALTER TABLE ONLY public.course_reviews
    ADD CONSTRAINT course_reviews_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_slug_key UNIQUE (slug);

ALTER TABLE ONLY public.creator_submissions
    ADD CONSTRAINT creator_submissions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.demo_questions
    ADD CONSTRAINT demo_questions_pkey PRIMARY KEY (question_id);

ALTER TABLE ONLY public.discussion_reply_reads
    ADD CONSTRAINT discussion_reply_reads_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.discussion_reply_reads
    ADD CONSTRAINT discussion_reply_reads_user_id_reply_id_key UNIQUE (user_id, reply_id);

ALTER TABLE ONLY public.homework_assignments
    ADD CONSTRAINT homework_assignments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.homework_questions
    ADD CONSTRAINT homework_questions_homework_id_question_id_key UNIQUE (homework_id, question_id);

ALTER TABLE ONLY public.homework_questions
    ADD CONSTRAINT homework_questions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.homework_submissions
    ADD CONSTRAINT homework_submissions_homework_id_user_id_question_id_key UNIQUE (homework_id, user_id, question_id);

ALTER TABLE ONLY public.homework_submissions
    ADD CONSTRAINT homework_submissions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.login_events
    ADD CONSTRAINT login_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.openai_api_usage
    ADD CONSTRAINT openai_api_usage_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.photo_uploads
    ADD CONSTRAINT photo_uploads_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.platform_ai_settings
    ADD CONSTRAINT platform_ai_settings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.platform_ai_settings
    ADD CONSTRAINT platform_ai_settings_scope_type_scope_id_key UNIQUE (scope_type, scope_id);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_email_key UNIQUE (email);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.question_discussion_reads
    ADD CONSTRAINT question_discussion_reads_discussion_id_reader_id_key UNIQUE (discussion_id, reader_id);

ALTER TABLE ONLY public.question_discussion_reads
    ADD CONSTRAINT question_discussion_reads_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.question_discussions
    ADD CONSTRAINT question_discussions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.question_reports
    ADD CONSTRAINT question_reports_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.question_syllabus_map
    ADD CONSTRAINT question_syllabus_map_pkey PRIMARY KEY (question_id, syllabus_item_id);

ALTER TABLE ONLY public.questions_backup
    ADD CONSTRAINT questions_backup_pkey PRIMARY KEY (id, backed_up_at);

ALTER TABLE ONLY public.questions
    ADD CONSTRAINT questions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ratings
    ADD CONSTRAINT ratings_attempt_id_key UNIQUE (attempt_id);

ALTER TABLE ONLY public.ratings
    ADD CONSTRAINT ratings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.settings
    ADD CONSTRAINT settings_key_key UNIQUE (key);

ALTER TABLE ONLY public.settings
    ADD CONSTRAINT settings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.student_feedback_replies
    ADD CONSTRAINT student_feedback_replies_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.student_feedback_reply_reads
    ADD CONSTRAINT student_feedback_reply_reads_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.student_survey_responses
    ADD CONSTRAINT student_survey_responses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.student_survey_responses
    ADD CONSTRAINT student_survey_responses_unique UNIQUE (user_id, survey_key);

ALTER TABLE ONLY public.subscription_events
    ADD CONSTRAINT subscription_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.subscription_events
    ADD CONSTRAINT subscription_events_stripe_event_id_key UNIQUE (stripe_event_id);

ALTER TABLE ONLY public.subscription_plans
    ADD CONSTRAINT subscription_plans_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.syllabus_items
    ADD CONSTRAINT syllabus_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.syllabus_sections
    ADD CONSTRAINT syllabus_sections_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.topic_documents
    ADD CONSTRAINT topic_documents_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.topics
    ADD CONSTRAINT topics_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.upload_tokens
    ADD CONSTRAINT upload_tokens_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.upload_tokens
    ADD CONSTRAINT upload_tokens_token_key UNIQUE (token);

ALTER TABLE ONLY public.user_feedback
    ADD CONSTRAINT user_feedback_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_feedback_replies
    ADD CONSTRAINT user_feedback_replies_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_feedback_reply_reads
    ADD CONSTRAINT user_feedback_reply_reads_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_session_token_key UNIQUE (session_token);

ALTER TABLE ONLY public.user_subscriptions
    ADD CONSTRAINT user_subscriptions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_subscriptions
    ADD CONSTRAINT user_subscriptions_user_id_course_id_key UNIQUE (user_id, course_id);

ALTER TABLE ONLY public.user_syllabus_events
    ADD CONSTRAINT user_syllabus_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_syllabus_mastery
    ADD CONSTRAINT user_syllabus_mastery_pkey PRIMARY KEY (user_id, course_id, syllabus_item_id);

CREATE UNIQUE INDEX course_documents_course_slug_key ON public.course_documents USING btree (course_id, slug);

CREATE UNIQUE INDEX homework_assignments_course_slug_key ON public.homework_assignments USING btree (course_id, slug);

CREATE INDEX idx_attempt_assessments_user ON public.attempt_assessments USING btree (user_id);

CREATE INDEX idx_attempts_ai_mode_enabled ON public.attempts USING btree (ai_mode_enabled);

CREATE INDEX idx_attempts_question_id ON public.attempts USING btree (question_id);

CREATE INDEX idx_attempts_started_at ON public.attempts USING btree (started_at DESC);

CREATE INDEX idx_attempts_user_created_at ON public.attempts USING btree (user_id, created_at DESC);

CREATE INDEX idx_attempts_user_ended_at ON public.attempts USING btree (user_id, ended_at) WHERE (ended_at IS NOT NULL);

CREATE INDEX idx_attempts_user_question ON public.attempts USING btree (user_id, question_id);

CREATE INDEX idx_auth_otp_codes_email ON public.auth_otp_codes USING btree (email);

CREATE INDEX idx_auth_otp_codes_expires ON public.auth_otp_codes USING btree (expires_at);

CREATE UNIQUE INDEX idx_auth_rate_limits_email_action ON public.auth_rate_limits USING btree (email, action);

CREATE INDEX idx_course_about_blocks_course_id ON public.course_about_blocks USING btree (course_id);

CREATE INDEX idx_course_email_invites_email ON public.course_email_invites USING btree (lower(email));

CREATE INDEX idx_course_email_invites_token ON public.course_email_invites USING btree (token);

CREATE INDEX idx_course_enrollments_course_id ON public.course_enrollments USING btree (course_id);

CREATE INDEX idx_course_enrollments_user_id ON public.course_enrollments USING btree (user_id);

CREATE INDEX idx_course_invite_codes_code ON public.course_invite_codes USING btree (code);

CREATE INDEX idx_course_members_user_course ON public.course_members USING btree (user_id, course_id);

CREATE INDEX idx_creator_submissions_group_id ON public.creator_submissions USING btree (submission_group_id);

CREATE INDEX idx_creator_submissions_original_id ON public.creator_submissions USING btree (original_submission_id);

CREATE INDEX idx_discount_codes_course_code ON public.course_discount_codes USING btree (course_id, code);

CREATE INDEX idx_discussion_reads_discussion_id ON public.question_discussion_reads USING btree (discussion_id);

CREATE INDEX idx_discussion_reads_reader_id ON public.question_discussion_reads USING btree (reader_id);

CREATE INDEX idx_feedback_replies_feedback_id ON public.user_feedback_replies USING btree (feedback_id);

CREATE INDEX idx_feedback_reply_reads_reply_id ON public.user_feedback_reply_reads USING btree (reply_id);

CREATE INDEX idx_homework_assignments_course ON public.homework_assignments USING btree (course_id);

CREATE INDEX idx_homework_questions_homework ON public.homework_questions USING btree (homework_id);

CREATE INDEX idx_homework_submissions_attempt ON public.homework_submissions USING btree (attempt_id);

CREATE INDEX idx_homework_submissions_homework ON public.homework_submissions USING btree (homework_id);

CREATE INDEX idx_homework_submissions_user ON public.homework_submissions USING btree (user_id);

CREATE INDEX idx_login_events_created ON public.login_events USING btree (created_at);

CREATE INDEX idx_login_events_email ON public.login_events USING btree (email);

CREATE INDEX idx_login_events_user ON public.login_events USING btree (user_id);

CREATE INDEX idx_openai_api_usage_created_at ON public.openai_api_usage USING btree (created_at DESC);

CREATE INDEX idx_openai_api_usage_use_case ON public.openai_api_usage USING btree (use_case);

CREATE INDEX idx_openai_api_usage_user_id ON public.openai_api_usage USING btree (user_id);

CREATE INDEX idx_photo_uploads_attempt ON public.photo_uploads USING btree (attempt_id);

CREATE INDEX idx_photo_uploads_question ON public.photo_uploads USING btree (question_id);

CREATE INDEX idx_platform_ai_settings_scope ON public.platform_ai_settings USING btree (scope_type, scope_id);

CREATE INDEX idx_question_discussions_created_at ON public.question_discussions USING btree (created_at DESC);

CREATE INDEX idx_question_discussions_parent_comment_id ON public.question_discussions USING btree (parent_comment_id);

CREATE INDEX idx_question_discussions_question_id ON public.question_discussions USING btree (question_id);

CREATE INDEX idx_question_reports_question_id ON public.question_reports USING btree (question_id);

CREATE INDEX idx_question_reports_status ON public.question_reports USING btree (status);

CREATE INDEX idx_question_reports_user_id ON public.question_reports USING btree (user_id);

CREATE INDEX idx_question_syllabus_map_item ON public.question_syllabus_map USING btree (syllabus_item_id);

CREATE INDEX idx_question_syllabus_map_question ON public.question_syllabus_map USING btree (question_id);

CREATE INDEX idx_questions_creator_id ON public.questions USING btree (creator_id);

CREATE INDEX idx_questions_parent_id ON public.questions USING btree (parent_question_id);

CREATE INDEX idx_questions_status ON public.questions USING btree (status);

CREATE INDEX idx_questions_topic_id ON public.questions USING btree (topic_id);

CREATE INDEX idx_questions_topic_status ON public.questions USING btree (topic_id, status);

CREATE INDEX idx_ratings_admin_flags ON public.ratings USING btree (admin_priority, admin_completed);

CREATE INDEX idx_ratings_created_at ON public.ratings USING btree (created_at DESC);

CREATE INDEX idx_student_feedback_replies_rating_id ON public.student_feedback_replies USING btree (rating_id);

CREATE INDEX idx_student_feedback_reply_reads_reply_id ON public.student_feedback_reply_reads USING btree (reply_id);

CREATE INDEX idx_subscription_events_user_course ON public.subscription_events USING btree (user_id, course_id);

CREATE INDEX idx_subscription_plans_course_id ON public.subscription_plans USING btree (course_id);

CREATE INDEX idx_syllabus_items_course ON public.syllabus_items USING btree (course_id);

CREATE INDEX idx_syllabus_items_section ON public.syllabus_items USING btree (section_id);

CREATE INDEX idx_syllabus_sections_course ON public.syllabus_sections USING btree (course_id);

CREATE INDEX idx_topic_documents_topic_id ON public.topic_documents USING btree (topic_id);

CREATE INDEX idx_topics_course_id ON public.topics USING btree (course_id);

CREATE UNIQUE INDEX idx_unique_active_part_number ON public.questions USING btree (parent_question_id, part_number) WHERE ((parent_question_id IS NOT NULL) AND (status = 'approved'::text));

CREATE INDEX idx_upload_tokens_expires ON public.upload_tokens USING btree (expires_at);

CREATE INDEX idx_upload_tokens_token ON public.upload_tokens USING btree (token);

CREATE INDEX idx_user_feedback_created_at ON public.user_feedback USING btree (created_at DESC);

CREATE INDEX idx_user_feedback_status ON public.user_feedback USING btree (status);

CREATE UNIQUE INDEX idx_user_sessions_active_user ON public.user_sessions USING btree (user_id) WHERE (is_active = true);

CREATE INDEX idx_user_sessions_token ON public.user_sessions USING btree (session_token);

CREATE INDEX idx_user_sessions_user ON public.user_sessions USING btree (user_id);

CREATE INDEX idx_user_subscriptions_course_id ON public.user_subscriptions USING btree (course_id);

CREATE INDEX idx_user_subscriptions_status ON public.user_subscriptions USING btree (status);

CREATE INDEX idx_user_subscriptions_user_course ON public.user_subscriptions USING btree (user_id, course_id);

CREATE INDEX idx_user_subscriptions_user_id ON public.user_subscriptions USING btree (user_id);

CREATE INDEX idx_user_syllabus_events_user_course ON public.user_syllabus_events USING btree (user_id, course_id);

CREATE INDEX idx_user_syllabus_mastery_item ON public.user_syllabus_mastery USING btree (syllabus_item_id);

CREATE INDEX idx_user_syllabus_mastery_user_course ON public.user_syllabus_mastery USING btree (user_id, course_id);

CREATE UNIQUE INDEX platform_ai_settings_scope_unique ON public.platform_ai_settings USING btree (scope_type, COALESCE(scope_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE UNIQUE INDEX questions_topic_slug_key ON public.questions USING btree (topic_id, slug) WHERE (parent_question_id IS NULL);

CREATE UNIQUE INDEX topic_documents_topic_slug_key ON public.topic_documents USING btree (topic_id, slug);

CREATE UNIQUE INDEX topics_course_slug_key ON public.topics USING btree (course_id, slug);

ALTER TABLE ONLY public.analytics_daily_question
    ADD CONSTRAINT analytics_daily_question_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.attempt_assessments
    ADD CONSTRAINT attempt_assessments_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES public.attempts(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.attempt_assessments
    ADD CONSTRAINT attempt_assessments_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.attempt_assessments
    ADD CONSTRAINT attempt_assessments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.attempts
    ADD CONSTRAINT attempts_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.attempts
    ADD CONSTRAINT attempts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_about_blocks
    ADD CONSTRAINT course_about_blocks_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_disclaimer_acceptances
    ADD CONSTRAINT course_disclaimer_acceptances_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_disclaimer_acceptances
    ADD CONSTRAINT course_disclaimer_acceptances_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_discount_codes
    ADD CONSTRAINT course_discount_codes_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_documents
    ADD CONSTRAINT course_documents_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_email_invites
    ADD CONSTRAINT course_email_invites_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_email_invites
    ADD CONSTRAINT course_email_invites_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT course_enrollments_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_enrollments
    ADD CONSTRAINT course_enrollments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_invite_codes
    ADD CONSTRAINT course_invite_codes_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_invite_codes
    ADD CONSTRAINT course_invite_codes_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.course_members
    ADD CONSTRAINT course_members_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_members
    ADD CONSTRAINT course_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_reviews
    ADD CONSTRAINT course_reviews_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.course_reviews
    ADD CONSTRAINT course_reviews_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.courses
    ADD CONSTRAINT courses_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.creator_submissions
    ADD CONSTRAINT creator_submissions_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.creator_submissions
    ADD CONSTRAINT creator_submissions_original_submission_id_fkey FOREIGN KEY (original_submission_id) REFERENCES public.creator_submissions(id);

ALTER TABLE ONLY public.creator_submissions
    ADD CONSTRAINT creator_submissions_parent_question_id_fkey FOREIGN KEY (parent_question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.creator_submissions
    ADD CONSTRAINT creator_submissions_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.demo_questions
    ADD CONSTRAINT demo_questions_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.discussion_reply_reads
    ADD CONSTRAINT discussion_reply_reads_reply_id_fkey FOREIGN KEY (reply_id) REFERENCES public.question_discussions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.discussion_reply_reads
    ADD CONSTRAINT discussion_reply_reads_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.homework_assignments
    ADD CONSTRAINT homework_assignments_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.homework_assignments
    ADD CONSTRAINT homework_assignments_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.homework_questions
    ADD CONSTRAINT homework_questions_homework_id_fkey FOREIGN KEY (homework_id) REFERENCES public.homework_assignments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.homework_questions
    ADD CONSTRAINT homework_questions_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.homework_submissions
    ADD CONSTRAINT homework_submissions_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES public.attempts(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.homework_submissions
    ADD CONSTRAINT homework_submissions_homework_id_fkey FOREIGN KEY (homework_id) REFERENCES public.homework_assignments(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.homework_submissions
    ADD CONSTRAINT homework_submissions_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.homework_submissions
    ADD CONSTRAINT homework_submissions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.login_events
    ADD CONSTRAINT login_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.openai_api_usage
    ADD CONSTRAINT openai_api_usage_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id);

ALTER TABLE ONLY public.photo_uploads
    ADD CONSTRAINT photo_uploads_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES public.attempts(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.photo_uploads
    ADD CONSTRAINT photo_uploads_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.question_discussion_reads
    ADD CONSTRAINT question_discussion_reads_discussion_id_fkey FOREIGN KEY (discussion_id) REFERENCES public.question_discussions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.question_discussion_reads
    ADD CONSTRAINT question_discussion_reads_reader_id_fkey FOREIGN KEY (reader_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.question_discussions
    ADD CONSTRAINT question_discussions_parent_comment_id_fkey FOREIGN KEY (parent_comment_id) REFERENCES public.question_discussions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.question_discussions
    ADD CONSTRAINT question_discussions_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.question_discussions
    ADD CONSTRAINT question_discussions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.question_reports
    ADD CONSTRAINT question_reports_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.question_reports
    ADD CONSTRAINT question_reports_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.question_syllabus_map
    ADD CONSTRAINT question_syllabus_map_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.question_syllabus_map
    ADD CONSTRAINT question_syllabus_map_syllabus_item_id_fkey FOREIGN KEY (syllabus_item_id) REFERENCES public.syllabus_items(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.questions
    ADD CONSTRAINT questions_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.questions
    ADD CONSTRAINT questions_parent_question_id_fkey FOREIGN KEY (parent_question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.questions
    ADD CONSTRAINT questions_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ratings
    ADD CONSTRAINT ratings_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES public.attempts(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.student_feedback_replies
    ADD CONSTRAINT student_feedback_replies_parent_reply_id_fkey FOREIGN KEY (parent_reply_id) REFERENCES public.student_feedback_replies(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.student_feedback_replies
    ADD CONSTRAINT student_feedback_replies_rating_id_fkey FOREIGN KEY (rating_id) REFERENCES public.ratings(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.student_feedback_replies
    ADD CONSTRAINT student_feedback_replies_replied_by_fkey FOREIGN KEY (replied_by) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.student_feedback_reply_reads
    ADD CONSTRAINT student_feedback_reply_reads_reply_id_fkey FOREIGN KEY (reply_id) REFERENCES public.student_feedback_replies(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.student_survey_responses
    ADD CONSTRAINT student_survey_responses_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.subscription_events
    ADD CONSTRAINT subscription_events_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.subscription_events
    ADD CONSTRAINT subscription_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.subscription_plans
    ADD CONSTRAINT subscription_plans_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.syllabus_items
    ADD CONSTRAINT syllabus_items_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.syllabus_items
    ADD CONSTRAINT syllabus_items_section_id_fkey FOREIGN KEY (section_id) REFERENCES public.syllabus_sections(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.syllabus_sections
    ADD CONSTRAINT syllabus_sections_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.topic_documents
    ADD CONSTRAINT topic_documents_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.topics
    ADD CONSTRAINT topics_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id);

ALTER TABLE ONLY public.upload_tokens
    ADD CONSTRAINT upload_tokens_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES public.attempts(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.upload_tokens
    ADD CONSTRAINT upload_tokens_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.upload_tokens
    ADD CONSTRAINT upload_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_feedback_replies
    ADD CONSTRAINT user_feedback_replies_feedback_id_fkey FOREIGN KEY (feedback_id) REFERENCES public.user_feedback(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_feedback_replies
    ADD CONSTRAINT user_feedback_replies_parent_reply_id_fkey FOREIGN KEY (parent_reply_id) REFERENCES public.user_feedback_replies(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_feedback_replies
    ADD CONSTRAINT user_feedback_replies_replied_by_fkey FOREIGN KEY (replied_by) REFERENCES public.profiles(id);

ALTER TABLE ONLY public.user_feedback_reply_reads
    ADD CONSTRAINT user_feedback_reply_reads_reply_id_fkey FOREIGN KEY (reply_id) REFERENCES public.user_feedback_replies(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_feedback
    ADD CONSTRAINT user_feedback_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id);

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_sessions
    ADD CONSTRAINT user_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_subscriptions
    ADD CONSTRAINT user_subscriptions_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_subscriptions
    ADD CONSTRAINT user_subscriptions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.subscription_plans(id);

ALTER TABLE ONLY public.user_syllabus_events
    ADD CONSTRAINT user_syllabus_events_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_syllabus_events
    ADD CONSTRAINT user_syllabus_events_question_attempt_id_fkey FOREIGN KEY (question_attempt_id) REFERENCES public.attempts(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.user_syllabus_events
    ADD CONSTRAINT user_syllabus_events_syllabus_item_id_fkey FOREIGN KEY (syllabus_item_id) REFERENCES public.syllabus_items(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_syllabus_events
    ADD CONSTRAINT user_syllabus_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_syllabus_mastery
    ADD CONSTRAINT user_syllabus_mastery_course_id_fkey FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_syllabus_mastery
    ADD CONSTRAINT user_syllabus_mastery_syllabus_item_id_fkey FOREIGN KEY (syllabus_item_id) REFERENCES public.syllabus_items(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_syllabus_mastery
    ADD CONSTRAINT user_syllabus_mastery_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE public.analytics_daily_question ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.attempt_assessments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.auth_otp_codes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.auth_rate_limits ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.course_about_blocks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.course_disclaimer_acceptances ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.course_discount_codes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.course_documents ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.course_email_invites ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.course_invite_codes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.course_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.course_reviews ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.creator_submissions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.demo_questions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.discussion_reply_reads ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.homework_assignments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.homework_questions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.homework_submissions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.login_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.openai_api_usage ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.photo_uploads ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.platform_ai_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.question_discussion_reads ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.question_discussions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.question_reports ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.question_syllabus_map ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.questions_backup ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ratings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.student_feedback_replies ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.student_feedback_reply_reads ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.student_survey_responses ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.syllabus_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.syllabus_sections ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.topic_documents ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.upload_tokens ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_feedback ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_feedback_replies ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_feedback_reply_reads ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_syllabus_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_syllabus_mastery ENABLE ROW LEVEL SECURITY;

-- =====================================================================
-- 2. HELPER FUNCTIONS (role / membership / access checks)
-- All are SECURITY DEFINER with a pinned search_path so RLS policies can call
-- them without recursing into the tables they inspect.
-- =====================================================================

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE FUNCTION public.is_admin(user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT has_role(user_id, 'admin')
$$;

CREATE FUNCTION public.is_creator(user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT has_role(user_id, 'creator')
$$;

CREATE FUNCTION public.is_course_member(p_course_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM course_members WHERE course_id = p_course_id AND user_id = p_user_id)
$$;

CREATE FUNCTION public.is_course_student(p_course_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM course_members WHERE course_id = p_course_id AND user_id = p_user_id AND role = 'student')
$$;

CREATE FUNCTION public.is_course_creator(p_course_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM course_members WHERE course_id = p_course_id AND user_id = p_user_id AND role = 'creator')
$$;

CREATE FUNCTION public.is_course_admin(p_course_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM course_members WHERE course_id = p_course_id AND user_id = p_user_id AND role = 'course_admin')
$$;

CREATE FUNCTION public.get_course_role(p_course_id uuid, p_user_id uuid)
RETURNS public.course_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM course_members WHERE course_id = p_course_id AND user_id = p_user_id LIMIT 1
$$;

-- Creators and course admins of the course, or a platform admin.
CREATE FUNCTION public.can_edit_course_content(p_course_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM course_members
    WHERE course_id = p_course_id AND user_id = p_user_id AND role IN ('creator', 'course_admin')
  ) OR is_admin(p_user_id)
$$;

-- Course admins of the course, or a platform admin.
CREATE FUNCTION public.can_manage_course(p_course_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT is_course_admin(p_course_id, p_user_id) OR is_admin(p_user_id)
$$;

-- Entitlement check: free course, own course, staff, or a live paid subscription.
CREATE FUNCTION public.has_course_access(p_course_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    p_course_id IS NULL
    OR EXISTS (SELECT 1 FROM courses c WHERE c.id = p_course_id AND (c.is_paid IS NOT TRUE OR c.creator_id = p_user_id))
    OR can_edit_course_content(p_course_id, p_user_id)
    OR EXISTS (
      SELECT 1 FROM user_subscriptions s
      WHERE s.course_id = p_course_id AND s.user_id = p_user_id
        AND s.status IN ('active', 'trialing', 'past_due')
        AND s.current_period_end > now()
    )
$$;

-- A question is readable if the caller is entitled to its course, or has already attempted it.
CREATE FUNCTION public.can_view_paid_question(p_question_id uuid, p_topic_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    has_course_access((SELECT t.course_id FROM topics t WHERE t.id = p_topic_id), auth.uid())
    OR EXISTS (SELECT 1 FROM attempts a WHERE a.question_id = p_question_id AND a.user_id = auth.uid())
$$;

-- A student may open an attempt only on free-preview questions or questions they are entitled to.
CREATE FUNCTION public.can_start_question(p_question_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM questions q LEFT JOIN topics t ON t.id = q.topic_id
    WHERE q.id = p_question_id AND (q.is_free_preview IS TRUE OR has_course_access(t.course_id, auth.uid()))
  )
$$;

CREATE FUNCTION public.can_access_student_feedback(p_rating_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM ratings r
    JOIN attempts a ON a.id = r.attempt_id
    JOIN questions q ON q.id = a.question_id
    JOIN topics t ON t.id = q.topic_id
    WHERE r.id = p_rating_id
      AND (is_admin(p_user_id) OR (t.course_id IS NOT NULL AND can_edit_course_content(t.course_id, p_user_id)))
  )
$$;

CREATE FUNCTION public.can_reply_to_student_feedback_reply(_parent_reply_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM student_feedback_replies sfr
    JOIN ratings r ON r.id = sfr.rating_id
    JOIN attempts a ON a.id = r.attempt_id
    WHERE sfr.id = _parent_reply_id AND a.user_id = _user_id
  )
$$;

CREATE FUNCTION public.can_reply_to_user_feedback_reply(_parent_reply_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM user_feedback_replies ufr
    JOIN user_feedback uf ON uf.id = ufr.feedback_id
    WHERE ufr.id = _parent_reply_id AND uf.user_id = _user_id
  )
$$;

-- Used by storage policies for student work uploads (path's question id -> course staff only).
CREATE FUNCTION public.can_view_student_work_for_question(p_question text, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM questions q
    JOIN topics t ON t.id = q.topic_id
    JOIN courses c ON c.id = t.course_id
    WHERE q.id::text = p_question AND (can_manage_course(c.id, p_user) OR c.creator_id = p_user)
  )
$$;

-- ---- access helpers used by the document policies ----
-- Course of a topic, ignoring RLS (a policy on topic_documents must not depend on what the caller can see in topics).
CREATE OR REPLACE FUNCTION public.document_topic_course(p_topic_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT course_id FROM topics WHERE id = p_topic_id
$$;

-- "Does the CURRENT caller have access to this course?" Policies run with the caller's privileges and
-- has_course_access(course, user) is deliberately not executable by clients (it would let anyone ask whether
-- some other user subscribes), so the policies use this wrapper, which can only ever answer for auth.uid().
CREATE OR REPLACE FUNCTION public.caller_has_course_access(p_course_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_course_access(p_course_id, auth.uid())
$$;

-- =====================================================================
-- 3. SLUG HELPERS
-- =====================================================================

CREATE FUNCTION public.slugify(value text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  WITH s AS (
    SELECT trim(both '-' FROM regexp_replace(lower(regexp_replace(coalesce(value, ''), '[''’]', '', 'g')), '[^a-z0-9]+', '-', 'g')) AS v
  )
  SELECT coalesce(nullif(CASE WHEN length(v) > 60 THEN regexp_replace(left(v, 61), '-[^-]*$', '') ELSE v END, ''), 'untitled') FROM s
$$;

CREATE FUNCTION public.reserved_slug(level text, slug text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE level
    WHEN 'topic' THEN slug IN ('subscribe', 'docs', 'homework')
    WHEN 'question' THEN slug IN ('practice', 'guide', 'questions')
    ELSE false
  END
$$;

-- Fills in a unique, URL-friendly slug (per parent) on insert, and again if the row moves parent.
CREATE FUNCTION public.set_slug()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  base text; candidate text; n integer := 1; taken boolean;
BEGIN
  IF TG_TABLE_NAME = 'questions' THEN
    IF NEW.parent_question_id IS NOT NULL THEN NEW.slug := NULL; RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' AND (NEW.topic_id IS DISTINCT FROM OLD.topic_id OR OLD.parent_question_id IS NOT NULL) THEN NEW.slug := NULL; END IF;
  ELSIF TG_TABLE_NAME = 'topics' THEN
    IF TG_OP = 'UPDATE' AND NEW.course_id IS DISTINCT FROM OLD.course_id THEN NEW.slug := NULL; END IF;
  ELSIF TG_TABLE_NAME = 'topic_documents' THEN
    IF TG_OP = 'UPDATE' AND NEW.topic_id IS DISTINCT FROM OLD.topic_id THEN NEW.slug := NULL; END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.course_id IS DISTINCT FROM OLD.course_id THEN
    NEW.slug := NULL;
  END IF;

  IF NEW.slug IS NOT NULL AND NEW.slug <> '' THEN RETURN NEW; END IF;

  IF TG_TABLE_NAME = 'topics' THEN
    base := slugify(NEW.name);
    IF reserved_slug('topic', base) THEN base := base || '-topic'; END IF;
  ELSE
    base := slugify(NEW.title);
    IF TG_TABLE_NAME = 'questions' AND reserved_slug('question', base) THEN base := base || '-question'; END IF;
  END IF;

  candidate := base;
  LOOP
    IF TG_TABLE_NAME = 'topics' THEN
      SELECT EXISTS (SELECT 1 FROM topics WHERE course_id IS NOT DISTINCT FROM NEW.course_id AND slug = candidate AND id <> NEW.id) INTO taken;
    ELSIF TG_TABLE_NAME = 'questions' THEN
      SELECT EXISTS (SELECT 1 FROM questions WHERE topic_id = NEW.topic_id AND parent_question_id IS NULL AND slug = candidate AND id <> NEW.id) INTO taken;
    ELSIF TG_TABLE_NAME = 'topic_documents' THEN
      SELECT EXISTS (SELECT 1 FROM topic_documents WHERE topic_id = NEW.topic_id AND slug = candidate AND id <> NEW.id) INTO taken;
    ELSIF TG_TABLE_NAME = 'course_documents' THEN
      SELECT EXISTS (SELECT 1 FROM course_documents WHERE course_id = NEW.course_id AND slug = candidate AND id <> NEW.id) INTO taken;
    ELSE
      SELECT EXISTS (SELECT 1 FROM homework_assignments WHERE course_id = NEW.course_id AND slug = candidate AND id <> NEW.id) INTO taken;
    END IF;
    EXIT WHEN NOT taken;
    n := n + 1;
    candidate := base || '-' || n;
  END LOOP;
  NEW.slug := candidate;
  RETURN NEW;
END;
$$;

-- =====================================================================
-- 4. TRIGGER FUNCTIONS (integrity + privilege protection)
-- =====================================================================

CREATE FUNCTION public.update_updated_at_column()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE FUNCTION public.update_question_discussions_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

-- New auth user -> profile + role. Everyone starts as a student; a verified-domain
-- rule for creators is deployment-specific, so it is left out of this public version.
CREATE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.email IS NULL OR NEW.is_anonymous = true THEN RETURN NEW; END IF;
  INSERT INTO profiles (id, email, name, role)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)), 'student')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO user_roles (user_id, role) VALUES (NEW.id, 'student') ON CONFLICT (user_id, role) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.handle_new_course()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.creator_id IS NOT NULL THEN
    INSERT INTO course_members (course_id, user_id, role) VALUES (NEW.id, NEW.creator_id, 'course_admin')
    ON CONFLICT (course_id, user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.create_default_about_blocks()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO course_about_blocks (course_id, heading, body_content, color_theme, display_order) VALUES
    (NEW.id, 'Course focus', '', 'pastel_blue', 0),
    (NEW.id, 'What you will practise', '', 'pastel_green', 1),
    (NEW.id, 'How the course works', '', 'pastel_purple', 2);
  RETURN NEW;
END;
$$;

-- Students may not change their own role or email.
CREATE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND (NEW.role IS DISTINCT FROM OLD.role OR NEW.email IS DISTINCT FROM OLD.email)
     AND NOT is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Changing role or email on a profile is not permitted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- Only the server (no JWT) or an admin may write AI feedback onto an attempt.
CREATE FUNCTION public.lock_attempt_ai_feedback()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR is_admin(auth.uid()) THEN RETURN NEW; END IF;
  IF (TG_OP = 'INSERT' AND NEW.ai_feedback IS NOT NULL)
     OR (TG_OP = 'UPDATE' AND NEW.ai_feedback IS DISTINCT FROM OLD.ai_feedback) THEN
    RAISE EXCEPTION 'ai_feedback cannot be set by students' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- Students may not edit server-owned columns on their rating rows.
CREATE FUNCTION public.lock_rating_server_columns()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR is_admin(auth.uid()) THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.ai_feedback IS NOT NULL OR COALESCE(NEW.admin_priority, false) OR COALESCE(NEW.admin_completed, false) THEN
      RAISE EXCEPTION 'ai_feedback and admin fields cannot be set by students' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.ai_feedback IS DISTINCT FROM OLD.ai_feedback
     OR NEW.admin_priority IS DISTINCT FROM OLD.admin_priority
     OR NEW.admin_completed IS DISTINCT FROM OLD.admin_completed
     OR NEW.attempt_id IS DISTINCT FROM OLD.attempt_id
     OR NEW.id IS DISTINCT FROM OLD.id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'ai_feedback and admin fields cannot be changed by students' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- An attempt cannot be re-pointed at a question the student was never entitled to.
CREATE FUNCTION public.protect_attempt_question()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.question_id IS DISTINCT FROM OLD.question_id AND auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'An attempt cannot be moved to another question' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.require_rating_for_attempt_feedback()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.ai_feedback IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.ai_feedback IS DISTINCT FROM OLD.ai_feedback)
     AND auth.uid() IS NOT NULL AND NOT is_admin(auth.uid())
     AND NOT EXISTS (SELECT 1 FROM ratings r WHERE r.attempt_id = NEW.id AND r.difficulty IS NOT NULL AND r.question_quality IS NOT NULL) THEN
    RAISE EXCEPTION 'Rate this question before saving its feedback' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.require_rating_for_rating_feedback()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.ai_feedback IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.ai_feedback IS DISTINCT FROM OLD.ai_feedback)
     AND (NEW.difficulty IS NULL OR NEW.question_quality IS NULL)
     AND auth.uid() IS NOT NULL AND NOT is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Rate this question before saving its feedback' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- Server-side timestamps: students cannot back-date or forge completion times.
CREATE FUNCTION public.stamp_attempt_times()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_student boolean := auth.uid() IS NOT NULL;
  v_explicit boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_student AND (NEW.completed_at IS NOT NULL OR NEW.completed_at_from_client OR NEW.created_at IS DISTINCT FROM now()) THEN
      v_student := NOT is_admin(auth.uid());
    END IF;
    IF v_student THEN
      NEW.created_at := now();
      NEW.completed_at := NULL;
      NEW.completed_at_from_client := false;
    END IF;
    IF NEW.completed_at IS NULL AND NEW.ended_at IS NOT NULL THEN NEW.completed_at := now(); END IF;
    RETURN NEW;
  END IF;

  v_explicit := NEW.completed_at IS DISTINCT FROM OLD.completed_at
             OR NEW.completed_at_from_client IS DISTINCT FROM OLD.completed_at_from_client;
  IF v_student
     AND (NEW.started_at IS DISTINCT FROM OLD.started_at OR NEW.created_at IS DISTINCT FROM OLD.created_at OR v_explicit)
     AND NOT is_admin(auth.uid()) THEN
    NEW.started_at := OLD.started_at;
    NEW.created_at := OLD.created_at;
    NEW.completed_at := OLD.completed_at;
    NEW.completed_at_from_client := OLD.completed_at_from_client;
    v_explicit := false;
  END IF;
  IF NOT v_explicit AND NEW.completed_at IS NULL AND NEW.ended_at IS NOT NULL THEN
    NEW.completed_at := now();
    NEW.completed_at_from_client := false;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.reset_submission_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_admin(auth.uid()) AND is_creator(auth.uid()) THEN NEW.status := 'pending'; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.validate_question_part_number()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.parent_question_id IS NOT NULL AND NEW.status = 'approved' THEN
    IF EXISTS (SELECT 1 FROM questions WHERE parent_question_id = NEW.parent_question_id
               AND part_number = NEW.part_number AND id <> NEW.id AND status = 'approved') THEN
      RAISE EXCEPTION 'Duplicate part number % for parent question %', NEW.part_number, NEW.parent_question_id;
    END IF;
    IF NEW.part_number IS NULL OR NEW.part_number < 1 THEN
      RAISE EXCEPTION 'Part number must be a positive integer, got: %', NEW.part_number;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Keeps the per-day, per-question rollup in step with ratings.
CREATE FUNCTION public.update_question_analytics()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_question_id uuid; v_date date;
BEGIN
  SELECT a.question_id, a.started_at::date INTO v_question_id, v_date FROM attempts a WHERE a.id = NEW.attempt_id;
  INSERT INTO analytics_daily_question (date, question_id, attempts_count, avg_difficulty, avg_quality, avg_confidence, avg_time_seconds)
  SELECT v_date, v_question_id, COUNT(*), AVG(r.difficulty), AVG(r.question_quality), AVG(r.confidence), AVG(a.duration_seconds)
  FROM attempts a LEFT JOIN ratings r ON r.attempt_id = a.id
  WHERE a.question_id = v_question_id AND a.started_at::date = v_date
  GROUP BY a.question_id
  ON CONFLICT (date, question_id) DO UPDATE SET
    attempts_count = EXCLUDED.attempts_count, avg_difficulty = EXCLUDED.avg_difficulty,
    avg_quality = EXCLUDED.avg_quality, avg_confidence = EXCLUDED.avg_confidence,
    avg_time_seconds = EXCLUDED.avg_time_seconds;
  RETURN NEW;
END;
$$;

-- =====================================================================
-- 5. TRIGGERS
-- =====================================================================

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TRIGGER on_course_created AFTER INSERT ON public.courses FOR EACH ROW EXECUTE FUNCTION public.handle_new_course();
CREATE TRIGGER create_default_about_blocks_trigger AFTER INSERT ON public.courses FOR EACH ROW EXECUTE FUNCTION public.create_default_about_blocks();

CREATE TRIGGER protect_profile_privileged_columns BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.protect_profile_privileged_columns();

CREATE TRIGGER stamp_attempt_times BEFORE INSERT OR UPDATE ON public.attempts FOR EACH ROW EXECUTE FUNCTION public.stamp_attempt_times();
CREATE TRIGGER lock_attempt_ai_feedback BEFORE INSERT OR UPDATE ON public.attempts FOR EACH ROW EXECUTE FUNCTION public.lock_attempt_ai_feedback();
CREATE TRIGGER protect_attempt_question BEFORE UPDATE ON public.attempts FOR EACH ROW EXECUTE FUNCTION public.protect_attempt_question();
CREATE TRIGGER require_rating_before_feedback BEFORE INSERT OR UPDATE ON public.attempts FOR EACH ROW EXECUTE FUNCTION public.require_rating_for_attempt_feedback();

CREATE TRIGGER lock_rating_server_columns BEFORE INSERT OR UPDATE ON public.ratings FOR EACH ROW EXECUTE FUNCTION public.lock_rating_server_columns();
CREATE TRIGGER require_rating_before_feedback BEFORE INSERT OR UPDATE ON public.ratings FOR EACH ROW EXECUTE FUNCTION public.require_rating_for_rating_feedback();
CREATE TRIGGER trigger_update_question_analytics AFTER INSERT OR UPDATE ON public.ratings FOR EACH ROW EXECUTE FUNCTION public.update_question_analytics();

CREATE TRIGGER trg_validate_question_part_number BEFORE INSERT OR UPDATE ON public.questions FOR EACH ROW EXECUTE FUNCTION public.validate_question_part_number();
CREATE TRIGGER questions_set_slug BEFORE INSERT OR UPDATE ON public.questions FOR EACH ROW EXECUTE FUNCTION public.set_slug();
CREATE TRIGGER topics_set_slug BEFORE INSERT OR UPDATE ON public.topics FOR EACH ROW EXECUTE FUNCTION public.set_slug();
CREATE TRIGGER topic_documents_set_slug BEFORE INSERT OR UPDATE ON public.topic_documents FOR EACH ROW EXECUTE FUNCTION public.set_slug();
CREATE TRIGGER course_documents_set_slug BEFORE INSERT OR UPDATE ON public.course_documents FOR EACH ROW EXECUTE FUNCTION public.set_slug();
CREATE TRIGGER homework_assignments_set_slug BEFORE INSERT OR UPDATE ON public.homework_assignments FOR EACH ROW EXECUTE FUNCTION public.set_slug();

CREATE TRIGGER reset_submission_status_on_update BEFORE UPDATE ON public.creator_submissions FOR EACH ROW EXECUTE FUNCTION public.reset_submission_status();

CREATE TRIGGER update_question_discussions_updated_at BEFORE UPDATE ON public.question_discussions FOR EACH ROW EXECUTE FUNCTION public.update_question_discussions_updated_at();
CREATE TRIGGER update_course_about_blocks_updated_at BEFORE UPDATE ON public.course_about_blocks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_course_discount_codes_updated_at BEFORE UPDATE ON public.course_discount_codes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_course_reviews_updated_at BEFORE UPDATE ON public.course_reviews FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_platform_ai_settings_updated_at BEFORE UPDATE ON public.platform_ai_settings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_subscription_plans_updated_at BEFORE UPDATE ON public.subscription_plans FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_syllabus_items_updated_at BEFORE UPDATE ON public.syllabus_items FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_syllabus_sections_updated_at BEFORE UPDATE ON public.syllabus_sections FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_user_subscriptions_updated_at BEFORE UPDATE ON public.user_subscriptions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_user_syllabus_mastery_updated_at BEFORE UPDATE ON public.user_syllabus_mastery FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =====================================================================
-- 6. RPCs CALLED BY THE APP AND EDGE FUNCTIONS
-- =====================================================================

-- Everything the voice tutor needs for one question, including the model answer.
-- Server-side only (service_role): the model answer must never reach a browser.
CREATE FUNCTION public.get_tutor_context(p_question_id uuid, p_user_id uuid)
RETURNS TABLE (
  question_id uuid, question_text text, parent_question_text text, part_number integer,
  model_answer text, hints jsonb, notes_to_gpt text,
  system_prompt text, system_termination_prompt text,
  subject_prompt text, topic_prompt text,
  termination_subject_prompt text, termination_topic_prompt text
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT q.id, q.question_text, q.parent_question_text, q.part_number, q.model_answer, q.hints, q.notes_to_gpt,
         (SELECT s.value FROM settings s WHERE s.key = 'system_prompt' LIMIT 1),
         (SELECT s.value FROM settings s WHERE s.key = 'termination_prompt' LIMIT 1),
         c.subject_prompt, t.topic_prompt, c.termination_subject_prompt, t.termination_topic_prompt
  FROM questions q
  JOIN topics t ON t.id = q.topic_id
  JOIN courses c ON c.id = t.course_id
  WHERE q.id = p_question_id
    AND p_user_id IS NOT NULL
    AND (c.is_active OR can_edit_course_content(c.id, p_user_id))
    AND (q.status = 'approved' OR (q.status = 'draft' AND can_edit_course_content(c.id, p_user_id)))
    AND (q.is_free_preview IS TRUE OR has_course_access(c.id, p_user_id))
$$;

-- The landing-page demo: only questions explicitly listed in demo_questions.
CREATE FUNCTION public.get_demo_question(p_question_id uuid)
RETURNS TABLE (id uuid, title text, question_text text, question_format text, hints jsonb, hint_images jsonb,
               model_answer text, answer_format text, difficulty_hint integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT q.id, q.title, q.question_text, q.question_format, q.hints, q.hint_images,
         q.model_answer, q.answer_format, q.difficulty_hint
  FROM questions q JOIN demo_questions d ON d.question_id = q.id
  WHERE q.id = p_question_id AND q.status = 'approved'
$$;

-- Lists question titles a caller may start (no bodies, no answers).
CREATE FUNCTION public.get_available_questions(p_topic_ids uuid[])
RETURNS TABLE (id uuid, topic_id uuid, title text, is_free_preview boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT q.id, q.topic_id, q.title, q.is_free_preview
  FROM questions q JOIN topics t ON t.id = q.topic_id
  WHERE q.topic_id = ANY (p_topic_ids)
    AND (q.status = 'approved' OR (q.status = 'draft' AND can_edit_course_content(t.course_id, auth.uid())))
    AND q.parent_question_id IS NULL
    AND (q.is_free_preview IS TRUE OR has_course_access(t.course_id, auth.uid()))
$$;

-- Question counts per topic (counts only; safe to show on a public course page).
CREATE FUNCTION public.get_course_question_counts(p_course_id uuid)
RETURNS TABLE (topic_id uuid, total_questions integer, free_questions integer,
               completed_questions integer, completed_free_questions integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH units AS (
    SELECT q.id, q.topic_id, q.is_free_preview IS TRUE AS is_free
    FROM questions q
    JOIN topics t ON t.id = q.topic_id
    JOIN courses c ON c.id = t.course_id
    WHERE t.course_id = p_course_id
      AND (c.is_active OR can_edit_course_content(t.course_id, auth.uid()))
      AND (q.status = 'approved' OR (q.status = 'draft' AND can_edit_course_content(t.course_id, auth.uid())))
      -- count answerable units: a part, or a question that has no parts
      AND (q.parent_question_id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM questions p WHERE p.parent_question_id = q.id))
  ),
  done AS (
    SELECT DISTINCT a.question_id FROM attempts a
    WHERE a.user_id = auth.uid() AND a.ended_at IS NOT NULL AND a.question_id IN (SELECT u.id FROM units u)
  )
  SELECT u.topic_id, count(*)::integer, count(*) FILTER (WHERE u.is_free)::integer,
         count(*) FILTER (WHERE d.question_id IS NOT NULL)::integer,
         count(*) FILTER (WHERE d.question_id IS NOT NULL AND u.is_free)::integer
  FROM units u LEFT JOIN done d ON d.question_id = u.id
  GROUP BY u.topic_id
$$;

-- Service-side helpers for the auth / Stripe edge functions.
CREATE FUNCTION public.auth_user_exists(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id)
$$;

CREATE FUNCTION public.find_user_id_by_email(p_email text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT id FROM auth.users
  WHERE lower(email) = lower(btrim(p_email)) AND email_confirmed_at IS NOT NULL
  ORDER BY created_at LIMIT 1
$$;

-- Simple per-email, per-action sliding-window rate limiter for the OTP flow.
CREATE FUNCTION public.check_rate_limit(p_email text, p_action text, p_max_attempts integer, p_window_minutes integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_record auth_rate_limits%ROWTYPE;
BEGIN
  SELECT * INTO v_record FROM auth_rate_limits WHERE email = p_email AND action = p_action;
  IF NOT FOUND THEN
    INSERT INTO auth_rate_limits (email, action, attempt_count, window_start, last_attempt) VALUES (p_email, p_action, 1, now(), now());
    RETURN true;
  END IF;
  IF v_record.window_start < now() - make_interval(mins => p_window_minutes) THEN
    UPDATE auth_rate_limits SET attempt_count = 1, window_start = now(), last_attempt = now() WHERE email = p_email AND action = p_action;
    RETURN true;
  END IF;
  IF v_record.attempt_count >= p_max_attempts THEN RETURN false; END IF;
  UPDATE auth_rate_limits SET attempt_count = attempt_count + 1, last_attempt = now() WHERE email = p_email AND action = p_action;
  RETURN true;
END;
$$;

CREATE FUNCTION public.cleanup_expired_otp_codes()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM auth_otp_codes WHERE expires_at < now();
  DELETE FROM auth_rate_limits WHERE window_start < now() - interval '1 hour';
END;
$$;

-- ---- invite codes, discount codes, documents, answers: server-side checks (nothing here is listable by clients) ----
CREATE OR REPLACE FUNCTION public.join_course_with_invite_code(p_code text)
RETURNS TABLE (course_id uuid, course_title text, already_enrolled boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_code  course_invite_codes%ROWTYPE;
  v_title text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  -- Slow down guessing: 10 attempts per 10 minutes per user
  IF NOT public.check_rate_limit(v_uid::text, 'invite_code', 10, 10) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;

  SELECT * INTO v_code FROM course_invite_codes
  WHERE upper(code) = upper(btrim(p_code)) AND is_active
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid_code' USING ERRCODE = 'P0001'; END IF;
  IF v_code.expires_at IS NOT NULL AND v_code.expires_at < now() THEN
    RAISE EXCEPTION 'expired_code' USING ERRCODE = 'P0001';
  END IF;
  IF v_code.max_uses IS NOT NULL AND v_code.use_count >= v_code.max_uses THEN
    RAISE EXCEPTION 'code_limit_reached' USING ERRCODE = 'P0001';
  END IF;

  SELECT c.title INTO v_title FROM courses c WHERE c.id = v_code.course_id;

  IF EXISTS (SELECT 1 FROM course_enrollments e WHERE e.user_id = v_uid AND e.course_id = v_code.course_id) THEN
    RETURN QUERY SELECT v_code.course_id, v_title, true;
    RETURN;
  END IF;

  INSERT INTO course_enrollments (user_id, course_id) VALUES (v_uid, v_code.course_id);
  UPDATE course_invite_codes SET use_count = use_count + 1 WHERE id = v_code.id;
  RETURN QUERY SELECT v_code.course_id, v_title, false;
END;
$$;

-- Emailed invite links: only the person the invite was addressed to can accept it.
CREATE OR REPLACE FUNCTION public.accept_course_email_invite(p_token text)
RETURNS TABLE (course_id uuid, course_title text, already_enrolled boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_email  text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_invite course_email_invites%ROWTYPE;
  v_title  text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.check_rate_limit(v_uid::text, 'invite_token', 10, 10) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;

  SELECT * INTO v_invite FROM course_email_invites
  WHERE token = p_token AND status = 'pending' AND expires_at > now() AND lower(email) = v_email
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid_invite' USING ERRCODE = 'P0001'; END IF;

  SELECT c.title INTO v_title FROM courses c WHERE c.id = v_invite.course_id;

  IF NOT EXISTS (SELECT 1 FROM course_enrollments e WHERE e.user_id = v_uid AND e.course_id = v_invite.course_id) THEN
    INSERT INTO course_enrollments (user_id, course_id) VALUES (v_uid, v_invite.course_id);
    UPDATE course_email_invites SET status = 'accepted', accepted_at = now() WHERE id = v_invite.id;
    RETURN QUERY SELECT v_invite.course_id, v_title, false;
  ELSE
    UPDATE course_email_invites SET status = 'accepted', accepted_at = now() WHERE id = v_invite.id;
    RETURN QUERY SELECT v_invite.course_id, v_title, true;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_discount_code(p_course_id uuid, p_code text, p_billing_interval text DEFAULT 'month')
RETURNS TABLE (valid boolean, discount_type text, discount_value integer, reason text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  d course_discount_codes%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.check_rate_limit(v_uid::text, 'discount_code', 10, 10) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;

  SELECT * INTO d FROM course_discount_codes
  WHERE course_id = p_course_id AND upper(code) = upper(btrim(p_code)) AND is_active;
  IF NOT FOUND THEN RETURN QUERY SELECT false, NULL::text, NULL::integer, 'invalid'::text; RETURN; END IF;
  IF d.expires_at IS NOT NULL AND d.expires_at < now() THEN
    RETURN QUERY SELECT false, NULL::text, NULL::integer, 'expired'::text; RETURN;
  END IF;
  IF d.max_uses IS NOT NULL AND d.use_count >= d.max_uses THEN
    RETURN QUERY SELECT false, NULL::text, NULL::integer, 'used_up'::text; RETURN;
  END IF;
  IF d.billing_interval <> 'both' AND d.billing_interval <> p_billing_interval THEN
    RETURN QUERY SELECT false, NULL::text, NULL::integer, 'wrong_interval'::text; RETURN;
  END IF;
  RETURN QUERY SELECT true, d.discount_type, d.discount_value, NULL::text;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_course_document_outline(p_course_id uuid)
RETURNS TABLE (kind text, id uuid, topic_id uuid, title text, display_order integer, requires_subscription boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'course'::text, d.id, NULL::uuid, d.title, d.display_order, d.requires_subscription
  FROM course_documents d
  JOIN courses c ON c.id = d.course_id
  WHERE d.course_id = p_course_id AND (public.can_edit_course_content(c.id, auth.uid())
         OR (c.is_active AND (c.is_public
             OR EXISTS (SELECT 1 FROM course_enrollments e WHERE e.course_id = c.id AND e.user_id = auth.uid()))))
  UNION ALL
  SELECT 'topic'::text, td.id, td.topic_id, td.title, td.display_order, td.requires_subscription
  FROM topic_documents td
  JOIN topics t ON t.id = td.topic_id
  JOIN courses c ON c.id = t.course_id
  WHERE t.course_id = p_course_id AND (public.can_edit_course_content(c.id, auth.uid())
         OR (c.is_active AND (c.is_public
             OR EXISTS (SELECT 1 FROM course_enrollments e WHERE e.course_id = c.id AND e.user_id = auth.uid()))))
$$;

-- Returns the three protected columns for the questions the caller is allowed to see them for:
--   * editors (platform admin, the question's author, creators/admins of its course): all three, drafts included
--   * students: model_answer and hints, only for an approved question they may practise AND have an
--     attempt on (the question, its parent, or one of its parts). notes_to_gpt is never returned to students.
-- Questions the caller may not see are simply absent from the result.
CREATE OR REPLACE FUNCTION public.get_question_secrets(p_question_ids uuid[])
RETURNS TABLE (question_id uuid, model_answer text, hints jsonb, notes_to_gpt text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR p_question_ids IS NULL THEN RETURN; END IF;
  IF cardinality(p_question_ids) > 200 THEN RAISE EXCEPTION 'too_many_ids' USING ERRCODE = '54000'; END IF;

  RETURN QUERY
  SELECT q.id,
         CASE WHEN x.is_editor OR x.student_ok THEN q.model_answer END,
         CASE WHEN x.is_editor OR x.student_ok THEN q.hints END,
         CASE WHEN x.is_editor THEN q.notes_to_gpt END
  FROM questions q
  LEFT JOIN topics t ON t.id = q.topic_id
  CROSS JOIN LATERAL (
    SELECT
      (public.is_admin(v_uid)
       OR q.creator_id = v_uid
       OR (t.course_id IS NOT NULL AND public.can_edit_course_content(t.course_id, v_uid))) AS is_editor,
      (q.status = 'approved'
       AND (q.is_free_preview IS TRUE OR public.has_course_access(t.course_id, v_uid))
       AND EXISTS (
         SELECT 1 FROM attempts a
         WHERE a.user_id = v_uid
           AND (a.question_id = q.id
                OR a.question_id = q.parent_question_id
                OR a.question_id IN (SELECT c.id FROM questions c WHERE c.parent_question_id = q.id))
       )) AS student_ok
  ) x
  WHERE q.id = ANY (p_question_ids) AND (x.is_editor OR x.student_ok);
END;
$$;

-- =====================================================================
-- 7. FUNCTION PRIVILEGES
-- Postgres grants EXECUTE to PUBLIC by default; take it away, then grant back
-- only what each role needs. Predicates used inside RLS policies must stay
-- callable by anon/authenticated or policy evaluation itself fails.
-- =====================================================================

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.has_role(uuid, public.app_role), public.is_admin(uuid), public.is_creator(uuid),
  public.is_course_member(uuid, uuid), public.is_course_student(uuid, uuid), public.is_course_creator(uuid, uuid),
  public.is_course_admin(uuid, uuid), public.get_course_role(uuid, uuid),
  public.can_edit_course_content(uuid, uuid), public.can_manage_course(uuid, uuid),
  public.can_view_paid_question(uuid, uuid), public.can_start_question(uuid),
  public.can_access_student_feedback(uuid, uuid), public.can_reply_to_student_feedback_reply(uuid, uuid),
  public.can_reply_to_user_feedback_reply(uuid, uuid), public.can_view_student_work_for_question(text, uuid),
  public.slugify(text), public.reserved_slug(text, text)
TO anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_demo_question(uuid), public.get_course_question_counts(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_available_questions(uuid[]) TO authenticated, service_role;

-- Document policies and the outline call these; they only ever answer for the caller.
GRANT EXECUTE ON FUNCTION public.caller_has_course_access(uuid), public.document_topic_course(uuid), public.get_course_document_outline(uuid)
TO anon, authenticated, service_role;
-- Signed-in only: redeem an invite code, check a discount code, accept an emailed invite, fetch answers/hints.
GRANT EXECUTE ON FUNCTION
  public.join_course_with_invite_code(text), public.accept_course_email_invite(text),
  public.check_discount_code(uuid, text, text), public.get_question_secrets(uuid[])
TO authenticated, service_role;

-- Signed URLs (get-signed-url edge function): a file may be signed only if it is referenced from something the caller can
-- already see. SECURITY INVOKER, so row level security decides; answer and hint images only where get_question_secrets() returns a row.
CREATE OR REPLACE FUNCTION public.can_sign_question_image(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT p_path IS NOT NULL
     AND length(p_path) BETWEEN 3 AND 500
     AND p_path !~ '(^/|\.\./|//)'
     AND (
       EXISTS (SELECT 1 FROM courses c WHERE c.cover_image_url IS NOT NULL AND strpos(c.cover_image_url, p_path) > 0)
       OR EXISTS (SELECT 1 FROM questions q
                  WHERE strpos(coalesce(array_to_string(q.question_images, ' '), '') || ' ' || coalesce(q.extract_url, ''), p_path) > 0)
       OR EXISTS (SELECT 1 FROM questions q
                  WHERE strpos(coalesce(array_to_string(q.answer_images, ' '), '') || ' ' || coalesce(q.hint_images::text, ''), p_path) > 0
                    AND EXISTS (SELECT 1 FROM public.get_question_secrets(ARRAY[q.id])))
       OR EXISTS (SELECT 1 FROM topics t WHERE strpos(coalesce(t.guide_text, ''), p_path) > 0)
       OR EXISTS (SELECT 1 FROM course_documents d WHERE strpos(coalesce(d.content, ''), p_path) > 0)
       OR EXISTS (SELECT 1 FROM topic_documents d WHERE strpos(coalesce(d.content, ''), p_path) > 0)
       OR EXISTS (SELECT 1 FROM course_about_blocks b WHERE strpos(coalesce(b.body_content, ''), p_path) > 0)
       OR EXISTS (SELECT 1 FROM creator_submissions s
                  WHERE strpos(coalesce(array_to_string(s.question_images, ' '), '') || ' ' || coalesce(array_to_string(s.answer_images, ' '), '') || ' '
                               || coalesce(s.hint_images::text, '') || ' ' || coalesce(s.extract_url, '') || ' ' || coalesce(s.attachment_url, ''), p_path) > 0)
       OR EXISTS (SELECT 1 FROM attempts a WHERE strpos(coalesce(array_to_string(a.images, ' '), ''), p_path) > 0)
       OR EXISTS (SELECT 1 FROM photo_uploads p WHERE strpos(coalesce(p.image_url, ''), p_path) > 0)
     )
$$;

REVOKE ALL ON FUNCTION public.can_sign_question_image(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_sign_question_image(text) TO authenticated, service_role;

-- model_answer, hints and notes_to_gpt cannot be read through the REST table by anyone: RLS cannot hide
-- columns, so column privileges are used. They are returned by get_question_secrets() under stricter rules
-- (editors: all three; students: answer + hints, only after starting an attempt). Writes are unchanged.
-- A new questions column must be added to this list (rls_gaps.test.sql fails if it is forgotten).
REVOKE SELECT ON public.questions FROM anon, authenticated;
GRANT SELECT (
  id, topic_id, title, question_text, difficulty_hint, status, creator_id, created_at, question_format,
  answer_format, question_images, hint_images, answer_images, parent_question_id, part_number, has_extract,
  extract_content, extract_url, extract_time_minutes, extract_instructions, extract_description,
  extract_subscription_needed, extract_subscription_details, parent_question_text, parent_question_format,
  shared_text_sections, extract_title, extract_format, is_free_preview, slug
) ON public.questions TO anon, authenticated;

-- Server-only: these return answers, look up other users, or mutate throttling state.
GRANT EXECUTE ON FUNCTION
  public.get_tutor_context(uuid, uuid), public.auth_user_exists(uuid), public.find_user_id_by_email(text),
  public.check_rate_limit(text, text, integer, integer), public.cleanup_expired_otp_codes()
TO service_role;

-- Trigger functions run as the trigger owner; nobody needs to call them directly.
GRANT EXECUTE ON FUNCTION
  public.set_slug(), public.update_updated_at_column(), public.update_question_discussions_updated_at()
TO anon, authenticated, service_role;

-- =====================================================================
-- 8. ROW LEVEL SECURITY POLICIES
-- (RLS is enabled on every table above. A table with RLS on and no policy
--  for a command denies that command to anon/authenticated; service_role bypasses RLS.)
-- Convention: auth.uid() is wrapped as (select auth.uid()) so Postgres evaluates it once per query.
-- =====================================================================

-- ---- identity & roles -------------------------------------------------
CREATE POLICY "own profile: read"   ON public.profiles FOR SELECT USING (id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "own profile: insert" ON public.profiles FOR INSERT WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY "own profile: update" ON public.profiles FOR UPDATE USING (id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "admin: delete profiles" ON public.profiles FOR DELETE TO authenticated USING (public.is_admin((SELECT auth.uid())));

CREATE POLICY "own roles: read"   ON public.user_roles FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'));
CREATE POLICY "admin: grant roles"  ON public.user_roles FOR INSERT TO authenticated WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
CREATE POLICY "admin: change roles" ON public.user_roles FOR UPDATE TO authenticated USING (public.has_role((SELECT auth.uid()), 'admin'));
CREATE POLICY "admin: revoke roles" ON public.user_roles FOR DELETE TO authenticated USING (public.has_role((SELECT auth.uid()), 'admin'));

CREATE POLICY "own sessions: read" ON public.user_sessions FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "own logins: read"   ON public.login_events  FOR SELECT USING (user_id = (SELECT auth.uid()) OR public.is_admin((SELECT auth.uid())));

-- Auth plumbing tables: no client access at all (service_role only).
CREATE POLICY "no client access" ON public.auth_otp_codes   FOR ALL USING (false);
CREATE POLICY "no client access" ON public.auth_rate_limits FOR ALL USING (false);

-- ---- courses ------------------------------------------------------------
CREATE POLICY "courses: public catalogue" ON public.courses FOR SELECT
  USING (is_active AND is_public AND NOT is_archived);
CREATE POLICY "courses: enrolled can read" ON public.courses FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.course_enrollments e WHERE e.course_id = courses.id AND e.user_id = (SELECT auth.uid()) AND e.status = 'active'));
CREATE POLICY "courses: owner manages" ON public.courses FOR ALL
  USING (creator_id = (SELECT auth.uid())) WITH CHECK (creator_id = (SELECT auth.uid()));
CREATE POLICY "courses: any signed-in user can create their own" ON public.courses FOR INSERT
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND creator_id = (SELECT auth.uid()));
CREATE POLICY "courses: course admin updates" ON public.courses FOR UPDATE USING (public.is_course_admin(id, (SELECT auth.uid())));
CREATE POLICY "courses: platform admin" ON public.courses FOR ALL USING (public.is_admin((SELECT auth.uid())));

CREATE POLICY "members: own row or course admin" ON public.course_members FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "members: course admin adds"    ON public.course_members FOR INSERT WITH CHECK (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "members: course admin edits"   ON public.course_members FOR UPDATE USING (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "members: course admin removes" ON public.course_members FOR DELETE USING (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));

-- NOTE: the four policies below deliberately use plain auth.uid() instead of (SELECT auth.uid()).
-- courses and course_enrollments reference each other in their policies; with the sub-select form
-- Postgres reports "infinite recursion detected in policy for relation course_enrollments"
-- when a user enrols in a free course.
CREATE POLICY "enrolments: own"          ON public.course_enrollments FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "enrolments: join free public course" ON public.course_enrollments FOR INSERT
  WITH CHECK (user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.courses c WHERE c.id = course_enrollments.course_id AND c.is_active AND c.is_public AND c.access_type = 'free'));
CREATE POLICY "enrolments: own update"   ON public.course_enrollments FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "enrolments: platform admin" ON public.course_enrollments FOR ALL USING (public.is_admin(auth.uid()));

-- Invite codes are not listable: clients redeem them through join_course_with_invite_code().
CREATE POLICY "invite codes: course admin manages"  ON public.course_invite_codes FOR ALL
  USING (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
-- The addressee is matched on the email claim in their JWT (a policy must not read auth.users).
CREATE POLICY "email invites: addressee reads" ON public.course_email_invites FOR SELECT TO authenticated
  USING (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
CREATE POLICY "email invites: course admin manages" ON public.course_email_invites FOR ALL
  USING (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));

CREATE POLICY "about blocks: public course" ON public.course_about_blocks FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_about_blocks.course_id AND c.is_public));
CREATE POLICY "about blocks: members"       ON public.course_about_blocks FOR SELECT
  USING (public.is_course_member(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "about blocks: editors insert" ON public.course_about_blocks FOR INSERT WITH CHECK (public.can_edit_course_content(course_id, (SELECT auth.uid())));
CREATE POLICY "about blocks: editors update" ON public.course_about_blocks FOR UPDATE USING (public.can_edit_course_content(course_id, (SELECT auth.uid())));
CREATE POLICY "about blocks: editors delete" ON public.course_about_blocks FOR DELETE USING (public.can_edit_course_content(course_id, (SELECT auth.uid())));

CREATE POLICY "disclaimers: own"          ON public.course_disclaimer_acceptances FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "disclaimers: staff"        ON public.course_disclaimer_acceptances FOR SELECT USING (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "disclaimers: accept as self" ON public.course_disclaimer_acceptances FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "reviews: public read"        ON public.course_reviews FOR SELECT USING (true);
CREATE POLICY "reviews: enrolled can write" ON public.course_reviews FOR INSERT
  WITH CHECK (user_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.course_enrollments e WHERE e.course_id = course_reviews.course_id AND e.user_id = (SELECT auth.uid()) AND e.status = 'active'));
CREATE POLICY "reviews: own update" ON public.course_reviews FOR UPDATE USING (user_id = (SELECT auth.uid()));
CREATE POLICY "reviews: own delete" ON public.course_reviews FOR DELETE USING (user_id = (SELECT auth.uid()));

CREATE POLICY "documents: free are public, locked need access" ON public.course_documents FOR SELECT
  USING (requires_subscription IS NOT TRUE OR public.caller_has_course_access(course_id));
CREATE POLICY "documents: editors manage" ON public.course_documents FOR ALL TO authenticated
  USING (public.can_edit_course_content(course_id, (SELECT auth.uid()))) WITH CHECK (public.can_edit_course_content(course_id, (SELECT auth.uid())));
CREATE POLICY "topic documents: free are public, locked need access" ON public.topic_documents FOR SELECT
  USING (requires_subscription IS NOT TRUE OR public.caller_has_course_access(public.document_topic_course(topic_id)));
CREATE POLICY "topic documents: editors manage" ON public.topic_documents FOR ALL TO authenticated
  USING (public.can_edit_course_content((SELECT t.course_id FROM public.topics t WHERE t.id = topic_documents.topic_id), (SELECT auth.uid())))
  WITH CHECK (public.can_edit_course_content((SELECT t.course_id FROM public.topics t WHERE t.id = topic_documents.topic_id), (SELECT auth.uid())));

-- ---- payments ------------------------------------------------------------
CREATE POLICY "plans: active are public"      ON public.subscription_plans FOR SELECT USING (is_active OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "plans: course admin manages"   ON public.subscription_plans FOR ALL USING (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
-- Subscriptions are written only by the Stripe webhook (service_role); clients can only read.
CREATE POLICY "subscriptions: own"          ON public.user_subscriptions FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "subscriptions: course admin" ON public.user_subscriptions FOR SELECT USING (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "subscription events: admin"  ON public.subscription_events FOR SELECT TO authenticated USING (public.is_admin((SELECT auth.uid())));
-- Discount codes are not listable: clients check them through check_discount_code() (checkout re-checks server-side).
CREATE POLICY "discount codes: owner/admin manage" ON public.course_discount_codes FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_discount_codes.course_id
                 AND (c.creator_id = (SELECT auth.uid()) OR public.is_course_admin(c.id, (SELECT auth.uid())))));

-- ---- topics & questions --------------------------------------------------
CREATE POLICY "topics: active are public" ON public.topics FOR SELECT USING (is_active OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "topics: enrolled can read" ON public.topics FOR SELECT
  USING (course_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.course_enrollments e WHERE e.course_id = topics.course_id AND e.user_id = (SELECT auth.uid()) AND e.status = 'active'));
CREATE POLICY "topics: course editors insert" ON public.topics FOR INSERT WITH CHECK (course_id IS NOT NULL AND public.can_edit_course_content(course_id, (SELECT auth.uid())));
CREATE POLICY "topics: course admin updates" ON public.topics FOR UPDATE USING (course_id IS NOT NULL AND public.is_course_admin(course_id, (SELECT auth.uid())));
CREATE POLICY "topics: course admin deletes" ON public.topics FOR DELETE USING (course_id IS NOT NULL AND public.is_course_admin(course_id, (SELECT auth.uid())));
CREATE POLICY "topics: platform admin"       ON public.topics FOR ALL USING (public.is_admin((SELECT auth.uid())));

-- Approved questions are visible only to signed-in users who are entitled to them
-- (free preview, or a paid/enrolled course). Anonymous visitors get nothing.
CREATE POLICY "questions: entitled readers" ON public.questions FOR SELECT TO authenticated
  USING (status = 'approved' AND (is_free_preview IS TRUE OR public.can_view_paid_question(id, topic_id)));
CREATE POLICY "questions: authors see their own" ON public.questions FOR SELECT USING (creator_id = (SELECT auth.uid()));
CREATE POLICY "questions: course editors manage" ON public.questions FOR ALL TO authenticated
  USING (public.can_edit_course_content((SELECT t.course_id FROM public.topics t WHERE t.id = questions.topic_id), (SELECT auth.uid())))
  WITH CHECK (public.can_edit_course_content((SELECT t.course_id FROM public.topics t WHERE t.id = questions.topic_id), (SELECT auth.uid())));
CREATE POLICY "questions: platform admin" ON public.questions FOR ALL USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "question backups: admin read" ON public.questions_backup FOR SELECT USING (public.is_admin((SELECT auth.uid())));
-- demo_questions: RLS on, no policy -> only get_demo_question() (SECURITY DEFINER) can read it.

CREATE POLICY "submissions: own"            ON public.creator_submissions FOR SELECT USING (creator_id = (SELECT auth.uid()));
CREATE POLICY "submissions: admin reads"    ON public.creator_submissions FOR SELECT USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "submissions: creator inserts" ON public.creator_submissions FOR INSERT
  WITH CHECK (creator_id = (SELECT auth.uid()) AND (public.is_creator((SELECT auth.uid())) OR public.is_admin((SELECT auth.uid()))));
CREATE POLICY "submissions: creator edits own pending" ON public.creator_submissions FOR UPDATE
  USING (creator_id = (SELECT auth.uid()) AND public.is_creator((SELECT auth.uid())))
  WITH CHECK (creator_id = (SELECT auth.uid()) AND public.is_creator((SELECT auth.uid())) AND status = 'pending');
CREATE POLICY "submissions: admin updates" ON public.creator_submissions FOR UPDATE USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "submissions: creator deletes own drafts" ON public.creator_submissions FOR DELETE USING (creator_id = (SELECT auth.uid()) AND status = 'draft');

-- ---- practice: attempts, ratings, uploads -------------------------------
CREATE POLICY "attempts: own read"  ON public.attempts FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "attempts: admin read" ON public.attempts FOR SELECT USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "attempts: course admin reads homework attempts" ON public.attempts FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.homework_submissions hs JOIN public.homework_assignments ha ON ha.id = hs.homework_id
                 WHERE hs.attempt_id = attempts.id AND public.is_course_admin(ha.course_id, (SELECT auth.uid()))));
-- You can only start an attempt on a question you are entitled to.
CREATE POLICY "attempts: start entitled question" ON public.attempts FOR INSERT
  WITH CHECK (user_id = (SELECT auth.uid()) AND public.can_start_question(question_id));
CREATE POLICY "attempts: own update" ON public.attempts FOR UPDATE USING (user_id = (SELECT auth.uid()));

CREATE POLICY "ratings: own read" ON public.ratings FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.attempts a WHERE a.id = ratings.attempt_id AND a.user_id = (SELECT auth.uid())));
CREATE POLICY "ratings: admin read" ON public.ratings FOR SELECT USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "ratings: question author reads" ON public.ratings FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.attempts a JOIN public.questions q ON q.id = a.question_id WHERE a.id = ratings.attempt_id AND q.creator_id = (SELECT auth.uid())));
CREATE POLICY "ratings: course admin reads homework ratings" ON public.ratings FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.attempts a JOIN public.homework_submissions hs ON hs.attempt_id = a.id JOIN public.homework_assignments ha ON ha.id = hs.homework_id
                 WHERE a.id = ratings.attempt_id AND public.is_course_admin(ha.course_id, (SELECT auth.uid()))));
CREATE POLICY "ratings: rate own attempt" ON public.ratings FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.attempts a WHERE a.id = ratings.attempt_id AND a.user_id = (SELECT auth.uid())));
CREATE POLICY "ratings: update own" ON public.ratings FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.attempts a WHERE a.id = ratings.attempt_id AND a.user_id = (SELECT auth.uid())));
CREATE POLICY "ratings: admin update" ON public.ratings FOR UPDATE USING (public.is_admin((SELECT auth.uid())));

CREATE POLICY "assessments: admin read" ON public.attempt_assessments FOR SELECT TO authenticated USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "analytics: admin" ON public.analytics_daily_question FOR ALL USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "api usage: admin read" ON public.openai_api_usage FOR SELECT USING (public.is_admin((SELECT auth.uid())));

CREATE POLICY "upload tokens: own attempt" ON public.upload_tokens FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.attempts a WHERE a.id = upload_tokens.attempt_id AND a.user_id = (SELECT auth.uid())));
CREATE POLICY "upload tokens: own attempt only" ON public.upload_tokens FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.attempts a WHERE a.id = upload_tokens.attempt_id AND a.user_id = (SELECT auth.uid())));
CREATE POLICY "photos: own attempt" ON public.photo_uploads FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.attempts a WHERE a.id = photo_uploads.attempt_id AND a.user_id = (SELECT auth.uid())));
CREATE POLICY "photos: admin read" ON public.photo_uploads FOR SELECT USING (public.is_admin((SELECT auth.uid())));
-- Phone uploads arrive via a token-checked edge function (service role). Browsers may only record a photo
-- against their own attempt on the same question.
CREATE POLICY "photos: own attempt insert" ON public.photo_uploads FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.attempts a WHERE a.id = photo_uploads.attempt_id AND a.user_id = (SELECT auth.uid())
                      AND a.question_id = photo_uploads.question_id));

-- ---- homework ------------------------------------------------------------
CREATE POLICY "homework: course admin reads"   ON public.homework_assignments FOR SELECT USING (public.is_course_admin(course_id, (SELECT auth.uid())));
CREATE POLICY "homework: enrolled students read released" ON public.homework_assignments FOR SELECT
  USING (is_active AND available_from <= now() AND EXISTS (
    SELECT 1 FROM public.course_enrollments e WHERE e.course_id = homework_assignments.course_id AND e.user_id = (SELECT auth.uid()) AND e.status = 'active'));
CREATE POLICY "homework: course admin inserts" ON public.homework_assignments FOR INSERT WITH CHECK (public.is_course_admin(course_id, (SELECT auth.uid())));
CREATE POLICY "homework: course admin updates" ON public.homework_assignments FOR UPDATE USING (public.is_course_admin(course_id, (SELECT auth.uid())));
CREATE POLICY "homework: course admin deletes" ON public.homework_assignments FOR DELETE USING (public.is_course_admin(course_id, (SELECT auth.uid())));
CREATE POLICY "homework: platform admin"       ON public.homework_assignments FOR ALL USING (public.is_admin((SELECT auth.uid())));

CREATE POLICY "homework questions: course admin" ON public.homework_questions FOR ALL
  USING (EXISTS (SELECT 1 FROM public.homework_assignments ha WHERE ha.id = homework_questions.homework_id AND public.is_course_admin(ha.course_id, (SELECT auth.uid()))));
CREATE POLICY "homework questions: platform admin" ON public.homework_questions FOR ALL USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "homework questions: enrolled students read" ON public.homework_questions FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.homework_assignments ha JOIN public.course_enrollments e ON e.course_id = ha.course_id
                 WHERE ha.id = homework_questions.homework_id AND ha.is_active AND ha.available_from <= now()
                   AND e.user_id = (SELECT auth.uid()) AND e.status = 'active'));

CREATE POLICY "submissions: own read"   ON public.homework_submissions FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "submissions: course admin reads" ON public.homework_submissions FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.homework_assignments ha WHERE ha.id = homework_submissions.homework_id AND public.is_course_admin(ha.course_id, (SELECT auth.uid()))));
CREATE POLICY "submissions: platform admin reads" ON public.homework_submissions FOR SELECT USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "submissions: student submits own" ON public.homework_submissions FOR INSERT
  WITH CHECK (user_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.homework_assignments ha JOIN public.course_enrollments e ON e.course_id = ha.course_id
    WHERE ha.id = homework_submissions.homework_id AND ha.is_active AND ha.available_from <= now()
      AND e.user_id = (SELECT auth.uid()) AND e.status = 'active'));
CREATE POLICY "submissions: course admin tests own" ON public.homework_submissions FOR INSERT
  WITH CHECK (user_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.homework_assignments ha WHERE ha.id = homework_submissions.homework_id AND public.is_course_admin(ha.course_id, (SELECT auth.uid()))));
CREATE POLICY "submissions: platform admin tests own" ON public.homework_submissions FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()) AND public.is_admin((SELECT auth.uid())));
CREATE POLICY "submissions: own update" ON public.homework_submissions FOR UPDATE USING (user_id = (SELECT auth.uid()));

-- ---- discussion, reports, feedback -----------------------------------------
CREATE POLICY "discussions: read on approved questions" ON public.question_discussions FOR SELECT
  USING ((SELECT auth.uid()) IS NOT NULL AND EXISTS (SELECT 1 FROM public.questions q WHERE q.id = question_discussions.question_id AND q.status = 'approved'));
CREATE POLICY "discussions: post as self" ON public.question_discussions FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "discussions: edit own"   ON public.question_discussions FOR UPDATE USING (user_id = (SELECT auth.uid()));
CREATE POLICY "discussions: delete own" ON public.question_discussions FOR DELETE USING (user_id = (SELECT auth.uid()));
CREATE POLICY "discussion reads: own" ON public.question_discussion_reads FOR SELECT USING (reader_id = (SELECT auth.uid()));
CREATE POLICY "discussion reads: mark as self" ON public.question_discussion_reads FOR INSERT WITH CHECK (reader_id = (SELECT auth.uid()));
CREATE POLICY "discussion reads: update own" ON public.question_discussion_reads FOR UPDATE USING (reader_id = (SELECT auth.uid()));
CREATE POLICY "reply reads: own" ON public.discussion_reply_reads FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "reply reads: mark as self" ON public.discussion_reply_reads FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "reply reads: update own" ON public.discussion_reply_reads FOR UPDATE USING (user_id = (SELECT auth.uid()));

CREATE POLICY "reports: anyone can file" ON public.question_reports FOR INSERT WITH CHECK (true);
CREATE POLICY "reports: own" ON public.question_reports FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "reports: admin reads"   ON public.question_reports FOR SELECT USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "reports: admin updates" ON public.question_reports FOR UPDATE USING (public.is_admin((SELECT auth.uid())));

CREATE POLICY "site feedback: anyone can submit" ON public.user_feedback FOR INSERT WITH CHECK (true);
CREATE POLICY "site feedback: own"   ON public.user_feedback FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "site feedback: admin reads"   ON public.user_feedback FOR SELECT USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "site feedback: admin updates" ON public.user_feedback FOR UPDATE USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "site feedback replies: owner reads" ON public.user_feedback_replies FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.user_feedback f WHERE f.id = user_feedback_replies.feedback_id AND f.user_id = (SELECT auth.uid())));
CREATE POLICY "site feedback replies: admin reads"  ON public.user_feedback_replies FOR SELECT USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "site feedback replies: admin writes" ON public.user_feedback_replies FOR INSERT WITH CHECK (public.is_admin((SELECT auth.uid())));
CREATE POLICY "site feedback replies: owner follows up" ON public.user_feedback_replies FOR INSERT
  WITH CHECK (parent_reply_id IS NULL OR public.can_reply_to_user_feedback_reply(parent_reply_id, (SELECT auth.uid())));
CREATE POLICY "site feedback reads: own" ON public.user_feedback_reply_reads FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "site feedback reads: mark as self" ON public.user_feedback_reply_reads FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "feedback replies: student reads replies to their rating" ON public.student_feedback_replies FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.ratings r JOIN public.attempts a ON a.id = r.attempt_id WHERE r.id = student_feedback_replies.rating_id AND a.user_id = (SELECT auth.uid())));
CREATE POLICY "feedback replies: staff read" ON public.student_feedback_replies FOR SELECT
  USING (public.is_admin((SELECT auth.uid())) OR public.can_access_student_feedback(rating_id, (SELECT auth.uid())) OR replied_by = (SELECT auth.uid()));
CREATE POLICY "feedback replies: staff write" ON public.student_feedback_replies FOR INSERT
  WITH CHECK (public.is_admin((SELECT auth.uid())) OR public.can_access_student_feedback(rating_id, (SELECT auth.uid())));
CREATE POLICY "feedback replies: student follows up" ON public.student_feedback_replies FOR INSERT
  WITH CHECK (parent_reply_id IS NULL OR public.can_reply_to_student_feedback_reply(parent_reply_id, (SELECT auth.uid())));
CREATE POLICY "feedback reply reads: own" ON public.student_feedback_reply_reads FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "feedback reply reads: mark as self" ON public.student_feedback_reply_reads FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));

-- ---- syllabus tracking -------------------------------------------------------
CREATE POLICY "syllabus sections: visible when tracking is on" ON public.syllabus_sections FOR SELECT
  USING (is_active AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = syllabus_sections.course_id AND c.enable_syllabus_tracking
         AND (c.is_public OR EXISTS (SELECT 1 FROM public.course_enrollments e WHERE e.course_id = c.id AND e.user_id = (SELECT auth.uid()) AND e.status = 'active'))));
CREATE POLICY "syllabus sections: course admin manages" ON public.syllabus_sections FOR ALL USING (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "syllabus sections: owner manages" ON public.syllabus_sections FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = syllabus_sections.course_id AND c.creator_id = (SELECT auth.uid())));
CREATE POLICY "syllabus items: visible when tracking is on" ON public.syllabus_items FOR SELECT
  USING (is_active AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = syllabus_items.course_id AND c.enable_syllabus_tracking
         AND (c.is_public OR EXISTS (SELECT 1 FROM public.course_enrollments e WHERE e.course_id = c.id AND e.user_id = (SELECT auth.uid()) AND e.status = 'active'))));
CREATE POLICY "syllabus items: course admin manages" ON public.syllabus_items FOR ALL USING (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "syllabus items: owner manages" ON public.syllabus_items FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = syllabus_items.course_id AND c.creator_id = (SELECT auth.uid())));
CREATE POLICY "syllabus map: visible when tracking is on" ON public.question_syllabus_map FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.syllabus_items si JOIN public.courses c ON c.id = si.course_id WHERE si.id = question_syllabus_map.syllabus_item_id AND c.enable_syllabus_tracking));
CREATE POLICY "syllabus map: course admin manages" ON public.question_syllabus_map FOR ALL
  USING (EXISTS (SELECT 1 FROM public.syllabus_items si WHERE si.id = question_syllabus_map.syllabus_item_id AND (public.is_course_admin(si.course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())))));
CREATE POLICY "syllabus map: owner manages" ON public.question_syllabus_map FOR ALL
  USING (EXISTS (SELECT 1 FROM public.syllabus_items si JOIN public.courses c ON c.id = si.course_id WHERE si.id = question_syllabus_map.syllabus_item_id AND c.creator_id = (SELECT auth.uid())));

CREATE POLICY "mastery: own read"   ON public.user_syllabus_mastery FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "mastery: course staff read" ON public.user_syllabus_mastery FOR SELECT USING (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "mastery: write own"  ON public.user_syllabus_mastery FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "mastery: update own" ON public.user_syllabus_mastery FOR UPDATE USING (user_id = (SELECT auth.uid()));
CREATE POLICY "syllabus events: own read" ON public.user_syllabus_events FOR SELECT USING (user_id = (SELECT auth.uid()));
CREATE POLICY "syllabus events: course staff read" ON public.user_syllabus_events FOR SELECT USING (public.is_course_admin(course_id, (SELECT auth.uid())) OR public.is_admin((SELECT auth.uid())));
CREATE POLICY "syllabus events: write own" ON public.user_syllabus_events FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));

-- ---- platform settings & surveys -----------------------------------------------
-- settings (tutor prompt and other platform configuration) are admin-only; the edge functions read them with the service role.
CREATE POLICY "settings: admin manages"  ON public.settings FOR ALL TO authenticated USING (public.is_admin((SELECT auth.uid()))) WITH CHECK (public.is_admin((SELECT auth.uid())));
CREATE POLICY "ai settings: admin read"   ON public.platform_ai_settings FOR SELECT USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "ai settings: admin insert" ON public.platform_ai_settings FOR INSERT WITH CHECK (public.is_admin((SELECT auth.uid())));
CREATE POLICY "ai settings: admin update" ON public.platform_ai_settings FOR UPDATE USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "surveys: own read"   ON public.student_survey_responses FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "surveys: admin read" ON public.student_survey_responses FOR SELECT TO authenticated USING (public.is_admin((SELECT auth.uid())));
CREATE POLICY "surveys: submit own" ON public.student_survey_responses FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "surveys: update own" ON public.student_survey_responses FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
