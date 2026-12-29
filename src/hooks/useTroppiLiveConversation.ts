import { useCallback, useEffect, useRef, useState } from 'react';
import {
  downsampleFloat32To16kPcmInt16,
  int16PcmToBase64,
  mapMicrophoneErrorToSpanish,
  TARGET_VOICE_SAMPLE_RATE,
} from '../utils/troppiVoiceAudio';
import {
  AdaptiveSpeechNoiseClassifier,
  computeDynamicSilenceDurationMs,
  isLikelyThinkingPauseSpanish,
  TROPPI_VAD_DEFAULT_SILENCE_MS,
} from '../utils/troppiContinuousVad';
import {
  classifyAudioDevices,
  detectTroppiHandsFreeCommand,
  evaluateDrivingSensitiveActionGuard,
  isBrowserWakeWordStandbySupported,
  resolveDrivingAudioDspPreset,
  type AudioDeviceClassification,
  type TroppiDrivingNoiseProfile,
} from '../utils/troppiHandsFreeLogic';
import type {
  TroppiLiveCitationItem,
  TroppiLiveContextSnapshot,
} from '../../server/troppiLiveConversationService';

export type TroppiLiveSessionStatus =
  | 'idle'
  | 'standby_wake'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'reconnecting';

export interface TroppiLiveCommittedTurn {
  userText: string;
  troppiText: string;
  citations: TroppiLiveCitationItem[];
}

export interface StartLiveConversationOptions {
  /** Activates driving-safe hands-free mode (brief answers, engine/wind filter, safety guards). */
  handsFree?: boolean;
  /** Starts in authorized foreground wake-word standby waiting for "Hola, Troppi" when supported. */
  startInStandby?: boolean;
  /** Driving noise suppression profile: 'auto' | 'carro' | 'moto'. */
  noiseProfile?: TroppiDrivingNoiseProfile;
}

interface UseTroppiLiveConversationOptions {
  /** Strictly releases microphone and ends live session when modal closes. */
  isOpen: boolean;
  /** Authenticated Google UID; signing out immediately releases the microphone & closes WS. */
  authUid?: string | null;
  /** Returns fresh context snapshot (active vehicle, garage, weather, recent chat turns). */
  getContextSnapshot: () => TroppiLiveContextSnapshot;
  /** Returns optional Google Firebase ID token for verified UID-scoped backend tools. */
  getAuthIdToken: () => Promise<string | null>;
  /** Called when a bidirectional turn finishes (or interrupts) so transcripts persist cleanly in chat. */
  onCommitTurn: (turn: TroppiLiveCommittedTurn) => void;
  /** Optional callback when server reports live_unavailable so caller can fall back gracefully. */
  onLiveUnavailable?: () => void;
}

export interface UseTroppiLiveConversationReturn {
  status: TroppiLiveSessionStatus;
  isActive: boolean;
  handsFreeActive: boolean;
  isMuted: boolean;
  liveUserTranscript: string;
  liveTroppiTranscript: string;
  toolActivityLabel: string | null;
  lastCommandFeedback: string | null;
  activeAudioDevice: AudioDeviceClassification | null;
  activeNoisePresetLabel: string | null;
  canRepeatLast: boolean;
  wakeWordSupported: boolean;
  errorMessage: string | null;
  startConversation: (opts?: StartLiveConversationOptions) => Promise<void>;
  endConversation: () => void;
  toggleMute: () => void;
  stopSpeaking: () => void;
  repeatLastResponse: () => void;
  sendLiveText: (text: string) => boolean;
  syncLiveContext: () => void;
  clearError: () => void;
}

interface BrowserSpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0?: { transcript?: string };
  }>;
}

interface BrowserSpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

const LIVE_OUTPUT_SAMPLE_RATE = 24000;
const MAX_RECONNECT_ATTEMPTS = 3;
const MAX_BUFFERED_REPEAT_CHUNKS = 320; // Ephemeral RAM cap for "Troppi, repite" (~30s max)

function buildLiveConversationWsUrl(): string {
  if (typeof window === 'undefined') {
    return 'ws://localhost:3000/api/v1/troppi/live/conversation';
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/v1/troppi/live/conversation`;
}

/**
 * Decodes raw 16-bit little-endian PCM base64 chunks (24 kHz from Gemini Live)
 * into a normalized Float32Array<ArrayBuffer> for gapless Web Audio scheduling.
 */
export function decodeBase64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const byteLength = binary.length - (binary.length % 2);
  const sampleCount = byteLength / 2;
  const out = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    const lo = binary.charCodeAt(i * 2);
    const hi = binary.charCodeAt(i * 2 + 1);
    let sample = (hi << 8) | lo;
    if (sample >= 0x8000) sample -= 0x10000;
    out[i] = sample / 32768;
  }
  return out;
}

/**
 * Bidirectional real-time voice conversation & hands-free driving hook powered by
 * Gemini Live API (`gemini-4-live`):
 * - Native 16 kHz PCM input + progressive gapless 24 kHz PCM audio playback.
 * - Voluntary hands-free driving mode with authorized foreground "Hola, Troppi" wake standby,
 *   engine/wind DSP noise filtering (carro / moto), Bluetooth & vehicle audio compatibility,
 *   MediaSession steering-wheel/helmet controls, and voice commands:
 *   "Troppi, detente", "Troppi, repite", "Troppi, termina la conversación".
 * - Driving safety guard blocking payments, purchases, deletions, and sensitive actions.
 * - Zero audio storage; strict cleanup on modal close, tab hide, offline, or unmount.
 */
export function useTroppiLiveConversation({
  isOpen,
  authUid = null,
  getContextSnapshot,
  getAuthIdToken,
  onCommitTurn,
  onLiveUnavailable,
}: UseTroppiLiveConversationOptions): UseTroppiLiveConversationReturn {
  const [status, setStatus] = useState<TroppiLiveSessionStatus>('idle');
  const [handsFreeActive, setHandsFreeActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [liveUserTranscript, setLiveUserTranscript] = useState('');
  const [liveTroppiTranscript, setLiveTroppiTranscript] = useState('');
  const [toolActivityLabel, setToolActivityLabel] = useState<string | null>(null);
  const [lastCommandFeedback, setLastCommandFeedback] = useState<string | null>(null);
  const [activeAudioDevice, setActiveAudioDevice] = useState<AudioDeviceClassification | null>(null);
  const [activeNoisePresetLabel, setActiveNoisePresetLabel] = useState<string | null>(null);
  const [canRepeatLast, setCanRepeatLast] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const wakeWordSupported = isBrowserWakeWordStandbySupported();

  // Refs prevent stale closures inside audio & WebSocket callbacks
  const getContextSnapshotRef = useRef(getContextSnapshot);
  const getAuthIdTokenRef = useRef(getAuthIdToken);
  const onCommitTurnRef = useRef(onCommitTurn);
  const onLiveUnavailableRef = useRef(onLiveUnavailable);
  const prevAuthUidRef = useRef<string | null>(authUid);
  getContextSnapshotRef.current = getContextSnapshot;
  getAuthIdTokenRef.current = getAuthIdToken;
  onCommitTurnRef.current = onCommitTurn;
  onLiveUnavailableRef.current = onLiveUnavailable;

  const statusRef = useRef<TroppiLiveSessionStatus>('idle');
  const handsFreeRef = useRef(false);
  const noiseProfileRef = useRef<TroppiDrivingNoiseProfile>('auto');
  const isMutedRef = useRef(false);
  const sessionSeqRef = useRef(0);
  const intentionalCloseRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const heartbeatTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const pendingWakeUtteranceRef = useRef<string>('');
  const lastCommandHandledAtRef = useRef<number>(0);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const dspNodesRef = useRef<AudioNode[]>([]);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const activeOutputSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPlaybackTimeRef = useRef<number>(0);
  const vadClassifierRef = useRef<AdaptiveSpeechNoiseClassifier>(
    new AdaptiveSpeechNoiseClassifier()
  );
  const sessionResumptionHandleRef = useRef<string | null>(null);
  const activeSilenceDurationMsRef = useRef<number>(TROPPI_VAD_DEFAULT_SILENCE_MS);
  const pendingGoAwayReconnectRef = useRef<boolean>(false);
  const wakeRecognitionRef = useRef<BrowserSpeechRecognitionLike | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const pendingUserTextRef = useRef('');
  const pendingTroppiTextRef = useRef('');
  const pendingCitationsRef = useRef<TroppiLiveCitationItem[]>([]);
  const currentTurnPcmChunksRef = useRef<string[]>([]);
  const lastCompletedPcmChunksRef = useRef<string[]>([]);
  const lastCompletedTroppiTextRef = useRef<string>('');

  const updateStatus = useCallback((next: TroppiLiveSessionStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const showTransientFeedback = useCallback((msg: string, durationMs = 3200) => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setLastCommandFeedback(msg);
    if (durationMs > 0 && typeof window !== 'undefined') {
      feedbackTimerRef.current = window.setTimeout(() => {
        feedbackTimerRef.current = null;
        setLastCommandFeedback(null);
      }, durationMs);
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (sentinel && !sentinel.released) {
      void sentinel.release().catch(() => {});
    }
  }, []);

  const requestWakeLockIfSupported = useCallback(async () => {
    if (typeof navigator === 'undefined') return;
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock?.request) return;
    try {
      const sentinel = await nav.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
    } catch {
      // Gracefully ignored if battery saver or browser disallows wake lock
    }
  }, []);

  const stopWakeRecognition = useCallback(() => {
    const rec = wakeRecognitionRef.current;
    wakeRecognitionRef.current = null;
    if (!rec) return;
    try {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.abort();
    } catch {
      // Ignore
    }
  }, []);

  const clearScheduledOutputAudio = useCallback(() => {
    for (const src of activeOutputSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Already stopped
      }
    }
    activeOutputSourcesRef.current.clear();
    if (outputAudioCtxRef.current) {
      nextPlaybackTimeRef.current = outputAudioCtxRef.current.currentTime;
    } else {
      nextPlaybackTimeRef.current = 0;
    }
  }, []);

  const flushTurnToChatIfAny = useCallback(() => {
    const userText = pendingUserTextRef.current.trim();
    const troppiText = pendingTroppiTextRef.current.trim();
    const citations = [...pendingCitationsRef.current];

    if (troppiText) {
      lastCompletedTroppiTextRef.current = troppiText;
      if (currentTurnPcmChunksRef.current.length > 0) {
        lastCompletedPcmChunksRef.current = [...currentTurnPcmChunksRef.current];
      }
      setCanRepeatLast(true);
    }
    currentTurnPcmChunksRef.current = [];

    pendingUserTextRef.current = '';
    pendingTroppiTextRef.current = '';
    pendingCitationsRef.current = [];
    setLiveUserTranscript('');
    setLiveTroppiTranscript('');
    setToolActivityLabel(null);

    if (userText || troppiText) {
      onCommitTurnRef.current({ userText, troppiText, citations });
    }
  }, []);

  const scheduleProgressivePcmChunk = useCallback(
    (base64Pcm24k: string, activeSeq: number, recordForRepeat = true) => {
      if (sessionSeqRef.current !== activeSeq) return;
      const outCtx = outputAudioCtxRef.current;
      if (!outCtx || outCtx.state === 'closed') return;

      if (recordForRepeat && currentTurnPcmChunksRef.current.length < MAX_BUFFERED_REPEAT_CHUNKS) {
        currentTurnPcmChunksRef.current.push(base64Pcm24k);
      }

      if (outCtx.state === 'suspended') {
        void outCtx.resume().catch(() => {});
      }

      const floatSamples = decodeBase64Pcm16ToFloat32(base64Pcm24k);
      if (floatSamples.length === 0) return;

      const audioBuffer = outCtx.createBuffer(1, floatSamples.length, LIVE_OUTPUT_SAMPLE_RATE);
      audioBuffer.copyToChannel(floatSamples, 0);

      const source = outCtx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(outCtx.destination);

      const now = outCtx.currentTime;
      const startAt =
        nextPlaybackTimeRef.current > now + 0.01 ? nextPlaybackTimeRef.current : now + 0.02;
      nextPlaybackTimeRef.current = startAt + audioBuffer.duration;

      activeOutputSourcesRef.current.add(source);
      if (statusRef.current === 'listening' || statusRef.current === 'connecting') {
        updateStatus('speaking');
      }

      source.onended = () => {
        activeOutputSourcesRef.current.delete(source);
        if (
          activeOutputSourcesRef.current.size === 0 &&
          sessionSeqRef.current === activeSeq &&
          statusRef.current === 'speaking'
        ) {
          updateStatus('listening');
        }
      };

      try {
        source.start(startAt);
      } catch {
        activeOutputSourcesRef.current.delete(source);
      }
    },
    [updateStatus]
  );

  const inspectAudioRoutingDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outCtx = outputAudioCtxRef.current as
        | (AudioContext & { setSinkId?: (sinkId: string) => Promise<void> })
        | null;
      const supportsSinkRouting = Boolean(outCtx && typeof outCtx.setSinkId === 'function');
      const classified = classifyAudioDevices(devices, supportsSinkRouting);
      setActiveAudioDevice(classified);

      if (
        supportsSinkRouting &&
        outCtx?.setSinkId &&
        classified.outputDeviceId &&
        (classified.kind === 'vehicle_audio' || classified.kind === 'bluetooth_headset')
      ) {
        try {
          await outCtx.setSinkId(classified.outputDeviceId);
        } catch {
          // Non-fatal: OS default Bluetooth/vehicle audio route stays active
        }
      }
    } catch {
      // Device enumeration unavailable
    }
  }, []);

  const clearMediaSession = useCallback(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.setActionHandler('pause', null);
      navigator.mediaSession.setActionHandler('stop', null);
      navigator.mediaSession.setActionHandler('play', null);
    } catch {
      // Non-fatal on browsers without full MediaSession support
    }
  }, []);

  const releaseAudioHardware = useCallback(() => {
    clearScheduledOutputAudio();
    stopWakeRecognition();
    releaseWakeLock();
    clearMediaSession();

    if (processorNodeRef.current) {
      try {
        processorNodeRef.current.onaudioprocess = null;
        processorNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorNodeRef.current = null;
    }

    for (const node of dspNodesRef.current) {
      try {
        node.disconnect();
      } catch {
        // Ignore
      }
    }
    dspNodesRef.current = [];

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      sourceNodeRef.current = null;
    }

    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      silentGainRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      const ctx = inputAudioCtxRef.current;
      inputAudioCtxRef.current = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
    }

    if (outputAudioCtxRef.current) {
      const ctx = outputAudioCtxRef.current;
      outputAudioCtxRef.current = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.onended = null;
          track.stop();
        } catch {
          // Ignore
        }
      }
      mediaStreamRef.current = null;
    }
  }, [clearScheduledOutputAudio, stopWakeRecognition, releaseWakeLock, clearMediaSession]);

  const closeSocketOnly = useCallback((sendEnd: boolean) => {
    if (heartbeatTimerRef.current !== null) {
      window.clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
    const ws = wsRef.current;
    wsRef.current = null;
    if (!ws) return;
    try {
      if (sendEnd && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'end' }));
      }
    } catch {
      // Ignore
    }
    try {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000, 'client_end');
      }
    } catch {
      // Ignore
    }
  }, []);

  const endConversation = useCallback(() => {
    intentionalCloseRef.current = true;
    sessionSeqRef.current += 1;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    reconnectAttemptsRef.current = 0;
    pendingWakeUtteranceRef.current = '';
    sessionResumptionHandleRef.current = null;
    pendingGoAwayReconnectRef.current = false;
    activeSilenceDurationMsRef.current = TROPPI_VAD_DEFAULT_SILENCE_MS;
    vadClassifierRef.current.reset();
    flushTurnToChatIfAny();
    closeSocketOnly(true);
    releaseAudioHardware();

    // Zero audio retention: wipe ephemeral in-memory repeat audio buffers immediately
    currentTurnPcmChunksRef.current = [];
    lastCompletedPcmChunksRef.current = [];
    lastCompletedTroppiTextRef.current = '';
    setCanRepeatLast(false);

    handsFreeRef.current = false;
    setHandsFreeActive(false);
    isMutedRef.current = false;
    setIsMuted(false);
    setToolActivityLabel(null);
    setActiveAudioDevice(null);
    setActiveNoisePresetLabel(null);
    setLastCommandFeedback(null);
    updateStatus('idle');
  }, [flushTurnToChatIfAny, closeSocketOnly, releaseAudioHardware, updateStatus]);

  const stopSpeaking = useCallback(() => {
    clearScheduledOutputAudio();
    setToolActivityLabel(null);
    if (pendingTroppiTextRef.current.trim()) {
      flushTurnToChatIfAny();
    }
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'interrupt' }));
      } catch {
        // Non-fatal
      }
    }
    if (statusRef.current === 'speaking') {
      updateStatus('listening');
    }
    showTransientFeedback('Troppi detenido · Te escucho');
  }, [clearScheduledOutputAudio, flushTurnToChatIfAny, updateStatus, showTransientFeedback]);

  const repeatLastResponse = useCallback(() => {
    const activeSeq = sessionSeqRef.current;
    if (statusRef.current === 'idle' || statusRef.current === 'standby_wake') return;

    const cachedChunks = lastCompletedPcmChunksRef.current;
    if (cachedChunks.length > 0 && outputAudioCtxRef.current) {
      clearScheduledOutputAudio();
      showTransientFeedback('Repitiendo última respuesta...');
      for (const chunk of cachedChunks) {
        scheduleProgressivePcmChunk(chunk, activeSeq, false);
      }
      return;
    }

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      clearScheduledOutputAudio();
      showTransientFeedback('Repitiendo última respuesta...');
      try {
        ws.send(
          JSON.stringify({
            type: 'repeat_last',
            text: lastCompletedTroppiTextRef.current || undefined,
          })
        );
      } catch {
        // Ignore
      }
    }
  }, [clearScheduledOutputAudio, scheduleProgressivePcmChunk, showTransientFeedback]);

  const buildSnapshotWithMode = useCallback((): TroppiLiveContextSnapshot => {
    const base = getContextSnapshotRef.current();
    return {
      ...base,
      handsFreeDrivingMode: handsFreeRef.current,
      drivingNoiseProfile: noiseProfileRef.current,
    };
  }, []);

  const handleVoiceCommandIfMatched = useCallback(
    (transcript: string): boolean => {
      const now = Date.now();
      if (now - lastCommandHandledAtRef.current < 1300) {
        return false;
      }

      const cmd = detectTroppiHandsFreeCommand(transcript);
      if (cmd) {
        if (cmd.type === 'end') {
          lastCommandHandledAtRef.current = now;
          pendingUserTextRef.current = '';
          setLiveUserTranscript('');
          showTransientFeedback('Finalizando conversación...');
          endConversation();
          return true;
        }
        if (cmd.type === 'stop') {
          lastCommandHandledAtRef.current = now;
          pendingUserTextRef.current = '';
          setLiveUserTranscript('');
          stopSpeaking();
          return true;
        }
        if (cmd.type === 'repeat') {
          lastCommandHandledAtRef.current = now;
          pendingUserTextRef.current = '';
          setLiveUserTranscript('');
          repeatLastResponse();
          return true;
        }
      }

      // Driving safety guard: block sensitive actions (payments, purchases, deletions)
      if (handsFreeRef.current) {
        const safetyGuard = evaluateDrivingSensitiveActionGuard(transcript);
        if (safetyGuard.blocked && safetyGuard.safeSpokenReply) {
          lastCommandHandledAtRef.current = now;
          clearScheduledOutputAudio();
          showTransientFeedback(
            `Bloqueado por seguridad vial (${safetyGuard.category})`,
            4500
          );
          const ws = wsRef.current;
          if (ws && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(
                JSON.stringify({
                  type: 'text',
                  text: `[SEGURIDAD_VIAL_MANOS_LIBRES] El conductor solicitó una operación sensible (${safetyGuard.category}) mientras conduce. NO la ejecutes. Responde brevemente en 2 frases: "${safetyGuard.safeSpokenReply}"`,
                })
              );
            } catch {
              // Ignore
            }
          }
          return true;
        }
      }

      return false;
    },
    [
      endConversation,
      stopSpeaking,
      repeatLastResponse,
      clearScheduledOutputAudio,
      showTransientFeedback,
    ]
  );

  const openWebSocketBridge = useCallback(
    async (activeSeq: number, isReconnect: boolean) => {
      if (sessionSeqRef.current !== activeSeq || intentionalCloseRef.current) return;

      closeSocketOnly(false);
      updateStatus(isReconnect ? 'reconnecting' : 'connecting');

      let idToken: string | null = null;
      try {
        idToken = await getAuthIdTokenRef.current();
      } catch {
        idToken = null;
      }

      if (sessionSeqRef.current !== activeSeq || intentionalCloseRef.current) return;

      const ws = new WebSocket(buildLiveConversationWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (sessionSeqRef.current !== activeSeq) {
          ws.close();
          return;
        }
        const computedSilenceMs = computeDynamicSilenceDurationMs({
          ambientNoiseFloorRms: vadClassifierRef.current.getNoiseFloorRms(),
          handsFreeDrivingMode: handsFreeRef.current,
          drivingNoiseProfile: noiseProfileRef.current,
          isThinkingPause: isLikelyThinkingPauseSpanish(pendingUserTextRef.current),
        });
        activeSilenceDurationMsRef.current = computedSilenceMs;
        try {
          ws.send(
            JSON.stringify({
              type: 'start',
              idToken: idToken || undefined,
              context: buildSnapshotWithMode(),
              silenceDurationMs: computedSilenceMs,
              resumeHandle: sessionResumptionHandleRef.current || undefined,
            })
          );
        } catch {
          // Will trigger reconnect via onclose
        }

        heartbeatTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: 'ping' }));
            } catch {
              // Ignore
            }
          }
        }, 25_000);
      };

      ws.onmessage = (event) => {
        if (sessionSeqRef.current !== activeSeq) return;
        try {
          const msg = JSON.parse(String(event.data || '{}')) as {
            type?: string;
            code?: string;
            provider?: string;
            data?: string;
            text?: string;
            handle?: string;
            final?: boolean;
            label?: string;
            citations?: TroppiLiveCitationItem[];
            message?: string;
            recoverable?: boolean;
          };

          if (msg.type === 'session_resumption' && typeof msg.handle === 'string' && msg.handle) {
            sessionResumptionHandleRef.current = msg.handle;
            return;
          }

          if (msg.type === 'go_away') {
            // Proactively resume continuous session with saved handle so context never drops
            pendingGoAwayReconnectRef.current = true;
            if (activeOutputSourcesRef.current.size === 0 && !intentionalCloseRef.current) {
              pendingGoAwayReconnectRef.current = false;
              void openWebSocketBridge(activeSeq, true);
            }
            return;
          }

          if (msg.type === 'ready') {
            reconnectAttemptsRef.current = 0;
            setErrorMessage(null);
            updateStatus('listening');

            // Forward any trailing question spoken right after "Hola, Troppi ..."
            const queuedUtterance = pendingWakeUtteranceRef.current.trim();
            if (queuedUtterance) {
              pendingWakeUtteranceRef.current = '';
              pendingUserTextRef.current = queuedUtterance;
              setLiveUserTranscript(queuedUtterance);
              try {
                ws.send(JSON.stringify({ type: 'text', text: queuedUtterance }));
              } catch {
                // Non-fatal
              }
            }
            return;
          }

          if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
            setToolActivityLabel(null);
            scheduleProgressivePcmChunk(msg.data, activeSeq, true);
            return;
          }

          if (msg.type === 'interrupted') {
            clearScheduledOutputAudio();
            setToolActivityLabel(null);
            if (pendingTroppiTextRef.current.trim()) {
              flushTurnToChatIfAny();
            }
            updateStatus('listening');
            return;
          }

          if (msg.type === 'input_transcript' && typeof msg.text === 'string') {
            const chunk = msg.text.trim();
            if (chunk) {
              const combined = msg.final
                ? pendingUserTextRef.current
                  ? `${pendingUserTextRef.current} ${chunk}`.replace(/\s+/g, ' ').trim()
                  : chunk
                : chunk;

              // Check voice commands ("Troppi, detente", "Troppi, repite", "Troppi, termina la conversación")
              if (handleVoiceCommandIfMatched(combined) || handleVoiceCommandIfMatched(chunk)) {
                return;
              }

              pendingUserTextRef.current = combined;
              setLiveUserTranscript(pendingUserTextRef.current);
            }
            return;
          }

          if (msg.type === 'output_transcript' && typeof msg.text === 'string') {
            const chunk = msg.text;
            if (chunk) {
              pendingTroppiTextRef.current = `${pendingTroppiTextRef.current}${chunk}`;
              setLiveTroppiTranscript(pendingTroppiTextRef.current.trim());
            }
            return;
          }

          if (msg.type === 'tool_activity' && typeof msg.label === 'string') {
            setToolActivityLabel(msg.label);
            return;
          }

          if (msg.type === 'tool_citations' && Array.isArray(msg.citations)) {
            const existingKeys = new Set(
              pendingCitationsRef.current.map(
                (c) => `${c.normCitation}|${c.articleNumber || ''}|${c.officialSourceUrl || ''}`
              )
            );
            for (const c of msg.citations) {
              const key = `${c.normCitation}|${c.articleNumber || ''}|${c.officialSourceUrl || ''}`;
              if (!existingKeys.has(key)) {
                existingKeys.add(key);
                pendingCitationsRef.current.push(c);
              }
            }
            return;
          }

          if (msg.type === 'turn_complete') {
            flushTurnToChatIfAny();
            if (pendingGoAwayReconnectRef.current && !intentionalCloseRef.current) {
              pendingGoAwayReconnectRef.current = false;
              void openWebSocketBridge(activeSeq, true);
              return;
            }
            // Keep continuous session open and return immediately to automatic listening
            if (activeOutputSourcesRef.current.size === 0) {
              updateStatus('listening');
            }
            return;
          }

          if (msg.type === 'error') {
            if (msg.recoverable === false) {
              const isUnavailable = msg.code === 'live_unavailable';
              if (!isUnavailable) {
                setErrorMessage(
                  msg.message || 'El modo de conversación en vivo no está disponible.'
                );
              }
              intentionalCloseRef.current = true;
              endConversation();
              if (isUnavailable) {
                onLiveUnavailableRef.current?.();
              }
            } else {
              setErrorMessage(msg.message || 'Interrupción temporal en la conversación en vivo.');
            }
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onerror = () => {
        // Handled cleanly in onclose with controlled reconnection
      };

      ws.onclose = () => {
        if (heartbeatTimerRef.current !== null) {
          window.clearInterval(heartbeatTimerRef.current);
          heartbeatTimerRef.current = null;
        }
        if (sessionSeqRef.current !== activeSeq || intentionalCloseRef.current) {
          return;
        }
        if (
          typeof navigator !== 'undefined' &&
          navigator.onLine !== false &&
          reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS
        ) {
          reconnectAttemptsRef.current += 1;
          const delayMs = Math.min(3000, reconnectAttemptsRef.current * 900);
          updateStatus('reconnecting');
          reconnectTimerRef.current = window.setTimeout(() => {
            void openWebSocketBridge(activeSeq, true);
          }, delayMs);
        } else {
          setErrorMessage(
            'Se perdió la conexión de la conversación en vivo. Puedes reiniciarla cuando quieras.'
          );
          endConversation();
        }
      };
    },
    [
      closeSocketOnly,
      updateStatus,
      buildSnapshotWithMode,
      scheduleProgressivePcmChunk,
      clearScheduledOutputAudio,
      flushTurnToChatIfAny,
      handleVoiceCommandIfMatched,
      showTransientFeedback,
      endConversation,
    ]
  );

  const launchActiveLivePipeline = useCallback(
    async (activeSeq: number, isHandsFree: boolean, noiseProfile: TroppiDrivingNoiseProfile) => {
      if (sessionSeqRef.current !== activeSeq || intentionalCloseRef.current) return;

      stopWakeRecognition();
      updateStatus('connecting');

      // 1. Request microphone permission with echo cancellation + noise suppression (Bluetooth / car / helmet friendly)
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: { ideal: true },
            noiseSuppression: { ideal: true },
            autoGainControl: { ideal: true },
            channelCount: { ideal: 1 },
            sampleRate: { ideal: TARGET_VOICE_SAMPLE_RATE },
          },
          video: false,
        });
      } catch (err) {
        const errName =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name?: unknown }).name || '')
            : '';
        if (errName === 'OverconstrainedError') {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          } catch (fallbackErr) {
            if (sessionSeqRef.current === activeSeq) {
              handsFreeRef.current = false;
              setHandsFreeActive(false);
              updateStatus('idle');
              setErrorMessage(mapMicrophoneErrorToSpanish(fallbackErr));
            }
            return;
          }
        } else {
          if (sessionSeqRef.current === activeSeq) {
            handsFreeRef.current = false;
            setHandsFreeActive(false);
            updateStatus('idle');
            setErrorMessage(mapMicrophoneErrorToSpanish(err));
          }
          return;
        }
      }

      if (sessionSeqRef.current !== activeSeq || intentionalCloseRef.current) {
        for (const track of stream.getTracks()) {
          try {
            track.stop();
          } catch {
            // Ignore
          }
        }
        return;
      }

      mediaStreamRef.current = stream;

      for (const track of stream.getAudioTracks()) {
        track.onended = () => {
          if (sessionSeqRef.current === activeSeq && !intentionalCloseRef.current) {
            setErrorMessage('El micrófono fue desconectado o interrumpido. Conversación finalizada.');
            endConversation();
          }
        };
      }

      // 2. Initialize separate 16 kHz input & 24 kHz output AudioContexts + driving engine/wind DSP filter
      const snapshot = getContextSnapshotRef.current();
      const dspPreset = resolveDrivingAudioDspPreset(
        noiseProfile,
        snapshot.activeVehicle?.vehicleType
      );
      setActiveNoisePresetLabel(isHandsFree ? dspPreset.label : null);

      try {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtxCtor) {
          throw new Error('AudioContext no compatible en este navegador.');
        }

        const inputCtx = new AudioCtxCtor({ sampleRate: TARGET_VOICE_SAMPLE_RATE });
        const outputCtx = new AudioCtxCtor({ sampleRate: LIVE_OUTPUT_SAMPLE_RATE });
        inputAudioCtxRef.current = inputCtx;
        outputAudioCtxRef.current = outputCtx;

        if (inputCtx.state === 'suspended') await inputCtx.resume();
        if (outputCtx.state === 'suspended') await outputCtx.resume();

        // Inspect Bluetooth headset / vehicle audio routing once permission is active
        void inspectAudioRoutingDevices();

        if (isHandsFree) {
          void requestWakeLockIfSupported();
        }

        // Configure MediaSession for steering-wheel & Bluetooth helmet intercom controls
        if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
          try {
            if (typeof MediaMetadata !== 'undefined') {
              navigator.mediaSession.metadata = new MediaMetadata({
                title: isHandsFree ? 'Troppi · Manos libres' : 'Troppi · Voz en vivo',
                artist: 'Troppa Colombia',
                album: snapshot.activeVehicle?.plate
                  ? `Vehículo ${snapshot.activeVehicle.plate}`
                  : 'Asistente de conducción',
              });
            }
            navigator.mediaSession.playbackState = 'playing';
            navigator.mediaSession.setActionHandler('pause', () => {
              stopSpeaking();
            });
            navigator.mediaSession.setActionHandler('stop', () => {
              endConversation();
            });
            navigator.mediaSession.setActionHandler('play', () => {
              repeatLastResponse();
            });
          } catch {
            // Non-fatal
          }
        }

        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(2048, 1, 1);
        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;

        const createdDspNodes: AudioNode[] = [];
        let lastNode: AudioNode = source;

        if (isHandsFree) {
          // Attenuate low-frequency engine rumble & road boom
          const highPass = inputCtx.createBiquadFilter();
          highPass.type = 'highpass';
          highPass.frequency.value = dspPreset.highPassHz;
          highPass.Q.value = 0.8;

          // Attenuate high-frequency helmet wind hiss
          const lowPass = inputCtx.createBiquadFilter();
          lowPass.type = 'lowpass';
          lowPass.frequency.value = dspPreset.lowPassHz;
          lowPass.Q.value = 0.7;

          // Gentle speech dynamics leveling for road driving
          const compressor = inputCtx.createDynamicsCompressor();
          compressor.threshold.value = -24;
          compressor.knee.value = 18;
          compressor.ratio.value = 4;
          compressor.attack.value = 0.005;
          compressor.release.value = 0.15;

          lastNode.connect(highPass);
          highPass.connect(lowPass);
          lowPass.connect(compressor);
          lastNode = compressor;
          createdDspNodes.push(highPass, lowPass, compressor);
        }

        lastNode.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);

        sourceNodeRef.current = source;
        dspNodesRef.current = createdDspNodes;
        processorNodeRef.current = processor;
        silentGainRef.current = silentGain;

        const bargeInThreshold = isHandsFree ? dspPreset.bargeInRmsThreshold : 0.055;
        vadClassifierRef.current.reset();

        processor.onaudioprocess = (audioEvent) => {
          if (sessionSeqRef.current !== activeSeq || intentionalCloseRef.current) return;
          if (isMutedRef.current) return;

          const inputSamples = audioEvent.inputBuffer.getChannelData(0);

          // Adaptive human-voice vs ambient-noise classifier: prevents accidental bumps/echoes
          // from interrupting Troppi while still enabling immediate natural barge-in on real speech
          const vadResult = vadClassifierRef.current.classifyFrame(inputSamples, {
            isTroppiSpeaking: activeOutputSourcesRef.current.size > 0,
            handsFreeDrivingMode: isHandsFree,
            drivingNoiseProfile: noiseProfile,
            bargeInMinRms: bargeInThreshold,
          });
          activeSilenceDurationMsRef.current = vadResult.recommendedSilenceDurationMs;

          if (vadResult.shouldTriggerLocalBargeIn) {
            clearScheduledOutputAudio();
            updateStatus('listening');
          }

          const ws = wsRef.current;
          if (!ws || ws.readyState !== WebSocket.OPEN) return;

          const pcm16 = downsampleFloat32To16kPcmInt16(
            inputSamples,
            inputCtx.sampleRate,
            TARGET_VOICE_SAMPLE_RATE
          );
          if (pcm16.length === 0) return;

          try {
            ws.send(
              JSON.stringify({
                type: 'audio',
                data: int16PcmToBase64(pcm16),
              })
            );
          } catch {
            // Handled by WS onclose
          }
        };
      } catch (err) {
        releaseAudioHardware();
        if (sessionSeqRef.current === activeSeq) {
          handsFreeRef.current = false;
          setHandsFreeActive(false);
          updateStatus('idle');
          setErrorMessage(mapMicrophoneErrorToSpanish(err));
        }
        return;
      }

      // 3. Connect WebSocket to Gemini Live backend bridge
      await openWebSocketBridge(activeSeq, false);
    },
    [
      stopWakeRecognition,
      updateStatus,
      endConversation,
      inspectAudioRoutingDevices,
      requestWakeLockIfSupported,
      stopSpeaking,
      repeatLastResponse,
      clearScheduledOutputAudio,
      releaseAudioHardware,
      openWebSocketBridge,
    ]
  );

  const startAuthorizedWakeWordStandby = useCallback(
    async (activeSeq: number, noiseProfile: TroppiDrivingNoiseProfile) => {
      const w = window as unknown as {
        SpeechRecognition?: new () => BrowserSpeechRecognitionLike;
        webkitSpeechRecognition?: new () => BrowserSpeechRecognitionLike;
      };
      const SpeechRecCtor = w.SpeechRecognition || w.webkitSpeechRecognition;

      if (!SpeechRecCtor) {
        // Honest fallback: never simulate wake-word if browser doesn't support it
        showTransientFeedback(
          'Tu navegador no soporta espera "Hola, Troppi"; iniciando manos libres directo.',
          4000
        );
        await launchActiveLivePipeline(activeSeq, true, noiseProfile);
        return;
      }

      void requestWakeLockIfSupported();
      void inspectAudioRoutingDevices();
      updateStatus('standby_wake');
      showTransientFeedback('Di "Hola, Troppi" cuando quieras preguntar', 4000);

      const startRecognizerInstance = () => {
        if (
          sessionSeqRef.current !== activeSeq ||
          intentionalCloseRef.current ||
          statusRef.current !== 'standby_wake'
        ) {
          return;
        }

        const rec = new SpeechRecCtor();
        rec.lang = 'es-CO';
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        wakeRecognitionRef.current = rec;

        rec.onresult = (event) => {
          if (
            sessionSeqRef.current !== activeSeq ||
            statusRef.current !== 'standby_wake'
          ) {
            return;
          }
          let combined = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const phrase = event.results[i]?.[0]?.transcript || '';
            combined += ` ${phrase}`;
          }
          const cmd = detectTroppiHandsFreeCommand(combined);
          if (!cmd) return;

          if (cmd.type === 'end') {
            endConversation();
            return;
          }

          if (cmd.type === 'wake') {
            pendingWakeUtteranceRef.current = cmd.trailingUtterance;
            stopWakeRecognition();
            showTransientFeedback('¡Te escucho!');
            void launchActiveLivePipeline(activeSeq, true, noiseProfile);
          }
        };

        rec.onerror = (errEvent) => {
          if (
            sessionSeqRef.current !== activeSeq ||
            statusRef.current !== 'standby_wake'
          ) {
            return;
          }
          const code = errEvent?.error || '';
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            setErrorMessage(
              'Permiso de micrófono denegado. Habilítalo para usar el modo manos libres.'
            );
            endConversation();
            return;
          }
          if (code === 'audio-capture') {
            setErrorMessage('No se detectó un micrófono disponible para el modo manos libres.');
            endConversation();
          }
        };

        rec.onend = () => {
          // Keep foreground authorized standby alive until user says "Hola, Troppi" or cancels
          if (
            sessionSeqRef.current === activeSeq &&
            !intentionalCloseRef.current &&
            statusRef.current === 'standby_wake' &&
            !document.hidden
          ) {
            window.setTimeout(startRecognizerInstance, 250);
          }
        };

        try {
          rec.start();
        } catch {
          // Fallback directly to active hands-free mode if recognition fails to start
          stopWakeRecognition();
          void launchActiveLivePipeline(activeSeq, true, noiseProfile);
        }
      };

      startRecognizerInstance();
    },
    [
      launchActiveLivePipeline,
      requestWakeLockIfSupported,
      inspectAudioRoutingDevices,
      updateStatus,
      showTransientFeedback,
      endConversation,
      stopWakeRecognition,
    ]
  );

  const startConversation = useCallback(
    async (opts?: StartLiveConversationOptions) => {
      if (statusRef.current !== 'idle') return;
      if (
        typeof window === 'undefined' ||
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setErrorMessage('Tu navegador no admite llamadas de voz en vivo con micrófono.');
        return;
      }
      if (navigator.onLine === false) {
        setErrorMessage('Sin conexión a internet. Conéctate para iniciar el modo de voz.');
        return;
      }

      const isHandsFree = opts?.handsFree === true;
      const noiseProfile: TroppiDrivingNoiseProfile = opts?.noiseProfile ?? 'auto';
      const useStandby = isHandsFree && opts?.startInStandby === true;

      intentionalCloseRef.current = false;
      reconnectAttemptsRef.current = 0;
      const activeSeq = ++sessionSeqRef.current;

      handsFreeRef.current = isHandsFree;
      noiseProfileRef.current = noiseProfile;
      setHandsFreeActive(isHandsFree);

      pendingUserTextRef.current = '';
      pendingTroppiTextRef.current = '';
      pendingCitationsRef.current = [];
      pendingWakeUtteranceRef.current = '';
      currentTurnPcmChunksRef.current = [];
      setLiveUserTranscript('');
      setLiveTroppiTranscript('');
      setToolActivityLabel(null);
      setLastCommandFeedback(null);
      setErrorMessage(null);
      isMutedRef.current = false;
      setIsMuted(false);

      if (useStandby) {
        await startAuthorizedWakeWordStandby(activeSeq, noiseProfile);
        return;
      }

      await launchActiveLivePipeline(activeSeq, isHandsFree, noiseProfile);
    },
    [startAuthorizedWakeWordStandby, launchActiveLivePipeline]
  );

  const toggleMute = useCallback(() => {
    if (statusRef.current === 'idle' || statusRef.current === 'standby_wake') return;
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }
  }, []);

  const sendLiveText = useCallback(
    (rawText: string): boolean => {
      const text = rawText.trim();
      if (!text) return false;

      // Allow typing a question even while in "Hola, Troppi" wake standby -> activates session immediately
      if (statusRef.current === 'standby_wake') {
        pendingWakeUtteranceRef.current = text;
        const activeSeq = sessionSeqRef.current;
        void launchActiveLivePipeline(activeSeq, true, noiseProfileRef.current);
        return true;
      }

      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      if (handleVoiceCommandIfMatched(text)) {
        return true;
      }
      clearScheduledOutputAudio();
      if (pendingTroppiTextRef.current.trim()) {
        flushTurnToChatIfAny();
      }
      pendingUserTextRef.current = text;
      setLiveUserTranscript(text);
      try {
        ws.send(JSON.stringify({ type: 'text', text }));
        return true;
      } catch {
        return false;
      }
    },
    [
      launchActiveLivePipeline,
      handleVoiceCommandIfMatched,
      clearScheduledOutputAudio,
      flushTurnToChatIfAny,
    ]
  );

  const syncLiveContext = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(
        JSON.stringify({
          type: 'update_context',
          context: buildSnapshotWithMode(),
        })
      );
    } catch {
      // Non-fatal
    }
  }, [buildSnapshotWithMode]);

  // Listen for Bluetooth headset / vehicle audio hot-plug changes during active session
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) return;
    const onDeviceChange = () => {
      if (statusRef.current !== 'idle') {
        void inspectAudioRoutingDevices();
      }
    };
    navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange);
    };
  }, [inspectAudioRoutingDevices]);

  // Strict privacy guard: ALWAYS end live/hands-free session when modal closes
  useEffect(() => {
    if (!isOpen && statusRef.current !== 'idle') {
      endConversation();
    }
  }, [isOpen, endConversation]);

  // Strict privacy guard: immediately release mic & close WS if user signs out of Google
  useEffect(() => {
    const prevUid = prevAuthUidRef.current;
    prevAuthUidRef.current = authUid;
    if (prevUid !== null && authUid === null && statusRef.current !== 'idle') {
      endConversation();
    }
  }, [authUid, endConversation]);

  // Strict privacy & OS compliance guard: end mic session if browser tab goes hidden or offline (no hidden background recording)
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden && statusRef.current !== 'idle') {
        endConversation();
      }
    };
    const handleOffline = () => {
      if (statusRef.current !== 'idle') {
        setErrorMessage('Se perdió la conexión a internet. Conversación finalizada.');
        endConversation();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('offline', handleOffline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('offline', handleOffline);
    };
  }, [endConversation]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      intentionalCloseRef.current = true;
      sessionSeqRef.current += 1;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      closeSocketOnly(true);
      releaseAudioHardware();
      currentTurnPcmChunksRef.current = [];
      lastCompletedPcmChunksRef.current = [];
    };
  }, [closeSocketOnly, releaseAudioHardware]);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  return {
    status,
    isActive: status !== 'idle',
    handsFreeActive,
    isMuted,
    liveUserTranscript,
    liveTroppiTranscript,
    toolActivityLabel,
    lastCommandFeedback,
    activeAudioDevice,
    activeNoisePresetLabel,
    canRepeatLast,
    wakeWordSupported,
    errorMessage,
    startConversation,
    endConversation,
    toggleMute,
    stopSpeaking,
    repeatLastResponse,
    sendLiveText,
    syncLiveContext,
    clearError,
  };
}
