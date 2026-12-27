import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useRouteIds } from "@/lib/routeResolver";
import { useBackFallback } from "@/hooks/useGoBack";
import { supabase } from "@/integrations/supabase/client";
import { getCourseQuestionCounts } from "@/lib/questionAccess";
import { usePurchaseRefresh } from "@/hooks/usePurchaseRefresh";
import { CoursePaywall } from "@/components/CoursePaywall";
import { Button } from "@/components/ui/button";
import { ArrowLeft, CheckCircle } from "lucide-react";
import RichTextContent from "@/components/RichTextContent";

interface Course {
  id: string;
  title: string;
  short_description: string | null;
  monthly_price_cents: number | null;
  annual_price_cents: number | null;
  free_trial_days: number | null;
  annual_auto_renew: boolean | null;
}

const Subscribe = () => {
  const { courseId } = useRouteIds();
  const navigate = useNavigate();
  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [freePreviewCount, setFreePreviewCount] = useState(0);

  // Checkout opens in a new tab, so this tab moves on when it succeeds
  usePurchaseRefresh(courseId, () => navigate(`/course/${courseId}`, { replace: true }));
  useBackFallback(courseId ? `/course/${courseId}` : "/dashboard");

  useEffect(() => {
    if (courseId) {
      loadCourseData();
    }
  }, [courseId]);

  const loadCourseData = async () => {
    try {
      // Load course details
      const { data: courseData, error: courseError } = await supabase
        .from("courses")
        .select("id, title, short_description, monthly_price_cents, annual_price_cents, free_trial_days, annual_auto_renew")
        .eq("id", courseId)
        .single();

      if (courseError) throw courseError;
      setCourse(courseData);

      // Free users can't read paid questions, so the counts come from the server
      const counts = await getCourseQuestionCounts(courseId as string);
      setTotalQuestions(counts.reduce((sum, c) => sum + c.total_questions, 0));
      setFreePreviewCount(counts.reduce((sum, c) => sum + c.free_questions, 0));
    } catch (error) {
      console.error("Error loading course:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold mb-4">Course not found</h1>
          <Button onClick={() => navigate("/courses")}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Courses
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 pt-20 pb-8 max-w-2xl">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold mb-2">{course.title}</h1>
          {course.short_description && (
            <p className="text-muted-foreground">{course.short_description}</p>
          )}
        </div>

        <CoursePaywall
          courseId={course.id}
          courseTitle={course.title}
          monthlyPriceCents={course.monthly_price_cents || undefined}
          annualPriceCents={course.annual_price_cents || undefined}
          freeTrialDays={course.free_trial_days || 0}
          freeQuestionsCount={freePreviewCount}
          totalQuestionsCount={totalQuestions}
          annualAutoRenew={course.annual_auto_renew !== false}
        />

        <div className="mt-8 space-y-4">
          <h3 className="font-semibold text-center">What's included:</h3>
          <ul className="space-y-2">
            <li className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle className="h-4 w-4 text-primary flex-shrink-0" />
              Access to all {totalQuestions} practice questions
            </li>
            <li className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle className="h-4 w-4 text-primary flex-shrink-0" />
              AI-powered feedback and guidance
            </li>
            <li className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle className="h-4 w-4 text-primary flex-shrink-0" />
              Detailed model answers and hints
            </li>
            <li className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle className="h-4 w-4 text-primary flex-shrink-0" />
              Track your progress and performance
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default Subscribe;
