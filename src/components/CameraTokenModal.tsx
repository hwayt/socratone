import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import QRCode from "qrcode";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface CameraTokenModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  questionId: string;
  attemptId?: string;
  /** Called with the link's expiry time, so the page can keep checking for phone photos until then. */
  onLinkCreated?: (expiresAt: string) => void;
}

export const CameraTokenModal = ({ 
  open, 
  onOpenChange, 
  questionId, 
  attemptId,
  onLinkCreated
}: CameraTokenModalProps) => {
  const [token, setToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  // A link belongs to one question and attempt: make a new one when either changes
  useEffect(() => {
    setToken(null);
    setExpiresAt(null);
    setQrDataUrl("");
  }, [questionId, attemptId]);

  const generateToken = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-upload-token', {
        body: { questionId, attemptId }
      });

      if (error) throw error;

      setToken(data.token);
      setExpiresAt(data.expiresAt ?? null);
      onLinkCreated?.(data.expiresAt);
      
      // Generate QR code
      const uploadUrl = `${window.location.origin}/camera?token=${data.token}`;
      const qrUrl = await QRCode.toDataURL(uploadUrl, {
        width: 300,
        margin: 2,
      });
      setQrDataUrl(qrUrl);

      toast.success('Upload link generated');
    } catch (error) {
      console.error('Error generating token:', error);
      toast.error('Failed to generate upload link');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const expired = expiresAt && new Date(expiresAt).getTime() < Date.now() + 60 * 1000;
    if (!token || expired) {
      generateToken();
    } else if (expiresAt) {
      onLinkCreated?.(expiresAt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, token]);

  const uploadUrl = token ? `${window.location.origin}/camera?token=${token}` : '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload from Phone</DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center p-8">
            <Loader2 className="h-8 w-8 animate-spin" />
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Scan this QR code with your phone or visit the link below to upload photos.
              Link expires in 30 minutes.
            </p>

            {qrDataUrl && (
              <div className="flex justify-center">
                <img src={qrDataUrl} alt="QR Code" className="w-64 h-64" />
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Upload Link:</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={uploadUrl}
                  readOnly
                  className="flex-1 px-3 py-2 text-sm border rounded-md bg-muted"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(uploadUrl);
                    toast.success('Link copied');
                  }}
                >
                  Copy
                </Button>
              </div>
            </div>

            <p className="text-xs text-muted-foreground text-center">
              Photos will appear automatically as they're uploaded
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
