import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Loader2, Crown, GraduationCap, UserX } from "lucide-react";

interface CourseUserStatusDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
  userId: string;
  userName: string;
  onUpdate: () => void;
}

type UserStatus = "student" | "creator" | "course_admin" | "none";

export function CourseUserStatusDialog({
  open,
  onOpenChange,
  courseId,
  userId,
  userName,
  onUpdate,
}: CourseUserStatusDialogProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [currentStatus, setCurrentStatus] = useState<UserStatus>("none");
  const [selectedStatus, setSelectedStatus] = useState<UserStatus>("none");
  const [courseName, setCourseName] = useState("");

  useEffect(() => {
    if (open && userId && courseId) {
      loadData();
    }
  }, [open, userId, courseId]);

  const loadData = async () => {
    setLoading(true);
    try {
      // Load course info
      const { data: courseData } = await supabase
        .from("courses")
        .select("title")
        .eq("id", courseId)
        .single();

      setCourseName(courseData?.title || "");

      // Load user's course membership
      const { data: membershipData } = await supabase
        .from("course_members")
        .select("role")
        .eq("user_id", userId)
        .eq("course_id", courseId)
        .maybeSingle();

      let status: UserStatus = "none";
      if (membershipData) {
        status = membershipData.role as UserStatus;
      }

      setCurrentStatus(status);
      setSelectedStatus(status);
    } catch (error) {
      console.error("Error loading user status:", error);
      toast.error("Failed to load user status");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (selectedStatus === currentStatus) {
      onOpenChange(false);
      return;
    }

    setSaving(true);
    try {
      // Remove existing membership if changing
      if (currentStatus !== "none") {
        await supabase
          .from("course_members")
          .delete()
          .eq("user_id", userId)
          .eq("course_id", courseId);
      }

      // Add new role if not "none"
      if (selectedStatus !== "none") {
        await supabase.from("course_members").insert({
          user_id: userId,
          course_id: courseId,
          role: selectedStatus,
        });
      }

      toast.success("User role updated");
      onUpdate();
      onOpenChange(false);
    } catch (error) {
      console.error("Error saving user role:", error);
      toast.error("Failed to save user role");
    } finally {
      setSaving(false);
    }
  };

  const getStatusBadge = (status: UserStatus) => {
    switch (status) {
      case "student":
        return (
          <Badge variant="outline" className="text-xs">
            <GraduationCap className="h-3 w-3 mr-1" />
            Student
          </Badge>
        );
      case "creator":
        return (
          <Badge variant="secondary" className="text-xs">
            <Crown className="h-3 w-3 mr-1" />
            Creator
          </Badge>
        );
      case "course_admin":
        return (
          <Badge variant="default" className="text-xs">
            <Crown className="h-3 w-3 mr-1" />
            Course Admin
          </Badge>
        );
      default:
        return (
          <Badge variant="destructive" className="text-xs">
            <UserX className="h-3 w-3 mr-1" />
            Not in Course
          </Badge>
        );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Manage User Status</DialogTitle>
          <DialogDescription>
            Adjust status for <span className="font-medium">{userName}</span> in{" "}
            <span className="font-medium">{courseName}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <Label className="text-muted-foreground">Current Status</Label>
                <div>{getStatusBadge(currentStatus)}</div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="status-select">New Status</Label>
                <Select value={selectedStatus} onValueChange={(v) => setSelectedStatus(v as UserStatus)}>
                  <SelectTrigger id="status-select">
                    <SelectValue placeholder="Select status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="student">
                      <div className="flex items-center gap-2">
                        <GraduationCap className="h-4 w-4" />
                        Student
                      </div>
                    </SelectItem>
                    <SelectItem value="creator">
                      <div className="flex items-center gap-2">
                        <Crown className="h-4 w-4" />
                        Creator
                      </div>
                    </SelectItem>
                    <SelectItem value="course_admin">
                      <div className="flex items-center gap-2">
                        <Crown className="h-4 w-4" />
                        Course Admin
                      </div>
                    </SelectItem>
                    <SelectItem value="none">
                      <div className="flex items-center gap-2">
                        <UserX className="h-4 w-4" />
                        Remove from Course
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving || selectedStatus === currentStatus}>
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
