import { useEffect, useState, useRef, useCallback } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { getDemoQuestion } from "@/lib/questionAccess";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { 
  ArrowLeft, 
  Lightbulb, 
  LogIn, 
  AlertCircle, 
  ChevronRight,
  Camera,
  Clock
} from "lucide-react";
import { toast } from "sonner";
import { LatexRenderer } from "@/components/LatexRenderer";
import { ContentRenderer } from "@/components/ContentRenderer";
import { Stopwatch } from "@/components/Stopwatch";
import { ImageUpload } from "@/components/ImageUpload";
import { VoiceTutor } from "@/components/VoiceTutor";
import logo from "@/assets/logo.png";

const DEMO_SESSION_LIMIT_SECONDS = 120; // 2 minute limit for demo

interface Hint {
  text: string;
  format?: string;
}

interface Question {
  id: string;
  title: string;
  question_text: string;
  question_format: string | null;
  hints: Hint[];
  hint_images: any;
  model_answer: string;
  answer_format: string | null;
  difficulty_hint: number | null;
}

const Demo = () => {
  const [searchParams] = useSearchParams();
  const [question, setQuestion] = useState<Question | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentHintIndex, setCurrentHintIndex] = useState(-1);
  const [startTime] = useState(Date.now());
  const [currentDuration, setCurrentDuration] = useState(0);
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [showModelAnswer, setShowModelAnswer] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);
  
  // Demo session limiting
  const [demoSessionActive, setDemoSessionActive] = useState(false);
  const [demoTimeRemaining, setDemoTimeRemaining] = useState(DEMO_SESSION_LIMIT_SECONDS);
  const [demoSessionEnded, setDemoSessionEnded] = useState(false);
  const demoTimerRef = useRef<NodeJS.Timeout | null>(null);
  const sendImageToTutorRef = useRef<((imageBase64: string) => Promise<void>) | null>(null);

  useEffect(() => {
    loadQuestion();
  }, [searchParams]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setIsSignedIn(!!session));
  }, []);

  const loadQuestion = async () => {
    const questionId = searchParams.get("question");
    
    if (!questionId) {
      setLoading(false);
      return;
    }

    try {
      const data = await getDemoQuestion(questionId);

      if (!data) {
        toast.error("Question not found");
        setLoading(false);
        return;
      }

      let parsedHints: Hint[] = [];
      if (Array.isArray(data.hints)) {
        parsedHints = data.hints.map((h: any) => ({
          text: typeof h === 'string' ? h : (h?.text || ''),
          format: h?.format
        }));
      }

      setQuestion({
        id: data.id,
        title: data.title,
        question_text: data.question_text,
        question_format: data.question_format,
        hints: parsedHints,
        hint_images: data.hint_images,
        model_answer: data.model_answer,
        answer_format: data.answer_format,
        difficulty_hint: data.difficulty_hint
      });
    } catch (error) {
      console.error("Error loading question:", error);
      toast.error("Failed to load question");
    } finally {
      setLoading(false);
    }
  };

  // Demo session timer
  useEffect(() => {
    if (demoSessionActive && demoTimeRemaining > 0) {
      demoTimerRef.current = setInterval(() => {
        setDemoTimeRemaining(prev => {
          if (prev <= 1) {
            // Time's up
            setDemoSessionActive(false);
            setDemoSessionEnded(true);
            toast.info("Demo session time limit reached. Sign up for unlimited access!");
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    
    return () => {
      if (demoTimerRef.current) {
        clearInterval(demoTimerRef.current);
      }
    };
  }, [demoSessionActive]);

  const handleDemoSessionStart = useCallback(() => {
    setDemoSessionActive(true);
    setDemoTimeRemaining(DEMO_SESSION_LIMIT_SECONDS);
    setDemoSessionEnded(false);
  }, []);

  const handleDemoSessionDone = useCallback(() => {
    setDemoSessionActive(false);
    if (demoTimerRef.current) {
      clearInterval(demoTimerRef.current);
    }
  }, []);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const showNextHint = () => {
    if (!question) return;

    const nextIndex = currentHintIndex + 1;
    if (nextIndex < question.hints.length) {
      setCurrentHintIndex(nextIndex);
      toast.info(`Hint ${nextIndex + 1} of ${question.hints.length}`);
    } else {
      toast.info("No more hints available");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Loading demo...</div>
      </div>
    );
  }

  if (!question) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-4">
        <p className="text-muted-foreground">No demo question selected.</p>
        <Button asChild>
          <Link to="/">Back to Home</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-card sticky top-0 z-10">
        <div className="container mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4 pl-24">
              <Link to="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
                <img src={logo} alt="Socratone" className="h-10 w-10" />
              </Link>
              <div>
                <h1 className="text-lg font-bold">{question.title}</h1>
                <div className="flex gap-2 mt-1">
                  <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/30">
                    Demo Mode
                  </Badge>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-4">
              {question.difficulty_hint && (
                <Badge variant="secondary">
                  Difficulty: {question.difficulty_hint}/5
                </Badge>
              )}
              <Button asChild size="sm" variant="outline" className="gap-2">
                <Link to="/auth?src=demo">
                  <LogIn className="h-4 w-4" />
                  Sign up
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6">
        {/* Demo Mode Info */}
        <Alert className="mb-6 bg-amber-50 border-amber-200 dark:bg-amber-950 dark:border-amber-800">
          <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <AlertDescription className="text-sm text-amber-800 dark:text-amber-200">
            <strong>Demo Mode:</strong> You're trying a sample question, with 2 minutes of the AI Voice Tutor. Sign up for unlimited sessions and the full question library.
          </AlertDescription>
        </Alert>

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Left Column - Question and Hints */}
          <div className="space-y-4">
            {/* Stopwatch */}
            <Stopwatch 
              startTime={startTime} 
              initialSeconds={0}
              onTimeUpdate={setCurrentDuration}
            />

            {/* Question Card */}
            <Card>
              <CardContent className="pt-6">
                <h2 className="text-xl font-bold mb-3">{question.title}</h2>
                <div className="prose prose-sm max-w-none">
                  {question.question_format === 'latex' ? (
                    <LatexRenderer content={question.question_text} />
                  ) : (
                    <div className="whitespace-pre-wrap">{question.question_text}</div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* AI Tutor - Time Limited Demo */}
            {!demoSessionEnded ? (
              <Card className="border-primary/20 bg-primary/5">
                <CardContent className="pt-6">
                  {demoSessionActive && (
                    <div className="mb-4 p-3 bg-amber-50 dark:bg-amber-950/30 rounded-lg border border-amber-200 dark:border-amber-800">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
                          <Clock className="h-4 w-4" />
                          <span className="text-sm font-medium">Demo Time Remaining</span>
                        </div>
                        <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
                          {formatTime(demoTimeRemaining)}
                        </span>
                      </div>
                      <Progress 
                        value={(demoTimeRemaining / DEMO_SESSION_LIMIT_SECONDS) * 100} 
                        className="h-2"
                      />
                    </div>
                  )}
                  
                  <VoiceTutor
                    questionText={question.question_text}
                    autoStart={false}
                    whiteboardImageRef={sendImageToTutorRef}
                    readQuestionAtStart={true}
                    demoQuestionId={question.id}
                    onConnect={handleDemoSessionStart}
                    onDone={handleDemoSessionDone}
                  />
                  
                  {!demoSessionActive && (
                    <p className="text-xs text-muted-foreground mt-4 text-center">
                      Demo sessions are limited to 2 minutes. Sign up for unlimited access.
                    </p>
                  )}
                </CardContent>
              </Card>
            ) : (
              <Card className="border-primary/20 bg-primary/5">
                <CardContent className="pt-6 text-center">
                  <h2 className="text-xl font-bold mb-2">Demo Session Complete</h2>
                  <p className="text-muted-foreground mb-4">
                    You've used your 2-minute demo session. Sign up for unlimited AI tutoring!
                  </p>
                  <Button asChild size="lg">
                    <Link to="/auth?src=demo">
                      <LogIn className="h-4 w-4 mr-2" />
                      Sign up for unlimited access
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Hints Section */}
            <Card>
              <CardContent className="pt-6">
                <h3 className="font-semibold mb-4">Hints</h3>
                
                <div className="space-y-4">
                  <Button
                    variant="outline"
                    onClick={showNextHint}
                    disabled={!question.hints || question.hints.length === 0 || currentHintIndex >= question.hints.length - 1}
                    className="w-full sm:w-auto"
                  >
                    <Lightbulb className="h-4 w-4 mr-2" />
                    {currentHintIndex === -1 
                      ? `Show First Hint (1/${question.hints.length})`
                      : currentHintIndex < question.hints.length - 1 
                        ? `Show Next Hint (${currentHintIndex + 2}/${question.hints.length})`
                        : 'All Hints Revealed'}
                  </Button>

                  {/* Display revealed hints */}
                  {currentHintIndex >= 0 && (
                    <div className="mt-4 space-y-3">
                      {question.hints.slice(0, currentHintIndex + 1).map((hint, index) => {
                        const hintFormat = hint.format || 'plain';
                        const hintImages = question.hint_images?.[index] || [];
                        
                        return (
                          <div key={index} className="p-4 bg-accent/10 border border-accent/20 rounded-lg">
                            <h4 className="font-semibold text-sm mb-2 text-accent-foreground">
                              Hint {index + 1}:
                            </h4>
                            <ContentRenderer 
                              text={hint.text}
                              format={hintFormat as 'plain' | 'latex'}
                              images={hintImages}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Reveal Answer Button */}
                  <div className="pt-4 border-t">
                    <Button
                      onClick={() => setShowModelAnswer(true)}
                      className="w-full"
                      size="lg"
                      disabled={showModelAnswer}
                    >
                      {showModelAnswer ? 'Answer Revealed Below' : 'Reveal Model Answer'}
                      <ChevronRight className="h-4 w-4 ml-2" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Model Answer */}
            {showModelAnswer && (
              <Card className="border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-950/20">
                <CardContent className="pt-6">
                  <h3 className="font-semibold mb-4 text-green-800 dark:text-green-200">Model Answer</h3>
                  <div className="prose prose-sm max-w-none">
                    {question.answer_format === 'latex' ? (
                      <LatexRenderer content={question.model_answer} />
                    ) : (
                      <div className="whitespace-pre-wrap">{question.model_answer}</div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right Column - Image Upload and CTA */}
          <div className="space-y-4">
            <Card>
              <CardContent className="pt-6">
                <h3 className="font-semibold mb-4 flex items-center gap-2">
                  <Camera className="h-4 w-4" />
                  Upload Your Work
                </h3>
                
                {isSignedIn ? (
                  <>
                    <ImageUpload
                      images={uploadedImages}
                      studentWorkQuestionId={question?.id ?? "other"}
                      onImagesChange={setUploadedImages}
                      maxImages={5}
                    />

                    <p className="text-xs text-muted-foreground mt-4">
                      Take a photo or upload an image of your written work.
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Sign up to upload photos of your written work.
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Sign up prompt */}
            <Card className="bg-primary/5 border-primary/20">
              <CardContent className="pt-6 text-center">
                <h3 className="text-lg font-medium text-foreground mb-2">Want to continue learning?</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Sign up to access the full library of questions, track your progress, and get personalized AI feedback.
                </p>
                <Button asChild>
                  <Link to="/auth?src=demo">Create your free account</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Demo;
