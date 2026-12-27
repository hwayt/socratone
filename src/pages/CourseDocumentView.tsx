import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useRouteIds } from "@/lib/routeResolver";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Pencil, Save, X } from "lucide-react";
import { toast } from "sonner";
import { Footer } from "@/components/Footer";
import RichTextEditor from "@/components/RichTextEditor";
import RichTextContent from "@/components/RichTextContent";
import { LatexRenderer } from "@/components/LatexRenderer";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface CourseDocument {
  id: string;
  title: string;
  content: string;
  content_format: string;
  course_id: string;
}

interface Course {
  id: string;
  title: string;
}

const CourseDocumentView = () => {
  const navigate = useNavigate();
  const { courseId, documentId } = useRouteIds();
  const [loading, setLoading] = useState(true);
  const [document, setDocument] = useState<CourseDocument | null>(null);
  const [course, setCourse] = useState<Course | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState("");
  const [editFormat, setEditFormat] = useState<"plain" | "latex">("plain");
  const [saving, setSaving] = useState(false);
  const [canEdit, setCanEdit] = useState(false);

  useEffect(() => {
    if (courseId && documentId) {
      loadDocument();
    }
  }, [courseId, documentId]);

  const loadDocument = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate("/auth");
        return;
      }

      // Check if user is a global admin
      const { data: isGlobalAdmin } = await supabase.rpc("is_admin", { user_id: user.id });

      // Check if user is a course member (admin/creator role)
      const { data: membership } = await supabase
        .from("course_members")
        .select("role")
        .eq("course_id", courseId)
        .eq("user_id", user.id)
        .maybeSingle();

      const isMember = !!membership;

      // Check if user is enrolled in the course (required to view documents)
      if (!isGlobalAdmin && !isMember) {
        const { data: enrollment } = await supabase
          .from("course_enrollments")
          .select("id")
          .eq("course_id", courseId)
          .eq("user_id", user.id)
          .eq("status", "active")
          .maybeSingle();

        if (!enrollment) {
          toast.error("You must be enrolled in this course to view documents");
          navigate(`/course/${courseId}`);
          return;
        }
      }

      // Load document
      const { data: docData, error: docError } = await supabase
        .from("course_documents")
        .select("*")
        .eq("id", documentId)
        .eq("course_id", courseId)
        .maybeSingle();

      if (docError) throw docError;
      if (!docData) {
        toast.error("Document not found");
        navigate(`/course/${courseId}`);
        return;
      }

      setDocument(docData);
      setEditContent(docData.content);
      setEditFormat((docData.content_format as "plain" | "latex") || "plain");

      // Load course info
      const { data: courseData } = await supabase
        .from("courses")
        .select("id, title")
        .eq("id", courseId)
        .single();

      if (courseData) {
        setCourse(courseData);
      }

      setCanEdit(membership?.role === 'course_admin' || membership?.role === 'creator' || isGlobalAdmin === true);
    } catch (error) {
      console.error("Error loading document:", error);
      toast.error("Failed to load document");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!document) return;

    setSaving(true);
    try {
      const { error } = await supabase
        .from("course_documents")
        .update({
          content: editContent,
          content_format: editFormat,
          updated_at: new Date().toISOString()
        })
        .eq("id", document.id);

      if (error) throw error;

      setDocument({ ...document, content: editContent, content_format: editFormat });
      setIsEditing(false);
      toast.success("Document saved");
    } catch (error) {
      console.error("Error saving document:", error);
      toast.error("Failed to save document");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading document...</p>
        </div>
      </div>
    );
  }

  if (!document || !course) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">Document not found</p>
          <Button asChild>
            <Link to={`/course/${courseId}`}>Back to Course</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary flex flex-col">
      <main className="container mx-auto px-4 pt-20 pb-8 flex-1">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-between mb-6">
            <Button variant="outline" size="sm" asChild>
              <Link to={`/course/${courseId}`}>
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back to {course.title}
              </Link>
            </Button>

            {canEdit && !isEditing && (
              <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
                <Pencil className="h-4 w-4 mr-2" />
                Edit
              </Button>
            )}

            {isEditing && (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setIsEditing(false)}>
                  <X className="h-4 w-4 mr-2" />
                  Cancel
                </Button>
                <Button size="sm" onClick={handleSave} disabled={saving}>
                  <Save className="h-4 w-4 mr-2" />
                  {saving ? "Saving..." : "Save"}
                </Button>
              </div>
            )}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-2xl">{document.title}</CardTitle>
            </CardHeader>
            <CardContent>
              {isEditing ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Content Format</Label>
                    <Select value={editFormat} onValueChange={(v) => setEditFormat(v as "plain" | "latex")}>
                      <SelectTrigger className="w-48">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="plain">Rich Text</SelectItem>
                        <SelectItem value="latex">LaTeX</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {editFormat === "latex" ? (
                    <div className="space-y-2">
                      <Textarea
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        placeholder="Enter LaTeX content..."
                        className="font-mono min-h-[300px]"
                      />
                      {editContent && (
                        <div className="border rounded-md p-4 bg-muted/50">
                          <Label className="text-xs text-muted-foreground mb-2 block">Preview:</Label>
                          <LatexRenderer content={editContent} />
                        </div>
                      )}
                    </div>
                  ) : (
                    <RichTextEditor
                      content={editContent}
                      onChange={setEditContent}
                      placeholder="Enter document content..."
                    />
                  )}
                </div>
              ) : document.content_format === "latex" ? (
                <LatexRenderer content={document.content} />
              ) : (
                <RichTextContent content={document.content} />
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default CourseDocumentView;
