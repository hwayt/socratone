import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart3, Users, BookOpen, Target, Clock, TrendingUp } from "lucide-react";
import { StarRating } from "@/components/StarRating";
import { sinceToIso } from "@/components/AnalyticsSinceFilter";

const EPOCH = "1970-01-01T00:00:00.000Z";

interface CourseAnalyticsProps {
  courseId: string;
  // yyyy-mm-dd; only attempts started on or after this day (local time) are counted
  since?: string;
}

interface Stats {
  totalStudents: number;
  totalTopics: number;
  totalQuestions: number;
  totalAttempts: number;
  completedAttempts: number;
  avgConfidence: number | null;
  avgDuration: number | null;
  activeStudentsThisWeek: number;
}

export const CourseAnalytics = ({ courseId, since }: CourseAnalyticsProps) => {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadStats();
  }, [courseId, since]);

  const loadStats = async () => {
    const sinceIso = sinceToIso(since);
    try {
      // Get enrolled students count
      const { count: studentCount } = await supabase
        .from("course_enrollments")
        .select("*", { count: "exact", head: true })
        .eq("course_id", courseId)
        .eq("status", "active");

      // Get topics
      const { data: topics } = await supabase
        .from("topics")
        .select("id")
        .eq("course_id", courseId)
        .eq("is_active", true);

      const topicIds = topics?.map(t => t.id) || [];
      
      // Get questions count
      let questionCount = 0;
      let questionIds: string[] = [];
      
      if (topicIds.length > 0) {
        const { data: questions, count } = await supabase
          .from("questions")
          .select("id", { count: "exact" })
          .in("topic_id", topicIds)
          .eq("status", "approved");
        
        questionCount = count || 0;
        questionIds = questions?.map(q => q.id) || [];
      }

      // Get attempts data
      let totalAttempts = 0;
      let completedAttempts = 0;
      let avgConfidence: number | null = null;
      let avgDuration: number | null = null;
      let activeStudentsThisWeek = 0;

      if (questionIds.length > 0) {
        // Total attempts
        const { count: attemptsCount } = await supabase
          .from("attempts")
          .select("*", { count: "exact", head: true })
          .in("question_id", questionIds)
          .gte("started_at", sinceIso ?? EPOCH);
        
        totalAttempts = attemptsCount || 0;

        // Completed attempts
        const { count: completedCount } = await supabase
          .from("attempts")
          .select("*", { count: "exact", head: true })
          .in("question_id", questionIds)
          .gte("started_at", sinceIso ?? EPOCH)
          .not("ended_at", "is", null);
        
        completedAttempts = completedCount || 0;

        // Get all attempts with ratings for average calculations
        const { data: attemptsWithRatings } = await supabase
          .from("attempts")
          .select(`
            id,
            duration_seconds,
            ratings (confidence)
          `)
          .in("question_id", questionIds)
          .gte("started_at", sinceIso ?? EPOCH)
          .not("ended_at", "is", null);

        if (attemptsWithRatings && attemptsWithRatings.length > 0) {
          // Calculate median duration (more robust against outliers)
          const durations = attemptsWithRatings
            .map(a => a.duration_seconds)
            .filter((d): d is number => d !== null && d > 0 && d < 7200); // Filter out nulls and unrealistic values (>2 hours)
          
          if (durations.length > 0) {
            // Sort and get median
            const sorted = [...durations].sort((a, b) => a - b);
            const mid = Math.floor(sorted.length / 2);
            avgDuration = sorted.length % 2 !== 0 
              ? sorted[mid] 
              : (sorted[mid - 1] + sorted[mid]) / 2;
          }

          // Calculate average confidence (1-5 scale, less prone to outliers)
          const confidences = attemptsWithRatings
            .flatMap(a => a.ratings)
            .map(r => r?.confidence)
            .filter((c): c is number => c !== null && c >= 1 && c <= 5);
          
          if (confidences.length > 0) {
            avgConfidence = confidences.reduce((a, b) => a + b, 0) / confidences.length;
          }
        }

        // Active students this week
        const oneWeekAgo = new Date();
        oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

        const { data: recentAttempts } = await supabase
          .from("attempts")
          .select("user_id")
          .in("question_id", questionIds)
          .gte("started_at", oneWeekAgo.toISOString());

        const uniqueUsers = new Set(recentAttempts?.map(a => a.user_id) || []);
        activeStudentsThisWeek = uniqueUsers.size;
      }

      setStats({
        totalStudents: studentCount || 0,
        totalTopics: topicIds.length,
        totalQuestions: questionCount,
        totalAttempts,
        completedAttempts,
        avgConfidence,
        avgDuration,
        activeStudentsThisWeek
      });
    } catch (error) {
      console.error("Error loading stats:", error);
    } finally {
      setLoading(false);
    }
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    return `${mins}m ${secs}s`;
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
        </CardContent>
      </Card>
    );
  }

  if (!stats) return null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-primary" />
          <CardTitle>Course Analytics</CardTitle>
        </div>
        <CardDescription>
          Overview of course engagement and performance
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg border bg-card text-center">
            <Users className="h-6 w-6 mx-auto mb-2 text-primary" />
            <p className="text-2xl font-bold">{stats.totalStudents}</p>
            <p className="text-sm text-muted-foreground">Enrolled Students</p>
          </div>
          
          <div className="p-4 rounded-lg border bg-card text-center">
            <BookOpen className="h-6 w-6 mx-auto mb-2 text-primary" />
            <p className="text-2xl font-bold">{stats.totalTopics}</p>
            <p className="text-sm text-muted-foreground">Topics</p>
          </div>
          
          <div className="p-4 rounded-lg border bg-card text-center">
            <Target className="h-6 w-6 mx-auto mb-2 text-primary" />
            <p className="text-2xl font-bold">{stats.totalQuestions}</p>
            <p className="text-sm text-muted-foreground">Questions</p>
          </div>
          
          <div className="p-4 rounded-lg border bg-card text-center">
            <TrendingUp className="h-6 w-6 mx-auto mb-2 text-primary" />
            <p className="text-2xl font-bold">{stats.activeStudentsThisWeek}</p>
            <p className="text-sm text-muted-foreground">Active This Week</p>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4 mt-4">
          <div className="p-4 rounded-lg border bg-card">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">Total Attempts</span>
              <span className="text-lg font-bold">{stats.totalAttempts}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Completed</span>
              <span className="text-sm font-medium">
                {stats.completedAttempts} ({stats.totalAttempts > 0 
                  ? Math.round((stats.completedAttempts / stats.totalAttempts) * 100) 
                  : 0}%)
              </span>
            </div>
          </div>

          <div className="p-4 rounded-lg border bg-card">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">Avg. Confidence</span>
            </div>
            {stats.avgConfidence !== null ? (
              <div className="flex items-center gap-2">
                <StarRating rating={stats.avgConfidence} size="sm" />
                <span className="text-sm text-muted-foreground">
                  ({stats.avgConfidence.toFixed(1)}/5)
                </span>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No data yet</p>
            )}
          </div>

          <div className="p-4 rounded-lg border bg-card">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">Avg. Duration</span>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </div>
            {stats.avgDuration !== null ? (
              <p className="text-lg font-bold">{formatDuration(stats.avgDuration)}</p>
            ) : (
              <p className="text-sm text-muted-foreground">No data yet</p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
