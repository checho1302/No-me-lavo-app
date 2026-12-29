import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildTroppiVoiceWsUrl,
  computeRmsEnergy,
  downsampleFloat32To16kPcmInt16,
  encodePcm16ToWavBase64,
  int16PcmToBase64,
  mapMicrophoneErrorToSpanish,
  TARGET_VOICE_SAMPLE_RATE,
  VoicePauseDetector,
} from '../utils/troppiVoiceAudio';

export type TroppiVoiceStatus = 'idle' | 'requesting_permission' | 'listening' | 'processing';

interface BrowserSpeechRecognitionAlternative {
  transcript?: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal?: boolean;
  0?: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex?: number;
  results?: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface UseTroppiVoiceInputOptions {
  /** Modal visibility: microphone is ALWAYS forcibly released when false. */
  isOpen: boolean;
  /** Live interim transcript updates so the user sees real-time transcription. */
  onTranscriptChange?: (liveText: string) => void;
  /** Called once with the finalized Colombian Spanish question ready for Troppi. */
  onFinalTranscript: (finalText: string) => void;
}

export interface UseTroppiVoiceInputReturn {
  status: TroppiVoiceStatus;
  isSupported: boolean;
  liveTranscript: string;
  audioLevel: number;
  errorMessage: string | null;
  startListening: () => Promise<void>;
  stopListening: () => void;
  cancelListening: () => void;
  clearError: () => void;
}

const MAX_STORED_PCM_SAMPLES = TARGET_VOICE_SAMPLE_RATE * 56; // 56 seconds max safety cap

function getBrowserSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

/**
 * Advanced Colombian Spanish (`es-CO`) voice capture hook for Troppi:
 * - Explicit microphone permission only when triggered by user tap.
 * - Acoustic noise suppression, echo cancellation, and auto gain control when supported.
 * - Real-time streaming transcription via Gemini Live API WebSocket (`/api/v1/troppi/voice/live`).
 * - Adaptive Voice Activity Detection (VAD) for automatic pause detection & question finalization.
 * - Seamless REST fallback (`POST /api/v1/troppi/voice/transcribe` via `gemini-3.5-transcribe`)
 *   if WebSocket streaming drops or is unavailable.
 * - Strict privacy cleanup: immediately releases all microphone tracks on stop, cancel,
 *   interruption, error, tab backgrounding, modal close, or component unmount.
 */
export function useTroppiVoiceInput({
  isOpen,
  onTranscriptChange,
  onFinalTranscript,
}: UseTroppiVoiceInputOptions): UseTroppiVoiceInputReturn {
  const [status, setStatus] = useState<TroppiVoiceStatus>('idle');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isSupported =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  // Refs for callbacks & audio pipeline (avoids stale closures inside Web Audio / WS handlers)
  const onTranscriptChangeRef = useRef(onTranscriptChange);
  const onFinalTranscriptRef = useRef(onFinalTranscript);
  onTranscriptChangeRef.current = onTranscriptChange;
  onFinalTranscriptRef.current = onFinalTranscript;

  const statusRef = useRef<TroppiVoiceStatus>('idle');
  const sessionIdRef = useRef(0);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const wsReadyRef = useRef(false);
  const wsHadErrorRef = useRef(false);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const vadRef = useRef<VoicePauseDetector>(new VoicePauseDetector());

  const pcmChunksRef = useRef<Int16Array[]>([]);
  const totalPcmSamplesRef = useRef(0);
  const liveGeminiTranscriptRef = useRef('');
  const browserPreviewTranscriptRef = useRef('');
  const lastUiLevelAtRef = useRef(0);
  const finalizeInFlightRef = useRef(false);

  const updateStatus = useCallback((next: TroppiVoiceStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const updateLiveTranscript = useCallback((text: string) => {
    setLiveTranscript(text);
    onTranscriptChangeRef.current?.(text);
  }, []);

  const releaseMediaAndAudioGraph = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.onresult = null;
        speechRecRef.current.onerror = null;
        speechRecRef.current.onend = null;
        speechRecRef.current.abort();
      } catch {
        // Ignore browser recognition cleanup errors
      }
      speechRecRef.current = null;
    }

    if (processorNodeRef.current) {
      try {
        processorNodeRef.current.onaudioprocess = null;
        processorNodeRef.current.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      processorNodeRef.current = null;
    }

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

    if (audioContextRef.current) {
      const ctx = audioContextRef.current;
      audioContextRef.current = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {
          // Ignore close errors
        });
      }
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.onended = null;
          track.onmute = null;
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      mediaStreamRef.current = null;
    }

    setAudioLevel(0);
  }, []);

  const closeWebSocket = useCallback((sendCancel: boolean) => {
    const ws = wsRef.current;
    wsRef.current = null;
    wsReadyRef.current = false;
    if (!ws) return;
    try {
      if (sendCancel && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'cancel' }));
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
        ws.close(1000, sendCancel ? 'cancelled' : 'done');
      }
    } catch {
      // Ignore
    }
  }, []);

  const cancelListening = useCallback(() => {
    sessionIdRef.current += 1;
    finalizeInFlightRef.current = false;
    releaseMediaAndAudioGraph();
    closeWebSocket(true);
    pcmChunksRef.current = [];
    totalPcmSamplesRef.current = 0;
    liveGeminiTranscriptRef.current = '';
    browserPreviewTranscriptRef.current = '';
    setLiveTranscript('');
    onTranscriptChangeRef.current?.('');
    updateStatus('idle');
  }, [releaseMediaAndAudioGraph, closeWebSocket, updateStatus]);

  const transcribeViaRestFallback = useCallback(async (chunks: Int16Array[]): Promise<string> => {
    if (chunks.length === 0) return '';
    const wavBase64 = encodePcm16ToWavBase64(chunks, TARGET_VOICE_SAMPLE_RATE);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 18_000);
    try {
      const resp = await fetch('/api/v1/troppi/voice/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: wavBase64,
          mimeType: 'audio/wav',
        }),
        signal: controller.signal,
      });
      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        transcript?: string;
        error?: string;
      } | null;
      if (!resp.ok || !data?.ok) {
        throw new Error(data?.error || 'No se pudo transcribir el audio.');
      }
      return (data.transcript || '').trim();
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, []);

  const finalizeSession = useCallback(
    async (reason: 'manual' | 'pause' | 'no_speech' | 'max_duration' | 'interrupted') => {
      if (finalizeInFlightRef.current) return;
      if (statusRef.current !== 'listening' && statusRef.current !== 'requesting_permission') {
        return;
      }

      const activeSessionId = sessionIdRef.current;
      finalizeInFlightRef.current = true;

      // Immediately release the microphone hardware BEFORE waiting for any network response!
      releaseMediaAndAudioGraph();

      if (reason === 'no_speech') {
        closeWebSocket(true);
        pcmChunksRef.current = [];
        totalPcmSamplesRef.current = 0;
        liveGeminiTranscriptRef.current = '';
        browserPreviewTranscriptRef.current = '';
        updateStatus('idle');
        finalizeInFlightRef.current = false;
        setErrorMessage('No escuché ninguna pregunta. Toca el micrófono e intenta de nuevo.');
        return;
      }

      updateStatus('processing');

      const capturedChunks = pcmChunksRef.current.slice();
      const capturedSamples = totalPcmSamplesRef.current;
      pcmChunksRef.current = [];
      totalPcmSamplesRef.current = 0;

      // Step 1: Try flushing the live Gemini WebSocket cleanly for up to 1100ms
      let finalText = liveGeminiTranscriptRef.current.trim();
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && !wsHadErrorRef.current) {
        finalText = await new Promise<string>((resolve) => {
          let settled = false;
          const finish = (txt: string) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(waitTimer);
            resolve(txt.trim());
          };

          const waitTimer = window.setTimeout(() => {
            finish(liveGeminiTranscriptRef.current);
          }, 1150);

          const prevOnMessage = ws.onmessage;
          ws.onmessage = (event) => {
            prevOnMessage?.call(ws, event);
            try {
              const payload = JSON.parse(String(event.data || '{}')) as {
                type?: string;
                transcript?: string;
                text?: string;
              };
              if (payload.type === 'done') {
                finish(payload.transcript || liveGeminiTranscriptRef.current);
              } else if (payload.type === 'final_segment' && payload.text) {
                liveGeminiTranscriptRef.current = payload.text;
              }
            } catch {
              // Ignore non-JSON frames
            }
          };

          ws.onclose = () => {
            finish(liveGeminiTranscriptRef.current);
          };

          try {
            ws.send(JSON.stringify({ type: 'end_stream' }));
          } catch {
            finish(liveGeminiTranscriptRef.current);
          }
        });
      }
      closeWebSocket(false);

      if (sessionIdRef.current !== activeSessionId) {
        finalizeInFlightRef.current = false;
        return;
      }

      // Step 2: If live stream yielded no text (e.g. WS blocked/interrupted), transcribe captured WAV via Gemini 3.5 Transcribe REST fallback
      if (!finalText && capturedSamples >= TARGET_VOICE_SAMPLE_RATE * 0.25) {
        try {
          finalText = await transcribeViaRestFallback(capturedChunks);
        } catch (err) {
          if (!browserPreviewTranscriptRef.current.trim()) {
            setErrorMessage(
              err instanceof Error && err.message
                ? err.message
                : mapMicrophoneErrorToSpanish(err)
            );
          }
        }
      }

      if (sessionIdRef.current !== activeSessionId) {
        finalizeInFlightRef.current = false;
        return;
      }

      // Step 3: Last resort if both live & REST failed due to offline/network blip, use browser es-CO preview if present
      if (!finalText && browserPreviewTranscriptRef.current.trim()) {
        finalText = browserPreviewTranscriptRef.current.trim();
      }

      liveGeminiTranscriptRef.current = '';
      browserPreviewTranscriptRef.current = '';
      finalizeInFlightRef.current = false;
      updateStatus('idle');

      if (finalText) {
        setErrorMessage(null);
        setLiveTranscript('');
        onTranscriptChangeRef.current?.('');
        onFinalTranscriptRef.current(finalText);
      } else if (reason === 'interrupted') {
        setErrorMessage('La grabación se interrumpió antes de completar tu pregunta.');
      } else {
        setErrorMessage((prev) =>
          prev || 'No pude entender el audio con claridad. Habla cerca del micrófono e intenta de nuevo.'
        );
      }
    },
    [releaseMediaAndAudioGraph, closeWebSocket, transcribeViaRestFallback, updateStatus]
  );

  const stopListening = useCallback(() => {
    void finalizeSession('manual');
  }, [finalizeSession]);

  const startListening = useCallback(async () => {
    if (statusRef.current !== 'idle') return;
    if (!isSupported) {
      setErrorMessage('Tu navegador no admite acceso al micrófono para reconocimiento de voz.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setErrorMessage('Sin conexión a internet. Conéctate para usar el reconocimiento de voz de Troppi.');
      return;
    }

    const activeSessionId = ++sessionIdRef.current;
    finalizeInFlightRef.current = false;
    wsHadErrorRef.current = false;
    wsReadyRef.current = false;
    pcmChunksRef.current = [];
    totalPcmSamplesRef.current = 0;
    liveGeminiTranscriptRef.current = '';
    browserPreviewTranscriptRef.current = '';
    setErrorMessage(null);
    updateLiveTranscript('');
    updateStatus('requesting_permission');

    // 1. Request microphone permission with acoustic echo cancellation + noise suppression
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
          if (sessionIdRef.current === activeSessionId) {
            updateStatus('idle');
            setErrorMessage(mapMicrophoneErrorToSpanish(fallbackErr));
          }
          return;
        }
      } else {
        if (sessionIdRef.current === activeSessionId) {
          updateStatus('idle');
          setErrorMessage(mapMicrophoneErrorToSpanish(err));
        }
        return;
      }
    }

    // If modal closed or user cancelled while permission prompt was open, immediately release mic!
    if (sessionIdRef.current !== activeSessionId) {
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

    // Detect OS/hardware audio interruptions (incoming call, headset disconnect, revoked permission)
    for (const track of stream.getAudioTracks()) {
      track.onended = () => {
        if (sessionIdRef.current === activeSessionId && statusRef.current === 'listening') {
          void finalizeSession('interrupted');
        }
      };
    }

    // 2. Open WebSocket to server Gemini Live API (`gemini-3.5-transcribe-live`)
    try {
      const ws = new WebSocket(buildTroppiVoiceWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (sessionIdRef.current !== activeSessionId) {
          ws.close();
          return;
        }
        wsReadyRef.current = true;
      };

      ws.onmessage = (event) => {
        if (sessionIdRef.current !== activeSessionId) return;
        try {
          const msg = JSON.parse(String(event.data || '{}')) as {
            type?: string;
            text?: string;
            transcript?: string;
            message?: string;
          };
          if (msg.type === 'interim' && typeof msg.text === 'string' && msg.text.trim()) {
            liveGeminiTranscriptRef.current = msg.text.trim();
            vadRef.current.markTranscriptActivity(Date.now());
            updateLiveTranscript(liveGeminiTranscriptRef.current);
          } else if (
            msg.type === 'final_segment' &&
            typeof msg.text === 'string' &&
            msg.text.trim()
          ) {
            liveGeminiTranscriptRef.current = msg.text.trim();
            vadRef.current.markTranscriptActivity(Date.now());
            updateLiveTranscript(liveGeminiTranscriptRef.current);
          } else if (msg.type === 'error') {
            // Keep recording locally so REST fallback transcribes seamlessly on stop/pause
            wsHadErrorRef.current = true;
            wsReadyRef.current = false;
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onerror = () => {
        wsHadErrorRef.current = true;
        wsReadyRef.current = false;
      };

      ws.onclose = () => {
        wsReadyRef.current = false;
      };
    } catch {
      wsHadErrorRef.current = true;
    }

    // 3. Optional instant browser es-CO preview (never overrides Gemini Live when Gemini has text)
    const SpeechRecCtor = getBrowserSpeechRecognitionCtor();
    if (SpeechRecCtor) {
      try {
        const rec = new SpeechRecCtor();
        rec.lang = 'es-CO';
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        rec.onresult = (event) => {
          if (sessionIdRef.current !== activeSessionId || statusRef.current !== 'listening') return;
          const results = event.results;
          if (!results) return;
          const parts: string[] = [];
          for (let i = 0; i < results.length; i++) {
            const text = results[i]?.[0]?.transcript?.trim();
            if (text) parts.push(text);
          }
          const combined = parts.join(' ').trim();
          if (combined) {
            browserPreviewTranscriptRef.current = combined;
            vadRef.current.markTranscriptActivity(Date.now());
            if (!liveGeminiTranscriptRef.current) {
              updateLiveTranscript(combined);
            }
          }
        };
        rec.onerror = () => {
          // Non-fatal: Gemini Live + REST fallback are primary
        };
        rec.start();
        speechRecRef.current = rec;
      } catch {
        // Non-fatal
      }
    }

    // 4. Web Audio PCM 16 kHz capture + Adaptive VAD Pause Detection
    try {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxCtor) {
        throw new Error('AudioContext no compatible en este navegador.');
      }
      const audioCtx = new AudioCtxCtor({ sampleRate: TARGET_VOICE_SAMPLE_RATE });
      audioContextRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      // Connect through a zero-gain node so input audio is NEVER played back to speakers (zero echo/feedback)
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      sourceNodeRef.current = source;
      processorNodeRef.current = processor;
      silentGainRef.current = silentGain;

      vadRef.current.reset(Date.now());
      updateStatus('listening');

      processor.onaudioprocess = (audioEvent) => {
        if (sessionIdRef.current !== activeSessionId || statusRef.current !== 'listening') {
          return;
        }

        const inputSamples = audioEvent.inputBuffer.getChannelData(0);
        const now = Date.now();
        const rms = computeRmsEnergy(inputSamples);
        const vad = vadRef.current.update(rms, now);

        if (now - lastUiLevelAtRef.current >= 90) {
          lastUiLevelAtRef.current = now;
          setAudioLevel(vad.normalizedLevel);
        }

        const pcm16 = downsampleFloat32To16kPcmInt16(
          inputSamples,
          audioCtx.sampleRate,
          TARGET_VOICE_SAMPLE_RATE
        );

        if (pcm16.length > 0 && totalPcmSamplesRef.current < MAX_STORED_PCM_SAMPLES) {
          pcmChunksRef.current.push(pcm16);
          totalPcmSamplesRef.current += pcm16.length;
        }

        const currentWs = wsRef.current;
        if (currentWs && currentWs.readyState === WebSocket.OPEN && !wsHadErrorRef.current) {
          try {
            currentWs.send(
              JSON.stringify({
                type: 'audio',
                data: int16PcmToBase64(pcm16),
              })
            );
          } catch {
            wsHadErrorRef.current = true;
          }
        }

        if (vad.shouldAutoFinalize) {
          void finalizeSession('pause');
        } else if (vad.shouldTimeoutMaxDuration) {
          void finalizeSession('max_duration');
        } else if (vad.shouldTimeoutNoSpeech) {
          void finalizeSession('no_speech');
        }
      };
    } catch (err) {
      releaseMediaAndAudioGraph();
      closeWebSocket(true);
      if (sessionIdRef.current === activeSessionId) {
        updateStatus('idle');
        setErrorMessage(mapMicrophoneErrorToSpanish(err));
      }
    }
  }, [
    isSupported,
    updateLiveTranscript,
    updateStatus,
    finalizeSession,
    releaseMediaAndAudioGraph,
    closeWebSocket,
  ]);

  // Strict privacy guard: ALWAYS stop microphone when Troppi modal closes
  useEffect(() => {
    if (!isOpen && statusRef.current !== 'idle') {
      cancelListening();
    }
  }, [isOpen, cancelListening]);

  // Strict privacy guard: stop microphone if browser tab goes hidden or device goes offline
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && statusRef.current !== 'idle') {
        cancelListening();
      }
    };
    const handleOffline = () => {
      if (statusRef.current === 'listening') {
        setErrorMessage('Se perdió la conexión a internet. Grabación detenida.');
        cancelListening();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('offline', handleOffline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('offline', handleOffline);
    };
  }, [cancelListening]);

  // Strict privacy guard: ALWAYS release microphone on unmount
  useEffect(() => {
    return () => {
      sessionIdRef.current += 1;
      releaseMediaAndAudioGraph();
      closeWebSocket(true);
    };
  }, [releaseMediaAndAudioGraph, closeWebSocket]);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  return {
    status,
    isSupported,
    liveTranscript,
    audioLevel,
    errorMessage,
    startListening,
    stopListening,
    cancelListening,
    clearError,
  };
}
