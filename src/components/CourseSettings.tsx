import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Settings, Save, Upload, Image, X, Trash2 } from "lucide-react";
import { ImageCropper } from "@/components/ImageCropper";
import { CoursePricingSettings } from "@/components/CoursePricingSettings";
import { CourseAboutBlocksEditor } from "@/components/CourseAboutBlocksEditor";
import RichTextEditor from "@/components/RichTextEditor";
import { SyllabusSettingsToggle } from "@/components/syllabus/SyllabusSettingsToggle";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

interface CourseSettingsProps {
  courseId: string;
  onUpdate?: () => void;
}

export const CourseSettings = ({ courseId, onUpdate }: CourseSettingsProps) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [title, setTitle] = useState("");
  const [shortDescription, setShortDescription] = useState("");
  const [description, setDescription] = useState("");
  const [disclaimerText, setDisclaimerText] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [isArchived, setIsArchived] = useState(false);
  const [showPracticeMode, setShowPracticeMode] = useState(true);
  const [showHomework, setShowHomework] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Cropper state
  const [showCropper, setShowCropper] = useState(false);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);

  useEffect(() => {
    loadCourse();
  }, [courseId]);

  const loadCourse = async () => {
    try {
      const { data, error } = await supabase
        .from("courses")
        .select("title, short_description, description, description_format, is_public, is_active, is_archived, cover_image_url, show_practice_mode, show_homework, disclaimer_text, contact_email")
        .eq("id", courseId)
        .single();

      if (error) throw error;

      setTitle(data.title);
      setShortDescription((data as any).short_description || "");
      setDescription(data.description || "");
      setDisclaimerText((data as any).disclaimer_text || "");
      setContactEmail((data as any).contact_email || "");
      setIsPublic(data.is_public);
      setIsActive(data.is_active);
      setIsArchived(!!(data as any).is_archived);
      setCoverImageUrl(data.cover_image_url);
      setShowPracticeMode(data.show_practice_mode ?? true);
      setShowHomework((data as any).show_homework ?? true);
    } catch (error) {
      console.error("Error loading course:", error);
      toast.error("Failed to load course settings");
    } finally {
      setLoading(false);
    }
  };

  const handleImageSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast.error("Please upload an image file");
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be less than 5MB");
      return;
    }

    // Create object URL for cropper
    const objectUrl = URL.createObjectURL(file);
    setCropImageSrc(objectUrl);
    setShowCropper(true);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleCropComplete = async (croppedBlob: Blob) => {
    setUploadingImage(true);
    try {
      const fileName = `course-covers/${courseId}-${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from('question-images')
        .upload(fileName, croppedBlob, {
          contentType: 'image/jpeg'
        });

      if (uploadError) throw uploadError;

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('question-images')
        .getPublicUrl(fileName);

      // Update course with new image URL
      const { error: updateError } = await supabase
        .from("courses")
        .update({ cover_image_url: publicUrl })
        .eq("id", courseId);

      if (updateError) throw updateError;

      setCoverImageUrl(publicUrl);
      toast.success("Cover image uploaded");
      onUpdate?.();
    } catch (error) {
      console.error("Error uploading image:", error);
      toast.error("Failed to upload image");
    } finally {
      setUploadingImage(false);
      // Clean up object URL
      if (cropImageSrc) {
        URL.revokeObjectURL(cropImageSrc);
        setCropImageSrc(null);
      }
    }
  };

  const handleRemoveImage = async () => {
    try {
      const { error } = await supabase
        .from("courses")
        .update({ cover_image_url: null })
        .eq("id", courseId);

      if (error) throw error;

      setCoverImageUrl(null);
      toast.success("Cover image removed");
      onUpdate?.();
    } catch (error) {
      console.error("Error removing image:", error);
      toast.error("Failed to remove image");
    }
  };

  const handleSave = async () => {
    if (!title.trim()) {
      toast.error("Course title is required");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from("courses")
        .update({
          title: title.trim(),
          short_description: shortDescription.trim() || null,
          description: description || null,
          description_format: 'rich',
          disclaimer_text: disclaimerText.trim() || null,
          contact_email: contactEmail.trim() || null,
          is_public: isPublic,
          is_active: isActive,
          is_archived: isArchived,
          show_practice_mode: showPracticeMode,
          show_homework: showHomework,
          updated_at: new Date().toISOString()
        } as any)
        .eq("id", courseId);

      if (error) throw error;

      toast.success("Course settings saved");
      onUpdate?.();
    } catch (error) {
      console.error("Error saving course:", error);
      toast.error("Failed to save course settings");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCourse = async () => {
    setDeleting(true);
    try {
      // Delete course enrollments first
      await supabase
        .from("course_enrollments")
        .delete()
        .eq("course_id", courseId);

      // Delete course members
      await supabase
        .from("course_members")
        .delete()
        .eq("course_id", courseId);

      // Delete course invite codes
      await supabase
        .from("course_invite_codes")
        .delete()
        .eq("course_id", courseId);

      // Delete course email invites
      await supabase
        .from("course_email_invites")
        .delete()
        .eq("course_id", courseId);

      // Delete course documents
      await supabase
        .from("course_documents")
        .delete()
        .eq("course_id", courseId);

      // Delete the course itself
      const { error } = await supabase
        .from("courses")
        .delete()
        .eq("id", courseId);

      if (error) throw error;

      toast.success("Course deleted successfully");
      navigate("/courses");
    } catch (error: any) {
      console.error("Error deleting course:", error);
      toast.error(error.message || "Failed to delete course");
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Settings className="h-5 w-5 text-primary" />
          <CardTitle>Course Settings</CardTitle>
        </div>
        <CardDescription>
          Update your course details and visibility
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Cover Image */}
        <div className="space-y-2">
          <Label>Cover Image</Label>
          <div className="flex items-start gap-4">
            {coverImageUrl ? (
              <div className="relative">
                <img 
                  src={coverImageUrl} 
                  alt="Course cover" 
                  className="h-24 w-40 object-cover rounded-lg border"
                />
                <Button
                  variant="destructive"
                  size="icon"
                  className="absolute -top-2 -right-2 h-6 w-6"
                  onClick={handleRemoveImage}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="h-24 w-40 rounded-lg border-2 border-dashed flex items-center justify-center bg-muted/50">
                <Image className="h-8 w-8 text-muted-foreground" />
              </div>
            )}
            <div className="flex flex-col gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageSelect}
                className="hidden"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingImage}
              >
                <Upload className="h-4 w-4 mr-2" />
                {uploadingImage ? "Uploading..." : "Upload Image"}
              </Button>
              <p className="text-xs text-muted-foreground">
                Recommended: 800x400px, max 5MB
              </p>
            </div>
          </div>
        </div>

        {/* Image Cropper Dialog */}
        {cropImageSrc && (
          <ImageCropper
            open={showCropper}
            onClose={() => {
              setShowCropper(false);
              URL.revokeObjectURL(cropImageSrc);
              setCropImageSrc(null);
            }}
            imageSrc={cropImageSrc}
            onCropComplete={handleCropComplete}
            aspectRatio={2}
          />
        )}

        <div className="space-y-2">
          <Label htmlFor="title">Course Title</Label>
          <Input
            id="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Enter course title"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="shortDescription">Short Description</Label>
          <p className="text-xs text-muted-foreground mb-2">
            Brief summary shown on course cards (max ~150 characters)
          </p>
          <Textarea
            id="shortDescription"
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
            placeholder="A brief one-line summary of your course..."
            rows={2}
            maxLength={200}
          />
        </div>

        {/* About Blocks Editor */}
        <CourseAboutBlocksEditor courseId={courseId} onUpdate={onUpdate} />

        <div className="space-y-2">
          <Label htmlFor="disclaimer">Course-Specific Disclaimer (Optional)</Label>
          <Textarea
            id="disclaimer"
            value={disclaimerText}
            onChange={(e) => setDisclaimerText(e.target.value)}
            placeholder="Add any course-specific terms or disclaimers here. This will appear alongside the generic platform disclaimer."
            rows={6}
          />
          <p className="text-xs text-muted-foreground">
            Students will always see the generic platform disclaimer. If you add text here, it will appear as a separate "Course-Specific Disclaimer" section that students must also accept.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="contactEmail">Contact Email</Label>
          <Input
            id="contactEmail"
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            placeholder="e.g. support@example.com"
          />
          <p className="text-xs text-muted-foreground">
            This email will be shown in the "Contact Us" dialog for this course. Leave empty to use the default platform contact.
          </p>
        </div>

        <div className="flex items-center justify-between rounded-lg border p-4">
          <div className="space-y-0.5">
            <Label>Public Course</Label>
            <p className="text-sm text-muted-foreground">
              Allow anyone to discover and enroll in this course
            </p>
          </div>
          <Switch
            checked={isPublic}
            onCheckedChange={setIsPublic}
          />
        </div>

        <div className="flex items-center justify-between rounded-lg border p-4">
          <div className="space-y-0.5">
            <Label>Active</Label>
            <p className="text-sm text-muted-foreground">
              Inactive courses are hidden from students
            </p>
          </div>
          <Switch
            checked={isActive}
            onCheckedChange={setIsActive}
          />
        </div>

        <div className="flex items-center justify-between rounded-lg border p-4">
          <div className="space-y-0.5">
            <Label>Archived</Label>
            <p className="text-sm text-muted-foreground">
              Hide this course from public viewing (browse, the home page and the public preview).
              Enrolled students, course admins and you keep full access.
            </p>
          </div>
          <Switch
            checked={isArchived}
            onCheckedChange={setIsArchived}
          />
        </div>

        <div className="flex items-center justify-between rounded-lg border p-4">
          <div className="space-y-0.5">
            <Label>Show Practice Mode</Label>
            <p className="text-sm text-muted-foreground">
              Show a random practice card in the topics grid
            </p>
          </div>
          <Switch
            checked={showPracticeMode}
            onCheckedChange={setShowPracticeMode}
          />
        </div>

        <div className="flex items-center justify-between rounded-lg border p-4">
          <div className="space-y-0.5">
            <Label>Show Homework Assignments</Label>
            <p className="text-sm text-muted-foreground">
              Display homework assignments section to students
            </p>
          </div>
          <Switch
            checked={showHomework}
            onCheckedChange={setShowHomework}
          />
        </div>

        {/* Syllabus Tracking Toggle */}
        <SyllabusSettingsToggle courseId={courseId} onUpdate={onUpdate} />

        <Button onClick={handleSave} disabled={saving} className="w-full">
          <Save className="h-4 w-4 mr-2" />
          {saving ? "Saving..." : "Save Changes"}
        </Button>

        {/* Pricing Settings */}
        <CoursePricingSettings courseId={courseId} onUpdate={onUpdate} />

        {/* Danger Zone - Delete Course */}
        <div className="border-t pt-6 mt-6">
          <div className="rounded-lg border border-destructive/50 p-4 bg-destructive/5">
            <h4 className="font-medium text-destructive mb-2">Danger Zone</h4>
            <p className="text-sm text-muted-foreground mb-4">
              Permanently delete this course and all associated data. This action cannot be undone.
            </p>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" disabled={deleting}>
                  <Trash2 className="h-4 w-4 mr-2" />
                  {deleting ? "Deleting..." : "Delete Course"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will permanently delete the course "{title}" and all associated data including:
                    <ul className="list-disc list-inside mt-2 space-y-1">
                      <li>All enrollments</li>
                      <li>All course documents</li>
                      <li>All invite codes</li>
                      <li>All member associations</li>
                    </ul>
                    <span className="block mt-2 font-medium">This action cannot be undone.</span>
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleDeleteCourse}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Delete Course
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
