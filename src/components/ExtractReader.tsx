import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Clock, FileText, ExternalLink, CheckCircle, AlertTriangle, Info } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { LatexRenderer } from "@/components/LatexRenderer";

interface ExtractReaderProps {
  extractTitle?: string | null;
  extractContent?: string | null;
  extractUrl?: string | null;
  extractDescription?: string | null;
  extractSubscriptionNeeded?: boolean | null;
  extractSubscriptionDetails?: string | null;
  extractTimeMinutes: number;
  extractInstructions?: string | null;
  onComplete: () => void;
}

export const ExtractReader = ({
  extractTitle,
  extractContent,
  extractUrl,
  extractDescription,
  extractSubscriptionNeeded,
  extractSubscriptionDetails,
  extractTimeMinutes,
  extractInstructions,
  onComplete,
}: ExtractReaderProps) => {
  const totalSeconds = extractTimeMinutes * 60;
  const [timeRemaining, setTimeRemaining] = useState(totalSeconds);
  const [canProceed, setCanProceed] = useState(false);

  useEffect(() => {
    if (timeRemaining <= 0) {
      setCanProceed(true);
      return;
    }

    const timer = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          setCanProceed(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [timeRemaining]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const progressPercentage = ((totalSeconds - timeRemaining) / totalSeconds) * 100;

  return (
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <Card className="border-purple-200 bg-purple-50/50 dark:border-purple-900 dark:bg-purple-950/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-purple-900 dark:text-purple-100">
              <FileText className="h-6 w-6" />
              {extractTitle || 'Pre-Reading: Extract'}
            </CardTitle>
            <CardDescription className="text-purple-800 dark:text-purple-200">
              Please read the extract carefully before proceeding to the question.
            </CardDescription>
          </CardHeader>
        </Card>

        {/* Timer Card */}
        <Card className={canProceed ? "border-green-200 bg-green-50/50 dark:border-green-900 dark:bg-green-950/20" : ""}>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Clock className={`h-5 w-5 ${canProceed ? 'text-green-600 dark:text-green-400' : 'text-orange-600 dark:text-orange-400'}`} />
                <span className="font-semibold">
                  {canProceed ? 'Reading time complete!' : 'Reading time remaining:'}
                </span>
              </div>
              <div className={`text-2xl font-bold tabular-nums ${canProceed ? 'text-green-600 dark:text-green-400' : 'text-orange-600 dark:text-orange-400'}`}>
                {canProceed ? <CheckCircle className="h-8 w-8" /> : formatTime(timeRemaining)}
              </div>
            </div>
            <Progress value={progressPercentage} className="h-2" />
            <p className="text-xs text-muted-foreground mt-2">
              {canProceed 
                ? 'You may now proceed to the question when ready.'
                : `You have ${extractTimeMinutes} minute${extractTimeMinutes !== 1 ? 's' : ''} to read and understand the extract.`
              }
            </p>
          </CardContent>
        </Card>

        {/* Instructions */}
        {extractInstructions && (
          <Alert>
            <FileText className="h-4 w-4" />
            <AlertDescription className="ml-2">
              <strong>Reading Instructions:</strong> {extractInstructions}
            </AlertDescription>
          </Alert>
        )}


        {/* Extract Content with Tabs */}
        {(extractContent || extractUrl) && (
          <Card>
            <CardHeader>
              <CardTitle>Extract Material</CardTitle>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue={extractContent ? "content" : "link"}>
                <TabsList className="grid w-full grid-cols-2">
                  {extractContent && <TabsTrigger value="content">Extract Text</TabsTrigger>}
                  {extractUrl && <TabsTrigger value="link">External Link</TabsTrigger>}
                </TabsList>
                
                {extractContent && (
                  <TabsContent value="content" className="space-y-4">
                    <div className="prose prose-sm dark:prose-invert max-w-none">
                      <LatexRenderer content={extractContent} className="font-serif text-base leading-relaxed" />
                    </div>
                  </TabsContent>
                )}
                
                {extractUrl && (
                  <TabsContent value="link" className="space-y-4">
                    {extractSubscriptionNeeded && (
                      <Alert className="border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/20">
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                        <AlertDescription className="ml-2">
                          <strong>Subscription Required:</strong> {extractSubscriptionDetails || "This extract requires a paid subscription to access."}
                        </AlertDescription>
                      </Alert>
                    )}
                    
                    <a
                      href={extractUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 text-primary hover:underline text-lg font-medium"
                    >
                      <ExternalLink className="h-5 w-5" />
                      Open extract in new tab
                    </a>
                    
                    {extractDescription && (
                      <Alert>
                        <Info className="h-4 w-4" />
                        <AlertDescription className="ml-2">
                          <strong>Extract Description:</strong> {extractDescription}
                        </AlertDescription>
                      </Alert>
                    )}
                  </TabsContent>
                )}
              </Tabs>
            </CardContent>
          </Card>
        )}

        {/* Proceed Button */}
        <div className="flex justify-center gap-4 pt-4">
          <Button
            variant="outline"
            onClick={onComplete}
          >
            Skip Reading Time
          </Button>
          <Button
            size="lg"
            onClick={onComplete}
            disabled={!canProceed}
            className="px-8"
          >
            {canProceed ? 'Proceed to Question' : `Wait ${formatTime(timeRemaining)}`}
          </Button>
        </div>
      </div>
    </div>
  );
};
