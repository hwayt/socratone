import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Users, Search, UserMinus, Mail } from "lucide-react";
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

interface Enrollment {
  id: string;
  user_id: string;
  enrolled_at: string;
  status: string;
  profiles: {
    name: string;
    email: string;
  };
  attemptCount?: number;
}

interface EnrolledStudentsProps {
  courseId: string;
}

export const EnrolledStudents = ({ courseId }: EnrolledStudentsProps) => {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    loadEnrollments();
  }, [courseId]);

  const loadEnrollments = async () => {
    try {
      const { data, error } = await supabase
        .from("course_enrollments")
        .select(`
          id,
          user_id,
          enrolled_at,
          status,
          profiles:user_id (name, email)
        `)
        .eq("course_id", courseId)
        .order("enrolled_at", { ascending: false });

      if (error) throw error;

      // Get attempt counts for each student
      const topicsResult = await supabase
        .from("topics")
        .select("id")
        .eq("course_id", courseId);

      const topicIds = topicsResult.data?.map(t => t.id) || [];

      const enrollmentsWithStats = await Promise.all(
        ((data || []) as unknown as Enrollment[]).map(async (enrollment) => {
          if (topicIds.length === 0) {
            return { ...enrollment, attemptCount: 0 };
          }

          const questionsResult = await supabase
            .from("questions")
            .select("id")
            .in("topic_id", topicIds)
            .eq("status", "approved");

          const questionIds = questionsResult.data?.map(q => q.id) || [];

          if (questionIds.length === 0) {
            return { ...enrollment, attemptCount: 0 };
          }

          const { count } = await supabase
            .from("attempts")
            .select("*", { count: "exact", head: true })
            .eq("user_id", enrollment.user_id)
            .in("question_id", questionIds)
            .not("ended_at", "is", null);

          return { ...enrollment, attemptCount: count || 0 };
        })
      );

      setEnrollments(enrollmentsWithStats);
    } catch (error) {
      console.error("Error loading enrollments:", error);
      toast.error("Failed to load enrolled students");
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveStudent = async (enrollmentId: string) => {
    try {
      const { error } = await supabase
        .from("course_enrollments")
        .delete()
        .eq("id", enrollmentId);

      if (error) throw error;

      toast.success("Student removed from course");
      loadEnrollments();
    } catch (error) {
      console.error("Error removing student:", error);
      toast.error("Failed to remove student");
    }
  };

  const filteredEnrollments = enrollments.filter((enrollment) => {
    const search = searchQuery.toLowerCase();
    return (
      enrollment.profiles?.name?.toLowerCase().includes(search) ||
      enrollment.profiles?.email?.toLowerCase().includes(search)
    );
  });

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
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            <CardTitle>Enrolled Students</CardTitle>
          </div>
          <Badge variant="secondary">{enrollments.length} students</Badge>
        </div>
        <CardDescription>
          Students currently enrolled in this course
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {enrollments.length > 0 && (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        )}

        {enrollments.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No students enrolled yet.</p>
          </div>
        ) : filteredEnrollments.length === 0 ? (
          <p className="text-center py-4 text-muted-foreground">
            No students match your search.
          </p>
        ) : (
          <div className="space-y-2">
            {filteredEnrollments.map((enrollment) => (
              <div
                key={enrollment.id}
                className="flex items-center justify-between p-3 rounded-lg border bg-card"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                    <span className="text-sm font-medium">
                      {enrollment.profiles?.name?.charAt(0)?.toUpperCase() || "?"}
                    </span>
                  </div>
                  <div>
                    <p className="font-medium">{enrollment.profiles?.name || "Unknown"}</p>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Mail className="h-3 w-3" />
                      {enrollment.profiles?.email}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right text-sm">
                    <p className="font-medium">{enrollment.attemptCount} attempts</p>
                    <p className="text-muted-foreground">
                      Joined {new Date(enrollment.enrolled_at).toLocaleDateString()}
                    </p>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="ghost" size="icon" className="text-destructive">
                        <UserMinus className="h-4 w-4" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Remove Student</AlertDialogTitle>
                        <AlertDialogDescription>
                          Are you sure you want to remove {enrollment.profiles?.name} from this course?
                          They will need to re-enroll to access the content again.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => handleRemoveStudent(enrollment.id)}
                          className="bg-destructive text-destructive-foreground"
                        >
                          Remove
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
