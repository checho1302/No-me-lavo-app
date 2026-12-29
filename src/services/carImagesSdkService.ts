import type {
  CarImagesNormalizedResult,
  CarImagesPersistedRef,
  CarImagesVehicleQuery,
} from '../utils/carImagesNormalization.ts';

export interface CarImagesPublicSdkConfig {
  enabled: boolean;
  configured: boolean;
  sdkUrl: string;
  publicApiKey: string | null;
  allowBrowserSdk: boolean;
  allowPermanentAssetStorage: boolean;
  defaultFormat: 'webp' | 'png' | 'jpg';
  defaultWidth: number;
}

export interface CarImagesResolve2DResponse {
  ok: boolean;
  configured: boolean;
  found: boolean;
  fromCache?: boolean;
  duplicatePrevented?: boolean;
  rateLimited?: boolean;
  reason?: string;
  signedUrl?: string | null;
  sdkReady?: boolean;
  query?: CarImagesVehicleQuery;
  renderKey?: string;
  persistedRef?: CarImagesPersistedRef;
}

declare global {
  interface Window {
    __troppaCarImagesSdkLoaded?: boolean;
    __troppaCarImagesSdkPromise?: Promise<boolean>;
    CI_API_KEY?: string;
    CI_BASE_URL?: string;
  }
}

const ALLOWED_SDK_HOSTS = new Set(['carimagesapi.com', 'www.carimagesapi.com']);
const CONFIG_STORAGE_TTL_MS = 10 * 60 * 1000;
const RESOLVE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const LOCAL_RESOLVE_STORAGE_KEY = 'troppa_carimages_verified_v1';

let cachedSdkConfig: { value: CarImagesPublicSdkConfig; fetchedAt: number } | null = null;
let inFlightConfigPromise: Promise<CarImagesPublicSdkConfig> | null = null;

const inMemoryResolveCache = new Map<
  string,
  { value: CarImagesResolve2DResponse; expiresAt: number }
>();
const inFlightResolvePromises = new Map<string, Promise<CarImagesResolve2DResponse>>();

export function isAllowedCarImagesSdkUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_SDK_HOSTS.has(host) || host.endsWith('.carimagesapi.com');
  } catch {
    return false;
  }
}

function readLocalResolveCache(renderKey: string): CarImagesResolve2DResponse | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_RESOLVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<
      string,
      { value: CarImagesResolve2DResponse; expiresAt: number }
    >;
    const entry = parsed?.[renderKey];
    if (!entry || typeof entry.expiresAt !== 'number' || entry.expiresAt <= Date.now()) {
      return null;
    }
    return entry.value ?? null;
  } catch {
    return null;
  }
}

function writeLocalResolveCache(renderKey: string, value: CarImagesResolve2DResponse): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(LOCAL_RESOLVE_STORAGE_KEY);
    const parsed: Record<string, { value: CarImagesResolve2DResponse; expiresAt: number }> = raw
      ? (JSON.parse(raw) as Record<
          string,
          { value: CarImagesResolve2DResponse; expiresAt: number }
        >)
      : {};
    // Strip any short-lived signed URL before persisting to localStorage
    const safeValue: CarImagesResolve2DResponse = {
      ok: value.ok,
      configured: value.configured,
      found: value.found,
      reason: value.reason,
      sdkReady: value.sdkReady,
      query: value.query,
      renderKey: value.renderKey,
      persistedRef: value.persistedRef,
    };
    parsed[renderKey] = {
      value: safeValue,
      expiresAt: Date.now() + RESOLVE_CACHE_TTL_MS,
    };
    // Keep cache compact (max 60 entries)
    const keys = Object.keys(parsed);
    if (keys.length > 60) {
      keys
        .sort((a, b) => (parsed[a]?.expiresAt ?? 0) - (parsed[b]?.expiresAt ?? 0))
        .slice(0, keys.length - 60)
        .forEach((k) => delete parsed[k]);
    }
    window.localStorage.setItem(LOCAL_RESOLVE_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Fetches public, non-secret CarImages SDK config from Troppa's backend ONCE per session.
 * CARIMAGES_API_SECRET is never returned or exposed to the browser.
 */
export async function fetchCarImagesPublicSdkConfig(): Promise<CarImagesPublicSdkConfig> {
  if (cachedSdkConfig && Date.now() - cachedSdkConfig.fetchedAt < CONFIG_STORAGE_TTL_MS) {
    return cachedSdkConfig.value;
  }
  if (inFlightConfigPromise) {
    return inFlightConfigPromise;
  }

  inFlightConfigPromise = (async () => {
    try {
      const resp = await fetch('/api/v1/carimages/sdk-config', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!resp.ok) {
        return {
          enabled: false,
          configured: false,
          sdkUrl: 'https://carimagesapi.com/assets/js/carimages.js',
          publicApiKey: null,
          allowBrowserSdk: false,
          allowPermanentAssetStorage: false,
          defaultFormat: 'webp',
          defaultWidth: 800,
        } satisfies CarImagesPublicSdkConfig;
      }
      const data = (await resp.json()) as Partial<CarImagesPublicSdkConfig>;
      const config: CarImagesPublicSdkConfig = {
        enabled: data.enabled === true,
        configured: data.configured === true,
        sdkUrl:
          typeof data.sdkUrl === 'string' && isAllowedCarImagesSdkUrl(data.sdkUrl)
            ? data.sdkUrl
            : 'https://carimagesapi.com/assets/js/carimages.js',
        publicApiKey:
          typeof data.publicApiKey === 'string' && data.publicApiKey.trim().length > 0
            ? data.publicApiKey.trim()
            : null,
        allowBrowserSdk: data.allowBrowserSdk === true,
        allowPermanentAssetStorage: data.allowPermanentAssetStorage === true,
        defaultFormat:
          data.defaultFormat === 'png' || data.defaultFormat === 'jpg'
            ? data.defaultFormat
            : 'webp',
        defaultWidth:
          typeof data.defaultWidth === 'number' && Number.isFinite(data.defaultWidth)
            ? Math.min(1200, Math.max(200, Math.round(data.defaultWidth)))
            : 800,
      };
      cachedSdkConfig = { value: config, fetchedAt: Date.now() };
      return config;
    } catch {
      return {
        enabled: false,
        configured: false,
        sdkUrl: 'https://carimagesapi.com/assets/js/carimages.js',
        publicApiKey: null,
        allowBrowserSdk: false,
        allowPermanentAssetStorage: false,
        defaultFormat: 'webp',
        defaultWidth: 800,
      } satisfies CarImagesPublicSdkConfig;
    } finally {
      inFlightConfigPromise = null;
    }
  })();

  return inFlightConfigPromise;
}

/**
 * Loads the official CarImages JavaScript SDK (`https://carimagesapi.com/assets/js/carimages.js`)
 * strictly ONCE during the entire browser application lifecycle using the official
 * `<script src="..." data-api-key="..." async>` pattern.
 */
export async function ensureCarImagesSdkLoaded(
  preloadedConfig?: CarImagesPublicSdkConfig
): Promise<{ loaded: boolean; config: CarImagesPublicSdkConfig }> {
  const config = preloadedConfig ?? (await fetchCarImagesPublicSdkConfig());
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !config.enabled ||
    !config.allowBrowserSdk ||
    !config.publicApiKey ||
    !isAllowedCarImagesSdkUrl(config.sdkUrl)
  ) {
    return { loaded: false, config };
  }

  if (window.__troppaCarImagesSdkLoaded) {
    return { loaded: true, config };
  }

  if (window.__troppaCarImagesSdkPromise) {
    const loaded = await window.__troppaCarImagesSdkPromise;
    return { loaded, config };
  }

  const existing = document.querySelector<HTMLScriptElement>(
    'script[data-troppa-carimages-sdk="true"], script[src*="carimages.js"]'
  );
  if (existing) {
    window.__troppaCarImagesSdkLoaded = true;
    return { loaded: true, config };
  }

  window.__troppaCarImagesSdkPromise = new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.src = config.sdkUrl;
    script.async = true;
    script.setAttribute('data-api-key', config.publicApiKey!);
    script.setAttribute('data-troppa-carimages-sdk', 'true');
    script.onload = () => {
      window.__troppaCarImagesSdkLoaded = true;
      resolve(true);
    };
    script.onerror = () => {
      window.__troppaCarImagesSdkPromise = undefined;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  const loaded = await window.__troppaCarImagesSdkPromise;
  return { loaded, config };
}

/**
 * Verifies with Troppa's backend (using CarImages `check: true` + HMAC/secret auth) whether an
 * exact 2D image exists for this normalized vehicle before allowing the SDK `<img>` to render.
 * Deduplicates concurrent calls and caches verified results so credits are never wasted.
 */
export async function resolveCarImages2DForVehicle(params: {
  normalized: CarImagesNormalizedResult;
  plate?: string;
  vehicleId?: string;
  authHeaders?: Record<string, string>;
  savedPersistedRef?: CarImagesPersistedRef | null;
}): Promise<CarImagesResolve2DResponse> {
  const { normalized, plate, vehicleId, authHeaders, savedPersistedRef } = params;
  if (!normalized.eligible || !normalized.query) {
    return {
      ok: false,
      configured: false,
      found: false,
      reason: normalized.reason ?? 'insufficient_specs',
    };
  }

  const renderKey = normalized.renderKey;

  // 1. Reuse permanently saved Firestore reference immediately when specs match (0 API calls)
  if (
    savedPersistedRef &&
    savedPersistedRef.provider === 'carimages_api' &&
    savedPersistedRef.renderKey === renderKey &&
    savedPersistedRef.verifiedFound
  ) {
    const config = await fetchCarImagesPublicSdkConfig();
    if (config.enabled) {
      const { loaded } = await ensureCarImagesSdkLoaded(config);
      return {
        ok: true,
        configured: true,
        found: true,
        fromCache: true,
        sdkReady: loaded,
        query: normalized.query,
        renderKey,
        persistedRef: savedPersistedRef,
      };
    }
  }

  // 2. Check in-memory cache
  const memHit = inMemoryResolveCache.get(renderKey);
  if (memHit && memHit.expiresAt > Date.now()) {
    return { ...memHit.value, fromCache: true };
  }

  // 3. Check localStorage cache
  const localHit = readLocalResolveCache(renderKey);
  if (localHit && localHit.configured) {
    inMemoryResolveCache.set(renderKey, {
      value: localHit,
      expiresAt: Date.now() + RESOLVE_CACHE_TTL_MS,
    });
    if (localHit.found) {
      const { loaded } = await ensureCarImagesSdkLoaded();
      return { ...localHit, sdkReady: loaded, fromCache: true };
    }
    return { ...localHit, fromCache: true };
  }

  // 4. Deduplicate concurrent calls for the same vehicle
  const existingInFlight = inFlightResolvePromises.get(renderKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const promise = (async (): Promise<CarImagesResolve2DResponse> => {
    try {
      const config = await fetchCarImagesPublicSdkConfig();
      if (!config.configured) {
        return {
          ok: false,
          configured: false,
          found: false,
          reason: 'carimages_not_configured',
          query: normalized.query!,
          renderKey,
        };
      }

      const resp = await fetch('/api/v1/carimages/resolve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify({
          vehicleType: normalized.query!.isMotorcycle ? 'moto' : 'carro',
          brand: normalized.query!.make,
          line: normalized.query!.model,
          model: normalized.query!.model,
          year: normalized.query!.year,
          color: normalized.query!.rawColor ?? normalized.query!.color ?? '',
          view: normalized.query!.view,
          width: normalized.query!.width,
          format: normalized.query!.format,
          plate: plate ?? '',
          vehicleId: vehicleId ?? '',
        }),
      });

      const data = (await resp.json().catch(() => null)) as CarImagesResolve2DResponse | null;
      if (!resp.ok || !data) {
        return {
          ok: false,
          configured: config.configured,
          found: false,
          rateLimited: resp.status === 429,
          reason: data?.reason ?? `http_${resp.status}`,
          query: normalized.query!,
          renderKey,
        };
      }

      let sdkReady = false;
      if (data.found && config.allowBrowserSdk) {
        const sdkState = await ensureCarImagesSdkLoaded(config);
        sdkReady = sdkState.loaded;
      }

      const enriched: CarImagesResolve2DResponse = {
        ...data,
        sdkReady,
        renderKey: data.renderKey ?? renderKey,
      };

      if (enriched.configured && !enriched.rateLimited) {
        inMemoryResolveCache.set(renderKey, {
          value: enriched,
          expiresAt: Date.now() + RESOLVE_CACHE_TTL_MS,
        });
        writeLocalResolveCache(renderKey, enriched);
      }

      return enriched;
    } catch {
      return {
        ok: false,
        configured: false,
        found: false,
        reason: 'network_error',
        query: normalized.query!,
        renderKey,
      };
    } finally {
      inFlightResolvePromises.delete(renderKey);
    }
  })();

  inFlightResolvePromises.set(renderKey, promise);
  return promise;
}

export function clearCarImagesSdkClientCachesForTest(): void {
  cachedSdkConfig = null;
  inFlightConfigPromise = null;
  inMemoryResolveCache.clear();
  inFlightResolvePromises.clear();
}
