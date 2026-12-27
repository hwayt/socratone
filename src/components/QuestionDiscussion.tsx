import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { MessageSquare, Send, ChevronDown, Trash2, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";

interface Discussion {
  id: string;
  comment_text: string;
  created_at: string;
  user_id: string;
  is_anonymous: boolean;
  parent_comment_id: string | null;
  profiles: {
    name: string;
    role: string;
  };
  replies?: Discussion[];
}

interface QuestionDiscussionProps {
  questionId: string;
}

export const QuestionDiscussion = ({ questionId }: QuestionDiscussionProps) => {
  const [discussions, setDiscussions] = useState<Discussion[]>([]);
  const [newComment, setNewComment] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [commentCount, setCommentCount] = useState(0);

  useEffect(() => {
    loadCurrentUser();
    loadCommentCount();
  }, []);

  useEffect(() => {
    // Set up realtime subscription for comment count
    const channel = supabase
      .channel(`question_discussions:${questionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'question_discussions',
          filter: `question_id=eq.${questionId}`,
        },
        () => {
          loadCommentCount();
          if (isOpen) {
            loadDiscussions();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [questionId, isOpen]);

  useEffect(() => {
    if (isOpen) {
      loadDiscussions();
    }
  }, [isOpen]);

  const loadCurrentUser = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setCurrentUserId(user?.id || null);
  };

  const loadCommentCount = async () => {
    try {
      const { count, error } = await supabase
        .from("question_discussions")
        .select("*", { count: 'exact', head: true })
        .eq("question_id", questionId);

      if (error) throw error;
      setCommentCount(count || 0);
    } catch (error) {
      console.error("Error loading comment count:", error);
    }
  };

  const loadDiscussions = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("question_discussions")
        .select(`
          id,
          comment_text,
          created_at,
          user_id,
          is_anonymous,
          parent_comment_id,
          profiles:user_id(name, role)
        `)
        .eq("question_id", questionId)
        .order("created_at", { ascending: true });

      if (error) throw error;

      // Organize comments into threads
      const topLevelComments: Discussion[] = [];
      const repliesMap = new Map<string, Discussion[]>();

      (data || []).forEach((comment) => {
        if (!comment.parent_comment_id) {
          topLevelComments.push({ ...comment, replies: [] });
        } else {
          if (!repliesMap.has(comment.parent_comment_id)) {
            repliesMap.set(comment.parent_comment_id, []);
          }
          repliesMap.get(comment.parent_comment_id)!.push(comment);
        }
      });

      // Attach replies to their parent comments
      topLevelComments.forEach((comment) => {
        comment.replies = repliesMap.get(comment.id) || [];
      });

      setDiscussions(topLevelComments);
    } catch (error) {
      console.error("Error loading discussions:", error);
      toast.error("Failed to load discussions");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!newComment.trim()) {
      toast.error("Please enter a comment");
      return;
    }

    if (!currentUserId) {
      toast.error("You must be logged in to comment");
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase
        .from("question_discussions")
        .insert({
          question_id: questionId,
          user_id: currentUserId,
          comment_text: newComment.trim(),
          is_anonymous: isAnonymous,
        });

      if (error) throw error;

      setNewComment("");
      setIsAnonymous(false);
      toast.success("Comment posted successfully");
      await loadCommentCount();
      await loadDiscussions();
    } catch (error) {
      console.error("Error posting comment:", error);
      toast.error("Failed to post comment");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (parentCommentId: string) => {
    if (!replyText.trim()) {
      toast.error("Please enter a reply");
      return;
    }

    if (!currentUserId) {
      toast.error("You must be logged in to reply");
      return;
    }

    try {
      const { error } = await supabase
        .from("question_discussions")
        .insert({
          question_id: questionId,
          user_id: currentUserId,
          comment_text: replyText.trim(),
          is_anonymous: isAnonymous,
          parent_comment_id: parentCommentId,
        });

      if (error) throw error;

      setReplyText("");
      setReplyingTo(null);
      setIsAnonymous(false);
      toast.success("Reply posted successfully");
      await loadCommentCount();
      await loadDiscussions();
    } catch (error) {
      console.error("Error posting reply:", error);
      toast.error("Failed to post reply");
    }
  };

  const handleDelete = async (discussionId: string) => {
    try {
      const { error } = await supabase
        .from("question_discussions")
        .delete()
        .eq("id", discussionId);

      if (error) throw error;

      toast.success("Comment deleted successfully");
      await loadCommentCount();
      await loadDiscussions();
    } catch (error) {
      console.error("Error deleting comment:", error);
      toast.error("Failed to delete comment");
    }
  };

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="mt-8">
      <Card>
        <CardHeader 
          className="cursor-pointer hover:bg-muted/50 transition-colors"
          onClick={() => setIsOpen(!isOpen)}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5" />
              <CardTitle>Discussion ({commentCount})</CardTitle>
            </div>
            <Button
              variant="outline"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(!isOpen);
              }}
              className="flex items-center gap-2"
            >
              {isOpen ? "Hide Discussion" : "Show Discussion"}
              <ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </Button>
          </div>
        </CardHeader>
        
        <CollapsibleContent>
          <CardContent className="space-y-4">
            {/* Comment Form */}
            {currentUserId ? (
              <form onSubmit={handleSubmit} className="space-y-3">
                {/* Public Warning */}
                <Alert className="bg-amber-50 border-amber-200 dark:bg-amber-950/20 dark:border-amber-800">
                  <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <AlertDescription className="text-sm text-amber-800 dark:text-amber-200">
                    <strong>Public Discussion:</strong> Your comment will be visible to all users. 
                    Use the checkbox below to hide your name if you prefer to remain anonymous.
                  </AlertDescription>
                </Alert>

                <Textarea
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Share your thoughts, ask a question, or discuss this problem..."
                  rows={3}
                />
                
                {/* Anonymous Checkbox */}
                <div className="flex items-center space-x-2">
                  <Checkbox 
                    id="anonymous" 
                    checked={isAnonymous}
                    onCheckedChange={(checked) => setIsAnonymous(checked as boolean)}
                  />
                  <Label 
                    htmlFor="anonymous" 
                    className="text-sm font-normal cursor-pointer"
                  >
                    Post anonymously (hide my name)
                  </Label>
                </div>

                <Button type="submit" disabled={submitting} className="flex items-center gap-2">
                  <Send className="h-4 w-4" />
                  Post Comment
                </Button>
              </form>
            ) : (
              <div className="text-sm text-muted-foreground text-center py-4">
                Please log in to join the discussion
              </div>
            )}

            {/* Comments List */}
            {loading ? (
              <div className="text-center py-4 text-muted-foreground">
                Loading discussions...
              </div>
            ) : discussions.length === 0 ? (
              <div className="text-center py-4 text-muted-foreground">
                No comments yet. Be the first to start the discussion!
              </div>
            ) : (
              <div className="space-y-3">
                {discussions.map((discussion) => (
                  <div key={discussion.id} className="space-y-2">
                    <Card className="bg-muted/30">
                      <CardContent className="pt-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 space-y-3">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm">
                                {discussion.is_anonymous ? "Anonymous" : (discussion.profiles?.name || "Anonymous")}
                              </span>
                              {!discussion.is_anonymous && (
                                <>
                                  {discussion.profiles?.role === "creator" || discussion.profiles?.role === "admin" ? (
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
                                {formatDistanceToNow(new Date(discussion.created_at), { addSuffix: true })}
                              </span>
                            </div>
                            <p className="text-sm whitespace-pre-wrap">{discussion.comment_text}</p>
                            
                            {currentUserId && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setReplyingTo(replyingTo === discussion.id ? null : discussion.id)}
                                className="text-xs"
                              >
                                Reply
                              </Button>
                            )}
                          </div>
                          {currentUserId === discussion.user_id && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDelete(discussion.id)}
                              className="h-8 w-8 p-0"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>

                        {/* Reply form */}
                        {replyingTo === discussion.id && (
                          <div className="mt-3 space-y-2 pl-4 border-l-2 border-muted">
                            <Textarea
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              placeholder="Write your reply..."
                              rows={2}
                            />
                            <div className="flex items-center gap-2">
                              <Button
                                size="sm"
                                onClick={() => handleReply(discussion.id)}
                                className="flex items-center gap-2"
                              >
                                <Send className="h-3 w-3" />
                                Post Reply
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setReplyingTo(null);
                                  setReplyText("");
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    {/* Replies */}
                    {discussion.replies && discussion.replies.length > 0 && (
                      <div className="ml-8 space-y-2">
                        {discussion.replies.map((reply) => (
                          <Card key={reply.id} className="bg-muted/50">
                            <CardContent className="pt-4">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex-1">
                                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                                    <span className="font-semibold text-sm">
                                      {reply.is_anonymous ? "Anonymous" : (reply.profiles?.name || "Anonymous")}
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
                                  <p className="text-sm whitespace-pre-wrap">{reply.comment_text}</p>
                                </div>
                                {currentUserId === reply.user_id && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleDelete(reply.id)}
                                    className="h-8 w-8 p-0"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                )}
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
};
