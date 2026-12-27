import { supabase } from "@/integrations/supabase/client";
import { TurnController } from "@/utils/turnController";
import { RESPONSE_SAFETY_NET_MS } from "@/config/voice";

export type VoiceProvider = 'openai_realtime' | 'xai_realtime';

export class AudioRecorder {
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  constructor(private onAudioData: (audioData: Float32Array) => void) {}

  async start() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 24000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      
      this.audioContext = new AudioContext({
        sampleRate: 24000,
      });
      
      this.source = this.audioContext.createMediaStreamSource(this.stream);
      this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);
      
      this.processor.onaudioprocess = (e) => {
        const inputData = e.inputBuffer.getChannelData(0);
        this.onAudioData(new Float32Array(inputData));
      };
      
      this.source.connect(this.processor);
      this.processor.connect(this.audioContext.destination);
    } catch (error) {
      console.error('Error accessing microphone:', error);
      throw error;
    }
  }

  stop() {
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    if (this.processor) {
      this.processor.disconnect();
      this.processor = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
  }
}

// Base interface for realtime chat
interface RealtimeChatInterface {
  init(questionId?: string, demoQuestionId?: string): Promise<void>;
  sendTextMessage(text: string): Promise<void>;
  pause(): void;
  resume(): void;
  disconnect(): void;
  getProvider(): VoiceProvider;
}

// OpenAI WebRTC-based realtime chat
export class RealtimeChat implements RealtimeChatInterface {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private audioEl: HTMLAudioElement;
  private recorder: AudioRecorder | null = null;
  private localStream: MediaStream | null = null;
  private isPaused: boolean = false;
  private isAISpeaking: boolean = false;
  private provider: VoiceProvider = 'openai_realtime';
  // Works out the session's turn detection settings for WebRTC. Everything goes through this.
  private turnController = new TurnController({
    send: (event) => {
      if (this.dc?.readyState !== 'open') return false;
      this.dc.send(JSON.stringify(event));
      return true;
    },
    responseSafetyNetMs: RESPONSE_SAFETY_NET_MS,
    log: (message, details) => {
      if (details === undefined) {
        console.warn(`[voice] ${message}`);
      } else {
        console.log(`[voice] ${message}`, JSON.stringify(details));
      }
    },
  });

  constructor(
    private onMessage: (message: any) => void,
    private onError: (error: Error) => void
  ) {
    this.audioEl = document.createElement("audio");
    this.audioEl.autoplay = true;
  }

  getProvider(): VoiceProvider {
    return this.provider;
  }

  // "I'm still thinking" needs the data channel, so it isn't available on xAI
  canHoldReply(): boolean {
    return this.turnController.canHold && this.dc?.readyState === 'open';
  }

  holdReply() {
    if (this.canHoldReply()) this.turnController.hold();
  }

  releaseReply() {
    this.turnController.release();
  }

  // supabase.functions.invoke hides the function's response behind a generic message,
  // so read the status and error text from the underlying Response.
  private async getFunctionErrorMessage(error: { message?: string; context?: unknown }): Promise<string> {
    const response = error?.context;

    if (response instanceof Response) {
      if (response.status === 401) {
        return "Authentication failed. Please refresh the page and try again.";
      }

      try {
        const body = await response.clone().json();
        if (typeof body?.error === 'string' && body.error) {
          return body.error;
        }
      } catch {
        // Non-JSON error body; fall through to the generic message
      }
    }

    return error?.message || "Failed to start the voice session";
  }

  async init(questionId?: string, demoQuestionId?: string) {
    try {
      console.log("Getting ephemeral token...");
      
      const { data, error } = await supabase.functions.invoke("realtime-token", {
        // The server builds everything the tutor is told (question, answer, hints, notes, prompts) from the
        // id, after checking this user may be offered the question. Nothing else is sent.
        body: demoQuestionId ? { demoQuestionId } : { questionId }
      });

      if (error) {
        console.error("Edge function error:", error);
        throw new Error(await this.getFunctionErrorMessage(error));
      }

      // Store the provider info
      this.provider = data.voice_provider || 'openai_realtime';
      console.log("Voice provider:", this.provider, "Connection type:", data.connection_type);

      // Handle based on connection type
      if (data.connection_type === 'websocket_proxy') {
        // Demo sessions also use this: voice-proxy relays them so the server can end them
        // xAI via our WebSocket proxy (secure - no API key in browser)
        await this.initXAIWebSocketProxy(data);
      } else if (data.connection_type === 'websocket' && data.voice_provider === 'xai_realtime') {
        // Legacy direct xAI connection (deprecated)
        await this.initXAIWebSocket(data);
      } else {
        // OpenAI WebRTC connection (default)
        await this.initOpenAIWebRTC(data);
      }

    } catch (error) {
      // The caller reports this rejection, so don't also call onError (that showed two toasts)
      console.error("Error initializing chat:", error);
      throw error;
    }
  }

  private async getMicrophoneStream(): Promise<MediaStream> {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        throw new Error("Microphone access is blocked. Allow the microphone in your browser, then reload the page.");
      }
      if (error instanceof DOMException && error.name === 'NotFoundError') {
        throw new Error("No microphone was found. Connect one, then reload the page.");
      }
      throw error;
    }
  }

  private async initOpenAIWebRTC(data: any) {
    if (!data.value) {
      throw new Error("Failed to get ephemeral token");
    }

    const EPHEMERAL_KEY = data.value;
    this.turnController.setBase(data.turn_detection ?? null);
    console.log("Got ephemeral token, creating peer connection...");

    this.pc = new RTCPeerConnection();

    this.pc.ontrack = e => {
      console.log("Received audio track");
      this.audioEl.srcObject = e.streams[0];
    };

    this.localStream = await this.getMicrophoneStream();
    this.pc.addTrack(this.localStream.getTracks()[0]);
    console.log("Added local audio track");

    this.dc = this.pc.createDataChannel("oai-events");
    
    this.dc.addEventListener("open", () => {
      console.log("Data channel opened");
    });

    this.dc.addEventListener("message", (e) => {
      try {
        const event = JSON.parse(e.data);
        console.log("Received event:", event.type);

        if (event.type === 'error') {
          console.error("OpenAI Realtime error:", event.error);
        }

        this.turnController.handleEvent(event);

        this.onMessage(event);
      } catch (error) {
        console.error("Error parsing message:", error);
      }
    });

    this.dc.addEventListener("error", (e) => {
      console.error("Data channel error:", e);
      const error = e as any;
      const errorMessage = error?.error?.message || "Data channel error occurred";
      this.onError(new Error(errorMessage));
    });

    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    console.log("Created offer");

    // The model is set when the ephemeral key is created, so it isn't sent here
    const sdpResponse = await fetch("https://api.openai.com/v1/realtime/calls", {
      method: "POST",
      body: offer.sdp,
      headers: {
        Authorization: `Bearer ${EPHEMERAL_KEY}`,
        "Content-Type": "application/sdp"
      },
    });

    if (!sdpResponse.ok) {
      console.error("OpenAI WebRTC connection error:", sdpResponse.status, await sdpResponse.text());
      throw new Error(`Could not connect to the voice service (OpenAI ${sdpResponse.status}). Please try again.`);
    }

    const answer = {
      type: "answer" as RTCSdpType,
      sdp: await sdpResponse.text(),
    };
    
    await this.pc.setRemoteDescription(answer);
    console.log("WebRTC connection established");
  }

  private ws: WebSocket | null = null;
  private audioContext: AudioContext | null = null;
  private mediaStreamSource: MediaStreamAudioSourceNode | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;

  // Used for xAI WebSocket flows where the server may require an explicit response.create
  private lastResponseCreateAt = 0;
  private awaitingResponse = false;

  private isUserSpeaking = false;
  private silenceTimer: number | null = null;
  private silenceCommitMs = 900; // Replaced by the server's silence threshold on connect
  private readonly speechRmsThreshold = 0.01;

  private applyXAISessionConfig(sessionConfig: any) {
    const silenceMs = sessionConfig?.turn_detection?.silence_duration_ms;
    if (typeof silenceMs === 'number') this.silenceCommitMs = silenceMs;
  }

  private requestXAIResponseFromAudio() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const now = Date.now();
    if (now - this.lastResponseCreateAt < 500 || this.awaitingResponse) return;

    try {
      this.ws.send(JSON.stringify({ type: 'input_audio_buffer.commit' }));
      this.ws.send(
        JSON.stringify({
          type: 'response.create',
          response: { modalities: ['text', 'audio'] },
        })
      );
      this.lastResponseCreateAt = now;
      this.awaitingResponse = true;
    } catch (err) {
      console.error('Error requesting xAI response:', err);
    }
  }

  private requestXAIResponse() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const now = Date.now();
    if (now - this.lastResponseCreateAt < 500 || this.awaitingResponse) return;

    try {
      this.ws.send(
        JSON.stringify({
          type: 'response.create',
          response: { modalities: ['text', 'audio'] },
        })
      );
      this.lastResponseCreateAt = now;
      this.awaitingResponse = true;
    } catch (err) {
      console.error('Error requesting xAI response:', err);
    }
  }

  private getAudioDeltaBase64(message: any): string | null {
    const maybe = message?.delta ?? message?.audio ?? message?.data ?? message?.chunk ?? null;
    return typeof maybe === 'string' ? maybe : null;
  }

  private async initXAIWebSocket(data: any) {
    console.log("Initializing xAI WebSocket connection...");
    
    const wsUrl = data.websocket_url;
    const authToken = data.auth_token;
    const instructions = data.instructions;
    const sessionConfig = data.session_config;
    this.applyXAISessionConfig(sessionConfig);

    // Create WebSocket connection
    this.ws = new WebSocket(wsUrl, ['realtime', `openai-insecure-api-key.${authToken}`]);

    // Get microphone access
    this.localStream = await navigator.mediaDevices.getUserMedia({ 
      audio: {
        sampleRate: 24000,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      } 
    });

    this.ws.onopen = () => {
      console.log("xAI WebSocket connected");
      
      // Send session configuration
      const sessionUpdate = {
        type: 'session.update',
        session: {
          modalities: ['text', 'audio'],
          instructions,
          voice: sessionConfig?.voice || 'alloy',
          input_audio_format: 'pcm16',
          output_audio_format: 'pcm16',
          turn_detection: sessionConfig?.turn_detection,
          input_audio_transcription: {
            model: 'whisper-1',
          },
        },
      };
      
      this.ws?.send(JSON.stringify(sessionUpdate));
      
      // Start audio capture and streaming
      this.startAudioCapture();
    };

    this.ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        console.log("xAI WebSocket message:", message.type);

        // Handle audio output (xAI may use either response.audio.* or response.output_audio.*)
        if (message.type === 'response.audio.delta' || message.type === 'response.output_audio.delta') {
          const b64 = this.getAudioDeltaBase64(message);
          if (b64) this.playAudioChunk(b64);
        }

        // If server VAD is enabled, explicitly trigger commit + response.create on speech end
        if (message.type === 'input_audio_buffer.speech_stopped') {
          this.requestXAIResponseFromAudio();
        }

        // Some servers may auto-commit; if that happens, still explicitly request a response
        if (message.type === 'input_audio_buffer.committed') {
          this.requestXAIResponse();
        }

        // Track AI speaking state
        if (
          message.type === 'response.audio.delta' ||
          message.type === 'response.output_audio.delta' ||
          message.type === 'response.audio_transcript.delta'
        ) {
          this.isAISpeaking = true;
        }

        if (
          message.type === 'response.audio.done' ||
          message.type === 'response.output_audio.done' ||
          message.type === 'response.done'
        ) {
          this.isAISpeaking = false;
          this.awaitingResponse = false;
        }

        // Forward to message handler
        this.onMessage(message);
      } catch (error) {
        console.error("Error parsing xAI message:", error);
      }
    };

    this.ws.onerror = (error) => {
      console.error("xAI WebSocket error:", error);
      this.onError(new Error("WebSocket connection error"));
    };

    this.ws.onclose = (event) => {
      console.log("xAI WebSocket closed:", event.code, event.reason);
    };
  }

  // New proxy-based xAI connection (secure - no API key in browser)
  private async initXAIWebSocketProxy(data: any) {
    console.log("Initializing xAI WebSocket via proxy...");
    
    const wsUrl = data.websocket_url;
    this.applyXAISessionConfig(data.session_config);

    // Get microphone access first
    this.localStream = await navigator.mediaDevices.getUserMedia({ 
      audio: {
        sampleRate: 24000,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      } 
    });

    // Connect to our proxy (not directly to xAI)
    // The proxy URL already contains auth token and instructions
    this.ws = new WebSocket(wsUrl);

    this.ws.onopen = () => {
      console.log("xAI proxy WebSocket connected");
      // The proxy sends session config on connection, but we can still start audio capture
      this.startAudioCapture();
    };

    this.ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        
        // Only log non-audio messages to reduce noise
        if (message.type !== 'response.audio.delta') {
          console.log("xAI proxy message:", message.type);
        }

        // Handle audio output (xAI may use either response.audio.* or response.output_audio.*)
        if (message.type === 'response.audio.delta' || message.type === 'response.output_audio.delta') {
          const b64 = this.getAudioDeltaBase64(message);
          if (b64) this.playAudioChunk(b64);
        }

        // OpenAI replies by itself after turn detection, so this is only for xAI
        if (this.provider === 'xai_realtime') {
          // If server VAD is enabled, explicitly trigger commit + response.create on speech end
          if (message.type === 'input_audio_buffer.speech_stopped') {
            this.requestXAIResponseFromAudio();
          }

          // Some servers may auto-commit; if that happens, still explicitly request a response
          if (message.type === 'input_audio_buffer.committed') {
            this.requestXAIResponse();
          }
        }

        // Track AI speaking state
        if (
          message.type === 'response.audio.delta' ||
          message.type === 'response.output_audio.delta' ||
          message.type === 'response.audio_transcript.delta'
        ) {
          this.isAISpeaking = true;
        }

        if (
          message.type === 'response.audio.done' ||
          message.type === 'response.output_audio.done' ||
          message.type === 'response.done'
        ) {
          this.isAISpeaking = false;
          this.awaitingResponse = false;
        }

        // Handle errors from proxy
        if (message.type === 'error') {
          console.error('Voice proxy error:', message.error);
          // OpenAI reports recoverable problems this way too. If it's fatal, the relay closes the socket.
          if (this.provider === 'xai_realtime') {
            this.onError(new Error('Voice is unavailable right now. Please try again.'));
            return;
          }
        }

        // Forward to message handler
        this.onMessage(message);
      } catch (error) {
        console.error("Error parsing xAI proxy message:", error);
      }
    };

    this.ws.onerror = (error) => {
      console.error("xAI proxy WebSocket error:", error);
      this.onError(new Error("Voice is unavailable right now. Please try again."));
    };

    this.ws.onclose = (event) => {
      console.log("xAI proxy WebSocket closed:", event.code, event.reason);
      // If closed unexpectedly, notify user
      if (event.code !== 1000 && event.code !== 1001) {
        this.onError(new Error("Voice connection was interrupted. Please try again."));
      }
    };
  }

  private startAudioCapture() {
    if (!this.localStream) return;

    this.audioContext = new AudioContext({ sampleRate: 24000 });
    this.mediaStreamSource = this.audioContext.createMediaStreamSource(this.localStream);
    this.scriptProcessor = this.audioContext.createScriptProcessor(4096, 1, 1);

    this.scriptProcessor.onaudioprocess = (e) => {
      if (this.isPaused || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return;
      }

      const inputData = e.inputBuffer.getChannelData(0);

      // For xAI WebSocket flows, explicitly commit + request a response after speech ends.
      // Some servers won't auto-generate a response unless prompted.
      if (this.provider === 'xai_realtime') {
        let sumSq = 0;
        for (let i = 0; i < inputData.length; i++) sumSq += inputData[i] * inputData[i];
        const rms = Math.sqrt(sumSq / inputData.length);
        const speakingNow = rms > this.speechRmsThreshold;

        if (speakingNow) {
          this.isUserSpeaking = true;
          if (this.silenceTimer) {
            window.clearTimeout(this.silenceTimer);
            this.silenceTimer = null;
          }
        } else if (this.isUserSpeaking && !this.silenceTimer) {
          this.silenceTimer = window.setTimeout(() => {
            this.silenceTimer = null;
            this.isUserSpeaking = false;

            if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

            // Avoid spamming response.create
            const now = Date.now();
            if (now - this.lastResponseCreateAt < 500 || this.awaitingResponse) return;

            try {
              this.requestXAIResponseFromAudio();
            } catch (err) {
              console.error('Error committing audio buffer:', err);
            }
          }, this.silenceCommitMs);
        }
      }

      // Don’t send audio while AI is speaking (prevents feedback loops)
      if (this.isAISpeaking) return;

      const pcm16 = this.floatTo16BitPCM(inputData);
      const base64Audio = this.arrayBufferToBase64(pcm16.buffer);

      const audioEvent = {
        type: 'input_audio_buffer.append',
        audio: base64Audio
      };

      this.ws.send(JSON.stringify(audioEvent));
    };

    this.mediaStreamSource.connect(this.scriptProcessor);
    this.scriptProcessor.connect(this.audioContext.destination);
  }

  private floatTo16BitPCM(float32Array: Float32Array): Int16Array {
    const int16Array = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Array[i]));
      int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    return int16Array;
  }

  private arrayBufferToBase64(buffer: ArrayBuffer | ArrayBufferLike): string {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  private audioQueue: string[] = [];
  private isPlayingAudio = false;

  private playAudioChunk(base64Audio: string) {
    this.audioQueue.push(base64Audio);
    if (!this.isPlayingAudio) {
      this.processAudioQueue();
    }
  }

  private async processAudioQueue() {
    if (this.audioQueue.length === 0) {
      this.isPlayingAudio = false;
      return;
    }

    this.isPlayingAudio = true;
    const base64Audio = this.audioQueue.shift()!;

    try {
      const audioData = atob(base64Audio);
      const arrayBuffer = new ArrayBuffer(audioData.length);
      const view = new Uint8Array(arrayBuffer);
      for (let i = 0; i < audioData.length; i++) {
        view[i] = audioData.charCodeAt(i);
      }

      // Create audio context for playback if needed
      if (!this.audioContext || this.audioContext.state === 'closed') {
        this.audioContext = new AudioContext({ sampleRate: 24000 });
      }

      // Convert PCM16 to AudioBuffer
      const int16Array = new Int16Array(arrayBuffer);
      const float32Array = new Float32Array(int16Array.length);
      for (let i = 0; i < int16Array.length; i++) {
        float32Array[i] = int16Array[i] / 32768.0;
      }

      const audioBuffer = this.audioContext.createBuffer(1, float32Array.length, 24000);
      audioBuffer.getChannelData(0).set(float32Array);

      const source = this.audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.audioContext.destination);
      source.onended = () => {
        this.processAudioQueue();
      };
      source.start();
    } catch (error) {
      console.error("Error playing audio chunk:", error);
      this.processAudioQueue();
    }
  }

  private encodeAudioData(float32Array: Float32Array): string {
    const int16Array = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Array[i]));
      int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    
    const uint8Array = new Uint8Array(int16Array.buffer);
    let binary = '';
    const chunkSize = 0x8000;
    
    for (let i = 0; i < uint8Array.length; i += chunkSize) {
      const chunk = uint8Array.subarray(i, Math.min(i + chunkSize, uint8Array.length));
      binary += String.fromCharCode.apply(null, Array.from(chunk));
    }
    
    return btoa(binary);
  }

  async waitForReady(timeoutMs = 10000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if ((this.dc && this.dc.readyState === 'open') || 
          (this.ws && this.ws.readyState === WebSocket.OPEN)) {
        return;
      }
      await new Promise(r => setTimeout(r, 200));
    }
    throw new Error('Connection timed out');
  }

  async sendTextMessage(text: string) {
    // For WebRTC (OpenAI)
    if (this.dc && this.dc.readyState === 'open') {
      const event = {
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text
            }
          ]
        }
      };

      console.log("Sending text message via WebRTC:", text);
      this.dc.send(JSON.stringify(event));
      this.dc.send(JSON.stringify({type: 'response.create'}));
      return;
    }

    // For WebSocket (xAI)
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const event = {
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text
            }
          ]
        }
      };

      console.log("Sending text message via WebSocket:", text);
      this.ws.send(JSON.stringify(event));
      if (this.provider === 'xai_realtime') {
        this.requestXAIResponse();
      } else {
        this.ws.send(JSON.stringify({ type: 'response.create' }));
      }
      return;
    }

    console.error('No connection available');
    throw new Error('Connection not ready');
  }

  pause() {
    if (this.isPaused) return;
    
    console.log("Pausing conversation...");
    this.isPaused = true;
    
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach(track => {
        track.enabled = false;
      });
    }
    
    this.audioEl.muted = true;
  }

  resume() {
    if (!this.isPaused) return;
    
    console.log("Resuming conversation...");
    this.isPaused = false;
    
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach(track => {
        track.enabled = true;
      });
    }
    
    this.audioEl.muted = false;
  }

  disconnect() {
    console.log("Disconnecting...");
    this.turnController.dispose();
    
    // Clean up WebSocket
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    // Clean up WebRTC
    this.recorder?.stop();
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => track.stop());
      this.localStream = null;
    }
    this.dc?.close();
    this.pc?.close();
    this.audioEl.srcObject = null;

    // Clean up audio context
    if (this.scriptProcessor) {
      this.scriptProcessor.disconnect();
      this.scriptProcessor = null;
    }
    if (this.mediaStreamSource) {
      this.mediaStreamSource.disconnect();
      this.mediaStreamSource = null;
    }
    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
      this.audioContext = null;
    }
  }
}
