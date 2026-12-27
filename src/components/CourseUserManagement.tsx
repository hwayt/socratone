import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Users, Search, Crown, Pencil, CreditCard, AlertCircle, CheckCircle } from "lucide-react";
import { CourseUserStatusDialog } from "@/components/CourseUserStatusDialog";

interface CourseUser {
  id: string;
  user_id: string;
  name: string;
  email: string;
  role: string; // profile role (student/creator/admin)
  enrolled_at: string | null;
  course_role: string | null; // course_members role (course_admin/creator/student)
  is_member: boolean;
  attemptCount: number;
  lastActivity: string | null;
  subscription: {
    status: string;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
  } | null;
}

interface CourseUserManagementProps {
  courseId: string;
}

export const CourseUserManagement = ({ courseId }: CourseUserManagementProps) => {
  const [users, setUsers] = useState<CourseUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [courseManagementDialog, setCourseManagementDialog] = useState<{
    open: boolean;
    userId: string;
    userName: string;
  }>({ open: false, userId: "", userName: "" });

  useEffect(() => {
    loadUsers();
  }, [courseId]);

  const loadUsers = async () => {
    try {
      // Get course topics
      const { data: topicsData } = await supabase
        .from("topics")
        .select("id")
        .eq("course_id", courseId);

      const topicIds = topicsData?.map((t) => t.id) || [];

      // Get approved questions for this course
      let questionIds: string[] = [];
      if (topicIds.length > 0) {
        const { data: questionsData } = await supabase
          .from("questions")
          .select("id")
          .in("topic_id", topicIds)
          .eq("status", "approved");
        questionIds = questionsData?.map((q) => q.id) || [];
      }

      // Get enrollments
      const { data: enrollmentsData } = await supabase
        .from("course_enrollments")
        .select(`
          id,
          user_id,
          enrolled_at,
          status,
          profiles:user_id (id, name, email, role)
        `)
        .eq("course_id", courseId)
        .eq("status", "active");

      // Get course members
      const { data: membersData } = await supabase
        .from("course_members")
        .select(`
          id,
          user_id,
          role,
          created_at,
          profiles:user_id (id, name, email, role)
        `)
        .eq("course_id", courseId);

      // Combine into a map by user_id
      const userMap = new Map<string, CourseUser>();

      // Get subscriptions for this course
      const { data: subscriptionsData } = await supabase
        .from("user_subscriptions")
        .select("user_id, status, current_period_end, cancel_at_period_end")
        .eq("course_id", courseId);

      const subscriptionMap = new Map<string, CourseUser['subscription']>();
      (subscriptionsData || []).forEach((sub: any) => {
        subscriptionMap.set(sub.user_id, {
          status: sub.status,
          current_period_end: sub.current_period_end,
          cancel_at_period_end: sub.cancel_at_period_end || false,
        });
      });

      // Add members first
      (membersData || []).forEach((member: any) => {
        if (member.profiles) {
          userMap.set(member.user_id, {
            id: member.profiles.id,
            user_id: member.user_id,
            name: member.profiles.name || "Unknown",
            email: member.profiles.email || "N/A",
            role: member.profiles.role,
            enrolled_at: member.created_at,
            course_role: member.role,
            is_member: true,
            attemptCount: 0,
            lastActivity: null,
            subscription: subscriptionMap.get(member.user_id) || null,
          });
        }
      });

      // Add enrollments (if not already a member)
      (enrollmentsData || []).forEach((enrollment: any) => {
        if (enrollment.profiles && !userMap.has(enrollment.user_id)) {
          userMap.set(enrollment.user_id, {
            id: enrollment.profiles.id,
            user_id: enrollment.user_id,
            name: enrollment.profiles.name || "Unknown",
            email: enrollment.profiles.email || "N/A",
            role: enrollment.profiles.role,
            enrolled_at: enrollment.enrolled_at,
            course_role: null,
            is_member: false,
            attemptCount: 0,
            lastActivity: null,
            subscription: subscriptionMap.get(enrollment.user_id) || null,
          });
        }
      });

      // Get attempt stats for each user
      if (questionIds.length > 0) {
        const userIds = Array.from(userMap.keys());
        
        if (userIds.length > 0) {
          const { data: attemptsData } = await supabase
            .from("attempts")
            .select("user_id, started_at")
            .in("user_id", userIds)
            .in("question_id", questionIds)
            .not("ended_at", "is", null);

          // Aggregate attempt counts and last activity
          const attemptStats = new Map<string, { count: number; lastActivity: string | null }>();
          (attemptsData || []).forEach((attempt: any) => {
            const stats = attemptStats.get(attempt.user_id) || { count: 0, lastActivity: null };
            stats.count++;
            if (!stats.lastActivity || new Date(attempt.started_at) > new Date(stats.lastActivity)) {
              stats.lastActivity = attempt.started_at;
            }
            attemptStats.set(attempt.user_id, stats);
          });

          // Update users with stats
          userMap.forEach((user, userId) => {
            const stats = attemptStats.get(userId);
            if (stats) {
              user.attemptCount = stats.count;
              user.lastActivity = stats.lastActivity;
            }
          });
        }
      }

      setUsers(Array.from(userMap.values()));
    } catch (error) {
      console.error("Error loading users:", error);
      toast.error("Failed to load users");
    } finally {
      setLoading(false);
    }
  };

  const filteredUsers = users.filter((user) => {
    const search = searchQuery.toLowerCase();
    return (
      user.name?.toLowerCase().includes(search) ||
      user.email?.toLowerCase().includes(search)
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
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" />
              <CardTitle>Course Users</CardTitle>
            </div>
            <Badge variant="secondary">{users.length} users</Badge>
          </div>
          <CardDescription>
            Manage students and members enrolled in this course
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {users.length > 0 && (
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

          {users.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No users in this course yet.</p>
            </div>
          ) : filteredUsers.length === 0 ? (
            <p className="text-center py-4 text-muted-foreground">
              No users match your search.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Subscription</TableHead>
                  <TableHead>Attempts</TableHead>
                  <TableHead>Last Activity</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.map((user) => (
                  <TableRow key={user.user_id}>
                    <TableCell className="font-medium">{user.name}</TableCell>
                    <TableCell>{user.email}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        {user.is_member ? (
                          <Badge variant="default" className="text-xs">
                            {user.course_role === "course_admin" && (
                              <Crown className="h-3 w-3 mr-1" />
                            )}
                            {user.course_role || "member"}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-xs">
                            enrolled
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {user.subscription ? (
                        <div className="flex flex-col gap-1">
                          <Badge 
                            variant={user.subscription.status === 'active' ? 'default' : 'secondary'}
                            className={`text-xs ${user.subscription.status === 'active' ? 'bg-green-600' : ''}`}
                          >
                            {user.subscription.status === 'active' ? (
                              <CheckCircle className="h-3 w-3 mr-1" />
                            ) : (
                              <AlertCircle className="h-3 w-3 mr-1" />
                            )}
                            {user.subscription.status}
                          </Badge>
                          {user.subscription.current_period_end && (
                            <span className="text-xs text-muted-foreground">
                              {user.subscription.cancel_at_period_end ? 'Expires' : 'Renews'}: {new Date(user.subscription.current_period_end).toLocaleDateString('en-GB')}
                            </span>
                          )}
                        </div>
                      ) : (
                        <Badge variant="outline" className="text-xs text-muted-foreground">
                          <CreditCard className="h-3 w-3 mr-1" />
                          No subscription
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{user.attemptCount}</Badge>
                    </TableCell>
                    <TableCell>
                      {user.lastActivity
                        ? new Date(user.lastActivity).toLocaleDateString()
                        : "Never"}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() =>
                          setCourseManagementDialog({
                            open: true,
                            userId: user.user_id,
                            userName: user.name,
                          })
                        }
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <CourseUserStatusDialog
        open={courseManagementDialog.open}
        onOpenChange={(open) =>
          setCourseManagementDialog((prev) => ({ ...prev, open }))
        }
        courseId={courseId}
        userId={courseManagementDialog.userId}
        userName={courseManagementDialog.userName}
        onUpdate={loadUsers}
      />
    </>
  );
};
