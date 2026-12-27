import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Download, Loader2, FolderArchive, FileText, ExternalLink } from "lucide-react";
const loadJSZip = async () => (await import("jszip")).default;

interface BookletExportDialogProps {
  topicId?: string;
  subjectId?: string;
  trigger?: React.ReactNode;
}

type CompileStage = 
  | "idle" 
  | "generating" 
  | "uploading" 
  | "triggering" 
  | "compiling" 
  | "downloading" 
  | "completed" 
  | "failed";

interface CompileState {
  stage: CompileStage;
  message: string;
  htmlUrl?: string;
  pdfBlob?: Blob;
}

export const BookletExportDialog = ({ 
  topicId, 
  subjectId, 
  trigger 
}: BookletExportDialogProps) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [includeHints, setIncludeHints] = useState(true);
  const [includeAnswers, setIncludeAnswers] = useState(true);
  const [difficultyRange, setDifficultyRange] = useState([1, 5]);
  
  const [compileState, setCompileState] = useState<CompileState>({
    stage: "idle",
    message: "",
  });
  
  const abortRef = useRef(false);

  const handleExport = async () => {
    setLoading(true);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        toast.error("Please sign in to export");
        return;
      }

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/export-booklet`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            topicId,
            subjectId,
            includeHints,
            includeAnswers,
            difficultyMin: difficultyRange[0],
            difficultyMax: difficultyRange[1],
            status: "approved",
          }),
        }
      );

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        let message = `Export failed: ${response.status}`;
        try {
          const json = JSON.parse(text);
          message = json?.error || message;
        } catch {
          if (text) message = text;
        }
        throw new Error(message);
      }

      const buffer = await response.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const isZip = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;

      if (!isZip) {
        const text = new TextDecoder().decode(buffer);
        try {
          const json = JSON.parse(text);
          throw new Error(json?.error || "Unexpected response format");
        } catch {
          throw new Error("Unexpected response format");
        }
      }

      const blob = new Blob([buffer], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Oxford-Cambridge-Mock-Interview-Booklet.zip";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success(
        "ZIP file downloaded! Extract and compile with Overleaf or pdflatex.",
        { duration: 5000 }
      );
      setOpen(false);
    } catch (error: unknown) {
      console.error("Export error:", error);
      const message = error instanceof Error ? error.message : "Failed to export booklet";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleCompilePdf = async () => {
    setCompileState({ stage: "generating", message: "Generating LaTeX source..." });
    abortRef.current = false;

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        toast.error("Please sign in to compile");
        setCompileState({ stage: "idle", message: "" });
        return;
      }

      // Step 1: Generate the booklet (get ZIP from existing endpoint)
      setCompileState({ stage: "generating", message: "Generating LaTeX source..." });
      
      const exportResponse = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/export-booklet`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            topicId,
            subjectId,
            includeHints,
            includeAnswers,
            difficultyMin: difficultyRange[0],
            difficultyMax: difficultyRange[1],
            status: "approved",
          }),
        }
      );

      if (!exportResponse.ok) {
        throw new Error(`Failed to generate LaTeX: ${exportResponse.status}`);
      }

      const zipBuffer = await exportResponse.arrayBuffer();
      const zip = await (await loadJSZip()).loadAsync(zipBuffer);
      
      // Extract booklet.tex
      const texFile = zip.file("booklet.tex");
      if (!texFile) {
        throw new Error("booklet.tex not found in generated ZIP");
      }
      const texContent = await texFile.async("string");

      // Extract images
      const images: Array<{ filename: string; base64: string }> = [];
      const imagesFolder = zip.folder("images");
      if (imagesFolder) {
        const imageFiles = imagesFolder.filter((_, file) => !file.dir);
        for (const relativePath of Object.keys(zip.files)) {
          if (relativePath.startsWith("images/") && !zip.files[relativePath].dir) {
            const filename = relativePath.replace("images/", "");
            const imageData = await zip.files[relativePath].async("base64");
            images.push({ filename, base64: imageData });
          }
        }
      }

      if (abortRef.current) return;

      // Step 2: Upload to GitHub
      setCompileState({ stage: "uploading", message: `Uploading sources (${images.length} images)...` });
      
      const uploadResponse = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/compile-pdf`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "upload",
            texContent,
            images,
          }),
        }
      );

      if (!uploadResponse.ok) {
        const error = await uploadResponse.json();
        throw new Error(error.error || "Failed to upload to GitHub");
      }

      if (abortRef.current) return;

      // Step 3: Trigger workflow
      setCompileState({ stage: "triggering", message: "Triggering build..." });
      
      const triggerResponse = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/compile-pdf`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "trigger",
          }),
        }
      );

      if (!triggerResponse.ok) {
        const error = await triggerResponse.json();
        throw new Error(error.error || "Failed to trigger build");
      }

      const { dispatchTimestamp } = await triggerResponse.json();

      if (abortRef.current) return;

      // Step 4: Poll for completion
      setCompileState({ stage: "compiling", message: "Compiling LaTeX (this may take a few minutes)..." });
      
      const startTime = Date.now();
      const timeout = 5 * 60 * 1000; // 5 minutes
      let artifactId: number | null = null;
      let htmlUrl: string | undefined;

      while (Date.now() - startTime < timeout) {
        if (abortRef.current) return;

        await new Promise((resolve) => setTimeout(resolve, 3000));

        const pollResponse = await fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/compile-pdf`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${session.access_token}`,
              apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              action: "poll",
              dispatchTimestamp,
            }),
          }
        );

        if (!pollResponse.ok) {
          const error = await pollResponse.json();
          throw new Error(error.error || "Failed to poll build status");
        }

        const pollResult = await pollResponse.json();
        htmlUrl = pollResult.htmlUrl;

        if (pollResult.status === "completed") {
          artifactId = pollResult.artifactId;
          break;
        } else if (pollResult.status === "failed") {
          setCompileState({
            stage: "failed",
            message: pollResult.message || "Build failed",
            htmlUrl,
          });
          return;
        } else {
          setCompileState({
            stage: "compiling",
            message: pollResult.message || "Compiling...",
            htmlUrl,
          });
        }
      }

      if (!artifactId) {
        setCompileState({
          stage: "failed",
          message: "Build timed out after 5 minutes",
          htmlUrl,
        });
        return;
      }

      if (abortRef.current) return;

      // Step 5: Download artifact
      setCompileState({ stage: "downloading", message: "Downloading PDF...", htmlUrl });

      const downloadResponse = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/compile-pdf`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "download",
            artifactId,
          }),
        }
      );

      if (!downloadResponse.ok) {
        const error = await downloadResponse.json();
        throw new Error(error.error || "Failed to download PDF");
      }

      const { zipBase64 } = await downloadResponse.json();
      
      // Decode base64 ZIP and extract PDF
      const zipBytes = Uint8Array.from(atob(zipBase64), (c) => c.charCodeAt(0));
      const artifactZip = await (await loadJSZip()).loadAsync(zipBytes);
      
      // Find the PDF file in the artifact
      let pdfFile = artifactZip.file("booklet.pdf");
      if (!pdfFile) {
        // Try to find any PDF file
        const pdfFiles = Object.keys(artifactZip.files).filter(f => f.endsWith(".pdf"));
        if (pdfFiles.length > 0) {
          pdfFile = artifactZip.file(pdfFiles[0]);
        }
      }
      
      if (!pdfFile) {
        throw new Error("PDF not found in artifact");
      }

      const pdfBytes = await pdfFile.async("arraybuffer");
      const pdfBlob = new Blob([pdfBytes], { type: "application/pdf" });

      setCompileState({
        stage: "completed",
        message: "PDF compiled successfully!",
        htmlUrl,
        pdfBlob,
      });

      toast.success("PDF compiled successfully!");

    } catch (error: unknown) {
      console.error("Compile error:", error);
      const message = error instanceof Error ? error.message : "Failed to compile PDF";
      setCompileState({
        stage: "failed",
        message,
        htmlUrl: compileState.htmlUrl,
      });
      toast.error(message);
    }
  };

  const handleDownloadPdf = () => {
    if (!compileState.pdfBlob) return;
    
    const url = URL.createObjectURL(compileState.pdfBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Oxford-Cambridge-Mock-Interview-Booklet.pdf";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const resetCompileState = () => {
    abortRef.current = true;
    setCompileState({ stage: "idle", message: "" });
  };

  const getDifficultyLabel = (value: number) => {
    if (value <= 2) return "Easy";
    if (value <= 3) return "Medium";
    return "Hard";
  };

  const isCompiling = ["generating", "uploading", "triggering", "compiling", "downloading"].includes(compileState.stage);

  return (
    <Dialog open={open} onOpenChange={(newOpen) => {
      if (!newOpen && isCompiling) {
        abortRef.current = true;
      }
      if (!newOpen) {
        resetCompileState();
      }
      setOpen(newOpen);
    }}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline">
            <Download className="h-4 w-4 mr-2" />
            Download Booklet
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderArchive className="h-5 w-5" />
            Export Booklet
          </DialogTitle>
          <DialogDescription>
            Download LaTeX source files or compile directly to PDF.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Include options */}
          <div className="space-y-4">
            <div className="flex items-center space-x-2">
              <Checkbox
                id="includeHints"
                checked={includeHints}
                onCheckedChange={(checked) => setIncludeHints(checked as boolean)}
                disabled={isCompiling || loading}
              />
              <Label htmlFor="includeHints" className="cursor-pointer">
                Include hints section
              </Label>
            </div>

            <div className="flex items-center space-x-2">
              <Checkbox
                id="includeAnswers"
                checked={includeAnswers}
                onCheckedChange={(checked) => setIncludeAnswers(checked as boolean)}
                disabled={isCompiling || loading}
              />
              <Label htmlFor="includeAnswers" className="cursor-pointer">
                Include model answers section
              </Label>
            </div>
          </div>

          {/* Difficulty range */}
          <div className="space-y-3">
            <Label>
              Difficulty range: {getDifficultyLabel(difficultyRange[0])} - {getDifficultyLabel(difficultyRange[1])}
            </Label>
            <Slider
              value={difficultyRange}
              onValueChange={setDifficultyRange}
              min={1}
              max={5}
              step={1}
              className="w-full"
              disabled={isCompiling || loading}
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Easy (1)</span>
              <span>Medium (3)</span>
              <span>Hard (5)</span>
            </div>
          </div>

          {/* Compile Status */}
          {compileState.stage !== "idle" && (
            <div className={`rounded-md p-4 text-sm ${
              compileState.stage === "failed" 
                ? "bg-destructive/10 text-destructive" 
                : compileState.stage === "completed"
                ? "bg-green-500/10 text-green-700 dark:text-green-400"
                : "bg-muted"
            }`}>
              <div className="flex items-center gap-2">
                {isCompiling && <Loader2 className="h-4 w-4 animate-spin" />}
                {compileState.stage === "completed" && <FileText className="h-4 w-4" />}
                <span className="font-medium">{compileState.message}</span>
              </div>
              
              {compileState.htmlUrl && (
                <a
                  href={compileState.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 mt-2 text-xs underline hover:no-underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  View build log
                </a>
              )}

              {compileState.stage === "completed" && compileState.pdfBlob && (
                <Button
                  onClick={handleDownloadPdf}
                  className="mt-3 w-full"
                  size="sm"
                >
                  <Download className="h-4 w-4 mr-2" />
                  Download PDF
                </Button>
              )}
            </div>
          )}

          {/* Info about output */}
          {compileState.stage === "idle" && (
            <div className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
              <p className="font-medium mb-1">Download options:</p>
              <ul className="list-disc list-inside space-y-1 text-xs">
                <li><strong>Download ZIP</strong> - LaTeX source + images for manual compilation</li>
                <li><strong>Compile PDF</strong> - Automatically compile to PDF (takes ~1-2 min)</li>
              </ul>
            </div>
          )}
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button 
            variant="outline" 
            onClick={() => setOpen(false)} 
            disabled={loading || isCompiling}
          >
            Cancel
          </Button>
          <Button 
            variant="secondary"
            onClick={handleExport} 
            disabled={loading || isCompiling}
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <FolderArchive className="h-4 w-4 mr-2" />
                Download ZIP
              </>
            )}
          </Button>
          <Button 
            onClick={handleCompilePdf} 
            disabled={loading || isCompiling}
          >
            {isCompiling ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Compiling...
              </>
            ) : (
              <>
                <FileText className="h-4 w-4 mr-2" />
                Compile PDF
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
