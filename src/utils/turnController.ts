// Decides the voice session's turn detection settings from one place.
//
// The settings are always worked out from the current state (is the AI speaking, is the student
// holding the reply) and only sent when that changes, so no event can leave a stale value behind.
// This file has no app imports, so its tests can run under Deno.

export const STILL_PLAYING_FAILSAFE_MS = 60_000;

type SendEvent = (event: Record<string, unknown>) => boolean;

export interface TurnControllerOptions {
  /** Sends to the data channel. Returns false if the channel isn't open. */
  send: SendEvent;
  /** How long after a committed turn to wait for a reply before asking for one. */
  responseSafetyNetMs: number;
  /** Stops assuming audio is playing if output_audio_buffer.stopped never arrives. */
  stillPlayingFailsafeMs?: number;
  log?: (message: string, details?: unknown) => void;
}

export class TurnController {
  private base: Record<string, unknown> | null = null;
  private holding = false;
  private responseInProgress = false;
  private responseHasAudio = false;
  private audioPlaying = false;
  private studentSpeaking = false;
  private turnsDuringHold = 0;
  private lastSent: string | undefined;
  private safetyNetTimer: ReturnType<typeof setTimeout> | null = null;
  private playingFailsafeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private options: TurnControllerOptions) {}

  /** The settings from realtime-token. Without them, the session's own settings are left alone. */
  setBase(turnDetection: Record<string, unknown> | null) {
    this.base = turnDetection;
  }

  get canHold(): boolean {
    return this.base !== null;
  }

  get isHolding(): boolean {
    return this.holding;
  }

  // Audio can still be playing after response.done, and transcript text can arrive after the audio
  // has finished, so this comes from the response's lifetime and the playback buffer's together.
  get isAISpeaking(): boolean {
    return (this.responseInProgress && this.responseHasAudio) || this.audioPlaying;
  }

  private desiredTurnDetection(): Record<string, unknown> | null {
    if (!this.base) return null;
    if (this.isAISpeaking) return null;
    return { ...this.base, create_response: !this.holding, interrupt_response: !this.holding };
  }

  private sync() {
    if (!this.base) return;
    const turnDetection = this.desiredTurnDetection();
    const serialized = JSON.stringify(turnDetection);
    if (serialized === this.lastSent) return;

    const event = {
      type: "session.update",
      session: { type: "realtime", audio: { input: { turn_detection: turnDetection } } },
    };
    this.options.log?.("session.update", event);
    if (this.options.send(event)) this.lastSent = serialized;
  }

  private clearSafetyNet() {
    if (this.safetyNetTimer) clearTimeout(this.safetyNetTimer);
    this.safetyNetTimer = null;
  }

  private armSafetyNet() {
    this.clearSafetyNet();
    this.safetyNetTimer = setTimeout(() => this.onSafetyNet(), this.options.responseSafetyNetMs);
  }

  private onSafetyNet() {
    this.safetyNetTimer = null;
    if (this.holding || this.responseInProgress || this.studentSpeaking) return;
    if (this.isAISpeaking) {
      this.armSafetyNet();
      return;
    }

    // Send the settings again too, in case the session has stopped replying because of them
    this.options.log?.("No response after a committed turn, asking for one");
    this.lastSent = undefined;
    this.sync();
    this.options.send({ type: "response.create" });
  }

  private clearPlayingFailsafe() {
    if (this.playingFailsafeTimer) clearTimeout(this.playingFailsafeTimer);
    this.playingFailsafeTimer = null;
  }

  handleEvent(event: { type?: string }) {
    switch (event.type) {
      case "response.created":
        this.responseInProgress = true;
        this.responseHasAudio = false;
        this.clearSafetyNet();
        break;
      case "response.output_audio.delta":
      case "response.output_audio_transcript.delta":
        // Transcript text for a finished response must not mark the AI as speaking again
        if (this.responseInProgress) this.responseHasAudio = true;
        break;
      case "response.done":
        this.responseInProgress = false;
        this.responseHasAudio = false;
        if (this.audioPlaying) {
          this.clearPlayingFailsafe();
          this.playingFailsafeTimer = setTimeout(() => {
            this.playingFailsafeTimer = null;
            this.options.log?.("output_audio_buffer.stopped never arrived, carrying on");
            this.audioPlaying = false;
            this.sync();
          }, this.options.stillPlayingFailsafeMs ?? STILL_PLAYING_FAILSAFE_MS);
        }
        break;
      case "output_audio_buffer.started":
        this.audioPlaying = true;
        this.clearPlayingFailsafe();
        break;
      case "output_audio_buffer.stopped":
      case "output_audio_buffer.cleared":
        this.audioPlaying = false;
        this.clearPlayingFailsafe();
        break;
      case "input_audio_buffer.speech_started":
        this.studentSpeaking = true;
        if (this.holding) this.turnsDuringHold++;
        this.clearSafetyNet();
        break;
      case "input_audio_buffer.speech_stopped":
        this.studentSpeaking = false;
        break;
      case "input_audio_buffer.committed":
        if (!this.holding && !this.responseInProgress) this.armSafetyNet();
        break;
      default:
        return;
    }
    this.sync();
  }

  /** "I'm still thinking": speech is still captured, but the AI doesn't reply to it. */
  hold() {
    if (this.holding || !this.base) return;
    this.holding = true;
    this.turnsDuringHold = 0;
    this.clearSafetyNet();
    this.sync();
    // A reply may have only just started when the button was pressed
    if (this.responseInProgress && !this.isAISpeaking) {
      this.options.send({ type: "response.cancel" });
    }
  }

  release() {
    if (!this.holding) return;
    this.holding = false;
    this.sync();
    // If the student is mid-sentence, turn detection replies when they finish
    if (this.turnsDuringHold === 0 || this.studentSpeaking || this.responseInProgress) return;
    if (this.isAISpeaking) {
      this.armSafetyNet();
    } else {
      this.options.send({ type: "response.create" });
    }
  }

  dispose() {
    this.clearSafetyNet();
    this.clearPlayingFailsafe();
  }
}
