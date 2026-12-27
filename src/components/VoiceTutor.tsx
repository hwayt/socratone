import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Mic, Loader2, Hourglass } from 'lucide-react';
import { toast } from 'sonner';
import { RealtimeChat } from '@/utils/RealtimeAudio';
import { TAKE_YOUR_TIME_AFTER_MS, THINKING_HOLD_MAX_MS } from '@/config/voice';
import { LatexRenderer } from './LatexRenderer';
import { speakableText } from "@/lib/inlineImages";

interface TranscriptTurn {
  id: string;
  userText: string;
  assistantText: string;
}

interface VoiceTutorProps {
  questionText: string;
  readableQuestionText?: string; // Optional: text to read aloud (defaults to questionText if not provided)
  onTranscriptUpdate?: (transcript: Array<{role: string, text: string}>) => void;
  onDone?: () => void;
  onConnect?: () => void; // Called when connection is established
  autoStart?: boolean;
  whiteboardImageRef?: React.MutableRefObject<((imageBase64: string) => Promise<void>) | null>;
  readQuestionAtStart?: boolean;
  questionId?: string;
  demoQuestionId?: string; // Set on /demo, which works without an account
}

export const VoiceTutor = ({
  questionText, 
  readableQuestionText,
  onTranscriptUpdate,
  onDone,
  onConnect,
  autoStart = false,
  whiteboardImageRef,
  readQuestionAtStart = true,
  questionId,
  demoQuestionId
}: VoiceTutorProps) => {
  // Use readableQuestionText for reading aloud, fallback to full questionText
  // Images are shown on screen; the tutor gets a spoken cue instead of the \includegraphics command
  const textToRead = speakableText(readableQuestionText || questionText);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [currentTurnId, setCurrentTurnId] = useState<string | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [showTakeYourTime, setShowTakeYourTime] = useState(false);
  const chatRef = useRef<RealtimeChat | null>(null);
  const takeYourTimeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopSilenceTimer = () => {
    if (takeYourTimeTimer.current) clearTimeout(takeYourTimeTimer.current);
    takeYourTimeTimer.current = null;
    setShowTakeYourTime(false);
  };

  const startSilenceTimer = () => {
    stopSilenceTimer();
    takeYourTimeTimer.current = setTimeout(() => setShowTakeYourTime(true), TAKE_YOUR_TIME_AFTER_MS);
  };

  useEffect(() => {
    return () => {
      if (chatRef.current) {
        chatRef.current.disconnect();
      }
      if (takeYourTimeTimer.current) clearTimeout(takeYourTimeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (autoStart && !isConnected && !isConnecting) {
      startConversation();
    }
  }, [autoStart]);

  const toggleThinking = () => {
    if (!chatRef.current) return;
    if (isThinking) {
      chatRef.current.releaseReply();
      setIsThinking(false);
    } else {
      chatRef.current.holdReply();
      setIsThinking(true);
    }
  };

  // Lets the AI reply again if the student forgets to press "I'm done"
  useEffect(() => {
    if (!isThinking) return;
    const timer = setTimeout(() => {
      chatRef.current?.releaseReply();
      setIsThinking(false);
      toast.info("The tutor can reply again now. Press \"I'm still thinking\" if you need longer.");
    }, THINKING_HOLD_MAX_MS);
    return () => clearTimeout(timer);
  }, [isThinking]);

  const canShowThinkingButton = isConnected && !isPaused && (chatRef.current?.canHoldReply() ?? false);

  // T toggles "I'm still thinking", unless the student is typing somewhere
  useEffect(() => {
    if (!canShowThinkingButton || isSpeaking) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 't' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      toggleThinking();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canShowThinkingButton, isSpeaking, isThinking]);

  const handleMessage = (event: any) => {
    if (event.type === 'input_audio_buffer.speech_started' || event.type === 'response.created') {
      stopSilenceTimer();
    } else if (
      event.type === 'input_audio_buffer.speech_stopped' ||
      event.type === 'response.done'
    ) {
      startSilenceTimer();
    }

    if (event.type === 'input_audio_buffer.speech_started') {
      console.log('User started speaking');
      // Create a new turn when user starts speaking
      const newTurnId = `turn-${Date.now()}`;
      setCurrentTurnId(newTurnId);
      setTurns(prev => [...prev, { id: newTurnId, userText: '', assistantText: '' }]);
    } else if (event.type === 'conversation.item.input_audio_transcription.completed') {
      console.log('User transcript completed:', event.transcript);
      
      setTurns(prev => {
        // Check if we have a current turn, if not create one
        let turnId = currentTurnId;
        let updated = [...prev];
        
        if (!turnId || !prev.find(t => t.id === turnId)) {
          // No turn exists, create one now
          turnId = `turn-${Date.now()}`;
          setCurrentTurnId(turnId);
          updated = [...prev, { id: turnId, userText: event.transcript, assistantText: '' }];
        } else {
          // Update existing turn
          updated = prev.map(turn => 
            turn.id === turnId 
              ? { ...turn, userText: event.transcript }
              : turn
          );
        }
        
        // Notify parent of transcript update
        const flatTranscript = updated.flatMap(t => [
          { role: 'user', text: t.userText },
          { role: 'assistant', text: t.assistantText }
        ]).filter(m => m.text);
        onTranscriptUpdate?.(flatTranscript);
        return updated;
      });
    } else if (event.type === 'response.output_audio_transcript.delta' || event.type === 'response.audio_transcript.delta') {
      setIsSpeaking(true);
      
      setTurns(prev => {
        // Find the most recent turn to append assistant text to
        if (prev.length === 0) {
          // No turns exist yet, create one for the assistant
          const newTurnId = `turn-${Date.now()}`;
          const newTurn = { id: newTurnId, userText: '', assistantText: event.delta };
          setCurrentTurnId(newTurnId);
          return [newTurn];
        }
        
        // Append to the last turn
        const updated = [...prev];
        const lastTurn = updated[updated.length - 1];
        updated[updated.length - 1] = {
          ...lastTurn,
          assistantText: lastTurn.assistantText + event.delta
        };
        
        return updated;
      });
    } else if (event.type === 'response.output_audio_transcript.done' || event.type === 'response.audio_transcript.done') {
      setIsSpeaking(false);
      // Finalize the turn
      setTurns(prev => {
        const flatTranscript = prev.flatMap(t => [
          { role: 'user', text: t.userText },
          { role: 'assistant', text: t.assistantText }
        ]).filter(m => m.text);
        onTranscriptUpdate?.(flatTranscript);
        return prev;
      });
      
      // Check if the AI indicated the answer is correct
      setTurns(prev => {
        const lastTurn = prev[prev.length - 1];
        if (lastTurn?.assistantText.includes("You've got it! You can now move on to the next question.")) {
          console.log("Correct answer detected, auto-terminating...");
          setTimeout(() => {
            handleDone();
          }, 2000);
        }
        return prev;
      });
    } else if (event.type === 'input_audio_buffer.speech_stopped') {
      console.log('User stopped speaking');
    } else if (event.type === 'response.done') {
      setIsSpeaking(false);
      setTurns(prev => {
        const flatTranscript = prev.flatMap(t => [
          { role: 'user', text: t.userText },
          { role: 'assistant', text: t.assistantText }
        ]).filter(m => m.text);
        onTranscriptUpdate?.(flatTranscript);
        return prev;
      });
    }
  };

  const startConversation = async () => {
    if (isConnecting) return;
    
    setIsConnecting(true);
    try {
      chatRef.current = new RealtimeChat(
        handleMessage,
        (error) => {
          console.error('Chat error:', error);
          toast.error(error.message || 'Connection error');
          setIsConnected(false);
          setIsConnecting(false);
        }
      );
      
      // The server builds the tutor's instructions from the question id; the browser sends nothing else
      await chatRef.current.init(questionId, demoQuestionId);
      setIsConnected(true);
      onConnect?.(); // Notify parent that connection is established
      
      // Wait for the data channel/websocket to be fully ready, then optionally ask AI to read the question
      if (readQuestionAtStart) {
        (async () => {
          try {
            await chatRef.current?.waitForReady();
            await chatRef.current?.sendTextMessage(`Please read this question aloud to me: ${textToRead}`);
          } catch (error) {
            console.error('Error sending initial message:', error);
          }
        })();
        toast.success("Connected! The AI will read the question to you.");
      } else {
        toast.success("Connected! Start speaking when you're ready.");
      }
    } catch (error) {
      console.error('Error starting conversation:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to start conversation');
      // Release the microphone if the connection failed after it was opened
      chatRef.current?.disconnect();
      chatRef.current = null;
      setIsConnected(false);
    } finally {
      setIsConnecting(false);
    }
  };

  const handlePause = () => {
    if (chatRef.current) {
      chatRef.current.pause();
    }
    stopSilenceTimer();
    setIsPaused(true);
    toast.info("Conversation paused");
  };

  const handleResume = () => {
    if (chatRef.current) {
      chatRef.current.resume();
    }
    startSilenceTimer();
    setIsPaused(false);
    toast.success("Conversation resumed");
  };

  const handleDone = () => {
    if (chatRef.current) {
      chatRef.current.disconnect();
      chatRef.current = null;
    }
    stopSilenceTimer();
    setIsThinking(false);
    setIsConnected(false);
    setIsSpeaking(false);
    setIsPaused(false);

    if (onDone) {
      onDone();
    } else {
      toast.info("Session completed");
    }
  };

  const sendWhiteboardImage = async (imageBase64: string) => {
    if (!chatRef.current || !isConnected) {
      toast.error("Not connected to AI interviewer");
      return;
    }

    const loadingToast = toast.loading("The tutor is reading your work...");

    try {
      const isWhiteboard = imageBase64.startsWith('data:image/png;base64,iVBORw0K');
      
      // Add immediate user message to transcript
      const imageNote = isWhiteboard 
        ? "[Showing whiteboard to interviewer]" 
        : "[Showing uploaded work to interviewer]";
      
      // Add image note as a new turn
      const imageTurnId = `turn-image-${Date.now()}`;
      setTurns(prev => {
        const updated = [...prev, { id: imageTurnId, userText: imageNote, assistantText: '' }];
        const flatTranscript = updated.flatMap(t => [
          { role: 'user', text: t.userText },
          { role: 'assistant', text: t.assistantText }
        ]).filter(m => m.text);
        onTranscriptUpdate?.(flatTranscript);
        return updated;
      });
      setCurrentTurnId(imageTurnId);

      // Upload image and get AI analysis via edge function
      const { supabase } = await import('@/integrations/supabase/client');
      const response = await supabase.functions.invoke('upload-student-work', {
        body: {
          questionId: questionId ?? 'other',
          imageBase64: imageBase64,
          sessionId: Date.now().toString(),
          transcript: turns.flatMap(t => [
            { role: 'user', text: t.userText },
            { role: 'assistant', text: t.assistantText }
          ]).filter(m => m.text)
        }
      });

      if (response.error) {
        throw new Error(response.error.message || 'Failed to upload image');
      }

      const { analysis, imageUrl } = response.data;
      console.log('Image uploaded:', imageUrl);
      console.log('AI analysis:', analysis);

      // Send the analysis to the Realtime conversation as context
      const contextMessage = isWhiteboard
        ? `The student has just shown me their whiteboard work. Here's what I can see: ${analysis}\n\nPlease respond naturally as if you're seeing this work directly, and provide feedback or ask follow-up questions about their approach.`
        : `The student has uploaded an image of their work. Here's what I can see: ${analysis}\n\nPlease respond naturally as if you're seeing this work directly, and provide feedback or ask follow-up questions about their approach.`;

      await chatRef.current.sendTextMessage(contextMessage);

      toast.dismiss(loadingToast);
      toast.success("The tutor has reviewed your work!");
      
    } catch (error) {
      console.error('Error sending image:', error);
      toast.dismiss(loadingToast);
      toast.error(error instanceof Error ? error.message : 'Failed to send image to interviewer');
    }
  };

  useEffect(() => {
    if (whiteboardImageRef) {
      whiteboardImageRef.current = sendWhiteboardImage;
    }
  }, [isConnected, whiteboardImageRef]);

  return (
    <Card className="mt-4 ai-tutor-card">
      <CardContent className="pt-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold">AI Voice Tutor</h3>
          <div className="flex gap-2">
            {!isConnected ? (
              <Button
                onClick={startConversation}
                disabled={isConnecting}
                size="sm"
              >
                {isConnecting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Connecting...
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4 mr-2" />
                    Start Conversation
                  </>
                )}
              </Button>
            ) : (
              <div className="flex gap-2">
                {!isPaused ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handlePause}
                    className="pause-button"
                  >
                    Pause
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    onClick={handleResume}
                  >
                    Resume
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={handleDone}
                >
                  Done
                </Button>
              </div>
            )}
          </div>
        </div>

        {isSpeaking && (
          <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-lg p-3 mb-4">
            <div className="flex items-center gap-3">
              <div className="h-3 w-3 bg-amber-500 rounded-full animate-pulse flex-shrink-0"></div>
              <div className="flex-1">
                <div className="text-sm font-semibold text-amber-900 dark:text-amber-100">
                  AI is speaking - Please wait
                </div>
                <div className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">
                  The AI cannot hear you while it's speaking. You can speak when this message disappears.
                </div>
              </div>
            </div>
          </div>
        )}

        {isConnected && !isPaused && !isSpeaking && (
          <div className="flex flex-wrap items-center justify-between gap-3 border rounded-lg p-3 mb-4">
            <div className="flex items-center gap-3">
              <div className="h-3 w-3 bg-emerald-500 rounded-full animate-pulse flex-shrink-0"></div>
              <div className="text-sm">
                {isThinking ? (
                  <span>Take as long as you need. The tutor will wait until you press "I'm done".</span>
                ) : showTakeYourTime ? (
                  <span>Take your time. There's no rush.</span>
                ) : (
                  <span>Listening. The tutor replies after a short pause.</span>
                )}
              </div>
            </div>
            {canShowThinkingButton && (
              <Button size="sm" variant={isThinking ? 'default' : 'outline'} onClick={toggleThinking}>
                <Hourglass className="h-4 w-4 mr-2" />
                {isThinking ? "I'm done (T)" : "I'm still thinking (T)"}
              </Button>
            )}
          </div>
        )}

        <div className="space-y-4 max-h-[300px] overflow-y-auto">
          {turns.map((turn) => (
            <div key={turn.id} className="space-y-2">
              {turn.userText && (
                <div className="p-3 rounded-lg bg-primary/10 ml-8">
                  <div className="text-xs font-semibold mb-1 text-muted-foreground">
                    You
                  </div>
                  <div className="text-sm">
                    {turn.userText.includes('[Showing') ? (
                      <span className="flex items-center gap-2 text-primary font-medium">
                        📸 {turn.userText}
                      </span>
                    ) : (
                      <LatexRenderer content={turn.userText} />
                    )}
                  </div>
                </div>
              )}
              {turn.assistantText && (
                <div className="p-3 rounded-lg bg-muted mr-8">
                  <div className="text-xs font-semibold mb-1 text-muted-foreground">
                    Tutor
                  </div>
                  <div className="text-sm">
                    <LatexRenderer content={turn.assistantText} />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        {turns.length === 0 && (
          <div className="text-sm text-muted-foreground text-center py-8">
            {isConnected 
              ? "Start speaking to discuss your approach with the AI tutor. It will listen and respond naturally."
              : "Click 'Start Conversation' to begin. The AI will guide you through the question with a natural conversation."}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
