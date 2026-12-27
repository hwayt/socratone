import { useState, useEffect } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Upload, CheckCircle, XCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { functionErrorMessage } from "@/lib/aiFeedback";
import { supabase } from "@/integrations/supabase/client";

export default function CameraUploadPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token');

  const [validToken, setValidToken] = useState<boolean | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadedCount, setUploadedCount] = useState(0);

  useEffect(() => {
    if (!token) {
      setValidToken(false);
      return;
    }

    // Verify token
    const checkToken = async () => {
      try {
        const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
        const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
        
        const response = await fetch(
          `${supabaseUrl}/functions/v1/check-token?token=${token}`,
          {
            headers: {
              'Content-Type': 'application/json',
              'apikey': anonKey,
            }
          }
        );

        const data = await response.json();

        if (!response.ok || !data.valid) {
          console.error('Token validation failed:', data);
          setValidToken(false);
          setTokenError(typeof data?.error === 'string' ? data.error : null);
          toast.error(data?.error || 'Invalid or expired token');
        } else {
          setValidToken(true);
        }
      } catch (error) {
        console.error('Error checking token:', error);
        setValidToken(false);
        toast.error('Failed to verify token');
      }
    };

    checkToken();
  }, [token]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);

    try {
      const images = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const reader = new FileReader();

        const base64 = await new Promise<string>((resolve) => {
          reader.onloadend = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });

        images.push({
          base64,
          filename: file.name,
        });
      }


      const { data, error } = await supabase.functions.invoke('upload-from-phone', {
        body: { token, images }
      });


      if (error) {
        console.error('Upload error:', error);
        throw error;
      }

      if (!data?.success) {
        throw new Error(data?.error || 'Upload failed');
      }

      setUploadedCount(prev => prev + data.uploadedCount);
      toast.success(`${data.uploadedCount} photo(s) uploaded successfully`);

      // Reset input
      e.target.value = '';
    } catch (error) {
      console.error('Error uploading:', error);
      // Show the server's reason (e.g. the attempt this link was for has finished)
      toast.error(await functionErrorMessage(error));
    } finally {
      setUploading(false);
    }
  };

  if (validToken === null) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="p-8 max-w-md w-full text-center">
          <Loader2 className="h-12 w-12 animate-spin mx-auto mb-4" />
          <p>Verifying upload link...</p>
        </Card>
      </div>
    );
  }

  if (validToken === false) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="p-8 max-w-md w-full text-center space-y-4">
          <XCircle className="h-12 w-12 text-destructive mx-auto" />
          <h1 className="text-2xl font-bold">Invalid Link</h1>
          <p className="text-muted-foreground">
            {tokenError && tokenError !== 'Invalid token' && tokenError !== 'Token expired'
              ? tokenError
              : 'This upload link is invalid or has expired. Please request a new one from your computer.'}
          </p>
          <Button asChild><Link to="/">Go Home</Link></Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-background to-muted">
      <Card className="p-8 max-w-md w-full space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold">Upload Photos</h1>
          <p className="text-muted-foreground">
            Photos will appear on your practice page. If they don't show up automatically, click "Sync Photos from Phone" on your computer.
          </p>
        </div>

        {uploadedCount > 0 && (
          <div className="bg-primary/10 border border-primary/20 rounded-lg p-4 flex items-center gap-3">
            <CheckCircle className="h-5 w-5 text-primary" />
            <span className="font-medium">{uploadedCount} photo(s) uploaded successfully</span>
          </div>
        )}

        <label htmlFor="camera-input" className="block">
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
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={uploading}
            onClick={() => document.getElementById('camera-input')?.click()}
          >
            {uploading ? (
              <>
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Uploading...
              </>
            ) : (
              <>
                <Upload className="mr-2 h-5 w-5" />
                Take Photo / Upload
              </>
            )}
          </Button>
        </label>

        <p className="text-xs text-muted-foreground text-center">
          Upload multiple photos - they sync to your practice page automatically.
        </p>
      </Card>
    </div>
  );
}
