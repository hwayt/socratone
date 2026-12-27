import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { 
  VoiceProvider, 
  getVoiceProviderConfig, 
  isVoiceProviderConfigured,
  DEFAULT_OPENAI_REALTIME_MODEL,
  REALTIME_PRICING,
  TURN_DETECTION
} from '../_shared/voice-providers.ts';
import { checkDemoAccess, clientIp, DEMO_SYSTEM_PROMPT } from './demo.ts';
import { checkSessionRate, loadTutorContext } from '../_shared/tutor-context.ts';
import { buildTutorPrompt } from '../_shared/tutor-prompt.ts';
import { createDemoTicket } from '../_shared/demo-ticket.ts';
import { corsHeaders } from '../_shared/cors.ts';

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const isDemo = body?.demoQuestionId !== undefined;

    const authHeader = req.headers.get('Authorization');
    if (!isDemo && !authHeader) {
      console.error("Missing authorization header");
      return new Response(JSON.stringify({ error: 'Unauthorized - missing authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');

    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error('Supabase configuration is missing');
    }

    // Stays null for /demo, which works without an account
    let userId: string | null = null;

    // Nothing the tutor is told comes from the request: demo sessions are built from the demo question, and
    // signed-in sessions from the database for the question id below. Anything else in the body is ignored.
    let questionText: string | undefined;
    let modelAnswer: string | undefined;
    let systemPrompt: string | undefined;
    let subjectPrompt: string | undefined;
    let topicPrompt: string | undefined;
    let terminationPrompt: string | undefined;
    let notesToGpt: string | undefined;
    // deno-lint-ignore no-explicit-any
    let hints: any[] | undefined;
    let questionId: string | undefined;

    if (isDemo) {
      const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      if (!supabaseServiceKey) {
        throw new Error('Supabase configuration is missing');
      }

      const access = await checkDemoAccess(
        createClient(supabaseUrl, supabaseServiceKey),
        body.demoQuestionId,
        clientIp(req),
      );
      if (!access.ok) {
        return new Response(JSON.stringify({ error: access.error }), {
          status: access.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Everything the model is told comes from the server, never the browser
      questionText = access.question.question_text;
      modelAnswer = access.question.model_answer;
      hints = access.question.hints;
      systemPrompt = DEMO_SYSTEM_PROMPT;
      subjectPrompt = '';
      topicPrompt = '';
      terminationPrompt = undefined;
      notesToGpt = undefined;
      questionId = body.demoQuestionId;
    } else {
      const supabase = createClient(supabaseUrl, supabaseAnonKey, {
        global: {
          headers: { Authorization: authHeader as string }
        }
      });

      const { data: { user }, error: authError } = await supabase.auth.getUser();

      if (authError || !user) {
        console.error("Authentication failed:", authError?.message);
        return new Response(JSON.stringify({ error: 'Unauthorized - invalid or expired token' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      userId = user.id;
      console.log("Authenticated user:", user.id);

      const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      if (!supabaseServiceKey) {
        throw new Error('Supabase configuration is missing');
      }
      const admin = createClient(supabaseUrl, supabaseServiceKey);

      // The question, answer, hints, notes and prompts are loaded here, and only if this user may be offered it
      const context = await loadTutorContext(admin, body?.questionId, user.id);
      if (!context.ok) {
        return new Response(JSON.stringify({ error: context.error }), {
          status: context.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Checked after access, so a refused request doesn't use up the user's allowance
      const rate = await checkSessionRate(admin, user.id);
      if (!rate.ok) {
        return new Response(JSON.stringify({ error: rate.error }), {
          status: rate.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      ({ questionText, modelAnswer, systemPrompt, subjectPrompt, topicPrompt, terminationPrompt, notesToGpt, hints } =
        context.inputs);
      questionId = body.questionId;
    }

    // Input validation constants
    const MAX_QUESTION_LENGTH = 10000;
    const MAX_ANSWER_LENGTH = 20000;
    const MAX_PROMPT_LENGTH = 5000;
    const MAX_NOTES_LENGTH = 3000;
    
    console.log("Request parameters:", { 
      questionText: questionText?.substring(0, 50), 
      modelAnswer: modelAnswer?.substring(0, 50),
      hasSystemPrompt: !!systemPrompt,
      hasSubjectPrompt: !!subjectPrompt,
      hasTopicPrompt: !!topicPrompt,
      hasTerminationPrompt: !!terminationPrompt,
      hasNotesToGpt: !!notesToGpt,
      hintsCount: hints?.length || 0
    });

    // Validate input lengths
    if (questionText && questionText.length > MAX_QUESTION_LENGTH) {
      return new Response(JSON.stringify({ error: `Question text exceeds maximum length of ${MAX_QUESTION_LENGTH} characters` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (modelAnswer && modelAnswer.length > MAX_ANSWER_LENGTH) {
      return new Response(JSON.stringify({ error: `Model answer exceeds maximum length of ${MAX_ANSWER_LENGTH} characters` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (systemPrompt && systemPrompt.length > MAX_PROMPT_LENGTH) {
      return new Response(JSON.stringify({ error: `System prompt exceeds maximum length of ${MAX_PROMPT_LENGTH} characters` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (subjectPrompt && subjectPrompt.length > MAX_PROMPT_LENGTH) {
      return new Response(JSON.stringify({ error: `Subject prompt exceeds maximum length of ${MAX_PROMPT_LENGTH} characters` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (topicPrompt && topicPrompt.length > MAX_PROMPT_LENGTH) {
      return new Response(JSON.stringify({ error: `Topic prompt exceeds maximum length of ${MAX_PROMPT_LENGTH} characters` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (terminationPrompt && terminationPrompt.length > MAX_PROMPT_LENGTH) {
      return new Response(JSON.stringify({ error: `Termination prompt exceeds maximum length of ${MAX_PROMPT_LENGTH} characters` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (notesToGpt && notesToGpt.length > MAX_NOTES_LENGTH) {
      return new Response(JSON.stringify({ error: `Notes to GPT exceeds maximum length of ${MAX_NOTES_LENGTH} characters` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!questionText || !modelAnswer || !systemPrompt) {
      const missing = [
        !questionText && 'questionText',
        !modelAnswer && 'modelAnswer',
        !systemPrompt && 'systemPrompt',
      ].filter(Boolean).join(', ');
      console.error("Missing required parameters:", missing, "questionId:", questionId);
      return new Response(JSON.stringify({
        error: `Voice tutor can't start because this question is missing: ${missing}.`
      }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Get voice provider from platform settings
    let voiceProvider: VoiceProvider = 'openai_realtime';
    let voiceModel: string | undefined;
    
    try {
      const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      if (supabaseServiceKey) {
        const adminSupabase = createClient(supabaseUrl, supabaseServiceKey);
        const { data: settings } = await adminSupabase
          .from('platform_ai_settings')
          .select('voice_provider, openai_realtime_model, xai_realtime_model')
          .eq('scope_type', 'platform')
          .is('scope_id', null)
          .single();
        
        if (settings) {
          voiceProvider = settings.voice_provider as VoiceProvider;
          voiceModel = voiceProvider === 'openai_realtime' 
            ? settings.openai_realtime_model 
            : settings.xai_realtime_model;
        }
      }
    } catch (e) {
      console.log('Could not fetch platform settings, using default:', e);
    }

    console.log("Using voice provider:", voiceProvider, "Model:", voiceModel);

    // The xAI proxy needs a signed-in user's token
    if (isDemo && voiceProvider !== 'openai_realtime') {
      return new Response(JSON.stringify({ error: "The demo is unavailable right now. Please try again shortly." }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Check if provider is configured
    if (!isVoiceProviderConfigured(voiceProvider)) {
      const requiredKey = voiceProvider === 'xai_realtime' ? 'XAI_API_KEY' : 'OPENAI_API_KEY';
      return new Response(JSON.stringify({ 
        error: `Voice provider ${voiceProvider} is not configured. Missing ${requiredKey}.` 
      }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const fullSystemPrompt = buildTutorPrompt({
      systemPrompt,
      subjectPrompt,
      topicPrompt,
      questionText,
      hints,
      modelAnswer,
      notesToGpt,
      terminationPrompt,
    });

    console.log("Creating Realtime session with prompt length:", fullSystemPrompt.length, "Provider:", voiceProvider);
    
    let responseData: any;
    const modelUsed = voiceModel || (voiceProvider === 'openai_realtime' ? DEFAULT_OPENAI_REALTIME_MODEL : 'grok-3');

    if (isDemo) {
      // A WebRTC key would let the browser talk to OpenAI directly, where nothing could end the
      // session. voice-proxy relays demo audio instead, and closes it at the time limit.
      const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') as string;
      const ticket = await createDemoTicket(questionId as string, supabaseServiceKey);
      const supabaseProjectId = supabaseUrl.replace('https://', '').split('.')[0];

      responseData = {
        voice_provider: 'openai_realtime',
        connection_type: 'websocket_proxy',
        websocket_url: `wss://${supabaseProjectId}.supabase.co/functions/v1/voice-proxy?demo_ticket=${encodeURIComponent(ticket)}`,
        model: modelUsed,
      };

    } else if (voiceProvider === 'openai_realtime') {
      // OpenAI WebRTC-based realtime
      const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');
      if (!OPENAI_API_KEY) {
        throw new Error('OPENAI_API_KEY is not set');
      }

      const response = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${OPENAI_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          session: {
            type: "realtime",
            model: modelUsed,
            instructions: fullSystemPrompt,
            audio: {
              input: {
                turn_detection: TURN_DETECTION,
                transcription: {
                  model: "whisper-1"
                }
              },
              output: {
                voice: "ballad"
              }
            }
          }
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("OpenAI API error:", response.status, errorText);

        let openAiCode: string | undefined;
        try {
          openAiCode = JSON.parse(errorText)?.error?.code;
        } catch {
          // Non-JSON error body; the status alone is reported
        }

        // Full OpenAI details stay in the function logs. A 401 from OpenAI is reported as 502
        // so the client doesn't mistake a server API key problem for an expired user session.
        const isRateLimited = response.status === 429;
        return new Response(
          JSON.stringify({
            error: isRateLimited
              ? 'The voice service is busy or out of credits. Please try again shortly.'
              : `Voice session could not start (OpenAI ${response.status}${openAiCode ? `: ${openAiCode}` : ''}).`
          }),
          {
            status: isRateLimited ? 429 : 502,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        );
      }

      // Only return what the browser needs: OpenAI's response also echoes the session
      // instructions, which contain the confidential model answer.
      const clientSecret = await response.json();
      responseData = {
        value: clientSecret.value,
        expires_at: clientSecret.expires_at,
        voice_provider: 'openai_realtime',
        connection_type: 'webrtc',
        model: modelUsed,
        // The browser switches turn detection off while the AI speaks, and restores this
        turn_detection: TURN_DETECTION,
      };

    } else if (voiceProvider === 'xai_realtime') {
      // xAI uses our WebSocket proxy - don't expose API key to client
      const XAI_API_KEY = Deno.env.get('XAI_API_KEY');
      if (!XAI_API_KEY) {
        throw new Error('XAI_API_KEY is not set');
      }

      // Extract the user's access token from the authorization header
      // The authHeader is in the format "Bearer <token>"
      const accessToken = (authHeader as string).replace('Bearer ', '');
      
      if (!accessToken) {
        throw new Error('Could not get user access token for proxy');
      }

      // Return connection info for our WebSocket proxy (not xAI directly)
      const supabaseProjectId = supabaseUrl.replace('https://', '').split('.')[0];
      const proxyUrl = `wss://${supabaseProjectId}.supabase.co/functions/v1/voice-proxy`;
      
      // URL-encode the instructions for the proxy
      const encodedInstructions = encodeURIComponent(fullSystemPrompt);
      
      responseData = {
        voice_provider: 'xai_realtime',
        connection_type: 'websocket_proxy',
        websocket_url: `${proxyUrl}?token=${accessToken}&model=${modelUsed}&instructions=${encodedInstructions}`,
        model: modelUsed,
        // Session config for client to send after connection
        session_config: {
          voice: 'alloy',
          turn_detection: TURN_DETECTION
        }
      };
    }

    console.log("Session created successfully for provider:", voiceProvider);

    // Log API usage
    try {
      const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      
      if (supabaseServiceKey) {
        const adminSupabase = createClient(supabaseUrl, supabaseServiceKey);
        
        const estimatedPromptTokens = Math.ceil(fullSystemPrompt.length / 4);
        const pricing = REALTIME_PRICING[modelUsed] || REALTIME_PRICING[DEFAULT_OPENAI_REALTIME_MODEL];
        const estimatedCost = (estimatedPromptTokens / 1_000_000) * pricing.text_input;
        
        const { error: usageError } = await adminSupabase
          .from('openai_api_usage')
          .insert({
            user_id: userId,
            question_id: questionId || null,
            model: modelUsed,
            endpoint: 'realtime_sessions',
            prompt_tokens: estimatedPromptTokens,
            completion_tokens: 0,
            total_tokens: estimatedPromptTokens,
            estimated_cost_usd: estimatedCost,
            use_case: isDemo ? 'demo' : 'conversation'
          });
        
        if (usageError) {
          console.error('Error logging API usage:', usageError);
        } else {
          console.log('API usage logged:', { 
            voice_provider: voiceProvider,
            model: modelUsed,
            promptTokens: estimatedPromptTokens, 
            estimatedCost: estimatedCost.toFixed(6),
            use_case: 'conversation'
          });
        }
      }
    } catch (logError) {
      console.error('Error logging API usage:', logError);
    }

    return new Response(JSON.stringify(responseData), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : 'Unknown error occurred' 
      }), 
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
