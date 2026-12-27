-- Regression tests for supabase/migrations/20261226000000_close_rls_gaps.sql: one section per gap.
-- Each check would FAIL on the schema as it was before that migration.
--
-- Plain SQL (no pgTAP). Runs in one transaction that is rolled back, with invented users and data.
-- Run against a LOCAL database with all migrations applied (never production):
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls_gaps.test.sql
-- Exits non-zero if any check fails.
--
-- Roles are simulated the way PostgREST does it: SET LOCAL ROLE + JWT claim settings.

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

-- ---------------------------------------------------------------------
-- Fixtures (as the table owner; invented ids and addresses)
-- ---------------------------------------------------------------------
\set unpaid   '''00000000-0000-4000-8000-00000000aa01'''
\set paying   '''00000000-0000-4000-8000-00000000aa02'''
\set admin    '''00000000-0000-4000-8000-00000000aa03'''
\set cadmin1  '''00000000-0000-4000-8000-00000000aa04'''
\set invited  '''00000000-0000-4000-8000-00000000aa06'''
\set cFree    '''00000000-0000-4000-8000-0000000000f1'''
\set cPaid1   '''00000000-0000-4000-8000-0000000000f2'''
\set cPaid2   '''00000000-0000-4000-8000-0000000000f3'''
\set tFree    '''00000000-0000-4000-8000-0000000000e1'''
\set tPaid1   '''00000000-0000-4000-8000-0000000000e2'''
\set tPaid2   '''00000000-0000-4000-8000-0000000000e3'''
\set qFree    '''00000000-0000-4000-8000-000000000a01'''
\set qDraft   '''00000000-0000-4000-8000-000000000a02'''
\set qLocked  '''00000000-0000-4000-8000-000000000a03'''
\set qPreview '''00000000-0000-4000-8000-000000000a04'''
\set qPaid2   '''00000000-0000-4000-8000-000000000a05'''
\set attPay   '''00000000-0000-4000-8000-000000000b01'''

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  (:unpaid,  'unpaid@example.test',  now()),
  (:paying,  'paying@example.test',  now()),
  (:admin,   'admin@example.test',   now()),
  (:cadmin1, 'cadmin1@example.test', now()),
  (:invited, 'invited@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES (:admin, 'admin'), (:cadmin1, 'creator');

INSERT INTO public.courses (id, title, slug, is_active, is_public, access_type, is_paid) VALUES
  (:cFree,  'Free course',     'free-course', true, true, 'free', false),
  (:cPaid1, 'Paid course one', 'paid-one',    true, true, 'paid', true),
  (:cPaid2, 'Paid course two', 'paid-two',    true, true, 'paid', true);
INSERT INTO public.course_members (course_id, user_id, role) VALUES (:cPaid1, :cadmin1, 'course_admin');
INSERT INTO public.topics (id, course_id, name) VALUES (:tFree, :cFree, 'Free topic'), (:tPaid1, :cPaid1, 'Paid topic one'), (:tPaid2, :cPaid2, 'Paid topic two');

INSERT INTO public.questions (id, topic_id, title, question_text, model_answer, hints, notes_to_gpt, status, is_free_preview) VALUES
  (:qFree,    :tFree,  'Free approved',      'q', 'SECRET-ANSWER', '[{"text":"SECRET-HINT"}]', 'SECRET-NOTE', 'approved', false),
  (:qDraft,   :tFree,  'Free draft',         'q', 'SECRET-ANSWER', '[]', 'SECRET-NOTE', 'draft',    false),
  (:qLocked,  :tPaid1, 'Paid one (locked)',  'q', 'SECRET-ANSWER', '[{"text":"SECRET-HINT"}]', 'SECRET-NOTE', 'approved', false),
  (:qPreview, :tPaid1, 'Paid one (preview)', 'q', 'SECRET-ANSWER', '[{"text":"SECRET-HINT"}]', 'SECRET-NOTE', 'approved', true),
  (:qPaid2,   :tPaid2, 'Paid two (locked)',  'q', 'SECRET-ANSWER', '[]', 'SECRET-NOTE', 'approved', false);

INSERT INTO public.settings (key, value) VALUES ('system_prompt', 'tutor prompt text') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
INSERT INTO public.user_subscriptions (user_id, course_id, status, current_period_end) VALUES (:paying, :cPaid1, 'active', now() + interval '30 days');
INSERT INTO public.attempts (id, user_id, question_id) VALUES (:attPay, :paying, :qLocked);

INSERT INTO public.course_invite_codes (course_id, code, is_active, max_uses, use_count) VALUES (:cPaid1, 'SECRET-INVITE', true, NULL, 0);
INSERT INTO public.course_invite_codes (course_id, code, is_active, max_uses, use_count) VALUES (:cPaid1, 'USED-UP-CODE', true, 1, 1);
INSERT INTO public.course_discount_codes (course_id, code, billing_interval, discount_type, discount_value, is_active) VALUES (:cPaid1, 'SECRET-DISCOUNT', 'month', 'percent', 50, true);
INSERT INTO public.course_documents (course_id, title, content, requires_subscription) VALUES
  (:cPaid1, 'Paid handout', 'paid-only content', true), (:cPaid1, 'Free handout', 'free content', false);
INSERT INTO public.topic_documents (topic_id, title, content, requires_subscription) VALUES
  (:tPaid1, 'Paid topic handout', 'paid-only content', true), (:tPaid1, 'Free topic handout', 'free content', false);
INSERT INTO public.course_email_invites (course_id, email, token, invited_by, expires_at, status)
  VALUES (:cPaid1, 'invited@example.test', 'tok-good', :cadmin1, now() + interval '7 days', 'pending');


-- ======================================================================
-- GAP 1: invite codes cannot be listed; they are redeemed through a function
-- ======================================================================
SELECT t.become('anon');
SELECT t.rows('gap1 invite codes', 'anon cannot list invite codes', 'SELECT 1 FROM public.course_invite_codes', 0);
SELECT t.denied('gap1 invite codes', 'anon cannot call join_course_with_invite_code', 'SELECT * FROM public.join_course_with_invite_code(''SECRET-INVITE'')');
SELECT t.become('authenticated', :unpaid);
SELECT t.rows('gap1 invite codes', 'signed-in user cannot list invite codes', 'SELECT 1 FROM public.course_invite_codes', 0);
SELECT t.denied('gap1 invite codes', 'a wrong code is rejected', 'SELECT * FROM public.join_course_with_invite_code(''NOT-A-CODE'')');
SELECT t.denied('gap1 invite codes', 'a code that has reached its limit is rejected', 'SELECT * FROM public.join_course_with_invite_code(''USED-UP-CODE'')');
SELECT t.rows('gap1 invite codes', 'a correct code (any case, padded) enrols the caller', 'SELECT * FROM public.join_course_with_invite_code(''  secret-invite '')', 1);
SELECT t.rows('gap1 invite codes', '...and the enrolment exists', 'SELECT 1 FROM public.course_enrollments WHERE user_id = ''00000000-0000-4000-8000-00000000aa01'' AND course_id = ''00000000-0000-4000-8000-0000000000f2''', 1);
SELECT t.become('authenticated', :cadmin1);
SELECT t.rows('gap1 invite codes', 'a course admin can still list their own course''s codes', 'SELECT 1 FROM public.course_invite_codes', 2);
SELECT t.become('authenticated', :admin);
SELECT t.rows('gap1 invite codes', '...and use_count went up by exactly one', 'SELECT 1 FROM public.course_invite_codes WHERE code = ''SECRET-INVITE'' AND use_count = 1', 1);

-- ======================================================================
-- GAP 2: discount codes cannot be listed; they are checked through a function
-- ======================================================================
SELECT t.become('anon');
SELECT t.rows('gap2 discount codes', 'anon cannot list discount codes', 'SELECT 1 FROM public.course_discount_codes', 0);
SELECT t.denied('gap2 discount codes', 'anon cannot call check_discount_code', 'SELECT * FROM public.check_discount_code(''00000000-0000-4000-8000-0000000000f2'', ''SECRET-DISCOUNT'', ''month'')');
SELECT t.become('authenticated', :unpaid);
SELECT t.rows('gap2 discount codes', 'signed-in user cannot list discount codes', 'SELECT 1 FROM public.course_discount_codes', 0);
SELECT t.rows('gap2 discount codes', 'a correct code reports valid', 'SELECT * FROM public.check_discount_code(''00000000-0000-4000-8000-0000000000f2'', ''secret-discount'', ''month'') WHERE valid AND discount_value = 50', 1);
SELECT t.rows('gap2 discount codes', 'a wrong code reports invalid', 'SELECT * FROM public.check_discount_code(''00000000-0000-4000-8000-0000000000f2'', ''GUESS'', ''month'') WHERE NOT valid', 1);
SELECT t.rows('gap2 discount codes', 'the wrong billing interval reports invalid', 'SELECT * FROM public.check_discount_code(''00000000-0000-4000-8000-0000000000f2'', ''SECRET-DISCOUNT'', ''year'') WHERE NOT valid', 1);
SELECT t.rows('gap2 discount codes', 'the code does not work for another course', 'SELECT * FROM public.check_discount_code(''00000000-0000-4000-8000-0000000000f3'', ''SECRET-DISCOUNT'', ''month'') WHERE NOT valid', 1);
SELECT t.become('authenticated', :cadmin1);
SELECT t.rows('gap2 discount codes', 'a course admin can still list their own course''s codes', 'SELECT 1 FROM public.course_discount_codes', 1);

-- ======================================================================
-- GAP 3: subscriber-only documents need course access
-- ======================================================================
SELECT t.become('anon');
SELECT t.rows('gap3 documents', 'anon sees only the free course document', 'SELECT 1 FROM public.course_documents', 1);
SELECT t.rows('gap3 documents', 'anon sees only the free topic document', 'SELECT 1 FROM public.topic_documents', 1);
SELECT t.rows('gap3 documents', 'anon cannot read the paid document content', 'SELECT 1 FROM public.course_documents WHERE content = ''paid-only content''', 0);
SELECT t.become('authenticated', :unpaid);
SELECT t.rows('gap3 documents', 'unpaid user sees only the free course document', 'SELECT 1 FROM public.course_documents', 1);
SELECT t.rows('gap3 documents', 'unpaid user sees only the free topic document', 'SELECT 1 FROM public.topic_documents', 1);
SELECT t.rows('gap3 documents', 'unpaid user still gets the outline (titles) so locked items can be shown', 'SELECT 1 FROM public.get_course_document_outline(''00000000-0000-4000-8000-0000000000f2'')', 4);
SELECT t.become('authenticated', :paying);
SELECT t.rows('gap3 documents', 'subscriber sees both course documents', 'SELECT 1 FROM public.course_documents', 2);
SELECT t.rows('gap3 documents', 'subscriber sees both topic documents', 'SELECT 1 FROM public.topic_documents', 2);
SELECT t.become('authenticated', :cadmin1);
SELECT t.rows('gap3 documents', 'course admin sees all documents of their course', 'SELECT 1 FROM public.course_documents', 2);
SELECT t.become('anon');
SELECT t.denied('gap3 documents', 'clients cannot call has_course_access for arbitrary users', 'SELECT public.has_course_access(''00000000-0000-4000-8000-0000000000f2'', ''00000000-0000-4000-8000-00000000aa02'')');

-- ======================================================================
-- GAP 4: model_answer / hints / notes_to_gpt are not readable through the REST table
-- ======================================================================
SELECT t.become('authenticated', :paying);
SELECT t.denied('gap4 question secrets', 'subscriber cannot select model_answer', 'SELECT model_answer FROM public.questions');
SELECT t.denied('gap4 question secrets', 'subscriber cannot select hints', 'SELECT hints FROM public.questions');
SELECT t.denied('gap4 question secrets', 'subscriber cannot select notes_to_gpt', 'SELECT notes_to_gpt FROM public.questions');
SELECT t.denied('gap4 question secrets', 'select * is refused too (the frontend must list columns)', 'SELECT * FROM public.questions');
SELECT t.denied('gap4 question secrets', 'a filter on a protected column cannot be used to probe it', 'SELECT id FROM public.questions WHERE model_answer = ''SECRET-ANSWER''');
SELECT t.rows('gap4 question secrets', 'the ordinary columns still work (subscriber sees 3 approved: free, locked, preview)', 'SELECT id, title, question_text, topic_id FROM public.questions', 3);
SELECT t.rows('gap4 question secrets', 'embedded question columns work too', 'SELECT q.id, q.title FROM public.attempts a JOIN public.questions q ON q.id = a.question_id', 1);
SELECT t.rows('gap4 question secrets', 'no other questions column lost SELECT',
  'SELECT column_name FROM information_schema.columns WHERE table_schema = ''public'' AND table_name = ''questions'' AND column_name NOT IN (''model_answer'',''hints'',''notes_to_gpt'') AND NOT has_column_privilege(''authenticated'', ''public.questions'', column_name, ''SELECT'')', 0);
SELECT t.rows('gap4 question secrets', 'no other questions column lost SELECT for anon',
  'SELECT column_name FROM information_schema.columns WHERE table_schema = ''public'' AND table_name = ''questions'' AND column_name NOT IN (''model_answer'',''hints'',''notes_to_gpt'') AND NOT has_column_privilege(''anon'', ''public.questions'', column_name, ''SELECT'')', 0);
SELECT t.rows('gap4 question secrets', 'the three secret columns are not selectable by authenticated',
  'SELECT column_name FROM information_schema.columns WHERE table_schema = ''public'' AND table_name = ''questions'' AND column_name IN (''model_answer'',''hints'',''notes_to_gpt'') AND has_column_privilege(''authenticated'', ''public.questions'', column_name, ''SELECT'')', 0);
SELECT t.rows('gap4 question secrets', 'the three secret columns are not selectable by anon',
  'SELECT column_name FROM information_schema.columns WHERE table_schema = ''public'' AND table_name = ''questions'' AND column_name IN (''model_answer'',''hints'',''notes_to_gpt'') AND has_column_privilege(''anon'', ''public.questions'', column_name, ''SELECT'')', 0);
SELECT t.rows('gap4 question secrets', 'subscriber with an attempt gets model answer + hints for that question', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a03''::uuid]) WHERE model_answer = ''SECRET-ANSWER'' AND hints IS NOT NULL', 1);
SELECT t.rows('gap4 question secrets', '...but never notes_to_gpt', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a03''::uuid]) WHERE notes_to_gpt IS NOT NULL', 0);
SELECT t.rows('gap4 question secrets', 'subscriber without an attempt gets nothing (no bulk read)', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a01''::uuid, ''00000000-0000-4000-8000-000000000a04''::uuid])', 0);
SELECT t.rows('gap4 question secrets', 'nothing for a course they have not paid for', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a05''::uuid])', 0);
SELECT t.become('authenticated', :unpaid);
SELECT t.rows('gap4 question secrets', 'unpaid user gets nothing for a free-preview question without an attempt', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a04''::uuid])', 0);
INSERT INTO public.attempts (user_id, question_id) VALUES ('00000000-0000-4000-8000-00000000aa01', '00000000-0000-4000-8000-000000000a04');
SELECT t.rows('gap4 question secrets', 'unpaid user gets the answer for a free-preview question they have started', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a04''::uuid]) WHERE model_answer IS NOT NULL', 1);
SELECT t.rows('gap4 question secrets', 'unpaid user gets nothing for a locked question', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a03''::uuid])', 0);
SELECT t.rows('gap4 question secrets', 'unpaid user gets nothing for a draft', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a02''::uuid])', 0);
SELECT t.become('authenticated', :cadmin1);
SELECT t.rows('gap4 question secrets', 'course admin gets all three columns for their course (locked + preview)', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a03''::uuid, ''00000000-0000-4000-8000-000000000a04''::uuid]) WHERE notes_to_gpt = ''SECRET-NOTE'' AND model_answer IS NOT NULL', 2);
SELECT t.rows('gap4 question secrets', 'course admin gets nothing for another course', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a05''::uuid])', 0);
SELECT t.become('authenticated', :admin);
SELECT t.rows('gap4 question secrets', 'platform admin gets everything, drafts included', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a01''::uuid, ''00000000-0000-4000-8000-000000000a02''::uuid, ''00000000-0000-4000-8000-000000000a03''::uuid, ''00000000-0000-4000-8000-000000000a04''::uuid, ''00000000-0000-4000-8000-000000000a05''::uuid]) WHERE notes_to_gpt IS NOT NULL', 5);
SELECT t.allowed('gap4 question secrets', 'an editor can still write the protected columns', 'UPDATE public.questions SET model_answer = ''edited'', hints = ''[]'', notes_to_gpt = ''n'' WHERE id = ''00000000-0000-4000-8000-000000000a03''');
SELECT t.become('anon');
SELECT t.denied('gap4 question secrets', 'anon cannot call get_question_secrets', 'SELECT * FROM public.get_question_secrets(ARRAY[''00000000-0000-4000-8000-000000000a01''::uuid])');
SELECT t.denied('gap4 question secrets', 'anon cannot read model_answer', 'SELECT model_answer FROM public.questions');

-- ======================================================================
-- GAP 5: only people who can edit a course can add topics to it
-- ======================================================================
SELECT t.become('authenticated', :cadmin1);
SELECT t.denied('gap5 topics', 'a creator cannot add a topic to a course they do not run', 'INSERT INTO public.topics (course_id, name) VALUES (''00000000-0000-4000-8000-0000000000f3'', ''Injected'')');
SELECT t.denied('gap5 topics', 'a creator cannot add a topic with no course', 'INSERT INTO public.topics (course_id, name) VALUES (NULL, ''Orphan'')');
SELECT t.allowed('gap5 topics', 'a creator can add a topic to their own course', 'INSERT INTO public.topics (course_id, name) VALUES (''00000000-0000-4000-8000-0000000000f2'', ''Legit'')');
SELECT t.become('authenticated', :unpaid);
SELECT t.denied('gap5 topics', 'an ordinary user cannot add topics', 'INSERT INTO public.topics (course_id, name) VALUES (''00000000-0000-4000-8000-0000000000f1'', ''Nope'')');
SELECT t.become('authenticated', :admin);
SELECT t.allowed('gap5 topics', 'a platform admin can add topics anywhere', 'INSERT INTO public.topics (course_id, name) VALUES (''00000000-0000-4000-8000-0000000000f3'', ''Admin topic'')');

-- ======================================================================
-- GAP 6: upload tokens only for the caller's own attempt
-- ======================================================================
SELECT t.become('authenticated', :unpaid);
SELECT t.denied('gap6 upload tokens', 'cannot mint a token for someone else''s attempt', 'INSERT INTO public.upload_tokens (token, attempt_id, question_id, expires_at) VALUES (''tok-x'', ''00000000-0000-4000-8000-000000000b01'', ''00000000-0000-4000-8000-000000000a03'', now() + interval ''1 hour'')');
SELECT t.denied('gap6 upload tokens', 'cannot mint a token with no attempt', 'INSERT INTO public.upload_tokens (token, attempt_id, question_id, expires_at) VALUES (''tok-y'', NULL, ''00000000-0000-4000-8000-000000000a03'', now() + interval ''1 hour'')');
SELECT t.become('authenticated', :paying);
SELECT t.allowed('gap6 upload tokens', 'can mint a token for their own attempt', 'INSERT INTO public.upload_tokens (token, attempt_id, question_id, expires_at) VALUES (''tok-own'', ''00000000-0000-4000-8000-000000000b01'', ''00000000-0000-4000-8000-000000000a03'', now() + interval ''1 hour'')');
SELECT t.become('anon');
SELECT t.denied('gap6 upload tokens', 'anon cannot mint tokens', 'INSERT INTO public.upload_tokens (token, attempt_id, question_id, expires_at) VALUES (''tok-z'', ''00000000-0000-4000-8000-000000000b01'', ''00000000-0000-4000-8000-000000000a03'', now() + interval ''1 hour'')');

-- ======================================================================
-- GAP 7: photo rows only against the caller's own attempt
-- ======================================================================
SELECT t.become('anon');
SELECT t.denied('gap7 photo uploads', 'anon cannot add a photo row', 'INSERT INTO public.photo_uploads (question_id, attempt_id, image_url) VALUES (''00000000-0000-4000-8000-000000000a03'', ''00000000-0000-4000-8000-000000000b01'', ''x.png'')');
SELECT t.become('authenticated', :unpaid);
SELECT t.denied('gap7 photo uploads', 'cannot attach a photo to someone else''s attempt', 'INSERT INTO public.photo_uploads (question_id, attempt_id, image_url) VALUES (''00000000-0000-4000-8000-000000000a03'', ''00000000-0000-4000-8000-000000000b01'', ''x.png'')');
SELECT t.denied('gap7 photo uploads', 'cannot add a photo with no attempt', 'INSERT INTO public.photo_uploads (question_id, attempt_id, image_url) VALUES (''00000000-0000-4000-8000-000000000a03'', NULL, ''x.png'')');
SELECT t.become('authenticated', :paying);
SELECT t.allowed('gap7 photo uploads', 'can attach a photo to their own attempt', 'INSERT INTO public.photo_uploads (question_id, attempt_id, image_url) VALUES (''00000000-0000-4000-8000-000000000a03'', ''00000000-0000-4000-8000-000000000b01'', ''own.png'')');
SELECT t.denied('gap7 photo uploads', 'the question must match the attempt', 'INSERT INTO public.photo_uploads (question_id, attempt_id, image_url) VALUES (''00000000-0000-4000-8000-000000000a01'', ''00000000-0000-4000-8000-000000000b01'', ''own.png'')');

-- ======================================================================
-- GAP 8: settings (tutor system prompt) are admin-only
-- ======================================================================
SELECT t.become('anon');
SELECT t.rows('gap8 settings', 'anon cannot read settings', 'SELECT 1 FROM public.settings', 0);
SELECT t.become('authenticated', :unpaid);
SELECT t.rows('gap8 settings', 'unpaid user cannot read settings', 'SELECT 1 FROM public.settings', 0);
SELECT t.become('authenticated', :paying);
SELECT t.rows('gap8 settings', 'subscriber cannot read settings', 'SELECT 1 FROM public.settings', 0);
SELECT t.become('authenticated', :cadmin1);
SELECT t.rows('gap8 settings', 'creator / course admin cannot read settings', 'SELECT 1 FROM public.settings', 0);
SELECT t.become('authenticated', :admin);
SELECT t.rows('gap8 settings', 'platform admin still can (the Admin page edits them)', 'SELECT 1 FROM public.settings WHERE key = ''system_prompt''', 1);
SELECT t.allowed('gap8 settings', 'platform admin can still write them', 'UPDATE public.settings SET value = ''x'' WHERE key = ''system_prompt''');

-- ======================================================================
-- GAP 9: course_email_invites no longer errors; only the addressee sees an invite
-- ======================================================================
SELECT t.become('authenticated', :unpaid, 'unpaid@example.test');
SELECT t.rows('gap9 email invites', 'a normal user can query the table without an error (was: permission denied for table users)', 'SELECT 1 FROM public.course_email_invites', 0);
SELECT t.become('authenticated', :invited, 'Invited@Example.test');
SELECT t.rows('gap9 email invites', 'the invited person sees their invite (email match ignores case)', 'SELECT 1 FROM public.course_email_invites', 1);
SELECT t.become('authenticated', :unpaid, 'unpaid@example.test');
SELECT t.denied('gap9 email invites', 'someone else cannot accept the invite', 'SELECT * FROM public.accept_course_email_invite(''tok-good'')');
SELECT t.become('authenticated', :invited, 'invited@example.test');
SELECT t.rows('gap9 email invites', 'the invited person can accept it', 'SELECT * FROM public.accept_course_email_invite(''tok-good'')', 1);
SELECT t.rows('gap9 email invites', '...and is enrolled', 'SELECT 1 FROM public.course_enrollments WHERE user_id = ''00000000-0000-4000-8000-00000000aa06''', 1);
SELECT t.denied('gap9 email invites', '...and the token cannot be used a second time', 'SELECT * FROM public.accept_course_email_invite(''tok-good'')');
SELECT t.become('anon');
SELECT t.denied('gap9 email invites', 'anon cannot call accept_course_email_invite', 'SELECT * FROM public.accept_course_email_invite(''tok-good'')');

-- ======================================================================
-- EXTRA: a user can only create a course that they own
-- ======================================================================
SELECT t.become('authenticated', :unpaid);
SELECT t.denied('extra courses', 'cannot create a course owned by someone else', 'INSERT INTO public.courses (title, slug, creator_id) VALUES (''x'', ''x-forged'', ''00000000-0000-4000-8000-00000000aa02'')');
SELECT t.allowed('extra courses', 'can create a course owned by themselves', 'INSERT INTO public.courses (title, slug, creator_id) VALUES (''mine'', ''x-mine'', ''00000000-0000-4000-8000-00000000aa01'')');

-- ---------------------------------------------------------------------
RESET ROLE;
\echo
SELECT area, name, expected, actual, 'FAIL' AS result FROM t.results WHERE NOT ok ORDER BY n;
SELECT count(*) AS total, count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed FROM t.results;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM t.results WHERE NOT ok) THEN
    RAISE EXCEPTION 'rls_gaps.test: % check(s) failed', (SELECT count(*) FROM t.results WHERE NOT ok);
  END IF;
END $$;
ROLLBACK;
