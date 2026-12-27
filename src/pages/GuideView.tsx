import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useRouteIds } from "@/lib/routeResolver";
import { useBackFallback } from "@/hooks/useGoBack";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { BookOpen } from "lucide-react";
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

interface TopicDocument {
  id: string;
  title: string;
  content: string;
  content_format: string;
  topic_id: string;
}

interface Topic {
  id: string;
  name: string;
  course_id: string | null;
  subjects?: { name: string };
}

const GuideView = () => {
  const navigate = useNavigate();
  const { topicId, documentId } = useRouteIds();
  useBackFallback(topicId ? `/topic/${topicId}` : "/dashboard");
  const [loading, setLoading] = useState(true);
  const [topic, setTopic] = useState<Topic | null>(null);
  const [document, setDocument] = useState<TopicDocument | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editedContent, setEditedContent] = useState("");
  const [editedFormat, setEditedFormat] = useState<"plain" | "latex">("plain");
  const [canEdit, setCanEdit] = useState(false);

  useEffect(() => {
    loadData();
  }, [topicId, documentId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate("/auth");
        return;
      }

      // Load topic
      const { data: topicData } = await supabase
        .from("topics")
        .select("id, name, course_id")
        .eq("id", topicId)
        .single();

      setTopic(topicData as any);

      // Check if user can edit (is course member or global admin)
      if (topicData?.course_id) {
        const { data: membership } = await supabase
          .from("course_members")
          .select("role")
          .eq("course_id", topicData.course_id)
          .eq("user_id", session.user.id)
          .maybeSingle();

        const { data: isGlobalAdmin } = await supabase.rpc("is_admin", { user_id: session.user.id });
        
        setCanEdit(!!membership || !!isGlobalAdmin);
      }

      // Load document
      if (documentId) {
        const { data: docData } = await supabase
          .from("topic_documents")
          .select("id, title, content, content_format, topic_id")
          .eq("id", documentId)
          .maybeSingle();

        if (docData) {
          setDocument(docData);
          setEditedContent(docData.content);
          setEditedFormat((docData.content_format as "plain" | "latex") || "plain");
        } else {
          // Subscriber-only documents are not sent to people without access
          toast.error("This document is not available. It may be for subscribers only.");
        }
      }
    } catch (error) {
      console.error("Error loading guide:", error);
      toast.error("Failed to load guide");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!document) return;
    
    try {
      const { error } = await supabase
        .from("topic_documents")
        .update({ 
          content: editedContent, 
          content_format: editedFormat,
          updated_at: new Date().toISOString() 
        })
        .eq("id", document.id);

      if (error) throw error;

      setDocument({ ...document, content: editedContent, content_format: editedFormat });
      setIsEditing(false);
      toast.success("Document updated successfully");
    } catch (error) {
      console.error("Error saving document:", error);
      toast.error("Failed to save document");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading guide...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary">
      {/* Header */}
      <header className="border-b bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4 pl-24">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <BookOpen className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <h1 className="text-xl font-bold">{document?.title || "Preparation Guide"}</h1>
                  <p className="text-sm text-muted-foreground">
                    {topic?.name}
                  </p>
                </div>
              </div>
            </div>
            {canEdit && (
              <div className="flex items-center gap-2">
                {isEditing ? (
                  <>
                    <Button variant="outline" onClick={() => {
                      setIsEditing(false);
                      setEditedContent(document?.content || "");
                      setEditedFormat((document?.content_format as "plain" | "latex") || "plain");
                    }}>
                      Cancel
                    </Button>
                    <Button onClick={handleSave}>
                      Save Changes
                    </Button>
                  </>
                ) : (
                  <Button variant="outline" onClick={() => setIsEditing(true)}>
                    Edit Guide
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-4xl">
        <Card>
          <CardHeader>
            <CardTitle>{document?.title || "How to Approach This Topic"}</CardTitle>
            <CardDescription>
              Preparation strategies and tips for tackling questions in this area
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isEditing ? (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Content Format</Label>
                  <Select value={editedFormat} onValueChange={(v) => setEditedFormat(v as "plain" | "latex")}>
                    <SelectTrigger className="w-48">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="plain">Rich Text</SelectItem>
                      <SelectItem value="latex">LaTeX</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {editedFormat === "latex" ? (
                  <div className="space-y-2">
                    <Textarea
                      value={editedContent}
                      onChange={(e) => setEditedContent(e.target.value)}
                      placeholder="Enter LaTeX content..."
                      className="font-mono min-h-[300px]"
                    />
                    {editedContent && (
                      <div className="border rounded-md p-4 bg-muted/50">
                        <Label className="text-xs text-muted-foreground mb-2 block">Preview:</Label>
                        <LatexRenderer content={editedContent} />
                      </div>
                    )}
                  </div>
                ) : (
                  <RichTextEditor
                    content={editedContent}
                    onChange={setEditedContent}
                    placeholder="Enter preparation guide for this topic..."
                  />
                )}
              </div>
            ) : document?.content ? (
              document.content_format === "latex" ? (
                <LatexRenderer content={document.content} />
              ) : (
                <RichTextContent content={document.content} />
              )
            ) : (
              <div className="text-center py-12">
                <BookOpen className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground mb-2">
                  No preparation guide available yet.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default GuideView;