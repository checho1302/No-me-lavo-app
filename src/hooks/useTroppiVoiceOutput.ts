import { useCallback, useEffect, useRef, useState } from 'react';
import { buildTroppiSpokenScript } from '../utils/troppiSpeechScript';

export type TroppiPlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused';

export interface SpeakTroppiOptions {
  isLegal?: boolean;
  citations?: Array<{ normCitation: string; articleNumber?: string }>;
}

interface UseTroppiVoiceOutputOptions {
  /** Automatically stops playback whenever the Troppi chat modal closes. */
  isOpen: boolean;
}

export interface UseTroppiVoiceOutputReturn {
  activeMessageId: string | null;
  playbackStatus: TroppiPlaybackStatus;
  playedMessageIds: ReadonlySet<string>;
  playbackError: string | null;
  speakMessage: (messageId: string, text: string, options?: SpeakTroppiOptions) => Promise<void>;
  pausePlayback: () => void;
  resumePlayback: () => void;
  stopPlayback: () => void;
  replayMessage: (messageId: string, text: string, options?: SpeakTroppiOptions) => Promise<void>;
  clearPlaybackError: () => void;
}

const MAX_CLIENT_AUDIO_CACHE = 25;

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

function selectBestColombianBrowserVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const priorities = [
    (v: SpeechSynthesisVoice) => /^es-co$/i.test(v.lang),
    (v: SpeechSynthesisVoice) => /^es-(419|us|mx|pe|ec|ve|cl|ar)$/i.test(v.lang),
    (v: SpeechSynthesisVoice) => /^es/i.test(v.lang),
  ];

  for (const matcher of priorities) {
    const match = voices.find(matcher);
    if (match) return match;
  }
  return null;
}

/**
 * Manages AI spoken responses for Troppi (`gemini-3.8-flash-lite-tts` in Colombian Spanish)
 * with local audio caching, play/pause/resume/stop/replay controls, and automatic
 * browser speechSynthesis fallback when server TTS is temporarily unreachable.
 */
export function useTroppiVoiceOutput({
  isOpen,
}: UseTroppiVoiceOutputOptions): UseTroppiVoiceOutputReturn {
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [playbackStatus, setPlaybackStatus] = useState<TroppiPlaybackStatus>('idle');
  const [playedMessageIds, setPlayedMessageIds] = useState<Set<string>>(() => new Set());
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const usingBrowserFallbackRef = useRef(false);
  const audioUrlCacheRef = useRef<Map<string, string>>(new Map());

  const markPlayed = useCallback((messageId: string) => {
    setPlayedMessageIds((prev) => {
      if (prev.has(messageId)) return prev;
      const next = new Set(prev);
      next.add(messageId);
      return next;
    });
  }, []);

  const stopPlayback = useCallback(() => {
    requestSeqRef.current += 1;

    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      abortControllerRef.current = null;
    }

    if (audioElRef.current) {
      const el = audioElRef.current;
      audioElRef.current = null;
      try {
        el.onended = null;
        el.onerror = null;
        el.onpause = null;
        el.onplay = null;
        el.pause();
        el.currentTime = 0;
      } catch {
        // Ignore media stop errors
      }
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }

    usingBrowserFallbackRef.current = false;
    setPlaybackStatus('idle');
    setActiveMessageId(null);
  }, []);

  const playBlobUrl = useCallback(
    async (messageId: string, blobUrl: string, seq: number): Promise<void> => {
      const audio = new Audio(blobUrl);
      audio.preload = 'auto';
      audioElRef.current = audio;
      usingBrowserFallbackRef.current = false;

      audio.onplay = () => {
        if (requestSeqRef.current !== seq) return;
        setActiveMessageId(messageId);
        setPlaybackStatus('playing');
        markPlayed(messageId);
      };

      audio.onpause = () => {
        if (requestSeqRef.current !== seq) return;
        if (!audio.ended && audio.currentTime > 0 && audio.currentTime < (audio.duration || Infinity)) {
          setPlaybackStatus('paused');
        }
      };

      audio.onended = () => {
        if (requestSeqRef.current !== seq) return;
        audioElRef.current = null;
        setPlaybackStatus('idle');
        setActiveMessageId(null);
      };

      audio.onerror = () => {
        if (requestSeqRef.current !== seq) return;
        audioElRef.current = null;
        setPlaybackStatus('idle');
        setActiveMessageId(null);
        setPlaybackError('No fue posible reproducir el audio en tu dispositivo.');
      };

      try {
        await audio.play();
      } catch (err) {
        if (requestSeqRef.current !== seq) return;
        const errName =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name?: unknown }).name || '')
            : '';
        audioElRef.current = null;
        setPlaybackStatus('idle');
        setActiveMessageId(null);
        if (errName === 'NotAllowedError') {
          setPlaybackError(
            'Tu navegador pausó la reproducción automática. Toca "Escuchar" para oír la respuesta.'
          );
        } else {
          setPlaybackError('No se pudo iniciar la reproducción de audio.');
        }
      }
    },
    [markPlayed]
  );

  const playBrowserSpeechFallback = useCallback(
    (
      messageId: string,
      writtenText: string,
      options: SpeakTroppiOptions | undefined,
      seq: number
    ): boolean => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return false;
      }
      const spokenScript = buildTroppiSpokenScript(writtenText, {
        isLegal: options?.isLegal,
        citations: options?.citations,
      });
      if (!spokenScript) return false;

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(spokenScript);
        const voice = selectBestColombianBrowserVoice();
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang;
        } else {
          utterance.lang = 'es-CO';
        }
        utterance.rate = 1.02;
        utterance.pitch = 1.03;

        usingBrowserFallbackRef.current = true;
        utterance.onstart = () => {
          if (requestSeqRef.current !== seq) return;
          setActiveMessageId(messageId);
          setPlaybackStatus('playing');
          markPlayed(messageId);
        };
        utterance.onend = () => {
          if (requestSeqRef.current !== seq) return;
          usingBrowserFallbackRef.current = false;
          setPlaybackStatus('idle');
          setActiveMessageId(null);
        };
        utterance.onerror = () => {
          if (requestSeqRef.current !== seq) return;
          usingBrowserFallbackRef.current = false;
          setPlaybackStatus('idle');
          setActiveMessageId(null);
        };

        window.speechSynthesis.speak(utterance);
        return true;
      } catch {
        usingBrowserFallbackRef.current = false;
        return false;
      }
    },
    [markPlayed]
  );

  const speakMessage = useCallback(
    async (messageId: string, text: string, options?: SpeakTroppiOptions) => {
      const trimmed = String(text || '').trim();
      if (!trimmed) return;

      stopPlayback();
      const seq = requestSeqRef.current;
      setPlaybackError(null);
      setActiveMessageId(messageId);
      setPlaybackStatus('loading');

      const cacheKey = `${messageId}:${trimmed.length}:${trimmed.slice(0, 64)}`;
      const cachedUrl = audioUrlCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        await playBlobUrl(messageId, cachedUrl, seq);
        return;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 20_000);

      try {
        const resp = await fetch('/api/v1/troppi/voice/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: trimmed,
            isLegal: Boolean(options?.isLegal),
            citations: options?.citations,
          }),
          signal: controller.signal,
        });

        const data = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          audioBase64?: string;
          mimeType?: string;
          error?: string;
        } | null;

        if (requestSeqRef.current !== seq) return;

        if (!resp.ok || !data?.ok || !data.audioBase64) {
          throw new Error(data?.error || 'TTS unavailable');
        }

        const blobUrl = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');

        if (audioUrlCacheRef.current.size >= MAX_CLIENT_AUDIO_CACHE) {
          const oldestEntry = audioUrlCacheRef.current.entries().next().value;
          if (oldestEntry) {
            URL.revokeObjectURL(oldestEntry[1]);
            audioUrlCacheRef.current.delete(oldestEntry[0]);
          }
        }
        audioUrlCacheRef.current.set(cacheKey, blobUrl);

        await playBlobUrl(messageId, blobUrl, seq);
      } catch {
        if (requestSeqRef.current !== seq) return;
        const fallbackStarted = playBrowserSpeechFallback(messageId, trimmed, options, seq);
        if (!fallbackStarted) {
          setPlaybackStatus('idle');
          setActiveMessageId(null);
          setPlaybackError('No fue posible reproducir la respuesta hablada en este momento.');
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [stopPlayback, playBlobUrl, playBrowserSpeechFallback]
  );

  const pausePlayback = useCallback(() => {
    if (audioElRef.current && !audioElRef.current.paused) {
      audioElRef.current.pause();
      setPlaybackStatus('paused');
      return;
    }
    if (
      usingBrowserFallbackRef.current &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      try {
        window.speechSynthesis.pause();
        setPlaybackStatus('paused');
      } catch {
        // Ignore
      }
    }
  }, []);

  const resumePlayback = useCallback(() => {
    if (audioElRef.current && audioElRef.current.paused) {
      void audioElRef.current
        .play()
        .then(() => setPlaybackStatus('playing'))
        .catch(() => {
          setPlaybackError('Toca nuevamente para continuar el audio.');
        });
      return;
    }
    if (
      usingBrowserFallbackRef.current &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      try {
        window.speechSynthesis.resume();
        setPlaybackStatus('playing');
      } catch {
        // Ignore
      }
    }
  }, []);

  const replayMessage = useCallback(
    async (messageId: string, text: string, options?: SpeakTroppiOptions) => {
      if (activeMessageId === messageId && audioElRef.current) {
        try {
          audioElRef.current.currentTime = 0;
          await audioElRef.current.play();
          setPlaybackStatus('playing');
          return;
        } catch {
          // Fall through to full speakMessage
        }
      }
      await speakMessage(messageId, text, options);
    },
    [activeMessageId, speakMessage]
  );

  // Stop audio immediately when modal closes
  useEffect(() => {
    if (!isOpen) {
      stopPlayback();
    }
  }, [isOpen, stopPlayback]);

  // Cleanup audio and revoke object URLs on unmount
  useEffect(() => {
    return () => {
      stopPlayback();
      for (const url of audioUrlCacheRef.current.values()) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore
        }
      }
      audioUrlCacheRef.current.clear();
    };
  }, [stopPlayback]);

  const clearPlaybackError = useCallback(() => {
    setPlaybackError(null);
  }, []);

  return {
    activeMessageId,
    playbackStatus,
    playedMessageIds,
    playbackError,
    speakMessage,
    pausePlayback,
    resumePlayback,
    stopPlayback,
    replayMessage,
    clearPlaybackError,
  };
}
