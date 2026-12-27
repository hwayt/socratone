import { useState, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { BookOpen, Download, FileText, Loader2, ExternalLink, Clock, Info } from "lucide-react";
const loadJSZip = async () => (await import("jszip")).default;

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
  completedAt?: Date;
}

interface DownloadTextbookCardProps {
  courseId: string;
  courseName: string;
}

export const DownloadTextbookCard = ({ courseId, courseName }: DownloadTextbookCardProps) => {
  const [watermarkText, setWatermarkText] = useState("");
  const [exporting, setExporting] = useState(false);
  const [compileState, setCompileState] = useState<CompileState>({
    stage: "idle",
    message: "",
  });
  const abortRef = useRef(false);

  const isCompiling = ["generating", "uploading", "triggering", "compiling", "downloading"].includes(compileState.stage);

  const handleExportTextbook = async () => {
    setExporting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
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
            courseId,
            includeHints: true,
            includeAnswers: true,
            watermarkText: watermarkText.trim() || null
          }),
        }
      );

      if (!response.ok) {
        const text = await response.text();
        let message = `Export failed: ${response.status}`;
        try {
          const json = JSON.parse(text);
          message = json?.error || message;
        } catch {
          if (text) message = text;
        }
        throw new Error(message);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${courseName.replace(/[^a-zA-Z0-9-_]/g, "-")}-textbook.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success("LaTeX files exported! Open the ZIP and compile booklet.tex with Overleaf or pdflatex.", { duration: 5000 });
    } catch (error: any) {
      console.error("Export error:", error);
      toast.error(error.message || "Failed to export textbook");
    } finally {
      setExporting(false);
    }
  };

  const handleCompilePdf = async () => {
    setCompileState({ stage: "generating", message: "Generating LaTeX source..." });
    abortRef.current = false;

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error("Please sign in to compile");
        setCompileState({ stage: "idle", message: "" });
        return;
      }

      // Step 1: Generate the booklet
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
            courseId,
            includeHints: true,
            includeAnswers: true,
            watermarkText: watermarkText.trim() || null
          }),
        }
      );

      if (!exportResponse.ok) {
        throw new Error(`Failed to generate LaTeX: ${exportResponse.status}`);
      }

      const zipBuffer = await exportResponse.arrayBuffer();
      const zip = await (await loadJSZip()).loadAsync(zipBuffer);
      
      const texFile = zip.file("booklet.tex");
      if (!texFile) {
        throw new Error("booklet.tex not found in generated ZIP");
      }
      const texContent = await texFile.async("string");

      const images: Array<{ filename: string; base64: string }> = [];
      for (const relativePath of Object.keys(zip.files)) {
        if (relativePath.startsWith("images/") && !zip.files[relativePath].dir) {
          const filename = relativePath.replace("images/", "");
          const imageData = await zip.files[relativePath].async("base64");
          images.push({ filename, base64: imageData });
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
          body: JSON.stringify({ action: "upload", texContent, images }),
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
          body: JSON.stringify({ action: "trigger" }),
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
      const timeout = 5 * 60 * 1000;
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
            body: JSON.stringify({ action: "poll", dispatchTimestamp }),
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
          body: JSON.stringify({ action: "download", artifactId }),
        }
      );

      if (!downloadResponse.ok) {
        const error = await downloadResponse.json();
        throw new Error(error.error || "Failed to download PDF");
      }

      const { zipBase64 } = await downloadResponse.json();
      
      const zipBytes = Uint8Array.from(atob(zipBase64), (c) => c.charCodeAt(0));
      const artifactZip = await (await loadJSZip()).loadAsync(zipBytes);
      
      let pdfFile = artifactZip.file("booklet.pdf");
      if (!pdfFile) {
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
        completedAt: new Date(),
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
    a.download = `${courseName.replace(/[^a-zA-Z0-9-_]/g, "-")}-textbook.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const resetCompileState = () => {
    abortRef.current = true;
    setCompileState({ stage: "idle", message: "" });
  };

  const formatDate = (date: Date) => {
    return date.toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-primary" />
          <CardTitle>Download Textbook</CardTitle>
        </div>
        <CardDescription>
          Generate a beautifully formatted PDF textbook from all your course content, including documents, topic guides, readings, and practice questions with model answers.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Info section */}
        <div className="flex items-start gap-3 p-4 rounded-lg bg-muted/50 border">
          <Info className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
          <div className="text-sm text-muted-foreground space-y-2">
            <p>
              <strong>Compile PDF</strong> generates your textbook automatically in the cloud. This process typically takes <strong>1–5 minutes</strong> depending on the size of your course.
            </p>
            <p>
              <strong>Download .tex</strong> exports the raw LaTeX source files, allowing you to edit the textbook manually and compile it on your own machine using tools like <a href="https://www.overleaf.com" target="_blank" rel="noopener noreferrer" className="text-primary underline hover:no-underline">Overleaf</a> or a local LaTeX installation.
            </p>
          </div>
        </div>

        {/* Watermark input */}
        <div className="flex items-center gap-3">
          <Label htmlFor="watermark" className="text-sm text-muted-foreground whitespace-nowrap">
            Watermark (optional):
          </Label>
          <Input
            id="watermark"
            placeholder="e.g., DRAFT or student name"
            value={watermarkText}
            onChange={(e) => setWatermarkText(e.target.value)}
            className="max-w-xs"
          />
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-3">
          <Button 
            onClick={handleCompilePdf} 
            disabled={exporting || isCompiling}
            className="gap-2"
          >
            {isCompiling ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Compiling...
              </>
            ) : (
              <>
                <FileText className="h-4 w-4" />
                Compile PDF
              </>
            )}
          </Button>
          
          <Button 
            variant="outline" 
            onClick={handleExportTextbook} 
            disabled={exporting || isCompiling}
            className="gap-2"
          >
            {exporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Exporting...
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                Download .tex
              </>
            )}
          </Button>

          {/* Last compiled file button */}
          {compileState.stage === "completed" && compileState.pdfBlob && compileState.completedAt && (
            <Button 
              variant="secondary" 
              onClick={handleDownloadPdf}
              className="gap-2"
            >
              <Download className="h-4 w-4" />
              <span>Last compiled: {formatDate(compileState.completedAt)}</span>
            </Button>
          )}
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

            {isCompiling && (
              <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" />
                This usually takes 1–5 minutes
              </div>
            )}
            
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

            <div className="flex items-center gap-2 mt-3">
              {compileState.stage === "completed" && compileState.pdfBlob && (
                <Button onClick={handleDownloadPdf} size="sm">
                  <Download className="h-4 w-4 mr-2" />
                  Download PDF
                </Button>
              )}
              {(compileState.stage === "completed" || compileState.stage === "failed") && (
                <Button onClick={resetCompileState} size="sm" variant="outline">
                  Dismiss
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
