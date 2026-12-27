-- Row Level Security tests for the initial schema.
--
-- Everything runs inside one transaction that is rolled back, with invented users and data.
-- Run against a LOCAL database only, after applying the migration, e.g.:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls.test.sql
--
-- Roles are simulated the way PostgREST does it: SET LOCAL ROLE + JWT claim settings.
-- Rows labelled "[known]" are behaviours that are intentionally open; the test pins them down
-- so a change to them is noticed.

BEGIN;
-- The demo seed (supabase/seed.sql) is loaded by `supabase db reset`; these tests assume an empty content set, so clear it here (rolled back at the end).
DELETE FROM public.questions;
DELETE FROM public.topics;
DELETE FROM public.courses;


CREATE SCHEMA t;
CREATE TABLE t.results (n serial, area text, name text, expected text, actual text, ok boolean);
GRANT USAGE ON SCHEMA t TO PUBLIC;
GRANT ALL ON t.results TO PUBLIC;
GRANT USAGE ON SEQUENCE t.results_n_seq TO PUBLIC;

-- Switch to a simulated caller: role 'anon' (uid null) or 'authenticated' (uid given).
CREATE FUNCTION t.become(p_role text, p_uid uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', COALESCE(p_uid::text, ''), true);
  PERFORM set_config('request.jwt.claim.role', p_role, true);
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', p_role)::text, true);
  EXECUTE format('SET LOCAL ROLE %I', p_role);
END $$;

CREATE FUNCTION t.record(p_area text, p_name text, p_expected text, p_actual text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO t.results (area, name, expected, actual, ok) VALUES (p_area, p_name, p_expected, p_actual, p_expected = p_actual)
$$;

-- Expect a query to return exactly p_n rows.
CREATE FUNCTION t.rows(p_area text, p_name text, p_sql text, p_n int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c int;
BEGIN
  BEGIN
    EXECUTE format('SELECT count(*) FROM (%s) x', p_sql) INTO c;
    PERFORM t.record(p_area, p_name, p_n || ' rows', c || ' rows');
  EXCEPTION WHEN OTHERS THEN
    PERFORM t.record(p_area, p_name, p_n || ' rows', 'error: ' || SQLERRM);
  END;
END $$;

-- Expect a statement to be rejected (privilege error, RLS violation, or trigger exception).
CREATE FUNCTION t.denied(p_area text, p_name text, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
    PERFORM t.record(p_area, p_name, 'denied', 'ALLOWED');
  EXCEPTION WHEN OTHERS THEN
    PERFORM t.record(p_area, p_name, 'denied', 'denied');
  END;
END $$;

-- Expect a statement to be accepted.
CREATE FUNCTION t.allowed(p_area text, p_name text, p_sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
    PERFORM t.record(p_area, p_name, 'allowed', 'allowed');
  EXCEPTION WHEN OTHERS THEN
    PERFORM t.record(p_area, p_name, 'allowed', 'denied: ' || SQLERRM);
  END;
END $$;

-- Expect an UPDATE/DELETE to touch exactly p_n rows (0 = RLS hid them from the caller).
CREATE FUNCTION t.affected(p_area text, p_name text, p_sql text, p_n int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c int;
BEGIN
  BEGIN
    EXECUTE p_sql;
    GET DIAGNOSTICS c = ROW_COUNT;
    PERFORM t.record(p_area, p_name, p_n || ' rows changed', c || ' rows changed');
  EXCEPTION WHEN OTHERS THEN
    PERFORM t.record(p_area, p_name, p_n || ' rows changed', 'denied');
  END;
END $$;

-- ---------------------------------------------------------------------
-- Fixtures (as the table owner; invented ids and addresses)
-- ---------------------------------------------------------------------
\set unpaid   '''00000000-0000-4000-8000-00000000aa01'''
\set paying   '''00000000-0000-4000-8000-00000000aa02'''
\set admin    '''00000000-0000-4000-8000-00000000aa03'''
\set cadmin1  '''00000000-0000-4000-8000-00000000aa04'''
\set paying2  '''00000000-0000-4000-8000-00000000aa05'''

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  (:unpaid,  'unpaid@example.test',  now()),
  (:paying,  'paying@example.test',  now()),
  (:admin,   'admin@example.test',   now()),
  (:cadmin1, 'cadmin1@example.test', now()),
  (:paying2, 'paying2@example.test', now());
-- handle_new_user() has created a profile + 'student' role for each of them.
INSERT INTO public.user_roles (user_id, role) VALUES (:admin, 'admin');

INSERT INTO public.courses (id, title, slug, is_active, is_public, access_type, is_paid) VALUES
  ('00000000-0000-4000-8000-0000000000f1', 'Free course',     'free-course',  true,  true,  'free', false),
  ('00000000-0000-4000-8000-0000000000f2', 'Paid course one', 'paid-one',     true,  true,  'paid', true),
  ('00000000-0000-4000-8000-0000000000f3', 'Paid course two', 'paid-two',     true,  true,  'paid', true),
  ('00000000-0000-4000-8000-0000000000f4', 'Inactive course', 'inactive',     false, false, 'free', false);
INSERT INTO public.course_members (course_id, user_id, role) VALUES ('00000000-0000-4000-8000-0000000000f2', :cadmin1, 'course_admin');

INSERT INTO public.topics (id, course_id, name) VALUES
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000f1', 'Free topic'),
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000f2', 'Paid topic one'),
  ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000f3', 'Paid topic two');

INSERT INTO public.questions (id, topic_id, title, question_text, model_answer, status, is_free_preview) VALUES
  ('00000000-0000-4000-8000-000000000a01', '00000000-0000-4000-8000-0000000000e1', 'Free approved',       'q', 'SECRET-ANSWER', 'approved', false),
  ('00000000-0000-4000-8000-000000000a02', '00000000-0000-4000-8000-0000000000e1', 'Free draft',          'q', 'SECRET-ANSWER', 'draft',    false),
  ('00000000-0000-4000-8000-000000000a03', '00000000-0000-4000-8000-0000000000e2', 'Paid one (locked)',   'q', 'SECRET-ANSWER', 'approved', false),
  ('00000000-0000-4000-8000-000000000a04', '00000000-0000-4000-8000-0000000000e2', 'Paid one (preview)',  'q', 'SECRET-ANSWER', 'approved', true),
  ('00000000-0000-4000-8000-000000000a05', '00000000-0000-4000-8000-0000000000e3', 'Paid two (locked)',   'q', 'SECRET-ANSWER', 'approved', false);
INSERT INTO public.demo_questions (question_id) VALUES ('00000000-0000-4000-8000-000000000a01');

INSERT INTO public.user_subscriptions (user_id, course_id, status, current_period_end) VALUES
  (:paying,  '00000000-0000-4000-8000-0000000000f2', 'active', now() + interval '30 days'),
  (:paying2, '00000000-0000-4000-8000-0000000000f3', 'active', now() + interval '30 days');

-- The paying user's private data that nobody else should be able to see or touch.
INSERT INTO public.attempts (id, user_id, question_id) VALUES
  ('00000000-0000-4000-8000-000000000b01', :paying, '00000000-0000-4000-8000-000000000a03');
INSERT INTO public.ratings (id, attempt_id) VALUES
  ('00000000-0000-4000-8000-000000000c01', '00000000-0000-4000-8000-000000000b01');
INSERT INTO public.photo_uploads (question_id, attempt_id, image_url) VALUES
  ('00000000-0000-4000-8000-000000000a03', '00000000-0000-4000-8000-000000000b01', 'private/path.png');
INSERT INTO public.login_events (user_id, email, event_type) VALUES (:paying, 'paying@example.test', 'login');
INSERT INTO public.student_survey_responses (user_id, survey_key, response) VALUES (:paying, 'onboarding_v1', '{"note":"private"}');
INSERT INTO public.course_enrollments (user_id, course_id) VALUES (:paying, '00000000-0000-4000-8000-0000000000f2');
INSERT INTO public.student_feedback_replies (rating_id, reply_text, replied_by) VALUES
  ('00000000-0000-4000-8000-000000000c01', 'private reply', :admin);
INSERT INTO public.user_feedback (user_id, feedback_type, title, description) VALUES (:paying, 'bug', 'private', 'private');


-- ---------------------------------------------------------------------
-- 1. LOGGED-OUT VISITOR (anon)
-- ---------------------------------------------------------------------
SELECT t.become('anon');
SELECT t.rows('anon', 'cannot read any question (even approved/free)',        'SELECT 1 FROM public.questions', 0);
SELECT t.rows('anon', 'cannot read profiles',                                  'SELECT 1 FROM public.profiles', 0);
SELECT t.rows('anon', 'cannot read attempts',                                  'SELECT 1 FROM public.attempts', 0);
SELECT t.rows('anon', 'cannot read ratings',                                   'SELECT 1 FROM public.ratings', 0);
SELECT t.rows('anon', 'cannot read subscriptions',                             'SELECT 1 FROM public.user_subscriptions', 0);
SELECT t.rows('anon', 'cannot read user roles',                                'SELECT 1 FROM public.user_roles', 0);
SELECT t.rows('anon', 'cannot read tutor settings table',                      'SELECT 1 FROM public.settings', 0);
SELECT t.rows('anon', 'cannot read login events',                              'SELECT 1 FROM public.login_events', 0);
SELECT t.rows('anon', 'cannot read OTP codes / rate limits',                   'SELECT 1 FROM public.auth_otp_codes UNION ALL SELECT 1 FROM public.auth_rate_limits', 0);
SELECT t.rows('anon', 'cannot read demo_questions table directly',             'SELECT 1 FROM public.demo_questions', 0);
SELECT t.rows('anon', 'sees only active public courses (3 of 4)',              'SELECT 1 FROM public.courses', 3);
SELECT t.rows('anon', 'demo RPC returns the one listed demo question',         'SELECT * FROM public.get_demo_question(''00000000-0000-4000-8000-000000000a01'')', 1);
SELECT t.rows('anon', 'demo RPC refuses a question not listed as demo',        'SELECT * FROM public.get_demo_question(''00000000-0000-4000-8000-000000000a03'')', 0);
SELECT t.denied('anon', 'cannot call get_tutor_context (returns model answers)', 'SELECT * FROM public.get_tutor_context(''00000000-0000-4000-8000-000000000a04'', ''00000000-0000-4000-8000-00000000aa01'')');
SELECT t.denied('anon', 'cannot call get_available_questions',                 'SELECT * FROM public.get_available_questions(ARRAY[''00000000-0000-4000-8000-0000000000e1''::uuid])');
SELECT t.denied('anon', 'cannot call find_user_id_by_email (user enumeration)', 'SELECT public.find_user_id_by_email(''paying@example.test'')');
SELECT t.denied('anon', 'cannot call check_rate_limit',                        'SELECT public.check_rate_limit(''x@example.test'', ''login'', 5, 10)');
SELECT t.denied('anon', 'cannot call auth_user_exists',                        'SELECT public.auth_user_exists(''00000000-0000-4000-8000-00000000aa02'')');
SELECT t.denied('anon', 'cannot start an attempt',                             'INSERT INTO public.attempts (user_id, question_id) VALUES (''00000000-0000-4000-8000-00000000aa01'', ''00000000-0000-4000-8000-000000000a01'')');
SELECT t.denied('anon', 'cannot create a profile',                             'INSERT INTO public.profiles (id, email, name) VALUES (gen_random_uuid(), ''new@example.test'', ''x'')');
SELECT t.denied('anon', 'cannot grant themselves a role',                      'INSERT INTO public.user_roles (user_id, role) VALUES (''00000000-0000-4000-8000-00000000aa01'', ''admin'')');
SELECT t.denied('anon', 'cannot create a course',                              'INSERT INTO public.courses (title, slug) VALUES (''x'', ''x-anon'')');
SELECT t.denied('anon', 'cannot create a subscription',                        'INSERT INTO public.user_subscriptions (user_id, course_id, status) VALUES (''00000000-0000-4000-8000-00000000aa01'', ''00000000-0000-4000-8000-0000000000f2'', ''active'')');
SELECT t.affected('anon', 'cannot edit a question',                            'UPDATE public.questions SET title = ''hacked''', 0);
SELECT t.affected('anon', 'cannot delete a course',                            'DELETE FROM public.courses', 0);
-- Intentionally open (public contact forms). Pinned so that tightening or loosening is noticed.
SELECT t.allowed('anon', '[known] can file a question report',                 'INSERT INTO public.question_reports (question_id, issue_description) VALUES (''00000000-0000-4000-8000-000000000a01'', ''typo'')');
SELECT t.allowed('anon', '[known] can submit site feedback',                   'INSERT INTO public.user_feedback (feedback_type, title, description) VALUES (''bug'', ''t'', ''d'')');

-- ---------------------------------------------------------------------
-- 2. SIGNED-IN USER WITH NO SUBSCRIPTION ("unpaid")
-- ---------------------------------------------------------------------
SELECT t.become('authenticated', :unpaid);
SELECT t.rows('unpaid', 'sees questions in the free course (1 approved, draft hidden)', 'SELECT 1 FROM public.questions WHERE topic_id = ''00000000-0000-4000-8000-0000000000e1''', 1);
SELECT t.rows('unpaid', 'sees only the free-preview question in a paid course',          'SELECT 1 FROM public.questions WHERE topic_id = ''00000000-0000-4000-8000-0000000000e2''', 1);
SELECT t.rows('unpaid', 'cannot see locked paid question one',                            'SELECT 1 FROM public.questions WHERE id = ''00000000-0000-4000-8000-000000000a03''', 0);
SELECT t.rows('unpaid', 'cannot see locked paid question two',                            'SELECT 1 FROM public.questions WHERE id = ''00000000-0000-4000-8000-000000000a05''', 0);
SELECT t.rows('unpaid', 'cannot see draft questions',                                     'SELECT 1 FROM public.questions WHERE status = ''draft''', 0);
SELECT t.rows('unpaid', 'get_available_questions hides locked paid questions',            'SELECT * FROM public.get_available_questions(ARRAY[''00000000-0000-4000-8000-0000000000e2''::uuid])', 1);
SELECT t.rows('unpaid', 'sees exactly their own profile',                                 'SELECT 1 FROM public.profiles', 1);
SELECT t.rows('unpaid', 'sees only their own role row',                                   'SELECT 1 FROM public.user_roles', 1);
SELECT t.allowed('unpaid', 'can start an attempt on a free-preview question',             'INSERT INTO public.attempts (user_id, question_id) VALUES (''00000000-0000-4000-8000-00000000aa01'', ''00000000-0000-4000-8000-000000000a04'')');
SELECT t.allowed('unpaid', 'can start an attempt in the free course',                     'INSERT INTO public.attempts (user_id, question_id) VALUES (''00000000-0000-4000-8000-00000000aa01'', ''00000000-0000-4000-8000-000000000a01'')');
SELECT t.denied('unpaid',  'cannot start an attempt on a locked paid question',           'INSERT INTO public.attempts (user_id, question_id) VALUES (''00000000-0000-4000-8000-00000000aa01'', ''00000000-0000-4000-8000-000000000a03'')');
SELECT t.denied('unpaid',  'cannot enrol in a paid course',                               'INSERT INTO public.course_enrollments (user_id, course_id) VALUES (''00000000-0000-4000-8000-00000000aa01'', ''00000000-0000-4000-8000-0000000000f2'')');
SELECT t.allowed('unpaid', 'can enrol in a free public course',                           'INSERT INTO public.course_enrollments (user_id, course_id) VALUES (''00000000-0000-4000-8000-00000000aa01'', ''00000000-0000-4000-8000-0000000000f1'')');
SELECT t.denied('unpaid',  'cannot write their own subscription',                         'INSERT INTO public.user_subscriptions (user_id, course_id, status, current_period_end) VALUES (''00000000-0000-4000-8000-00000000aa01'', ''00000000-0000-4000-8000-0000000000f2'', ''active'', now() + interval ''1 year'')');
SELECT t.affected('unpaid', 'cannot edit subscriptions (none visible)',                   'UPDATE public.user_subscriptions SET status = ''active''', 0);
SELECT t.denied('unpaid',  'cannot promote own profile to admin',                         'UPDATE public.profiles SET role = ''admin'' WHERE id = ''00000000-0000-4000-8000-00000000aa01''');
SELECT t.denied('unpaid',  'cannot change own email on the profile',                      'UPDATE public.profiles SET email = ''other@example.test'' WHERE id = ''00000000-0000-4000-8000-00000000aa01''');
SELECT t.denied('unpaid',  'cannot insert an admin role row for themselves',              'INSERT INTO public.user_roles (user_id, role) VALUES (''00000000-0000-4000-8000-00000000aa01'', ''admin'')');
SELECT t.affected('unpaid', 'cannot update/delete roles',                                  'UPDATE public.user_roles SET role = ''admin''', 0);
SELECT t.denied('unpaid',  'cannot call get_tutor_context',                               'SELECT * FROM public.get_tutor_context(''00000000-0000-4000-8000-000000000a04'', ''00000000-0000-4000-8000-00000000aa01'')');
SELECT t.denied('unpaid',  'cannot call find_user_id_by_email',                           'SELECT public.find_user_id_by_email(''paying@example.test'')');
SELECT t.denied('unpaid',  'cannot call check_rate_limit',                                'SELECT public.check_rate_limit(''x@example.test'', ''login'', 5, 10)');
SELECT t.denied('unpaid',  'cannot add themselves to a course as admin',                  'INSERT INTO public.course_members (course_id, user_id, role) VALUES (''00000000-0000-4000-8000-0000000000f2'', ''00000000-0000-4000-8000-00000000aa01'', ''course_admin'')');
SELECT t.denied('unpaid',  'cannot create a course owned by someone else',                'INSERT INTO public.courses (title, slug, creator_id) VALUES (''x'', ''x-forged'', ''00000000-0000-4000-8000-00000000aa02'')');
SELECT t.affected('unpaid', 'cannot edit a question',                                      'UPDATE public.questions SET model_answer = ''hacked''', 0);
SELECT t.rows('unpaid',    'cannot read topics of a course via enrolment they do not have, only active public ones', 'SELECT 1 FROM public.topics WHERE course_id = ''00000000-0000-4000-8000-0000000000f2''', 1);

-- ---------------------------------------------------------------------
-- 3. USER TRYING TO READ / CHANGE SOMEONE ELSE'S DATA (unpaid user vs paying user)
-- ---------------------------------------------------------------------
SELECT t.become('authenticated', :unpaid);
SELECT t.rows('cross-user', 'cannot read the other user''s profile',                'SELECT 1 FROM public.profiles WHERE id = ''00000000-0000-4000-8000-00000000aa02''', 0);
SELECT t.rows('cross-user', 'cannot read the other user''s attempts',               'SELECT 1 FROM public.attempts WHERE user_id = ''00000000-0000-4000-8000-00000000aa02''', 0);
SELECT t.rows('cross-user', 'cannot read the other user''s ratings',                'SELECT 1 FROM public.ratings', 0);
SELECT t.rows('cross-user', 'cannot read the other user''s subscription',           'SELECT 1 FROM public.user_subscriptions WHERE user_id = ''00000000-0000-4000-8000-00000000aa02''', 0);
SELECT t.rows('cross-user', 'cannot read the other user''s enrolments',             'SELECT 1 FROM public.course_enrollments WHERE user_id = ''00000000-0000-4000-8000-00000000aa02''', 0);
SELECT t.rows('cross-user', 'cannot read the other user''s uploaded photos',        'SELECT 1 FROM public.photo_uploads WHERE image_url = ''private/path.png''', 0);
SELECT t.rows('cross-user', 'cannot read the other user''s login history',          'SELECT 1 FROM public.login_events', 0);
SELECT t.rows('cross-user', 'cannot read the other user''s survey answers',         'SELECT 1 FROM public.student_survey_responses', 0);
SELECT t.rows('cross-user', 'cannot read tutor replies to someone else''s rating',  'SELECT 1 FROM public.student_feedback_replies', 0);
SELECT t.rows('cross-user', 'cannot read the other user''s site feedback',          'SELECT 1 FROM public.user_feedback WHERE title = ''private''', 0);
SELECT t.affected('cross-user', 'cannot update the other user''s attempt',          'UPDATE public.attempts SET ended_at = now() WHERE id = ''00000000-0000-4000-8000-000000000b01''', 0);
SELECT t.affected('cross-user', 'cannot delete the other user''s profile',          'DELETE FROM public.profiles WHERE id = ''00000000-0000-4000-8000-00000000aa02''', 0);
SELECT t.affected('cross-user', 'cannot update the other user''s profile',          'UPDATE public.profiles SET name = ''pwned'' WHERE id = ''00000000-0000-4000-8000-00000000aa02''', 0);
SELECT t.affected('cross-user', 'cannot update the other user''s rating',           'UPDATE public.ratings SET difficulty = 5 WHERE id = ''00000000-0000-4000-8000-000000000c01''', 0);
SELECT t.affected('cross-user', 'cannot update the other user''s enrolment',        'UPDATE public.course_enrollments SET status = ''cancelled'' WHERE user_id = ''00000000-0000-4000-8000-00000000aa02''', 0);
SELECT t.denied('cross-user', 'cannot create an attempt in the other user''s name', 'INSERT INTO public.attempts (user_id, question_id) VALUES (''00000000-0000-4000-8000-00000000aa02'', ''00000000-0000-4000-8000-000000000a01'')');
SELECT t.denied('cross-user', 'cannot rate the other user''s attempt',              'INSERT INTO public.ratings (attempt_id) VALUES (''00000000-0000-4000-8000-000000000b01'')');
SELECT t.denied('cross-user', 'cannot post a comment as the other user',            'INSERT INTO public.question_discussions (question_id, user_id, comment_text) VALUES (''00000000-0000-4000-8000-000000000a01'', ''00000000-0000-4000-8000-00000000aa02'', ''x'')');
SELECT t.denied('cross-user', 'cannot save a survey as the other user',             'INSERT INTO public.student_survey_responses (user_id, survey_key, response) VALUES (''00000000-0000-4000-8000-00000000aa02'', ''k'', ''{}'')');

-- The paying user: positive control (the policies are not just denying everything) and server-owned columns.
SELECT t.become('authenticated', :paying);
SELECT t.rows('paying', 'sees locked paid question one they have paid for',          'SELECT 1 FROM public.questions WHERE id = ''00000000-0000-4000-8000-000000000a03''', 1);
SELECT t.rows('paying', 'still cannot see paid course two',                          'SELECT 1 FROM public.questions WHERE id = ''00000000-0000-4000-8000-000000000a05''', 0);
SELECT t.rows('paying', 'sees own attempt',                                          'SELECT 1 FROM public.attempts', 1);
SELECT t.rows('paying', 'sees own subscription only',                                'SELECT 1 FROM public.user_subscriptions', 1);
SELECT t.denied('paying', 'cannot write AI feedback onto own attempt (server-only column)', 'UPDATE public.attempts SET ai_feedback = ''{"score": 5}''::jsonb WHERE id = ''00000000-0000-4000-8000-000000000b01''');
SELECT t.denied('paying', 'cannot re-point own attempt at another question',         'UPDATE public.attempts SET question_id = ''00000000-0000-4000-8000-000000000a05'' WHERE id = ''00000000-0000-4000-8000-000000000b01''');
SELECT t.affected('paying', 'cannot extend own subscription period (no UPDATE policy)',  'UPDATE public.user_subscriptions SET current_period_end = now() + interval ''10 years''', 0);
SELECT t.affected('paying', 'cannot edit the question they paid to see',             'UPDATE public.questions SET model_answer = ''x''', 0);

-- ---------------------------------------------------------------------
-- 4. STAFF BOUNDARIES: course admin of course one vs data in course two; platform admin positive control
-- ---------------------------------------------------------------------
SELECT t.become('authenticated', :cadmin1);
SELECT t.rows('course admin', 'sees subscriptions only for their own course (none for course two)', 'SELECT 1 FROM public.user_subscriptions WHERE course_id = ''00000000-0000-4000-8000-0000000000f3''', 0);
SELECT t.rows('course admin', 'sees the subscription for their own course',          'SELECT 1 FROM public.user_subscriptions WHERE course_id = ''00000000-0000-4000-8000-0000000000f2''', 1);
SELECT t.affected('course admin', 'cannot edit a question in a course they do not run', 'UPDATE public.questions SET title = ''x'' WHERE id = ''00000000-0000-4000-8000-000000000a05''', 0);
SELECT t.affected('course admin', 'can edit a question in their own course',         'UPDATE public.questions SET title = ''Edited'' WHERE id = ''00000000-0000-4000-8000-000000000a03''', 1);
SELECT t.denied('course admin', 'cannot add members to a course they do not run',    'INSERT INTO public.course_members (course_id, user_id, role) VALUES (''00000000-0000-4000-8000-0000000000f3'', ''00000000-0000-4000-8000-00000000aa04'', ''course_admin'')');
SELECT t.denied('course admin', 'cannot grant platform roles',                       'INSERT INTO public.user_roles (user_id, role) VALUES (''00000000-0000-4000-8000-00000000aa04'', ''admin'')');
SELECT t.rows('course admin', 'cannot read private attempts outside homework',       'SELECT 1 FROM public.attempts', 0);

SELECT t.become('authenticated', :admin);
SELECT t.rows('platform admin', 'can read all subscriptions (positive control)',     'SELECT 1 FROM public.user_subscriptions', 2);
SELECT t.rows('platform admin', 'can read all questions (positive control)',         'SELECT 1 FROM public.questions', 5);

-- ---------------------------------------------------------------------
-- Report (as the table owner)
-- ---------------------------------------------------------------------
RESET ROLE;
SELECT area, name, expected, actual, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result FROM t.results ORDER BY n;
SELECT count(*) AS total, count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed FROM t.results;

ROLLBACK;
