import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, Link, useSearchParams, useLocation } from "react-router-dom";
import { isUuid, coursePath } from "@/lib/coursePath";
import { supabase } from "@/integrations/supabase/client";
import { getAvailableQuestions, getAttemptedQuestionIds, getCourseQuestionCounts, getTopicConfidence } from "@/lib/questionAccess";
import { announcePurchase, usePurchaseRefresh } from "@/hooks/usePurchaseRefresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LogOut, BookOpen, ArrowLeft, ArrowRight, FileText, TrendingUp, Shuffle, Settings, Play, List, Upload, PenTool, Crown, Check, Lock, Info, BarChart3, MessageSquare, GraduationCap, Archive } from "lucide-react";
import RichTextContent from "@/components/RichTextContent";
import { useSubscriptionAccess } from "@/hooks/useSubscriptionAccess";
import { isOneTimePurchase, manageSubscriptionLabel, openSubscriptionPortal, subscriptionStatusText } from "@/lib/subscriptionPortal";
import logo from "@/assets/logo.png";
import { toast } from "sonner";
import { Footer } from "@/components/Footer";
import { StarRating } from "@/components/StarRating";
import { HomeworkList } from "@/components/HomeworkList";
import { AnalyticsSinceFilter } from "@/components/AnalyticsSinceFilter";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { CourseDisclaimerDialog } from "@/components/CourseDisclaimerDialog";
import { CourseContactDialog } from "@/components/CourseContactDialog";
import { CourseReviews } from "@/components/CourseReviews";
import { CourseAboutBlocks } from "@/components/CourseAboutBlocks";

// Admin/chart-heavy sections are loaded on demand
const CourseMemberManagement = lazy(() => import("@/components/CourseMemberManagement").then((m) => ({ default: m.CourseMemberManagement })));
const CourseMonetization = lazy(() => import("@/components/CourseMonetization").then((m) => ({ default: m.CourseMonetization })));
const CourseSettings = lazy(() => import("@/components/CourseSettings").then((m) => ({ default: m.CourseSettings })));
const TopicManagement = lazy(() => import("@/components/TopicManagement").then((m) => ({ default: m.TopicManagement })));
const EnrolledStudents = lazy(() => import("@/components/EnrolledStudents").then((m) => ({ default: m.EnrolledStudents })));
const CourseAnalytics = lazy(() => import("@/components/CourseAnalytics").then((m) => ({ default: m.CourseAnalytics })));
const CourseDocumentManagement = lazy(() => import("@/components/CourseDocumentManagement").then((m) => ({ default: m.CourseDocumentManagement })));
const CourseQuestionManagement = lazy(() => import("@/components/CourseQuestionManagement").then((m) => ({ default: m.CourseQuestionManagement })));
const CourseSubmissionReview = lazy(() => import("@/components/CourseSubmissionReview").then((m) => ({ default: m.CourseSubmissionReview })));
const CourseStudentFeedback = lazy(() => import("@/components/CourseStudentFeedback").then((m) => ({ default: m.CourseStudentFeedback })));
const CourseQuestionReports = lazy(() => import("@/components/CourseQuestionReports").then((m) => ({ default: m.CourseQuestionReports })));
const CourseInviteManagement = lazy(() => import("@/components/CourseInviteManagement").then((m) => ({ default: m.CourseInviteManagement })));
const HomeworkManagement = lazy(() => import("@/components/HomeworkManagement").then((m) => ({ default: m.HomeworkManagement })));
const CourseUserManagement = lazy(() => import("@/components/CourseUserManagement").then((m) => ({ default: m.CourseUserManagement })));
const CourseUserAnalytics = lazy(() => import("@/components/CourseUserAnalytics").then((m) => ({ default: m.CourseUserAnalytics })));
const CourseStatistics = lazy(() => import("@/components/CourseStatistics").then((m) => ({ default: m.CourseStatistics })));
const CourseMyFeedback = lazy(() => import("@/components/CourseMyFeedback").then((m) => ({ default: m.CourseMyFeedback })));
const SyllabusBuilder = lazy(() => import("@/components/syllabus/SyllabusBuilder").then((m) => ({ default: m.SyllabusBuilder })));
const SyllabusCoverageView = lazy(() => import("@/components/syllabus/SyllabusCoverageView").then((m) => ({ default: m.SyllabusCoverageView })));
const StudentSyllabusDashboard = lazy(() => import("@/components/syllabus/StudentSyllabusDashboard").then((m) => ({ default: m.StudentSyllabusDashboard })));

interface Course {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  description_format?: string;
  show_practice_mode?: boolean;
  show_homework?: boolean;
  disclaimer_text?: string | null;
  is_paid?: boolean;
  monthly_price_cents?: number | null;
  annual_price_cents?: number | null;
  free_trial_days?: number | null;
  enable_syllabus_tracking?: boolean | null;
  contact_email?: string | null;
  is_archived?: boolean;
}

interface TopicDocument {
  id: string;
  title: string;
  content: string;
  display_order: number;
  requires_subscription: boolean;
}

interface CourseDocument {
  id: string;
  title: string;
  content: string;
  display_order: number;
  requires_subscription: boolean;
}

interface Topic {
  id: string;
  name: string;
  guide_text?: string;
  documents?: TopicDocument[];
  avgConfidence?: number | null;
  totalQuestions?: number;
  completedQuestions?: number;
  freePreviewCount?: number;
}

interface Profile {
  name: string;
  role: string;
}

const CourseView = ({ courseId }: { courseId: string }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [analyticsSince, setAnalyticsSince] = useState("");
  const [course, setCourse] = useState<Course | null>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [courseDocuments, setCourseDocuments] = useState<CourseDocument[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [userId, setUserId] = useState<string>("");
  const [interviewQuestionCount, setInterviewQuestionCount] = useState(5);
  const [isCourseAdmin, setIsCourseAdmin] = useState(false);
  const [isCourseMember, setIsCourseMember] = useState(false);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [verifyingCheckout, setVerifyingCheckout] = useState(false);
  
  // Subscription access hook
  const { hasAccess, isLoading: subscriptionLoading, subscription, isPaid, refetch: refetchAccess } = useSubscriptionAccess(courseId);
  
  // Another tab finished checkout for this course
  usePurchaseRefresh(courseId, async () => {
    await refetchAccess();
    await checkAuthAndLoad();
  });

  // Progress is out of the whole topic, paid questions included, so everyone sees the full size of the course
  const questionsAvailable = (topic: Topic) => topic.totalQuestions || 0;
  const questionsDone = (topic: Topic) => topic.completedQuestions || 0;

  // Check for tab query param
  const defaultTab = searchParams.get('tab') === 'manage' ? 'manage' : 'learn';

  // Tabs are controlled so a link like ?tab=manage&sub=settings (the archived banner) works even when already on this page
  const [mainTab, setMainTab] = useState(defaultTab);
  const [manageTab, setManageTab] = useState<string | null>(searchParams.get('sub'));
  useEffect(() => {
    if (searchParams.get('tab') === 'manage') setMainTab('manage');
    const sub = searchParams.get('sub');
    if (sub) setManageTab(sub);
  }, [searchParams]);

  // Handle post-checkout verification
  useEffect(() => {
    const subscriptionStatus = searchParams.get('subscription');
    const sessionId = searchParams.get('session_id');
    
    if (subscriptionStatus === 'success' && sessionId && !verifyingCheckout) {
      verifyCheckoutSession(sessionId);
    }
  }, [searchParams]);

  const verifyCheckoutSession = async (sessionId: string) => {
    setVerifyingCheckout(true);
    try {
      const { data, error } = await supabase.functions.invoke('verify-checkout', {
        body: { sessionId }
      });
      
      if (error) {
        console.error('Checkout verification error:', error);
        toast.error('Failed to verify payment. Please contact support.');
      } else if (data?.success) {
        toast.success('Payment successful! You now have full access.');
        // Refetch subscription access, and the enrolment and topics that depend on it
        await refetchAccess();
        await checkAuthAndLoad();
        announcePurchase(data.courseId || courseId);
        // Clean up URL params
        navigate(`/course/${courseId}`, { replace: true });
      } else if (data?.error) {
        toast.error(data.error);
      }
    } catch (err) {
      console.error('Error verifying checkout:', err);
      toast.error('Failed to verify payment');
    } finally {
      setVerifyingCheckout(false);
    }
  };

  useEffect(() => {
    if (courseId) {
      checkAuthAndLoad();
    }
  }, [courseId]);

  const checkAuthAndLoad = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    
    if (!session) {
      // Load public course preview for unauthenticated users
      setIsAuthenticated(false);
      await loadPublicCoursePreview();
      return;
    }
    
    setIsAuthenticated(true);
    setUserId(session.user.id);

    const { data: profileData } = await supabase
      .from("profiles")
      .select("name, role")
      .eq("id", session.user.id)
      .maybeSingle();

    if (profileData) {
      setProfile(profileData as Profile);
    }

    await loadCourse();
  };

  const loadPublicCoursePreview = async () => {
    try {
      if (!courseId) return;

      // Load course details for public preview
      const { data: courseData, error: courseError } = await supabase
        .from("courses")
        .select("id, title, slug, description, description_format, show_practice_mode, disclaimer_text, contact_email")
        .eq("id", courseId)
        .eq("is_public", true)
        .eq("is_active", true)
        .eq("is_archived", false)
        .single();

      if (courseError || !courseData) {
        toast.error("Course not found");
        navigate("/");
        return;
      }
      
      setCourse(courseData as Course);

      // Load topics for preview (just names, no stats)
      const { data: topicsData } = await supabase
        .from("topics")
        .select("id, name")
        .eq("course_id", courseId)
        .eq("is_active", true)
        .order("name");

      const questionCounts = await getCourseQuestionCounts(courseId);
      setTopics((topicsData || []).map(t => {
        const counts = questionCounts.find(c => c.topic_id === t.id);
        return {
          ...t,
          totalQuestions: counts?.total_questions || 0,
          freePreviewCount: counts?.free_questions || 0,
          completedQuestions: 0,
        };
      }));
    } catch (error) {
      console.error("Error loading course preview:", error);
      toast.error("Failed to load course");
      navigate("/");
    } finally {
      setLoading(false);
    }
  };

  const loadCourse = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !courseId) return;

      // Check enrollment
      const { data: enrollment } = await supabase
        .from("course_enrollments")
        .select("id")
        .eq("user_id", user.id)
        .eq("course_id", courseId)
        .eq("status", "active")
        .maybeSingle();

      // Check course membership (admin/creator role)
      const { data: membership } = await supabase
        .from("course_members")
        .select("role")
        .eq("user_id", user.id)
        .eq("course_id", courseId)
        .maybeSingle();

      if (enrollment) {
        setIsEnrolled(true);
      }

      if (membership) {
        setIsCourseMember(true);
        if (membership.role === 'course_admin') {
          setIsCourseAdmin(true);
        }
      }

      // Load course details (anyone can view public course info)
      const { data: courseData, error: courseError } = await supabase
        .from("courses")
        .select("*")
        .eq("id", courseId)
        .single();

      if (courseError) throw courseError;
      setCourse(courseData as Course);

      // Check if user is global admin
      const { data: isGlobalAdmin } = await supabase.rpc("is_admin", { user_id: user.id });
      
      // Allow viewing course page even if not enrolled (they can enroll from here)
      // Only set admin status for content management
      if (isGlobalAdmin) {
        setIsCourseAdmin(true);
        setIsCourseMember(true);
      }

      // Check course disclaimer acceptance if course has one
      if ((courseData as Course).disclaimer_text) {
        const { data: acceptance } = await supabase
          .from("course_disclaimer_acceptances")
          .select("id")
          .eq("user_id", user.id)
          .eq("course_id", courseId)
          .maybeSingle();

        if (!acceptance) {
          setShowDisclaimer(true);
        }
      }

      // Document titles and lock flags for the whole course. The content of subscriber-only documents is not
      // sent to people without access (it is loaded on the document page, which RLS guards), so the list
      // comes from get_course_document_outline() instead of selecting the tables.
      const { data: outlineData } = await (supabase.rpc as any)("get_course_document_outline", { p_course_id: courseId });
      const outline: Array<{ kind: string; id: string; topic_id: string | null; title: string; display_order: number | null; requires_subscription: boolean }> = outlineData || [];
      const byOrder = (a: { display_order: number | null }, b: { display_order: number | null }) => (a.display_order ?? 0) - (b.display_order ?? 0);

      const courseDocsData = outline
        .filter((d) => d.kind === "course")
        .sort(byOrder)
        .map((d) => ({ id: d.id, title: d.title, content: "", display_order: d.display_order ?? 0, requires_subscription: d.requires_subscription }));

      setCourseDocuments(courseDocsData);

      // Load topics for this course
      const { data: topicsData } = await supabase
        .from("topics")
        .select("id, name, guide_text")
        .eq("course_id", courseId)
        .eq("is_active", true)
        .order("name");

      // Load documents for all topics
      const topicIds = (topicsData || []).map(t => t.id);
      const documentsData = outline.filter((d) => d.kind === "topic").sort(byOrder);

      // Free users can't read paid questions, so the counts come from the server
      const questionCounts = await getCourseQuestionCounts(courseId as string);

      const topicConfidence = await getTopicConfidence(topicIds);

      // Calculate stats for each topic
      const topicsWithStats = (topicsData || []).map((topic) => {
        const counts = questionCounts.find(c => c.topic_id === topic.id);

        // Get documents for this topic
        const topicDocuments = (documentsData || [])
          .filter(d => d.topic_id === topic.id)
          .map(d => ({ id: d.id, title: d.title, content: "", display_order: d.display_order ?? 0, requires_subscription: d.requires_subscription }));

        return {
          ...topic,
          documents: topicDocuments,
          avgConfidence: topicConfidence.get(topic.id) ?? null,
          totalQuestions: counts?.total_questions || 0,
          completedQuestions: counts?.completed_questions || 0,
          freePreviewCount: counts?.free_questions || 0,
        };
      });

      setTopics(topicsWithStats);
    } catch (error) {
      console.error("Error loading course:", error);
      toast.error("Failed to load course");
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate("/auth");
  };

  const handleTopicClick = (topicId: string) => {
    navigate(`/practice/${topicId}`);
  };

  const handleInterviewMode = async () => {
    if (!courseId) return;

    try {
      const topicIds = topics.map(t => t.id);
      if (topicIds.length === 0) {
        toast.error("No topics available");
        return;
      }

      // Only questions this user can be offered: free ones, plus paid ones if they have access
      const allQuestions = await getAvailableQuestions(topicIds);

      if (allQuestions.length === 0) {
        toast.error("No questions available for interview mode");
        return;
      }

      // An attempt at any part of a multi-part question counts for the whole question
      const attemptedQuestionIds = await getAttemptedQuestionIds(userId);
      const unattemptedQuestions = allQuestions.filter(q => !attemptedQuestionIds.has(q.id));
      const attemptedQuestions = allQuestions.filter(q => attemptedQuestionIds.has(q.id));

      const selectDiverseQuestions = (questions: typeof allQuestions, count: number) => {
        const selected: typeof allQuestions = [];
        const usedTopics = new Set<string>();
        const remaining = [...questions];

        while (selected.length < count && remaining.length > 0) {
          const unusedTopicQuestion = remaining.find(q => !usedTopics.has(q.topic_id));
          if (unusedTopicQuestion) {
            selected.push(unusedTopicQuestion);
            usedTopics.add(unusedTopicQuestion.topic_id);
            remaining.splice(remaining.indexOf(unusedTopicQuestion), 1);
          } else {
            const randomIndex = Math.floor(Math.random() * remaining.length);
            selected.push(remaining[randomIndex]);
            remaining.splice(randomIndex, 1);
          }
        }
        return selected;
      };

      let selectedQuestions: typeof allQuestions = [];
      if (unattemptedQuestions.length >= interviewQuestionCount) {
        selectedQuestions = selectDiverseQuestions(unattemptedQuestions, interviewQuestionCount);
      } else {
        selectedQuestions = [...unattemptedQuestions];
        const needed = interviewQuestionCount - selectedQuestions.length;
        if (needed > 0 && attemptedQuestions.length > 0) {
          selectedQuestions.push(...selectDiverseQuestions(attemptedQuestions, needed));
        }
      }

      if (selectedQuestions.length === 0) {
        toast.error("No questions available");
        return;
      }

      const questionIds = selectedQuestions.map(q => q.id).join(',');
      navigate(`/practice/${selectedQuestions[0].topic_id}?questions=${questionIds}&mode=interview&current=0`);
    } catch (error) {
      console.error("Error starting interview mode:", error);
      toast.error("Failed to start interview mode");
    }
  };

  const handleEnroll = async () => {
    if (!userId || !courseId) {
      navigate("/auth?src=course");
      return;
    }

    setEnrolling(true);
    try {
      const { error } = await supabase
        .from("course_enrollments")
        .upsert({
          user_id: userId,
          course_id: courseId,
          status: 'active',
        }, {
          onConflict: 'user_id,course_id',
        });

      if (error) throw error;

      setIsEnrolled(true);
      toast.success("Successfully enrolled!");
      
      // Reload course to get full data
      await loadCourse();
    } catch (error: unknown) {
      console.error("Error enrolling:", error);
      // Supabase errors are plain objects with a message, not always Error instances
      const message = typeof error === "object" && error !== null && "message" in error && typeof error.message === "string"
        ? error.message
        : "";
      toast.error(message || "Failed to enroll");
    } finally {
      setEnrolling(false);
    }
  };

  const renderTopicsGrid = () => (
    <>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Practice Mode Card - shown first if enabled */}
        {(course?.show_practice_mode !== false) && topics.length > 0 && (
          <Card className="border-2 border-primary/20 bg-gradient-to-br from-primary/5 to-accent/5 hover:shadow-lg transition-all flex flex-col">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Shuffle className="h-5 w-5 text-primary" />
                <CardTitle className="text-lg">Practice Mode</CardTitle>
              </div>
              <CardDescription>
                Random questions from all topics
              </CardDescription>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col justify-end space-y-3">
              <div className="flex items-center gap-2">
                <label className="text-sm text-muted-foreground whitespace-nowrap">Questions:</label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={interviewQuestionCount}
                  onChange={(e) => setInterviewQuestionCount(Math.max(1, Math.min(20, parseInt(e.target.value) || 1)))}
                  className="w-16 px-2 py-1 border rounded-md text-center"
                />
              </div>
              <Button onClick={handleInterviewMode} className="w-full">
                <Shuffle className="h-4 w-4 mr-2" />
                Start Practice
              </Button>
            </CardContent>
          </Card>
        )}

        {topics.map((topic) => {
          // Determine if this topic should be locked (not enrolled and not a course member/admin)
          const isLocked = isAuthenticated && !isEnrolled && !isCourseMember && !isCourseAdmin && profile?.role !== 'admin';
          
          return (
            <Card 
              key={topic.id}
              className="hover:shadow-lg transition-all hover:border-primary/50 flex flex-col relative"
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">{topic.name}</CardTitle>
                  {/* Free preview badge for non-subscribed users */}
                  {isPaid && !hasAccess && !subscriptionLoading && (
                    <Badge variant="secondary" className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 text-xs">
                      {topic.freePreviewCount || 0} free
                    </Badge>
                  )}
                </div>
                <div className="flex items-center justify-between text-sm pt-1">
                  <span className="text-muted-foreground">Progress</span>
                  <span className="font-medium">
                    {questionsDone(topic)} / {questionsAvailable(topic)}
                  </span>
                </div>
                {questionsAvailable(topic) > 0 && (
                  <div className="w-full bg-muted rounded-full h-2">
                    <div 
                      className="bg-primary rounded-full h-2 transition-all"
                      style={{ 
                        width: `${(questionsDone(topic) / questionsAvailable(topic)) * 100}%` 
                      }}
                    />
                  </div>
                )}
                {topic.avgConfidence !== null && (
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">Avg Confidence:</span>
                    <StarRating rating={topic.avgConfidence} size="sm" />
                  </div>
                )}
              </CardHeader>
              <CardContent className="flex-1 flex flex-col justify-end space-y-3 relative">
                {/* Lock overlay for non-enrolled users */}
                {isLocked && (
                  <div className="absolute inset-0 bg-background/80 backdrop-blur-[2px] flex flex-col items-center justify-center rounded-b-lg z-10">
                    <Lock className="h-8 w-8 text-muted-foreground mb-2" />
                    <p className="text-sm text-muted-foreground font-medium text-center px-4">
                      Enroll to access content
                    </p>
                  </div>
                )}
                
                {/* Action Buttons */}
                <div className="flex gap-2">
                  <Button 
                    onClick={() => handleTopicClick(topic.id)}
                    className="flex-1"
                    size="sm"
                    disabled={isLocked}
                  >
                    <Play className="h-4 w-4 mr-2" />
                    Start Questions
                  </Button>
                  <Button 
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => navigate(`/topic/${topic.id}`)}
                    disabled={isLocked}
                  >
                    <List className="h-4 w-4 mr-2" />
                    View All
                  </Button>
                </div>
                
                {/* Documents Section */}
                <div className="border-t pt-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-muted-foreground flex items-center gap-1">
                      <FileText className="h-4 w-4" />
                      Docs
                    </span>
                    {(isCourseAdmin || isCourseMember) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/topic/${topic.id}?edit=docs`);
                        }}
                      >
                        <Upload className="h-3 w-3 mr-1" />
                        Edit
                      </Button>
                    )}
                  </div>
                  {topic.documents && topic.documents.length > 0 ? (
                    <div className="space-y-1">
                      {topic.documents.map((doc) => {
                        const isDocLocked = doc.requires_subscription && isPaid && !hasAccess && !subscriptionLoading;
                        const docIsLocked = isLocked || isDocLocked;
                        
                        return (
                          <div key={doc.id} className="flex items-center gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              className="justify-start flex-1"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!docIsLocked) {
                                  navigate(`/guide/${topic.id}/${doc.id}`);
                                }
                              }}
                              disabled={docIsLocked}
                            >
                              {isDocLocked && <Lock className="h-3 w-3 mr-1" />}
                              <BookOpen className="h-4 w-4 mr-2" />
                              {doc.title}
                            </Button>
                            {isDocLocked && (
                              <span className="text-xs text-muted-foreground italic">Subscribe to view</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">No docs yet</p>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {topics.length === 0 && (
        <Card className="text-center py-12">
          <CardContent>
            <BookOpen className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground">No topics available in this course yet</p>
          </CardContent>
        </Card>
      )}
    </>
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading course...</p>
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">Course not found</p>
          <Button asChild>
            <Link to="/courses">Browse Courses</Link>
          </Button>
        </div>
      </div>
    );
  }

  // Show public preview for unauthenticated users
  if (isAuthenticated === false && course) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-background to-secondary flex flex-col">
        {/* Header */}
        <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-10">
          <div className="container mx-auto px-4 py-4">
            <div className="flex items-center justify-between">
              <Link to="/" className="flex items-center gap-3 pl-24 hover:opacity-80 transition-opacity">
                <img src={logo} alt="Socratone" className="h-10 w-10" />
                <div>
                  <h1 className="text-xl font-bold">{course.title}</h1>
                  <p className="text-sm text-muted-foreground">{topics.length} topics</p>
                </div>
              </Link>
              <div className="flex items-center gap-3">
                <Button variant="outline" size="sm" asChild>
                  <Link to="/">
                    <ArrowLeft className="h-4 w-4 mr-2" />
                    Home
                  </Link>
                </Button>
                <Button size="sm" asChild>
                  <Link to="/auth?src=course">Sign in</Link>
                </Button>
              </div>
            </div>
          </div>
        </header>

        <main className="container mx-auto px-4 py-8 flex-1">
          {/* Course Description */}
          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="text-2xl">{course.title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <CourseAboutBlocks courseId={courseId!} />
              <div className="bg-primary/5 border border-primary/20 rounded-lg p-6 text-center">
                <h3 className="text-lg font-semibold mb-2">Ready to start learning?</h3>
                <p className="text-muted-foreground mb-4">
                  Sign up or log in to access all course materials and start your practice sessions.
                </p>
                <Button size="lg" asChild>
                  <Link to="/auth?src=course">
                    Get Started
                    <ArrowRight className="h-4 w-4 ml-2" />
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Topics Preview */}
          {topics.length > 0 && (
            <div className="mb-8">
              <h2 className="text-xl font-semibold mb-4">Topics Covered</h2>
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {topics.map((topic) => (
                  <Card key={topic.id} className="bg-card/60">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base">{topic.name}</CardTitle>
                    </CardHeader>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* Course Reviews for Public View */}
          <CourseReviews courseId={courseId!} isEnrolled={false} />
        </main>

        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary flex flex-col">
      {/* Course Disclaimer Dialog */}
      {course.disclaimer_text && (
        <CourseDisclaimerDialog
          open={showDisclaimer}
          onOpenChange={setShowDisclaimer}
          userId={userId}
          courseId={course.id}
          courseTitle={course.title}
          disclaimerText={course.disclaimer_text}
        />
      )}
      
      {/* Archived banner: only people who can still see an archived course (creator, course admins, global admins) get here */}
      {course.is_archived && (isCourseAdmin || isCourseMember) && (
        <Link
          to={`${coursePath(course)}?tab=manage&sub=settings`}
          onClick={() => { setMainTab('manage'); setManageTab('settings'); }}
          className="flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-center text-sm font-medium text-amber-800 hover:bg-amber-500/20 dark:text-amber-300 transition-colors"
        >
          <Archive className="h-4 w-4 shrink-0" />
          This course is archived and hidden from students and the public. Unarchive it in Settings.
        </Link>
      )}

      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-3 pl-24 hover:opacity-80 transition-opacity">
              <img src={logo} alt="Socratone" className="h-10 w-10" />
              <div>
                <h1 className="text-xl font-bold">{course.title}</h1>
                <p className="text-sm text-muted-foreground">{topics.length} topics</p>
              </div>
            </Link>
            <div className="flex items-center gap-4">
              <CourseContactDialog courseTitle={course.title} contactEmail={course.contact_email || undefined} />
              {profile && (
                <div className="text-right hidden sm:block">
                  <p className="text-sm font-medium">{profile.name}</p>
                </div>
              )}
              <Button variant="ghost" size="icon" onClick={handleSignOut}>
                <LogOut className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* Paid Course Banner */}
      {course.is_paid && (
        <div className="bg-gradient-to-r from-amber-500/10 via-yellow-500/10 to-amber-500/10 border-b border-amber-500/20">
          <div className="container mx-auto px-4 py-3">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-500/20 rounded-full">
                  <Crown className="h-5 w-5 text-amber-600" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-amber-700 dark:text-amber-400">Premium Course</span>
                    {subscription ? (
                      <Badge variant="outline" className="bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30">
                        <Check className="h-3 w-3 mr-1" />
                        Subscribed
                      </Badge>
                    ) : (isCourseAdmin || isCourseMember) && hasAccess ? (
                      <Badge variant="outline" className="bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30">
                        <Check className="h-3 w-3 mr-1" />
                        Admin Access
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {course.monthly_price_cents && (
                      <span>
                        £{(course.monthly_price_cents / 100).toFixed(2)}/month
                        {course.annual_price_cents && (
                          <span className="mx-2">•</span>
                        )}
                      </span>
                    )}
                    {course.annual_price_cents && (
                      <span>£{(course.annual_price_cents / 100).toFixed(2)}/year</span>
                    )}
                    {course.free_trial_days != null && course.free_trial_days > 0 && (
                      <span className="ml-2 text-green-600 dark:text-green-400">
                        • {course.free_trial_days}-day free trial
                      </span>
                    )}
                  </p>
                </div>
              </div>
              {!hasAccess && !subscriptionLoading && (
                <Button 
                  size="sm" 
                  className="bg-amber-600 hover:bg-amber-700 text-white"
                  onClick={() => navigate(`/subscribe/${courseId}`)}
                >
                  <Crown className="h-4 w-4 mr-2" />
                  Subscribe Now
                </Button>
              )}
              {subscription && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0">
                  <p className="text-xs text-muted-foreground min-w-0">
                    {subscriptionStatusText(subscription)}
                  </p>
                  {!isOneTimePurchase(subscription.id) && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs h-7 relative z-20 pointer-events-auto cursor-pointer"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openSubscriptionPortal(course.id);
                      }}
                    >
                      <Settings className="h-3 w-3 mr-1" />
                      {manageSubscriptionLabel(subscription.cancel_at_period_end)}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Enroll Banner for Free Courses (or paid courses user hasn't enrolled in yet) */}
      {isAuthenticated && !isEnrolled && !isCourseMember && !isCourseAdmin && (
        <div className="bg-gradient-to-r from-green-500/10 via-emerald-500/10 to-green-500/10 border-b border-green-500/20">
          <div className="container mx-auto px-4 py-3">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-green-500/20 rounded-full">
                  <BookOpen className="h-5 w-5 text-green-600" />
                </div>
                <div>
                  <span className="font-semibold text-green-700 dark:text-green-400">
                    {course.is_paid ? "Enroll to get started" : "Free Course"}
                  </span>
                  <p className="text-sm text-muted-foreground">
                    {course.is_paid 
                      ? "Enroll now to track your progress and access course materials"
                      : "Enroll for free to track your progress and access all materials"}
                  </p>
                </div>
              </div>
              <Button 
                size="sm" 
                className="bg-green-600 hover:bg-green-700 text-white"
                onClick={handleEnroll}
                disabled={enrolling}
              >
                <BookOpen className="h-4 w-4 mr-2" />
                {enrolling ? "Enrolling..." : "Enroll Now"}
              </Button>
            </div>
          </div>
        </div>
      )}

      <main className="container mx-auto px-4 py-8 flex-1">
        {isCourseAdmin || isCourseMember ? (
          <Suspense fallback={<div className="py-8 text-center text-muted-foreground">Loading…</div>}>
          <Tabs value={mainTab} onValueChange={setMainTab} className="space-y-6">
            <TabsList>
              <TabsTrigger value="learn">Learn</TabsTrigger>
              {course.enable_syllabus_tracking && (
                <TabsTrigger value="syllabus">
                  <GraduationCap className="h-4 w-4 mr-2" />
                  Syllabus
                </TabsTrigger>
              )}
              <TabsTrigger value="progress">
                <BarChart3 className="h-4 w-4 mr-2" />
                My Progress
              </TabsTrigger>
              <TabsTrigger value="feedback">
                <MessageSquare className="h-4 w-4 mr-2" />
                My Feedback
              </TabsTrigger>
              {(isCourseAdmin || isCourseMember) && (
                <TabsTrigger value="creator" onClick={() => navigate(`/creator?courseId=${courseId}`)}>
                  <PenTool className="h-4 w-4 mr-2" />
                  Creator Portal
                </TabsTrigger>
              )}
              {(isCourseAdmin || isCourseMember) && (
                <TabsTrigger value="manage">
                  <Settings className="h-4 w-4 mr-2" />
                  Manage Course
                </TabsTrigger>
              )}
            </TabsList>

            {/* Syllabus Tab Content */}
            {course.enable_syllabus_tracking && (
              <TabsContent value="syllabus">
                {(isCourseAdmin || isCourseMember) ? (
                  <div className="space-y-6">
                    <Tabs defaultValue="student-view">
                      <TabsList>
                        <TabsTrigger value="student-view">Student View</TabsTrigger>
                        <TabsTrigger value="builder">Syllabus Builder</TabsTrigger>
                        <TabsTrigger value="coverage">Question Coverage</TabsTrigger>
                      </TabsList>
                      <TabsContent value="student-view">
                        <StudentSyllabusDashboard courseId={courseId!} userId={userId} />
                      </TabsContent>
                      <TabsContent value="builder">
                        <SyllabusBuilder courseId={courseId!} />
                      </TabsContent>
                      <TabsContent value="coverage">
                        <SyllabusCoverageView courseId={courseId!} />
                      </TabsContent>
                    </Tabs>
                  </div>
                ) : (
                  <StudentSyllabusDashboard courseId={courseId!} userId={userId} />
                )}
              </TabsContent>
            )}

            <TabsContent value="progress">
              <CourseStatistics courseId={courseId!} />
            </TabsContent>

            <TabsContent value="feedback">
              <CourseMyFeedback courseId={courseId!} />
            </TabsContent>

            <TabsContent value="learn" className="space-y-8">
              {/* About This Course Blocks */}
              <CourseAboutBlocks courseId={courseId!} />


              {/* Course Documents Section */}
              {courseDocuments.length > 0 && (
                <Card className="relative">
                  <CardHeader className="pb-3">
                    <div className="flex items-center gap-2">
                      <FileText className="h-5 w-5 text-primary" />
                      <CardTitle className="text-lg">Course Documents</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap gap-2">
                      {courseDocuments.map((doc) => {
                        // Document is locked if: requires subscription AND user doesn't have subscription access AND it's a paid course
                        const isDocLocked = doc.requires_subscription && isPaid && !hasAccess && !subscriptionLoading;
                        
                        return (
                          <div key={doc.id} className="flex items-center gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => !isDocLocked && navigate(`/course-doc/${courseId}/${doc.id}`)}
                              disabled={isDocLocked}
                            >
                              {isDocLocked && <Lock className="h-3 w-3 mr-1" />}
                              <BookOpen className="h-4 w-4 mr-2" />
                              {doc.title}
                            </Button>
                            {isDocLocked && (
                              <span className="text-xs text-muted-foreground italic">Subscribe to view</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Homework Section */}
              {course.show_homework !== false && <HomeworkList courseId={courseId!} />}

              {/* Topics Grid */}
              <div>
                <div className="mb-6">
                  <h2 className="text-2xl font-bold mb-2">Course Topics</h2>
                  <p className="text-muted-foreground">Select a topic to start practicing</p>
                </div>
                
                {/* Sample Access Banner */}
                {isPaid && !hasAccess && !subscriptionLoading && (
                  <div className="mb-6 p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="flex-shrink-0">
                        <Lock className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                      </div>
                      <div className="flex-1">
                        <p className="font-medium text-amber-800 dark:text-amber-200">
                          You're viewing a sample of this course
                        </p>
                        <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
                          Subscribe to unlock all {topics.reduce((sum, t) => sum + (t.totalQuestions || 0), 0)} questions across {topics.length} topics. Free preview questions are marked below.
                        </p>
                      </div>
                      <Button 
                        size="sm" 
                        className="flex-shrink-0 bg-amber-600 hover:bg-amber-700 text-white"
                        onClick={() => navigate(`/subscribe/${courseId}`)}
                      >
                        <Crown className="h-4 w-4 mr-2" />
                        Subscribe
                      </Button>
                    </div>
                  </div>
                )}
                
                {renderTopicsGrid()}
              </div>

              {/* Course Reviews Section */}
              <CourseReviews courseId={courseId!} isEnrolled={isEnrolled || isCourseAdmin || isCourseMember} />
            </TabsContent>

            {(isCourseAdmin || isCourseMember) && (
              <TabsContent value="manage" className="space-y-6">
                <Tabs value={isCourseAdmin ? (manageTab ?? "analytics") : "submissions"} onValueChange={setManageTab} className="space-y-6">
                  <TabsList className="flex-wrap h-auto gap-1">
                    {isCourseAdmin && <TabsTrigger value="analytics">Analytics</TabsTrigger>}
                    {isCourseAdmin && <TabsTrigger value="users">Users</TabsTrigger>}
                    {isCourseAdmin && <TabsTrigger value="user-analytics">User Analytics</TabsTrigger>}
                    {isCourseAdmin && <TabsTrigger value="homework">Homework</TabsTrigger>}
                    <TabsTrigger value="submissions">Submissions</TabsTrigger>
                    <TabsTrigger value="questions">Questions</TabsTrigger>
                    {isCourseAdmin && <TabsTrigger value="feedback">Student Feedback</TabsTrigger>}
                    {isCourseAdmin && <TabsTrigger value="reports">Reports</TabsTrigger>}
                    <TabsTrigger value="content">Content</TabsTrigger>
                    {isCourseAdmin && <TabsTrigger value="monetization">Monetization</TabsTrigger>}
                    {isCourseAdmin && <TabsTrigger value="settings">Settings</TabsTrigger>}
                  </TabsList>

                  {isCourseAdmin && ((manageTab ?? "analytics") === "analytics" || manageTab === "user-analytics") ? (
                    <AnalyticsSinceFilter value={analyticsSince} onChange={setAnalyticsSince} />
                  ) : null}

                  {isCourseAdmin && (
                    <TabsContent value="analytics">
                      <CourseAnalytics courseId={courseId!} since={analyticsSince} />
                    </TabsContent>
                  )}

                  {isCourseAdmin && (
                    <TabsContent value="users">
                      <CourseUserManagement courseId={courseId!} />
                    </TabsContent>
                  )}

                  {isCourseAdmin && (
                    <TabsContent value="user-analytics">
                      <CourseUserAnalytics courseId={courseId!} since={analyticsSince} />
                    </TabsContent>
                  )}

                  {isCourseAdmin && (
                    <TabsContent value="homework">
                      <HomeworkManagement courseId={courseId!} />
                    </TabsContent>
                  )}

                  <TabsContent value="submissions">
                    <CourseSubmissionReview courseId={courseId!} />
                  </TabsContent>

                  <TabsContent value="questions">
                    <CourseQuestionManagement courseId={courseId!} />
                  </TabsContent>

                  {isCourseAdmin && (
                    <TabsContent value="feedback">
                      <CourseStudentFeedback courseId={courseId!} />
                    </TabsContent>
                  )}

                  {isCourseAdmin && (
                    <TabsContent value="reports">
                      <CourseQuestionReports courseId={courseId!} />
                    </TabsContent>
                  )}

                  <TabsContent value="content" className="space-y-6">
                    <CourseDocumentManagement courseId={courseId!} courseName={course.title} />
                    <TopicManagement courseId={courseId!} />
                  </TabsContent>

                  {isCourseAdmin && (
                    <TabsContent value="monetization">
                      <CourseMonetization courseId={courseId!} onUpdate={loadCourse} />
                    </TabsContent>
                  )}

                  {isCourseAdmin && (
                    <TabsContent value="settings" className="space-y-6">
                      <div className="grid lg:grid-cols-2 gap-6">
                        <CourseSettings courseId={courseId!} onUpdate={loadCourse} />
                        <CourseMemberManagement courseId={courseId!} courseName={course.title} />
                      </div>
                      <CourseInviteManagement courseId={courseId!} courseName={course.title} />
                      <EnrolledStudents courseId={courseId!} />
                    </TabsContent>
                  )}
                </Tabs>
              </TabsContent>
            )}
          </Tabs>
          </Suspense>
        ) : (
          <>
            {/* About This Course Blocks */}
            <CourseAboutBlocks courseId={courseId!} />


            {/* Course Documents Section */}
            {courseDocuments.length > 0 && (
              <Card className="mb-8">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-2">
                    <FileText className="h-5 w-5 text-primary" />
                    <CardTitle className="text-lg">Course Documents</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {courseDocuments.map((doc) => {
                      // Document is locked if: requires subscription AND user doesn't have subscription access AND it's a paid course
                      const isDocLocked = doc.requires_subscription && isPaid && !hasAccess && !subscriptionLoading;

                      return (
                        <Button
                          key={doc.id}
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            if (isDocLocked) return;
                            navigate(`/course-doc/${courseId}/${doc.id}`);
                          }}
                          disabled={isDocLocked}
                          className="relative"
                        >
                          {isDocLocked && <Lock className="h-3 w-3 mr-1" />}
                          <BookOpen className="h-4 w-4 mr-2" />
                          {doc.title}
                        </Button>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Homework Section */}
            {course.show_homework !== false && <HomeworkList courseId={courseId!} />}

            {/* Topics Grid */}
            <div className="mb-6">
              <h2 className="text-2xl font-bold mb-2">Course Topics</h2>
              <p className="text-muted-foreground">Select a topic to start practicing</p>
            </div>
            
            {/* Sample Access Banner */}
            {isPaid && !hasAccess && !subscriptionLoading && (
              <div className="mb-6 p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="flex-shrink-0">
                    <Lock className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-amber-800 dark:text-amber-200">
                      You're viewing a sample of this course
                    </p>
                    <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
                      Subscribe to unlock all {topics.reduce((sum, t) => sum + (t.totalQuestions || 0), 0)} questions across {topics.length} topics. Free preview questions are marked below.
                    </p>
                  </div>
                  <Button 
                    size="sm" 
                    className="flex-shrink-0 bg-amber-600 hover:bg-amber-700 text-white"
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  >
                    <Crown className="h-4 w-4 mr-2" />
                    Subscribe
                  </Button>
                </div>
              </div>
            )}
            
            {renderTopicsGrid()}

            {/* Course Reviews Section */}
            <div className="mt-8">
              <CourseReviews courseId={courseId!} isEnrolled={isEnrolled} />
            </div>
          </>
        )}
      </main>

      <Footer />
    </div>
  );
};

const slugToId = new Map<string, string>();
const idToSlug = new Map<string, string>();

const CourseNotFound = () => (
  <div className="min-h-screen flex items-center justify-center">
    <div className="text-center">
      <p className="text-muted-foreground mb-4">Course not found</p>
      <Button asChild>
        <Link to="/courses">Browse Courses</Link>
      </Button>
    </div>
  </div>
);

/**
 * /course/:courseId accepts the course's slug (/course/cambridge-economics) or its id.
 * Id URLs (old links, Stripe returns, internal links that only know the id) are swapped
 * in place for the slug URL, keeping the query string, so they don't add a history entry.
 */
const CourseRoute = () => {
  const { courseId: param = "" } = useParams<{ courseId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const latestLocation = useRef(location);
  latestLocation.current = location;
  const paramIsId = isUuid(param);
  const knownId = paramIsId ? param : slugToId.get(param);
  const [lookup, setLookup] = useState<{ slug: string; id: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const showSlug = (slug: string) => {
      const { search, hash, state } = latestLocation.current;
      navigate({ pathname: `/course/${slug}`, search, hash }, { replace: true, state });
    };
    if (paramIsId) {
      const cached = idToSlug.get(param);
      if (cached) {
        showSlug(cached);
      } else {
        supabase.from("courses").select("slug").eq("id", param).maybeSingle().then(({ data }) => {
          if (cancelled || !data?.slug) return;
          slugToId.set(data.slug, param);
          idToSlug.set(param, data.slug);
          showSlug(data.slug);
        });
      }
    } else if (!slugToId.has(param)) {
      supabase.from("courses").select("id").eq("slug", param).maybeSingle().then(({ data }) => {
        if (cancelled) return;
        if (data) {
          slugToId.set(param, data.id);
          idToSlug.set(data.id, param);
        }
        setLookup({ slug: param, id: data?.id ?? null });
      });
    }
    return () => {
      cancelled = true;
    };
  }, [param, paramIsId, navigate]);

  const courseId = knownId ?? (lookup?.slug === param ? lookup.id : undefined);
  if (courseId === null) return <CourseNotFound />;
  if (courseId === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading course...</p>
        </div>
      </div>
    );
  }
  // Keyed by id, so going from /course/<id> to /course/<slug> for the same course doesn't reload it
  return <CourseView key={courseId} courseId={courseId} />;
};

export default CourseRoute;