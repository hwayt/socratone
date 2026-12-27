import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/fetchAllPages";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { BarChart3, Check, X } from "lucide-react";
import { StarRating } from "@/components/StarRating";
import { sinceToIso } from "@/components/AnalyticsSinceFilter";

interface UserAnalytics {
  user_id: string;
  user_name: string;
  user_email: string;
  total_attempts: number;
  unique_questions: number;
  questions_reviewed: number;
  total_time_seconds: number;
  avg_difficulty: number | null;
  avg_quality: number | null;
  avg_confidence: number | null;
  last_activity: string | null;
}

interface UserAttemptDetail {
  id: string;
  question_id: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  transcript: string | null;
  questions: {
    title: string;
    topics: { name: string };
  };
  ratings: {
    difficulty: number | null;
    question_quality: number | null;
    confidence: number | null;
  }[];
}

interface CourseUserAnalyticsProps {
  courseId: string;
  // yyyy-mm-dd; only attempts started on or after this day (local time) are counted
  since?: string;
}

export const CourseUserAnalytics = ({ courseId, since }: CourseUserAnalyticsProps) => {
  const [userAnalytics, setUserAnalytics] = useState<UserAnalytics[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState<UserAnalytics | null>(null);
  const [userAttemptDetails, setUserAttemptDetails] = useState<UserAttemptDetail[]>([]);

  useEffect(() => {
    loadUserAnalytics();
  }, [courseId, since]);

  const loadUserAnalytics = async () => {
    try {
      // All attempts at approved questions in this course, with ratings joined in.
      // Paged: a single select stops at 1,000 rows.
      const attemptsData = await fetchAllPages((from, to) => supabase
        .from("attempts")
        .select(`
          id,
          user_id,
          question_id,
          duration_seconds,
          started_at,
          profiles!attempts_user_id_fkey(name, email),
          questions!attempts_question_id_fkey!inner(status, topics!inner(course_id)),
          ratings(attempt_id, difficulty, question_quality, confidence)
        `)
        .eq("questions.status", "approved")
        .eq("questions.topics.course_id", courseId)
        .gte("started_at", sinceToIso(since) ?? "1970-01-01T00:00:00.000Z")
        .order("started_at", { ascending: false })
        .order("id")
        .range(from, to));

      if (!attemptsData || attemptsData.length === 0) {
        setUserAnalytics([]);
        setLoading(false);
        return;
      }

      const ratingsData = attemptsData.flatMap((a: any) =>
        Array.isArray(a.ratings) ? a.ratings : a.ratings ? [a.ratings] : []
      );

      
      const ratingsMap = new Map();
      (ratingsData || []).forEach((rating: any) => {
        ratingsMap.set(rating.attempt_id, rating);
      });

      // Aggregate data by user
      const userMap = new Map<string, any>();

      attemptsData.forEach((attempt: any) => {
        if (!userMap.has(attempt.user_id)) {
          userMap.set(attempt.user_id, {
            user_id: attempt.user_id,
            user_name: attempt.profiles?.name || "Unknown",
            user_email: attempt.profiles?.email || "N/A",
            total_attempts: 0,
            unique_questions: new Set(),
            questions_with_reviews: new Set(),
            total_time_seconds: 0,
            ratings: {
              difficulty: [],
              quality: [],
              confidence: [],
            },
            last_activity: attempt.started_at,
          });
        }

        const userData = userMap.get(attempt.user_id);
        userData.total_attempts += 1;
        userData.unique_questions.add(attempt.question_id);
        // Cap each attempt's duration at 30 minutes (1800 seconds)
        const cappedDuration = Math.min(attempt.duration_seconds || 0, 1800);
        userData.total_time_seconds += cappedDuration;

        const rating = ratingsMap.get(attempt.id);
        if (rating) {
          if (rating.difficulty || rating.question_quality || rating.confidence) {
            userData.questions_with_reviews.add(attempt.question_id);
          }
          if (rating.difficulty) userData.ratings.difficulty.push(rating.difficulty);
          if (rating.question_quality) userData.ratings.quality.push(rating.question_quality);
          if (rating.confidence) userData.ratings.confidence.push(rating.confidence);
        }

        if (
          !userData.last_activity ||
          new Date(attempt.started_at) > new Date(userData.last_activity)
        ) {
          userData.last_activity = attempt.started_at;
        }
      });

      // Convert to array and calculate averages
      const analyticsArray: UserAnalytics[] = Array.from(userMap.values()).map((user) => ({
        user_id: user.user_id,
        user_name: user.user_name,
        user_email: user.user_email,
        total_attempts: user.total_attempts,
        unique_questions: user.unique_questions.size,
        questions_reviewed: user.questions_with_reviews.size,
        total_time_seconds: user.total_time_seconds,
        avg_difficulty:
          user.ratings.difficulty.length > 0
            ? user.ratings.difficulty.reduce((a: number, b: number) => a + b, 0) /
              user.ratings.difficulty.length
            : null,
        avg_quality:
          user.ratings.quality.length > 0
            ? user.ratings.quality.reduce((a: number, b: number) => a + b, 0) /
              user.ratings.quality.length
            : null,
        avg_confidence:
          user.ratings.confidence.length > 0
            ? user.ratings.confidence.reduce((a: number, b: number) => a + b, 0) /
              user.ratings.confidence.length
            : null,
        last_activity: user.last_activity,
      }));

      // Sort by total attempts descending
      analyticsArray.sort((a, b) => b.total_attempts - a.total_attempts);
      setUserAnalytics(analyticsArray);
    } catch (error) {
      console.error("Error loading user analytics:", error);
      toast.error("Failed to load user analytics");
    } finally {
      setLoading(false);
    }
  };

  const loadUserAttemptDetails = async (userId: string) => {
    try {
      // This user's attempts at approved questions in this course, with ratings joined in.
      // Paged: a single select stops at 1,000 rows.
      const attemptsData = await fetchAllPages((from, to) => supabase
        .from("attempts")
        .select(`
          id,
          question_id,
          started_at,
          ended_at,
          duration_seconds,
          transcript,
          questions!attempts_question_id_fkey!inner(title, status, topics!inner(name, course_id)),
          ratings(attempt_id, difficulty, question_quality, confidence)
        `)
        .eq("user_id", userId)
        .eq("questions.status", "approved")
        .eq("questions.topics.course_id", courseId)
        .gte("started_at", sinceToIso(since) ?? "1970-01-01T00:00:00.000Z")
        .order("started_at", { ascending: false })
        .order("id")
        .range(from, to));

      if (!attemptsData) {
        setUserAttemptDetails([]);
        return;
      }

      const ratingsData = attemptsData.flatMap((a: any) =>
        Array.isArray(a.ratings) ? a.ratings : a.ratings ? [a.ratings] : []
      );

      // Create a map of ratings by attempt_id
      const ratingsMap = new Map();
      if (ratingsData) {
        ratingsData.forEach((rating: any) => {
          ratingsMap.set(rating.attempt_id, rating);
        });
      }

      // Merge ratings into attempts
      const detailsWithRatings = attemptsData.map((attempt: any) => ({
        ...attempt,
        ratings: ratingsMap.has(attempt.id) ? [ratingsMap.get(attempt.id)] : [],
      }));

      setUserAttemptDetails(detailsWithRatings);
    } catch (error) {
      console.error("Error loading attempt details:", error);
      toast.error("Failed to load attempt details");
    }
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

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" />
            <CardTitle>User Analytics</CardTitle>
          </div>
          <CardDescription>
            View detailed analytics for each user's activity in this course
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* Summary Row */}
          {userAnalytics.length > 0 && (
            <div className="mb-6 p-4 bg-muted/50 rounded-lg border">
              <h3 className="font-semibold mb-3 text-sm">Summary</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                <div>
                  <p className="text-xs text-muted-foreground">Active Users</p>
                  <p className="text-lg font-bold">{userAnalytics.length}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Total Attempts</p>
                  <p className="text-lg font-bold">
                    {userAnalytics.reduce((sum, u) => sum + u.total_attempts, 0)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Total Time</p>
                  <p className="text-lg font-bold">
                    {Math.floor(
                      userAnalytics.reduce((sum, u) => sum + u.total_time_seconds, 0) / 3600
                    )}
                    h{" "}
                    {Math.floor(
                      (userAnalytics.reduce((sum, u) => sum + u.total_time_seconds, 0) % 3600) / 60
                    )}
                    m
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Avg Difficulty</p>
                  <p className="text-lg font-bold">
                    {(() => {
                      const validUsers = userAnalytics.filter((u) => u.avg_difficulty !== null);
                      return validUsers.length > 0
                        ? (
                            validUsers.reduce((sum, u) => sum + (u.avg_difficulty || 0), 0) /
                            validUsers.length
                          ).toFixed(1)
                        : "N/A";
                    })()}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Avg Quality</p>
                  <p className="text-lg font-bold">
                    {(() => {
                      const validUsers = userAnalytics.filter((u) => u.avg_quality !== null);
                      return validUsers.length > 0
                        ? (
                            validUsers.reduce((sum, u) => sum + (u.avg_quality || 0), 0) /
                            validUsers.length
                          ).toFixed(1)
                        : "N/A";
                    })()}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Avg Confidence</p>
                  <p className="text-lg font-bold">
                    {(() => {
                      const validUsers = userAnalytics.filter((u) => u.avg_confidence !== null);
                      return validUsers.length > 0
                        ? (
                            validUsers.reduce((sum, u) => sum + (u.avg_confidence || 0), 0) /
                            validUsers.length
                          ).toFixed(1)
                        : "N/A";
                    })()}
                  </p>
                </div>
              </div>
            </div>
          )}

          {userAnalytics.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <BarChart3 className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No user activity data available for this course.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Total Attempts</TableHead>
                  <TableHead>Unique Questions</TableHead>
                  <TableHead>Questions Reviewed</TableHead>
                  <TableHead>Total Time</TableHead>
                  <TableHead>Avg Difficulty</TableHead>
                  <TableHead>Avg Quality</TableHead>
                  <TableHead>Avg Confidence</TableHead>
                  <TableHead>Last Activity</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {userAnalytics.map((user) => (
                  <TableRow
                    key={user.user_id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => {
                      setSelectedUser(user);
                      loadUserAttemptDetails(user.user_id);
                    }}
                  >
                    <TableCell className="font-medium">{user.user_name}</TableCell>
                    <TableCell>{user.user_email}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{user.total_attempts}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{user.unique_questions}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="default">{user.questions_reviewed}</Badge>
                    </TableCell>
                    <TableCell>
                      {Math.floor(user.total_time_seconds / 60)}m {user.total_time_seconds % 60}s
                    </TableCell>
                    <TableCell>
                      {user.avg_difficulty !== null ? (
                        <Badge
                          variant={
                            user.avg_difficulty >= 4
                              ? "destructive"
                              : user.avg_difficulty >= 3
                              ? "default"
                              : "secondary"
                          }
                        >
                          {user.avg_difficulty.toFixed(1)}/5
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-sm">N/A</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {user.avg_quality !== null ? (
                        <Badge
                          variant={
                            user.avg_quality >= 4
                              ? "default"
                              : user.avg_quality >= 3
                              ? "secondary"
                              : "outline"
                          }
                        >
                          {user.avg_quality.toFixed(1)}/5
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-sm">N/A</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {user.avg_confidence !== null ? (
                        <Badge
                          variant={
                            user.avg_confidence >= 4
                              ? "default"
                              : user.avg_confidence >= 3
                              ? "secondary"
                              : "outline"
                          }
                        >
                          {user.avg_confidence.toFixed(1)}/5
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-sm">N/A</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {user.last_activity
                        ? new Date(user.last_activity).toLocaleDateString()
                        : "N/A"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* User Detail Sheet */}
      <Sheet open={!!selectedUser} onOpenChange={() => setSelectedUser(null)}>
        <SheetContent className="sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{selectedUser?.user_name}</SheetTitle>
            <SheetDescription>{selectedUser?.user_email}</SheetDescription>
          </SheetHeader>

          <div className="mt-6 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Total Attempts</p>
                <p className="text-xl font-bold">{selectedUser?.total_attempts}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Unique Questions</p>
                <p className="text-xl font-bold">{selectedUser?.unique_questions}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Time</p>
                <p className="text-xl font-bold">
                  {selectedUser &&
                    `${Math.floor(selectedUser.total_time_seconds / 60)}m ${
                      selectedUser.total_time_seconds % 60
                    }s`}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Questions Reviewed</p>
                <p className="text-xl font-bold">{selectedUser?.questions_reviewed}</p>
              </div>
            </div>

            <div className="border-t pt-4">
              <h4 className="font-medium mb-3">Recent Attempts</h4>
              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {userAttemptDetails.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No attempts found</p>
                ) : (
                  userAttemptDetails.map((attempt) => (
                    <div key={attempt.id} className="p-3 rounded-lg border bg-card">
                      <p className="font-medium text-sm">
                        {attempt.questions?.title || "Unknown Question"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {attempt.questions?.topics?.name || "Unknown Topic"}
                      </p>
                      <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                        <span>{new Date(attempt.started_at).toLocaleString()}</span>
                        {attempt.duration_seconds && (
                          <span>
                            {Math.floor(attempt.duration_seconds / 60)}m{" "}
                            {attempt.duration_seconds % 60}s
                          </span>
                        )}
                      </div>
                      {attempt.ratings && attempt.ratings.length > 0 && (
                        <div className="flex gap-4 mt-2">
                          {attempt.ratings[0].difficulty !== null && (
                            <div className="flex items-center gap-1">
                              <span className="text-xs text-muted-foreground">Diff:</span>
                              <StarRating rating={attempt.ratings[0].difficulty} readonly size="sm" />
                            </div>
                          )}
                          {attempt.ratings[0].confidence !== null && (
                            <div className="flex items-center gap-1">
                              <span className="text-xs text-muted-foreground">Conf:</span>
                              <StarRating rating={attempt.ratings[0].confidence} readonly size="sm" />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
};
