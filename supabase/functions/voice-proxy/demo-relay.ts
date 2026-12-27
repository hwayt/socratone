// Relays a logged-out /demo voice session between the browser and OpenAI, so the server can end it.
// With WebRTC the browser talks to OpenAI directly and nothing here could stop a scripted caller.

import { TURN_DETECTION } from "../_shared/voice-providers.ts";

// The server-side limit. Tune with DEMO_SESSION_LIMIT_SECONDS in src/pages/Demo.tsx, the on-screen timer.
export const DEMO_MAX_SESSION_MS = 2 * 60 * 1000;

const MAX_QUEUED_MESSAGES = 500;
const MAX_MESSAGE_CHARS = 512 * 1024;

export interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  // deno-lint-ignore no-explicit-any
  onopen: ((this: any, event: any) => void) | null;
  // deno-lint-ignore no-explicit-any
  onmessage: ((this: any, event: any) => void) | null;
  // deno-lint-ignore no-explicit-any
  onerror: ((this: any, event: any) => void) | null;
  // deno-lint-ignore no-explicit-any
  onclose: ((this: any, event: any) => void) | null;
}

const OPEN = 1;

export function demoSessionConfig(instructions: string) {
  return {
    type: "session.update",
    session: {
      type: "realtime",
      instructions,
      audio: {
        input: {
          format: { type: "audio/pcm", rate: 24000 },
          turn_detection: TURN_DETECTION,
          transcription: { model: "whisper-1" },
        },
        output: {
          format: { type: "audio/pcm", rate: 24000 },
          voice: "ballad",
        },
      },
    },
  };
}

// Only what the demo needs. In particular no session.update, which could replace the tutor's
// prompt, and no options on response.create, which could override it for one reply.
export function filterClientMessage(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > MAX_MESSAGE_CHARS) return null;
  try {
    const message = JSON.parse(raw);
    switch (message?.type) {
      case "input_audio_buffer.append":
        return typeof message.audio === "string"
          ? JSON.stringify({ type: message.type, audio: message.audio })
          : null;
      case "response.create":
        return JSON.stringify({ type: "response.create" });
      case "conversation.item.create":
        return message.item?.role === "user" && message.item?.type === "message"
          ? JSON.stringify({ type: message.type, item: { type: "message", role: "user", content: message.item.content } })
          : null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

// OpenAI echoes the session in these, and its instructions contain the model answer
export function filterUpstreamMessage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const type = JSON.parse(raw)?.type;
    return type === "session.created" || type === "session.updated" ? null : raw;
  } catch {
    return null;
  }
}

export function runDemoRelay(options: {
  client: SocketLike;
  connectUpstream: () => SocketLike;
  instructions: string;
  maxSessionMs?: number;
  log?: (message: string) => void;
}): void {
  const { client, connectUpstream, instructions, log } = options;
  const maxSessionMs = options.maxSessionMs ?? DEMO_MAX_SESSION_MS;
  const deadline = Date.now() + maxSessionMs;

  let upstream: SocketLike | null = null;
  let upstreamReady = false;
  let ended = false;
  const queue: string[] = [];

  const end = (code: number, reason: string) => {
    if (ended) return;
    ended = true;
    clearTimeout(limitTimer);
    log?.(`Demo session ended: ${reason}`);
    for (const socket of [client, upstream]) {
      try {
        if (socket && socket.readyState <= OPEN) socket.close(code, reason);
      } catch {
        // Already closing
      }
    }
  };

  // Started now, not when OpenAI connects, so a slow or failed connection can't extend it
  const limitTimer = setTimeout(() => end(1000, "demo_time_limit"), maxSessionMs);

  const expired = () => {
    if (Date.now() < deadline) return false;
    end(1000, "demo_time_limit");
    return true;
  };

  const start = () => {
    try {
      upstream = connectUpstream();
    } catch {
      end(1011, "upstream_failed");
      return;
    }
    upstream.onopen = () => {
      if (ended || expired() || !upstream) return;
      upstream.send(JSON.stringify(demoSessionConfig(instructions)));
      upstreamReady = true;
      for (const message of queue.splice(0)) upstream.send(message);
    };
    upstream.onmessage = (event) => {
      if (ended || expired()) return;
      const message = filterUpstreamMessage(event.data);
      if (message && client.readyState === OPEN) client.send(message);
    };
    upstream.onerror = () => end(1011, "upstream_failed");
    upstream.onclose = () => end(1011, "upstream_closed");
  };

  client.onopen = start;
  client.onmessage = (event) => {
    if (ended || expired()) return;
    const message = filterClientMessage(event.data);
    if (!message) return;
    if (upstreamReady && upstream?.readyState === OPEN) {
      upstream.send(message);
    } else if (queue.length < MAX_QUEUED_MESSAGES) {
      // The browser can start speaking before OpenAI has connected
      queue.push(message);
    }
  };
  client.onerror = () => end(1011, "client_error");
  client.onclose = () => end(1000, "client_closed");

  // In case the socket opened before these handlers were attached
  if (client.readyState === OPEN) start();
}
