import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Loader2, Crown, GraduationCap } from "lucide-react";

interface Course {
  id: string;
  title: string;
}

interface UserCourseManagementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  userName: string;
  onUpdate: () => void;
}

interface CourseEnrollment {
  courseId: string;
  isEnrolled: boolean;
  isMember: boolean;
  memberRole?: string;
}

export function UserCourseManagementDialog({
  open,
  onOpenChange,
  userId,
  userName,
  onUpdate,
}: UserCourseManagementDialogProps) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Map<string, CourseEnrollment>>(new Map());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [initialEnrollments, setInitialEnrollments] = useState<Map<string, CourseEnrollment>>(new Map());

  useEffect(() => {
    if (open && userId) {
      loadData();
    }
  }, [open, userId]);

  const loadData = async () => {
    setLoading(true);
    try {
      // Load all courses
      const { data: coursesData, error: coursesError } = await supabase
        .from("courses")
        .select("id, title")
        .order("title");

      if (coursesError) throw coursesError;
      setCourses(coursesData || []);

      // Load user's current enrollments
      const { data: enrollmentsData, error: enrollmentsError } = await supabase
        .from("course_enrollments")
        .select("course_id")
        .eq("user_id", userId)
        .eq("status", "active");

      if (enrollmentsError) throw enrollmentsError;

      // Load user's course memberships
      const { data: membershipsData, error: membershipsError } = await supabase
        .from("course_members")
        .select("course_id, role")
        .eq("user_id", userId);

      if (membershipsError) throw membershipsError;

      // Build enrollment map
      const enrollmentMap = new Map<string, CourseEnrollment>();
      
      coursesData?.forEach((course) => {
        const enrollment = enrollmentsData?.find((e) => e.course_id === course.id);
        const membership = membershipsData?.find((m) => m.course_id === course.id);
        
        enrollmentMap.set(course.id, {
          courseId: course.id,
          isEnrolled: !!enrollment,
          isMember: !!membership,
          memberRole: membership?.role,
        });
      });

      setEnrollments(enrollmentMap);
      setInitialEnrollments(new Map(enrollmentMap));
    } catch (error) {
      console.error("Error loading course data:", error);
      toast.error("Failed to load course data");
    } finally {
      setLoading(false);
    }
  };

  const toggleEnrollment = (courseId: string) => {
    setEnrollments((prev) => {
      const newMap = new Map(prev);
      const current = newMap.get(courseId);
      if (current) {
        newMap.set(courseId, {
          ...current,
          isEnrolled: !current.isEnrolled,
        });
      }
      return newMap;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const toEnroll: string[] = [];
      const toUnenroll: string[] = [];

      enrollments.forEach((enrollment, courseId) => {
        const initial = initialEnrollments.get(courseId);
        if (!initial) return;

        // Only modify enrollments, not memberships
        if (enrollment.isEnrolled && !initial.isEnrolled) {
          toEnroll.push(courseId);
        } else if (!enrollment.isEnrolled && initial.isEnrolled) {
          toUnenroll.push(courseId);
        }
      });

      // Process enrollments
      for (const courseId of toEnroll) {
        const { error } = await supabase.from("course_enrollments").insert({
          user_id: userId,
          course_id: courseId,
          status: "active",
        });
        if (error) throw error;
      }

      // Process unenrollments (update status to inactive)
      for (const courseId of toUnenroll) {
        const { error } = await supabase
          .from("course_enrollments")
          .update({ status: "cancelled" })
          .eq("user_id", userId)
          .eq("course_id", courseId);
        if (error) throw error;
      }

      toast.success("Course enrollments updated");
      onUpdate();
      onOpenChange(false);
    } catch (error) {
      console.error("Error saving enrollments:", error);
      toast.error("Failed to save enrollments");
    } finally {
      setSaving(false);
    }
  };

  const hasChanges = () => {
    let changed = false;
    enrollments.forEach((enrollment, courseId) => {
      const initial = initialEnrollments.get(courseId);
      if (initial && enrollment.isEnrolled !== initial.isEnrolled) {
        changed = true;
      }
    });
    return changed;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Manage Course Enrollments</DialogTitle>
          <DialogDescription>
            Adjust course enrollments for <span className="font-medium">{userName}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto py-4">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : courses.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">No courses available</p>
          ) : (
            <div className="space-y-3">
              {courses.map((course) => {
                const enrollment = enrollments.get(course.id);
                const isMember = enrollment?.isMember;
                const isEnrolled = enrollment?.isEnrolled;
                const memberRole = enrollment?.memberRole;

                return (
                  <div
                    key={course.id}
                    className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Checkbox
                        id={course.id}
                        checked={isEnrolled || isMember}
                        onCheckedChange={() => {
                          if (!isMember) {
                            toggleEnrollment(course.id);
                          }
                        }}
                        disabled={isMember}
                      />
                      <Label
                        htmlFor={course.id}
                        className={`cursor-pointer ${isMember ? "text-muted-foreground" : ""}`}
                      >
                        {course.title}
                      </Label>
                    </div>
                    <div className="flex items-center gap-2">
                      {isMember ? (
                        <Badge variant="default" className="text-xs">
                          <Crown className="h-3 w-3 mr-1" />
                          {memberRole}
                        </Badge>
                      ) : isEnrolled ? (
                        <Badge variant="outline" className="text-xs">
                          <GraduationCap className="h-3 w-3 mr-1" />
                          Enrolled
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving || !hasChanges()}>
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
