import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

interface CompileRequest {
  action: "upload" | "trigger" | "poll" | "download";
  texContent?: string;
  images?: Array<{ filename: string; base64: string }>;
  runId?: number;
  artifactId?: number;
  dispatchTimestamp?: string;
}

const GITHUB_OWNER = Deno.env.get("GITHUB_OWNER") ?? "your-github-user";
const GITHUB_REPO = Deno.env.get("GITHUB_REPO") ?? "latex-booklet-builder";
const GITHUB_BRANCH = "main";
const WORKFLOW_FILE = "build-pdf.yml";

const getGithubHeaders = (token: string) => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
});

async function getFileSha(
  token: string,
  path: string
): Promise<string | null> {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${path}?ref=${GITHUB_BRANCH}`;
  console.log(`Checking existing file: ${path}`);
  
  const response = await fetch(url, {
    headers: getGithubHeaders(token),
  });

  if (response.status === 200) {
    const data = await response.json();
    console.log(`File exists, SHA: ${data.sha}`);
    return data.sha;
  } else if (response.status === 404) {
    console.log(`File does not exist: ${path}`);
    return null;
  } else {
    const text = await response.text();
    console.error(`Error checking file ${path}: ${response.status} - ${text}`);
    throw new Error(`Failed to check file ${path}: ${response.status}`);
  }
}

async function uploadFile(
  token: string,
  path: string,
  content: string,
  message: string
): Promise<void> {
  console.log(`Uploading file: ${path}`);
  
  // Get existing SHA if file exists
  const sha = await getFileSha(token, path);

  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${path}`;
  const body: Record<string, string> = {
    message,
    content,
    branch: GITHUB_BRANCH,
  };

  if (sha) {
    body.sha = sha;
  }

  const response = await fetch(url, {
    method: "PUT",
    headers: {
      ...getGithubHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const text = await response.text();
    console.error(`Failed to upload ${path}: ${response.status} - ${text}`);
    throw new Error(`Failed to upload ${path}: ${response.status}`);
  }

  console.log(`Successfully uploaded: ${path}`);
}

async function triggerWorkflow(token: string): Promise<string> {
  console.log("Triggering workflow dispatch");
  const timestamp = new Date().toISOString();

  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/${WORKFLOW_FILE}/dispatches`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      ...getGithubHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ref: GITHUB_BRANCH }),
  });

  if (!response.ok) {
    const text = await response.text();
    console.error(`Failed to trigger workflow: ${response.status} - ${text}`);
    throw new Error(`Failed to trigger workflow: ${response.status}`);
  }

  console.log(`Workflow triggered at: ${timestamp}`);
  return timestamp;
}

interface WorkflowRun {
  id: number;
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
  event: string;
  head_branch: string;
}

async function getLatestRun(
  token: string,
  dispatchTimestamp: string
): Promise<WorkflowRun | null> {
  console.log(`Polling for workflow run after: ${dispatchTimestamp}`);
  
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/runs?per_page=10`;

  const response = await fetch(url, {
    headers: getGithubHeaders(token),
  });

  if (!response.ok) {
    const text = await response.text();
    console.error(`Failed to get workflow runs: ${response.status} - ${text}`);
    throw new Error(`Failed to get workflow runs: ${response.status}`);
  }

  const data = await response.json();
  const runs = data.workflow_runs as WorkflowRun[];

  // Find the newest workflow_dispatch run on main branch created after our dispatch
  const dispatchTime = new Date(dispatchTimestamp).getTime();
  
  const matchingRun = runs.find((run) => {
    const runTime = new Date(run.created_at).getTime();
    return (
      run.event === "workflow_dispatch" &&
      run.head_branch === GITHUB_BRANCH &&
      runTime >= dispatchTime - 5000 // Allow 5 second buffer
    );
  });

  if (matchingRun) {
    console.log(`Found run: ${matchingRun.id}, status: ${matchingRun.status}, conclusion: ${matchingRun.conclusion}`);
  } else {
    console.log("No matching run found yet");
  }

  return matchingRun || null;
}

interface Artifact {
  id: number;
  name: string;
  archive_download_url: string;
}

async function getArtifact(
  token: string,
  runId: number
): Promise<Artifact | null> {
  console.log(`Getting artifacts for run: ${runId}`);
  
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/runs/${runId}/artifacts`;

  const response = await fetch(url, {
    headers: getGithubHeaders(token),
  });

  if (!response.ok) {
    const text = await response.text();
    console.error(`Failed to get artifacts: ${response.status} - ${text}`);
    throw new Error(`Failed to get artifacts: ${response.status}`);
  }

  const data = await response.json();
  const artifacts = data.artifacts as Artifact[];

  const bookletArtifact = artifacts.find((a) => a.name === "booklet-pdf");
  
  if (bookletArtifact) {
    console.log(`Found artifact: ${bookletArtifact.id}`);
  } else {
    console.log("No booklet-pdf artifact found");
  }

  return bookletArtifact || null;
}

async function downloadArtifact(
  token: string,
  artifactId: number
): Promise<Uint8Array> {
  console.log(`Downloading artifact: ${artifactId}`);
  
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/artifacts/${artifactId}/zip`;

  const response = await fetch(url, {
    headers: getGithubHeaders(token),
  });

  if (!response.ok) {
    const text = await response.text();
    console.error(`Failed to download artifact: ${response.status} - ${text}`);
    throw new Error(`Failed to download artifact: ${response.status}`);
  }

  const buffer = await response.arrayBuffer();
  console.log(`Downloaded artifact: ${buffer.byteLength} bytes`);
  
  return new Uint8Array(buffer);
}

// Returns an error response unless the caller is a signed-in platform admin.
// The public anon key satisfies verify_jwt, so the user has to be checked here.
async function requireAdmin(req: Request): Promise<Response | null> {
  const deny = (status: number, error: string) =>
    new Response(JSON.stringify({ error }), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return deny(401, "Unauthorized");
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } }
  );

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return deny(401, "Unauthorized");
  }

  const { data: isAdmin, error: roleError } = await supabase.rpc("is_admin", { user_id: user.id });
  if (roleError) {
    console.error("Admin check failed:", roleError.message);
    return deny(403, "Access denied. Admin privileges required.");
  }
  if (isAdmin !== true) {
    console.log(`Access denied for user ${user.id}`);
    return deny(403, "Access denied. Admin privileges required.");
  }

  return null;
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const denied = await requireAdmin(req);
    if (denied) return denied;

    const token = Deno.env.get("GITHUB_TOKEN");
    if (!token) {
      console.error("GITHUB_TOKEN not configured");
      return new Response(
        JSON.stringify({ error: "GitHub token not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const body: CompileRequest = await req.json();
    console.log(`Action: ${body.action}`);

    switch (body.action) {
      case "upload": {
        if (!body.texContent) {
          return new Response(
            JSON.stringify({ error: "texContent is required for upload" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // Upload booklet.tex
        const texBase64 = btoa(unescape(encodeURIComponent(body.texContent)));
        await uploadFile(token, "booklet.tex", texBase64, "Update booklet.tex");

        // Upload images
        if (body.images && body.images.length > 0) {
          console.log(`Uploading ${body.images.length} images`);
          for (const image of body.images) {
            await uploadFile(
              token,
              `images/${image.filename}`,
              image.base64,
              `Update images/${image.filename}`
            );
          }
        }

        return new Response(
          JSON.stringify({ success: true, message: "Files uploaded successfully" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "trigger": {
        const timestamp = await triggerWorkflow(token);
        return new Response(
          JSON.stringify({ success: true, dispatchTimestamp: timestamp }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "poll": {
        if (!body.dispatchTimestamp) {
          return new Response(
            JSON.stringify({ error: "dispatchTimestamp is required for poll" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const run = await getLatestRun(token, body.dispatchTimestamp);

        if (!run) {
          return new Response(
            JSON.stringify({ status: "pending", message: "Waiting for workflow to start" }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        if (run.status !== "completed") {
          return new Response(
            JSON.stringify({
              status: "running",
              runId: run.id,
              htmlUrl: run.html_url,
              message: "Workflow is running",
            }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        if (run.conclusion !== "success") {
          return new Response(
            JSON.stringify({
              status: "failed",
              runId: run.id,
              htmlUrl: run.html_url,
              conclusion: run.conclusion,
              message: `Workflow failed with conclusion: ${run.conclusion}`,
            }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // Get artifact
        const artifact = await getArtifact(token, run.id);
        if (!artifact) {
          return new Response(
            JSON.stringify({
              status: "failed",
              runId: run.id,
              htmlUrl: run.html_url,
              message: "Workflow completed but no artifact found",
            }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        return new Response(
          JSON.stringify({
            status: "completed",
            runId: run.id,
            htmlUrl: run.html_url,
            artifactId: artifact.id,
            message: "Workflow completed successfully",
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "download": {
        if (!body.artifactId) {
          return new Response(
            JSON.stringify({ error: "artifactId is required for download" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const zipData = await downloadArtifact(token, body.artifactId);
        
        // Convert to base64 in chunks to avoid stack overflow
        let binaryString = "";
        const chunkSize = 32768;
        for (let i = 0; i < zipData.length; i += chunkSize) {
          const chunk = zipData.subarray(i, i + chunkSize);
          binaryString += String.fromCharCode.apply(null, [...chunk]);
        }
        const base64Zip = btoa(binaryString);
        
        return new Response(
          JSON.stringify({ success: true, zipBase64: base64Zip }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      default:
        return new Response(
          JSON.stringify({ error: "Invalid action" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
    }
  } catch (error: unknown) {
    console.error("Error in compile-pdf:", error);
    const message = error instanceof Error ? error.message : "Internal server error";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
