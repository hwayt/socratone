import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, Edit, Trash2, Users, BookOpen } from "lucide-react";

interface Course {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  is_active: boolean;
  is_public: boolean;
  is_archived?: boolean;
  access_type: string;
  created_at: string;
  enrollment_count?: number;
  topic_count?: number;
}

interface Topic {
  id: string;
  name: string;
  course_id: string | null;
}

export const AdminCourseManagement = () => {
  const [courses, setCourses] = useState<Course[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [formData, setFormData] = useState({
    title: "",
    slug: "",
    description: "",
    is_active: true,
    is_public: true,
    access_type: "free",
  });

  useEffect(() => {
    loadCourses();
    loadTopics();
  }, []);

  const loadCourses = async () => {
    try {
      const { data: coursesData, error } = await supabase
        .from("courses")
        .select("*")
        .order("title");

      if (error) throw error;

      // Get enrollment counts and topic counts
      const enrichedCourses = await Promise.all(
        (coursesData || []).map(async (course) => {
          const [enrollmentResult, topicResult] = await Promise.all([
            supabase
              .from("course_enrollments")
              .select("*", { count: "exact", head: true })
              .eq("course_id", course.id),
            supabase
              .from("topics")
              .select("*", { count: "exact", head: true })
              .eq("course_id", course.id),
          ]);

          return {
            ...course,
            enrollment_count: enrollmentResult.count || 0,
            topic_count: topicResult.count || 0,
          };
        })
      );

      setCourses(enrichedCourses);
    } catch (error) {
      console.error("Error loading courses:", error);
      toast.error("Failed to load courses");
    } finally {
      setLoading(false);
    }
  };

  const loadTopics = async () => {
    const { data } = await supabase
      .from("topics")
      .select("id, name, course_id")
      .order("name");
    setTopics(data || []);
  };

  const generateSlug = (title: string) => {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  };

  const handleSubmit = async () => {
    if (!formData.title.trim()) {
      toast.error("Title is required");
      return;
    }

    const slug = formData.slug || generateSlug(formData.title);

    try {
      if (editingCourse) {
        const { error } = await supabase
          .from("courses")
          .update({
            title: formData.title,
            slug,
            description: formData.description || null,
            is_active: formData.is_active,
            is_public: formData.is_public,
            access_type: formData.access_type,
          })
          .eq("id", editingCourse.id);

        if (error) throw error;
        toast.success("Course updated");
      } else {
        const { error } = await supabase.from("courses").insert({
          title: formData.title,
          slug,
          description: formData.description || null,
          is_active: formData.is_active,
          is_public: formData.is_public,
          access_type: formData.access_type,
        });

        if (error) throw error;
        toast.success("Course created");
      }

      setDialogOpen(false);
      resetForm();
      loadCourses();
    } catch (error: any) {
      console.error("Error saving course:", error);
      toast.error(error.message || "Failed to save course");
    }
  };

  const handleEdit = (course: Course) => {
    setEditingCourse(course);
    setFormData({
      title: course.title,
      slug: course.slug,
      description: course.description || "",
      is_active: course.is_active,
      is_public: course.is_public,
      access_type: course.access_type,
    });
    setDialogOpen(true);
  };

  const handleDelete = async (courseId: string) => {
    if (!confirm("Are you sure you want to delete this course? This will also remove all enrollments.")) {
      return;
    }

    try {
      // First unlink topics
      await supabase
        .from("topics")
        .update({ course_id: null })
        .eq("course_id", courseId);

      // Delete enrollments
      await supabase
        .from("course_enrollments")
        .delete()
        .eq("course_id", courseId);

      // Delete course
      const { error } = await supabase
        .from("courses")
        .delete()
        .eq("id", courseId);

      if (error) throw error;
      toast.success("Course deleted");
      loadCourses();
    } catch (error: any) {
      console.error("Error deleting course:", error);
      toast.error(error.message || "Failed to delete course");
    }
  };

  const handleToggleActive = async (course: Course) => {
    try {
      const { error } = await supabase
        .from("courses")
        .update({ is_active: !course.is_active })
        .eq("id", course.id);

      if (error) throw error;
      toast.success(course.is_active ? "Course deactivated" : "Course activated");
      loadCourses();
    } catch (error) {
      toast.error("Failed to update course");
    }
  };

  const handleToggleArchived = async (course: Course) => {
    try {
      const { error } = await supabase
        .from("courses")
        .update({ is_archived: !course.is_archived })
        .eq("id", course.id);

      if (error) throw error;
      toast.success(course.is_archived ? "Course unarchived" : "Course archived from public viewing");
      loadCourses();
    } catch (error) {
      toast.error("Failed to update course");
    }
  };

  const handleAssignTopic = async (topicId: string, courseId: string | null) => {
    try {
      const { error } = await supabase
        .from("topics")
        .update({ course_id: courseId === "none" ? null : courseId })
        .eq("id", topicId);

      if (error) throw error;
      toast.success("Topic assignment updated");
      loadTopics();
      loadCourses();
    } catch (error) {
      toast.error("Failed to assign topic");
    }
  };

  const resetForm = () => {
    setEditingCourse(null);
    setFormData({
      title: "",
      slug: "",
      description: "",
      is_active: true,
      is_public: true,
      access_type: "free",
    });
  };

  if (loading) {
    return <div className="text-center py-8">Loading courses...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Courses Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Courses</CardTitle>
            <CardDescription>Manage your course catalog</CardDescription>
          </div>
          <Dialog open={dialogOpen} onOpenChange={(open) => {
            setDialogOpen(open);
            if (!open) resetForm();
          }}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4 mr-2" />
                Add Course
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editingCourse ? "Edit Course" : "Create Course"}</DialogTitle>
                <DialogDescription>
                  {editingCourse ? "Update course details" : "Add a new course to your platform"}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div>
                  <Label htmlFor="title">Title</Label>
                  <Input
                    id="title"
                    value={formData.title}
                    onChange={(e) => {
                      setFormData({ 
                        ...formData, 
                        title: e.target.value,
                        slug: generateSlug(e.target.value)
                      });
                    }}
                    placeholder="e.g., Oxbridge Economics Prep"
                  />
                </div>
                <div>
                  <Label htmlFor="slug">URL Slug</Label>
                  <Input
                    id="slug"
                    value={formData.slug}
                    onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                    placeholder="e.g., oxbridge-economics-prep"
                  />
                </div>
                <div>
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Course description..."
                    rows={3}
                  />
                </div>
                <div>
                  <Label htmlFor="access_type">Access Type</Label>
                  <Select
                    value={formData.access_type}
                    onValueChange={(value) => setFormData({ ...formData, access_type: value })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="free">Free</SelectItem>
                      <SelectItem value="paid">Paid</SelectItem>
                      <SelectItem value="invite_only">Invite Only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="is_active">Active</Label>
                  <Switch
                    id="is_active"
                    checked={formData.is_active}
                    onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="is_public">Public (visible in browse)</Label>
                  <Switch
                    id="is_public"
                    checked={formData.is_public}
                    onCheckedChange={(checked) => setFormData({ ...formData, is_public: checked })}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleSubmit}>
                  {editingCourse ? "Update" : "Create"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Course</TableHead>
                <TableHead>Access</TableHead>
                <TableHead>Topics</TableHead>
                <TableHead>Enrollments</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {courses.map((course) => (
                <TableRow key={course.id}>
                  <TableCell>
                    <div>
                      <div className="font-medium">{course.title}</div>
                      <div className="text-sm text-muted-foreground">/{course.slug}</div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={
                      course.access_type === "free" ? "secondary" :
                      course.access_type === "paid" ? "default" : "outline"
                    }>
                      {course.access_type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <BookOpen className="h-4 w-4 text-muted-foreground" />
                      {course.topic_count}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Users className="h-4 w-4 text-muted-foreground" />
                      {course.enrollment_count}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      {course.is_active ? (
                        <Badge variant="default">Active</Badge>
                      ) : (
                        <Badge variant="secondary">Inactive</Badge>
                      )}
                      {course.is_public && (
                        <Badge variant="outline">Public</Badge>
                      )}
                      {course.is_archived && (
                        <Badge variant="secondary">Archived</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      <Button variant="ghost" size="sm" onClick={() => handleEdit(course)}>
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => handleToggleActive(course)}
                      >
                        {course.is_active ? "Deactivate" : "Activate"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleToggleArchived(course)}
                      >
                        {course.is_archived ? "Unarchive" : "Archive"}
                      </Button>
                      <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => handleDelete(course.id)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {courses.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    No courses yet. Create your first course!
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Topic Assignment */}
      <Card>
        <CardHeader>
          <CardTitle>Topic Assignment</CardTitle>
          <CardDescription>Assign topics to courses</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Topic</TableHead>
                <TableHead>Assigned Course</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {topics.map((topic) => (
                <TableRow key={topic.id}>
                  <TableCell className="font-medium">{topic.name}</TableCell>
                  <TableCell>
                    <Select
                      value={topic.course_id || "none"}
                      onValueChange={(value) => handleAssignTopic(topic.id, value)}
                    >
                      <SelectTrigger className="w-64">
                        <SelectValue placeholder="Select a course" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No course assigned</SelectItem>
                        {courses.map((course) => (
                          <SelectItem key={course.id} value={course.id}>
                            {course.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
};