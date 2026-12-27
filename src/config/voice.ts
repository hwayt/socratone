// Voice tutor timings shown in the browser.
// The silence threshold itself is SILENCE_DURATION_MS in supabase/functions/_shared/voice-providers.ts.

// How long the student has been quiet before showing "Take your time".
export const TAKE_YOUR_TIME_AFTER_MS = 10_000;

// The longest "I'm still thinking" can hold back the AI's reply.
export const THINKING_HOLD_MAX_MS = 60_000;

// If the student's turn was committed and no reply has started after this long, ask for one.
export const RESPONSE_SAFETY_NET_MS = 2_000;
