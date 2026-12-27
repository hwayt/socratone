-- Demo data for local development. Everything here was invented for this repo:
-- one free course, one topic, three simple practice questions, and a generic tutor prompt.
-- Run with `supabase db reset` (applies migrations, then this file) against a LOCAL stack only.

INSERT INTO public.courses (id, title, slug, description, is_active, is_public, access_type, is_paid)
VALUES ('00000000-0000-4000-8000-0000000000c1', 'Demo Course', 'demo-course',
        'A small free course used to try out the app. All content is invented placeholder text.',
        true, true, 'free', false);

INSERT INTO public.topics (id, course_id, name, is_active, display_order)
VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000c1',
        'Everyday reasoning', true, 1);

INSERT INTO public.questions
  (id, topic_id, title, question_text, question_format, hints, model_answer, answer_format, difficulty_hint, status, is_free_preview)
VALUES
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000b1',
   'Why is the sky blue?',
   'On a clear day the sky looks blue, but at sunset it turns orange and red. What could explain the difference?',
   'plain',
   '["Think about what sunlight is made of.", "What happens to light as it passes through more or less air?", {"text": "Does every colour of light get scattered equally by the air?", "source": "demo"}]'::jsonb,
   'Air scatters short (blue) wavelengths much more than long (red) ones. Overhead, the scattered blue reaches us from all directions. At sunset the light travels through far more air, so most blue is scattered away before it reaches us, leaving the reds and oranges.',
   'plain', 2, 'approved', true),

  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000b1',
   'Splitting a bill',
   'Four friends share a meal that costs 100 in total. One of them only had a drink worth 8. Describe two sensible ways to split the bill and say when you would prefer each.',
   'plain',
   '["Is there a simple rule that treats everyone identically?", "What would each person pay if they only paid for what they ordered?"]'::jsonb,
   'Equal split: everyone pays 25, which is quick and avoids awkwardness when orders are similar. Pay-for-what-you-ordered: the drinker pays 8 and the other three split the remaining 92 (about 30.67 each), which is fairer when orders differ a lot. A mixed approach splits shared dishes equally and individual items by order.',
   'plain', 1, 'approved', true),

  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000b1',
   'Should cities ban cars?',
   'A mayor proposes banning private cars from the city centre. Give one argument for and one against, then say which you find more persuasive and why.',
   'plain',
   '["Consider who benefits and who might lose out.", "What evidence would change your mind?"]'::jsonb,
   'There is no single correct answer. A strong response names a concrete benefit (cleaner air, safer streets), a concrete cost (harder access for disabled people or deliveries, effects on local shops), weighs them with reasons, and says what evidence would change its conclusion.',
   'plain', 3, 'approved', true);

INSERT INTO public.demo_questions (question_id) VALUES
  ('00000000-0000-4000-8000-0000000000d1'),
  ('00000000-0000-4000-8000-0000000000d2'),
  ('00000000-0000-4000-8000-0000000000d3');

INSERT INTO public.settings (key, value) VALUES
  ('system_prompt', 'You are a friendly Socratic tutor. Ask short guiding questions, never state the final answer, and let the student do the thinking.'),
  ('termination_prompt', 'When the student has reached the answer in substance, congratulate them briefly and tell them they can move on to the next question.');
