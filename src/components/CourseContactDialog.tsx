import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Mail } from "lucide-react";
import { toast } from "sonner";

interface CourseContactDialogProps {
  courseTitle: string;
  contactEmail?: string;
}

export const CourseContactDialog = ({ 
  courseTitle, 
  contactEmail = "admin@example.com" 
}: CourseContactDialogProps) => {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Mail className="h-4 w-4 mr-2" />
          Contact Us
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Contact Us</DialogTitle>
          <DialogDescription>
            Get in touch about {courseTitle}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            If you have any questions, feedback, or would like to report an issue with this course, 
            please feel free to contact us at:
          </p>
          <div className="bg-muted p-4 rounded-md">
            <p className="text-sm font-mono font-medium">
              {contactEmail}
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            We aim to respond to all enquiries within 1-2 business days.
          </p>
          <Button 
            onClick={() => {
              navigator.clipboard.writeText(contactEmail);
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
  );
};
