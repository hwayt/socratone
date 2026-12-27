import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Clock, Calendar, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { LatexRenderer } from "@/components/LatexRenderer";

interface Attempt {
  id: string;
  user_id: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  transcript: string | null;
  whiteboard_png: string | null;
  profiles: {
    name: string;
    email: string;
  };
  ratings?: {
    difficulty: number | null;
    question_quality: number | null;
    confidence: number | null;
    improvement_feedback: string | null;
    experience_text: string | null;
    ai_feedback_comments: string | null;
  } | null;
}

interface QuestionTranscriptsProps {
  questionId: string;
  questionTitle: string;
  questionText: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin: boolean;
}

export const QuestionTranscripts = ({
  questionId,
  questionTitle,
  questionText,
  open,
  onOpenChange,
  isAdmin
}: QuestionTranscriptsProps) => {
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAttempt, setSelectedAttempt] = useState<Attempt | null>(null);

  useEffect(() => {
    if (open) {
      loadAttempts();
    }
  }, [open, questionId]);

  const loadAttempts = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      let query = supabase
        .from("attempts")
        .select(`
          *,
          profiles (name, email),
          ratings (
            difficulty,
            question_quality,
            confidence,
            improvement_feedback,
            experience_text,
            ai_feedback_comments
          )
        `)
        .eq("question_id", questionId)
        .order("started_at", { ascending: false });

      // If not admin, only show own attempts
      if (!isAdmin) {
        query = query.eq("user_id", user.id);
      }

      const { data, error } = await query;

      if (error) throw error;

      setAttempts((data || []) as Attempt[]);
    } catch (error: any) {
      console.error("Error loading attempts:", error);
      toast.error("Failed to load transcripts");
    } finally {
      setLoading(false);
    }
  };

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return "N/A";
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  const parseTranscript = (transcriptStr: string | null) => {
    if (!transcriptStr) return [];
    try {
      return JSON.parse(transcriptStr);
    } catch {
      return [];
    }
  };

  if (selectedAttempt) {
    const transcript = parseTranscript(selectedAttempt.transcript);
    
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center gap-2 mb-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedAttempt(null)}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back
              </Button>
            </div>
            <DialogTitle>{questionTitle}</DialogTitle>
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              {isAdmin && (
                <span>Student: {selectedAttempt.profiles.name}</span>
              )}
              <span className="flex items-center gap-1">
                <Calendar className="h-4 w-4" />
                {formatDate(selectedAttempt.started_at)}
              </span>
              <span className="flex items-center gap-1">
                <Clock className="h-4 w-4" />
                {formatDuration(selectedAttempt.duration_seconds)}
              </span>
            </div>
          </DialogHeader>

          <div className="space-y-4 mt-4">
            <div>
              <h3 className="font-semibold mb-2">Question:</h3>
              <div className="prose prose-sm max-w-none">
                <LatexRenderer content={questionText} />
              </div>
            </div>

            {/* Student Feedback Section */}
            {selectedAttempt.ratings && (
              selectedAttempt.ratings.improvement_feedback || 
              selectedAttempt.ratings.experience_text || 
              selectedAttempt.ratings.ai_feedback_comments ||
              selectedAttempt.ratings.difficulty !== null
            ) && (
              <div className="space-y-3 bg-muted/30 p-4 rounded-lg">
                <h3 className="font-semibold">Student Feedback:</h3>
                
                {/* Star Ratings */}
                {(selectedAttempt.ratings.difficulty !== null || 
                  selectedAttempt.ratings.question_quality !== null || 
                  selectedAttempt.ratings.confidence !== null) && (
                  <div className="flex flex-wrap gap-4 text-sm">
                    {selectedAttempt.ratings.difficulty !== null && (
                      <Badge variant="secondary">
                        Difficulty: {selectedAttempt.ratings.difficulty}/5
                      </Badge>
                    )}
                    {selectedAttempt.ratings.question_quality !== null && (
                      <Badge variant="secondary">
                        Quality: {selectedAttempt.ratings.question_quality}/5
                      </Badge>
                    )}
                    {selectedAttempt.ratings.confidence !== null && (
                      <Badge variant="secondary">
                        Confidence: {selectedAttempt.ratings.confidence}/5
                      </Badge>
                    )}
                  </div>
                )}
                
                {/* Written Feedback */}
                {selectedAttempt.ratings.experience_text && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1">Experience:</p>
                    <p className="text-sm bg-background p-3 rounded-md">
                      {selectedAttempt.ratings.experience_text}
                    </p>
                  </div>
                )}
                
                {selectedAttempt.ratings.improvement_feedback && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1">Improvement Suggestions:</p>
                    <p className="text-sm bg-background p-3 rounded-md">
                      {selectedAttempt.ratings.improvement_feedback}
                    </p>
                  </div>
                )}
                
                {selectedAttempt.ratings.ai_feedback_comments && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1">AI Feedback Comments:</p>
                    <p className="text-sm bg-background p-3 rounded-md">
                      {selectedAttempt.ratings.ai_feedback_comments}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3">
              <h3 className="font-semibold">Conversation Transcript:</h3>
              {selectedAttempt.transcript && transcript.length > 0 ? (
                transcript.map((entry: any, index: number) => (
                  <div
                    key={index}
                    className={`p-3 rounded-lg ${
                      entry.role === 'user'
                        ? 'bg-primary/10 ml-8'
                        : entry.role === 'assistant'
                        ? 'bg-muted mr-8'
                        : 'bg-accent/10'
                    }`}
                  >
                    <p className="text-xs font-semibold mb-1 uppercase text-muted-foreground">
                      {entry.role === 'user' ? 'Student' : 
                       entry.role === 'assistant' ? 'AI Tutor' : 
                       entry.role === 'hint' ? 'Hint' : entry.role}
                    </p>
                    <div className="text-sm">
                      <LatexRenderer content={entry.text} />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground text-center py-4">
                  No transcript available for this attempt.
                </p>
              )}
            </div>

            {selectedAttempt.whiteboard_png && (
              <div>
                <h3 className="font-semibold mb-2">Whiteboard:</h3>
                <img 
                  src={selectedAttempt.whiteboard_png} 
                  alt="Whiteboard sketch"
                  className="border rounded-lg max-w-full"
                />
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Past Transcripts - {questionTitle}</DialogTitle>
          <p className="text-sm text-muted-foreground">
            View conversation transcripts from previous attempts
          </p>
        </DialogHeader>

        {loading ? (
          <div className="py-8 text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div>
            <p className="text-sm text-muted-foreground">Loading transcripts...</p>
          </div>
        ) : attempts.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-muted-foreground">
              No attempts found for this question yet.
            </p>
          </div>
        ) : (
          <div className="space-y-3 mt-4">
            {attempts.map((attempt) => {
              const transcript = parseTranscript(attempt.transcript);
              const messageCount = transcript.length;

              return (
                <Card
                  key={attempt.id}
                  className="cursor-pointer hover:shadow-md transition-shadow"
                  onClick={() => setSelectedAttempt(attempt)}
                >
                  <CardContent className="pt-4">
                    <div className="flex items-center justify-between">
                      <div className="flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                          {isAdmin && (
                            <span className="font-medium text-foreground">
                              {attempt.profiles.name}
                            </span>
                          )}
                          <span className="flex items-center gap-1">
                            <Calendar className="h-4 w-4" />
                            {formatDate(attempt.started_at)}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="h-4 w-4" />
                            {formatDuration(attempt.duration_seconds)}
                          </span>
                          {attempt.transcript && (
                            <Badge variant="outline">
                              {messageCount} messages
                            </Badge>
                          )}
                        </div>
                        {/* Show feedback indicators */}
                        {attempt.ratings && (
                          <div className="flex flex-wrap items-center gap-2">
                            {attempt.ratings.difficulty !== null && (
                              <Badge variant="secondary" className="text-xs">
                                Diff: {attempt.ratings.difficulty}/5
                              </Badge>
                            )}
                            {attempt.ratings.question_quality !== null && (
                              <Badge variant="secondary" className="text-xs">
                                Quality: {attempt.ratings.question_quality}/5
                              </Badge>
                            )}
                            {attempt.ratings.confidence !== null && (
                              <Badge variant="secondary" className="text-xs">
                                Conf: {attempt.ratings.confidence}/5
                              </Badge>
                            )}
                            {(attempt.ratings.improvement_feedback || 
                              attempt.ratings.experience_text || 
                              attempt.ratings.ai_feedback_comments) && (
                              <Badge variant="default" className="text-xs">
                                Has Written Feedback
                              </Badge>
                            )}
                          </div>
                        )}
                      </div>
                      <Button variant="outline" size="sm">
                        View
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
