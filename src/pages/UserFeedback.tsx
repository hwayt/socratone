import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { Loader2, MessageSquare, Send } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface UserFeedback {
  id: string;
  title: string;
  description: string;
  feedback_type: string;
  status: string;
  created_at: string;
  user_email: string | null;
  user_id: string | null;
  profiles?: {
    name: string;
  } | null;
}

interface FeedbackReply {
  id: string;
  reply_text: string;
  created_at: string;
  profiles: {
    name: string;
    role: string;
  };
}

const UserFeedback = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<UserFeedback[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [replyDialog, setReplyDialog] = useState<{ open: boolean; feedbackId: string | null }>({
    open: false,
    feedbackId: null,
  });
  const [replyText, setReplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [replies, setReplies] = useState<Record<string, FeedbackReply[]>>({});

  useEffect(() => {
    checkAuthAndLoadData();
  }, []);

  const checkAuthAndLoadData = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      
      if (!user) {
        navigate("/auth");
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();

      const adminStatus = profile?.role === "admin";
      setIsAdmin(adminStatus);

      if (!adminStatus) {
        toast.error("Admin access required");
        navigate("/dashboard");
        return;
      }

      await loadFeedback();
    } catch (error) {
      console.error("Error checking auth:", error);
      navigate("/auth");
    }
  };

  const loadFeedback = async () => {
    try {
      const { data, error } = await supabase
        .from("user_feedback")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;

      // user_feedback.user_id references auth.users (not profiles), so PostgREST
      // can't embed profiles; look the names up separately.
      const userIds = Array.from(new Set((data || []).map(f => f.user_id).filter(Boolean))) as string[];
      const nameById = new Map<string, string>();
      if (userIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, name")
          .in("id", userIds);
        (profileRows || []).forEach(p => nameById.set(p.id, p.name));
      }

      setFeedback(data?.map(item => ({
        ...item,
        profiles: item.user_id && nameById.has(item.user_id) ? { name: nameById.get(item.user_id)! } : null
      })) || []);

      // Load replies for each feedback
      if (data && data.length > 0) {
        const feedbackIds = data.map(f => f.id);
        const { data: repliesData, error: repliesError } = await supabase
          .from("user_feedback_replies")
          .select(`
            id,
            feedback_id,
            reply_text,
            created_at,
            profiles (
              name,
              role
            )
          `)
          .in("feedback_id", feedbackIds)
          .order("created_at", { ascending: true });

        if (repliesError) throw repliesError;

        // Group replies by feedback_id
        const repliesByFeedback: Record<string, FeedbackReply[]> = {};
        repliesData?.forEach(reply => {
          const feedbackId = (reply as any).feedback_id;
          if (!repliesByFeedback[feedbackId]) {
            repliesByFeedback[feedbackId] = [];
          }
          repliesByFeedback[feedbackId].push(reply as FeedbackReply);
        });

        setReplies(repliesByFeedback);
      }
    } catch (error) {
      console.error("Error loading feedback:", error);
      toast.error("Failed to load feedback");
    } finally {
      setLoading(false);
    }
  };

  const openReplyDialog = (feedbackId: string) => {
    setReplyDialog({ open: true, feedbackId });
    setReplyText("");
  };

  const handleSubmitReply = async () => {
    if (!replyText.trim() || !replyDialog.feedbackId) {
      toast.error("Please enter a reply");
      return;
    }

    setSubmitting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const { error } = await supabase.from("user_feedback_replies").insert({
        feedback_id: replyDialog.feedbackId,
        reply_text: replyText.trim(),
        replied_by: user.id,
      });

      if (error) throw error;

      toast.success("Reply sent successfully");
      setReplyDialog({ open: false, feedbackId: null });
      setReplyText("");
      await loadFeedback();
    } catch (error) {
      console.error("Error submitting reply:", error);
      toast.error("Failed to send reply");
    } finally {
      setSubmitting(false);
    }
  };

  const updateStatus = async (feedbackId: string, newStatus: string) => {
    try {
      const { error } = await supabase
        .from("user_feedback")
        .update({ status: newStatus })
        .eq("id", feedbackId);

      if (error) throw error;

      toast.success("Status updated");
      await loadFeedback();
    } catch (error) {
      console.error("Error updating status:", error);
      toast.error("Failed to update status");
    }
  };

  if (loading) {
    return (
      <>
        <div className="flex justify-center items-center min-h-[60vh]">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      </>
    );
  }

  return (
    <>
      <div className="container max-w-6xl pt-20 pb-8">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-3xl font-bold">User Feedback</h1>
          <Badge variant="secondary">{feedback.length} submissions</Badge>
        </div>

        {feedback.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <p className="text-muted-foreground">No feedback submitted yet</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {feedback.map((item) => (
              <Card key={item.id}>
                <CardHeader>
                  <div className="flex justify-between items-start">
                    <div className="space-y-1">
                      <CardTitle>{item.title}</CardTitle>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <span>{item.profiles?.name || item.user_email || "Anonymous"}</span>
                        <span>•</span>
                        <span>{formatDistanceToNow(new Date(item.created_at), { addSuffix: true })}</span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Badge variant={item.feedback_type === "bug_report" ? "destructive" : "secondary"}>
                        {item.feedback_type.replace("_", " ")}
                      </Badge>
                      <Badge variant={item.status === "pending" ? "outline" : "default"}>
                        {item.status}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm">{item.description}</p>

                  {/* Show existing replies */}
                  {replies[item.id] && replies[item.id].length > 0 && (
                    <div className="space-y-2 mt-4 pt-4 border-t">
                      <p className="text-sm font-semibold">Replies:</p>
                      {replies[item.id].map((reply) => (
                        <div key={reply.id} className="bg-muted p-3 rounded-lg space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold">{reply.profiles.name}</span>
                            <Badge variant="outline" className="text-xs">{reply.profiles.role}</Badge>
                            <span className="text-xs text-muted-foreground">
                              {formatDistanceToNow(new Date(reply.created_at), { addSuffix: true })}
                            </span>
                          </div>
                          <p className="text-sm">{reply.reply_text}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {isAdmin && (
                    <div className="flex gap-2 pt-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openReplyDialog(item.id)}
                      >
                        <MessageSquare className="h-4 w-4 mr-2" />
                        Reply
                      </Button>
                      {item.status === "pending" && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => updateStatus(item.id, "in_progress")}
                          >
                            Mark In Progress
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => updateStatus(item.id, "completed")}
                          >
                            Mark Complete
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Dialog open={replyDialog.open} onOpenChange={(open) => setReplyDialog({ open, feedbackId: null })}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reply to Feedback</DialogTitle>
              <DialogDescription>
                Your reply will be visible to the user who submitted this feedback.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="reply">Reply</Label>
                <Textarea
                  id="reply"
                  placeholder="Type your reply here..."
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  rows={5}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setReplyDialog({ open: false, feedbackId: null })}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button onClick={handleSubmitReply} disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4 mr-2" />
                    Send Reply
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </>
  );
};

export default UserFeedback;
