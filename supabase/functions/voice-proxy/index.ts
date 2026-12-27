import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { DEFAULT_OPENAI_REALTIME_MODEL, TURN_DETECTION } from "../_shared/voice-providers.ts";
import { verifyDemoTicket } from "../_shared/demo-ticket.ts";
import { buildTutorPrompt } from "../_shared/tutor-prompt.ts";
import { DEMO_SYSTEM_PROMPT } from "../realtime-token/demo.ts";
import { runDemoRelay } from "./demo-relay.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, upgrade, connection, sec-websocket-key, sec-websocket-version, sec-websocket-extensions, sec-websocket-protocol",
};

// Track active sessions per user for abuse control
const activeSessions = new Map<string, { count: number; startTime: number }>();
const MAX_SESSIONS_PER_USER = 1;
const MAX_SESSION_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

const jsonResponse = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// A logged-out /demo session. Each ticket buys one session, and the relay ends it at the time limit.
async function handleDemoSession(req: Request, ticket: string, supabaseUrl: string): Promise<Response> {
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const openAiKey = Deno.env.get("OPENAI_API_KEY");
  if (!serviceKey || !openAiKey) return jsonResponse(500, "Server configuration error");

  const verified = await verifyDemoTicket(ticket, serviceKey);
  if (!verified) return jsonResponse(401, "Invalid or expired demo session");

  const admin = createClient(supabaseUrl, serviceKey);

  // A ticket can't be reused to open a second connection
  const { data: firstUse, error: useError } = await admin.rpc("check_rate_limit", {
    p_email: `demo-ticket:${verified.id}`,
    p_action: "demo_ticket",
    p_max_attempts: 1,
    p_window_minutes: 5,
  });
  if (useError || firstUse !== true) return jsonResponse(401, "Invalid or expired demo session");

  const { data: rows, error: questionError } = await admin.rpc("get_demo_question", {
    p_question_id: verified.questionId,
  });
  const question = rows?.[0];
  if (questionError || !question) return jsonResponse(404, "Demo question not found");

  const { data: settings } = await admin
    .from("platform_ai_settings")
    .select("openai_realtime_model")
    .eq("scope_type", "platform")
    .is("scope_id", null)
    .maybeSingle();
  const model = settings?.openai_realtime_model || DEFAULT_OPENAI_REALTIME_MODEL;

  const instructions = buildTutorPrompt({
    systemPrompt: DEMO_SYSTEM_PROMPT,
    subjectPrompt: "",
    topicPrompt: "",
    questionText: question.question_text,
    hints: Array.isArray(question.hints) ? question.hints : [],
    modelAnswer: question.model_answer,
  });

  const { socket: client, response } = Deno.upgradeWebSocket(req);
  runDemoRelay({
    client,
    connectUpstream: () =>
      new WebSocket(`wss://api.openai.com/v1/realtime?model=${encodeURIComponent(model)}`, [
        "realtime",
        `openai-insecure-api-key.${openAiKey}`,
      ]),
    instructions,
    log: (message) => console.log(`[voice-proxy] ${message}`),
  });
  return response;
}

interface SessionState {
  userId: string;
  startTime: number;
  lastActivity: number;
  messagesFromClient: number;
  messagesFromUpstream: number;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey) {
    return new Response(JSON.stringify({ error: "Server configuration error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Check if this is a WebSocket upgrade request
  const upgradeHeader = req.headers.get("upgrade") || "";
  if (upgradeHeader.toLowerCase() !== "websocket") {
    return new Response(JSON.stringify({ error: "Expected WebSocket connection" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Get auth from URL params (browsers can't set headers on WebSocket connections)
  const url = new URL(req.url);

  const demoTicket = url.searchParams.get("demo_ticket");
  if (demoTicket) {
    return await handleDemoSession(req, demoTicket, supabaseUrl);
  }

  const token = url.searchParams.get("token");
  const model = url.searchParams.get("model") || "grok-3";
  const instructions = url.searchParams.get("instructions") || "";

  if (!token) {
    return new Response(JSON.stringify({ error: "Missing authentication token" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Verify the token and get user
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    console.error("Authentication failed:", authError?.message);
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  console.log(`[voice-proxy] User ${user.id} connecting, model: ${model}`);

  // Check for concurrent session limit
  const userSession = activeSessions.get(user.id);
  if (userSession && userSession.count >= MAX_SESSIONS_PER_USER) {
    console.log(`[voice-proxy] User ${user.id} exceeded session limit`);
    return new Response(JSON.stringify({ error: "Session limit reached. Please close existing voice sessions." }), {
      status: 429,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Verify voice provider is xai_realtime
  let voiceProvider = "openai_realtime";
  if (supabaseServiceKey) {
    try {
      const adminSupabase = createClient(supabaseUrl, supabaseServiceKey);
      const { data: settings } = await adminSupabase
        .from("platform_ai_settings")
        .select("voice_provider")
        .eq("scope_type", "platform")
        .is("scope_id", null)
        .single();

      if (settings) {
        voiceProvider = settings.voice_provider;
      }
    } catch (e) {
      console.log("[voice-proxy] Could not fetch settings, checking provider from request");
    }
  }

  // Get XAI API key
  const XAI_API_KEY = Deno.env.get("XAI_API_KEY");
  if (!XAI_API_KEY) {
    console.error("[voice-proxy] XAI_API_KEY not configured");
    return new Response(JSON.stringify({ error: "xAI voice is not configured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Upgrade to WebSocket
  const { socket: clientSocket, response } = Deno.upgradeWebSocket(req);

  // Session state
  const sessionState: SessionState = {
    userId: user.id,
    startTime: Date.now(),
    lastActivity: Date.now(),
    messagesFromClient: 0,
    messagesFromUpstream: 0,
  };

  // Track session
  const currentCount = activeSessions.get(user.id)?.count || 0;
  activeSessions.set(user.id, { count: currentCount + 1, startTime: Date.now() });

  let upstreamSocket: WebSocket | null = null;
  let sessionClosed = false;

  const cleanupSession = () => {
    if (sessionClosed) return;
    sessionClosed = true;

    // Decrement session count
    const session = activeSessions.get(user.id);
    if (session) {
      if (session.count <= 1) {
        activeSessions.delete(user.id);
      } else {
        activeSessions.set(user.id, { ...session, count: session.count - 1 });
      }
    }

    // Close sockets
    try {
      if (upstreamSocket && upstreamSocket.readyState === WebSocket.OPEN) {
        upstreamSocket.close();
      }
    } catch (e) {
      console.error("[voice-proxy] Error closing upstream:", e);
    }

    try {
      if (clientSocket.readyState === WebSocket.OPEN) {
        clientSocket.close();
      }
    } catch (e) {
      console.error("[voice-proxy] Error closing client:", e);
    }

    console.log(`[voice-proxy] Session ended for user ${user.id}, duration: ${Math.round((Date.now() - sessionState.startTime) / 1000)}s, messages: client=${sessionState.messagesFromClient}, upstream=${sessionState.messagesFromUpstream}`);
  };

  // Set up session duration timeout
  const maxDurationTimer = setTimeout(() => {
    console.log(`[voice-proxy] Max session duration reached for user ${user.id}`);
    cleanupSession();
  }, MAX_SESSION_DURATION_MS);

  // Set up idle timeout (resets on activity)
  let idleTimer = setTimeout(() => {
    console.log(`[voice-proxy] Idle timeout for user ${user.id}`);
    cleanupSession();
  }, IDLE_TIMEOUT_MS);

  const resetIdleTimer = () => {
    sessionState.lastActivity = Date.now();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      console.log(`[voice-proxy] Idle timeout for user ${user.id}`);
      cleanupSession();
    }, IDLE_TIMEOUT_MS);
  };

  clientSocket.onopen = () => {
    console.log(`[voice-proxy] Client connected, establishing upstream connection to xAI`);

    // Connect to xAI upstream with the API key
    const xaiUrl = `wss://api.x.ai/v1/realtime?model=${encodeURIComponent(model)}`;
    
    upstreamSocket = new WebSocket(xaiUrl, [
      "realtime",
      `openai-insecure-api-key.${XAI_API_KEY}`
    ]);

    upstreamSocket.onopen = () => {
      console.log(`[voice-proxy] Upstream xAI connection established`);

      // Send session config (explicitly enable audio I/O)
      try {
        const sessionUpdate = {
          type: "session.update",
          session: {
            modalities: ["text", "audio"],
            ...(instructions ? { instructions } : {}),
            voice: "alloy",
            input_audio_format: "pcm16",
            output_audio_format: "pcm16",
            turn_detection: TURN_DETECTION,
            input_audio_transcription: {
              model: "whisper-1",
            },
          },
        };

        upstreamSocket!.send(JSON.stringify(sessionUpdate));
        console.log("[voice-proxy] Sent session configuration to xAI");
      } catch (e) {
        console.error("[voice-proxy] Failed to send session config:", e);
        if (clientSocket.readyState === WebSocket.OPEN) {
          clientSocket.send(JSON.stringify({ type: "error", error: "Failed to initialize voice session" }));
        }
        cleanupSession();
      }
    };

    upstreamSocket.onmessage = (event) => {
      resetIdleTimer();
      sessionState.messagesFromUpstream++;

      // Log first message from upstream
      if (sessionState.messagesFromUpstream === 1) {
        try {
          const msg = JSON.parse(event.data);
          console.log(`[voice-proxy] First upstream message type: ${msg.type}`);
        } catch {
          console.log("[voice-proxy] First upstream message (non-JSON)");
        }
      }

      // Forward to client
      if (clientSocket.readyState === WebSocket.OPEN) {
        clientSocket.send(event.data);
      }
    };

    upstreamSocket.onerror = (error) => {
      console.error("[voice-proxy] Upstream error:", error);
      cleanupSession();
    };

    upstreamSocket.onclose = (event) => {
      console.log(`[voice-proxy] Upstream closed: code=${event.code}, reason=${event.reason}`);
      cleanupSession();
    };
  };

  clientSocket.onmessage = (event) => {
    resetIdleTimer();
    sessionState.messagesFromClient++;

    // Log first message from client
    if (sessionState.messagesFromClient === 1) {
      try {
        const msg = JSON.parse(event.data);
        console.log(`[voice-proxy] First client message type: ${msg.type}`);
      } catch {
        console.log("[voice-proxy] First client message (non-JSON/binary)");
      }
    }

    // Forward to upstream
    if (upstreamSocket && upstreamSocket.readyState === WebSocket.OPEN) {
      upstreamSocket.send(event.data);
    }
  };

  clientSocket.onerror = (error) => {
    console.error("[voice-proxy] Client error:", error);
    cleanupSession();
  };

  clientSocket.onclose = (event) => {
    console.log(`[voice-proxy] Client closed: code=${event.code}`);
    clearTimeout(maxDurationTimer);
    clearTimeout(idleTimer);
    cleanupSession();
  };

  // Log API usage
  if (supabaseServiceKey) {
    try {
      const adminSupabase = createClient(supabaseUrl, supabaseServiceKey);
      const estimatedPromptTokens = Math.ceil((instructions?.length || 0) / 4);
      const estimatedCost = (estimatedPromptTokens / 1_000_000) * 3.0; // xAI rate estimate

      await adminSupabase.from("openai_api_usage").insert({
        user_id: user.id,
        model: model,
        endpoint: "voice_proxy_xai",
        prompt_tokens: estimatedPromptTokens,
        completion_tokens: 0,
        total_tokens: estimatedPromptTokens,
        estimated_cost_usd: estimatedCost,
        use_case: "conversation"
      });
    } catch (e) {
      console.error("[voice-proxy] Error logging usage:", e);
    }
  }

  return response;
});
