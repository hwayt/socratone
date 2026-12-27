import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/fetchAllPages";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp, Clock, Target, Award } from "lucide-react";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { format, subDays } from "date-fns";

interface AttemptData {
  id: string;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  question_id: string;
  questions: {
    title: string;
    topic_id: string;
    topics: {
      name: string;
    };
  };
  ratings: Array<{
    confidence: number;
    difficulty: number;
    question_quality: number;
  }>;
}

interface CourseStatisticsProps {
  courseId: string;
}

export const CourseStatistics = ({ courseId }: CourseStatisticsProps) => {
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState<AttemptData[]>([]);
  const [stats, setStats] = useState({
    totalAttempts: 0,
    avgDuration: 0,
    avgConfidence: 0,
    topicsAttempted: 0,
  });

  useEffect(() => {
    loadStatistics();
  }, [courseId]);

  const loadStatistics = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // First get topic IDs for this course
      const { data: courseTopics } = await supabase
        .from("topics")
        .select("id")
        .eq("course_id", courseId);

      const topicIds = courseTopics?.map(t => t.id) || [];

      if (topicIds.length === 0) {
        setLoading(false);
        return;
      }

      // Load completed attempts with related data, filtered by course topics.
      // Paged: a single select stops at 1,000 rows.
      const attemptsData = await fetchAllPages((from, to) => supabase
        .from("attempts")
        .select(`
          id,
          started_at,
          ended_at,
          duration_seconds,
          question_id,
          questions!inner (
            title,
            topic_id,
            topics!inner (
              name,
              course_id
            )
          ),
          ratings (
            confidence,
            difficulty,
            question_quality
          )
        `)
        .eq("user_id", user.id)
        .eq("questions.topics.course_id", courseId)
        .not("ended_at", "is", null)
        .order("started_at", { ascending: false })
        .order("id")
        .range(from, to));

      // ratings.attempt_id is one-to-one, so PostgREST embeds a single object (not an array).
      // Normalise to an array so the code below works for either shape.
      const typedData = ((attemptsData || []) as any[]).map((a) => ({
        ...a,
        ratings: Array.isArray(a.ratings) ? a.ratings : a.ratings ? [a.ratings] : [],
      })) as AttemptData[];
      setAttempts(typedData || []);

      // Calculate statistics
      const totalAttempts = typedData?.length || 0;
      
      // Cap duration at 2 hours (7200 seconds) to exclude unrealistic values
      // This happens when users resume old attempts after days/weeks
      const MAX_REASONABLE_DURATION = 7200;
      const reasonableDurations = typedData?.filter(a => 
        a.duration_seconds && a.duration_seconds > 0 && a.duration_seconds <= MAX_REASONABLE_DURATION
      ) || [];
      const avgDuration = reasonableDurations.length > 0
        ? reasonableDurations.reduce((sum, a) => sum + a.duration_seconds, 0) / reasonableDurations.length
        : 0;

      const attemptsWithRatings = typedData?.filter(a => a.ratings && a.ratings.length > 0) || [];
      const avgConfidence = attemptsWithRatings.length > 0
        ? attemptsWithRatings.reduce((sum, a) => sum + (a.ratings[0]?.confidence || 0), 0) / attemptsWithRatings.length
        : 0;

      const uniqueTopics = new Set(typedData?.map(a => a.questions?.topic_id).filter(Boolean));

      setStats({
        totalAttempts,
        avgDuration: Math.round(avgDuration / 60),
        avgConfidence: Math.round(avgConfidence * 10) / 10,
        topicsAttempted: uniqueTopics.size,
      });
    } catch (error) {
      console.error("Error loading statistics:", error);
    } finally {
      setLoading(false);
    }
  };

  const getConfidenceOverTime = () => {
    return attempts
      .filter(a => a.ratings && a.ratings.length > 0)
      .slice(0, 20)
      .reverse()
      .map((attempt, index) => ({
        attempt: index + 1,
        confidence: attempt.ratings[0]?.confidence || 0,
        difficulty: attempt.ratings[0]?.difficulty || 0,
      }));
  };

  const getTopicDistribution = () => {
    const topicCounts = attempts.reduce((acc, attempt) => {
      const topicName = attempt.questions?.topics?.name || "Unknown";
      acc[topicName] = (acc[topicName] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return Object.entries(topicCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  };

  const getRecentActivity = () => {
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const date = subDays(new Date(), 6 - i);
      return {
        date: format(date, "MMM dd"),
        attempts: 0,
      };
    });

    attempts.forEach(attempt => {
      const attemptDate = format(new Date(attempt.started_at), "MMM dd");
      const dayData = last7Days.find(d => d.date === attemptDate);
      if (dayData) {
        dayData.attempts++;
      }
    });

    return last7Days;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-muted-foreground">Loading your progress...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Attempts</CardTitle>
            <Target className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalAttempts}</div>
            <p className="text-xs text-muted-foreground">Questions practiced</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Avg Duration</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.avgDuration} min</div>
            <p className="text-xs text-muted-foreground">Per question</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Avg Confidence</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.avgConfidence}/5</div>
            <p className="text-xs text-muted-foreground">Self-reported rating</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Topics Covered</CardTitle>
            <Award className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.topicsAttempted}</div>
            <p className="text-xs text-muted-foreground">Different topics</p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Confidence Over Time */}
        <Card>
          <CardHeader>
            <CardTitle>Confidence & Difficulty Trends</CardTitle>
            <CardDescription>Your last 20 attempts</CardDescription>
          </CardHeader>
          <CardContent>
            {getConfidenceOverTime().length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={getConfidenceOverTime()}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="attempt" />
                  <YAxis domain={[0, 5]} />
                  <Tooltip />
                  <Legend />
                  <Line 
                    type="monotone" 
                    dataKey="confidence" 
                    stroke="hsl(var(--primary))" 
                    strokeWidth={2}
                    name="Confidence"
                  />
                  <Line 
                    type="monotone" 
                    dataKey="difficulty" 
                    stroke="hsl(var(--destructive))" 
                    strokeWidth={2}
                    name="Difficulty"
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                No rating data available yet. Complete some questions and rate them!
              </div>
            )}
          </CardContent>
        </Card>

        {/* Topic Distribution */}
        <Card>
          <CardHeader>
            <CardTitle>Practice by Topic</CardTitle>
            <CardDescription>Your focus areas</CardDescription>
          </CardHeader>
          <CardContent>
            {getTopicDistribution().length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={getTopicDistribution()}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" angle={-45} textAnchor="end" height={100} />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="count" fill="hsl(var(--primary))" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                No attempts yet. Start practicing to see your progress!
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Activity</CardTitle>
          <CardDescription>Last 7 days</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={getRecentActivity()}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="attempts" fill="hsl(var(--primary))" name="Attempts" />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Recent Attempts List */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Attempts</CardTitle>
          <CardDescription>Your most recent practice sessions</CardDescription>
        </CardHeader>
        <CardContent>
          {attempts.length > 0 ? (
            <div className="space-y-3">
              {attempts.slice(0, 10).map((attempt) => (
                <div key={attempt.id} className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex-1 min-w-0">
                    <h4 className="font-medium truncate">{attempt.questions?.title || "Unknown Question"}</h4>
                    <p className="text-sm text-muted-foreground">
                      {attempt.questions?.topics?.name || "Unknown Topic"} • {format(new Date(attempt.started_at), "MMM dd, yyyy")}
                    </p>
                  </div>
                  <div className="text-right ml-4">
                    <p className="text-sm font-medium">
                      {attempt.duration_seconds ? `${Math.round(attempt.duration_seconds / 60)} min` : "N/A"}
                    </p>
                    {attempt.ratings && attempt.ratings.length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        Confidence: {attempt.ratings[0].confidence}/5
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              No attempts yet. Start practicing to see your history!
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};