import { useEffect, useState } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LogOut, BookOpen, HelpCircle, Check, Lock, Users, Plus, Settings, Ticket, Crown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import logo from "@/assets/logo.png";
import { toast } from "sonner";
import { Footer } from "@/components/Footer";
import { CourseCopyDialog } from "@/components/CourseCopyDialog";
import { coursePath, slugify } from "@/lib/coursePath";
import { getCoursesQuestionCounts } from "@/lib/questionAccess";

interface Course {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  short_description: string | null;
  cover_image_url: string | null;
  is_active: boolean;
  is_public: boolean;
  is_archived?: boolean;
  is_paid?: boolean | null;
  access_type: string;
  topic_count?: number;
  question_count?: number;
  is_enrolled?: boolean;
  is_admin?: boolean;
}

interface Profile {
  name: string;
  role: string;
}

// Course card component
const CourseCard = ({ 
  course, 
  userId, 
  enrolling, 
  onEnroll, 
  getAccessBadge 
}: { 
  course: Course; 
  userId: string | null; 
  enrolling: string | null;
  onEnroll: (courseId: string) => void;
  getAccessBadge: (course: Course) => React.ReactNode;
}) => {
  const navigate = useNavigate();
  
  return (
    <Card className={`overflow-hidden hover:shadow-lg transition-shadow ${course.is_archived ? "opacity-60" : ""}`}>
      {course.cover_image_url ? (
        <div className="h-32 overflow-hidden">
          <img
            loading="lazy"
            src={course.cover_image_url}
            alt={course.title}
            className="w-full h-full object-cover"
          />
        </div>
      ) : (
        <div className="h-32 bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center">
          <BookOpen className="h-12 w-12 text-primary/50" />
        </div>
      )}
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-lg">{course.title}</CardTitle>
          <div className="flex flex-wrap gap-1">
            {course.is_archived && (
              <Badge variant="secondary">Archived</Badge>
            )}
            {course.is_admin && (
              <Badge variant="secondary" className="bg-amber-500/10 text-amber-600">
                <Crown className="h-3 w-3 mr-1" />
                Admin
              </Badge>
            )}
            {getAccessBadge(course)}
          </div>
        </div>
        <CardDescription className="line-clamp-2">
          {course.short_description || course.description || "No description available"}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-4 text-sm text-muted-foreground mb-4">
          <div className="flex items-center gap-1">
            <BookOpen className="h-4 w-4" />
            <span>{course.topic_count} topics</span>
          </div>
          {(course.question_count ?? 0) > 0 && (
            <div className="flex items-center gap-1">
              <HelpCircle className="h-4 w-4" />
              <span>{course.question_count} questions</span>
            </div>
          )}
        </div>
        
        {course.is_enrolled ? (
          <div className="space-y-2">
            <Button asChild className="w-full">
              <Link to={coursePath(course)}>
                Continue Learning
              </Link>
            </Button>
            {course.is_admin && (
              <Button 
                variant="outline" 
                className="w-full"
                onClick={() => navigate(`${coursePath(course)}?tab=manage`)}
              >
                <Settings className="h-4 w-4 mr-2" />
                Manage Course
              </Button>
            )}
          </div>
        ) : course.access_type === "invite_only" ? (
          <Button variant="outline" className="w-full" disabled>
            <Lock className="h-4 w-4 mr-2" />
            Invite Only
          </Button>
        ) : (
          <Button variant="outline" className="w-full" asChild>
            <Link to={coursePath(course)}>
              See More
            </Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
};

const Courses = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [courses, setCourses] = useState<Course[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState<string | null>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showJoinDialog, setShowJoinDialog] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [joiningWithCode, setJoiningWithCode] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newCourseTitle, setNewCourseTitle] = useState("");
  const [newCourseDescription, setNewCourseDescription] = useState("");
  const [showCopyDialog, setShowCopyDialog] = useState(false);
  const [newlyCreatedCourseId, setNewlyCreatedCourseId] = useState<string | null>(null);

  useEffect(() => {
    checkAuth();
    loadCourses();
  }, []);

  // Invite links copied from the course settings look like /courses?code=ABCD2345: open the join box with the code filled in
  useEffect(() => {
    const code = searchParams.get('code');
    if (code && /^[A-Za-z0-9]{4,32}$/.test(code)) {
      setInviteCode(code.toUpperCase());
      setShowJoinDialog(true);
    }
  }, [searchParams]);

  // Handle invite token from URL
  useEffect(() => {
    const token = searchParams.get('invite');
    if (token && userId) {
      handleEmailInvite(token);
    }
  }, [searchParams, userId]);

  // Emailed invite links: the server checks that the invite was sent to this account's email address
  // and enrols the user (accept_course_email_invite), so invites cannot be listed or claimed by others.
  const handleEmailInvite = async (token: string) => {
    try {
      const { data, error } = await (supabase.rpc as any)("accept_course_email_invite", { p_token: token });
      const row = Array.isArray(data) ? data[0] : data;

      if (error || !row) {
        toast.error("Invalid or expired invite link");
        return;
      }

      if (row.already_enrolled) {
        toast.info("You're already enrolled in this course");
      } else {
        toast.success(`Successfully enrolled in ${row.course_title || 'the course'}!`);
      }
      navigate(`/course/${row.course_id}`);
    } catch (error: any) {
      console.error("Error processing invite:", error);
      toast.error(error.message || "Failed to process invite");
    }
  };

  const handleJoinWithCode = async () => {
    if (!inviteCode.trim()) {
      toast.error("Please enter an invite code");
      return;
    }

    if (!userId) {
      navigate("/auth?src=invite");
      return;
    }

    setJoiningWithCode(true);
    try {
      // The server looks the code up, checks expiry and use limits, enrols the user and counts the use
      // (join_course_with_invite_code). Codes cannot be listed from the browser.
      const { data, error } = await (supabase.rpc as any)("join_course_with_invite_code", { p_code: inviteCode.trim() });

      if (error) {
        const msg = error.message || "";
        if (msg.includes("expired_code")) toast.error("This invite code has expired");
        else if (msg.includes("code_limit_reached")) toast.error("This invite code has reached its usage limit");
        else if (msg.includes("rate_limited")) toast.error("Too many attempts. Please wait a few minutes and try again.");
        else toast.error("Invalid invite code");
        return;
      }

      const row = Array.isArray(data) ? data[0] : data;
      if (!row) {
        toast.error("Invalid invite code");
        return;
      }

      if (row.already_enrolled) {
        toast.info("You're already enrolled in this course");
        navigate(`/course/${row.course_id}`);
        return;
      }

      toast.success(`Successfully enrolled in ${row.course_title || 'the course'}!`);
      setShowJoinDialog(false);
      setInviteCode("");
      navigate(`/course/${row.course_id}`);
    } catch (error: any) {
      console.error("Error joining with code:", error);
      toast.error(error.message || "Failed to join course");
    } finally {
      setJoiningWithCode(false);
    }
  };

  const checkAuth = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      // Logged out on an emailed invite link: tag the sign-up so the grant funnel can count it
      navigate(searchParams.get("invite") ? "/auth?src=invite" : "/auth");
      return;
    }
    setUserId(session.user.id);

    const { data: profileData } = await supabase
      .from("profiles")
      .select("name, role")
      .eq("id", session.user.id)
      .maybeSingle();

    if (profileData) {
      setProfile(profileData as Profile);
    }
  };

  const loadCourses = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      
      // Get user's enrollments and admin courses first
      let enrolledCourseIds: Set<string> = new Set();
      let adminCourseIds: Set<string> = new Set();
      let adminCourseIdsList: string[] = [];
      
      if (user) {
        const { data: enrollments } = await supabase
          .from("course_enrollments")
          .select("course_id")
          .eq("user_id", user.id)
          .eq("status", "active");

        enrolledCourseIds = new Set(enrollments?.map(e => e.course_id) || []);
        
        // Get courses where user is admin
        const { data: memberships } = await supabase
          .from("course_members")
          .select("course_id, role")
          .eq("user_id", user.id);
        
        adminCourseIdsList = memberships?.filter(m => m.role === 'course_admin').map(m => m.course_id) || [];
        adminCourseIds = new Set(adminCourseIdsList);
      }

      // Load all active public courses
      const { data: publicCourses, error } = await supabase
        .from("courses")
        .select("*")
        .eq("is_active", true)
        .eq("is_public", true)
        .eq("is_archived", false)
        .order("title");

      if (error) throw error;

      // Also load admin courses (even if not public)
      let adminCourses: typeof publicCourses = [];
      if (adminCourseIdsList.length > 0) {
        const { data: adminCoursesData } = await supabase
          .from("courses")
          .select("*")
          .in("id", adminCourseIdsList)
          .eq("is_active", true);
        
        adminCourses = adminCoursesData || [];
      }

      // Merge courses, avoiding duplicates
      const allCoursesMap = new Map<string, any>();
      for (const course of publicCourses || []) {
        allCoursesMap.set(course.id, course);
      }
      for (const course of adminCourses) {
        allCoursesMap.set(course.id, course);
      }
      const allCourses = Array.from(allCoursesMap.values());

      // Get topic counts for each course
      // One query for all topic counts instead of one per course
      const topicCounts = new Map<string, number>();
      if (allCourses.length > 0) {
        const { data: topicRows, error: topicError } = await supabase
          .from("topics")
          .select("course_id")
          .in("course_id", allCourses.map((c) => c.id))
          .eq("is_active", true)
          .limit(10000);
        if (topicError) console.error("Error loading topic counts:", topicError);
        for (const row of topicRows || []) {
          if (row.course_id) topicCounts.set(row.course_id, (topicCounts.get(row.course_id) || 0) + 1);
        }
      }

      // Whole size of each course, paid questions included
      let questionCounts = new Map<string, number>();
      try {
        questionCounts = await getCoursesQuestionCounts(allCourses.map((c) => c.id));
      } catch (error) {
        console.error("Error loading question counts:", error);
      }

      const coursesWithStats = allCourses.map((course) => ({
        ...course,
        topic_count: topicCounts.get(course.id) || 0,
        question_count: questionCounts.get(course.id) || 0,
        is_enrolled: enrolledCourseIds.has(course.id),
        is_admin: adminCourseIds.has(course.id),
      }));

      setCourses(coursesWithStats);
    } catch (error) {
      console.error("Error loading courses:", error);
      toast.error("Failed to load courses");
    } finally {
      setLoading(false);
    }
  };

  const handleEnroll = async (courseId: string) => {
    if (!userId) {
      navigate("/auth?src=course");
      return;
    }

    setEnrolling(courseId);
    try {
      const { error } = await supabase
        .from("course_enrollments")
        .insert({
          user_id: userId,
          course_id: courseId,
        });

      if (error) throw error;

      toast.success("Successfully enrolled!");
      
      // Update local state
      setCourses(courses.map(c => 
        c.id === courseId ? { ...c, is_enrolled: true } : c
      ));
    } catch (error: any) {
      console.error("Error enrolling:", error);
      toast.error(error.message || "Failed to enroll");
    } finally {
      setEnrolling(null);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate("/auth");
  };

  const handleCreateCourse = async () => {
    if (!newCourseTitle.trim()) {
      toast.error("Please enter a course title");
      return;
    }

    if (!userId) {
      toast.error("You must be logged in");
      return;
    }

    setCreating(true);
    try {
      // The slug is the course's URL (/course/<slug>). Use the plain title, numbering it only if
      // it's taken. Private courses we can't see may hold a slug, so rely on the unique constraint.
      const base = slugify(newCourseTitle);
      const insertCourse = (slug: string) =>
        supabase
          .from("courses")
          .insert({
            title: newCourseTitle.trim(),
            slug,
            description: newCourseDescription.trim() || null,
            creator_id: userId,
            is_active: true,
            is_public: false, // Start as private
            access_type: 'free',
          })
          .select()
          .single();

      let result = await insertCourse(base);
      for (let n = 2; result.error?.code === "23505" && n <= 6; n++) {
        result = await insertCourse(`${base}-${n}`);
      }
      if (result.error?.code === "23505") {
        result = await insertCourse(`${base}-${Date.now().toString(36)}`);
      }
      const { data: newCourse, error: courseError } = result;

      if (courseError) throw courseError;

      // Note: The database trigger 'handle_new_course' automatically adds the creator as course admin

      toast.success("Course created!");
      setShowCreateDialog(false);
      setNewCourseTitle("");
      setNewCourseDescription("");
      
      // Show the copy dialog to optionally copy content from another course
      setNewlyCreatedCourseId(newCourse.id);
      setShowCopyDialog(true);
    } catch (error: any) {
      console.error("Error creating course:", error);
      toast.error(error.message || "Failed to create course");
    } finally {
      setCreating(false);
    }
  };

  // Free or Premium comes from whether the course is paid, not from access_type (which is "free" for paid courses too)
  const getAccessBadge = (course: Course) => {
    if (course.access_type === "invite_only") {
      return <Badge variant="secondary" className="bg-purple-500/10 text-purple-600">Invite Only</Badge>;
    }
    if (course.is_paid || course.access_type === "paid") {
      return <Badge variant="secondary" className="bg-amber-500/10 text-amber-600">Premium</Badge>;
    }
    return <Badge variant="secondary" className="bg-green-500/10 text-green-600">Free</Badge>;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading courses...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary flex flex-col">
      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 pl-24">
              <Link to="/">
                <img src={logo} alt="Learning Platform" className="h-10 w-auto" />
              </Link>
              <div>
                <h1 className="text-xl font-bold">Courses</h1>
                <p className="text-sm text-muted-foreground">Browse available courses</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <Button variant="outline" asChild>
                <Link to="/dashboard">My Dashboard</Link>
              </Button>
              {profile && (
                <div className="text-right hidden sm:block">
                  <p className="text-sm font-medium">{profile.name}</p>
                  <Badge variant="secondary" className="text-xs">
                    {profile.role}
                  </Badge>
                </div>
              )}
              <Button variant="ghost" size="icon" onClick={handleSignOut}>
                <LogOut className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 flex-1">
        <div className="max-w-6xl mx-auto">
          <div className="mb-8 flex items-center justify-between">
            <div>
              <h2 className="text-3xl font-bold mb-2">Available Courses</h2>
              <p className="text-muted-foreground">
                Explore our courses and start your learning journey
              </p>
            </div>
            <div className="flex gap-2">
              <Dialog open={showJoinDialog} onOpenChange={setShowJoinDialog}>
                <DialogTrigger asChild>
                  <Button variant="outline">
                    <Ticket className="h-4 w-4 mr-2" />
                    Join with Code
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Join Course with Invite Code</DialogTitle>
                    <DialogDescription>
                      Enter the invite code shared by your instructor to join their course.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label htmlFor="inviteCode">Invite Code</Label>
                      <Input
                        id="inviteCode"
                        placeholder="e.g., ABC123"
                        value={inviteCode}
                        onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                        className="text-center text-lg tracking-wider"
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setShowJoinDialog(false)}>
                      Cancel
                    </Button>
                    <Button onClick={handleJoinWithCode} disabled={joiningWithCode}>
                      {joiningWithCode ? "Joining..." : "Join Course"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>

              <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
                <DialogTrigger asChild>
                  <Button>
                    <Plus className="h-4 w-4 mr-2" />
                    Create Course
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Create New Course</DialogTitle>
                    <DialogDescription>
                      Create a new course. You'll become the course admin.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label htmlFor="title">Course Title</Label>
                      <Input
                        id="title"
                        placeholder="e.g., Introduction to Economics"
                        value={newCourseTitle}
                        onChange={(e) => setNewCourseTitle(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="description">Description (optional)</Label>
                      <Textarea
                        id="description"
                        placeholder="Describe what students will learn..."
                        value={newCourseDescription}
                        onChange={(e) => setNewCourseDescription(e.target.value)}
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setShowCreateDialog(false)}>
                      Cancel
                    </Button>
                    <Button onClick={handleCreateCourse} disabled={creating}>
                      {creating ? "Creating..." : "Create Course"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>

              {/* Course Copy Dialog */}
              {newlyCreatedCourseId && userId && (
                <CourseCopyDialog
                  open={showCopyDialog}
                  onOpenChange={(open) => {
                    setShowCopyDialog(open);
                    if (!open && newlyCreatedCourseId) {
                      // Navigate to the new course when dialog is closed
                      navigate(`/course/${newlyCreatedCourseId}`);
                      setNewlyCreatedCourseId(null);
                    }
                  }}
                  targetCourseId={newlyCreatedCourseId}
                  userId={userId}
                  onCopyComplete={() => {
                    loadCourses();
                  }}
                />
              )}
            </div>
          </div>

          {(() => {
            const enrolledCourses = courses.filter(c => c.is_enrolled);
            const availableCourses = courses.filter(c => !c.is_enrolled);
            
            return (
              <div className="space-y-12">
                {/* My Courses Section */}
                {enrolledCourses.length > 0 && (
                  <div>
                    <h3 className="text-xl font-semibold mb-4">My Courses</h3>
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {enrolledCourses.map((course) => (
                        <CourseCard
                          key={course.id}
                          course={course}
                          userId={userId}
                          enrolling={enrolling}
                          onEnroll={handleEnroll}
                          getAccessBadge={getAccessBadge}
                        />
                      ))}
                    </div>
                  </div>
                )}
                
                {/* Available Courses Section */}
                {availableCourses.length > 0 && (
                  <div>
                    <h3 className="text-xl font-semibold mb-4">
                      {enrolledCourses.length > 0 ? "Other Available Courses" : "Available Courses"}
                    </h3>
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {availableCourses.map((course) => (
                        <CourseCard
                          key={course.id}
                          course={course}
                          userId={userId}
                          enrolling={enrolling}
                          onEnroll={handleEnroll}
                          getAccessBadge={getAccessBadge}
                        />
                      ))}
                    </div>
                  </div>
                )}
                
                {/* No courses at all */}
                {courses.length === 0 && (
                  <Card className="text-center py-12">
                    <CardContent>
                      <BookOpen className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                      <p className="text-muted-foreground">No courses available yet</p>
                    </CardContent>
                  </Card>
                )}
              </div>
            );
          })()}
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Courses;