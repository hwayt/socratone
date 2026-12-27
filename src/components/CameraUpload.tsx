import { useState, useEffect, useRef } from "react";
import { Camera, Upload, X, Send, RefreshCw, Loader2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSignedUrls } from "@/hooks/useSignedUrl";
import { uploadStudentWork } from "@/lib/studentWork";

interface CameraUploadProps {
  questionId: string;
  attemptId?: string;
  /** The photos to show. The page owns this list, so photos sent from a phone appear here too. */
  photos: string[];
  onPhotosChange: (photos: string[]) => void;
  /** "Refresh photos": re-reads this attempt's photos (including any sent from a phone) and reports the result. */
  onSync?: () => Promise<unknown>;
  onSendToTutor?: (photoUrl: string) => Promise<void>;
  aiModeEnabled?: boolean;
}

type PendingUpload = { id: string; name: string; preview: string };

const MAX_BYTES = 5 * 1024 * 1024;

export const CameraUpload = ({ questionId, attemptId, photos, onPhotosChange, onSync, onSendToTutor, aiModeEnabled }: CameraUploadProps) => {
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [sendingIndex, setSendingIndex] = useState<number | null>(null);
  // Local previews of photos uploaded from this device, shown until their signed URL is ready
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const uploading = pending.length > 0;

  // Latest list, so several files uploaded in one go all get added
  const photosRef = useRef(photos);
  photosRef.current = photos;

  const { signedUrls } = useSignedUrls(photos);

  // Release preview object URLs when the component goes away
  const previewsRef = useRef(localPreviews);
  previewsRef.current = localPreviews;
  useEffect(() => () => Object.values(previewsRef.current).forEach((url) => URL.revokeObjectURL(url)), []);

  const handleRefresh = async () => {
    if (!onSync) return;
    setRefreshing(true);
    try {
      await onSync();
    } finally {
      setRefreshing(false);
    }
  };

  const uploadFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setUploadError(null);

    const problems: string[] = [];
    const valid = files.filter((file) => {
      if (!file.type.startsWith("image/")) {
        problems.push(`${file.name} is not an image`);
        return false;
      }
      if (file.size > MAX_BYTES) {
        problems.push(`${file.name} is larger than 5MB`);
        return false;
      }
      return true;
    });

    const items: PendingUpload[] = valid.map((file, i) => ({
      id: `${Date.now()}-${i}-${file.name}`,
      name: file.name,
      preview: URL.createObjectURL(file),
    }));
    setPending((prev) => [...prev, ...items]);

    let added = 0;
    await Promise.all(
      valid.map(async (file, i) => {
        const item = items[i];
        try {
          const ref = await uploadStudentWork(file, questionId);
          // Record it against this attempt so it is still here after a reload
          // The database only accepts a photo row for the caller's own attempt on this question, so
          // without an attempt there is nothing to record against
          if (attemptId) {
            const { error: rowError } = await supabase.from("photo_uploads").insert({
              question_id: questionId,
              attempt_id: attemptId,
              image_url: ref,
            });
            if (rowError) console.error("Photo uploaded but not recorded against the attempt:", rowError);
          }

          setLocalPreviews((prev) => ({ ...prev, [ref]: item.preview }));
          const next = [...photosRef.current.filter((p) => p !== ref), ref];
          photosRef.current = next;
          onPhotosChange(next);
          added += 1;
        } catch (error) {
          console.error("Upload error:", error);
          URL.revokeObjectURL(item.preview);
          const message = error instanceof Error ? error.message : "upload failed";
          problems.push(`${file.name}: ${message}`);
        } finally {
          setPending((prev) => prev.filter((p) => p.id !== item.id));
        }
      })
    );

    if (problems.length > 0) {
      setUploadError(`Some photos were not uploaded. ${problems.join("; ")}`);
      toast.error(added > 0 ? `${added} photo(s) uploaded, ${problems.length} failed` : "Photo upload failed");
    } else if (added > 0) {
      toast.success(`${added} photo(s) uploaded`);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    await uploadFiles(files);
  };

  const removePhoto = (index: number) => {
    onPhotosChange(photos.filter((_, i) => i !== index));
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    await uploadFiles(files);
  };

  /** A signed URL, or this device's own preview, never the raw "student-work/..." reference. */
  const displaySrc = (photo: string, index: number) => {
    const signed = signedUrls[index];
    if (signed && signed !== photo) return signed;
    if (localPreviews[photo]) return localPreviews[photo];
    return photo.startsWith("http") ? photo : undefined;
  };

  return (
    <Card className="p-4">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5" />
            <h4 className="font-semibold">Upload Photos</h4>
          </div>
          {onSync && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing}
              aria-busy={refreshing}
            >
              {refreshing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
              Refresh photos
            </Button>
          )}
        </div>

        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-lg p-8 transition-all cursor-pointer ${
            isDragging 
              ? 'border-primary bg-primary/10 scale-[1.02]' 
              : 'border-muted-foreground/30 bg-muted/30 hover:border-primary/50 hover:bg-muted/50'
          }`}
          onClick={() => !uploading && document.getElementById('camera-input')?.click()}
        >
          <input
            id="camera-input"
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            onChange={handleFileChange}
            className="hidden"
            disabled={uploading}
          />
          
          <div className="text-center space-y-3">
            <Upload className={`mx-auto h-12 w-12 ${isDragging ? 'text-primary animate-bounce' : 'text-muted-foreground'}`} />
            <div>
              <p className="text-base font-semibold mb-1">
                {isDragging ? 'Drop your images here!' : 'Upload Images'}
              </p>
              <p className="text-sm text-muted-foreground">
                Drag & drop files here, or click to browse
              </p>
            </div>
            {!isDragging && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading}
                onClick={(e) => {
                  e.stopPropagation();
                  document.getElementById('camera-input')?.click();
                }}
              >
                <Camera className="mr-2 h-4 w-4" />
                {uploading ? 'Uploading...' : 'Take Photo / Browse'}
              </Button>
            )}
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

        {(photos.length > 0 || pending.length > 0) && (
          <>
            {aiModeEnabled && onSendToTutor && photos.length > 0 && (
              <div className="mb-3 p-3 bg-primary/10 border border-primary/20 rounded-lg">
                <p className="text-sm font-semibold text-foreground mb-1">
                  📤 Click "Send" button to share images with AI tutor
                </p>
                <p className="text-xs text-muted-foreground">
                  Images will be sent one at a time for the tutor to review
                </p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              {photos.map((photo, index) => (
                <div 
                  key={photo} 
                  className="relative group"
                >
                  {displaySrc(photo, index) ? (
                    <img
                      src={displaySrc(photo, index)}
                      alt={`Upload ${index + 1}`}
                      className={`w-full h-32 object-cover rounded-lg transition-all ${
                        sendingIndex === index ? 'scale-90 opacity-50' : ''
                      }`}
                    />
                  ) : (
                    <div className="flex h-32 w-full items-center justify-center rounded-lg bg-muted">
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      removePhoto(index);
                    }}
                    className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity z-10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  {aiModeEnabled && onSendToTutor && (
                    <button
                      onClick={async (e) => {
                        e.stopPropagation();
                        setSendingIndex(index);
                        try {
                          await onSendToTutor(photo);
                        } finally {
                          setTimeout(() => setSendingIndex(null), 500);
                        }
                      }}
                      disabled={sendingIndex === index}
                      className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground rounded-full px-3 py-1.5 opacity-0 group-hover:opacity-100 transition-all hover:scale-105 disabled:opacity-50 shadow-lg flex items-center gap-1.5 text-sm font-medium"
                    >
                      {sendingIndex === index ? (
                        <>
                          <div className="animate-spin h-3 w-3 border-2 border-white border-t-transparent rounded-full" />
                          Sending...
                        </>
                      ) : (
                        <>
                          <Send className="h-3 w-3" />
                          Send to Tutor
                        </>
                      )}
                    </button>
                  )}
                </div>
              ))}
              {pending.map((item) => (
                <div key={item.id} className="relative" aria-busy="true">
                  <img src={item.preview} alt={`Uploading ${item.name}`} className="w-full h-32 object-cover rounded-lg opacity-50" />
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-sm font-medium">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    Uploading...
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </Card>
  );
};
