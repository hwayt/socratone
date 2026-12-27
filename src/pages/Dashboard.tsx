import { coursePath } from "@/lib/coursePath";
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { getAvailableQuestions, getAttemptedQuestionIds, getCourseQuestionCounts, getTopicConfidence } from "@/lib/questionAccess";
import { usePurchaseRefresh } from "@/hooks/usePurchaseRefresh";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LogOut, TrendingUp, Shuffle, BarChart3, BookOpen, GraduationCap, UserMinus, Settings } from "lucide-react";
import { isOneTimePurchase, manageSubscriptionLabel, openSubscriptionPortal, subscriptionStatusText } from "@/lib/subscriptionPortal";
import logo from "@/assets/logo.png";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DisclaimerDialog } from "@/components/DisclaimerDialog";
import { OnboardingSurveyDialog } from "@/components/OnboardingSurveyDialog";
import { SurveyPromptCard } from "@/components/SurveyPromptCard";
import { getMySurveyResponse } from "@/lib/surveys";
import { Footer } from "@/components/Footer";

import { UnreadReplies } from "@/components/UnreadReplies";
import { FeedbackDialog } from "@/components/FeedbackDialog";
import { StarRating } from "@/components/StarRating";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { DashboardQuickStats } from "@/components/DashboardQuickStats";
import { DashboardUpcomingHomework } from "@/components/DashboardUpcomingHomework";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

interface Topic {
  id: string;
  name: string;
  course_id?: string;
  guide_text?: string;
  avgConfidence?: number | null;
  totalQuestions?: number;
  completedQuestions?: number;
}

interface Profile {
  name: string;
  role: string;
  terms_accepted?: boolean;
}

interface Course {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  short_description: string | null;
  topic_count?: number;
  is_archived?: boolean;
  can_manage?: boolean;
}

interface CourseSubscription {
  id: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
}

const Dashboard = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [interviewQuestionCount, setInterviewQuestionCount] = useState(5);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  // Optional onboarding survey: shown once, after the disclaimer, to students who haven't answered or skipped it
  const [onboardingPending, setOnboardingPending] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [userId, setUserId] = useState<string>("");
  const [enrolledCourses, setEnrolledCourses] = useState<Course[]>([]);
  // Live subscriptions by course id, so each paid course card can offer "Manage or cancel subscription"
  const [subscriptions, setSubscriptions] = useState<Record<string, CourseSubscription>>({});

  useEffect(() => {
    checkAuth();
    loadDashboard();
  }, []);

  usePurchaseRefresh(undefined, () => loadDashboard());

  const checkAuth = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      navigate("/auth");
    }
  };

  const loadDashboard = async () => {
    try {
      // Load user profile
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      setUserId(user.id);

      // Profile and enrollments are independent, so fetch them together
      const [{ data: profileData }, { data: enrollments }, { data: subscriptionRows }] = await Promise.all([
        supabase
          .from("profiles")
          .select("name, role, terms_accepted")
          .eq("id", user.id)
          .maybeSingle(),
        supabase
          .from("course_enrollments")
          .select("course_id")
          .eq("user_id", user.id)
          .eq("status", "active"),
        supabase
          .from("user_subscriptions")
          .select("course_id, stripe_subscription_id, id, current_period_end, cancel_at_period_end")
          .eq("user_id", user.id)
          .in("status", ["active", "trialing", "past_due"])
          .gt("current_period_end", new Date().toISOString()),
      ]);

      const subs: Record<string, CourseSubscription> = {};
      for (const row of subscriptionRows || []) {
        if (!row.course_id || !row.current_period_end) continue;
        subs[row.course_id] = {
          id: row.stripe_subscription_id || row.id,
          current_period_end: row.current_period_end,
          cancel_at_period_end: !!row.cancel_at_period_end,
        };
      }
      setSubscriptions(subs);

      if (!profileData) {
        toast.error("Profile not found");
        setLoading(false);
        return;
      }

      setProfile(profileData as Profile);

      // Check terms acceptance
      if (!profileData.terms_accepted) {
        setShowDisclaimer(true);
      }

      if (profileData.role === "student") {
        // Any error (e.g. the survey table isn't deployed yet) means don't show it
        getMySurveyResponse(user.id, "onboarding_v1")
          .then((r) => setOnboardingPending(r === null))
          .catch(() => setOnboardingPending(false));
      }

      const enrolledCourseIds = enrollments?.map(e => e.course_id) || [];

      if (enrolledCourseIds.length > 0) {
        const { data: coursesData } = await supabase
          .from("courses")
          .select("id, title, slug, description, short_description, is_archived")
          .in("id", enrolledCourseIds)
          .eq("is_active", true);

        // Get topic counts for each course
        // One query for all topic counts instead of one per course
        const topicCounts = new Map<string, number>();
        if ((coursesData || []).length > 0) {
          const { data: topicRows } = await supabase
            .from("topics")
            .select("course_id")
            .in("course_id", (coursesData || []).map((c) => c.id))
            .eq("is_active", true)
            .limit(10000);
          for (const row of topicRows || []) {
            if (row.course_id) topicCounts.set(row.course_id, (topicCounts.get(row.course_id) || 0) + 1);
          }
        }
        // Only people who manage a course get the "Archived" indicator: global admins, and course creators/admins
        const archivedIds = (coursesData || []).filter((c) => c.is_archived).map((c) => c.id);
        const manageable = new Set<string>();
        if (archivedIds.length > 0) {
          if (profileData.role === "admin") {
            archivedIds.forEach((id) => manageable.add(id));
          } else {
            const { data: memberships } = await supabase
              .from("course_members")
              .select("course_id")
              .eq("user_id", user.id)
              .in("course_id", archivedIds);
            for (const m of memberships || []) manageable.add(m.course_id);
          }
        }
        const coursesWithCounts = (coursesData || []).map((course) => ({
          ...course,
          topic_count: topicCounts.get(course.id) || 0,
          can_manage: manageable.has(course.id),
        }));

        setEnrolledCourses(coursesWithCounts);
        // Don't hold up the page for the recommendations
        loadRecommended(coursesWithCounts.map((c) => c.id));
      }
    } catch (error) {
      console.error("Error loading dashboard:", error);
      toast.error("Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  };

  // Topics to suggest: ones with questions left to do, least completed first, then lowest confidence
  const loadRecommended = async (courseIds: string[]) => {
    try {
      const { data: topicRows } = await supabase
        .from("topics")
        .select("id, name, course_id")
        .in("course_id", courseIds)
        .eq("is_active", true)
        .limit(1000);
      if (!topicRows || topicRows.length === 0) return;

      const [countsPerCourse, confidence] = await Promise.all([
        Promise.all(courseIds.map((id) => getCourseQuestionCounts(id))),
        getTopicConfidence(topicRows.map((t) => t.id)),
      ]);
      const counts = new Map(countsPerCourse.flat().map((c) => [c.topic_id, c]));

      const candidates: Topic[] = topicRows
        .map((t) => {
          const c = counts.get(t.id);
          return {
            id: t.id,
            name: t.name,
            course_id: t.course_id ?? undefined,
            totalQuestions: c?.total_questions ?? 0,
            completedQuestions: c?.completed_questions ?? 0,
            avgConfidence: confidence.get(t.id) ?? null,
          };
        })
        .filter((t) => t.totalQuestions > 0 && t.completedQuestions < t.totalQuestions);

      const fraction = (t: Topic) => (t.completedQuestions ?? 0) / (t.totalQuestions || 1);
      candidates.sort(
        (a, b) => fraction(a) - fraction(b) || (a.avgConfidence ?? 6) - (b.avgConfidence ?? 6)
      );
      setTopics(candidates.slice(0, 3));
    } catch (error) {
      console.error("Error loading recommendations:", error);
    }
  };

  const handleUnenroll = async (courseId: string, courseTitle: string) => {
    try {
      const { error } = await supabase
        .from("course_enrollments")
        .update({ status: "cancelled" })
        .eq("user_id", userId)
        .eq("course_id", courseId);

      if (error) throw error;

      setEnrolledCourses(prev => prev.filter(c => c.id !== courseId));
      toast.success(`Unenrolled from ${courseTitle}`);
    } catch (error) {
      console.error("Error unenrolling:", error);
      toast.error("Failed to unenroll from course");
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
    try {
      // Get all active topics from enrolled courses
      const { data: enrolledCourses } = await supabase
        .from("course_enrollments")
        .select("course_id")
        .eq("user_id", userId)
        .eq("status", "active");

      if (!enrolledCourses || enrolledCourses.length === 0) {
        toast.error("No enrolled courses found. Please enroll in a course first.");
        return;
      }

      const courseIds = enrolledCourses.map(e => e.course_id);

      const { data: courseTopics } = await supabase
        .from("topics")
        .select("id")
        .in("course_id", courseIds)
        .eq("is_active", true);

      if (!courseTopics || courseTopics.length === 0) {
        toast.error("No topics available in your courses");
        return;
      }

      const topicIds = courseTopics.map(t => t.id);

      // Only questions this user can be offered: free ones, plus paid ones if they have access
      const allQuestions = await getAvailableQuestions(topicIds);

      if (allQuestions.length === 0) {
        toast.error("No questions available for interview mode");
        return;
      }

      // An attempt at any part of a multi-part question counts for the whole question
      const attemptedQuestionIds = await getAttemptedQuestionIds(userId);
      
      // Separate into attempted and unattempted
      const unattemptedQuestions = allQuestions.filter(q => !attemptedQuestionIds.has(q.id));
      const attemptedQuestions = allQuestions.filter(q => attemptedQuestionIds.has(q.id));

      // Function to select diverse questions (from different topics when possible)
      const selectDiverseQuestions = (questions: typeof allQuestions, count: number) => {
        const selected: typeof allQuestions = [];
        const usedTopics = new Set<string>();
        const remaining = [...questions];

        // First pass: try to get one from each topic
        while (selected.length < count && remaining.length > 0) {
          // Try to find a question from an unused topic
          const unusedTopicQuestion = remaining.find(q => !usedTopics.has(q.topic_id));
          
          if (unusedTopicQuestion) {
            selected.push(unusedTopicQuestion);
            usedTopics.add(unusedTopicQuestion.topic_id);
            remaining.splice(remaining.indexOf(unusedTopicQuestion), 1);
          } else {
            // All topics used, just take random from remaining
            const randomIndex = Math.floor(Math.random() * remaining.length);
            selected.push(remaining[randomIndex]);
            remaining.splice(randomIndex, 1);
          }
        }

        return selected;
      };

      // Prioritize unattempted questions
      let selectedQuestions: typeof allQuestions = [];
      
      if (unattemptedQuestions.length >= interviewQuestionCount) {
        // Enough unattempted questions
        selectedQuestions = selectDiverseQuestions(unattemptedQuestions, interviewQuestionCount);
      } else {
        // Take all unattempted + fill with attempted
        selectedQuestions = [...unattemptedQuestions];
        const needed = interviewQuestionCount - selectedQuestions.length;
        if (needed > 0 && attemptedQuestions.length > 0) {
          const additionalQuestions = selectDiverseQuestions(attemptedQuestions, needed);
          selectedQuestions.push(...additionalQuestions);
        }
      }

      if (selectedQuestions.length === 0) {
        toast.error("No questions available for interview mode");
        return;
      }

      const questionIds = selectedQuestions.map(q => q.id).join(',');
      
      // Navigate to first question with all question IDs
      navigate(`/practice/${selectedQuestions[0].topic_id}?questions=${questionIds}&mode=interview&current=0`);
    } catch (error) {
      console.error("Error starting interview mode:", error);
      toast.error("Failed to start interview mode");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading your dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary flex flex-col">
      <DisclaimerDialog
        open={showDisclaimer} 
        onOpenChange={setShowDisclaimer}
        userId={userId}
      />
      {userId && (
        <OnboardingSurveyDialog
          open={!showDisclaimer && (onboardingPending || onboardingOpen)}
          onOpenChange={(o) => {
            setOnboardingOpen(o);
            if (!o) setOnboardingPending(false);
          }}
          userId={userId}
          closeMeansSkip={onboardingPending}
        />
      )}

      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 ml-24">
              <Link to="/" className="flex items-center gap-3 hover:opacity-80 transition-opacity">
                <img src={logo} alt="Socratone" className="h-10 w-10" />
                <h1 className="text-xl font-bold">Socratone</h1>
              </Link>
            </div>
            <div className="flex items-center gap-4">
              <div className="feedback-button">
                <FeedbackDialog />
              </div>
              <div className="text-right">
                <p className="text-sm font-medium">{profile?.name}</p>
                <Badge variant="secondary" className="text-xs">
                  {profile?.role}
                </Badge>
              </div>
              <Button variant="ghost" size="icon" onClick={handleSignOut}>
                <LogOut className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        {/* Optional follow-up survey, when one is due (students only; decided server-side) */}
        {userId && profile?.role === "student" && <SurveyPromptCard userId={userId} />}

        {/* Quick Stats Section */}
        {userId && (
          <section className="mb-8">
            <div className="flex items-center gap-2 mb-4">
              <BarChart3 className="h-5 w-5 text-primary" />
              <h2 className="text-xl font-bold">Your Progress</h2>
              {profile?.role === "student" && (
                <Button variant="link" size="sm" className="ml-auto text-muted-foreground" onClick={() => setOnboardingOpen(true)}>
                  About you (optional)
                </Button>
              )}
            </div>
            <DashboardQuickStats userId={userId} />
          </section>
        )}

        {/* Upcoming Homework Section */}
        {userId && enrolledCourses.length > 0 && (
          <section className="mb-8">
            <DashboardUpcomingHomework 
              userId={userId} 
              enrolledCourseIds={enrolledCourses.map(c => c.id)} 
            />
          </section>
        )}

        {/* My Courses Section */}
        <section className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-primary" />
              <h2 className="text-xl font-bold">My Courses</h2>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link to="/courses">
                <BookOpen className="h-4 w-4 mr-2" />
                Browse All Courses
              </Link>
            </Button>
          </div>
          
          {enrolledCourses.length === 0 ? (
            <Card className="text-center py-8">
              <CardContent>
                <BookOpen className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
                <p className="text-muted-foreground mb-4">You haven't enrolled in any courses yet</p>
                <Button asChild>
                  <Link to="/courses">Browse Courses</Link>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {enrolledCourses.map((course) => (
                <Card 
                  key={course.id}
                  className={`hover:shadow-lg transition-shadow cursor-pointer ${course.is_archived && course.can_manage ? "opacity-60" : ""}`}
                  onClick={() => navigate(coursePath(course))}
                >
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-lg">{course.title}</CardTitle>
                      {course.is_archived && course.can_manage && (
                        <Badge variant="secondary" className="shrink-0">Archived</Badge>
                      )}
                    </div>
                        <CardDescription className="line-clamp-4">
                          {course.short_description || course.description || "No description"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground mb-3">
                      <BookOpen className="h-4 w-4" />
                      <span>{course.topic_count} topics</span>
                    </div>
                    {subscriptions[course.id] && (
                      <div className="mb-3 text-xs text-muted-foreground">
                        <p>{subscriptionStatusText(subscriptions[course.id])}</p>
                        {!isOneTimePurchase(subscriptions[course.id].id) && (
                          <Button
                            variant="link"
                            size="sm"
                            className="h-auto p-0 text-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              openSubscriptionPortal(course.id);
                            }}
                          >
                            <Settings className="h-3 w-3 mr-1" />
                            {manageSubscriptionLabel(subscriptions[course.id].cancel_at_period_end)}
                          </Button>
                        )}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <Button className="flex-1" asChild onClick={(e) => e.stopPropagation()}>
                        <Link to={coursePath(course)}>Continue Learning</Link>
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button 
                            variant="outline" 
                            size="icon"
                            onClick={(e) => e.stopPropagation()}
                            className="text-muted-foreground hover:text-destructive hover:border-destructive"
                          >
                            <UserMinus className="h-4 w-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent onClick={(e) => e.stopPropagation()}>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Unenroll from course?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Are you sure you want to unenroll from "{course.title}"? You can always re-enroll later.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction 
                              onClick={() => handleUnenroll(course.id, course.title)}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                              Unenroll
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>

        {/* Unread Replies Section */}
        {userId && (
          <section className="mb-8">
            <UnreadReplies userId={userId} />
          </section>
        )}


        {/* Recommended Section */}
        {topics.length > 0 && (
        <section className="mb-12">
          <div className="flex items-center gap-2 mb-6">
            <TrendingUp className="h-5 w-5 text-accent" />
            <h2 className="text-2xl font-bold">Recommended for you</h2>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {topics.slice(0, 3).map((topic, index) => (
              <Card 
                key={topic.id}
                className={`hover:shadow-lg transition-shadow cursor-pointer border-2 border-accent/20 ${index === 0 ? 'topic-card' : ''}`}
                onClick={() => handleTopicClick(topic.id)}
              >
                <CardHeader>
                  <div className="flex items-center justify-between mb-2">
                    <CardTitle className="text-lg">{topic.name}</CardTitle>
                    {topic.totalQuestions !== undefined && (
                      <Badge variant="secondary" className={`text-xs ${index === 0 ? 'completion-badge' : ''}`}>
                        {topic.completedQuestions || 0}/{topic.totalQuestions}
                      </Badge>
                    )}
                  </div>
                  <CardDescription>Build confidence in this area</CardDescription>
                  {topic.avgConfidence !== null && topic.avgConfidence !== undefined && (
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-xs text-muted-foreground">Avg. Confidence:</span>
                      <StarRating rating={topic.avgConfidence} readonly size="sm" />
                      <span className="text-xs text-muted-foreground">
                        ({topic.avgConfidence.toFixed(1)}/5)
                      </span>
                    </div>
                  )}
                </CardHeader>
                <CardContent className="space-y-2">
                  <Button 
                    className={`w-full ${index === 0 ? 'practice-button' : ''}`} 
                    variant="default"
                    asChild
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Link to={`/practice/${topic.id}`}>Start Practice</Link>
                  </Button>
                  <Button 
                    className="w-full" 
                    variant="outline"
                    asChild
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Link to={`/topic/${topic.id}/questions`}>View All Questions</Link>
                  </Button>
                  <Button 
                    className="w-full" 
                    variant="ghost"
                    asChild
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Link to={`/guide/${topic.id}`}>View Guide</Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
        )}

      </main>

      <Footer />
    </div>
  );
};

export default Dashboard;