import { createHash } from 'node:crypto';
import type {
  PlacApiCreditUsageMeta,
  PlacApiServiceId,
} from '../src/utils/placapiFullTypes.ts';

export const PLACAPI_BASE_URL = 'https://placapi.com/api';

/** Official PlacApi OpenAPI 3.1 Colombian document type enum. */
export const PLACAPI_OFFICIAL_DOC_TYPES = [
  'CC',
  'CE',
  'NIT',
  'PA',
  'TI',
  'CD',
  'PPT',
  'RC',
] as const;

export type PlacApiOfficialDocType = (typeof PLACAPI_OFFICIAL_DOC_TYPES)[number];

export function normalizePlacApiDocType(raw: unknown): PlacApiOfficialDocType | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  if (upper === 'PAS') return 'PA';
  if ((PLACAPI_OFFICIAL_DOC_TYPES as readonly string[]).includes(upper)) {
    return upper as PlacApiOfficialDocType;
  }
  return null;
}

export interface PlacApiServiceSpec {
  id: PlacApiServiceId;
  path: string;
  label: string;
  credits: number;
  cacheTtlMs: number;
  requiresPlate: boolean;
  requiresDocument: boolean;
  optionalDocument?: boolean;
  timeoutMs: number;
}

/**
 * Validated directly against https://placapi.com/openapi.json (base URL https://placapi.com/api).
 * Credit costs match official `x-credits` values.
 */
export const PLACAPI_OFFICIAL_SERVICES: Record<PlacApiServiceId, PlacApiServiceSpec> = {
  consulta_full: {
    id: 'consulta_full',
    path: '/consulta-full',
    label: 'Consulta Full (RUNT, SOAT, RTM, SIMIT, Impuestos, Fasecolda, Pico y Placa, Siniestros, Licencia)',
    credits: 3,
    cacheTtlMs: 24 * 60 * 60 * 1000,
    requiresPlate: true,
    requiresDocument: true,
    timeoutMs: 45_000,
  },
  consulta_runt: {
    id: 'consulta_runt',
    path: '/consulta',
    label: 'Consulta vehicular RUNT (ficha técnica, SOAT, RTM, trámites y limitaciones)',
    credits: 1,
    cacheTtlMs: 24 * 60 * 60 * 1000,
    requiresPlate: true,
    requiresDocument: true,
    timeoutMs: 30_000,
  },
  apto_traspaso: {
    id: 'apto_traspaso',
    path: '/apto-traspaso',
    label: 'Apto para traspaso (bloqueos, prendas y limitaciones)',
    credits: 1,
    cacheTtlMs: 24 * 60 * 60 * 1000,
    requiresPlate: true,
    requiresDocument: true,
    timeoutMs: 30_000,
  },
  multas: {
    id: 'multas',
    path: '/multas',
    label: 'Multas y comparendos SIMIT por placa',
    credits: 1,
    cacheTtlMs: 6 * 60 * 60 * 1000,
    requiresPlate: true,
    requiresDocument: false,
    optionalDocument: true,
    timeoutMs: 25_000,
  },
  comparendos: {
    id: 'comparendos',
    path: '/comparendos',
    label: 'Comparendos SIMIT por documento',
    credits: 1,
    cacheTtlMs: 6 * 60 * 60 * 1000,
    requiresPlate: false,
    requiresDocument: true,
    timeoutMs: 25_000,
  },
  impuestos: {
    id: 'impuestos',
    path: '/impuestos',
    label: 'Impuesto vehicular departamental',
    credits: 2,
    cacheTtlMs: 24 * 60 * 60 * 1000,
    requiresPlate: true,
    requiresDocument: true,
    timeoutMs: 30_000,
  },
  avaluo: {
    id: 'avaluo',
    path: '/avaluo',
    label: 'Avalúo comercial y ficha técnica FASECOLDA',
    credits: 1,
    cacheTtlMs: 24 * 60 * 60 * 1000,
    requiresPlate: true,
    requiresDocument: true,
    timeoutMs: 25_000,
  },
  perdida_total: {
    id: 'perdida_total',
    path: '/perdida-total',
    label: 'Siniestros y pérdida total en aseguradoras',
    credits: 2,
    cacheTtlMs: 24 * 60 * 60 * 1000,
    requiresPlate: true,
    requiresDocument: false,
    timeoutMs: 30_000,
  },
  reporte_hurto: {
    id: 'reporte_hurto',
    path: '/reporte-hurto',
    label: 'Reporte de hurto y procesos penales',
    credits: 1,
    cacheTtlMs: 24 * 60 * 60 * 1000,
    requiresPlate: true,
    requiresDocument: false,
    timeoutMs: 25_000,
  },
  garantias_rgm: {
    id: 'garantias_rgm',
    path: '/garantias-rgm',
    label: 'Prendas y garantías mobiliarias (RGM)',
    credits: 1,
    cacheTtlMs: 24 * 60 * 60 * 1000,
    requiresPlate: true,
    requiresDocument: false,
    timeoutMs: 25_000,
  },
  pico_y_placa: {
    id: 'pico_y_placa',
    path: '/pico-y-placa',
    label: 'Pico y placa por ciudad o GPS',
    credits: 1,
    cacheTtlMs: 2 * 60 * 60 * 1000,
    requiresPlate: false,
    requiresDocument: false,
    timeoutMs: 20_000,
  },
  licencia: {
    id: 'licencia',
    path: '/licencia',
    label: 'Licencias de conducción RUNT',
    credits: 1,
    cacheTtlMs: 24 * 60 * 60 * 1000,
    requiresPlate: false,
    requiresDocument: true,
    timeoutMs: 30_000,
  },
  suspension_licencia: {
    id: 'suspension_licencia',
    path: '/suspension-licencia',
    label: 'Suspensión o cancelación de licencia',
    credits: 1,
    cacheTtlMs: 12 * 60 * 60 * 1000,
    requiresPlate: false,
    requiresDocument: true,
    timeoutMs: 25_000,
  },
};

export function isPlacApiServiceId(value: unknown): value is PlacApiServiceId {
  return typeof value === 'string' && value in PLACAPI_OFFICIAL_SERVICES;
}

export function resolvePlacApiServiceUrl(baseEndpointUrl: string, serviceId: PlacApiServiceId): string {
  const spec = PLACAPI_OFFICIAL_SERVICES[serviceId];
  try {
    const parsed = new URL(baseEndpointUrl);
    const basePath = parsed.pathname.replace(/\/api(?:\/.*)?$/, '/api');
    parsed.pathname = `${basePath}${spec.path}`;
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return `${PLACAPI_BASE_URL}${spec.path}`;
  }
}

export interface ParsedPlacApiUpstreamError {
  httpStatus: number;
  category:
    | 'invalid_request'
    | 'auth_error'
    | 'credits_exhausted'
    | 'not_found'
    | 'rate_limited'
    | 'upstream_unavailable';
  code: string | null;
  message: string;
  charged: boolean;
  freeNoResultsLeft: number | null;
  fromCache: boolean;
  retryAfterSeconds: number | null;
  remainingCredits: number | null;
  retryable: boolean;
}

/**
 * Parses official PlacApi HTTP error contracts (400/401/402/403/404/422/429/5xx)
 * into clean user-safe Spanish messages and exact credit telemetry without ever leaking secrets.
 */
export function parsePlacApiUpstreamError(
  httpStatus: number,
  rawBody: unknown,
  retryAfterHeader?: string | null
): ParsedPlacApiUpstreamError {
  const body =
    rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : {};

  const code =
    typeof body.code === 'string' && body.code.trim()
      ? body.code.trim().slice(0, 64)
      : typeof body.error === 'string' && body.error.trim()
        ? body.error.trim().slice(0, 64)
        : null;
  const rawMessage =
    typeof body.message === 'string' && body.message.trim()
      ? body.message.trim().slice(0, 180)
      : '';
  const detailSuffix = rawMessage ? ` (${rawMessage})` : '';

  const fromCache = body.fromCache === true;
  const charged = body.charged === true;
  const freeNoResultsLeft =
    typeof body.freeNoResultsLeft === 'number' && Number.isFinite(body.freeNoResultsLeft)
      ? Math.max(0, Math.round(body.freeNoResultsLeft))
      : null;

  const saldo =
    typeof body.saldo === 'number' && Number.isFinite(body.saldo)
      ? Math.max(0, Math.round(body.saldo))
      : typeof body.restante === 'number' && Number.isFinite(body.restante)
        ? Math.max(0, Math.round(body.restante))
        : null;

  const parsedRetryAfter = retryAfterHeader ? Number(retryAfterHeader) : NaN;
  const retryAfterSeconds =
    Number.isFinite(parsedRetryAfter) && parsedRetryAfter > 0
      ? Math.min(300, Math.ceil(parsedRetryAfter))
      : null;

  if (httpStatus === 400 || httpStatus === 422) {
    return {
      httpStatus,
      category: 'invalid_request',
      code,
      message: `Parámetros inválidos en la consulta${detailSuffix}. Verifica placa, tipo y número de documento.`,
      charged: false,
      freeNoResultsLeft: null,
      fromCache: false,
      retryAfterSeconds: null,
      remainingCredits: null,
      retryable: false,
    };
  }

  if (httpStatus === 401 || httpStatus === 403) {
    return {
      httpStatus,
      category: 'auth_error',
      code,
      message: `La llave de PlacAPI fue rechazada (HTTP ${httpStatus})${detailSuffix}. Verifica PLACAPI_API_KEY en el servidor.`,
      charged: false,
      freeNoResultsLeft: null,
      fromCache: false,
      retryAfterSeconds: null,
      remainingCredits: null,
      retryable: false,
    };
  }

  if (httpStatus === 402) {
    const isKeyCap = code === 'key_limit_reached';
    const message = isKeyCap
      ? `Se alcanzó el tope de consumo configurado para la llave de PlacAPI${saldo !== null ? ` (restante: ${saldo} créditos)` : ''}. No se cobró la consulta.`
      : `Saldo de créditos insuficiente en PlacAPI${saldo !== null ? ` (saldo actual: ${saldo} créditos)` : ''}. No se cobró la consulta.`;
    return {
      httpStatus,
      category: 'credits_exhausted',
      code: code ?? 'no_credits',
      message,
      charged: false,
      freeNoResultsLeft: null,
      fromCache: false,
      retryAfterSeconds: null,
      remainingCredits: saldo,
      retryable: false,
    };
  }

  if (httpStatus === 404) {
    let message = `La fuente oficial no encontró registros para esta consulta${detailSuffix}.`;
    if (code === 'propietario_no_coincide') {
      message =
        'El documento ingresado no coincide con el propietario activo del vehículo en el RUNT. Verifica la cédula o NIT antes de reintentar.';
    } else if (code === 'vehiculo_no_registrado') {
      message =
        'La placa consultada no aparece registrada en la fuente oficial (RUNT). Verifica los caracteres de la placa.';
    } else if (code === 'consulta_sin_resultado') {
      message =
        'La fuente oficial respondió sin resultados registrados para los datos ingresados.';
    }
    return {
      httpStatus,
      category: 'not_found',
      code: code ?? 'consulta_sin_resultado',
      message,
      charged,
      freeNoResultsLeft,
      fromCache,
      retryAfterSeconds: null,
      remainingCredits: null,
      retryable: false,
    };
  }

  if (httpStatus === 429) {
    return {
      httpStatus,
      category: 'rate_limited',
      code: code ?? 'rate_limited',
      message: `Se alcanzó el límite de solicitudes en PlacAPI. Intenta nuevamente${retryAfterSeconds ? ` en ${retryAfterSeconds} segundos` : ' en unos instantes'}.`,
      charged: false,
      freeNoResultsLeft: null,
      fromCache: false,
      retryAfterSeconds: retryAfterSeconds ?? 15,
      remainingCredits: null,
      retryable: false,
    };
  }

  return {
    httpStatus,
    category: 'upstream_unavailable',
    code,
    message:
      httpStatus >= 500
        ? `La fuente oficial o PlacAPI presentó una indisponibilidad temporal (HTTP ${httpStatus}). No se descontaron créditos.`
        : `PlacAPI respondió con estado HTTP ${httpStatus}${detailSuffix}. No se inventan datos.`,
    charged: false,
    freeNoResultsLeft: null,
    fromCache: false,
    retryAfterSeconds: null,
    remainingCredits: null,
    retryable: httpStatus >= 500 && httpStatus <= 504,
  };
}

/**
 * Deterministic hashed cache key so raw owner document numbers are NEVER stored in memory keys or logs.
 */
export function buildPlacApiCacheKey(parts: {
  callerId: string;
  serviceId: PlacApiServiceId;
  plate?: string;
  docType?: string;
  docNumber?: string;
  extra?: string;
}): string {
  const hashInput = [
    parts.callerId.trim(),
    parts.serviceId,
    (parts.plate ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(),
    (parts.docType ?? '').trim().toUpperCase(),
    (parts.docNumber ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(),
    (parts.extra ?? '').trim().toLowerCase(),
  ].join('|');
  return createHash('sha256').update(hashInput).digest('hex');
}

interface CacheRecord<T> {
  value: T;
  expiresAt: number;
  negative: boolean;
}

interface DailyCreditCounter {
  dayKey: string;
  used: number;
}

interface RateBucket {
  timestamps: number[];
}

export interface PlacApiGuardrailsConfig {
  maxRequestsPerMinutePerCaller?: number;
  dailyCreditLimitPerCaller?: number;
  globalDailyCreditLimit?: number;
  maxCacheEntries?: number;
}

function getUtcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * Backend governance engine for PlacApi:
 * - Per-caller rolling 60s rate limit
 * - Per-caller and global daily credit caps
 * - Privacy-safe hashed TTL cache (positive + 24h negative-404 cache to protect free 404 quota)
 * - Concurrent in-flight request deduplication (prevents accidental double credit charges)
 */
export class PlacApiGuardrails {
  private readonly maxReqPerMin: number;
  private readonly callerDailyLimit: number;
  private readonly globalDailyLimit: number;
  private readonly maxCacheEntries: number;

  private readonly rateBuckets = new Map<string, RateBucket>();
  private readonly callerCredits = new Map<string, DailyCreditCounter>();
  private globalCredits: DailyCreditCounter = { dayKey: getUtcDayKey(Date.now()), used: 0 };
  private readonly cache = new Map<string, CacheRecord<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private lastKnownUpstreamBalance: { credits: number; updatedAt: string } | null = null;

  constructor(config?: PlacApiGuardrailsConfig) {
    this.maxReqPerMin = Math.max(
      1,
      config?.maxRequestsPerMinutePerCaller ??
        (Number(process.env.PLACAPI_RATE_LIMIT_PER_MIN) || 15)
    );
    this.callerDailyLimit = Math.max(
      3,
      config?.dailyCreditLimitPerCaller ??
        (Number(process.env.PLACAPI_DAILY_CREDIT_LIMIT) || 60)
    );
    this.globalDailyLimit = Math.max(
      10,
      config?.globalDailyCreditLimit ??
        (Number(process.env.PLACAPI_GLOBAL_DAILY_CREDIT_LIMIT) || 1000)
    );
    this.maxCacheEntries = Math.max(50, config?.maxCacheEntries ?? 500);
  }

  checkRateLimit(callerId: string, nowMs = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
    const key = callerId.trim() || 'anonymous';
    const windowStart = nowMs - 60_000;
    const bucket = this.rateBuckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > windowStart);

    if (bucket.timestamps.length >= this.maxReqPerMin) {
      const oldest = bucket.timestamps[0] ?? nowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000));
      this.rateBuckets.set(key, bucket);
      return { allowed: false, retryAfterSeconds };
    }

    bucket.timestamps.push(nowMs);
    this.rateBuckets.set(key, bucket);

    if (this.rateBuckets.size > 1000) {
      for (const [k, b] of this.rateBuckets.entries()) {
        if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] <= windowStart) {
          this.rateBuckets.delete(k);
        }
      }
    }

    return { allowed: true, retryAfterSeconds: 0 };
  }

  checkCreditBudget(
    callerId: string,
    estimatedCost: number,
    nowMs = Date.now()
  ): { allowed: boolean; callerUsed: number; callerLimit: number; reason?: string } {
    const dayKey = getUtcDayKey(nowMs);
    const key = callerId.trim() || 'anonymous';

    if (this.globalCredits.dayKey !== dayKey) {
      this.globalCredits = { dayKey, used: 0 };
    }

    let caller = this.callerCredits.get(key);
    if (!caller || caller.dayKey !== dayKey) {
      caller = { dayKey, used: 0 };
      this.callerCredits.set(key, caller);
    }

    if (caller.used + estimatedCost > this.callerDailyLimit) {
      return {
        allowed: false,
        callerUsed: caller.used,
        callerLimit: this.callerDailyLimit,
        reason: `Alcanzaste el límite diario de control de créditos (${this.callerDailyLimit} créditos/día) para proteger tu cuenta. Intenta mañana o consulta registros ya guardados en tu Garage.`,
      };
    }

    if (this.globalCredits.used + estimatedCost > this.globalDailyLimit) {
      return {
        allowed: false,
        callerUsed: caller.used,
        callerLimit: this.callerDailyLimit,
        reason: 'Se alcanzó el tope diario de seguridad de créditos de PlacAPI en el servidor.',
      };
    }

    return {
      allowed: true,
      callerUsed: caller.used,
      callerLimit: this.callerDailyLimit,
    };
  }

  recordCreditsCharged(callerId: string, chargedCredits: number, nowMs = Date.now()): {
    callerUsed: number;
    callerLimit: number;
  } {
    const safeCredits = Math.max(0, Math.round(chargedCredits));
    const dayKey = getUtcDayKey(nowMs);
    const key = callerId.trim() || 'anonymous';

    if (this.globalCredits.dayKey !== dayKey) {
      this.globalCredits = { dayKey, used: 0 };
    }
    let caller = this.callerCredits.get(key);
    if (!caller || caller.dayKey !== dayKey) {
      caller = { dayKey, used: 0 };
      this.callerCredits.set(key, caller);
    }

    if (safeCredits > 0) {
      caller.used += safeCredits;
      this.globalCredits.used += safeCredits;
    }

    return {
      callerUsed: caller.used,
      callerLimit: this.callerDailyLimit,
    };
  }

  recordUpstreamBalance(remainingCredits: number | null): void {
    if (remainingCredits !== null && Number.isFinite(remainingCredits) && remainingCredits >= 0) {
      this.lastKnownUpstreamBalance = {
        credits: Math.round(remainingCredits),
        updatedAt: new Date().toISOString(),
      };
    }
  }

  getCached<T>(cacheKey: string, nowMs = Date.now()): { hit: true; value: T; negative: boolean } | { hit: false } {
    const entry = this.cache.get(cacheKey);
    if (!entry) return { hit: false };
    if (nowMs >= entry.expiresAt) {
      this.cache.delete(cacheKey);
      return { hit: false };
    }
    return { hit: true, value: entry.value as T, negative: entry.negative };
  }

  setCached<T>(cacheKey: string, value: T, ttlMs: number, negative = false, nowMs = Date.now()): void {
    if (ttlMs <= 0) return;
    if (this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(cacheKey, {
      value,
      expiresAt: nowMs + ttlMs,
      negative,
    });
  }

  async runDeduplicated<T>(inFlightKey: string, task: () => Promise<T>): Promise<T> {
    const existing = this.inFlight.get(inFlightKey);
    if (existing) {
      return existing as Promise<T>;
    }
    const promise = task().finally(() => {
      this.inFlight.delete(inFlightKey);
    });
    this.inFlight.set(inFlightKey, promise);
    return promise;
  }

  getStatusSnapshot(callerId?: string, nowMs = Date.now()): {
    dailyCreditLimitPerCaller: number;
    callerDailyCreditsUsed: number;
    rateLimitPerMinute: number;
    lastKnownUpstreamBalance: { credits: number; updatedAt: string } | null;
    services: Array<{ id: PlacApiServiceId; path: string; label: string; credits: number }>;
  } {
    const dayKey = getUtcDayKey(nowMs);
    const key = (callerId ?? '').trim();
    const caller = key ? this.callerCredits.get(key) : undefined;
    const callerUsed = caller && caller.dayKey === dayKey ? caller.used : 0;

    return {
      dailyCreditLimitPerCaller: this.callerDailyLimit,
      callerDailyCreditsUsed: callerUsed,
      rateLimitPerMinute: this.maxReqPerMin,
      lastKnownUpstreamBalance: this.lastKnownUpstreamBalance,
      services: Object.values(PLACAPI_OFFICIAL_SERVICES).map((s) => ({
        id: s.id,
        path: s.path,
        label: s.label,
        credits: s.credits,
      })),
    };
  }

  buildCreditUsageMeta(params: {
    creditsCost: number;
    creditsCharged: number;
    fromCache: boolean;
    callerId: string;
    upstreamCode?: string | null;
    freeNoResultsLeft?: number | null;
    remainingCredits?: number | null;
    retryAfterSeconds?: number | null;
    nowMs?: number;
  }): PlacApiCreditUsageMeta {
    const nowMs = params.nowMs ?? Date.now();
    const dayKey = getUtcDayKey(nowMs);
    const caller = this.callerCredits.get(params.callerId.trim() || 'anonymous');
    const dailyCreditsUsed = caller && caller.dayKey === dayKey ? caller.used : 0;

    return {
      creditsCost: params.creditsCost,
      creditsCharged: params.creditsCharged,
      fromCache: params.fromCache,
      ...(params.upstreamCode ? { upstreamCode: params.upstreamCode } : {}),
      ...(params.freeNoResultsLeft !== undefined && params.freeNoResultsLeft !== null
        ? { freeNoResultsLeft: params.freeNoResultsLeft }
        : {}),
      ...(params.remainingCredits !== undefined && params.remainingCredits !== null
        ? { remainingCredits: params.remainingCredits }
        : this.lastKnownUpstreamBalance
          ? { remainingCredits: this.lastKnownUpstreamBalance.credits }
          : {}),
      dailyCreditsUsed,
      dailyCreditsLimit: this.callerDailyLimit,
      ...(params.retryAfterSeconds ? { retryAfterSeconds: params.retryAfterSeconds } : {}),
    };
  }

  resetForTests(): void {
    this.rateBuckets.clear();
    this.callerCredits.clear();
    this.globalCredits = { dayKey: getUtcDayKey(Date.now()), used: 0 };
    this.cache.clear();
    this.inFlight.clear();
    this.lastKnownUpstreamBalance = null;
  }
}

export const placApiGuardrails = new PlacApiGuardrails();
