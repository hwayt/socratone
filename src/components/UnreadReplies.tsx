import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { MessageSquare, Eye, Loader2, Reply, Send } from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Reply {
  id: string;
  comment_text: string;
  created_at: string;
  is_anonymous: boolean;
  parent_comment_id: string;
  question_id: string;
  profiles: {
    name: string;
    role: string;
  };
  questions: {
    title: string;
  };
  original_comment: {
    comment_text: string;
  };
}

interface FeedbackReply {
  id: string;
  reply_text: string;
  created_at: string;
  replied_by: string;
  feedback_id: string;
  profiles: {
    name: string;
    role: string;
  };
  user_feedback: {
    title: string;
    description: string;
    feedback_type: string;
  };
}

interface StudentFeedbackReply {
  id: string;
  reply_text: string;
  created_at: string;
  replied_by: string;
  rating_id: string;
  profiles: {
    name: string;
    role: string;
  };
  ratings: {
    experience_text: string | null;
    improvement_feedback: string | null;
    attempts: {
      questions: {
        title: string;
      };
    };
  };
}

interface UnreadRepliesProps {
  userId: string;
}

export const UnreadReplies = ({ userId }: UnreadRepliesProps) => {
  const navigate = useNavigate();
  const [replies, setReplies] = useState<Reply[]>([]);
  const [feedbackReplies, setFeedbackReplies] = useState<FeedbackReply[]>([]);
  const [studentFeedbackReplies, setStudentFeedbackReplies] = useState<StudentFeedbackReply[]>([]);
  const [loading, setLoading] = useState(true);
  const [replyDialogOpen, setReplyDialogOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [replyingTo, setReplyingTo] = useState<{ type: 'student' | 'user' | 'discussion', id: string, ratingId?: string, feedbackId?: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (userId) {
      loadUnreadReplies();
      
      // Set up realtime subscriptions
      const discussionChannel = supabase
        .channel('unread_replies')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'question_discussions',
          },
          () => {
            loadUnreadReplies();
          }
        )
        .subscribe();

      const feedbackChannel = supabase
        .channel('unread_feedback_replies')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'user_feedback_replies',
          },
          () => {
            loadUnreadReplies();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(discussionChannel);
        supabase.removeChannel(feedbackChannel);
      };
    } else {
      // If no userId yet, set loading to false
      setLoading(false);
    }
  }, [userId]);

  const loadUnreadReplies = async () => {
    setLoading(true);
    try {
      
      // Load discussion replies
      const { data: userComments } = await supabase
        .from("question_discussions")
        .select("id")
        .eq("user_id", userId);


      if (userComments && userComments.length > 0) {
        const userCommentIds = userComments.map((c) => c.id);

        const { data, error } = await supabase
          .from("question_discussions")
          .select(`
            id,
            comment_text,
            created_at,
            is_anonymous,
            parent_comment_id,
            question_id,
            profiles:user_id(name, role),
            questions:question_id(title),
            original_comment:parent_comment_id(comment_text)
          `)
          .in("parent_comment_id", userCommentIds);

        if (error) {
          console.error("Error loading discussion replies:", error);
          throw error;
        }

        // Filter out replies that have been read
        const { data: readReplies } = await supabase
          .from("discussion_reply_reads")
          .select("reply_id")
          .eq("user_id", userId);

        const readReplyIds = new Set(readReplies?.map((r) => r.reply_id) || []);
        const unreadReplies = (data || []).filter(
          (reply) => !readReplyIds.has(reply.id)
        );

        setReplies(unreadReplies as Reply[]);
      } else {
        setReplies([]);
      }

      // Load feedback replies
      const { data: userFeedback } = await supabase
        .from("user_feedback")
        .select("id")
        .eq("user_id", userId);


      if (userFeedback && userFeedback.length > 0) {
        const feedbackIds = userFeedback.map((f) => f.id);

        const { data: allFeedbackReplies, error: feedbackRepliesError } = await supabase
          .from("user_feedback_replies")
          .select(`
            id,
            reply_text,
            created_at,
            replied_by,
            feedback_id,
            profiles!user_feedback_replies_replied_by_fkey (
              name,
              role
            ),
            user_feedback!user_feedback_replies_feedback_id_fkey (
              title,
              description,
              feedback_type
            )
          `)
          .in("feedback_id", feedbackIds);

        if (feedbackRepliesError) {
          console.error("Error loading feedback replies:", feedbackRepliesError);
          throw feedbackRepliesError;
        }

        // Filter out replies that have been read
        const { data: readFeedbackReplies } = await supabase
          .from("user_feedback_reply_reads")
          .select("reply_id")
          .eq("user_id", userId);

        const readFeedbackReplyIds = new Set(
          readFeedbackReplies?.map((r) => r.reply_id) || []
        );

        const unreadFeedbackReplies = (allFeedbackReplies || []).filter(
          (reply) => !readFeedbackReplyIds.has(reply.id)
        );

        setFeedbackReplies(unreadFeedbackReplies as FeedbackReply[]);
      } else {
        setFeedbackReplies([]);
      }

      // Load student feedback replies (ratings replies). This filters through the join rather than
      // listing the user's attempt ids, which made the URL too long for anyone with many attempts.
      const { data: allStudentReplies, error: studentRepliesError } = await supabase
        .from("student_feedback_replies")
        .select(`
          id,
          reply_text,
          created_at,
          replied_by,
          rating_id,
          profiles!student_feedback_replies_replied_by_fkey (
            name,
            role
          ),
          ratings!student_feedback_replies_rating_id_fkey!inner (
            experience_text,
            improvement_feedback,
            attempts!ratings_attempt_id_fkey!inner (
              user_id,
              questions (
                title
              )
            )
          )
        `)
        .eq("ratings.attempts.user_id", userId);

      if (studentRepliesError) {
        console.error("Error loading student feedback replies:", studentRepliesError);
        throw studentRepliesError;
      }

      // Filter out replies that have been read
      const { data: readStudentReplies } = await supabase
        .from("student_feedback_reply_reads")
        .select("reply_id")
        .eq("user_id", userId);

      const readStudentReplyIds = new Set(
        readStudentReplies?.map((r) => r.reply_id) || []
      );

      const unreadStudentReplies =
        allStudentReplies?.filter(
          (reply) => !readStudentReplyIds.has(reply.id)
        ) || [];

      setStudentFeedbackReplies(unreadStudentReplies as StudentFeedbackReply[]);

    } catch (error) {
      console.error("Error loading unread replies:", error);
      toast.error("Failed to load unread replies");
    } finally {
      setLoading(false);
    }
  };

  const markAsRead = async (replyId: string) => {
    try {
      const { error } = await supabase
        .from("discussion_reply_reads")
        .insert({
          user_id: userId,
          reply_id: replyId,
        });

      if (error) throw error;

      toast.success("Marked as read");
      await loadUnreadReplies();
    } catch (error) {
      console.error("Error marking reply as read:", error);
      toast.error("Failed to mark as read");
    }
  };

  const markFeedbackReplyAsRead = async (replyId: string) => {
    try {
      const { error } = await supabase
        .from("user_feedback_reply_reads")
        .insert({
          user_id: userId,
          reply_id: replyId,
        });

      if (error) throw error;

      toast.success("Marked as read");
      await loadUnreadReplies();
    } catch (error) {
      console.error("Error marking feedback reply as read:", error);
      toast.error("Failed to mark as read");
    }
  };

  const markStudentFeedbackReplyAsRead = async (replyId: string) => {
    try {
      const { error } = await supabase
        .from("student_feedback_reply_reads")
        .insert({
          user_id: userId,
          reply_id: replyId,
        });

      if (error) throw error;

      toast.success("Marked as read");
      await loadUnreadReplies();
    } catch (error) {
      console.error("Error marking student feedback reply as read:", error);
      toast.error("Failed to mark as read");
    }
  };

  const openReplyDialog = (type: 'student' | 'user' | 'discussion', id: string, ratingId?: string, feedbackId?: string) => {
    setReplyingTo({ type, id, ratingId, feedbackId });
    setReplyText("");
    setReplyDialogOpen(true);
  };

  const handleSubmitReply = async () => {
    if (!replyingTo || !replyText.trim()) return;

    setSubmitting(true);
    try {
      if (replyingTo.type === 'student') {
        const { error } = await supabase
          .from("student_feedback_replies")
          .insert({
            rating_id: replyingTo.ratingId!,
            reply_text: replyText,
            replied_by: userId,
            parent_reply_id: replyingTo.id,
          });

        if (error) throw error;
      } else if (replyingTo.type === 'user') {
        const { error } = await supabase
          .from("user_feedback_replies")
          .insert({
            feedback_id: replyingTo.feedbackId!,
            reply_text: replyText,
            replied_by: userId,
            parent_reply_id: replyingTo.id,
          });

        if (error) throw error;
      } else if (replyingTo.type === 'discussion') {
        const { data: discussionData } = await supabase
          .from("question_discussions")
          .select("question_id")
          .eq("id", replyingTo.id)
          .single();

        if (!discussionData) throw new Error("Discussion not found");

        const { error } = await supabase
          .from("question_discussions")
          .insert({
            question_id: discussionData.question_id,
            comment_text: replyText,
            user_id: userId,
            parent_comment_id: replyingTo.id,
          });

        if (error) throw error;
      }

      toast.success("Reply sent successfully");
      setReplyDialogOpen(false);
      setReplyText("");
      setReplyingTo(null);
      await loadUnreadReplies();
    } catch (error) {
      console.error("Error submitting reply:", error);
      toast.error("Failed to send reply");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5" />
            Unread Replies
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex justify-center py-4">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (replies.length === 0 && feedbackReplies.length === 0 && studentFeedbackReplies.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5" />
            Unread Replies
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No new replies to your comments or feedback
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5" />
          Unread Replies ({replies.length + feedbackReplies.length + studentFeedbackReplies.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Student Feedback Replies (from practice sessions) */}
        {studentFeedbackReplies.map((reply) => (
          <Card key={reply.id} className="bg-muted/30">
            <CardContent className="pt-4 space-y-3">
              {/* Question Title */}
              <div className="text-xs text-muted-foreground">
                Reply to your practice feedback: <span className="font-semibold">{reply.ratings?.attempts?.questions?.title || "Unknown Question"}</span>
              </div>

              {/* Original Feedback */}
              <div className="pl-3 border-l-2 border-muted">
                <p className="text-xs text-muted-foreground mb-1">Your feedback:</p>
                <p className="text-sm line-clamp-2">
                  {reply.ratings?.experience_text || reply.ratings?.improvement_feedback || "No feedback text"}
                </p>
              </div>

              {/* Reply */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm">{reply.profiles?.name}</span>
                  <Badge variant="default" className="text-xs bg-primary">
                    {reply.profiles?.role}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatDistanceToNow(new Date(reply.created_at), { addSuffix: true })}
                  </span>
                </div>
                <p className="text-sm">{reply.reply_text}</p>
              </div>

              {/* Actions */}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => markStudentFeedbackReplyAsRead(reply.id)}
                  className="flex items-center gap-2"
                >
                  <Eye className="h-4 w-4" />
                  Mark as Read
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openReplyDialog('student', reply.id, reply.rating_id)}
                  className="flex items-center gap-2"
                >
                  <Reply className="h-4 w-4" />
                  Reply
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}

        {/* User Feedback Replies (from feedback dialog) */}
        {feedbackReplies.map((reply) => (
          <Card key={reply.id} className="bg-muted/30">
            <CardContent className="pt-4 space-y-3">
              {/* Feedback Title */}
              <div className="text-xs text-muted-foreground">
                Reply to your feedback: <span className="font-semibold">{reply.user_feedback.title}</span>
              </div>

              {/* Original Feedback */}
              <div className="pl-3 border-l-2 border-muted">
                <p className="text-xs text-muted-foreground mb-1">Your feedback:</p>
                <p className="text-sm line-clamp-2">{reply.user_feedback.description}</p>
              </div>

              {/* Reply */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm">{reply.profiles?.name}</span>
                  <Badge variant="default" className="text-xs bg-primary">
                    {reply.profiles?.role}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatDistanceToNow(new Date(reply.created_at), { addSuffix: true })}
                  </span>
                </div>
                <p className="text-sm">{reply.reply_text}</p>
              </div>

              {/* Actions */}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => markFeedbackReplyAsRead(reply.id)}
                  className="flex items-center gap-2"
                >
                  <Eye className="h-4 w-4" />
                  Mark as Read
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openReplyDialog('user', reply.id, undefined, reply.feedback_id)}
                  className="flex items-center gap-2"
                >
                  <Reply className="h-4 w-4" />
                  Reply
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}

        {/* Question Discussion Replies */}
        {replies.map((reply) => (
          <Card key={reply.id} className="bg-muted/30">
            <CardContent className="pt-4 space-y-3">
              {/* Question Title */}
              <div className="text-xs text-muted-foreground">
                Question: {reply.questions?.title}
              </div>

              {/* Original Comment */}
              <div className="pl-3 border-l-2 border-muted">
                <p className="text-xs text-muted-foreground mb-1">Your comment:</p>
                <p className="text-sm line-clamp-2">{reply.original_comment?.comment_text}</p>
              </div>

              {/* Reply */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm">
                    {reply.is_anonymous ? "Anonymous" : reply.profiles?.name}
                  </span>
                  {!reply.is_anonymous && (
                    <>
                      {reply.profiles?.role === "creator" || reply.profiles?.role === "admin" ? (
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
                    {formatDistanceToNow(new Date(reply.created_at), { addSuffix: true })}
                  </span>
                </div>
                <p className="text-sm">{reply.comment_text}</p>
              </div>

              {/* Actions */}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => markAsRead(reply.id)}
                  className="flex items-center gap-2"
                >
                  <Eye className="h-4 w-4" />
                  Mark as Read
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => window.open(`/practice/${reply.question_id}?question=${reply.question_id}`, '_blank')}
                >
                  View Discussion
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openReplyDialog('discussion', reply.id)}
                  className="flex items-center gap-2"
                >
                  <Reply className="h-4 w-4" />
                  Reply
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </CardContent>

      {/* Reply Dialog */}
      <Dialog open={replyDialogOpen} onOpenChange={setReplyDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reply to Comment</DialogTitle>
            <DialogDescription>
              Write your response below
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Type your reply..."
            rows={4}
            disabled={submitting}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setReplyDialogOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSubmitReply}
              disabled={!replyText.trim() || submitting}
              className="flex items-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Send Reply
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};
