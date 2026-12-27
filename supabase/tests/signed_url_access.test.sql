-- Regression tests for can_sign_question_image() (in supabase/migrations/20260101000000_initial_schema.sql) and so for the get-signed-url edge function:
-- a signed-in user may only get a signed URL for a question-images file that is referenced from something they can see.
-- Plain SQL, one transaction that is rolled back, invented data. Run against a LOCAL database with all migrations applied:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/signed_url_access.test.sql
-- Exits non-zero if any check fails. Needs the restrictions migration applied (answers are protected by column privileges).

BEGIN;

CREATE SCHEMA t;
CREATE TABLE t.results (n serial, area text, name text, expected text, actual text, ok boolean);
GRANT USAGE ON SCHEMA t TO PUBLIC;
GRANT ALL ON t.results TO PUBLIC;
GRANT USAGE ON SEQUENCE t.results_n_seq TO PUBLIC;

-- Switch to a simulated caller: role 'anon' (uid null) or 'authenticated' (uid given).
CREATE FUNCTION t.become(p_role text, p_uid uuid DEFAULT NULL, p_email text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', COALESCE(p_uid::text, ''), true);
  PERFORM set_config('request.jwt.claim.role', p_role, true);
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', p_role, 'email', p_email)::text, true);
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

CREATE FUNCTION t.can(p_area text, p_name text, p_path text, p_expected boolean) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v boolean;
BEGIN
  BEGIN
    v := public.can_sign_question_image(p_path);
    PERFORM t.record(p_area, p_name, p_expected::text, coalesce(v::text, 'null'));
  EXCEPTION WHEN OTHERS THEN
    PERFORM t.record(p_area, p_name, p_expected::text, 'error: ' || SQLERRM);
  END;
END $$;

-- Fixtures (as the table owner)
\set unpaid   '''00000000-0000-4000-8000-00000000cc01'''
\set paying   '''00000000-0000-4000-8000-00000000cc02'''
\set admin    '''00000000-0000-4000-8000-00000000cc03'''
\set cadmin1  '''00000000-0000-4000-8000-00000000cc04'''
\set cFree    '''00000000-0000-4000-8000-0000000000f1'''
\set cPaid1   '''00000000-0000-4000-8000-0000000000f2'''
\set tFree    '''00000000-0000-4000-8000-0000000000e1'''
\set tPaid1   '''00000000-0000-4000-8000-0000000000e2'''
\set qFree    '''00000000-0000-4000-8000-000000000a01'''
\set qDraft   '''00000000-0000-4000-8000-000000000a02'''
\set qLocked  '''00000000-0000-4000-8000-000000000a03'''
\set attPay   '''00000000-0000-4000-8000-000000000b01'''

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  (:unpaid, 'su-unpaid@example.test', now()), (:paying, 'su-paying@example.test', now()),
  (:admin, 'su-admin@example.test', now()), (:cadmin1, 'su-cadmin1@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES (:admin, 'admin'), (:cadmin1, 'creator') ON CONFLICT DO NOTHING;
INSERT INTO public.courses (id, title, slug, is_active, is_public, access_type, is_paid, cover_image_url) VALUES
  (:cFree,  'Free course',     'free-course', true, true, 'free', false, 'https://x.test/storage/v1/object/public/question-images/course-covers/f1-1.jpg'),
  (:cPaid1, 'Paid course one', 'paid-one',    true, true, 'paid', true,  NULL);
INSERT INTO public.course_members (course_id, user_id, role) VALUES (:cPaid1, :cadmin1, 'course_admin') ON CONFLICT DO NOTHING;
INSERT INTO public.topics (id, course_id, name) VALUES (:tFree, :cFree, 'Free topic'), (:tPaid1, :cPaid1, 'Paid topic one');
INSERT INTO public.questions (id, topic_id, title, question_text, model_answer, status, question_images, answer_images, hint_images) VALUES
  (:qFree,   :tFree,  'Free approved', 'q', 'a', 'approved',
     ARRAY['https://x.test/storage/v1/object/public/question-images/creator1/q-free.png'],
     ARRAY['https://x.test/storage/v1/object/public/question-images/creator1/a-free.png'], '[]'::jsonb),
  (:qDraft,  :tPaid1, 'Paid draft',    'q', 'a', 'draft',
     ARRAY['https://x.test/storage/v1/object/public/question-images/creator1/q-draft.png'], ARRAY[]::text[], '[]'::jsonb),
  (:qLocked, :tPaid1, 'Paid approved', 'q', 'a', 'approved',
     ARRAY['https://x.test/storage/v1/object/public/question-images/creator1/q-locked.png'],
     ARRAY['https://x.test/storage/v1/object/public/question-images/creator1/a-locked.png'],
     '[["https://x.test/storage/v1/object/public/question-images/creator1/h-locked.png"]]'::jsonb);
INSERT INTO public.user_subscriptions (user_id, course_id, status, current_period_end) VALUES (:paying, :cPaid1, 'active', now() + interval '30 days');
INSERT INTO public.attempts (id, user_id, question_id, images) VALUES
  (:attPay, :paying, :qLocked, ARRAY['https://x.test/storage/v1/object/public/question-images/cc02-student/s1.jpg']);
INSERT INTO public.attempts (id, user_id, question_id, images) VALUES
  ('00000000-0000-4000-8000-000000000b02', :paying, :qLocked, ARRAY['https://x.test/storage/v1/object/public/question-images/cc02-student/hw1.jpg']);
INSERT INTO public.homework_assignments (id, course_id, title) VALUES ('00000000-0000-4000-8000-000000000d01', :cPaid1, 'HW');
INSERT INTO public.homework_submissions (homework_id, question_id, user_id, attempt_id)
  VALUES ('00000000-0000-4000-8000-000000000d01', :qLocked, :paying, '00000000-0000-4000-8000-000000000b02');
INSERT INTO public.photo_uploads (question_id, attempt_id, image_url) VALUES
  (:qLocked, :attPay, 'https://x.test/storage/v1/object/public/question-images/student-work/p1.jpg');

INSERT INTO public.creator_submissions (creator_id, topic_id, title, question_text, model_answer, question_images)
  VALUES (:cadmin1, :tPaid1, 'Submission', 'q', 'a', ARRAY['https://x.test/storage/v1/object/public/question-images/creator1/sub-img.png']);

-- anon
SELECT t.become('anon');
SELECT t.denied('anon', 'logged-out users cannot call it at all', 'SELECT public.can_sign_question_image(''creator1/q-free.png'')');

-- an ordinary signed-in user with no subscription
SELECT t.become('authenticated', :unpaid);
SELECT t.can('unpaid', 'question image of an approved free question', 'creator1/q-free.png', true);
SELECT t.can('unpaid', 'course cover of a public course', 'course-covers/f1-1.jpg', true);
SELECT t.can('unpaid', 'answer image of a free question they have not started', 'creator1/a-free.png', false);
SELECT t.can('unpaid', 'image of a paid question they cannot practise', 'creator1/q-locked.png', false);
SELECT t.can('unpaid', 'hint image of a paid question', 'creator1/h-locked.png', false);
SELECT t.can('unpaid', 'image of a draft question', 'creator1/q-draft.png', false);
SELECT t.can('unpaid', 'another student''s attempt photo', 'cc02-student/s1.jpg', false);
SELECT t.can('unpaid', 'another student''s photo record (old student-work/ folder)', 'student-work/p1.jpg', false);
SELECT t.can('unpaid', 'a path nothing references', 'nobody/ghost.png', false);
SELECT t.can('unpaid', 'path traversal', '../creator1/q-free.png', false);
SELECT t.can('unpaid', 'empty path', '', false);

-- a subscriber who has started the paid question
SELECT t.become('authenticated', :paying);
SELECT t.can('subscriber', 'question image of their paid course', 'creator1/q-locked.png', true);
SELECT t.can('subscriber', 'hint image after starting the question', 'creator1/h-locked.png', true);
SELECT t.can('subscriber', 'answer image after starting the question', 'creator1/a-locked.png', true);
SELECT t.can('subscriber', 'their own attempt photo', 'cc02-student/s1.jpg', true);
SELECT t.can('subscriber', 'their own photo record', 'student-work/p1.jpg', true);
SELECT t.can('subscriber', 'answer image of a question they have not started', 'creator1/a-free.png', false);
SELECT t.can('subscriber', 'image of a draft question', 'creator1/q-draft.png', false);

-- the course admin / creator of the paid course
SELECT t.become('authenticated', :cadmin1);
SELECT t.can('course admin', 'question image of their course', 'creator1/q-locked.png', true);
SELECT t.can('course admin', 'answer image of their course (editor)', 'creator1/a-locked.png', true);
SELECT t.can('course admin', 'image of a draft in their course', 'creator1/q-draft.png', true);
SELECT t.can('course admin', 'a student''s photo on a homework attempt in their course', 'cc02-student/hw1.jpg', true);
SELECT t.can('course admin', 'a student''s ordinary (non-homework) attempt photo: RLS does not show attempts to course admins', 'cc02-student/s1.jpg', false);

SELECT t.can('course admin', 'their own creator submission image', 'creator1/sub-img.png', true);
SELECT t.become('authenticated', :paying);
SELECT t.can('subscriber', 'someone else''s creator submission image', 'creator1/sub-img.png', false);

-- a site admin
SELECT t.become('authenticated', :admin);
SELECT t.can('site admin', 'a student''s attempt photo', 'cc02-student/s1.jpg', true);
SELECT t.can('site admin', 'a student''s homework photo', 'cc02-student/hw1.jpg', true);
SELECT t.can('site admin', 'a draft question image', 'creator1/q-draft.png', true);
SELECT t.can('site admin', 'a creator submission image', 'creator1/sub-img.png', true);
SELECT t.can('site admin', 'a path nothing references', 'nobody/ghost.png', false);

RESET ROLE;
\echo
SELECT area, name, expected, actual, 'FAIL' AS result FROM t.results WHERE NOT ok ORDER BY n;
SELECT count(*) AS total, count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed FROM t.results;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM t.results WHERE NOT ok) THEN
    RAISE EXCEPTION 'signed_url_access.test: % check(s) failed', (SELECT count(*) FROM t.results WHERE NOT ok);
  END IF;
END $$;
ROLLBACK;
