import { createContext, useContext } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";

/**
 * Readable URLs:
 *   /course/<course>                                  course home
 *   /course/<course>/subscribe
 *   /course/<course>/docs/<doc>                       course document
 *   /course/<course>/homework/<homework>
 *   /course/<course>/<topic>                          topic's question list
 *   /course/<course>/<topic>/practice                 random or interview practice
 *   /course/<course>/<topic>/guide/<doc>              topic guide
 *   /course/<course>/<topic>/<question>               a question
 *   /course/<course>/<topic>/<question>/review/<attempt id>
 *   /course/<course>/<topic>/<question>/feedback/<attempt id>
 * Each part is a slug from the database (resolve_route turns them into ids). The old id URLs
 * (/practice/<topic id>?question=<id>, /topic/<id>, ...) redirect here.
 */
export type RouteKind =
  | "subscribe" | "doc" | "homework" | "topic" | "practice" | "guide" | "question" | "review" | "feedback";

export interface Resolved {
  course_id: string | null;
  course_slug: string | null;
  topic_id: string | null;
  topic_slug: string | null;
  question_id: string | null;
  question_slug: string | null;
  doc_id: string | null;
  doc_slug: string | null;
  doc_is_topic: boolean;
  homework_id: string | null;
  homework_slug: string | null;
}

export interface RouteArgs {
  course?: string;
  topic?: string;
  question?: string;
  doc?: string;
  homework?: string;
  attempt?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const cache = new Map<string, Promise<Resolved | null>>();
/** Results for readable paths we've just redirected to, so arriving there needs no second lookup. */
const byPath = new Map<string, Resolved>();

/** Ids and slugs for a URL's parts, or null if the lookup isn't available (e.g. the database function isn't deployed yet). */
export function resolveRoute(args: RouteArgs): Promise<Resolved | null> {
  const key = JSON.stringify([args.course, args.topic, args.question, args.doc, args.homework, args.attempt]);
  let result = cache.get(key);
  if (!result) {
    result = Promise.resolve(supabase
      .rpc("resolve_route", {
        p_course: args.course ?? null,
        p_topic: args.topic ?? null,
        p_question: args.question ?? null,
        p_doc: args.doc ?? null,
        p_homework: args.homework ?? null,
        p_attempt: args.attempt && UUID.test(args.attempt) ? args.attempt : null,
      })
      .then(({ data, error }) => {
        if (error || !data) {
          cache.delete(key);
          return null;
        }
        return data as unknown as Resolved;
      }));
    cache.set(key, result);
  }
  return result;
}

export const rememberPath = (path: string, resolved: Resolved) => byPath.set(path, resolved);
export const resolvedForPath = (path: string) => byPath.get(path);

/** The readable path for a page, or null if a part it needs couldn't be found. */
export function canonicalPath(kind: RouteKind, r: Resolved, attemptId?: string): string | null {
  const course = r.course_slug ?? r.course_id;
  const topic = r.topic_slug ?? r.topic_id;
  const question = r.question_slug ?? r.question_id;
  if (!course) return null;
  const base = `/course/${course}`;
  switch (kind) {
    case "subscribe":
      return `${base}/subscribe`;
    case "doc":
      return r.doc_id && !r.doc_is_topic ? `${base}/docs/${r.doc_slug ?? r.doc_id}` : null;
    case "homework":
      return r.homework_id ? `${base}/homework/${r.homework_slug ?? r.homework_id}` : null;
    case "topic":
      return topic ? `${base}/${topic}` : null;
    case "practice":
      return topic ? `${base}/${topic}/practice` : null;
    case "guide":
      return topic && r.doc_id && r.doc_is_topic ? `${base}/${topic}/guide/${r.doc_slug ?? r.doc_id}` : null;
    case "question":
      return topic && question ? `${base}/${topic}/${question}` : null;
    case "review":
    case "feedback":
      return topic && question && attemptId ? `${base}/${topic}/${question}/${kind}/${attemptId}` : null;
  }
}

export interface RouteIds {
  courseId?: string;
  topicId?: string;
  questionId?: string;
  documentId?: string;
  homeworkId?: string;
  attemptId?: string;
}

export const RouteIdsContext = createContext<RouteIds>({});

/** The page's ids, whether it was reached by a readable URL or an old id URL. */
export function useRouteIds(): RouteIds {
  const params = useParams();
  const ids = useContext(RouteIdsContext);
  return { ...params, ...ids };
}
