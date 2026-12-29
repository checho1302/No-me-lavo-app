import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeVehicleForCarImages,
  type BenchmarkVehicleSpec,
  type CarImagesFormat,
  type CarImagesNormalizationInput,
  type CarImagesPersistedRef,
  type CarImagesVehicleQuery,
  type Vehicle3DPersistedRef,
} from '../src/utils/carImagesNormalization.ts';

export const DEFAULT_CARIMAGES_SDK_URL = 'https://carimagesapi.com/assets/js/carimages.js';
export const DEFAULT_CARIMAGES_API_BASE = 'https://carimagesapi.com';

const ALLOWED_CARIMAGES_HOSTS = new Set(['carimagesapi.com', 'www.carimagesapi.com']);
const MEMORY_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const SIGNED_URL_TTL_SEC = 20 * 60; // 20 minutes
const UPSTREAM_TIMEOUT_MS = 10_000;
const MAX_QUERY_LOG_ENTRIES = 120;

export interface CarImagesRuntimeConfig {
  apiKey: string;
  apiSecret: string;
  sdkUrl: string;
  apiBaseUrl: string;
  allowBrowserSdk: boolean;
  allowPermanentAssetStorage: boolean;
  defaultFormat: CarImagesFormat;
  defaultWidth: number;
  dailyLimitPerUser: number;
  globalDailyLimit: number;
}

export interface CarImagesPublicSdkConfig {
  enabled: boolean;
  configured: boolean;
  sdkUrl: string;
  publicApiKey: string | null;
  allowBrowserSdk: boolean;
  allowPermanentAssetStorage: boolean;
  allowImageModification: boolean;
  defaultFormat: CarImagesFormat;
  defaultWidth: number;
}

export interface CarImages2DResolveResult {
  ok: boolean;
  configured: boolean;
  found: boolean;
  fromCache: boolean;
  duplicatePrevented: boolean;
  rateLimited?: boolean;
  reason?: string;
  signedUrl: string | null;
  query: CarImagesVehicleQuery | null;
  renderKey: string;
  persistedRef: CarImagesPersistedRef | null;
  allowPermanentAssetStorage: boolean;
}

export interface CarImages3DResolveResult {
  ok: boolean;
  configured: boolean;
  available: boolean;
  fromCache: boolean;
  rateLimited?: boolean;
  reason?: string;
  signedModelUrl: string | null;
  query: CarImagesVehicleQuery | null;
  persistedRef: Vehicle3DPersistedRef | null;
}

export interface CarImagesQueryLogEntry {
  at: string;
  kind: '2d' | '3d' | 'coverage';
  make: string;
  model: string;
  year: string;
  found: boolean;
  fromCache: boolean;
  status: number;
  reason?: string;
}

export interface CarImagesCoverageItem {
  label: string;
  make: string;
  model: string;
  year: string;
  isMotorcycle: boolean;
  found: boolean | null;
  reason?: string;
}

export interface CarImagesServiceOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  cacheDir?: string;
  bypassCache?: boolean;
}

interface DiskMetadataEntry {
  renderKey: string;
  found: boolean;
  persistedRef: CarImagesPersistedRef;
  cachedAt: string;
  expiresAt: number;
}

interface DailyCounters {
  utcDay: string;
  globalQueries: number;
  byCaller: Map<string, number>;
  cacheHits: number;
  duplicatesPrevented: number;
}

function getUtcDayString(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * RFC 3986 percent-encoding matching CarImages API HMAC-SHA256 signing specification.
 */
export function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/**
 * Strictly validates that the configured CarImages SDK or API URL points exclusively
 * to official HTTPS `carimagesapi.com` hosts (prevents SSRF and untrusted script injection).
 */
export function isAllowedCarImagesOriginUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_CARIMAGES_HOSTS.has(host) || host.endsWith('.carimagesapi.com');
  } catch {
    return false;
  }
}

export function readCarImagesConfig(
  env: NodeJS.ProcessEnv = process.env
): CarImagesRuntimeConfig {
  const apiKey = (env.CARIMAGES_API_KEY ?? '').trim();
  const apiSecret = (env.CARIMAGES_API_SECRET ?? '').trim();
  const rawSdkUrl = (env.CARIMAGES_SDK_URL ?? '').trim() || DEFAULT_CARIMAGES_SDK_URL;
  const sdkUrl = isAllowedCarImagesOriginUrl(rawSdkUrl)
    ? rawSdkUrl
    : DEFAULT_CARIMAGES_SDK_URL;
  const apiBaseUrl = new URL(sdkUrl).origin;

  const allowBrowserSdk =
    (env.CARIMAGES_ALLOW_BROWSER_SDK ?? 'true').trim().toLowerCase() !== 'false';
  // Respects CarImages Section 8 terms: permanent asset mirroring disabled unless commercial license explicitly enables it
  const allowPermanentAssetStorage =
    (env.CARIMAGES_ALLOW_PERMANENT_ASSET_STORAGE ?? 'false').trim().toLowerCase() === 'true';

  const rawFormat = (env.CARIMAGES_DEFAULT_FORMAT ?? 'webp').trim().toLowerCase();
  const defaultFormat: CarImagesFormat =
    rawFormat === 'png' || rawFormat === 'jpg' ? rawFormat : 'webp';

  const parsedWidth = Number(env.CARIMAGES_DEFAULT_WIDTH ?? 800);
  const defaultWidth =
    Number.isFinite(parsedWidth) && parsedWidth >= 200
      ? Math.min(1200, Math.round(parsedWidth))
      : 800;

  const parsedUserLimit = Number(env.CARIMAGES_DAILY_LIMIT_PER_USER ?? 30);
  const dailyLimitPerUser =
    Number.isFinite(parsedUserLimit) && parsedUserLimit >= 0
      ? Math.min(500, Math.floor(parsedUserLimit))
      : 30;

  const parsedGlobalLimit = Number(env.CARIMAGES_GLOBAL_DAILY_LIMIT ?? 500);
  const globalDailyLimit =
    Number.isFinite(parsedGlobalLimit) && parsedGlobalLimit >= 0
      ? Math.min(10000, Math.floor(parsedGlobalLimit))
      : 500;

  return {
    apiKey,
    apiSecret,
    sdkUrl,
    apiBaseUrl,
    allowBrowserSdk,
    allowPermanentAssetStorage,
    defaultFormat,
    defaultWidth,
    dailyLimitPerUser,
    globalDailyLimit,
  };
}

/**
 * Generates an official HMAC-SHA256 signed CarImages API URL on the server.
 * CARIMAGES_API_SECRET never leaves the server.
 */
export function signCarImagesUrl(params: {
  endpointPath: '/image' | '/model';
  apiBaseUrl?: string;
  apiKey: string;
  apiSecret: string;
  queryParams: Record<string, string | number | undefined>;
  expiresEpochSec?: number;
}): string {
  const base =
    params.apiBaseUrl && isAllowedCarImagesOriginUrl(params.apiBaseUrl)
      ? new URL(params.apiBaseUrl).origin
      : DEFAULT_CARIMAGES_API_BASE;
  const expires =
    params.expiresEpochSec ?? Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SEC;

  const allParams: Record<string, string> = {
    api_key: params.apiKey,
    expires: String(expires),
  };

  for (const [k, v] of Object.entries(params.queryParams)) {
    if (k === 'sig' || v === undefined || v === null) continue;
    const strVal = String(v).trim();
    if (!strVal) continue;
    allParams[k] = strVal;
  }

  const canonical = Object.keys(allParams)
    .sort()
    .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(allParams[k])}`)
    .join('&');

  const sig = crypto
    .createHmac('sha256', params.apiSecret)
    .update(canonical)
    .digest('hex');

  return `${base}${params.endpointPath}?${canonical}&sig=${sig}`;
}

/**
 * Secure server-side CarImages API integration service.
 * - Keeps CARIMAGES_API_SECRET strictly server-only.
 * - Uses `check: true` on `/api/v1/signed-urls` to verify exact model existence and
 *   prevent silent generic placeholders or wrong motorcycle substitutions.
 * - Enforces deduplication, disk/memory metadata caching, per-user & global daily limits,
 *   and structured query logging without ever logging credentials.
 */
export class CarImagesService {
  private readonly cacheDir: string;
  private readonly memory2DCache = new Map<
    string,
    { found: boolean; persistedRef: CarImagesPersistedRef; expiresAt: number }
  >();
  private readonly memory3DCache = new Map<
    string,
    { available: boolean; persistedRef: Vehicle3DPersistedRef; expiresAt: number }
  >();
  private readonly inFlight2D = new Map<string, Promise<CarImages2DResolveResult>>();
  private readonly inFlight3D = new Map<string, Promise<CarImages3DResolveResult>>();
  private readonly queryLog: CarImagesQueryLogEntry[] = [];
  private counters: DailyCounters = {
    utcDay: getUtcDayString(),
    globalQueries: 0,
    byCaller: new Map<string, number>(),
    cacheHits: 0,
    duplicatesPrevented: 0,
  };

  constructor(cacheDir?: string) {
    this.cacheDir =
      cacheDir ?? path.resolve(process.cwd(), '.nomelavo-data', 'carimages-cache');
  }

  private rollDayIfNeeded(): void {
    const today = getUtcDayString();
    if (this.counters.utcDay !== today) {
      this.counters = {
        utcDay: today,
        globalQueries: 0,
        byCaller: new Map<string, number>(),
        cacheHits: 0,
        duplicatesPrevented: 0,
      };
    }
  }

  private canSpendQuery(
    callerId: string,
    cfg: CarImagesRuntimeConfig
  ): { allowed: boolean; reason?: string } {
    this.rollDayIfNeeded();
    if (cfg.globalDailyLimit <= 0 || this.counters.globalQueries >= cfg.globalDailyLimit) {
      return { allowed: false, reason: 'carimages_global_daily_limit_reached' };
    }
    const callerUsed = this.counters.byCaller.get(callerId) ?? 0;
    if (cfg.dailyLimitPerUser <= 0 || callerUsed >= cfg.dailyLimitPerUser) {
      return { allowed: false, reason: 'carimages_user_daily_limit_reached' };
    }
    return { allowed: true };
  }

  private recordUpstreamQuery(callerId: string): void {
    this.rollDayIfNeeded();
    this.counters.globalQueries += 1;
    this.counters.byCaller.set(callerId, (this.counters.byCaller.get(callerId) ?? 0) + 1);
  }

  private appendLog(entry: CarImagesQueryLogEntry): void {
    this.queryLog.push(entry);
    if (this.queryLog.length > MAX_QUERY_LOG_ENTRIES) {
      this.queryLog.splice(0, this.queryLog.length - MAX_QUERY_LOG_ENTRIES);
    }
  }

  private getDiskCachePath(renderKey: string): string | null {
    const safeKey = renderKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
    if (!safeKey) return null;
    const resolved = path.resolve(this.cacheDir, `${safeKey}.json`);
    if (!resolved.startsWith(this.cacheDir + path.sep)) return null;
    return resolved;
  }

  private readDiskCache(renderKey: string): DiskMetadataEntry | null {
    const filePath = this.getDiskCachePath(renderKey);
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<DiskMetadataEntry>;
      if (
        parsed &&
        parsed.renderKey === renderKey &&
        typeof parsed.found === 'boolean' &&
        typeof parsed.expiresAt === 'number' &&
        parsed.expiresAt > Date.now() &&
        parsed.persistedRef
      ) {
        return parsed as DiskMetadataEntry;
      }
    } catch {
      // Ignore corrupt cache file
    }
    return null;
  }

  private writeDiskCache(entry: DiskMetadataEntry): void {
    const filePath = this.getDiskCachePath(entry.renderKey);
    if (!filePath) return;
    try {
      if (!fs.existsSync(this.cacheDir)) {
        fs.mkdirSync(this.cacheDir, { recursive: true });
      }
      fs.writeFileSync(filePath, JSON.stringify(entry), 'utf8');
    } catch {
      // Non-fatal if read-only filesystem
    }
  }

  /**
   * Returns safe public SDK configuration for the browser.
   * NEVER includes CARIMAGES_API_SECRET.
   */
  getPublicSdkConfig(env: NodeJS.ProcessEnv = process.env): CarImagesPublicSdkConfig {
    const cfg = readCarImagesConfig(env);
    const configured = Boolean(cfg.apiKey && cfg.apiSecret);
    const allowImageModification =
      (env.CARIMAGES_ALLOW_IMAGE_MODIFICATION ?? '').trim().toLowerCase() === 'true';
    return {
      enabled: configured,
      configured,
      sdkUrl: cfg.sdkUrl,
      publicApiKey: configured && cfg.allowBrowserSdk ? cfg.apiKey : null,
      allowBrowserSdk: configured && cfg.allowBrowserSdk,
      allowPermanentAssetStorage: cfg.allowPermanentAssetStorage,
      allowImageModification,
      defaultFormat: cfg.defaultFormat,
      defaultWidth: cfg.defaultWidth,
    };
  }

  getStatusSnapshot(callerId?: string, env: NodeJS.ProcessEnv = process.env) {
    this.rollDayIfNeeded();
    const cfg = readCarImagesConfig(env);
    const configured = Boolean(cfg.apiKey && cfg.apiSecret);
    const allowImageModification =
      (env.CARIMAGES_ALLOW_IMAGE_MODIFICATION ?? '').trim().toLowerCase() === 'true';
    return {
      ok: true,
      service: 'CarImagesService',
      configured,
      hasApiKey: Boolean(cfg.apiKey),
      hasApiSecret: Boolean(cfg.apiSecret),
      sdkUrl: cfg.sdkUrl,
      allowBrowserSdk: configured && cfg.allowBrowserSdk,
      allowPermanentAssetStorage: cfg.allowPermanentAssetStorage,
      allowImageModification,
      defaultFormat: cfg.defaultFormat,
      defaultWidth: cfg.defaultWidth,
      limits: {
        utcDay: this.counters.utcDay,
        dailyLimitPerUser: cfg.dailyLimitPerUser,
        globalDailyLimit: cfg.globalDailyLimit,
        globalQueriesUsed: this.counters.globalQueries,
        callerQueriesUsed: callerId ? (this.counters.byCaller.get(callerId) ?? 0) : 0,
        cacheHits: this.counters.cacheHits,
        duplicatesPrevented: this.counters.duplicatesPrevented,
      },
      recentQueries: this.queryLog.slice(-15),
    };
  }

  private buildSigned2DUrl(query: CarImagesVehicleQuery, cfg: CarImagesRuntimeConfig): string {
    return signCarImagesUrl({
      endpointPath: '/image',
      apiBaseUrl: cfg.apiBaseUrl,
      apiKey: cfg.apiKey,
      apiSecret: cfg.apiSecret,
      queryParams: {
        make: query.make,
        model: query.model,
        year: query.year || undefined,
        type: query.type,
        view: query.view,
        color: query.isMotorcycle ? undefined : query.color,
        width: query.width,
        format: query.format,
        fallback: '404',
      },
    });
  }

  private buildSigned3DUrl(query: CarImagesVehicleQuery, cfg: CarImagesRuntimeConfig): string {
    return signCarImagesUrl({
      endpointPath: '/model',
      apiBaseUrl: cfg.apiBaseUrl,
      apiKey: cfg.apiKey,
      apiSecret: cfg.apiSecret,
      queryParams: {
        make: query.make,
        model: query.model,
        year: query.year || undefined,
      },
    });
  }

  /**
   * Resolves & verifies whether CarImages API has an exact 2D image for the normalized vehicle.
   * Uses `POST /api/v1/signed-urls` with `check: true` + `X-Api-Secret` so missing vehicles
   * NEVER render generic placeholders or wrong models.
   */
  async resolveVehicle2D(
    input: CarImagesNormalizationInput & { callerId?: string },
    options: CarImagesServiceOptions = {}
  ): Promise<CarImages2DResolveResult> {
    const cfg = readCarImagesConfig(options.env ?? process.env);
    const normalized = normalizeVehicleForCarImages({
      ...input,
      format: input.format ?? cfg.defaultFormat,
      width: input.width ?? cfg.defaultWidth,
      view: input.view ?? 'side',
    });

    if (!normalized.eligible || !normalized.query) {
      return {
        ok: false,
        configured: Boolean(cfg.apiKey && cfg.apiSecret),
        found: false,
        fromCache: false,
        duplicatePrevented: false,
        reason: normalized.reason ?? 'insufficient_specs',
        signedUrl: null,
        query: null,
        renderKey: '',
        persistedRef: null,
        allowPermanentAssetStorage: cfg.allowPermanentAssetStorage,
      };
    }

    const query = normalized.query;
    const renderKey = normalized.renderKey;
    const configured = Boolean(cfg.apiKey && cfg.apiSecret);

    if (!configured) {
      return {
        ok: false,
        configured: false,
        found: false,
        fromCache: false,
        duplicatePrevented: false,
        reason: 'carimages_credentials_missing',
        signedUrl: null,
        query,
        renderKey,
        persistedRef: null,
        allowPermanentAssetStorage: cfg.allowPermanentAssetStorage,
      };
    }

    // 1. Check in-memory cache
    if (!options.bypassCache) {
      const memHit = this.memory2DCache.get(renderKey);
      if (memHit && memHit.expiresAt > Date.now()) {
        this.counters.cacheHits += 1;
        this.appendLog({
          at: new Date().toISOString(),
          kind: '2d',
          make: query.make,
          model: query.model,
          year: query.year,
          found: memHit.found,
          fromCache: true,
          status: 200,
        });
        return {
          ok: true,
          configured: true,
          found: memHit.found,
          fromCache: true,
          duplicatePrevented: false,
          signedUrl: memHit.found ? this.buildSigned2DUrl(query, cfg) : null,
          query,
          renderKey,
          persistedRef: memHit.persistedRef,
          allowPermanentAssetStorage: cfg.allowPermanentAssetStorage,
        };
      }

      // 2. Check disk authorized reference cache (no secrets or signed URLs stored on disk)
      const diskHit = this.readDiskCache(renderKey);
      if (diskHit) {
        this.counters.cacheHits += 1;
        this.memory2DCache.set(renderKey, {
          found: diskHit.found,
          persistedRef: diskHit.persistedRef,
          expiresAt: diskHit.expiresAt,
        });
        this.appendLog({
          at: new Date().toISOString(),
          kind: '2d',
          make: query.make,
          model: query.model,
          year: query.year,
          found: diskHit.found,
          fromCache: true,
          status: 200,
        });
        return {
          ok: true,
          configured: true,
          found: diskHit.found,
          fromCache: true,
          duplicatePrevented: false,
          signedUrl: diskHit.found ? this.buildSigned2DUrl(query, cfg) : null,
          query,
          renderKey,
          persistedRef: diskHit.persistedRef,
          allowPermanentAssetStorage: cfg.allowPermanentAssetStorage,
        };
      }
    }

    // 3. Deduplicate concurrent requests for identical normalized vehicle
    const existingTask = this.inFlight2D.get(renderKey);
    if (existingTask) {
      this.counters.duplicatesPrevented += 1;
      const res = await existingTask;
      return { ...res, duplicatePrevented: true };
    }

    const callerId = (input.callerId ?? 'anonymous').slice(0, 128);
    const limitCheck = this.canSpendQuery(callerId, cfg);
    if (!limitCheck.allowed) {
      return {
        ok: false,
        configured: true,
        found: false,
        fromCache: false,
        duplicatePrevented: false,
        rateLimited: true,
        reason: limitCheck.reason,
        signedUrl: null,
        query,
        renderKey,
        persistedRef: null,
        allowPermanentAssetStorage: cfg.allowPermanentAssetStorage,
      };
    }

    const fetchImpl = options.fetchImpl ?? fetch;
    const task = (async (): Promise<CarImages2DResolveResult> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
      const endpoint = `${cfg.apiBaseUrl}/api/v1/signed-urls?api_key=${encodeURIComponent(cfg.apiKey)}`;
      const payload = {
        images: [
          {
            make: query.make,
            model: query.model,
            ...(query.year ? { year: query.year } : {}),
            type: query.type,
            view: query.view,
            ...(!query.isMotorcycle && query.color ? { color: query.color } : {}),
            width: String(query.width),
            format: query.format,
            fallback: '404',
          },
        ],
        check: true,
      };

      try {
        this.recordUpstreamQuery(callerId);
        const resp = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Api-Secret': cfg.apiSecret,
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (resp.status === 429) {
          this.appendLog({
            at: new Date().toISOString(),
            kind: '2d',
            make: query.make,
            model: query.model,
            year: query.year,
            found: false,
            fromCache: false,
            status: 429,
            reason: 'upstream_rate_limited',
          });
          return {
            ok: false,
            configured: true,
            found: false,
            fromCache: false,
            duplicatePrevented: false,
            rateLimited: true,
            reason: 'upstream_rate_limited',
            signedUrl: null,
            query,
            renderKey,
            persistedRef: null,
            allowPermanentAssetStorage: cfg.allowPermanentAssetStorage,
          };
        }

        if (!resp.ok) {
          this.appendLog({
            at: new Date().toISOString(),
            kind: '2d',
            make: query.make,
            model: query.model,
            year: query.year,
            found: false,
            fromCache: false,
            status: resp.status,
            reason: `upstream_http_${resp.status}`,
          });
          return {
            ok: false,
            configured: true,
            found: false,
            fromCache: false,
            duplicatePrevented: false,
            reason: `upstream_http_${resp.status}`,
            signedUrl: null,
            query,
            renderKey,
            persistedRef: null,
            allowPermanentAssetStorage: cfg.allowPermanentAssetStorage,
          };
        }

        const data = (await resp.json()) as {
          urls?: Array<string | null>;
          found?: Array<boolean | null>;
        };

        const foundFlag = Array.isArray(data.found) ? data.found[0] === true : false;
        const upstreamSigned =
          foundFlag && Array.isArray(data.urls) && typeof data.urls[0] === 'string'
            ? data.urls[0]
            : null;
        const safeSignedUrl =
          foundFlag && upstreamSigned && isAllowedCarImagesOriginUrl(upstreamSigned)
            ? upstreamSigned
            : foundFlag
              ? this.buildSigned2DUrl(query, cfg)
              : null;

        const nowIso = new Date().toISOString();
        const persistedRef: CarImagesPersistedRef = {
          provider: 'carimages_api',
          make: query.make,
          model: query.model,
          year: query.year,
          type: query.type,
          view: query.view,
          ...(query.color ? { color: query.color } : {}),
          width: query.width,
          format: query.format,
          renderKey,
          verifiedFound: foundFlag,
          verifiedAt: nowIso,
        };

        const expiresAt = Date.now() + MEMORY_CACHE_TTL_MS;
        this.memory2DCache.set(renderKey, { found: foundFlag, persistedRef, expiresAt });
        this.writeDiskCache({
          renderKey,
          found: foundFlag,
          persistedRef,
          cachedAt: nowIso,
          expiresAt,
        });

        this.appendLog({
          at: nowIso,
          kind: '2d',
          make: query.make,
          model: query.model,
          year: query.year,
          found: foundFlag,
          fromCache: false,
          status: 200,
          reason: foundFlag ? undefined : 'not_in_carimages_catalog',
        });

        return {
          ok: true,
          configured: true,
          found: foundFlag,
          fromCache: false,
          duplicatePrevented: false,
          reason: foundFlag ? undefined : 'not_in_carimages_catalog',
          signedUrl: safeSignedUrl,
          query,
          renderKey,
          persistedRef,
          allowPermanentAssetStorage: cfg.allowPermanentAssetStorage,
        };
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        const reason = isAbort ? 'upstream_timeout' : 'upstream_network_error';
        this.appendLog({
          at: new Date().toISOString(),
          kind: '2d',
          make: query.make,
          model: query.model,
          year: query.year,
          found: false,
          fromCache: false,
          status: 0,
          reason,
        });
        return {
          ok: false,
          configured: true,
          found: false,
          fromCache: false,
          duplicatePrevented: false,
          reason,
          signedUrl: null,
          query,
          renderKey,
          persistedRef: null,
          allowPermanentAssetStorage: cfg.allowPermanentAssetStorage,
        };
      } finally {
        clearTimeout(timer);
        this.inFlight2D.delete(renderKey);
      }
    })();

    this.inFlight2D.set(renderKey, task);
    return task;
  }

  /**
   * Lazy on-demand 3D GLB model availability check via `/api/v1/signed-model-urls`.
   * Cars only — motorcycles return `available: false` without spending upstream quota.
   */
  async resolveVehicle3D(
    input: CarImagesNormalizationInput & { callerId?: string },
    options: CarImagesServiceOptions = {}
  ): Promise<CarImages3DResolveResult> {
    const cfg = readCarImagesConfig(options.env ?? process.env);
    const configured = Boolean(cfg.apiKey && cfg.apiSecret);
    const normalized = normalizeVehicleForCarImages(input);

    if (!normalized.eligible || !normalized.query) {
      return {
        ok: false,
        configured,
        available: false,
        fromCache: false,
        reason: normalized.reason ?? 'insufficient_specs',
        signedModelUrl: null,
        query: null,
        persistedRef: null,
      };
    }

    const query = normalized.query;
    if (query.isMotorcycle) {
      return {
        ok: true,
        configured,
        available: false,
        fromCache: false,
        reason: 'motorcycles_not_supported_in_3d',
        signedModelUrl: null,
        query,
        persistedRef: {
          provider: 'carimages_api_3d',
          make: query.make,
          model: query.model,
          year: query.year,
          available: false,
          checkedAt: new Date().toISOString(),
        },
      };
    }

    if (!configured) {
      return {
        ok: false,
        configured: false,
        available: false,
        fromCache: false,
        reason: 'carimages_credentials_missing',
        signedModelUrl: null,
        query,
        persistedRef: null,
      };
    }

    const cacheKey = `3d|${query.make.toLowerCase()}|${query.model.toLowerCase()}|${query.year || 'any'}`;
    if (!options.bypassCache) {
      const hit = this.memory3DCache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        this.counters.cacheHits += 1;
        return {
          ok: true,
          configured: true,
          available: hit.available,
          fromCache: true,
          signedModelUrl: hit.available ? this.buildSigned3DUrl(query, cfg) : null,
          query,
          persistedRef: hit.persistedRef,
        };
      }
    }

    const existing = this.inFlight3D.get(cacheKey);
    if (existing) {
      return existing;
    }

    const callerId = (input.callerId ?? 'anonymous').slice(0, 128);
    const limitCheck = this.canSpendQuery(callerId, cfg);
    if (!limitCheck.allowed) {
      return {
        ok: false,
        configured: true,
        available: false,
        fromCache: false,
        rateLimited: true,
        reason: limitCheck.reason,
        signedModelUrl: null,
        query,
        persistedRef: null,
      };
    }

    const fetchImpl = options.fetchImpl ?? fetch;
    const task = (async (): Promise<CarImages3DResolveResult> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
      const endpoint = `${cfg.apiBaseUrl}/api/v1/signed-model-urls?api_key=${encodeURIComponent(cfg.apiKey)}`;
      try {
        this.recordUpstreamQuery(callerId);
        const resp = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Api-Secret': cfg.apiSecret,
            Accept: 'application/json',
          },
          body: JSON.stringify({
            models: [
              {
                make: query.make,
                model: query.model,
                ...(query.year ? { year: query.year } : {}),
              },
            ],
            check: true,
          }),
          signal: controller.signal,
        });

        if (!resp.ok) {
          return {
            ok: false,
            configured: true,
            available: false,
            fromCache: false,
            rateLimited: resp.status === 429,
            reason: `upstream_http_${resp.status}`,
            signedModelUrl: null,
            query,
            persistedRef: null,
          };
        }

        const data = (await resp.json()) as {
          urls?: Array<string | null>;
          found?: Array<boolean | null>;
        };

        const foundFlag = Array.isArray(data.found)
          ? data.found[0] === true
          : Boolean(Array.isArray(data.urls) && data.urls[0]);
        const upstreamSigned =
          foundFlag && Array.isArray(data.urls) && typeof data.urls[0] === 'string'
            ? data.urls[0]
            : null;
        const safeUrl =
          foundFlag && upstreamSigned && isAllowedCarImagesOriginUrl(upstreamSigned)
            ? upstreamSigned
            : foundFlag
              ? this.buildSigned3DUrl(query, cfg)
              : null;

        const nowIso = new Date().toISOString();
        const persistedRef: Vehicle3DPersistedRef = {
          provider: 'carimages_api_3d',
          make: query.make,
          model: query.model,
          year: query.year,
          available: foundFlag,
          checkedAt: nowIso,
        };
        this.memory3DCache.set(cacheKey, {
          available: foundFlag,
          persistedRef,
          expiresAt: Date.now() + MEMORY_CACHE_TTL_MS,
        });
        this.appendLog({
          at: nowIso,
          kind: '3d',
          make: query.make,
          model: query.model,
          year: query.year,
          found: foundFlag,
          fromCache: false,
          status: 200,
        });

        return {
          ok: true,
          configured: true,
          available: foundFlag,
          fromCache: false,
          reason: foundFlag ? undefined : 'model_3d_not_in_catalog',
          signedModelUrl: safeUrl,
          query,
          persistedRef,
        };
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        return {
          ok: false,
          configured: true,
          available: false,
          fromCache: false,
          reason: isAbort ? 'upstream_timeout' : 'upstream_network_error',
          signedModelUrl: null,
          query,
          persistedRef: null,
        };
      } finally {
        clearTimeout(timer);
        this.inFlight3D.delete(cacheKey);
      }
    })();

    this.inFlight3D.set(cacheKey, task);
    return task;
  }

  /**
   * Batched catalog coverage probe (up to 50 items per request using `check: true`)
   * for BMW 3 Series 2022 and Colombian motorcycle coverage validation.
   */
  async auditCatalogCoverage(
    specs: readonly BenchmarkVehicleSpec[],
    options: CarImagesServiceOptions = {}
  ): Promise<{ configured: boolean; items: CarImagesCoverageItem[]; reason?: string }> {
    const cfg = readCarImagesConfig(options.env ?? process.env);
    const normalizedItems = specs.map((spec) => ({
      spec,
      norm: normalizeVehicleForCarImages(spec.input),
    }));

    if (!cfg.apiKey || !cfg.apiSecret) {
      return {
        configured: false,
        reason: 'carimages_credentials_missing',
        items: normalizedItems.map(({ spec, norm }) => ({
          label: spec.label,
          make: norm.query?.make ?? spec.expectedMake,
          model: norm.query?.model ?? spec.expectedModel,
          year: norm.query?.year ?? spec.expectedYear,
          isMotorcycle: spec.isMotorcycle,
          found: null,
          reason: 'credentials_not_configured',
        })),
      };
    }

    const valid = normalizedItems.filter((item) => item.norm.eligible && item.norm.query);
    const fetchImpl = options.fetchImpl ?? fetch;
    const endpoint = `${cfg.apiBaseUrl}/api/v1/signed-urls?api_key=${encodeURIComponent(cfg.apiKey)}`;

    try {
      const resp = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Secret': cfg.apiSecret,
          Accept: 'application/json',
        },
        body: JSON.stringify({
          images: valid.map(({ norm }) => ({
            make: norm.query!.make,
            model: norm.query!.model,
            ...(norm.query!.year ? { year: norm.query!.year } : {}),
            type: norm.query!.type,
            view: norm.query!.view,
            width: String(norm.query!.width),
            format: norm.query!.format,
            fallback: '404',
          })),
          check: true,
        }),
      });

      if (!resp.ok) {
        return {
          configured: true,
          reason: `upstream_http_${resp.status}`,
          items: valid.map(({ spec, norm }) => ({
            label: spec.label,
            make: norm.query!.make,
            model: norm.query!.model,
            year: norm.query!.year,
            isMotorcycle: spec.isMotorcycle,
            found: null,
            reason: `upstream_http_${resp.status}`,
          })),
        };
      }

      const data = (await resp.json()) as { found?: Array<boolean | null> };
      const foundList = Array.isArray(data.found) ? data.found : [];
      return {
        configured: true,
        items: valid.map(({ spec, norm }, idx) => ({
          label: spec.label,
          make: norm.query!.make,
          model: norm.query!.model,
          year: norm.query!.year,
          isMotorcycle: spec.isMotorcycle,
          found: foundList[idx] === true,
          reason: foundList[idx] === true ? undefined : 'not_in_carimages_catalog',
        })),
      };
    } catch {
      return {
        configured: true,
        reason: 'upstream_network_error',
        items: valid.map(({ spec, norm }) => ({
          label: spec.label,
          make: norm.query!.make,
          model: norm.query!.model,
          year: norm.query!.year,
          isMotorcycle: spec.isMotorcycle,
          found: null,
          reason: 'upstream_network_error',
        })),
      };
    }
  }
}

export const carImagesService = new CarImagesService();
