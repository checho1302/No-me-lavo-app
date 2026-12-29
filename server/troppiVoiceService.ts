import crypto from 'node:crypto';
import type http from 'node:http';
import type { Duplex } from 'node:stream';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';
import { buildTroppiSpokenScript } from '../src/utils/troppiSpeechScript.ts';

export const TROPPI_VOICE_LIVE_WS_PATH = '/api/v1/troppi/voice/live';
export const TROPPI_VOICE_LIVE_MODEL = 'gemini-3.5-transcribe-live';
export const TROPPI_VOICE_BATCH_MODEL = 'gemini-3.5-transcribe';
export const TROPPI_VOICE_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
export const TROPPI_TTS_DEFAULT_VOICE = 'Zephyr';

const TROPPI_COLOMBIAN_VOICE_STYLE =
  'Speak in natural, warm, friendly, articulate Colombian Spanish (es-CO). Sound helpful, clear, and conversational with natural phrasing and pacing.';
const TROPPI_SERIOUS_LEGAL_VOICE_STYLE =
  'Speak in clear, calm, respectful, and professional Colombian Spanish (es-CO), suitable for legal traffic guidance or road safety assistance.';

const MAX_TTS_INPUT_CHARS = 1800;
const MAX_TTS_CACHE_ENTRIES = 60;
const TTS_CACHE_TTL_MS = 15 * 60_000;

const MAX_AUDIO_BYTES = 6 * 1024 * 1024; // 6 MB decoded audio limit
const MIN_AUDIO_BYTES = 100;
const MAX_WS_AUDIO_CHUNK_BASE64_LEN = 131_072; // ~96 KB raw PCM per frame
const MAX_WS_SESSION_MS = 60_000; // Hard cap: 60s per voice question
const WS_IDLE_TIMEOUT_MS = 18_000; // Close idle connections automatically
const MAX_PENDING_AUDIO_CHUNKS = 25;

/**
 * Curated Colombian Spanish vehicular, legal, and regional mobility vocabulary
 * used to bias Gemini Live ASR and batch transcription for Colombian accents.
 */
export const COLOMBIAN_VOICE_VOCABULARY: string[] = [
  'Troppi',
  'Troppa',
  'SOAT',
  'tecnomecánica',
  'revisión técnico mecánica',
  'RUNT',
  'SIMIT',
  'Pico y Placa',
  'comparendo',
  'comparendos',
  'fotomulta',
  'fotomultas',
  'fotodetección',
  'inmovilización',
  'impugnar',
  'impugnación',
  'curso pedagógico',
  'alcoholemia',
  'avalúo comercial',
  'seguro todo riesgo',
  'derecho de petición',
  'Ley 769',
  'Código Nacional de Tránsito',
  'Secretaría de Movilidad',
  'patios',
  'grúa',
  'licencia de conducción',
  'pase',
  'traspaso',
  'embargo',
  'Bogotá',
  'Medellín',
  'Cali',
  'Barranquilla',
  'Cartagena',
  'Bucaramanga',
  'Pereira',
  'Manizales',
  'Ibagué',
  'Villavicencio',
  'CDA',
  'SAST',
  'SMLDV',
];

const ALLOWED_AUDIO_MIME_MAP: Record<string, string> = {
  'audio/webm': 'audio/webm',
  'audio/ogg': 'audio/ogg',
  'audio/wav': 'audio/wav',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/mp4': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/x-m4a': 'audio/mp4',
  'audio/mpeg': 'audio/mp3',
  'audio/mp3': 'audio/mp3',
};

let sharedVoiceAiClient: GoogleGenAI | null = null;
let sharedVoiceAiKey = '';

function getVoiceAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!sharedVoiceAiClient || sharedVoiceAiKey !== apiKey) {
    sharedVoiceAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    sharedVoiceAiKey = apiKey;
  }
  return sharedVoiceAiClient;
}

export interface AudioValidationResult {
  ok: true;
  normalizedMime: string;
  buffer: Buffer;
  base64: string;
}

export interface AudioValidationError {
  ok: false;
  status: number;
  error: string;
}

function matchesAudioMagicBytes(buffer: Buffer, normalizedMime: string): boolean {
  if (buffer.length < 12) return false;
  switch (normalizedMime) {
    case 'audio/webm':
      // EBML header: 1A 45 DF A3
      return (
        buffer[0] === 0x1a &&
        buffer[1] === 0x45 &&
        buffer[2] === 0xdf &&
        buffer[3] === 0xa3
      );
    case 'audio/ogg':
      // "OggS"
      return buffer.subarray(0, 4).toString('ascii') === 'OggS';
    case 'audio/wav':
      // "RIFF" .... "WAVE"
      return (
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WAVE'
      );
    case 'audio/mp4':
      // ISO Base Media File Format: "ftyp" at offset 4
      return buffer.subarray(4, 8).toString('ascii') === 'ftyp';
    case 'audio/mp3': {
      // ID3 tag or MPEG audio frame sync (11 set bits)
      const isId3 = buffer.subarray(0, 3).toString('ascii') === 'ID3';
      const isMpegSync = buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;
      return isId3 || isMpegSync;
    }
    default:
      return false;
  }
}

export function validateColombianAudioPayload(
  rawAudioBase64: unknown,
  rawMimeType: unknown
): AudioValidationResult | AudioValidationError {
  if (typeof rawMimeType !== 'string' || !rawMimeType.trim()) {
    return { ok: false, status: 400, error: 'Tipo de archivo de audio requerido.' };
  }

  const baseMime = rawMimeType.split(';')[0].trim().toLowerCase();
  const normalizedMime = ALLOWED_AUDIO_MIME_MAP[baseMime];
  if (!normalizedMime) {
    return {
      ok: false,
      status: 400,
      error: 'Formato de audio no compatible. Usa WebM, OGG, WAV, MP4 o MP3.',
    };
  }

  if (typeof rawAudioBase64 !== 'string' || !rawAudioBase64.trim()) {
    return { ok: false, status: 400, error: 'No se recibió audio para transcribir.' };
  }

  const cleaned = rawAudioBase64
    .replace(/^data:audio\/[a-z0-9.+-]+(?:;[^,]+)?;base64,/i, '')
    .replace(/\s+/g, '');

  if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
    return { ok: false, status: 400, error: 'El audio enviado tiene un formato inválido.' };
  }

  const estimatedBytes = Math.floor((cleaned.length * 3) / 4);
  if (estimatedBytes > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'La grabación excede el tamaño máximo permitido (6 MB).',
    };
  }

  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.length < MIN_AUDIO_BYTES) {
    return {
      ok: false,
      status: 400,
      error: 'La grabación es demasiado corta. Habla un poco más cerca del micrófono.',
    };
  }
  if (buffer.length > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'La grabación excede el tamaño máximo permitido (6 MB).',
    };
  }

  if (!matchesAudioMagicBytes(buffer, normalizedMime)) {
    return {
      ok: false,
      status: 400,
      error: 'El contenido del audio no coincide con el formato declarado.',
    };
  }

  return {
    ok: true,
    normalizedMime,
    buffer,
    base64: cleaned,
  };
}

/**
 * Gently normalizes Colombian Spanish transit and vehicle vocabulary without altering
 * natural phrasing or regional expressions.
 */
export function normalizeColombianVoiceTranscript(raw: string): string {
  let text = String(raw || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip accidental surrounding quotes returned by batch transcription models
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith('«') && text.endsWith('»'))
  ) {
    text = text.slice(1, -1).trim();
  }

  // Strip accidental leading label like "Transcripción:"
  text = text.replace(/^transcripci[oó]n\s*:\s*/i, '').trim();

  if (!text) return '';

  const replacements: Array<[RegExp, string]> = [
    [/\b(?:soat|suat|zoat|soad)\b/gi, 'SOAT'],
    [/\b(?:runt|r\.u\.n\.t\.?)\b/gi, 'RUNT'],
    [/\b(?:simit|cimit|s\.i\.m\.i\.t\.?)\b/gi, 'SIMIT'],
    [/\btecno\s*mec[aá]nica\b/gi, 'tecnomecánica'],
    [/\bt[eé]cnico\s*mec[aá]nica\b/gi, 'técnico-mecánica'],
    [/\bfoto\s+multa(s?)\b/gi, 'fotomulta$1'],
    [/\bfoto\s+detecci[oó]n\b/gi, 'fotodetección'],
    [/\bpiko\s+y\s+plaka\b/gi, 'pico y placa'],
    [/\b(?:tropi|tr[oó]pi|troppy)\b/gi, 'Troppi'],
    [/\bley\s+siete\s+sesenta\s+y\s+nueve\b/gi, 'Ley 769'],
    [/\bavaluo\b/gi, 'avalúo'],
  ];

  for (const [pattern, replacement] of replacements) {
    text = text.replace(pattern, replacement);
  }

  return text.replace(/\s+/g, ' ').trim();
}

export interface BatchVoiceTranscriptionResult {
  ok: true;
  transcript: string;
  language: 'es-CO';
  provider: string;
}

export interface BatchVoiceTranscriptionError {
  ok: false;
  status: number;
  error: string;
}

export async function transcribeColombianAudio(
  rawAudioBase64: unknown,
  rawMimeType: unknown
): Promise<BatchVoiceTranscriptionResult | BatchVoiceTranscriptionError> {
  const validated = validateColombianAudioPayload(rawAudioBase64, rawMimeType);
  if (!validated.ok) {
    return validated;
  }

  const ai = getVoiceAiClient();
  if (!ai) {
    return {
      ok: false,
      status: 503,
      error: 'El servicio de reconocimiento de voz no está disponible en este momento.',
    };
  }

  try {
    const interaction = (await ai.interactions.create({
      model: TROPPI_VOICE_BATCH_MODEL,
      input: [
        {
          type: 'audio',
          data: validated.base64,
          mime_type: validated.normalizedMime as
            | 'audio/mp3'
            | 'audio/wav'
            | 'audio/webm'
            | 'audio/ogg'
            | 'audio/mp4',
        },
        {
          type: 'text',
          text:
            'Transcribe exactamente lo que dice el usuario en español de Colombia (es-CO). ' +
            'Reconoce acentos regionales colombianos (bogotano, paisa, caleño, costeño, santandereano, pastuso, opita, llanero) ' +
            'y términos de movilidad y tránsito en Colombia (SOAT, tecnomecánica, RUNT, SIMIT, Pico y Placa, comparendo, fotomulta, Troppi, Troppa, Ley 769, inmovilización, impugnar, derecho de petición). ' +
            'Devuelve únicamente el texto transcrito limpio, sin comillas ni explicaciones. Si solo hay ruido o silencio, devuelve una cadena vacía.',
        },
      ],
      store: false,
    })) as {
      output_text?: string;
      outputs?: Array<{ type?: string; text?: string }>;
    };

    let rawText = typeof interaction?.output_text === 'string' ? interaction.output_text : '';
    if (!rawText && Array.isArray(interaction?.outputs)) {
      rawText = interaction.outputs
        .filter((item) => item?.type === 'text' && typeof item.text === 'string')
        .map((item) => item.text as string)
        .join(' ');
    }

    const transcript = normalizeColombianVoiceTranscript(rawText);
    return {
      ok: true,
      transcript,
      language: 'es-CO',
      provider: TROPPI_VOICE_BATCH_MODEL,
    };
  } catch (err) {
    console.error('[TroppiVoice] Batch transcription error:', err);
    return {
      ok: false,
      status: 502,
      error: 'No fue posible transcribir el audio en este momento. Intenta nuevamente.',
    };
  }
}

export type TroppiConversationTone = 'colombian_friendly' | 'serious_legal_emergency';

export interface TroppiSpeechSynthesisResult {
  ok: true;
  audioBase64: string;
  mimeType: 'audio/wav' | 'audio/mpeg';
  provider: typeof TROPPI_VOICE_TTS_MODEL;
  voice: string;
  language: string;
  spokenText: string;
  tone: TroppiConversationTone;
  authorizedVoiceActive: boolean;
  cached: boolean;
}

export interface TroppiSpeechSynthesisError {
  ok: false;
  status: number;
  code?: 'invalid_input' | 'tts_unavailable' | 'tts_upstream_error';
  error: string;
}

interface TtsCacheEntry {
  audioBase64: string;
  mimeType: 'audio/wav' | 'audio/mpeg';
  provider: typeof TROPPI_VOICE_TTS_MODEL;
  voice: string;
  language: string;
  spokenText: string;
  tone: TroppiConversationTone;
  authorizedVoiceActive: boolean;
  expiresAt: number;
}

const ttsAudioCache = new Map<string, TtsCacheEntry>();

function readTtsCache(key: string): TtsCacheEntry | null {
  const entry = ttsAudioCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    ttsAudioCache.delete(key);
    return null;
  }
  return entry;
}

function writeTtsCache(key: string, entry: TtsCacheEntry): void {
  if (ttsAudioCache.size >= MAX_TTS_CACHE_ENTRIES) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(key, entry);
}

export interface SynthesizeTroppiSpeechParams {
  text: unknown;
  isLegal?: unknown;
  citations?: unknown;
}

/**
 * Detects whether Troppi should speak in its warm Colombian paisa conversational tone
 * or automatically shift to a serious, calm, professional tone for legal norms,
 * comparendos, immobilizations, accidents, or road emergencies.
 */
export function detectTroppiConversationTone(
  text: string,
  isLegal?: boolean
): TroppiConversationTone {
  if (isLegal === true) return 'serious_legal_emergency';
  const normalized = String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const seriousPattern =
    /\b(ley\s*769|codigo\s+nacional\s+de\s+transito|articulo\s+\d+|comparendo|impugna\w*|inmoviliza\w*|derecho\s+de\s+peticion|tutela|embargo|accidente|choque|siniestro|emergencia|ambulancia|herid[oa]s?|lesionad[oa]s?|policia|fiscalia|robo|hurto|alcoholemia|patios|linea\s+123|urgencia)\b/i;
  return seriousPattern.test(normalized) ? 'serious_legal_emergency' : 'colombian_friendly';
}

function sanitizeCitations(
  rawCitations: unknown
): Array<{ normCitation: string; articleNumber?: string }> {
  const sanitizedCitations: Array<{ normCitation: string; articleNumber?: string }> = [];
  if (Array.isArray(rawCitations)) {
    for (const item of rawCitations.slice(0, 6)) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as { normCitation?: unknown }).normCitation === 'string'
      ) {
        const normCitation = String((item as { normCitation: string }).normCitation)
          .trim()
          .slice(0, 120);
        const articleNumber =
          typeof (item as { articleNumber?: unknown }).articleNumber === 'string'
            ? String((item as { articleNumber: string }).articleNumber).trim().slice(0, 32)
            : undefined;
        if (normCitation) {
          sanitizedCitations.push({ normCitation, articleNumber });
        }
      }
    }
  }
  return sanitizedCitations;
}

/**
 * Splits streaming assistant text into complete speakable sentences while preserving
 * any unfinished trailing fragment for the next chunk. Reduces first-audio latency.
 */
export function extractSpeakableSentences(buffer: string): {
  readySentences: string[];
  remainder: string;
} {
  const readySentences: string[] = [];
  let working = buffer;
  const abbrevTailRegex = /\b(?:art|no|nro|dr|dra|sr|sra|inc|ej|p[aá]g|n[uú]m|mod|etc)\.$/i;

  let searchFrom = 0;
  while (searchFrom < working.length) {
    const slice = working.slice(searchFrom);
    const match = slice.match(/[.!?…\n]+(?:\s+|$)/);
    if (!match || match.index === undefined) break;

    const endOfPunct = searchFrom + match.index + match[0].trimEnd().length;
    const endOfMatch = searchFrom + match.index + match[0].length;
    const candidate = working.slice(0, endOfPunct).trim();

    if (candidate.length < 12 || abbrevTailRegex.test(candidate)) {
      searchFrom = endOfMatch;
      continue;
    }

    readySentences.push(candidate);
    working = working.slice(endOfMatch);
    searchFrom = 0;
  }

  return { readySentences, remainder: working };
}

/**
 * Synthesizes Troppi spoken responses in Colombian Spanish using Gemini 3.8 Flash Lite TTS
 * (`gemini-3.8-flash-lite-tts`, voice `Zephyr`) with in-memory WAV caching.
 */
export async function synthesizeTroppiSpeech(
  params: SynthesizeTroppiSpeechParams
): Promise<TroppiSpeechSynthesisResult | TroppiSpeechSynthesisError> {
  if (typeof params.text !== 'string') {
    return {
      ok: false,
      status: 400,
      code: 'invalid_input',
      error: 'Se requiere el texto de la respuesta para generar audio.',
    };
  }

  const cleanedRaw = params.text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();

  if (cleanedRaw.length < 2) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_input',
      error: 'El texto para reproducir está vacío.',
    };
  }
  if (cleanedRaw.length > MAX_TTS_INPUT_CHARS) {
    // Trimmed safely inside buildTroppiSpokenScript
  }

  const isLegal = params.isLegal === true;
  const sanitizedCitations = sanitizeCitations(params.citations);

  const spokenText = buildTroppiSpokenScript(cleanedRaw.slice(0, 6000), {
    isLegal,
    citations: sanitizedCitations,
    maxChars: 920,
  });

  if (!spokenText) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_input',
      error: 'No hay contenido hablado disponible para esta respuesta.',
    };
  }

  const tone = detectTroppiConversationTone(cleanedRaw, isLegal);
  const voiceStyle =
    tone === 'serious_legal_emergency'
      ? TROPPI_SERIOUS_LEGAL_VOICE_STYLE
      : TROPPI_COLOMBIAN_VOICE_STYLE;

  const cacheKey = crypto
    .createHash('sha256')
    .update(`${TROPPI_VOICE_TTS_MODEL}|${TROPPI_TTS_DEFAULT_VOICE}|${tone}|${spokenText}`)
    .digest('hex');

  const cached = readTtsCache(cacheKey);
  if (cached) {
    return {
      ok: true,
      audioBase64: cached.audioBase64,
      mimeType: cached.mimeType,
      provider: cached.provider,
      voice: cached.voice,
      language: cached.language,
      spokenText: cached.spokenText,
      tone: cached.tone,
      authorizedVoiceActive: cached.authorizedVoiceActive,
      cached: true,
    };
  }

  const ai = getVoiceAiClient();
  if (!ai) {
    return {
      ok: false,
      status: 503,
      code: 'tts_unavailable',
      error: 'El servicio de voz de Troppi no está configurado en el servidor.',
    };
  }

  try {
    const interaction = await ai.interactions.create({
      model: TROPPI_VOICE_TTS_MODEL,
      input: [
        {
          type: 'text',
          text: spokenText,
          annotations: [
            {
              type: 'speech_metadata',
              style: voiceStyle,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'es-CO',
            voice: TROPPI_TTS_DEFAULT_VOICE,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      return {
        ok: false,
        status: 502,
        code: 'tts_upstream_error',
        error: 'No se recibió audio desde el servicio de voz.',
      };
    }

    const mimeType = audio.mime_type === 'audio/mpeg' ? 'audio/mpeg' : 'audio/wav';
    writeTtsCache(cacheKey, {
      audioBase64: audio.data,
      mimeType,
      provider: TROPPI_VOICE_TTS_MODEL,
      voice: TROPPI_TTS_DEFAULT_VOICE,
      language: 'es-CO',
      spokenText,
      tone,
      authorizedVoiceActive: false,
      expiresAt: Date.now() + TTS_CACHE_TTL_MS,
    });

    return {
      ok: true,
      audioBase64: audio.data,
      mimeType,
      provider: TROPPI_VOICE_TTS_MODEL,
      voice: TROPPI_TTS_DEFAULT_VOICE,
      language: 'es-CO',
      spokenText,
      tone,
      authorizedVoiceActive: false,
      cached: false,
    };
  } catch (err) {
    console.error('[TroppiVoice] Gemini TTS synthesis error:', err);
    return {
      ok: false,
      status: 502,
      code: 'tts_upstream_error',
      error: 'No fue posible sintetizar el audio en este momento.',
    };
  }
}

interface AttachVoiceWebSocketOptions {
  isOriginAllowed: (req: http.IncomingMessage) => boolean;
  checkRateLimit: (key: string, limit: number, windowMs: number) => boolean;
}

interface ClientVoiceWsMessage {
  type?: 'audio' | 'end_stream' | 'cancel' | 'ping';
  data?: string;
}

function safeSendWs(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Socket closed concurrently
    }
  }
}

/**
 * Attaches the real-time Gemini Live API transcription WebSocket bridge
 * (`gemini-3.5-transcribe-live`) on `/api/v1/troppi/voice/live` without
 * interfering with Vite HMR or other HTTP upgrade listeners.
 */
export function attachTroppiVoiceWebSocket(
  httpServer: http.Server,
  options: AttachVoiceWebSocketOptions
): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 256 * 1024,
  });

  httpServer.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    let pathname = '';
    try {
      const parsed = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      pathname = parsed.pathname;
    } catch {
      return;
    }

    if (pathname !== TROPPI_VOICE_LIVE_WS_PATH) {
      // Leave other upgrade paths (e.g. Vite dev HMR) completely untouched
      return;
    }

    if (!options.isOriginAllowed(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const forwardedFor = req.headers['x-forwarded-for'];
    const clientIp =
      (typeof forwardedFor === 'string' ? forwardedFor.split(',')[0].trim() : '') ||
      req.socket.remoteAddress ||
      'unknown';

    if (!options.checkRateLimit(`troppi_voice_ws:${clientIp}`, 24, 60_000)) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      wss.emit('connection', clientWs, req);
    });
  });

  wss.on('connection', (clientWs: WebSocket) => {
    const ai = getVoiceAiClient();
    if (!ai) {
      safeSendWs(clientWs, {
        type: 'error',
        code: 'voice_unavailable',
        message: 'El servicio de voz en vivo no está configurado temporalmente.',
      });
      clientWs.close(1011, 'voice_unavailable');
      return;
    }

    let closed = false;
    let cancelled = false;
    let endedByClient = false;
    let finalSegments: string[] = [];
    let lastInterim = '';
    const pendingChunks: string[] = [];
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let endFlushTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearTimeout(maxSessionTimer);
      clearTimeout(idleTimer);
      if (endFlushTimer) clearTimeout(endFlushTimer);
      pendingChunks.length = 0;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Session already closed
        }
        liveSession = null;
      }
      if (
        clientWs.readyState === WebSocket.OPEN ||
        clientWs.readyState === WebSocket.CONNECTING
      ) {
        try {
          clientWs.close(1000, 'session_complete');
        } catch {
          // Ignore close errors
        }
      }
    };

    const buildMergedTranscript = (): string => {
      const parts = [...finalSegments];
      if (lastInterim.trim()) {
        const lastFinal = parts[parts.length - 1] || '';
        if (!lastFinal.toLowerCase().endsWith(lastInterim.trim().toLowerCase())) {
          parts.push(lastInterim.trim());
        }
      }
      return normalizeColombianVoiceTranscript(parts.join(' '));
    };

    const resetIdleTimer = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (closed) return;
        safeSendWs(clientWs, {
          type: 'done',
          reason: 'idle_timeout',
          transcript: buildMergedTranscript(),
        });
        cleanup();
      }, WS_IDLE_TIMEOUT_MS);
    };

    const maxSessionTimer = setTimeout(() => {
      if (closed) return;
      safeSendWs(clientWs, {
        type: 'done',
        reason: 'max_duration',
        transcript: buildMergedTranscript(),
      });
      cleanup();
    }, MAX_WS_SESSION_MS);

    let idleTimer = setTimeout(() => {
      if (closed) return;
      safeSendWs(clientWs, {
        type: 'done',
        reason: 'idle_timeout',
        transcript: buildMergedTranscript(),
      });
      cleanup();
    }, WS_IDLE_TIMEOUT_MS);

    const forwardAudioChunk = (base64Pcm: string) => {
      if (!liveSession || closed || cancelled) return;
      try {
        liveSession.sendRealtimeInput({
          audio: {
            data: base64Pcm,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      } catch (err) {
        console.error('[TroppiVoice] Failed forwarding audio chunk:', err);
      }
    };

    ai.live
      .connect({
        model: TROPPI_VOICE_LIVE_MODEL,
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes: ['es-CO', 'es'],
            customVocabulary: COLOMBIAN_VOICE_VOCABULARY,
          },
        },
        callbacks: {
          onopen: () => {
            if (closed) return;
            safeSendWs(clientWs, {
              type: 'ready',
              language: 'es-CO',
              model: TROPPI_VOICE_LIVE_MODEL,
            });
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed || cancelled) return;
            const content = message.serverContent;
            if (!content) return;

            if (content.interimInputTranscription?.text) {
              const interim = normalizeColombianVoiceTranscript(
                content.interimInputTranscription.text
              );
              if (interim) {
                lastInterim = interim;
                safeSendWs(clientWs, {
                  type: 'interim',
                  text: normalizeColombianVoiceTranscript(
                    [...finalSegments, interim].join(' ')
                  ),
                });
              }
            }

            if (content.inputTranscription?.text) {
              const segment = normalizeColombianVoiceTranscript(
                content.inputTranscription.text
              );
              if (segment) {
                finalSegments.push(segment);
                lastInterim = '';
                safeSendWs(clientWs, {
                  type: 'final_segment',
                  segment,
                  text: normalizeColombianVoiceTranscript(finalSegments.join(' ')),
                });
              }
            }

            if (endedByClient && content.turnComplete) {
              safeSendWs(clientWs, {
                type: 'done',
                reason: 'client_end',
                transcript: buildMergedTranscript(),
              });
              cleanup();
            }
          },
          onerror: (errEvent) => {
            if (closed || cancelled) return;
            console.error('[TroppiVoice] Live API session error:', errEvent);
            safeSendWs(clientWs, {
              type: 'error',
              code: 'live_upstream_error',
              message: 'Se interrumpió la conexión de voz en vivo. Usando respaldo automático.',
            });
            cleanup();
          },
          onclose: () => {
            if (closed || cancelled) return;
            if (endedByClient) {
              safeSendWs(clientWs, {
                type: 'done',
                reason: 'upstream_closed',
                transcript: buildMergedTranscript(),
              });
            }
            cleanup();
          },
        },
      })
      .then((session) => {
        if (closed || cancelled) {
          try {
            session.close();
          } catch {
            // Already closed
          }
          return;
        }
        liveSession = session;
        while (pendingChunks.length > 0) {
          const chunk = pendingChunks.shift();
          if (chunk) forwardAudioChunk(chunk);
        }
        if (endedByClient) {
          try {
            session.sendRealtimeInput({ audioStreamEnd: true });
          } catch {
            // Ignore if already ended
          }
        }
      })
      .catch((err) => {
        if (closed || cancelled) return;
        console.error('[TroppiVoice] Unable to open Gemini Live session:', err);
        safeSendWs(clientWs, {
          type: 'error',
          code: 'live_connect_failed',
          message: 'No se pudo iniciar la sesión de voz en tiempo real.',
        });
        cleanup();
      });

    clientWs.on('message', (raw) => {
      if (closed) return;
      let parsed: ClientVoiceWsMessage;
      try {
        parsed = JSON.parse(raw.toString('utf8')) as ClientVoiceWsMessage;
      } catch {
        return;
      }

      if (parsed.type === 'ping') {
        safeSendWs(clientWs, { type: 'pong' });
        return;
      }

      if (parsed.type === 'cancel') {
        cancelled = true;
        finalSegments = [];
        lastInterim = '';
        safeSendWs(clientWs, { type: 'cancelled' });
        cleanup();
        return;
      }

      if (parsed.type === 'end_stream') {
        endedByClient = true;
        if (liveSession) {
          try {
            liveSession.sendRealtimeInput({ audioStreamEnd: true });
          } catch {
            // Ignore
          }
        }
        // Guarantee timely completion even if upstream does not emit turnComplete
        endFlushTimer = setTimeout(() => {
          if (closed || cancelled) return;
          safeSendWs(clientWs, {
            type: 'done',
            reason: 'flush_complete',
            transcript: buildMergedTranscript(),
          });
          cleanup();
        }, 900);
        return;
      }

      if (
        parsed.type === 'audio' &&
        typeof parsed.data === 'string' &&
        parsed.data.length > 0 &&
        parsed.data.length <= MAX_WS_AUDIO_CHUNK_BASE64_LEN
      ) {
        resetIdleTimer();
        if (liveSession) {
          forwardAudioChunk(parsed.data);
        } else if (pendingChunks.length < MAX_PENDING_AUDIO_CHUNKS) {
          pendingChunks.push(parsed.data);
        }
      }
    });

    clientWs.on('close', () => {
      cleanup();
    });

    clientWs.on('error', () => {
      cleanup();
    });
  });

  return wss;
}
