import { lazy, useEffect, useRef, useState, type ReactElement } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import {
  RouteIdsContext,
  canonicalPath,
  rememberPath,
  resolveRoute,
  resolvedForPath,
  type Resolved,
  type RouteArgs,
  type RouteIds,
  type RouteKind,
} from "@/lib/routeResolver";
import NotFound from "./NotFound";

const CourseView = lazy(() => import("./CourseView"));
const CourseDocumentView = lazy(() => import("./CourseDocumentView"));
const Practice = lazy(() => import("./Practice"));
const TopicQuestions = lazy(() => import("./TopicQuestions"));
const GuideView = lazy(() => import("./GuideView"));
const Review = lazy(() => import("./Review"));
const Feedback = lazy(() => import("./Feedback"));
const Subscribe = lazy(() => import("./Subscribe"));
const HomeworkView = lazy(() => import("@/components/HomeworkView").then((m) => ({ default: m.HomeworkView })));

const PAGES: Record<RouteKind, () => ReactElement> = {
  subscribe: () => <Subscribe />,
  doc: () => <CourseDocumentView />,
  homework: () => <HomeworkView />,
  topic: () => <TopicQuestions />,
  practice: () => <Practice />,
  guide: () => <GuideView />,
  question: () => <Practice />,
  review: () => <Review />,
  feedback: () => <Feedback />,
};

const Loading = () => (
  <div className="min-h-screen flex items-center justify-center">
    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
  </div>
);

type Parsed = { kind: RouteKind | "first-guide"; args: RouteArgs; attempt?: string } | null;

/** Which page a /course/<course>/... path is, and the slugs (or ids) it names. */
function parse(course: string, rest: string[], question: string | null): Parsed {
  const [a, b, c, d] = rest;
  switch (rest.length) {
    case 1:
      if (a === "subscribe") return { kind: "subscribe", args: { course } };
      return { kind: "topic", args: { course, topic: a } };
    case 2:
      if (a === "docs") return { kind: "doc", args: { course, doc: b } };
      if (a === "homework") return { kind: "homework", args: { course, homework: b } };
      if (b === "questions") return { kind: "topic", args: { course, topic: a } };
      if (b === "guide") return { kind: "first-guide", args: { course, topic: a } };
      if (b === "practice") {
        // An old-style ?question=<id> on the practice page names a question
        return question
          ? { kind: "question", args: { course, topic: a, question } }
          : { kind: "practice", args: { course, topic: a } };
      }
      return { kind: "question", args: { course, topic: a, question: b } };
    case 3:
      if (b === "guide") return { kind: "guide", args: { course, topic: a, doc: c } };
      return null;
    case 4:
      if (c === "review" || c === "feedback") return { kind: c, args: { course, topic: a, question: b, attempt: d }, attempt: d };
      return null;
    default:
      return null;
  }
}

/** Whether the lookup found everything the page needs. */
function complete(kind: RouteKind, r: Resolved): boolean {
  switch (kind) {
    case "subscribe": return !!r.course_id;
    case "doc": return !!r.doc_id && !r.doc_is_topic;
    case "homework": return !!r.homework_id;
    case "topic": case "practice": return !!r.topic_id;
    case "guide": return !!r.doc_id && r.doc_is_topic;
    case "question": case "review": case "feedback": return !!r.question_id;
  }
}

const idsFor = (r: Resolved, attempt?: string): RouteIds => ({
  courseId: r.course_id ?? undefined,
  topicId: r.topic_id ?? undefined,
  questionId: r.question_id ?? undefined,
  documentId: r.doc_id ?? undefined,
  homeworkId: r.homework_id ?? undefined,
  attemptId: attempt,
});

/** Swaps the URL for `path`, keeping the query (minus any parameter the path now carries), hash and state. */
function useReplaceWith() {
  const navigate = useNavigate();
  const location = useLocation();
  const latest = useRef(location);
  latest.current = location;
  return (path: string, dropParam?: string) => {
    const { search, hash, state } = latest.current;
    // Drop the parameter by hand so the rest of the query stays exactly as written (commas unencoded)
    const kept = search
      .replace(/^\?/, "")
      .split("&")
      .filter((part) => part && (!dropParam || part.split("=")[0] !== dropParam));
    navigate({ pathname: path, search: kept.length ? `?${kept.join("&")}` : "", hash }, { replace: true, state });
  };
}

/** /course/:courseId/* */
export function CourseRoutes() {
  const { courseId: course = "", "*": splat = "" } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const replaceWith = useReplaceWith();
  const rest = splat.split("/").filter(Boolean);
  const parsed = rest.length ? parse(course, rest, searchParams.get("question")) : null;
  const known = resolvedForPath(location.pathname);
  const [state, setState] = useState<{ path: string; resolved: Resolved | null } | null>(null);

  const key = location.pathname + (parsed?.args.question ?? "");
  useEffect(() => {
    if (!parsed || known) return;
    let cancelled = false;
    resolveRoute(parsed.args).then(async (r) => {
      if (cancelled) return;
      if (r && parsed.kind === "first-guide") {
        // /course/<course>/<topic>/guide: the topic's first guide
        const { data } = r.topic_id
          ? await supabase.from("topic_documents").select("id").eq("topic_id", r.topic_id).order("display_order").limit(1)
          : { data: null };
        const guide = data?.[0] && (await resolveRoute({ doc: data[0].id }));
        if (cancelled) return;
        const path = guide ? canonicalPath("guide", guide) : r.topic_id ? canonicalPath("topic", r) : null;
        if (path && guide) rememberPath(path, guide);
        if (path) return replaceWith(path);
        return setState({ path: location.pathname, resolved: null });
      }
      if (r && parsed.kind !== "first-guide" && complete(parsed.kind, r)) {
        const path = canonicalPath(parsed.kind, r, parsed.attempt);
        if (path && path !== location.pathname) {
          rememberPath(path, r);
          return replaceWith(path, "question");
        }
      }
      setState({ path: location.pathname, resolved: r && parsed.kind !== "first-guide" && complete(parsed.kind, r) ? r : null });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Course home: CourseView resolves the course itself (and works before resolve_route exists)
  if (!rest.length) return <CourseView />;
  if (!parsed) return <NotFound />;

  const resolved = known ?? (state?.path === location.pathname ? state.resolved : undefined);
  if (resolved === undefined) return <Loading />;
  if (resolved === null || parsed.kind === "first-guide") return <NotFound />;

  return (
    <RouteIdsContext.Provider value={idsFor(resolved, parsed.attempt)}>
      {/* Keyed so moving between questions or attempts starts the page afresh, as the old URLs did */}
      <PageWithKey key={location.pathname} kind={parsed.kind} />
    </RouteIdsContext.Provider>
  );
}

const PageWithKey = ({ kind }: { kind: RouteKind }) => PAGES[kind]();

/**
 * An old id URL (/practice/<topic id>?question=<id>, /topic/<id>, /review/<attempt id>, ...).
 * Swaps in the readable URL, or, if the lookup isn't available, shows the page as before.
 */
export function LegacyRoute({ kind, children }: { kind: RouteKind; children: ReactElement }) {
  const params = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const replaceWith = useReplaceWith();
  const [fallback, setFallback] = useState(false);
  const question = searchParams.get("question");

  useEffect(() => {
    let cancelled = false;
    setFallback(false);
    const pageKind: RouteKind = kind === "practice" && question ? "question" : kind;
    const args: RouteArgs = {
      course: params.courseId,
      topic: params.topicId,
      question: pageKind === "question" ? question ?? undefined : undefined,
      doc: params.documentId,
      homework: params.homeworkId,
      attempt: params.attemptId,
    };
    resolveRoute(args).then((r) => {
      if (cancelled) return;
      if (kind === "guide" && !params.documentId) {
        // /guide/<topic id> (no document): the topic's first guide
        const topicPath = r && r.topic_id ? canonicalPath("topic", r) : null;
        return topicPath ? replaceWith(`${topicPath}/guide`) : setFallback(true);
      }
      // Some old links put a question id where the topic id goes (/practice/<question id>)
      const finalKind: RouteKind = kind === "practice" && r?.question_id ? "question" : pageKind;
      const path = r && complete(finalKind, r) ? canonicalPath(finalKind, r, params.attemptId) : null;
      if (!path) return setFallback(true);
      rememberPath(path, r!);
      replaceWith(path, finalKind === "question" ? "question" : undefined);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, question]);

  return fallback ? children : <Loading />;
}
