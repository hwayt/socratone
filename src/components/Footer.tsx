import { useState } from "react";
import { Link } from "react-router-dom";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const GENERIC_DISCLAIMER = `Disclaimer on reliability and appropriate use

The questions, explanations, and interactive sessions on this platform are designed to support learning through structured practice and guided questioning. While care has been taken to ensure that content is thoughtful, relevant, and aligned with typical academic expectations, there is no guarantee that it will reflect the exact format, difficulty, or emphasis of any specific examination, interview, or assessment.

Use of this platform does not guarantee academic success, examination results, or admission outcomes. Effective preparation depends on a wider range of factors, including independent study, formal teaching, assessed coursework, and individual performance.

Interactive sessions on this platform are delivered by an AI system, not a human tutor. The system is designed to emulate certain styles of academic questioning and feedback, but its responses are generated algorithmically based on stored materials and prompts. It should therefore be treated as a practice and revision tool rather than authoritative instruction, personalised academic advice, or a substitute for formal teaching.

Intended use of the AI system
The AI on this platform is provided solely for its intended educational purposes, including practice, revision, and skills development within the scope of the course content. It should not be used as a source of factual verification, professional advice, assessment submission, or decision-making beyond its designed use. Misuse of the system, including attempts to rely on it for purposes outside its intended scope, may result in inaccurate or misleading outputs.

This platform is intended to complement, not replace, formal education, teaching, or professional guidance.

Accuracy and limitations
Every effort is made to ensure that questions, explanations, and model answers are accurate and clearly presented. However, errors, omissions, or ambiguities may occasionally occur. Users are encouraged to exercise independent judgement and to verify important information using additional sources. If you identify any issues or would like to suggest improvements, please contact enquiries@example.com.`;

interface FooterProps {
  courseDisclaimerText?: string | null;
}

export const Footer = ({ courseDisclaimerText }: FooterProps = {}) => {
  const [disclaimerOpen, setDisclaimerOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  
  const fullDisclaimer = courseDisclaimerText 
    ? `${GENERIC_DISCLAIMER}\n\n---\n\nCourse-Specific Information:\n\n${courseDisclaimerText}`
    : GENERIC_DISCLAIMER;

  return (
    <footer className="border-t bg-background mt-auto">
      <div className="container py-6">
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4 text-sm text-muted-foreground">
          <p>© 2024 Socratone. All rights reserved.</p>
          
          <div className="flex items-center gap-4">
            <Link to="/privacy" className="hover:text-foreground transition-colors">
              Privacy
            </Link>

            <Dialog open={disclaimerOpen} onOpenChange={setDisclaimerOpen}>
              <DialogTrigger asChild>
                <button className="hover:text-foreground transition-colors">
                  Disclaimer
                </button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <DialogTitle>Disclaimer</DialogTitle>
                </DialogHeader>
                <ScrollArea className="h-[400px] pr-4">
                  <div className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                    {fullDisclaimer}
                  </div>
                </ScrollArea>
              </DialogContent>
            </Dialog>
            
            <Dialog open={contactOpen} onOpenChange={setContactOpen}>
              <DialogTrigger asChild>
                <button className="hover:text-foreground transition-colors">
                  Contact
                </button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Contact Us</DialogTitle>
                  <DialogDescription>
                    Get in touch with us for any questions or feedback.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    If you have any questions, feedback, or would like to report an issue with the platform, 
                    please feel free to contact us at:
                  </p>
                  <div className="bg-muted p-4 rounded-md">
                    <p className="text-sm font-mono font-medium">
                      admin@example.com
                    </p>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    We aim to respond to all enquiries within 1-2 business days.
                  </p>
                  <Button 
                    onClick={() => {
                      navigator.clipboard.writeText('admin@example.com');
                      toast.success('Email address copied to clipboard');
                    }}
                    variant="outline"
                    className="w-full"
                  >
                    Copy Email Address
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>
    </footer>
  );
};
