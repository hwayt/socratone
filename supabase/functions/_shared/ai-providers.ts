// Multi-provider AI support
export type AIProvider = 'openai' | 'anthropic' | 'xai';

interface ProviderConfig {
  baseUrl: string;
  model: string;
  reasoningEffort?: 'none' | 'low';
  getHeaders: () => Record<string, string>;
}

export function getProviderConfig(provider: AIProvider): ProviderConfig {
  switch (provider) {
    case 'anthropic':
      return {
        baseUrl: 'https://api.anthropic.com/v1/messages',
        model: 'claude-3-5-sonnet-20241022',
        getHeaders: () => ({
          'x-api-key': Deno.env.get('ANTHROPIC_API_KEY') || '',
          'Content-Type': 'application/json',
          'anthropic-version': '2023-06-01',
        }),
      };

    case 'xai':
      return {
        baseUrl: 'https://api.x.ai/v1/chat/completions',
        model: 'grok-3-latest',
        getHeaders: () => ({
          'Authorization': `Bearer ${Deno.env.get('XAI_API_KEY')}`,
          'Content-Type': 'application/json',
        }),
      };

    case 'openai':
    default:
      return {
        baseUrl: 'https://api.openai.com/v1/chat/completions',
        model: 'gpt-6-luna',
        reasoningEffort: 'low',
        getHeaders: () => ({
          'Authorization': `Bearer ${Deno.env.get('OPENAI_API_KEY')}`,
          'Content-Type': 'application/json',
        }),
      };
  }
}

// Check if provider has required API key configured
export function isProviderConfigured(provider: AIProvider): boolean {
  switch (provider) {
    case 'openai':
      return !!Deno.env.get('OPENAI_API_KEY');
    case 'anthropic':
      return !!Deno.env.get('ANTHROPIC_API_KEY');
    case 'xai':
      return !!Deno.env.get('XAI_API_KEY');
    default:
      return false;
  }
}

// OpenAI reports exhausted credits and spend limits as 429 rather than 402
const BILLING_ERROR_CODES = [
  'credit_balance_exhausted',
  'insufficient_quota',
  'organization_spend_limit_exceeded',
  'project_spend_limit_exceeded',
];

export async function isCreditExhausted(response: Response): Promise<boolean> {
  if (response.status !== 429) return false;
  try {
    const { error } = await response.clone().json();
    return error?.type === 'insufficient_quota' || BILLING_ERROR_CODES.includes(error?.code);
  } catch {
    return false;
  }
}

// Helper to make API call to selected provider
export async function callAI(
  provider: AIProvider,
  messages: { role: string; content: string }[],
  options: { jsonMode?: boolean; stream?: boolean } = {}
): Promise<Response> {
  const config = getProviderConfig(provider);
  
  // Anthropic has a different API format
  if (provider === 'anthropic') {
    const systemMessage = messages.find(m => m.role === 'system');
    const nonSystemMessages = messages.filter(m => m.role !== 'system');
    
    const body: any = {
      model: config.model,
      max_tokens: 4096,
      messages: nonSystemMessages.map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
    };
    
    if (systemMessage) {
      body.system = systemMessage.content;
    }
    
    return fetch(config.baseUrl, {
      method: 'POST',
      headers: config.getHeaders(),
      body: JSON.stringify(body),
    });
  }
  
  // OpenAI-compatible API format (OpenAI, xAI)
  const body: any = {
    model: config.model,
    messages,
  };

  if (config.reasoningEffort) {
    body.reasoning_effort = config.reasoningEffort;
  }

  if (options.jsonMode) {
    body.response_format = { type: 'json_object' };
  }
  
  if (options.stream) {
    body.stream = true;
  }
  
  return fetch(config.baseUrl, {
    method: 'POST',
    headers: config.getHeaders(),
    body: JSON.stringify(body),
  });
}

// Parse response based on provider format
export async function parseAIResponse(provider: AIProvider, response: Response): Promise<string> {
  const data = await response.json();
  
  if (provider === 'anthropic') {
    return data.content?.[0]?.text || '';
  }
  
  // OpenAI-compatible format
  return data.choices?.[0]?.message?.content || '';
}
