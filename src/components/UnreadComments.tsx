import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { MessageSquare, CheckCircle, Reply } from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { useNavigate, Link } from "react-router-dom";

interface UnreadComment {
  id: string;
  comment_text: string;
  created_at: string;
  question_id: string;
  user_id: string;
  is_anonymous: boolean;
  profiles: {
    name: string;
    role: string;
  };
  questions: {
    title: string;
  };
}

interface UnreadCommentsProps {
  userId: string;
  isAdmin: boolean;
}

export const UnreadComments = ({ userId, isAdmin }: UnreadCommentsProps) => {
  const navigate = useNavigate();
  const [unreadComments, setUnreadComments] = useState<UnreadComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [replyingTo, setReplyingTo] = useState<UnreadComment | null>(null);
  const [replyText, setReplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadUnreadComments();

    // Set up realtime subscription
    const channel = supabase
      .channel('unread_comments')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'question_discussions',
        },
        () => {
          loadUnreadComments();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, isAdmin]);

  const loadUnreadComments = async () => {
    setLoading(true);
    try {
      let query = supabase
        .from("question_discussions")
        .select(`
          id,
          comment_text,
          created_at,
          question_id,
          user_id,
          is_anonymous,
          profiles:user_id(name, role),
          questions:question_id(title, creator_id)
        `)
        .order("created_at", { ascending: false });

      // If not admin, only show comments on questions created by this user
      if (!isAdmin) {
        const { data: myQuestions } = await supabase
          .from("questions")
          .select("id")
          .eq("creator_id", userId);

        if (!myQuestions || myQuestions.length === 0) {
          setUnreadComments([]);
          setLoading(false);
          return;
        }

        const questionIds = myQuestions.map(q => q.id);
        query = query.in("question_id", questionIds);
      }

      const { data: discussions, error } = await query;

      if (error) throw error;

      // Filter out comments that have been read by this user
      const { data: reads } = await supabase
        .from("question_discussion_reads")
        .select("discussion_id")
        .eq("reader_id", userId);

      const readIds = new Set(reads?.map(r => r.discussion_id) || []);
      const unread = discussions?.filter(d => !readIds.has(d.id)) || [];

      setUnreadComments(unread as any);
    } catch (error) {
      console.error("Error loading unread comments:", error);
      toast.error("Failed to load unread comments");
    } finally {
      setLoading(false);
    }
  };

  const markAsRead = async (discussionId: string) => {
    try {
      const { error } = await supabase
        .from("question_discussion_reads")
        .insert({
          discussion_id: discussionId,
          reader_id: userId,
        });

      if (error) throw error;

      toast.success("Marked as read");
      await loadUnreadComments();
    } catch (error: any) {
      // Ignore unique constraint errors (already marked as read)
      if (!error.message?.includes("duplicate key")) {
        console.error("Error marking as read:", error);
        toast.error("Failed to mark as read");
      }
    }
  };

  const handleReply = async () => {
    if (!replyText.trim() || !replyingTo) {
      toast.error("Please enter a reply");
      return;
    }

    setSubmitting(true);
    try {
      // Post the reply
      const { error: replyError } = await supabase
        .from("question_discussions")
        .insert({
          question_id: replyingTo.question_id,
          user_id: userId,
          parent_comment_id: replyingTo.id,
          comment_text: replyText.trim(),
        });

      if (replyError) throw replyError;

      // Mark original comment as read
      await markAsRead(replyingTo.id);

      toast.success("Reply posted successfully");
      setReplyingTo(null);
      setReplyText("");
      await loadUnreadComments();
    } catch (error) {
      console.error("Error posting reply:", error);
      toast.error("Failed to post reply");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="pt-6">
          <div className="text-center text-muted-foreground">Loading unread comments...</div>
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
              <MessageSquare className="h-5 w-5" />
              <CardTitle>Unread Comments</CardTitle>
            </div>
            {unreadComments.length > 0 && (
              <Badge variant="destructive">{unreadComments.length}</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {unreadComments.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <MessageSquare className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>No unread comments</p>
            </div>
          ) : (
            <div className="space-y-3">
              {unreadComments.map((comment) => (
                <Card key={comment.id} className="bg-muted/30">
                  <CardContent className="pt-4">
                    <div className="space-y-3">
                      <div>
                        <Link 
                          to={`/practice/${comment.question_id}`}
                          className="font-semibold text-sm mb-1 hover:underline cursor-pointer"
                        >
                          {comment.questions?.title}
                        </Link>
                        <div className="flex items-center gap-2 flex-wrap mb-2">
                          <span className="text-sm font-medium">
                            {comment.is_anonymous ? "Anonymous" : (comment.profiles?.name || "Anonymous")}
                          </span>
                          {!comment.is_anonymous && (
                            <>
                              {comment.profiles?.role === "creator" || comment.profiles?.role === "admin" ? (
                                <Badge variant="default" className="text-xs bg-primary">
                                  Oxford/Cambridge Student
                                </Badge>
                              ) : (
                                <Badge variant="secondary" className="text-xs">
                                  Applicant
                                </Badge>
                              )}
                            </>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {formatDistanceToNow(new Date(comment.created_at), { addSuffix: true })}
                          </span>
                        </div>
                        <p className="text-sm whitespace-pre-wrap">{comment.comment_text}</p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="default"
                          onClick={() => setReplyingTo(comment)}
                          className="flex items-center gap-2"
                        >
                          <Reply className="h-3 w-3" />
                          Reply
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => markAsRead(comment.id)}
                          className="flex items-center gap-2"
                        >
                          <CheckCircle className="h-3 w-3" />
                          Mark as Read
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Reply Dialog */}
      <Dialog open={!!replyingTo} onOpenChange={(open) => !open && setReplyingTo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reply to Comment</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-3 bg-muted rounded-md">
              <p className="text-sm font-medium mb-1">{replyingTo?.profiles?.name}</p>
              <p className="text-sm text-muted-foreground">{replyingTo?.comment_text}</p>
            </div>
            <Textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Write your reply..."
              rows={4}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReplyingTo(null)}>
              Cancel
            </Button>
            <Button onClick={handleReply} disabled={submitting}>
              Post Reply
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
