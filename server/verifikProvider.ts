import { createHash } from 'node:crypto';
import { validateColombianPlate } from '../src/utils/garageLogic.ts';
import type {
  PlacApiFullBundle,
  VerifikAnonymizedOwnerEntry,
  VerifikFinancingEntry,
  VerifikOwnerCategory,
  VerifikOwnershipDuration,
  VerifikOwnershipHistoryBlock,
  VerifikPledgeEntry,
} from '../src/utils/placapiFullTypes.ts';

export const VERIFIK_DOCS_URL = 'https://docs.verifik.co/';
export const DEFAULT_VERIFIK_OWNERS_URL = 'https://api.verifik.co/v2/co/runt/vehiculo/owners';
export const VERIFIK_PRIVACY_NOTICE =
  'Por protección de datos personales de terceros (Ley 1581 de 2012), Troppa omite nombres, apellidos y números de documento de propietarios históricos y solo presenta métricas anónimas de tenencia, financiación y prendas.';

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function cleanEnvValue(varName: string): string {
  let val = (process.env[varName] ?? '').trim();
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1).trim();
  }
  // Strip accidental "Bearer " prefix if someone pasted it into VERIFIK_TOKEN
  if (varName === 'VERIFIK_TOKEN' && /^bearer\s+/i.test(val)) {
    val = val.replace(/^bearer\s+/i, '').trim();
  }
  return val;
}

export function isVerifikConfigured(): boolean {
  const token = cleanEnvValue('VERIFIK_TOKEN');
  return Boolean(token && !token.startsWith('MY_') && !token.startsWith('REPLACE_'));
}

/**
 * Enforces strict HTTPS + Verifik hostname allowlist and blocks loopback, private, and link-local metadata hosts.
 */
export function isSafeVerifikUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return host === 'api.verifik.co' || host.endsWith('.verifik.co');
  } catch {
    return false;
  }
}

export function getVerifikOwnersEndpointUrl(): string {
  const configured = cleanEnvValue('VERIFIK_OWNERS_API_URL');
  if (configured && isSafeVerifikUrl(configured)) {
    return configured;
  }
  return DEFAULT_VERIFIK_OWNERS_URL;
}

function parseIsoDateOnly(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'null') return null;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() === year &&
      check.getUTCMonth() === month - 1 &&
      check.getUTCDate() === day
    ) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
    return null;
  }

  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() === year &&
      check.getUTCMonth() === month - 1 &&
      check.getUTCDate() === day
    ) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

function pickCleanString(obj: JsonRecord | null, keys: string[], maxLen = 120): string | null {
  if (!obj) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string') {
      const cleaned = val.replace(/\s+/g, ' ').trim();
      if (cleaned && cleaned !== '-' && cleaned.toLowerCase() !== 'null' && cleaned.toLowerCase() !== 'n/a') {
        return cleaned.slice(0, maxLen);
      }
    }
  }
  return null;
}

function pickCleanNumber(obj: JsonRecord | null, keys: string[]): number | null {
  if (!obj) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim()) {
      const parsed = Number(val.replace(/,/g, '.').trim());
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function classifyOwnerCategory(rawDocType: unknown): VerifikOwnerCategory {
  if (typeof rawDocType !== 'string') return 'no_especificado';
  const upper = rawDocType.trim().toUpperCase();
  if (!upper) return 'no_especificado';
  if (upper === 'NIT' || upper === 'N' || upper.includes('JURIDIC') || upper.includes('EMPRESA')) {
    return 'persona_juridica';
  }
  if (['CC', 'CE', 'TI', 'PA', 'PAS', 'PPT', 'CD', 'RC', 'C'].includes(upper) || upper.includes('NATURAL')) {
    return 'persona_natural';
  }
  return 'no_especificado';
}

function formatDurationLabel(years: number | null, months: number | null, days: number | null): string | null {
  const parts: string[] = [];
  if (years !== null && years > 0) parts.push(`${years} ${years === 1 ? 'año' : 'años'}`);
  if (months !== null && months > 0) parts.push(`${months} ${months === 1 ? 'mes' : 'meses'}`);
  if (days !== null && days > 0 && parts.length < 2) parts.push(`${days} ${days === 1 ? 'día' : 'días'}`);
  if (parts.length === 0) {
    if (years === 0 && months === 0 && days === 0) return 'Menos de 1 día';
    return null;
  }
  return parts.join(', ');
}

function computeDurationFromDates(startIso: string | null, endIso: string | null): VerifikOwnershipDuration | null {
  if (!startIso || !endIso) return null;
  const startMs = Date.parse(`${startIso}T00:00:00Z`);
  const endMs = Date.parse(`${endIso}T00:00:00Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return null;

  const totalDays = Math.round((endMs - startMs) / 86_400_000);
  const years = Math.floor(totalDays / 365);
  const remAfterYears = totalDays % 365;
  const months = Math.floor(remAfterYears / 30);
  const days = remAfterYears % 30;
  return {
    years,
    months,
    days,
    totalDays,
    label: formatDurationLabel(years, months, days),
  };
}

function parseOwnershipDuration(
  rawDuration: unknown,
  acquisitionDate: string | null,
  endDate: string | null
): VerifikOwnershipDuration | null {
  const rec = asRecord(rawDuration);
  if (rec) {
    const years = pickCleanNumber(rec, ['years', 'anios', 'años']);
    const months = pickCleanNumber(rec, ['months', 'meses']);
    const days = pickCleanNumber(rec, ['days', 'dias', 'días']);
    if (years !== null || months !== null || days !== null) {
      const y = years !== null ? Math.max(0, Math.round(years)) : 0;
      const m = months !== null ? Math.max(0, Math.round(months)) : 0;
      const d = days !== null ? Math.max(0, Math.round(days)) : 0;
      const totalDays = y * 365 + m * 30 + d;
      return {
        years: y,
        months: m,
        days: d,
        totalDays,
        label: formatDurationLabel(y, m, d),
      };
    }
  }
  return computeDurationFromDates(acquisitionDate, endDate);
}

function classifyPledgeActive(rawPledge: string | null, rawFinancingType: string | null): boolean | null {
  const text = `${rawPledge ?? ''} ${rawFinancingType ?? ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!text.trim()) return null;
  if (
    text.includes('levantad') ||
    text.includes('cancelad') ||
    text.includes('terminad') ||
    text.includes('inactiv') ||
    text.includes('sin prenda') ||
    text.includes('no aplica') ||
    text.includes('libre')
  ) {
    return false;
  }
  if (
    text.includes('vigent') ||
    text.includes('activ') ||
    text.includes('inscrit') ||
    text.includes('con prenda') ||
    text.includes('prenda') ||
    text.includes('leasing') ||
    text.includes('gravamen')
  ) {
    return true;
  }
  return null;
}

/**
 * Ensures corporate financial entity text never accidentally echoes a third-party personal name or ID.
 */
function sanitizeFinancialEntity(
  rawEntity: string | null,
  rawOwnerRecord: JsonRecord
): string | null {
  if (!rawEntity) return null;
  const normEntity = rawEntity.toLowerCase().trim();
  const forbiddenTokens = [
    rawOwnerRecord.fullName,
    rawOwnerRecord.firstName,
    rawOwnerRecord.lastName,
    rawOwnerRecord.nombre,
    rawOwnerRecord.documentNumber,
    rawOwnerRecord.numeroDocumento,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length >= 4)
    .map((v) => v.toLowerCase().trim());

  for (const token of forbiddenTokens) {
    if (normEntity === token || normEntity.includes(token)) {
      return null;
    }
  }
  return rawEntity.slice(0, 100);
}

/**
 * Pure, privacy-enforcing normalizer for Verifik `GET /v2/co/runt/vehiculo/owners`.
 * Physically discards all third-party personal names and document numbers before returning.
 */
export function normalizeVerifikOwnersResponse(
  rawJson: unknown,
  consultedAt = new Date().toISOString()
): VerifikOwnershipHistoryBlock {
  const root = asRecord(rawJson);
  const data = asRecord(root?.data) ?? root;
  const signature = asRecord(root?.signature);

  const rawOwnersList =
    asArray(data?.owners).length > 0
      ? asArray(data?.owners)
      : asArray(data?.propietarios).length > 0
        ? asArray(data?.propietarios)
        : asArray(data?.historialPropietarios);

  const parsedEntries: Array<{
    ownerCategory: VerifikOwnerCategory;
    isCurrent: boolean;
    acquisitionDate: string | null;
    endDate: string | null;
    duration: VerifikOwnershipDuration | null;
    financingType: string | null;
    financialEntity: string | null;
    financingMonths: number | null;
    pledgeStatus: string | null;
    pledgeActive: boolean | null;
  }> = [];

  for (const item of rawOwnersList.slice(0, 40)) {
    const rec = asRecord(item);
    if (!rec) continue;

    // Deliberately NEVER read/return fullName, firstName, lastName, documentNumber, documentIssueDate, ownerId, registraduriaStatus
    const ownerCategory = classifyOwnerCategory(
      rec.documentType ?? rec.tipoDocumento ?? rec.ownerType ?? rec.tipoPropietario
    );
    const acquisitionDate = parseIsoDateOnly(
      rec.ownershipStartDate ?? rec.fechaAdquisicion ?? rec.fechaInicio ?? rec.startDate
    );
    const endDate = parseIsoDateOnly(
      rec.ownershipEndDate ?? rec.fechaFinalizacion ?? rec.fechaFin ?? rec.endDate
    );
    const isCurrent =
      typeof rec.isCurrent === 'boolean'
        ? rec.isCurrent
        : typeof rec.actual === 'boolean'
          ? rec.actual
          : endDate === null && acquisitionDate !== null;

    const duration = parseOwnershipDuration(
      rec.ownershipDuration ?? rec.tiempoPermanencia ?? rec.duration,
      acquisitionDate,
      endDate
    );

    const financingType = pickCleanString(
      rec,
      ['financingType', 'tipoFinanciacion', 'tipo_financiacion'],
      60
    );
    const rawEntity = pickCleanString(
      rec,
      ['entity', 'financialEntity', 'entidadFinanciera', 'acreedor'],
      100
    );
    const financialEntity = sanitizeFinancialEntity(rawEntity, rec);
    const financingMonthsRaw = pickCleanNumber(rec, [
      'financingTime',
      'tiempoFinanciacion',
      'financingMonths',
    ]);
    const financingMonths =
      financingMonthsRaw !== null && financingMonthsRaw >= 0
        ? Number(financingMonthsRaw.toFixed(1))
        : null;
    const pledgeStatus = pickCleanString(rec, ['pledge', 'prenda', 'estadoPrenda'], 80);
    const pledgeActive = pledgeStatus ? classifyPledgeActive(pledgeStatus, financingType) : null;

    // Only keep entries that contain at least one verified non-PII vehicle history fact
    if (
      !acquisitionDate &&
      !endDate &&
      !duration &&
      !financingType &&
      !financialEntity &&
      !pledgeStatus &&
      ownerCategory === 'no_especificado'
    ) {
      continue;
    }

    parsedEntries.push({
      ownerCategory,
      isCurrent,
      acquisitionDate,
      endDate,
      duration,
      financingType,
      financialEntity,
      financingMonths,
      pledgeStatus,
      pledgeActive,
    });
  }

  // Sort chronologically (oldest acquisition date first; current owner last)
  parsedEntries.sort((a, b) => {
    if (a.acquisitionDate && b.acquisitionDate) {
      return a.acquisitionDate.localeCompare(b.acquisitionDate);
    }
    if (a.isCurrent !== b.isCurrent) {
      return a.isCurrent ? 1 : -1;
    }
    return 0;
  });

  const ownersHistory: VerifikAnonymizedOwnerEntry[] = parsedEntries.map((entry, idx) => {
    const order = idx + 1;
    const isLatestAndCurrent = entry.isCurrent || (entry.endDate === null && idx === parsedEntries.length - 1);
    return {
      order,
      label: isLatestAndCurrent ? `Propietario #${order} (Actual)` : `Propietario #${order}`,
      ownerCategory: entry.ownerCategory,
      isCurrent: isLatestAndCurrent,
      acquisitionDate: entry.acquisitionDate,
      endDate: entry.endDate,
      duration: entry.duration,
      financingType: entry.financingType,
      financialEntity: entry.financialEntity,
      financingMonths: entry.financingMonths,
      pledgeStatus: entry.pledgeStatus,
      pledgeActive: entry.pledgeActive,
    };
  });

  const financingHistory: VerifikFinancingEntry[] = ownersHistory
    .filter((o) => Boolean(o.financingType || o.financialEntity || o.financingMonths !== null))
    .map((o) => ({
      ownerOrder: o.order,
      financingType: o.financingType,
      financialEntity: o.financialEntity,
      financingMonths: o.financingMonths,
      startDate: o.acquisitionDate,
      endDate: o.endDate,
    }));

  const pledgesHistory: VerifikPledgeEntry[] = ownersHistory
    .filter((o) => Boolean(o.pledgeStatus))
    .map((o) => ({
      ownerOrder: o.order,
      status: o.pledgeStatus!,
      active: o.pledgeActive,
      financialEntity: o.financialEntity,
      financingType: o.financingType,
      startDate: o.acquisitionDate,
      endDate: o.endDate,
    }));

  const explicitOwnersCount = pickCleanNumber(data, ['ownersCount', 'totalOwners', 'cantidadPropietarios']);
  const ownersCount =
    ownersHistory.length > 0
      ? ownersHistory.length
      : explicitOwnersCount !== null && explicitOwnersCount >= 0
        ? Math.round(explicitOwnersCount)
        : null;

  const ownershipChangesCount =
    ownersCount !== null ? Math.max(0, ownersCount - 1) : null;

  const hasActivePledge =
    pledgesHistory.length > 0
      ? pledgesHistory.some((p) => p.active === true)
      : ownersHistory.length > 0
        ? false
        : null;

  return {
    available: ownersHistory.length > 0 || ownersCount !== null,
    provider: 'verifik',
    status: 'ok',
    consultedAt,
    ownersCount,
    ownershipChangesCount,
    ownersHistory,
    financingHistory,
    pledgesHistory,
    hasActivePledge,
    privacyProtected: true,
    privacyNotice: VERIFIK_PRIVACY_NOTICE,
    providerCertifiedAt: pickCleanString(signature, ['dateTime'], 80),
    providerRequestId: pickCleanString(root, ['id'], 64),
  };
}

/**
 * Pure combiner: merges authorized Verifik ownership/financing/pledge results
 * into a PlacApiFullBundle without ever fabricating fields or overwriting PlacAPI RUNT data.
 */
export function mergeVerifikIntoPlacApiBundle(
  bundle: PlacApiFullBundle,
  verifikBlock: VerifikOwnershipHistoryBlock | null
): PlacApiFullBundle {
  if (!verifikBlock) return bundle;

  const nextNotices = [...(bundle.sourceNotices ?? [])];
  if (!verifikBlock.available && verifikBlock.status !== 'pending_credentials' && verifikBlock.errorMessage) {
    nextNotices.push({
      source: 'verifik_propietarios',
      status: verifikBlock.status,
      errorCode: verifikBlock.status,
      message: verifikBlock.errorMessage,
    });
  }

  if (!verifikBlock.available) {
    return {
      ...bundle,
      propietarios: verifikBlock,
      ...(nextNotices.length > 0 ? { sourceNotices: nextNotices } : {}),
    };
  }

  // Merge active Verifik pledges into antecedentes.prendas without duplicates
  const existingPrendasLower = new Set(
    bundle.antecedentes.prendas.map((p) => p.toLowerCase().trim())
  );
  const mergedPrendas = [...bundle.antecedentes.prendas];
  for (const pledge of verifikBlock.pledgesHistory) {
    if (pledge.active !== true) continue;
    const formatted = [pledge.financialEntity, pledge.status].filter(Boolean).join(' · ');
    if (!formatted) continue;
    const key = formatted.toLowerCase().trim();
    if (!existingPrendasLower.has(key)) {
      existingPrendasLower.add(key);
      mergedPrendas.push(formatted);
    }
  }

  const combinedOwnersCount =
    verifikBlock.ownersCount ?? bundle.antecedentes.historicoPropietarios ?? null;
  const combinedTieneLimitaciones =
    bundle.antecedentes.tieneLimitaciones || verifikBlock.hasActivePledge === true;

  const prevTraspaso = bundle.traspaso;
  const mergedBloqueos = [...(prevTraspaso?.bloqueos ?? [])];
  if (
    verifikBlock.hasActivePledge === true &&
    !mergedBloqueos.some((b) => b.toLowerCase().includes('prenda'))
  ) {
    mergedBloqueos.push('Prenda vigente reportada en historial de propietarios (Verifik)');
  }

  const combinedTraspasosCount = Math.max(
    prevTraspaso?.traspasosCount ?? 0,
    verifikBlock.ownershipChangesCount ?? 0
  );

  return {
    ...bundle,
    antecedentes: {
      ...bundle.antecedentes,
      tieneLimitaciones: combinedTieneLimitaciones,
      prendas: mergedPrendas.slice(0, 25),
      ...(combinedOwnersCount !== null ? { historicoPropietarios: combinedOwnersCount } : {}),
    },
    traspaso: prevTraspaso
      ? {
          ...prevTraspaso,
          historicoPropietarios: combinedOwnersCount ?? prevTraspaso.historicoPropietarios,
          traspasosCount: combinedTraspasosCount,
          tienePrendas:
            prevTraspaso.tienePrendas === true || verifikBlock.hasActivePledge === true
              ? true
              : prevTraspaso.tienePrendas,
          bloqueos: mergedBloqueos,
          aptoTraspaso:
            mergedBloqueos.length > 0 ? false : prevTraspaso.aptoTraspaso,
        }
      : {
          aptoTraspaso: mergedBloqueos.length > 0 ? false : null,
          estadoVehiculo: bundle.vehicle.estadoVehiculo,
          historicoPropietarios: combinedOwnersCount,
          traspasosCount: combinedTraspasosCount,
          traspasos: [],
          bloqueos: mergedBloqueos,
          tienePrendas: verifikBlock.hasActivePledge,
          tieneGravamenes: bundle.antecedentes.embargos.length > 0 ? true : null,
        },
    propietarios: verifikBlock,
    ...(nextNotices.length > 0 ? { sourceNotices: nextNotices } : {}),
  };
}

// ============================================================================
// GOVERNANCE GUARDRAILS (RATE LIMITS, DAILY CAPS, CACHE, IN-FLIGHT DEDUP)
// ============================================================================

interface VerifikCacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class VerifikGuardrails {
  private readonly maxReqPerMin: number;
  private readonly callerDailyLimit: number;
  private readonly globalDailyLimit: number;
  private readonly rateBuckets = new Map<string, number[]>();
  private readonly callerDaily = new Map<string, { day: string; count: number }>();
  private globalDaily = { day: new Date().toISOString().slice(0, 10), count: 0 };
  private readonly cache = new Map<string, VerifikCacheEntry<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(config?: {
    maxRequestsPerMinutePerCaller?: number;
    dailyLimitPerCaller?: number;
    globalDailyLimit?: number;
  }) {
    this.maxReqPerMin = Math.max(
      1,
      config?.maxRequestsPerMinutePerCaller ?? (Number(process.env.VERIFIK_RATE_LIMIT_PER_MIN) || 10)
    );
    this.callerDailyLimit = Math.max(
      1,
      config?.dailyLimitPerCaller ?? (Number(process.env.VERIFIK_DAILY_LIMIT) || 30)
    );
    this.globalDailyLimit = Math.max(
      5,
      config?.globalDailyLimit ?? (Number(process.env.VERIFIK_GLOBAL_DAILY_LIMIT) || 500)
    );
  }

  buildCacheKey(callerId: string, plate: string): string {
    return createHash('sha256')
      .update(`${callerId.trim()}|verifik_owners|${plate.toUpperCase()}`)
      .digest('hex');
  }

  checkRateLimit(callerId: string, nowMs = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
    const key = callerId.trim() || 'anonymous';
    const windowStart = nowMs - 60_000;
    const recent = (this.rateBuckets.get(key) ?? []).filter((t) => t > windowStart);
    if (recent.length >= this.maxReqPerMin) {
      const oldest = recent[0] ?? nowMs;
      this.rateBuckets.set(key, recent);
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + 60_000 - nowMs) / 1000)) };
    }
    recent.push(nowMs);
    this.rateBuckets.set(key, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  checkDailyBudget(callerId: string, nowMs = Date.now()): { allowed: boolean; used: number; limit: number } {
    const day = new Date(nowMs).toISOString().slice(0, 10);
    const key = callerId.trim() || 'anonymous';
    if (this.globalDaily.day !== day) this.globalDaily = { day, count: 0 };
    let caller = this.callerDaily.get(key);
    if (!caller || caller.day !== day) {
      caller = { day, count: 0 };
      this.callerDaily.set(key, caller);
    }
    if (caller.count >= this.callerDailyLimit || this.globalDaily.count >= this.globalDailyLimit) {
      return { allowed: false, used: caller.count, limit: this.callerDailyLimit };
    }
    return { allowed: true, used: caller.count, limit: this.callerDailyLimit };
  }

  recordRequest(callerId: string, nowMs = Date.now()): void {
    const day = new Date(nowMs).toISOString().slice(0, 10);
    const key = callerId.trim() || 'anonymous';
    if (this.globalDaily.day !== day) this.globalDaily = { day, count: 0 };
    let caller = this.callerDaily.get(key);
    if (!caller || caller.day !== day) {
      caller = { day, count: 0 };
      this.callerDaily.set(key, caller);
    }
    caller.count += 1;
    this.globalDaily.count += 1;
  }

  getCached<T>(key: string, nowMs = Date.now()): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (nowMs >= entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  setCached<T>(key: string, value: T, ttlMs: number, nowMs = Date.now()): void {
    if (this.cache.size >= 300) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, { value, expiresAt: nowMs + ttlMs });
  }

  async runDeduplicated<T>(key: string, task: () => Promise<T>): Promise<T> {
    const existing = this.inFlight.get(key);
    if (existing) return existing as Promise<T>;
    const p = task().finally(() => {
      this.inFlight.delete(key);
    });
    this.inFlight.set(key, p);
    return p;
  }

  getStatusSnapshot(callerId?: string, nowMs = Date.now()) {
    const day = new Date(nowMs).toISOString().slice(0, 10);
    const key = (callerId ?? '').trim();
    const caller = key ? this.callerDaily.get(key) : undefined;
    return {
      dailyLimitPerCaller: this.callerDailyLimit,
      callerDailyUsed: caller && caller.day === day ? caller.count : 0,
      rateLimitPerMinute: this.maxReqPerMin,
    };
  }

  resetForTests(): void {
    this.rateBuckets.clear();
    this.callerDaily.clear();
    this.globalDaily = { day: new Date().toISOString().slice(0, 10), count: 0 };
    this.cache.clear();
    this.inFlight.clear();
  }
}

export const verifikGuardrails = new VerifikGuardrails();

export interface VerifikOwnersQueryResult {
  ok: boolean;
  configured: boolean;
  fromCache: boolean;
  latencyMs: number;
  plate: string;
  retryAfterSeconds?: number | null;
  block: VerifikOwnershipHistoryBlock;
}

function makeEmptyVerifikBlock(
  status: VerifikOwnershipHistoryBlock['status'],
  errorMessage: string | null
): VerifikOwnershipHistoryBlock {
  return {
    available: false,
    provider: 'verifik',
    status,
    consultedAt: new Date().toISOString(),
    ownersCount: null,
    ownershipChangesCount: null,
    ownersHistory: [],
    financingHistory: [],
    pledgesHistory: [],
    hasActivePledge: null,
    privacyProtected: true,
    privacyNotice: VERIFIK_PRIVACY_NOTICE,
    providerCertifiedAt: null,
    providerRequestId: null,
    errorMessage,
  };
}

/**
 * Executes an authorized server-side lookup against Verifik
 * `GET https://api.verifik.co/v2/co/runt/vehiculo/owners?plate=<PLATE>`
 * using `Authorization: Bearer <VERIFIK_TOKEN>`, scrubbing all third-party PII.
 */
export async function queryVerifikVehicleOwners(input: {
  plate: string;
  refresh?: boolean;
  callerId?: string;
}): Promise<VerifikOwnersQueryResult> {
  const started = Date.now();
  const plateCheck = validateColombianPlate(input.plate ?? '');
  if (!plateCheck.valid) {
    return {
      ok: false,
      configured: isVerifikConfigured(),
      fromCache: false,
      latencyMs: Date.now() - started,
      plate: (input.plate ?? '').trim().toUpperCase(),
      block: makeEmptyVerifikBlock('not_found', plateCheck.error ?? 'Placa colombiana inválida.'),
    };
  }

  const cleanPlate = plateCheck.normalized;
  const token = cleanEnvValue('VERIFIK_TOKEN');
  if (!token || token.startsWith('MY_') || token.startsWith('REPLACE_')) {
    return {
      ok: false,
      configured: false,
      fromCache: false,
      latencyMs: Date.now() - started,
      plate: cleanPlate,
      block: makeEmptyVerifikBlock(
        'pending_credentials',
        'VERIFIK_TOKEN no está configurado en el servidor.'
      ),
    };
  }

  const baseUrl = getVerifikOwnersEndpointUrl();
  if (!isSafeVerifikUrl(baseUrl)) {
    return {
      ok: false,
      configured: false,
      fromCache: false,
      latencyMs: Date.now() - started,
      plate: cleanPlate,
      block: makeEmptyVerifikBlock('upstream_unavailable', 'Destino HTTPS de Verifik no válido.'),
    };
  }

  const callerId = input.callerId?.trim() || 'anonymous';
  const cacheKey = verifikGuardrails.buildCacheKey(callerId, cleanPlate);
  if (!input.refresh) {
    const cached = verifikGuardrails.getCached<VerifikOwnersQueryResult>(cacheKey);
    if (cached) {
      return {
        ...cached,
        fromCache: true,
        latencyMs: Date.now() - started,
      };
    }
  }

  const rl = verifikGuardrails.checkRateLimit(callerId);
  if (!rl.allowed) {
    return {
      ok: false,
      configured: true,
      fromCache: false,
      latencyMs: Date.now() - started,
      plate: cleanPlate,
      retryAfterSeconds: rl.retryAfterSeconds,
      block: makeEmptyVerifikBlock(
        'rate_limited',
        `Límite de consultas por minuto en Verifik alcanzado. Intenta nuevamente en ${rl.retryAfterSeconds} segundos.`
      ),
    };
  }

  const budget = verifikGuardrails.checkDailyBudget(callerId);
  if (!budget.allowed) {
    return {
      ok: false,
      configured: true,
      fromCache: false,
      latencyMs: Date.now() - started,
      plate: cleanPlate,
      block: makeEmptyVerifikBlock(
        'credits_exhausted',
        `Se alcanzó el tope diario de consultas de Verifik (${budget.limit}/día) para proteger tu cuenta.`
      ),
    };
  }

  return verifikGuardrails.runDeduplicated(`verifik:${cacheKey}`, async () => {
    try {
      const targetUrl = new URL(baseUrl);
      targetUrl.searchParams.set('plate', cleanPlate);

      const resp = await fetch(targetUrl.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: AbortSignal.timeout(25_000),
      });

      if (resp.ok) {
        const json = (await resp.json()) as unknown;
        if (!asRecord(json)) {
          return {
            ok: false,
            configured: true,
            fromCache: false,
            latencyMs: Date.now() - started,
            plate: cleanPlate,
            block: makeEmptyVerifikBlock(
              'upstream_unavailable',
              'Verifik devolvió una respuesta inválida. No se inventan datos.'
            ),
          };
        }

        verifikGuardrails.recordRequest(callerId);
        const block = normalizeVerifikOwnersResponse(json);
        const result: VerifikOwnersQueryResult = {
          ok: block.available,
          configured: true,
          fromCache: false,
          latencyMs: Date.now() - started,
          plate: cleanPlate,
          block: block.available
            ? block
            : {
                ...block,
                status: 'not_found',
                errorMessage: 'Verifik no reportó historial de propietarios para esta placa.',
              },
        };
        verifikGuardrails.setCached(cacheKey, result, 24 * 60 * 60 * 1000);
        return result;
      }

      const retryAfterRaw = resp.headers.get('retry-after');
      const retryAfterSeconds =
        retryAfterRaw && Number.isFinite(Number(retryAfterRaw)) && Number(retryAfterRaw) > 0
          ? Math.min(300, Math.ceil(Number(retryAfterRaw)))
          : null;

      let status: VerifikOwnershipHistoryBlock['status'] = 'upstream_unavailable';
      let errorMessage = `Verifik respondió con estado HTTP ${resp.status}. No se inventan propietarios ni antecedentes.`;

      if (resp.status === 401 || resp.status === 403) {
        status = 'upstream_unavailable';
        errorMessage =
          'El token VERIFIK_TOKEN fue rechazado por Verifik. Verifica las credenciales en el servidor.';
      } else if (resp.status === 402) {
        status = 'credits_exhausted';
        errorMessage = 'Saldo insuficiente en la cuenta de Verifik para consultar historial de propietarios.';
      } else if (resp.status === 404) {
        status = 'not_found';
        errorMessage = 'Verifik no encontró historial de propietarios registrado para esta placa.';
      } else if (resp.status === 429) {
        status = 'rate_limited';
        errorMessage = `Límite de solicitudes en Verifik alcanzado. Intenta nuevamente${retryAfterSeconds ? ` en ${retryAfterSeconds} segundos` : ' en unos instantes'}.`;
      }

      const failRes: VerifikOwnersQueryResult = {
        ok: false,
        configured: true,
        fromCache: false,
        latencyMs: Date.now() - started,
        plate: cleanPlate,
        retryAfterSeconds,
        block: makeEmptyVerifikBlock(status, errorMessage),
      };
      if (status === 'not_found') {
        verifikGuardrails.setCached(cacheKey, failRes, 24 * 60 * 60 * 1000);
      }
      return failRes;
    } catch {
      return {
        ok: false,
        configured: true,
        fromCache: false,
        latencyMs: Date.now() - started,
        plate: cleanPlate,
        block: makeEmptyVerifikBlock(
          'upstream_unavailable',
          'No fue posible conectar con Verifik en este momento. Los demás datos del informe siguen disponibles.'
        ),
      };
    }
  });
}
