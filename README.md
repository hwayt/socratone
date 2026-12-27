# Socratone

A web app for practising open-ended interview and problem-solving questions with an AI tutor that guides rather than tells. Students talk (or type) their way through a question; the tutor asks Socratic follow-ups, offers hints one at a time, and the session ends with written feedback and a rubric score.

This repository is a **portfolio copy** of a production app. It shows the code, the database schema and the security model.

The active website can be accessed at www.socratone.com. The project received $2000 from the Wharton Innovation Fund to finance development and the purchase of questions.

> **The course content is not included.** The real question bank, model answers, hints, diagrams, course images, tutor prompts, user data and operational notes have all been left out. `supabase/seed.sql` contains three short questions invented for this repo so the app has something to show. The database schema is written out fresh in `supabase/migrations/` and contains no data.

> **No open-source licence is granted.** The code is published so it can be read and discussed, not to be reused or redistributed.

## In production
Socratone is a live product, used by students preparing for Oxbridge interviews. As of December 2026, counting students only (admins, creators and test accounts excluded):

- about 280 student sign-ups, around 150 of whom completed at least one practice session
- about 2,500 completed practice sessions, roughly 550 hours of practice in total
- more than 75 students completed ten or more sessions
- a bank of over 400 questions

These figures describe usage only. They are not claims about learning outcomes.

## What the app does

- **Practice sessions.** A student opens a question and works through it with a voice tutor (OpenAI Realtime API over a server-side WebSocket relay) or by typing. Hints appear progressively; the tutor never reveals the model answer.
- **Feedback and scoring.** After a session the student rates the question, then receives written feedback. A separate AI call scores each attempt against a fixed rubric (reasoning, communication, independence from hints, accuracy).
- **Courses and access.** Courses can be free, paid (Stripe subscriptions) or invite-only. Some questions are marked as free previews. A public demo lets visitors try a few questions without an account.
- **Homework and syllabus tracking.** Course admins can set homework from the question bank and map questions to syllabus items; students see mastery per item.
- **Authoring and moderation.** Creators submit questions for review; admins approve, edit, import in bulk, and handle reports, discussion and feedback.
- **Student work.** Students can attach a photo of handwritten working, including by scanning a QR code and uploading from their phone.
- **Admin analytics.** Usage, ratings and AI cost dashboards.

## Architecture

```
Browser (React SPA, Vite)
   │  supabase-js (anon key + user JWT)        ┌───────────────────────────────┐
   ├──────────────────────────────────────────▶│ Postgres + Row Level Security │
   │                                           │  (tables, SECURITY DEFINER    │
   │  functions.invoke()                       │   helpers, triggers)          │
   │                                           └───────────────▲───────────────┘
   │                                                           │ service_role
   └──────────────────────────────────────────▶ Supabase Edge Functions (Deno)
                                                ├─ ai-tutor / evaluate-answer / realtime-token / voice-proxy  → OpenAI / xAI
                                                ├─ create-checkout-session / stripe-webhook / customer-portal → Stripe
                                                ├─ send-otp / verify-otp / verify-otp-session                 → Resend (email codes)
                                                └─ upload-* / get-signed-url / export-booklet / compile-pdf   → Storage, LaTeX builder
```

Key ideas:

- **The database is the authority.** Every table has Row Level Security enabled. Access rules (who can see a question, who can start an attempt, who can manage a course) live in Postgres as small `SECURITY DEFINER` predicate functions (`has_course_access`, `can_start_question`, `can_edit_course_content`, …) that the policies call. See `supabase/migrations/20260101000000_initial_schema.sql`.
- **Secrets stay on the server.** The model answer and the tutor prompt are only ever assembled inside edge functions using the service role (`get_tutor_context`). The browser never receives them from the voice path; the realtime socket goes through `voice-proxy`, which also strips the session echo.
- **Answers and hints are not readable through the REST table.** `questions.model_answer`, `hints` and `notes_to_gpt` have no `SELECT` privilege for browser roles (RLS cannot hide columns, so column privileges are used). The browser asks `get_question_secrets()`, which returns them to editors, and to a student only for a question they may practise and have already started. The platform's settings (the tutor prompt) are admin-only.
- **Codes cannot be listed.** Invite and discount codes are checked by server-side functions (`join_course_with_invite_code`, `check_discount_code`), which are rate-limited; there is no table policy that lets a browser list them. Subscriber-only documents need course access to be read.
- **Signed image URLs are checked per file.** The `get-signed-url` edge function signs a file only if it is in the caller's own folder, the caller is an admin, or something the caller can already see (under Row Level Security) refers to it. Answer and hint images count only where `get_question_secrets()` would hand the caller the answers. The check is the SQL function `can_sign_question_image()`; the function fails closed.
- **Server-owned columns are protected by triggers.** Students cannot write AI feedback, back-date completion times, change their role or email, or re-point an attempt at another question.
- **Subscriptions are written only by the Stripe webhook.** Clients can read their own subscription rows and nothing else.
- **Edge functions are unit-tested with injected dependencies**, so Stripe, OpenAI and the database are replaced by fakes (see the `*_test.ts` files).

## Tech stack

- **Frontend:** React 18, TypeScript, Vite, React Router, Tailwind CSS, shadcn/ui (Radix), TanStack Query, KaTeX for maths
- **Backend:** Supabase (Postgres, Auth, Storage, Edge Functions on Deno)
- **AI:** OpenAI (Realtime + chat), optional xAI voice provider
- **Payments:** Stripe (Checkout, Billing Portal, webhooks)
- **Email:** Resend
- **Hosting:** Cloudflare (static assets)

## Local setup

Requirements: Node 22, [Deno](https://deno.com), Docker, and the [Supabase CLI](https://supabase.com/docs/guides/cli).

```sh
npm install

# Local Supabase stack (Postgres, Auth, Storage, Edge runtime)
supabase start

# Apply the schema and load the three demo questions
supabase db reset
```

Copy `.env.example` to `.env` and fill in the values printed by `supabase start` (API URL and anon key):

```sh
cp .env.example .env
npm run dev          # http://localhost:8080
```

Edge functions need their own secrets (`OPENAI_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, …). Put them in `supabase/.env.local` and serve with:

```sh
supabase functions serve --env-file supabase/.env.local
```

Without those keys the app still runs, but the voice tutor, payments and email sign-in will not work.

### Tests

```sh
# Edge function unit tests
deno test --no-lock --allow-env supabase/functions/ scripts/backfill-assessments_test.ts

# Row Level Security tests (run against the LOCAL database only; the script rolls back)
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls.test.sql
# Regression tests for the access-control fixes (one section per fixed gap)
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls_gaps.test.sql

# Which files a signed-in user can get a signed URL for
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/signed_url_access.test.sql

# Fails if the frontend selects every column of `questions` (the answer columns are not readable)
node scripts/check-question-selects.mjs

# Type-check and production build
npx tsc -p tsconfig.app.json --noEmit
npm run build
```

## Known limitations
Things this design does not solve, so nobody assumes otherwise:

- The `question-images` storage bucket is public, and the frontend falls back to the plain public URL when a file is not signed. The signing check stops people asking the server to sign other people's files; it does not hide a file whose URL someone already has. Making the bucket private would also hide course covers from logged-out visitors.
- The policy helper functions (`is_admin`, `is_course_admin`, `can_edit_course_content`, …) must stay callable because policies run them with the caller's privileges, but they accept any user id, so a signed-in user can ask whether someone else is an admin or a member of a course.
- Supabase grants `EXECUTE` on every new function in `public` to the browser roles by default. Each new function needs an explicit `REVOKE` if it should not be callable.
- A student who has started a question receives its model answer in the network response before pressing reveal. Hiding it until the end would need a second server call.

## What this public schema leaves out

The production database has additional objects that were deliberately not copied: analytics and grant-reporting views, the admin reporting RPCs, Stripe orphan-subscription claiming, survey prompt logic, the route resolver and the personal-data purge job, plus storage bucket policies. The generated types in `src/integrations/supabase/types.ts` still list them, so the admin screens that call those functions will not work against this schema.

## Repository layout

```
src/                  React app (pages, components, hooks, lib)
supabase/functions/   Edge functions and shared helpers, with unit tests
supabase/migrations/  Clean schema: tables, functions, triggers, RLS policies
supabase/seed.sql     Three invented demo questions and a generic tutor prompt
supabase/tests/       Row Level Security test suites (SQL)
scripts/              Example maintenance script (AI rubric backfill)
```
