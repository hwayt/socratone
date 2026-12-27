import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Separator } from "@/components/ui/separator";

const GENERIC_DISCLAIMER = `Disclaimer on reliability and appropriate use

The questions, explanations, and interactive sessions on this platform are designed to support learning through structured practice and guided questioning. While care has been taken to ensure that content is thoughtful, relevant, and aligned with typical academic expectations, there is no guarantee that it will reflect the exact format, difficulty, or emphasis of any specific examination, interview, or assessment.

Use of this platform does not guarantee academic success, examination results, or admission outcomes. Effective preparation depends on a wider range of factors, including independent study, formal teaching, assessed coursework, and individual performance.

Interactive sessions on this platform are delivered by an AI system, not a human tutor. The system is designed to emulate certain styles of academic questioning and feedback, but its responses are generated algorithmically based on stored materials and prompts. It should therefore be treated as a practice and revision tool rather than authoritative instruction, personalised academic advice, or a substitute for formal teaching.

Intended use of the AI system
The AI on this platform is provided solely for its intended educational purposes, including practice, revision, and skills development within the scope of the course content. It should not be used as a source of factual verification, professional advice, assessment submission, or decision-making beyond its designed use. Misuse of the system, including attempts to rely on it for purposes outside its intended scope, may result in inaccurate or misleading outputs.

This platform is intended to complement, not replace, formal education, teaching, or professional guidance.

Accuracy and limitations
Every effort is made to ensure that questions, explanations, and model answers are accurate and clearly presented. However, errors, omissions, or ambiguities may occasionally occur. Users are encouraged to exercise independent judgement and to verify important information using additional sources. If you identify any issues or would like to suggest improvements, please contact enquiries@example.com.`;

interface CourseDisclaimerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  courseId: string;
  courseTitle: string;
  disclaimerText: string;
}

export const CourseDisclaimerDialog = ({ 
  open, 
  onOpenChange, 
  userId, 
  courseId,
  courseTitle,
  disclaimerText 
}: CourseDisclaimerDialogProps) => {
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const hasCourseSpecificDisclaimer = disclaimerText && disclaimerText.trim().length > 0;

  const handleAccept = async () => {
    if (!accepted) {
      toast({
        title: "Please accept the terms",
        description: "You must read and accept the disclaimer to continue.",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from("course_disclaimer_acceptances")
        .insert({ 
          user_id: userId,
          course_id: courseId
        } as any);

      if (error) throw error;

      toast({
        title: "Terms accepted",
        description: "You can now use this course.",
      });
      onOpenChange(false);
    } catch (error) {
      console.error("Error accepting terms:", error);
      toast({
        title: "Error",
        description: "Failed to accept terms. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent 
        className="max-w-2xl max-h-[90vh]"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Important Disclaimer - {courseTitle}</DialogTitle>
          <DialogDescription>
            Please read and accept the following disclaimer before using this course.
          </DialogDescription>
        </DialogHeader>
        
        <ScrollArea className="h-[400px] pr-4">
          <div className="space-y-6">
            {/* Section 1: Generic Disclaimer */}
            <div className="space-y-3">
              <h3 className="font-semibold text-base text-foreground">
                Section 1: General Platform Disclaimer
              </h3>
              <div className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                {GENERIC_DISCLAIMER}
              </div>
            </div>

            {/* Section 2: Course-Specific Disclaimer (if provided) */}
            {hasCourseSpecificDisclaimer && (
              <>
                <Separator className="my-4" />
                <div className="space-y-3">
                  <h3 className="font-semibold text-base text-foreground">
                    Section 2: Course-Specific Disclaimer
                  </h3>
                  <div className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                    {disclaimerText}
                  </div>
                </div>
              </>
            )}
          </div>
        </ScrollArea>

        <DialogFooter className="flex-col sm:flex-col gap-4">
          <div className="flex items-center space-x-2">
            <Checkbox 
              id="accept-course" 
              checked={accepted}
              onCheckedChange={(checked) => setAccepted(checked === true)}
            />
            <label
              htmlFor="accept-course"
              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
            >
              I have read and accept the disclaimer{hasCourseSpecificDisclaimer ? "s" : ""}
            </label>
          </div>
          <Button 
            onClick={handleAccept} 
            disabled={!accepted || loading}
            className="w-full"
          >
            {loading ? "Accepting..." : "Accept and Continue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
