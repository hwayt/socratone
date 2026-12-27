// Multi-provider Voice AI support
export type VoiceProvider = 'openai_realtime' | 'xai_realtime';

export const DEFAULT_OPENAI_REALTIME_MODEL = 'gpt-realtime-1.5';

// How long a student can pause before the AI treats their turn as finished. Tune this one value:
// realtime-token sends it to the browser, and voice-proxy uses it for xAI.
export const SILENCE_DURATION_MS = 3500;

export const TURN_DETECTION = {
  type: 'server_vad',
  threshold: 0.75,
  prefix_padding_ms: 500,
  silence_duration_ms: SILENCE_DURATION_MS,
};

interface VoiceProviderConfig {
  baseUrl: string;
  model: string;
  getHeaders: () => Record<string, string>;
  supportsWebRTC: boolean;
}

export function getVoiceProviderConfig(provider: VoiceProvider, customModel?: string): VoiceProviderConfig {
  switch (provider) {
    case 'xai_realtime':
      return {
        baseUrl: 'https://api.x.ai/v1/realtime',
        model: customModel || 'grok-3',
        getHeaders: () => ({
          'Authorization': `Bearer ${Deno.env.get('XAI_API_KEY')}`,
          'Content-Type': 'application/json',
        }),
        supportsWebRTC: false, // xAI uses WebSocket only
      };
    
    case 'openai_realtime':
    default:
      return {
        baseUrl: 'https://api.openai.com/v1/realtime',
        model: customModel || DEFAULT_OPENAI_REALTIME_MODEL,
        getHeaders: () => ({
          'Authorization': `Bearer ${Deno.env.get('OPENAI_API_KEY')}`,
          'Content-Type': 'application/json',
        }),
        supportsWebRTC: true,
      };
  }
}

// Check if voice provider has required API key configured
export function isVoiceProviderConfigured(provider: VoiceProvider): boolean {
  switch (provider) {
    case 'xai_realtime':
      return !!Deno.env.get('XAI_API_KEY');
    case 'openai_realtime':
    default:
      return !!Deno.env.get('OPENAI_API_KEY');
  }
}

// Get the required secret key name for a provider
export function getVoiceProviderSecretKey(provider: VoiceProvider): string {
  switch (provider) {
    case 'xai_realtime':
      return 'XAI_API_KEY';
    case 'openai_realtime':
    default:
      return 'OPENAI_API_KEY';
  }
}

// Voice session creation result
export interface VoiceSessionResult {
  provider: VoiceProvider;
  model: string;
  connectionType: 'webrtc' | 'websocket';
  // For WebRTC (OpenAI)
  value?: string;
  // For WebSocket (xAI)
  websocket_url?: string;
  auth_token?: string;
}

// Realtime API pricing (per million tokens)
export const REALTIME_PRICING: Record<string, {
  text_input: number;
  text_output: number;
  audio_input: number;
  audio_output: number;
}> = {
  'gpt-realtime-1.5': {
    text_input: 4.00,
    text_output: 16.00,
    audio_input: 32.00,
    audio_output: 64.00
  },
  'grok-3': {
    text_input: 3.00,
    text_output: 15.00,
    audio_input: 30.00,
    audio_output: 60.00
  }
};

// Create xAI Realtime session info (WebSocket - client connects directly)
export async function createXAIRealtimeSession(
  systemPrompt: string,
  model: string = 'grok-3'
): Promise<{ websocket_url: string; auth_token: string; model: string; instructions: string }> {
  const XAI_API_KEY = Deno.env.get('XAI_API_KEY');
  if (!XAI_API_KEY) {
    throw new Error('XAI_API_KEY is not configured');
  }

  // xAI uses OpenAI-compatible Realtime API over WebSocket
  // The client will connect directly to the WebSocket endpoint
  // We return the auth token and URL for the client to use
  return {
    websocket_url: `wss://api.x.ai/v1/realtime?model=${model}`,
    auth_token: XAI_API_KEY, // Note: In production, you'd want to create an ephemeral token
    model,
    instructions: systemPrompt
  };
}
