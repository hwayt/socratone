import { QUESTION_COLUMNS } from "@/lib/questionColumns";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useRouteIds } from "@/lib/routeResolver";
import { useBackFallback } from "@/hooks/useGoBack";
import { supabase } from "@/integrations/supabase/client";
import { getAvailableQuestions, getAttemptedQuestionIds, getCourseQuestionCounts, getTopicConfidence } from "@/lib/questionAccess";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle, Circle, Edit, MessageSquare, Star, FileText, Lock } from "lucide-react";
import { LatexRenderer } from "@/components/LatexRenderer";
import { QuestionTranscripts } from "@/components/QuestionTranscripts";
import { StarRating } from "@/components/StarRating";
import { TopicDocumentManagement } from "@/components/TopicDocumentManagement";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSubscriptionAccess } from "@/hooks/useSubscriptionAccess";
import { usePurchaseRefresh } from "@/hooks/usePurchaseRefresh";

interface Question {
  id: string;
  title: string;
  question_text: string;
  difficulty_hint: number;
  attempted?: boolean;
  is_free_preview?: boolean;
}

interface Topic {
  name: string;
  course_id?: string;
  courses?: { title: string };
  guide_text?: string;
}

interface TopicStats {
  avgConfidence: number | null;
}

interface TopicSize {
  total: number;
  free: number;
}

const TopicQuestions = () => {
  const navigate = useNavigate();
  const { topicId } = useRouteIds();
  const [searchParams] = useSearchParams();
  const editMode = searchParams.get("edit");
  const [loading, setLoading] = useState(true);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [topic, setTopic] = useState<Topic | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isCourseMember, setIsCourseMember] = useState(false);
  const [viewingTranscripts, setViewingTranscripts] = useState<Question | null>(null);
  const [topicStats, setTopicStats] = useState<TopicStats>({ avgConfidence: null });
  const [courseId, setCourseId] = useState<string | null>(null);
  const [topicSize, setTopicSize] = useState<TopicSize | null>(null);
  
  const { hasAccess, isPaid, isLoading: subscriptionLoading, refetch: refetchAccess } = useSubscriptionAccess(courseId || undefined);
  usePurchaseRefresh(courseId || undefined, refetchAccess);
  useBackFallback(courseId ? `/course/${courseId}` : "/dashboard");

  useEffect(() => {
    checkAuth();
  }, []);

  // Access can arrive after the first load, when check-subscription finds a subscription in Stripe
  useEffect(() => {
    if (hasAccess && userId) {
      loadTopicAndQuestions(userId);
    }
  }, [hasAccess]);

  const checkAuth = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      navigate("/auth");
      return;
    }
    setUserId(session.user.id);
    await loadTopicAndQuestions(session.user.id);
  };

  const loadTopicAndQuestions = async (uid: string) => {
    setLoading(true);
    try {
      // Check if user is admin
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", uid)
        .single();
      
      const userIsAdmin = profile?.role === "admin";
      setIsAdmin(userIsAdmin);

      // Load topic info
      const { data: topicData } = await supabase
        .from("topics")
        .select("name, guide_text, course_id, courses(title)")
        .eq("id", topicId)
        .single();

      setTopic(topicData as any);
      if (topicData?.course_id) {
        setCourseId(topicData.course_id);
      }

      // Check if user is a course member (admin/creator role)
      let isMember = false;
      if (topicData?.course_id) {
        const { data: membership } = await supabase
          .from("course_members")
          .select("role")
          .eq("course_id", topicData.course_id)
          .eq("user_id", uid)
          .maybeSingle();
        
        isMember = !!membership;
        setIsCourseMember(isMember);
      }

      // Check if user is enrolled in the course (required to view questions)
      if (topicData?.course_id && !userIsAdmin && !isMember) {
        const { data: enrollment } = await supabase
          .from("course_enrollments")
          .select("id")
          .eq("course_id", topicData.course_id)
          .eq("user_id", uid)
          .eq("status", "active")
          .maybeSingle();

        if (!enrollment) {
          toast.error("You must be enrolled in this course to view questions");
          navigate(`/course/${topicData.course_id}`, { replace: true });
          return;
        }
      }

      // Only list questions this user can be offered: free ones, plus paid ones if they have access
      const availableQuestions = await getAvailableQuestions([topicId as string]);

      const { data: questionsData } = await supabase
        .from("questions")
        .select(QUESTION_COLUMNS)
        .in("id", availableQuestions.map(q => q.id))
        .order("title");

      if (!questionsData) {
        setQuestions([]);
        return;
      }

      // Check which questions the user has attempted
      const attemptedQuestionIds = await getAttemptedQuestionIds(uid);

      const questionsWithAttempts = questionsData.map(q => ({
        ...q,
        attempted: attemptedQuestionIds.has(q.id),
      }));

      // Sort questions to prioritize unattempted free preview questions for non-subscribers
      const sortedQuestions = [...questionsWithAttempts].sort((a, b) => {
        // For non-subscribers on paid courses, prioritize free preview questions they haven't done
        const aIsFree = a.is_free_preview === true;
        const bIsFree = b.is_free_preview === true;
        const aIsUnattempted = !a.attempted;
        const bIsUnattempted = !b.attempted;
        
        // Priority: 1. Unattempted free preview, 2. Attempted free preview, 3. Unattempted paid, 4. Attempted paid
        const aScore = (aIsFree ? 0 : 2) + (aIsUnattempted ? 0 : 1);
        const bScore = (bIsFree ? 0 : 2) + (bIsUnattempted ? 0 : 1);
        
        if (aScore !== bScore) return aScore - bScore;
        
        // Fallback to alphabetical order
        return a.title.localeCompare(b.title);
      });

      setQuestions(sortedQuestions);

      // How big the topic is, paid questions included, for the "X of Y available" line
      if (topicData?.course_id) {
        try {
          const counts = await getCourseQuestionCounts(topicData.course_id);
          const mine = counts.find((c) => c.topic_id === topicId);
          setTopicSize(mine ? { total: mine.total_questions, free: mine.free_questions } : null);
        } catch (error) {
          console.error("Error loading topic size:", error);
        }
      }

      // Average confidence for this topic, counting ratings on whole questions and their parts
      const topicConfidence = await getTopicConfidence([topicId as string]);
      const avgConfidence = topicConfidence.get(topicId as string);
      if (avgConfidence !== undefined) {
        setTopicStats({ avgConfidence });
      }
    } catch (error) {
      console.error("Error loading questions:", error);
      toast.error("Failed to load questions");
    } finally {
      setLoading(false);
    }
  };

  const handleStartQuestion = (questionId: string, isFreePreview?: boolean) => {
    // Check if this is a paid course and user doesn't have access
    if (isPaid && !hasAccess && !isFreePreview) {
      toast.error("Subscribe to access this question");
      return;
    }
    navigate(`/practice/${topicId}?question=${questionId}`);
  };
  
  const isQuestionLocked = (question: Question) => {
    return isPaid && !hasAccess && !question.is_free_preview;
  };

  const getDifficultyLabel = (difficulty: number) => {
    if (difficulty <= 2) return { label: "Easy", color: "bg-green-500" };
    if (difficulty <= 3) return { label: "Medium", color: "bg-yellow-500" };
    return { label: "Hard", color: "bg-red-500" };
  };

  if (loading || (courseId && subscriptionLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading questions...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary">
      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4 pl-24">
              <div>
                <h1 className="text-xl font-bold">{topic?.name}</h1>
                <p className="text-sm text-muted-foreground">
                  {topic?.courses?.title ? `${topic.courses.title} • ` : ""}{questions.length} question{questions.length !== 1 ? 's' : ''}
                </p>
                {topicStats.avgConfidence !== null && (
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-muted-foreground">Avg. Confidence:</span>
                    <StarRating rating={topicStats.avgConfidence} readonly size="sm" />
                    <span className="text-xs text-muted-foreground">
                      ({topicStats.avgConfidence.toFixed(1)}/5)
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        {/* Document Management Mode */}
        {editMode === "docs" && (isCourseMember || isAdmin) && topicId && topic ? (
          <div className="space-y-4">
            <Button variant="outline" onClick={() => navigate(`/topic/${topicId}`)}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Questions
            </Button>
            <TopicDocumentManagement topicId={topicId} topicName={topic.name} />
          </div>
        ) : (
          <>
            {/* Topic Guide - Legacy support */}
            {topic?.guide_text && (
              <Card className="mb-8 border-primary/20 bg-primary/5">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <span>📚</span>
                    Preparation Guide
                  </CardTitle>
                  <CardDescription>
                    How to approach questions in this topic
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <LatexRenderer content={topic.guide_text} />
                </CardContent>
              </Card>
            )}

        {isPaid && !hasAccess && !subscriptionLoading && courseId && topicSize
          && topicSize.total > topicSize.free && questions.length > 0 && (
          <div className="mb-6 flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
            <Lock className="h-5 w-5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
            <p className="flex-1 text-sm text-amber-700 dark:text-amber-300">
              {topicSize.free} of {topicSize.total} questions available. Subscribe for the rest.
            </p>
            <Button size="sm" onClick={() => navigate(`/subscribe/${courseId}`)}>Subscribe</Button>
          </div>
        )}

        {questions.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              {isPaid && !hasAccess && !subscriptionLoading && courseId ? (
                <div className="space-y-4">
                  <p className="text-muted-foreground">This topic has no free questions. Subscribe to unlock them.</p>
                  <Button onClick={() => navigate(`/subscribe/${courseId}`)}>Subscribe</Button>
                </div>
              ) : (
                <p className="text-muted-foreground">No questions available for this topic yet.</p>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {questions.map((question) => {
              const difficulty = getDifficultyLabel(question.difficulty_hint || 3);
              const locked = isQuestionLocked(question);
              return (
                <Card 
                  key={question.id}
                  className={`hover:shadow-lg transition-all cursor-pointer question-card ${locked ? 'opacity-75' : ''}`}
                  onClick={() => handleStartQuestion(question.id, question.is_free_preview)}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          {locked ? (
                            <Lock className="h-5 w-5 text-muted-foreground flex-shrink-0" />
                          ) : question.attempted ? (
                            <CheckCircle className="h-5 w-5 text-green-500 flex-shrink-0" />
                          ) : (
                            <Circle className="h-5 w-5 text-muted-foreground flex-shrink-0" />
                          )}
                          <CardTitle className="text-lg">{question.title}</CardTitle>
                          {question.is_free_preview && isPaid && (
                            <Badge variant="secondary" className="text-xs">Free Preview</Badge>
                          )}
                        </div>
                        <CardDescription>
                          {locked 
                            ? "Subscribe to access this question" 
                            : question.attempted 
                              ? "You've attempted this question" 
                              : "Not attempted yet"}
                        </CardDescription>
                      </div>
                      <Badge className={`${difficulty.color} text-white flex-shrink-0`}>
                        {difficulty.label}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex gap-2">
                      {locked ? (
                        <Button 
                          className="flex-1" 
                          variant="secondary"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (courseId) {
                              navigate(`/subscribe/${courseId}`);
                            } else {
                              toast.error("Course not found");
                            }
                          }}
                        >
                          <Lock className="h-4 w-4 mr-2" />
                          Subscribe to Access
                        </Button>
                      ) : (
                        <Button 
                          className="flex-1" 
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStartQuestion(question.id, question.is_free_preview);
                          }}
                        >
                          {question.attempted ? "Practice Again" : "Start Question"}
                        </Button>
                      )}
                      {(question.attempted || isAdmin) && (
                        <Button
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewingTranscripts(question);
                          }}
                        >
                          <MessageSquare className="h-4 w-4 mr-2" />
                          {isAdmin ? "View Attempts & Feedback" : "View Past Transcripts"}
                        </Button>
                      )}
                      {isAdmin && (
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/creator?editQuestion=${question.id}`);
                          }}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
        </>
        )}
      </main>

      {viewingTranscripts && (
        <QuestionTranscripts
          questionId={viewingTranscripts.id}
          questionTitle={viewingTranscripts.title}
          questionText={viewingTranscripts.question_text}
          open={!!viewingTranscripts}
          onOpenChange={(open) => !open && setViewingTranscripts(null)}
          isAdmin={isAdmin}
        />
      )}
    </div>
  );
};

export default TopicQuestions;
