import { useState, useRef, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Upload, X, Image as ImageIcon, Loader2, AlertCircle } from "lucide-react";
import { useSignedUrls } from "@/hooks/useSignedUrl";
import { uploadStudentWork } from "@/lib/studentWork";

interface ImageUploadProps {
  images: string[];
  onImagesChange: (images: string[]) => void;
  maxImages?: number;
  /** Set for a student's own work: saves to the private student-work bucket under this question. */
  studentWorkQuestionId?: string;
}

export const ImageUpload = ({ images, onImagesChange, maxImages = 5, studentWorkQuestionId }: ImageUploadProps) => {
  const [pending, setPending] = useState<{ id: string; preview: string }[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  // Local previews of files uploaded from this device, shown until their signed URL is ready
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const uploading = pending.length > 0;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropZoneRef = useRef<HTMLDivElement>(null);
  
  // Ensure images is always an array
  const safeImages = images ?? [];
  // Latest list: several files uploaded in one go must each be added, not overwrite each other
  const imagesRef = useRef(safeImages);
  imagesRef.current = safeImages;
  const addImage = (ref: string) => {
    const next = [...imagesRef.current, ref];
    imagesRef.current = next;
    onImagesChange(next);
  };
  
  // Get signed URLs for display
  const { signedUrls } = useSignedUrls(safeImages);

  const uploadImage = async (file: File) => {
    // Validate file type
    if (!file.type.startsWith('image/')) {
      setUploadError(`${file.name} is not an image`);
      toast.error("Please upload an image file");
      return;
    }

    // Validate file size (5MB)
    if (file.size > 5 * 1024 * 1024) {
      setUploadError(`${file.name} is larger than 5MB`);
      toast.error("Image must be less than 5MB");
      return;
    }

    const item = { id: `${Date.now()}-${file.name}`, preview: URL.createObjectURL(file) };
    setPending((prev) => [...prev, item]);
    let keepPreview = false;
    try {
      setUploadError(null);

      if (studentWorkQuestionId) {
        const ref = await uploadStudentWork(file, studentWorkQuestionId);
        setLocalPreviews((prev) => ({ ...prev, [ref]: item.preview }));
        keepPreview = true;
        addImage(ref);
        toast.success("Image uploaded successfully");
        return;
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const fileExt = file.name.split('.').pop();
      const fileName = `${user.id}/${Date.now()}.${fileExt}`;

      const { error: uploadError, data } = await supabase.storage
        .from('question-images')
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('question-images')
        .getPublicUrl(fileName);

      addImage(publicUrl);
      toast.success("Image uploaded successfully");
    } catch (error: any) {
      console.error("Error uploading image:", error);
      setUploadError(`${file.name} was not uploaded: ${error?.message || "upload failed"}`);
      toast.error(error?.message || "Failed to upload image");
    } finally {
      if (!keepPreview) URL.revokeObjectURL(item.preview);
      setPending((prev) => prev.filter((p) => p.id !== item.id));
    }
  };

  /** A signed URL, or this device's own preview; never a raw "student-work/..." reference. */
  const displaySrc = (url: string, index: number) => {
    const signed = signedUrls[index];
    if (signed && signed !== url) return signed;
    if (localPreviews[url]) return localPreviews[url];
    return url.startsWith("http") ? url : undefined;
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    
    if (safeImages.length + files.length > maxImages) {
      toast.error(`Maximum ${maxImages} images allowed`);
      return;
    }

    for (const file of files) {
      await uploadImage(file);
    }
    
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items);
    const imageItems = items.filter(item => item.type.startsWith('image/'));

    if (imageItems.length === 0) return;

    e.preventDefault();

    if (safeImages.length + imageItems.length > maxImages) {
      toast.error(`Maximum ${maxImages} images allowed`);
      return;
    }

    for (const item of imageItems) {
      const file = item.getAsFile();
      if (file) {
        await uploadImage(file);
      }
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const files = Array.from(e.dataTransfer.files).filter(file => 
      file.type.startsWith('image/')
    );

    if (safeImages.length + files.length > maxImages) {
      toast.error(`Maximum ${maxImages} images allowed`);
      return;
    }

    for (const file of files) {
      await uploadImage(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const removeImage = (index: number) => {
    const newImages = safeImages.filter((_, i) => i !== index);
    imagesRef.current = newImages;
    onImagesChange(newImages);
  };

  return (
    <div className="space-y-3">
      <div
        ref={dropZoneRef}
        onPaste={handlePaste}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        className="border-2 border-dashed border-border rounded-lg p-4 transition-colors hover:border-primary/50 focus-within:border-primary"
        tabIndex={0}
      >
        <div className="flex flex-col items-center gap-2 text-center">
          <ImageIcon className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Drop images here, paste (Ctrl+V), or click to upload
          </p>
          <p className="text-xs text-muted-foreground">
            PNG, JPG, GIF, WEBP up to 5MB • Max {maxImages} images
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileSelect}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading || safeImages.length >= maxImages}
          >
            <Upload className="h-4 w-4 mr-2" />
            {uploading ? "Uploading..." : "Select Images"}
          </Button>
        </div>
      </div>

      {uploadError && (
        <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <p className="flex-1">{uploadError}</p>
          <button type="button" className="shrink-0" aria-label="Dismiss" onClick={() => setUploadError(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {(safeImages.length > 0 || pending.length > 0) && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {safeImages.map((url, index) => (
            <div key={url} className="relative group">
              {displaySrc(url, index) ? (
                <img
                  src={displaySrc(url, index)}
                  alt={`Upload ${index + 1}`}
                  className="w-full h-32 object-cover rounded-lg border"
                />
              ) : (
                <div className="flex h-32 w-full items-center justify-center rounded-lg border bg-muted">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              )}
              <Button
                type="button"
                variant="destructive"
                size="icon"
                className="absolute top-1 right-1 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                onClick={() => removeImage(index)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {pending.map((item) => (
            <div key={item.id} className="relative" aria-busy="true">
              <img src={item.preview} alt="Uploading" className="w-full h-32 object-cover rounded-lg border opacity-50" />
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-sm font-medium">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                Uploading...
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};