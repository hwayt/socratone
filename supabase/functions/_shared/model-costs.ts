// Cost per 1M tokens for different models (approximate). Used to log openai_api_usage.
export const MODEL_COSTS: Record<string, { input: number; output: number }> = {
  'gpt-5-mini-2025-08-07': { input: 0.15, output: 0.60 },
  'gpt-5-2025-08-07': { input: 2.50, output: 10.00 },
  'gpt-4o-mini': { input: 0.15, output: 0.60 },
  'gpt-4o': { input: 2.50, output: 10.00 },
  'grok-3-latest': { input: 3.00, output: 15.00 },
  'claude-3-5-sonnet-20241022': { input: 3.00, output: 15.00 },
  'gpt-6-luna': { input: 0.10, output: 0.50 },
};

export function calculateCost(model: string, promptTokens: number, completionTokens: number): number {
  const costs = MODEL_COSTS[model] || { input: 0.15, output: 0.60 };
  return (promptTokens * costs.input + completionTokens * costs.output) / 1_000_000;
}

// Supabase Edge Runtime keeps the worker alive for promises passed to waitUntil after the
// response is sent. Elsewhere (tests, local serve without it) the promise just runs unawaited.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

export function runAfterResponse(task: Promise<unknown>): void {
  const guarded = task.catch((e) => console.error("Background task failed:", e instanceof Error ? e.message : e));
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) {
    EdgeRuntime.waitUntil(guarded);
  }
}
