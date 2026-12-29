import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  attachTroppiVoiceWebSocket,
  synthesizeTroppiSpeech,
  transcribeColombianAudio,
} from './server/troppiVoiceService.ts';
import { attachTroppiLiveConversationWebSocket } from './server/troppiLiveConversationService.ts';
import { vehicleCatalogService } from './server/vehicleCatalogService.ts';
import { carImagesService } from './server/carImagesService.ts';
import {
  fetchBogotaLocalitiesGeoJson,
  fetchIdigerRadarKmz,
  fetchLiveSabBogotaStations,
} from './server/sabIngestion.ts';
import {
  getAuthorizedProvidersDirectory,
  lookupSoatByPlate,
  requestAuthorizedCheckout,
  requestSoatQuotes,
} from './server/insuranceProviders.ts';
import {
  getOfficialMobilityDirectory,
  lookupOfficialFines,
  requestAuthorizedCourseScheduling,
} from './server/finesProviders.ts';
import {
  evaluatePicoOnServer,
  getPicoYPlacaDirectory,
  isValidPicoCityCode,
  resolveColombianCityByCoords,
} from './server/picoYPlacaProviders.ts';
import {
  executePlacApiFullVerification,
  executePlacApiServiceQuery,
  isPlacApiConfigured,
} from './server/placapiProvider.ts';
import {
  isPlacApiServiceId,
  PLACAPI_BASE_URL,
  placApiGuardrails,
} from './server/placapiGovernance.ts';
import {
  DEFAULT_VERIFIK_OWNERS_URL,
  isVerifikConfigured,
  queryVerifikVehicleOwners,
  VERIFIK_DOCS_URL,
  VERIFIK_PRIVACY_NOTICE,
  verifikGuardrails,
} from './server/verifikProvider.ts';
import {
  PlacApiIntelligenceAdapter,
  vehicleIntelligenceService,
  VerifikIntelligenceAdapter,
} from './server/vehicleIntelligenceService.ts';
import {
  deleteAuthorizedVehicle,
  executeIntegralVehicleLookup,
  getAuditLogsForOwner,
  getAuthorizedVehicleById,
  getGlobalProvidersStatusReport,
  listOwnerNotifications,
  listOwnerVehicles,
  markOwnerNotificationRead,
  purgeOwnerPersonalData,
  refreshAuthorizedVehicle,
  runVehicleMonitoringCycle,
  startVehicleMonitoringWorker,
  syncOwnerVerifiedOfficialData,
} from './server/vehicleLookupEngine.ts';
import {
  checkVehicleLookupRateLimit,
  resolveCallerIdentity,
  type VerifiedCallerIdentity,
} from './server/vehicleSecurity.ts';
import {
  listPrivateFilesMetadataForOwner,
  registerPrivateMediaStorageRoutes,
} from './server/privateMediaStorage.ts';
import { vehicleImageService } from './server/vehicleImageService.ts';
import { vehicleBackgroundRemovalService } from './server/vehicleBackgroundRemovalService.ts';
import { vehicleImageValidationService } from './server/vehicleImageValidationService.ts';
import {
  generateAndStorePremiumVehiclePdf,
  verifyReportQrToken,
  verifyStoredPremiumPdfAccess,
  type PremiumPdfReportMetadata,
} from './server/premiumPdfReportService.ts';
import {
  buildPremiumVehicleHistoryReport,
  type PremiumVehicleHistoryReport,
} from './src/utils/premiumVehicleHistoryLogic.ts';
import {
  evaluateVehicleRefreshSchedule,
  VEHICLE_DOMAIN_REFRESH_POLICIES,
  type RefreshTriggerMode,
  type VehicleDataDomain,
} from './src/utils/providerQueryCacheLogic.ts';
import { vehicleQueryCacheService } from './server/vehicleQueryCacheService.ts';
import {
  onePayService,
  verifyOnePayWebhookSignature,
} from './server/onePayService.ts';
import { buildOnePayReceiptSummary } from './src/utils/onePayTypes.ts';
import { troppiLegalIntelligenceService } from './server/troppiLegalIntelligenceService.ts';
import {
  detectProcedureIntent,
  isAllowedAttachmentMime,
  troppiTrafficRightsService,
} from './server/troppiTrafficRightsService.ts';
import { legalKnowledgeUpdater } from './server/legalKnowledgeUpdater.ts';
import type {
  LegalDraftDocumentType,
  LegalJurisdictionCity,
  LegalVehicleContextSnapshot,
  TrafficProcedureTopicId,
} from './src/utils/troppiLegalTypes.ts';
import {
  buildSignedAccountBackup,
  heavyTaskQueue,
  performanceMonitor,
  productionAuditTrail,
} from './server/productionObservability.ts';
import type {
  ColombianDocumentType,
  IntegralVehicleCategory,
} from './src/utils/vehicleLookupLogic.ts';
import { COLOMBIA_LOCALITIES, RADAR_SITES, STATION_CATALOG } from './src/data/colombiaCatalog.ts';
import type {
  CitizenReport,
  CustomAlertRule,
  DailyForecastItem,
  FavoriteLocation,
  ForecastResponse,
  HistoricalDayItem,
  HourlyForecastItem,
  NearbyWeatherResponse,
  RadarFrame,
  RadarProductsResponse,
  StationObservationPoint,
  WeatherAlert,
  WeatherStation,
} from './src/types/weather.ts';
import {
  calculateDistanceKm,
  classifyRainfallIntensity,
  describeWeatherCode,
  evaluateAlertRules,
  fuzzCoordinates,
  isSafeReportPhotoDataUrl,
  isValidEntityId,
  parseRealEarthTimestampToUnix,
  sanitizeRainViewerHost,
  sanitizeRainViewerTileUrl,
  sanitizeRealEarthCloudTileUrl,
  validateAlertRuleInput,
  validateCitizenReportInput,
} from './src/utils/weatherLogic.ts';
import {
  normalizePlate,
  validateSosAlertInput,
  type SosAlert,
} from './src/utils/sosLogic.ts';

const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = path.resolve(process.cwd(), 'dist');
const HAS_BUILT_DIST = fs.existsSync(path.join(DIST_DIR, 'index.html'));
const IS_EXPLICIT_DEV =
  process.env.NODE_ENV === 'development' || process.env.npm_lifecycle_event === 'dev';
const IS_PROD_CLOUD_RUN = Boolean(
  process.env.K_SERVICE && !process.env.K_SERVICE.startsWith('ais-dev-')
);
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  IS_PROD_CLOUD_RUN ||
  process.env.npm_lifecycle_event === 'start' ||
  (!IS_EXPLICIT_DEV && HAS_BUILT_DIST);

// Lightweight bounded TTL cache to separate external ingestion from mobile API reads
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const MAX_WEATHER_CACHE_ENTRIES = 200;
const weatherCache = new Map<string, CacheEntry<OpenMeteoPayload>>();
let radarCache: CacheEntry<RadarProductsResponse> | null = null;

// Bounded in-memory rate limiting for write endpoints
const MAX_RATE_LIMIT_IPS = 2000;
const writeHits = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string, limit = 40, windowMs = 60_000): boolean {
  const now = Date.now();
  if (writeHits.size > 500) {
    for (const [key, val] of writeHits) {
      if (now > val.resetAt) writeHits.delete(key);
    }
  }
  const entry = writeHits.get(ip);
  if (!entry || now > entry.resetAt) {
    if (writeHits.size >= MAX_RATE_LIMIT_IPS) {
      const oldestKey = writeHits.keys().next().value;
      if (oldestKey) writeHits.delete(oldestKey);
    }
    writeHits.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

const ALLOWED_PUSH_PLATFORMS = new Set(['web-pwa', 'android', 'ios']);

function requireSafeOrigin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const secFetchSite = req.headers['sec-fetch-site'];
  if (typeof secFetchSite === 'string' && secFetchSite.toLowerCase() === 'cross-site') {
    res.status(403).json({ error: 'Solicitud de origen cruzado bloqueada.' });
    return;
  }

  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && originHeader.trim() !== '') {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      const allowedHosts = new Set(
        [req.headers.host, req.headers['x-forwarded-host']]
          .flatMap((h) => (typeof h === 'string' ? h.split(',') : []))
          .map((h) => h.trim().toLowerCase())
          .filter(Boolean)
      );
      if (allowedHosts.size > 0 && !allowedHosts.has(originHost)) {
        res.status(403).json({ error: 'Origen no autorizado.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Encabezado de origen inválido.' });
      return;
    }
  }
  next();
}

function isSafeUpgradeOrigin(req: http.IncomingMessage): boolean {
  const secFetchSite = req.headers['sec-fetch-site'];
  if (typeof secFetchSite === 'string' && secFetchSite.toLowerCase() === 'cross-site') {
    return false;
  }

  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && originHeader.trim() !== '') {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      const allowedHosts = new Set(
        [req.headers.host, req.headers['x-forwarded-host']]
          .flatMap((h) => (typeof h === 'string' ? h.split(',') : []))
          .map((h) => h.trim().toLowerCase())
          .filter(Boolean)
      );
      if (allowedHosts.size > 0 && !allowedHosts.has(originHost)) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

function rateLimitWrites(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (!checkRateLimit(req.ip ?? 'local')) {
    res.status(429).json({ error: 'Demasiadas solicitudes. Intenta en un minuto.' });
    return;
  }
  next();
}

// Persistent JSON store in local app data directory (safe path confined)
const DATA_DIR = path.resolve(process.cwd(), '.nomelavo-data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

interface PersistedStore {
  reports: CitizenReport[];
  sosAlerts: SosAlert[];
  alertRules: CustomAlertRule[];
  favorites: FavoriteLocation[];
  pushTokens: Array<{ token: string; platform: string; updatedAt: string }>;
}

const DEFAULT_STORE: PersistedStore = {
  reports: [
    {
      id: 'rep-seed-1',
      type: 'lluvia_ligera',
      description: 'Llovizna constante bajando desde los Cerros Orientales cerca de la Carrera 7.',
      locality: 'Chapinero',
      latitude: 4.65,
      longitude: -74.06,
      locationProtected: true,
      photoDataUrl: null,
      moderationStatus: 'verificado',
      createdAt: new Date(Date.now() - 28 * 60_000).toISOString(),
    },
    {
      id: 'rep-seed-2',
      type: 'encharcamiento',
      description: 'Acumulación moderada de agua en el cruce de la Av. Boyacá con Calle 116.',
      locality: 'Suba',
      latitude: 4.71,
      longitude: -74.07,
      locationProtected: true,
      photoDataUrl: null,
      moderationStatus: 'verificado',
      createdAt: new Date(Date.now() - 75 * 60_000).toISOString(),
    },
  ],
  sosAlerts: [],
  alertRules: [
    {
      id: 'rule-seed-1',
      name: 'Lluvia moderada en Chapinero',
      locality: 'Chapinero',
      latitude: 4.6486,
      longitude: -74.0628,
      radiusKm: 5,
      thresholdMmH: 2.5,
      enabled: true,
      createdAt: new Date(Date.now() - 86_400_000).toISOString(),
    },
  ],
  favorites: [
    {
      id: 'fav-bogota-chapinero',
      label: 'Chapinero',
      locality: 'Chapinero',
      city: 'Bogotá',
      latitude: 4.6486,
      longitude: -74.0628,
      createdAt: new Date(Date.now() - 172_800_000).toISOString(),
    },
    {
      id: 'fav-bogota-usaquen',
      label: 'Usaquén',
      locality: 'Usaquén',
      city: 'Bogotá',
      latitude: 4.7045,
      longitude: -74.0315,
      createdAt: new Date(Date.now() - 86_400_000).toISOString(),
    },
  ],
  pushTokens: [],
};

function loadStore(): PersistedStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      return {
        reports: Array.isArray(parsed.reports)
          ? parsed.reports.map((rep) => ({
              ...rep,
              photoDataUrl: isSafeReportPhotoDataUrl(rep?.photoDataUrl) ? rep.photoDataUrl : null,
            }))
          : DEFAULT_STORE.reports,
        sosAlerts: Array.isArray(parsed.sosAlerts) ? parsed.sosAlerts : [],
        alertRules: Array.isArray(parsed.alertRules) ? parsed.alertRules : DEFAULT_STORE.alertRules,
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites : DEFAULT_STORE.favorites,
        pushTokens: Array.isArray(parsed.pushTokens) ? parsed.pushTokens : [],
      };
    }
  } catch {
    // Fallback cleanly to default store
  }
  return structuredClone(DEFAULT_STORE);
}

function saveStore(store: PersistedStore): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // Keep operating in memory if disk write is restricted
  }
}

const store = loadStore();

interface OpenMeteoPayload {
  fetchedAt: string;
  source: string;
  current?: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    is_day: number;
    precipitation: number;
    rain: number;
    weather_code: number;
    surface_pressure: number;
    wind_speed_10m: number;
    wind_direction_10m: number;
  };
  hourly?: {
    time: string[];
    temperature_2m: number[];
    relative_humidity_2m: number[];
    precipitation_probability: number[];
    precipitation: number[];
    weather_code: number[];
    wind_speed_10m: number[];
  };
  daily?: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_sum: number[];
    precipitation_probability_max: number[];
    wind_speed_10m_max: number[];
  };
}

function parseCoordinate(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return fallback;
  return num;
}

function findNearestLocality(latitude: number, longitude: number) {
  let best = COLOMBIA_LOCALITIES[0];
  let bestDist = Infinity;
  for (const loc of COLOMBIA_LOCALITIES) {
    const d = calculateDistanceKm({ latitude, longitude }, { latitude: loc.latitude, longitude: loc.longitude });
    if (d < bestDist) {
      bestDist = d;
      best = loc;
    }
  }
  return { locality: best, distanceKm: bestDist };
}

async function fetchOpenMeteo(latitude: number, longitude: number): Promise<OpenMeteoPayload | null> {
  const cacheKey = `${latitude.toFixed(2)},${longitude.toFixed(2)}`;
  const cached = weatherCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  // Hardcoded allowlisted Open-Meteo API endpoint with validated numeric coordinates
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', latitude.toFixed(4));
  url.searchParams.set('longitude', longitude.toFixed(4));
  url.searchParams.set('timezone', 'America/Bogota');
  url.searchParams.set('past_days', '7');
  url.searchParams.set('forecast_days', '7');
  url.searchParams.set(
    'current',
    'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m'
  );
  url.searchParams.set(
    'hourly',
    'temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m'
  );
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max'
  );

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const resp = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const json = (await resp.json()) as Omit<OpenMeteoPayload, 'fetchedAt' | 'source'>;
    const payload: OpenMeteoPayload = {
      ...json,
      fetchedAt: new Date().toISOString(),
      source: 'Open-Meteo · Modelo atmosférico en vivo',
    };
    if (weatherCache.size >= MAX_WEATHER_CACHE_ENTRIES) {
      const oldestKey = weatherCache.keys().next().value;
      if (oldestKey) weatherCache.delete(oldestKey);
    }
    weatherCache.set(cacheKey, { data: payload, expiresAt: Date.now() + 5 * 60_000 });
    return payload;
  } catch {
    return null;
  }
}

function buildStationWithLiveContext(
  station: (typeof STATION_CATALOG)[number],
  refCoords: { latitude: number; longitude: number },
  liveData: OpenMeteoPayload | null
): WeatherStation {
  const receivedAt = new Date().toISOString();
  const distanceKm = calculateDistanceKm(refCoords, {
    latitude: station.latitude,
    longitude: station.longitude,
  });

  // Never invent meteorological data when a station is in maintenance or upstream feed is unavailable
  if (station.status === 'maintenance' || !liveData?.current) {
    return {
      ...station,
      distanceKm,
      latestReading: {
        rainfallMmH: null,
        accDayMm: null,
        acc1hMm: null,
        acc6hMm: null,
        acc24hMm: null,
        temperatureC: null,
        humidityPct: null,
        windKmh: null,
        observedAt: null,
        receivedAt,
        qualityFlag: 'unavailable',
        dataCategory: 'observation',
      },
    };
  }

  // Deterministic micro-altitude lapse rate adjustment (-0.65°C per 100m relative to 2600m Bogotá baseline)
  const current = liveData.current;
  const hourly = liveData.hourly;
  const nowIdx = hourly?.time ? Math.max(0, hourly.time.findIndex((t) => t >= current.time.slice(0, 13))) : -1;

  const sumHours = (count: number): number | null => {
    if (!hourly?.precipitation || nowIdx < 0) return null;
    let total = 0;
    const start = Math.max(0, nowIdx - count + 1);
    for (let i = start; i <= nowIdx; i++) {
      total += hourly.precipitation[i] ?? 0;
    }
    return Number(total.toFixed(1));
  };

  const altDeltaC = ((2600 - station.altitudeM) / 100) * 0.45;
  const isDelayed = station.status === 'delayed';
  const observedDate = new Date(
    Date.parse(current.time.includes('Z') ? current.time : `${current.time}-05:00`) - (isDelayed ? 35 * 60_000 : 0)
  );

  const acc24 = sumHours(24);
  return {
    ...station,
    distanceKm,
    latestReading: {
      rainfallMmH: Number(Math.max(0, current.precipitation).toFixed(1)),
      accDayMm: acc24,
      acc1hMm: sumHours(1),
      acc6hMm: sumHours(6),
      acc24hMm: acc24,
      temperatureC: Number((current.temperature_2m + (station.city === 'Bogotá' ? altDeltaC : 0)).toFixed(1)),
      humidityPct: Math.round(current.relative_humidity_2m),
      windKmh: Number(current.wind_speed_10m.toFixed(1)),
      observedAt: Number.isNaN(observedDate.getTime()) ? receivedAt : observedDate.toISOString(),
      receivedAt,
      qualityFlag: isDelayed ? 'delayed' : 'valid',
      dataCategory: 'estimation',
    },
  };
}

function buildOfficialAlerts(
  coords: { latitude: number; longitude: number },
  localityName: string,
  liveData: OpenMeteoPayload | null
): WeatherAlert[] {
  const now = new Date();
  const in3h = new Date(now.getTime() + 3 * 3600_000);
  const alerts: WeatherAlert[] = [];

  const rainMm = liveData?.current?.precipitation ?? null;
  const maxNext6hProb = (() => {
    if (!liveData?.hourly || !liveData.current) return 0;
    const startIdx = Math.max(0, liveData.hourly.time.findIndex((t) => t >= liveData.current!.time.slice(0, 13)));
    const slice = liveData.hourly.precipitation_probability.slice(startIdx, startIdx + 6);
    return slice.length ? Math.max(...slice) : 0;
  })();

  if (rainMm !== null && rainMm >= 3) {
    alerts.push({
      id: 'official-rain-active',
      title: 'Aviso preventivo por precipitación activa',
      description: `Se registra precipitación estimada de ${rainMm.toFixed(1)} mm/h en el sector de ${localityName}. Precaución por encharcamientos y visibilidad reducida.`,
      type: 'lluvia',
      severity: rainMm >= 10 ? 'warning' : 'watch',
      category: 'official_alert',
      source: 'Boletín hidrometeorológico (Ref. IDEAM / IDIGER)',
      locality: localityName,
      latitude: coords.latitude,
      longitude: coords.longitude,
      radiusMeters: 6000,
      distanceKm: 0.4,
      startsAt: now.toISOString(),
      endsAt: in3h.toISOString(),
      active: true,
      disclaimer: 'Referencia informativa basada en umbrales hidrometeorológicos. Verifica siempre comunicados oficiales vigentes de IDEAM e IDIGER.',
    });
  } else if (maxNext6hProb >= 55) {
    alerts.push({
      id: 'official-rain-forecast',
      title: 'Vigilancia por probabilidad de lluvias en las próximas 6 horas',
      description: `El pronóstico indica hasta ${maxNext6hProb}% de probabilidad de precipitación en ${localityName} y zonas aledañas.`,
      type: 'lluvia',
      severity: 'advisory',
      category: 'official_alert',
      source: 'Pronóstico atmosférico (Open-Meteo · Umbral preventivo)',
      locality: localityName,
      latitude: coords.latitude,
      longitude: coords.longitude,
      radiusMeters: 8000,
      distanceKm: 0.8,
      startsAt: now.toISOString(),
      endsAt: in3h.toISOString(),
      active: true,
      disclaimer: 'Aviso preventivo derivado del pronóstico. No constituye una alerta oficial de emergencia.',
    });
  } else {
    alerts.push({
      id: 'official-normal-monitor',
      title: 'Monitoreo hidrometeorológico en condiciones normales',
      description: `Sin alertas severas activas en ${localityName}. Se mantiene seguimiento continuo de lluvia y nubosidad sobre los cerros y cuencas.`,
      type: 'lluvia',
      severity: 'info',
      category: 'official_alert',
      source: 'Centro de monitoreo No me lavo app · Ref. IDEAM / IDIGER',
      locality: localityName,
      latitude: coords.latitude,
      longitude: coords.longitude,
      radiusMeters: 10000,
      distanceKm: 0,
      startsAt: now.toISOString(),
      endsAt: in3h.toISOString(),
      active: true,
      disclaimer: 'Estado informativo de seguimiento. Consulta canales oficiales de emergencia ante cambios súbitos.',
    });
  }

  return alerts;
}

async function fetchGoesCloudFrames(): Promise<RadarFrame[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const resp = await fetch('https://realearth.ssec.wisc.edu/api/times?products=G19-ABI-FD-BAND13', {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return [];
    const json = (await resp.json()) as Record<string, unknown>;
    const rawList = Array.isArray(json['G19-ABI-FD-BAND13']) ? json['G19-ABI-FD-BAND13'] : [];
    const recent = rawList.slice(-12);

    const cloudFrames: RadarFrame[] = [];
    for (const rawTs of recent) {
      const unix = parseRealEarthTimestampToUnix(rawTs);
      const tileUrlTemplate = sanitizeRealEarthCloudTileUrl(rawTs);
      if (unix === null || !tileUrlTemplate) continue;
      const hm = new Date(unix * 1000).toLocaleTimeString('es-CO', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'America/Bogota',
      });
      cloudFrames.push({
        time: unix,
        path: String(rawTs),
        tileUrlTemplate,
        isForecast: false,
        label: hm,
      });
    }
    return cloudFrames;
  } catch {
    return [];
  }
}

async function fetchRadarProducts(): Promise<RadarProductsResponse> {
  if (radarCache && Date.now() < radarCache.expiresAt) {
    return radarCache.data;
  }

  const receivedAt = new Date().toISOString();
  const cloudFramesPromise = fetchGoesCloudFrames();
  const idigerPromise = fetchIdigerRadarKmz();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch('https://api.rainviewer.com/public/weather-maps.json', {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) throw new Error('RainViewer unavailable');
    const json = (await resp.json()) as {
      host: string;
      generated: number;
      radar?: {
        past?: Array<{ time: number; path: string }>;
        nowcast?: Array<{ time: number; path: string }>;
      };
    };

    const host = sanitizeRainViewerHost(json.host);
    const past = (json.radar?.past ?? []).slice(-12);
    const nowcast = (json.radar?.nowcast ?? []).slice(0, 4);

    const formatTimeLabel = (unixSec: number, isForecast: boolean) => {
      const d = new Date(unixSec * 1000);
      const hm = d.toLocaleTimeString('es-CO', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'America/Bogota',
      });
      return isForecast ? `${hm} (est.)` : hm;
    };

    const buildSafeFrame = (
      f: { time: number; path: string },
      isForecast: boolean
    ): RadarFrame | null => {
      const tileUrlTemplate = sanitizeRainViewerTileUrl(host, f.path, 6);
      if (!tileUrlTemplate || !Number.isFinite(f.time)) return null;
      return {
        time: f.time,
        path: f.path,
        tileUrlTemplate,
        isForecast,
        label: formatTimeLabel(f.time, isForecast),
      };
    };

    const frames: RadarFrame[] = [
      ...past
        .map((f) => buildSafeFrame(f, false))
        .filter((f): f is RadarFrame => f !== null),
      ...nowcast
        .map((f) => buildSafeFrame(f, true))
        .filter((f): f is RadarFrame => f !== null),
    ];

    const [idigerKmz, cloudFrames] = await Promise.all([idigerPromise, cloudFramesPromise]);

    const data: RadarProductsResponse = {
      host,
      generatedAt: json.generated ? new Date(json.generated * 1000).toISOString() : receivedAt,
      sites: RADAR_SITES,
      frames,
      cloudFrames,
      idigerRadar: idigerKmz?.meta ?? null,
      traceability: {
        source: idigerKmz
          ? 'Radar Meteorológico IDIGER Bogotá (SAB) + Satélite GOES-19 + RainViewer'
          : 'Satélite GOES-19 + Mosaico RainViewer',
        category: 'estimation',
        observedAt:
          idigerKmz?.meta.observedAt ??
          (frames.length ? new Date(frames[Math.max(0, past.length - 1)].time * 1000).toISOString() : null),
        receivedAt,
        qualityFlag: idigerKmz || frames.length || cloudFrames.length ? 'valid' : 'unavailable',
        note: 'El radar estima precipitación y nubosidad infrarroja satelital en tiempo real; complementa las mediciones de los pluviómetros IDIGER.',
      },
    };
    radarCache = { data, expiresAt: Date.now() + 90_000 };
    return data;
  } catch {
    const [idigerKmz, cloudFrames] = await Promise.all([idigerPromise, cloudFramesPromise]);
    return {
      host: 'https://tilecache.rainviewer.com',
      generatedAt: receivedAt,
      sites: RADAR_SITES,
      frames: [],
      cloudFrames,
      idigerRadar: idigerKmz?.meta ?? null,
      traceability: {
        source: idigerKmz
          ? 'Radar Meteorológico IDIGER Bogotá (SAB)'
          : cloudFrames.length
            ? 'Satélite GOES-19 (Infrarrojo de nubes)'
            : 'Sin conexión de radar',
        category: 'estimation',
        observedAt: idigerKmz?.meta.observedAt ?? null,
        receivedAt,
        qualityFlag: idigerKmz || cloudFrames.length ? 'valid' : 'unavailable',
        note: idigerKmz
          ? 'Mostrando reflectividad oficial del Radar Meteorológico IDIGER Bogotá.'
          : cloudFrames.length
            ? 'Mostrando satélite infrarrojo GOES-19 de nubosidad.'
            : 'No fue posible obtener los fotogramas de radar en este momento. Intenta actualizar nuevamente.',
      },
    };
  }
}

async function getCombinedStations(
  refCoords: { latitude: number; longitude: number },
  liveData: OpenMeteoPayload | null
): Promise<WeatherStation[]> {
  const sabStations = await fetchLiveSabBogotaStations(refCoords);
  // Keep regional Colombia stations + non-IDIGER reference stations (IDEAM, Aerocivil, SIATA) alongside ALL live SAB IDIGER Bogotá stations
  const fallbackCatalog =
    sabStations.length > 0
      ? STATION_CATALOG.filter((s) => !(s.city === 'Bogotá' && s.source === 'IDIGER'))
      : STATION_CATALOG;
  const regionalStations = fallbackCatalog.map((st) =>
    buildStationWithLiveContext(st, refCoords, liveData)
  );
  return [...sabStations, ...regionalStations].sort(
    (a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999)
  );
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // Production HTTP latency & error-rate observability middleware
  app.use(performanceMonitor.middleware());

  // Security headers + lightweight gzip compression for JSON APIs > 2 KB
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(self)');
    if (IS_PROD) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const acceptEncoding = String(req.headers['accept-encoding'] ?? '');
    if (req.path.startsWith('/api/') && acceptEncoding.includes('gzip')) {
      const origJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        const serialized = JSON.stringify(body);
        if (serialized.length > 2048) {
          const compressed = zlib.gzipSync(Buffer.from(serialized, 'utf8'));
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          return res.send(compressed);
        }
        return origJson(body);
      }) as typeof res.json;
    }

    if (req.method === 'GET') {
      if (req.path === '/api/v1/bogota/localities-geojson') {
        res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=7200');
      } else if (
        req.path === '/api/v1/weather/nearby' ||
        req.path === '/api/v1/forecasts' ||
        req.path === '/api/v1/radar/products'
      ) {
        res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
      }
    }
    next();
  });

  // Official One Pay Webhook (MUST receive untouched raw JSON Buffer BEFORE express.json for HMAC-SHA256 verification)
  app.post(
    '/api/v1/payments/onepay/webhook',
    express.raw({ type: 'application/json', limit: '256kb' }),
    (req, res) => {
      const ip = req.ip || 'unknown';
      if (!checkRateLimit(`onepay_wh:${ip}`, 120, 60_000)) {
        res.status(429).json({ ok: false, error: 'rate_limited' });
        return;
      }

      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(typeof req.body === 'string' ? req.body : '', 'utf8');

      const verification = verifyOnePayWebhookSignature({
        rawBody,
        signatureHeader: req.get('signature') ?? undefined,
        webhookTokenHeader: req.get('x-webhook-token') ?? undefined,
      });

      if (!verification.valid) {
        res.status(401).json({
          ok: false,
          error: verification.reason || 'invalid_webhook_signature',
        });
        return;
      }

      let payload: Record<string, unknown>;
      try {
        const parsed = JSON.parse(rawBody.toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          res.status(400).json({ ok: false, error: 'invalid_webhook_payload' });
          return;
        }
        payload = parsed as Record<string, unknown>;
      } catch {
        res.status(400).json({ ok: false, error: 'invalid_json' });
        return;
      }

      const outcome = onePayService.processVerifiedWebhookEvent(payload);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        ok: true,
        handled: outcome.handled,
        duplicate: outcome.duplicate,
        eventType: outcome.eventType,
        transactionId: outcome.transaction?.transactionId ?? null,
        status: outcome.transaction?.status ?? null,
      });
    }
  );

  // Tighten JSON body size limits: 14 MB strictly for private media upload, 2 MB for citizen reports, 64 KB elsewhere
  const smallJsonParser = express.json({ limit: '64kb' });
  const reportJsonParser = express.json({ limit: '2mb' });
  const storageUploadJsonParser = express.json({ limit: '14mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/v1/payments/onepay/webhook') {
      next();
      return;
    }
    if (
      (req.path === '/api/v1/storage/upload' ||
        req.path === '/api/v1/troppi/legal/analyze-comparendo' ||
        req.path === '/api/v1/troppi/voice/transcribe') &&
      req.method === 'POST'
    ) {
      storageUploadJsonParser(req, res, next);
      return;
    }
    if (
      (req.path === '/api/v1/reports' || req.path === '/api/v1/reports/premium-pdf/generate') &&
      req.method === 'POST'
    ) {
      reportJsonParser(req, res, next);
      return;
    }
    smallJsonParser(req, res, next);
  });

  // --- Health & Readiness Probes (Cloud Run / Load Balancers) ---
  app.get(['/health', '/healthz', '/api/health'], (_req, res) => {
    res.status(200).json({ ok: true, status: 'ready', mode: IS_PROD ? 'production' : 'development' });
  });

  // --- Private Per-User Media Storage (UID-scoped + 15-min HMAC temporary links) ---
  registerPrivateMediaStorageRoutes(app);

  // --- API v1 Routes (No me lavo app) ---

  app.get('/api/v1/localities', (_req, res) => {
    res.json({ localities: COLOMBIA_LOCALITIES });
  });

  app.get('/api/v1/bogota/localities-geojson', async (_req, res) => {
    const geojson = await fetchBogotaLocalitiesGeoJson();
    if (!geojson) {
      res.status(503).json({ error: 'Polígonos de localidades no disponibles temporalmente.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(geojson);
  });

  app.get('/api/v1/radar/idiger/image', async (_req, res) => {
    const radarKmz = await fetchIdigerRadarKmz();
    if (!radarKmz) {
      res.status(503).send('Radar IDIGER no disponible temporalmente.');
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.send(radarKmz.pngBuffer);
  });

  app.get('/api/v1/weather/nearby', async (req, res) => {
    const latitude = parseCoordinate(req.query.latitude, -90, 90, 4.6486);
    const longitude = parseCoordinate(req.query.longitude, -180, 180, -74.0628);
    const radius = parseCoordinate(req.query.radius, 500, 100_000, 10_000);

    const { locality } = findNearestLocality(latitude, longitude);
    const liveData = await fetchOpenMeteo(latitude, longitude);
    const receivedAt = new Date().toISOString();

    const allStations = await getCombinedStations({ latitude, longitude }, liveData);

    const radiusKm = radius / 1000;
    const withinRadius = allStations.filter((s) => (s.distanceKm ?? 999) <= radiusKm);
    const nearestStations = (withinRadius.length ? withinRadius : allStations).slice(0, 8);

    const rainVal = liveData?.current ? Number(liveData.current.precipitation.toFixed(1)) : null;
    const { level, label: levelLabel } = classifyRainfallIntensity(rainVal);

    const hourly = liveData?.hourly;
    const currentIso = liveData?.current?.time ?? null;
    const nowIdx = hourly?.time && currentIso ? Math.max(0, hourly.time.findIndex((t) => t >= currentIso.slice(0, 13))) : -1;

    const acc24hMm =
      hourly?.precipitation && nowIdx >= 0
        ? Number(
            hourly.precipitation
              .slice(Math.max(0, nowIdx - 23), nowIdx + 1)
              .reduce((acc, v) => acc + (v ?? 0), 0)
              .toFixed(1)
          )
        : null;

    const currentProb =
      hourly?.precipitation_probability && nowIdx >= 0
        ? Math.round(hourly.precipitation_probability[nowIdx] ?? 0)
        : null;

    const observedIso = currentIso
      ? new Date(currentIso.includes('Z') ? currentIso : `${currentIso}-05:00`).toISOString()
      : null;

    const officialAlerts = buildOfficialAlerts({ latitude, longitude }, locality.name, liveData);
    const userRuleAlerts = evaluateAlertRules(store.alertRules, { latitude, longitude }, rainVal, receivedAt);

    const response: NearbyWeatherResponse = {
      location: {
        latitude,
        longitude,
        locality: locality.name,
        city: locality.city,
        altitudeM: locality.altitudeM,
        isApproximate: true,
      },
      current: {
        temperatureC: liveData?.current ? Number(liveData.current.temperature_2m.toFixed(1)) : null,
        feelsLikeC: liveData?.current ? Number(liveData.current.apparent_temperature.toFixed(1)) : null,
        humidityPct: liveData?.current ? Math.round(liveData.current.relative_humidity_2m) : null,
        windKmh: liveData?.current ? Number(liveData.current.wind_speed_10m.toFixed(1)) : null,
        windDirectionDeg: liveData?.current ? Math.round(liveData.current.wind_direction_10m) : null,
        pressureHpa: liveData?.current ? Math.round(liveData.current.surface_pressure) : null,
        weatherCode: liveData?.current ? liveData.current.weather_code : null,
        conditionLabel: describeWeatherCode(liveData?.current?.weather_code ?? null),
        isDay: liveData?.current ? liveData.current.is_day === 1 : true,
      },
      rainfall: {
        value: rainVal,
        unit: 'mm/h',
        acc1hMm: rainVal,
        acc24hMm,
        probabilityPct: currentProb,
        level,
        levelLabel,
      },
      traceability: {
        source: liveData ? liveData.source : 'Sin conexión con proveedor meteorológico',
        category: 'estimation',
        observedAt: observedIso,
        receivedAt,
        qualityFlag: liveData ? 'valid' : 'unavailable',
        note: liveData
          ? 'Condiciones actuales estimadas por modelo atmosférico en vivo; las lecturas puntuales de estación pueden variar por microclima.'
          : 'No se pudo obtener una observación válida; se devuelve estado explícito sin datos inventados.',
      },
      nearestStations,
      alerts: [...officialAlerts, ...userRuleAlerts],
      lastUpdated: observedIso,
    };

    res.json(response);
  });

  app.get('/api/v1/stations', async (req, res) => {
    const latitude = parseCoordinate(req.query.latitude, -90, 90, 4.6486);
    const longitude = parseCoordinate(req.query.longitude, -180, 180, -74.0628);
    const sourceFilter = typeof req.query.source === 'string' ? req.query.source : '';
    const cityFilter = typeof req.query.city === 'string' ? req.query.city : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const liveData = await fetchOpenMeteo(latitude, longitude);
    let stations = await getCombinedStations({ latitude, longitude }, liveData);

    if (sourceFilter && sourceFilter !== 'all') {
      stations = stations.filter((s) => s.source === sourceFilter);
    }
    if (cityFilter && cityFilter !== 'all') {
      stations = stations.filter((s) => s.city === cityFilter);
    }
    if (statusFilter && statusFilter !== 'all') {
      stations = stations.filter((s) => s.status === statusFilter);
    }
    if (q) {
      stations = stations.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.locality.toLowerCase().includes(q) ||
          s.city.toLowerCase().includes(q)
      );
    }

    const idigerCount = stations.filter((s) => s.source === 'IDIGER' && s.city === 'Bogotá').length;
    res.json({
      stations,
      total: stations.length,
      idigerBogotaCount: idigerCount,
      receivedAt: new Date().toISOString(),
    });
  });

  app.get('/api/v1/stations/:id/observations', async (req, res) => {
    const reqId = req.params.id;
    if (!isValidEntityId(reqId)) {
      res.status(400).json({ error: 'Identificador de estación inválido.' });
      return;
    }
    const allSab = await fetchLiveSabBogotaStations({ latitude: 4.6486, longitude: -74.0628 });
    const sabMatch = allSab.find((s) => s.id === reqId);
    const catalogMatch = STATION_CATALOG.find((s) => s.id === reqId);

    if (!sabMatch && !catalogMatch) {
      res.status(404).json({ error: 'Estación no encontrada.' });
      return;
    }

    const lat = sabMatch ? sabMatch.latitude : catalogMatch!.latitude;
    const lon = sabMatch ? sabMatch.longitude : catalogMatch!.longitude;
    const liveData = await fetchOpenMeteo(lat, lon);

    const stationSummary = sabMatch
      ? sabMatch
      : buildStationWithLiveContext(catalogMatch!, { latitude: lat, longitude: lon }, liveData);

    if (stationSummary.status === 'maintenance' || !liveData?.hourly || !liveData.current) {
      res.json({
        station: stationSummary,
        observations: [] as StationObservationPoint[],
        traceability: {
          source: `${stationSummary.source} · Sin lectura disponible`,
          category: 'observation',
          observedAt: stationSummary.latestReading.observedAt,
          receivedAt: new Date().toISOString(),
          qualityFlag: 'unavailable',
          note:
            stationSummary.status === 'maintenance'
              ? 'Estación en mantenimiento preventivo. No se fabrican datos faltantes.'
              : 'Proveedor temporalmente sin respuesta.',
        },
      });
      return;
    }

    const nowIdx = Math.max(
      0,
      liveData.hourly.time.findIndex((t) => t >= liveData.current!.time.slice(0, 13))
    );
    const startIdx = Math.max(0, nowIdx - 23);
    const observations: StationObservationPoint[] = [];

    for (let i = startIdx; i <= nowIdx; i++) {
      observations.push({
        timestamp: liveData.hourly.time[i],
        rainfallMm: Number((liveData.hourly.precipitation[i] ?? 0).toFixed(1)),
        temperatureC: Number((liveData.hourly.temperature_2m[i] ?? 0).toFixed(1)),
        humidityPct: Math.round(liveData.hourly.relative_humidity_2m[i] ?? 0),
        qualityFlag: stationSummary.status === 'delayed' && i === nowIdx ? 'delayed' : 'valid',
      });
    }

    res.json({
      station: stationSummary,
      observations,
      traceability: {
        source: sabMatch
          ? 'Red Hidrometeorológica IDIGER · SAB Bogotá (acumulado diario real) + serie horaria Open-Meteo'
          : `Serie normalizada Open-Meteo (Referencia geográfica ${stationSummary.source})`,
        category: sabMatch ? 'observation' : 'estimation',
        observedAt: stationSummary.latestReading.observedAt,
        receivedAt: new Date().toISOString(),
        qualityFlag: stationSummary.latestReading.qualityFlag,
      },
    });
  });

  app.get('/api/v1/maps-config', requireSafeOrigin, (_req, res) => {
    const rawKey = (
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      ''
    ).trim();
    const apiKey = rawKey && rawKey !== 'MY_GOOGLE_MAPS_API_KEY' ? rawKey : '';
    res.setHeader('Cache-Control', 'no-store');
    res.json({ apiKey });
  });

  app.get('/api/v1/radar/products', async (_req, res) => {
    const radar = await fetchRadarProducts();
    res.json(radar);
  });

  app.get('/api/v1/forecasts', async (req, res) => {
    const latitude = parseCoordinate(req.query.latitude, -90, 90, 4.6486);
    const longitude = parseCoordinate(req.query.longitude, -180, 180, -74.0628);
    const { locality } = findNearestLocality(latitude, longitude);
    const liveData = await fetchOpenMeteo(latitude, longitude);
    const receivedAt = new Date().toISOString();

    if (!liveData?.hourly || !liveData.daily || !liveData.current) {
      const emptyResp: ForecastResponse = {
        location: { latitude, longitude, locality: locality.name, city: locality.city },
        hourly: [],
        daily: [],
        history: [],
        summary: { totalLast7dMm: 0, totalNext7dMm: 0, peakHourTime: null, peakHourMm: 0 },
        traceability: {
          source: 'Open-Meteo',
          category: 'forecast',
          observedAt: null,
          receivedAt,
          qualityFlag: 'unavailable',
          note: 'No fue posible consultar el pronóstico en este momento.',
        },
      };
      res.json(emptyResp);
      return;
    }

    const currentHourPrefix = liveData.current.time.slice(0, 13);
    const nowIdx = Math.max(0, liveData.hourly.time.findIndex((t) => t >= currentHourPrefix));

    const hourly: HourlyForecastItem[] = [];
    let peakHourTime: string | null = null;
    let peakHourMm = 0;

    for (let i = nowIdx; i < Math.min(liveData.hourly.time.length, nowIdx + 36); i++) {
      const precip = Number((liveData.hourly.precipitation[i] ?? 0).toFixed(1));
      if (precip > peakHourMm) {
        peakHourMm = precip;
        peakHourTime = liveData.hourly.time[i];
      }
      hourly.push({
        time: liveData.hourly.time[i],
        temperatureC: Number((liveData.hourly.temperature_2m[i] ?? 0).toFixed(1)),
        precipitationProbPct: Math.round(liveData.hourly.precipitation_probability[i] ?? 0),
        precipitationMm: precip,
        windKmh: Number((liveData.hourly.wind_speed_10m[i] ?? 0).toFixed(1)),
        humidityPct: Math.round(liveData.hourly.relative_humidity_2m[i] ?? 0),
        weatherCode: liveData.hourly.weather_code[i] ?? 0,
      });
    }

    const todayStr = liveData.current.time.slice(0, 10);
    const daily: DailyForecastItem[] = [];
    const history: HistoricalDayItem[] = [];

    for (let i = 0; i < liveData.daily.time.length; i++) {
      const dateStr = liveData.daily.time[i];
      const precipSum = Number((liveData.daily.precipitation_sum[i] ?? 0).toFixed(1));
      const tMax = Number((liveData.daily.temperature_2m_max[i] ?? 0).toFixed(1));
      const tMin = Number((liveData.daily.temperature_2m_min[i] ?? 0).toFixed(1));

      if (dateStr < todayStr) {
        history.push({
          date: dateStr,
          precipitationSumMm: precipSum,
          tempMaxC: tMax,
          tempMinC: tMin,
          avgHumidityPct: null,
        });
      } else {
        const dayIndex = daily.length;
        const uncertaintyLabel =
          dayIndex <= 1
            ? 'Confianza alta'
            : dayIndex <= 3
              ? 'Confianza media'
              : 'Incertidumbre moderada-alta';
        daily.push({
          date: dateStr,
          tempMinC: tMin,
          tempMaxC: tMax,
          precipitationProbMaxPct: Math.round(liveData.daily.precipitation_probability_max[i] ?? 0),
          precipitationSumMm: precipSum,
          windMaxKmh: Number((liveData.daily.wind_speed_10m_max[i] ?? 0).toFixed(1)),
          weatherCode: liveData.daily.weather_code[i] ?? 0,
          uncertaintyLabel,
        });
      }
    }

    const totalLast7dMm = Number(history.reduce((s, d) => s + d.precipitationSumMm, 0).toFixed(1));
    const totalNext7dMm = Number(daily.reduce((s, d) => s + d.precipitationSumMm, 0).toFixed(1));

    const response: ForecastResponse = {
      location: { latitude, longitude, locality: locality.name, city: locality.city },
      hourly,
      daily: daily.slice(0, 7),
      history: history.slice(-7),
      summary: {
        totalLast7dMm,
        totalNext7dMm,
        peakHourTime,
        peakHourMm,
      },
      traceability: {
        source: liveData.source,
        category: 'forecast',
        observedAt: new Date(`${liveData.current.time}-05:00`).toISOString(),
        receivedAt,
        qualityFlag: 'valid',
        note: 'Los pronósticos expresan probabilidad e incertidumbre atmosférica; el radar actual no equivale a pronóstico.',
      },
    };

    res.json(response);
  });

  app.get('/api/v1/alerts/nearby', async (req, res) => {
    const latitude = parseCoordinate(req.query.latitude, -90, 90, 4.6486);
    const longitude = parseCoordinate(req.query.longitude, -180, 180, -74.0628);
    const { locality } = findNearestLocality(latitude, longitude);
    const liveData = await fetchOpenMeteo(latitude, longitude);
    const rainMm = liveData?.current ? Number(liveData.current.precipitation.toFixed(1)) : null;

    const officialAlerts = buildOfficialAlerts({ latitude, longitude }, locality.name, liveData);
    const userRuleAlerts = evaluateAlertRules(store.alertRules, { latitude, longitude }, rainMm);

    const rulesWithState = store.alertRules.map((r) => ({
      ...r,
      currentValueMmH: rainMm,
      triggered: userRuleAlerts.some((ev) => ev.id === `rule-event-${r.id}`),
    }));

    res.json({
      officialAlerts,
      userRuleAlerts,
      rules: rulesWithState,
      receivedAt: new Date().toISOString(),
    });
  });

  app.post('/api/v1/alerts/rules', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const { name, locality, latitude, longitude, radiusKm, thresholdMmH } = req.body ?? {};
    const check = validateAlertRuleInput({ name, locality, radiusKm, thresholdMmH });
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const lat = parseCoordinate(latitude, -90, 90, 4.6486);
    const lon = parseCoordinate(longitude, -180, 180, -74.0628);

    const newRule: CustomAlertRule = {
      id: `rule-${crypto.randomUUID().slice(0, 8)}`,
      name: String(name).trim(),
      locality: String(locality).trim(),
      latitude: lat,
      longitude: lon,
      radiusKm: Number(radiusKm),
      thresholdMmH: Number(Number(thresholdMmH).toFixed(1)),
      enabled: true,
      createdAt: new Date().toISOString(),
    };

    store.alertRules = [newRule, ...store.alertRules].slice(0, 25);
    saveStore(store);
    res.status(201).json({ rule: newRule });
  });

  app.patch('/api/v1/alerts/rules/:id', requireSafeOrigin, rateLimitWrites, (req, res) => {
    if (!isValidEntityId(req.params.id)) {
      res.status(400).json({ error: 'Identificador de regla inválido.' });
      return;
    }
    const idx = store.alertRules.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Regla no encontrada.' });
      return;
    }
    const enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : !store.alertRules[idx].enabled;
    store.alertRules[idx] = { ...store.alertRules[idx], enabled };
    saveStore(store);
    res.json({ rule: store.alertRules[idx] });
  });

  app.delete('/api/v1/alerts/rules/:id', requireSafeOrigin, rateLimitWrites, (req, res) => {
    if (!isValidEntityId(req.params.id)) {
      res.status(400).json({ error: 'Identificador de regla inválido.' });
      return;
    }
    const before = store.alertRules.length;
    store.alertRules = store.alertRules.filter((r) => r.id !== req.params.id);
    if (store.alertRules.length === before) {
      res.status(404).json({ error: 'Regla no encontrada.' });
      return;
    }
    saveStore(store);
    res.json({ deleted: true });
  });

  app.get('/api/v1/reports', (_req, res) => {
    res.json({
      reports: store.reports,
      total: store.reports.length,
    });
  });

  app.post('/api/v1/reports', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const {
      type,
      subtype = null,
      description,
      locality,
      latitude,
      longitude,
      protectLocation = true,
      photoDataUrl = null,
    } = req.body ?? {};
    const check = validateCitizenReportInput({ type, description, locality, photoDataUrl });
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const rawCoords = {
      latitude: parseCoordinate(latitude, -90, 90, 4.6486),
      longitude: parseCoordinate(longitude, -180, 180, -74.0628),
    };
    const finalCoords = protectLocation ? fuzzCoordinates(rawCoords) : rawCoords;
    const cleanSubtype =
      typeof subtype === 'string' && subtype.trim().length > 0
        ? subtype.trim().slice(0, 60)
        : null;

    const newReport: CitizenReport = {
      id: `rep-${crypto.randomUUID().slice(0, 8)}`,
      type,
      subtype: cleanSubtype,
      description: String(description).trim(),
      locality: String(locality).trim(),
      latitude: finalCoords.latitude,
      longitude: finalCoords.longitude,
      locationProtected: Boolean(protectLocation),
      photoDataUrl: isSafeReportPhotoDataUrl(photoDataUrl) ? photoDataUrl : null,
      moderationStatus: 'verificado',
      confirmations: 1,
      createdAt: new Date().toISOString(),
    };

    store.reports = [newReport, ...store.reports].slice(0, 40);
    saveStore(store);
    res.status(201).json({ report: newReport });
  });

  app.post('/api/v1/reports/:id/confirm', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const { id } = req.params;
    if (!isValidEntityId(id)) {
      res.status(400).json({ error: 'Identificador de reporte inválido.' });
      return;
    }
    const target = store.reports.find((r) => r.id === id);
    if (!target) {
      res.status(404).json({ error: 'Reporte no encontrado.' });
      return;
    }
    target.confirmations = (target.confirmations ?? 1) + 1;
    saveStore(store);
    res.json({ report: target });
  });

  app.delete('/api/v1/reports/:id', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const { id } = req.params;
    if (!isValidEntityId(id)) {
      res.status(400).json({ error: 'Identificador de reporte inválido.' });
      return;
    }
    const before = store.reports.length;
    store.reports = store.reports.filter((r) => r.id !== id);
    if (store.reports.length === before) {
      res.status(404).json({ error: 'Reporte no encontrado.' });
      return;
    }
    saveStore(store);
    res.json({ deleted: true });
  });

  app.get('/api/v1/sos', (_req, res) => {
    res.json({ alerts: store.sosAlerts });
  });

  app.post('/api/v1/sos', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const {
      type,
      locality,
      latitude,
      longitude,
      description,
      motorcycleModel = null,
      plate = null,
      contactPhone = null,
    } = req.body ?? {};

    const check = validateSosAlertInput({
      type,
      locality,
      description,
      motorcycleModel,
      plate,
      contactPhone,
    });
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const cleanPlate = normalizePlate(plate);
    const cleanModel =
      typeof motorcycleModel === 'string' && motorcycleModel.trim().length > 0
        ? motorcycleModel.trim().slice(0, 80)
        : null;
    const cleanPhone =
      typeof contactPhone === 'string' && contactPhone.trim().length > 0
        ? contactPhone.trim().slice(0, 24)
        : null;

    const newAlert: SosAlert = {
      id: `sos-${crypto.randomUUID().slice(0, 8)}`,
      type,
      locality: String(locality).trim(),
      latitude: parseCoordinate(latitude, -90, 90, 4.6486),
      longitude: parseCoordinate(longitude, -180, 180, -74.0628),
      description: String(description).trim(),
      motorcycleModel: cleanModel,
      plate: cleanPlate || null,
      contactPhone: cleanPhone,
      createdAt: new Date().toISOString(),
    };

    store.sosAlerts = [newAlert, ...store.sosAlerts].slice(0, 30);
    saveStore(store);
    res.status(201).json({ alert: newAlert, alerts: store.sosAlerts });
  });

  app.delete('/api/v1/sos/:id', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const { id } = req.params;
    if (!isValidEntityId(id)) {
      res.status(400).json({ error: 'Identificador de alerta SOS inválido.' });
      return;
    }
    const before = store.sosAlerts.length;
    store.sosAlerts = store.sosAlerts.filter((a) => a.id !== id);
    if (store.sosAlerts.length === before) {
      res.status(404).json({ error: 'Solicitud SOS no encontrada.' });
      return;
    }
    saveStore(store);
    res.json({ deleted: true, alerts: store.sosAlerts });
  });

  app.post('/api/v1/push-tokens', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const rawPlatform = typeof req.body?.platform === 'string' ? req.body.platform.trim() : 'web-pwa';
    if (token.length < 8 || token.length > 256 || !/^[\x21-\x7E]+$/.test(token)) {
      res.status(400).json({ error: 'Token de notificación inválido.' });
      return;
    }
    if (!ALLOWED_PUSH_PLATFORMS.has(rawPlatform)) {
      res.status(400).json({ error: 'Plataforma de notificación no permitida.' });
      return;
    }
    const updatedAt = new Date().toISOString();
    store.pushTokens = [
      { token, platform: rawPlatform, updatedAt },
      ...store.pushTokens.filter((t) => t.token !== token),
    ].slice(0, 20);
    saveStore(store);
    res.status(201).json({ registered: true, updatedAt });
  });

  app.get('/api/v1/locations/favorites', (_req, res) => {
    res.json({ favorites: store.favorites });
  });

  app.post('/api/v1/locations/favorites', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const { label, locality, city, latitude, longitude } = req.body ?? {};
    if (typeof label !== 'string' || label.trim().length < 2 || label.trim().length > 50) {
      res.status(400).json({ error: 'Etiqueta de ubicación inválida.' });
      return;
    }
    const trimmedLabel = label.trim();
    const trimmedLocality =
      typeof locality === 'string' && locality.trim() ? locality.trim() : trimmedLabel;
    const trimmedCity = typeof city === 'string' && city.trim() ? city.trim() : 'Bogotá';

    if (trimmedLocality.length > 80 || trimmedCity.length > 80) {
      res.status(400).json({ error: 'Localidad o ciudad demasiado larga (máximo 80 caracteres).' });
      return;
    }

    const lat = parseCoordinate(latitude, -90, 90, 4.6486);
    const lon = parseCoordinate(longitude, -180, 180, -74.0628);

    const existing = store.favorites.find(
      (f) => Math.abs(f.latitude - lat) < 0.005 && Math.abs(f.longitude - lon) < 0.005
    );
    if (existing) {
      res.json({ favorite: existing, alreadySaved: true });
      return;
    }

    const fav: FavoriteLocation = {
      id: `fav-${crypto.randomUUID().slice(0, 8)}`,
      label: trimmedLabel,
      locality: trimmedLocality,
      city: trimmedCity,
      latitude: lat,
      longitude: lon,
      createdAt: new Date().toISOString(),
    };

    store.favorites = [fav, ...store.favorites].slice(0, 12);
    saveStore(store);
    res.status(201).json({ favorite: fav });
  });

  app.delete('/api/v1/locations/favorites/:id', requireSafeOrigin, rateLimitWrites, (req, res) => {
    if (!isValidEntityId(req.params.id)) {
      res.status(400).json({ error: 'Identificador de ubicación inválido.' });
      return;
    }
    store.favorites = store.favorites.filter((f) => f.id !== req.params.id);
    saveStore(store);
    res.json({ deleted: true });
  });

  app.get('/api/v1/vehicles/sources', (_req, res) => {
    res.json({
      country: 'CO',
      policy: 'official_sources_only',
      note: 'No Me Lavo no inventa datos vehiculares. Consulta directamente en las fuentes oficiales autorizadas y registra los datos verificados en tu garaje.',
      sources: [
        {
          id: 'runt',
          name: 'RUNT · Registro Único Nacional de Tránsito',
          url: 'https://www.runt.gov.co/consultaCiudadana/',
          covers: ['ficha_tecnica', 'soat', 'rtm'],
        },
        {
          id: 'simit',
          name: 'SIMIT · Federación Colombiana de Municipios',
          url: 'https://www.fcm.org.co/simit/#/home-public',
          covers: ['multas', 'comparendos'],
        },
        {
          id: 'hacienda_bogota',
          name: 'Secretaría Distrital de Hacienda (Bogotá)',
          url: 'https://www.haciendabogota.gov.co/',
          covers: ['impuestos'],
        },
        {
          id: 'movilidad_bogota',
          name: 'Secretaría Distrital de Movilidad (Bogotá)',
          url: 'https://www.movilidadbogota.gov.co/',
          covers: ['pico_y_placa'],
        },
      ],
    });
  });

  app.get('/api/v1/insurance/providers', (_req, res) => {
    res.json(getAuthorizedProvidersDirectory());
  });

  app.post('/api/v1/insurance/soat/lookup', requireSafeOrigin, rateLimitWrites, async (req, res) => {
    const rawPlate = typeof req.body?.plate === 'string' ? req.body.plate : '';
    const result = await lookupSoatByPlate(rawPlate);
    if (result.status === 'invalid_plate') {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/v1/insurance/soat/quote', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const rawPlate = typeof req.body?.plate === 'string' ? req.body.plate : '';
    const vehicleType = req.body?.vehicleType === 'moto' ? 'moto' : 'carro';
    const rawCc = Number(req.body?.displacementCc);
    const displacementCc = Number.isFinite(rawCc) && rawCc > 0 && rawCc <= 10000 ? Math.round(rawCc) : null;
    const vehicleClass = typeof req.body?.vehicleClass === 'string' ? req.body.vehicleClass.slice(0, 40) : undefined;

    const result = requestSoatQuotes({
      plate: rawPlate,
      vehicleType,
      displacementCc,
      vehicleClass,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/v1/insurance/orders/checkout', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const rawPlate = typeof req.body?.plate === 'string' ? req.body.plate : '';
    const providerId = typeof req.body?.providerId === 'string' ? req.body.providerId : '';
    const product = req.body?.product === 'todo_riesgo' ? 'todo_riesgo' : 'soat';

    const result = requestAuthorizedCheckout({
      plate: rawPlate,
      providerId,
      product,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.get('/api/v1/fines/authorities', (_req, res) => {
    res.json(getOfficialMobilityDirectory());
  });

  app.post('/api/v1/fines/lookup', requireSafeOrigin, rateLimitWrites, async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    const callerId = identity?.ownerId ?? `ip:${req.ip ?? 'local'}`;
    const queryMode = req.body?.queryMode === 'document' ? 'document' : 'plate';
    const plate = typeof req.body?.plate === 'string' ? req.body.plate : '';
    const documentType = typeof req.body?.documentType === 'string' ? req.body.documentType : 'CC';
    const documentNumber = typeof req.body?.documentNumber === 'string' ? req.body.documentNumber : '';
    const cityCode = typeof req.body?.cityCode === 'string' ? req.body.cityCode : 'bogota';

    const result = await lookupOfficialFines({
      queryMode,
      plate,
      documentType,
      documentNumber,
      cityCode,
      callerId,
    });
    if (!result.ok && result.status === 'invalid_request') {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.get('/api/v1/fines/courses/providers', (_req, res) => {
    const dir = getOfficialMobilityDirectory();
    res.json({
      country: dir.country,
      policy: dir.policy,
      courseProviders: dir.courseProviders,
    });
  });

  app.post('/api/v1/fines/courses/schedule', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const providerId = typeof req.body?.providerId === 'string' ? req.body.providerId : '';
    const plate = typeof req.body?.plate === 'string' ? req.body.plate : '';
    const comparendoNumber =
      typeof req.body?.comparendoNumber === 'string' ? req.body.comparendoNumber : '';
    const preferredModality = req.body?.preferredModality === 'virtual' ? 'virtual' : 'presencial';

    const result = requestAuthorizedCourseScheduling({
      providerId,
      plate,
      comparendoNumber,
      preferredModality,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.get('/api/v1/pico-y-placa/cities', (_req, res) => {
    res.json(getPicoYPlacaDirectory());
  });

  app.get('/api/v1/pico-y-placa/locate', (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const resolved = resolveColombianCityByCoords(lat, lng);
    if (!resolved.ok) {
      res.status(400).json({ error: resolved.error });
      return;
    }
    res.json(resolved.match);
  });

  app.post('/api/v1/pico-y-placa/evaluate', requireSafeOrigin, rateLimitWrites, (req, res) => {
    const plate = typeof req.body?.plate === 'string' ? req.body.plate : '';
    const vehicleType = req.body?.vehicleType === 'moto' ? 'moto' : 'carro';
    const powertrain =
      req.body?.powertrain === 'electrico' || req.body?.powertrain === 'hibrido'
        ? req.body.powertrain
        : 'combustion';
    const cityCode = isValidPicoCityCode(req.body?.cityCode) ? req.body.cityCode : 'bogota';
    const dateIso = typeof req.body?.date === 'string' ? req.body.date : null;

    const result = evaluatePicoOnServer({
      plate,
      vehicleType,
      powertrain,
      cityCode,
      dateIso,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  // ============================================================================
  // INTEGRAL VEHICLE CONSULTATION API (R5-Inspired, Ley 1581 Compliant)
  // ============================================================================
  type AuthedVehicleRequest = express.Request & {
    vehicleCaller?: VerifiedCallerIdentity;
  };

  async function requireVehicleCaller(
    req: AuthedVehicleRequest,
    res: express.Response,
    next: express.NextFunction
  ): Promise<void> {
    const identity = await resolveCallerIdentity(req);
    if (!identity) {
      res.status(401).json({
        error:
          'Autenticación o sesión segura requerida para consultar información vehicular (Ley 1581 de 2012).',
      });
      return;
    }
    req.vehicleCaller = identity;
    next();
  }

  /**
   * Ensures a caller-supplied private storage path belongs strictly to their verified UID
   * and contains no directory traversal segments.
   */
  function sanitizeOwnerSideImagePath(rawPath: unknown, uid: string | null): string | null {
    if (!uid || typeof rawPath !== 'string') return null;
    const trimmed = rawPath.trim().slice(0, 320);
    if (!trimmed || trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('\0')) {
      return null;
    }
    const cleanUid = uid.trim().replace(/^fb_/, '');
    if (!cleanUid) return null;
    return trimmed.startsWith(`users/${cleanUid}/`) ? trimmed : null;
  }

  function resolveAuthorizedDossierOrRespond(
    req: AuthedVehicleRequest,
    res: express.Response
  ): ReturnType<typeof getAuthorizedVehicleById>['dossier'] {
    const vehicleId = String(req.params.id ?? '').trim();
    if (!isValidEntityId(vehicleId)) {
      res.status(400).json({ error: 'Identificador de vehículo inválido.' });
      return null;
    }
    const ownerId = req.vehicleCaller?.ownerId;
    if (!ownerId) {
      res.status(401).json({ error: 'Sesión no autorizada.' });
      return null;
    }
    const lookup = getAuthorizedVehicleById(ownerId, vehicleId);
    if (!lookup.found) {
      res.status(404).json({ error: 'Vehículo no encontrado.' });
      return null;
    }
    if (!lookup.authorized || !lookup.dossier) {
      res.status(403).json({ error: 'No tienes autorización para consultar este vehículo.' });
      return null;
    }
    return lookup.dossier;
  }

  // Public transparency report: operational vs pending integrations
  app.get('/api/vehicles/providers/status', (_req, res) => {
    res.json(getGlobalProvidersStatusReport());
  });

  // PlacAPI Status & Official Service Catalog (credit controls & limits — never exposes PLACAPI_API_KEY)
  app.get('/api/v1/placapi/status', async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    const callerId = identity?.ownerId ?? `ip:${req.ip ?? 'local'}`;
    const snapshot = placApiGuardrails.getStatusSnapshot(callerId);
    res.json({
      configured: isPlacApiConfigured(),
      verifikConfigured: isVerifikConfigured(),
      baseUrl: PLACAPI_BASE_URL,
      creditsPerFullCheck: 3,
      ...snapshot,
    });
  });

  // Verifik Complementary Provider Status (never exposes VERIFIK_TOKEN)
  app.get('/api/v1/verifik/status', async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    const callerId = identity?.ownerId ?? `ip:${req.ip ?? 'local'}`;
    const snapshot = verifikGuardrails.getStatusSnapshot(callerId);
    res.json({
      configured: isVerifikConfigured(),
      endpoint: DEFAULT_VERIFIK_OWNERS_URL,
      docsUrl: VERIFIK_DOCS_URL,
      privacyProtected: true,
      privacyNotice: VERIFIK_PRIVACY_NOTICE,
      ...snapshot,
    });
  });

  // Verifik Authenticated Vehicle Ownership, Financing & Pledges Proxy (anonymized third-party PII)
  app.post(
    '/api/v1/verifik/owners',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const plate = typeof body.plate === 'string' ? body.plate : '';
      const refresh = body.refresh === true;

      if (!plate.trim()) {
        res.status(400).json({
          ok: false,
          configured: isVerifikConfigured(),
          message: 'Ingresa una placa colombiana válida para consultar historial de propietarios.',
        });
        return;
      }

      const result = await queryVerifikVehicleOwners({
        plate,
        refresh,
        callerId: req.vehicleCaller!.ownerId,
      });

      if (result.block.status === 'rate_limited') {
        if (result.retryAfterSeconds) {
          res.setHeader('Retry-After', String(result.retryAfterSeconds));
        }
        res.status(429).json(result);
        return;
      }
      if (result.block.status === 'credits_exhausted') {
        res.status(402).json(result);
        return;
      }
      if (!result.ok && result.block.status === 'not_found' && !result.configured) {
        res.status(400).json(result);
        return;
      }
      res.json(result);
    }
  );

  // Centralized VehicleIntelligenceService: list all registered providers & retention policies (never exposes secrets)
  app.get('/api/v1/intelligence/providers', (_req, res) => {
    res.json({
      service: 'VehicleIntelligenceService',
      schemaVersion: '1.0',
      generatedAt: new Date().toISOString(),
      providers: vehicleIntelligenceService.listProviders(),
    });
  });

  // Independent refresh & contractual retention policies per vehicle data domain
  app.get('/api/v1/intelligence/cache/policies', (_req, res) => {
    res.json({
      service: 'VehicleQueryCacheService',
      schemaVersion: '1.0',
      generatedAt: new Date().toISOString(),
      policies: Object.values(VEHICLE_DOMAIN_REFRESH_POLICIES),
    });
  });

  // Zero-credit UID-scoped cache inspection & scheduled refresh evaluation
  app.post(
    '/api/v1/intelligence/cache/status',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const plate = typeof body.plate === 'string' ? body.plate.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) : '';
      const vehicleId = typeof body.vehicleId === 'string' ? body.vehicleId.trim().slice(0, 128) : '';
      const soatExpiryDate = typeof body.soatExpiryDate === 'string' ? body.soatExpiryDate.trim().slice(0, 32) : null;
      const rtmExpiryDate = typeof body.rtmExpiryDate === 'string' ? body.rtmExpiryDate.trim().slice(0, 32) : null;

      const callerUid =
        req.vehicleCaller?.authMethod === 'firebase_jwt'
          ? req.vehicleCaller.ownerId.replace(/^fb_/, '')
          : req.vehicleCaller!.ownerId;

      const records = vehicleQueryCacheService.listOwnerRecords({
        uid: callerUid,
        vehicleId: vehicleId || undefined,
        plate: plate || undefined,
      });

      const schedule =
        plate || vehicleId
          ? evaluateVehicleRefreshSchedule({
              vehicleId,
              plate,
              cachedRecords: records,
              soatExpiryDate,
              rtmExpiryDate,
            })
          : null;

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        creditsConsumed: 0,
        records,
        schedule,
      });
    }
  );

  // Centralized VehicleIntelligenceService: unified multi-provider query with intelligent caching, traceability, inconsistency detection, partial degradation & automatic backend PDF generation
  app.post(
    '/api/v1/intelligence/query',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const plate = typeof body.plate === 'string' ? body.plate : '';
      const docType = typeof body.docType === 'string' ? body.docType : 'CC';
      const docNumber = typeof body.docNumber === 'string' ? body.docNumber : undefined;
      const primerApellido = typeof body.primerApellido === 'string' ? body.primerApellido : undefined;
      const ciudad = typeof body.ciudad === 'string' ? body.ciudad : undefined;
      const rawLat = body.lat;
      const rawLng = body.lng;
      const lat = typeof rawLat === 'number' && Number.isFinite(rawLat) ? rawLat : null;
      const lng = typeof rawLng === 'number' && Number.isFinite(rawLng) ? rawLng : null;
      const refresh = body.refresh === true;
      const vehicleId = typeof body.vehicleId === 'string' ? body.vehicleId.trim().slice(0, 128) : '';
      const callerUid =
        req.vehicleCaller?.authMethod === 'firebase_jwt'
          ? req.vehicleCaller.ownerId.replace(/^fb_/, '')
          : null;
      const sideImageStoragePath = sanitizeOwnerSideImagePath(body.sideImageStoragePath, callerUid);
      const rawDomain = typeof body.domain === 'string' ? body.domain.trim() : '';
      const domain =
        rawDomain && rawDomain in VEHICLE_DOMAIN_REFRESH_POLICIES
          ? (rawDomain as VehicleDataDomain)
          : undefined;
      const rawTriggerMode = typeof body.triggerMode === 'string' ? body.triggerMode.trim() : '';
      const triggerMode: RefreshTriggerMode | undefined =
        rawTriggerMode === 'manual' || rawTriggerMode === 'scheduled' || rawTriggerMode === 'initial'
          ? rawTriggerMode
          : undefined;
      const linkedExpiryDateIso =
        typeof body.linkedExpiryDateIso === 'string' ? body.linkedExpiryDateIso.trim().slice(0, 32) : null;
      const providerIds = Array.isArray(body.providerIds)
        ? body.providerIds
            .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
            .slice(0, 12)
        : undefined;

      const result = await vehicleIntelligenceService.queryVehicle({
        plate,
        docType: docType as ColombianDocumentType,
        docNumber,
        primerApellido,
        ciudad,
        lat,
        lng,
        refresh,
        providerIds,
        callerId: req.vehicleCaller!.ownerId,
        uid: callerUid ?? req.vehicleCaller!.ownerId,
        vehicleId,
        domain,
        triggerMode,
        linkedExpiryDateIso,
      });

      if (result.status === 'invalid_request') {
        res.status(400).json(result);
        return;
      }
      if (result.status === 'rate_limited') {
        if (result.retryAfterSeconds) {
          res.setHeader('Retry-After', String(result.retryAfterSeconds));
        }
        res.status(429).json(result);
        return;
      }
      if (result.status === 'credits_exhausted') {
        res.status(402).json(result);
        return;
      }

      // Automatically validate, consolidate & generate the A4 Corporate Troppa PDF right after PlacAPI + Verifik finish
      let pdfReport: PremiumPdfReportMetadata | null = null;
      if (result.intelligence || result.bundle) {
        try {
          const consolidatedReport = buildPremiumVehicleHistoryReport({
            plate: result.plate,
            intelligence: result.intelligence,
            bundle: result.bundle,
          });
          if (vehicleId) {
            consolidatedReport.vehicleId = vehicleId;
          }
          const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
          const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
          const reqBaseUrl = host ? `${proto}://${host}` : undefined;

          const generatedPdf = await heavyTaskQueue.enqueue(() =>
            generateAndStorePremiumVehiclePdf({
              report: consolidatedReport,
              uid: callerUid,
              vehicleId,
              sideImageStoragePath,
              baseUrl: reqBaseUrl,
            })
          );
          pdfReport = generatedPdf.metadata;
          if (callerUid) {
            productionAuditTrail.record({
              uid: callerUid,
              action: 'pdf_generated',
              resource: 'premium_pdf',
              plate: result.plate,
              outcome: 'ok',
              detail: `PDF generado automáticamente (${generatedPdf.metadata.reportNumber}).`,
            });
          }
        } catch {
          // Never break intelligence consultation if PDF generation encounters a transient error
          pdfReport = null;
        }
      }

      res.json({
        ...result,
        pdfReport,
      });
    }
  );

  // Automatic / On-Demand Backend A4 PDF Generator for Historial Vehicular Premium
  app.post(
    '/api/v1/reports/premium-pdf/generate',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawReport = body.report as PremiumVehicleHistoryReport | undefined;
      if (
        !rawReport ||
        typeof rawReport !== 'object' ||
        typeof rawReport.plate !== 'string' ||
        !Array.isArray(rawReport.sections) ||
        rawReport.sections.length === 0
      ) {
        res.status(400).json({ error: 'Informe vehicular consolidado inválido.' });
        return;
      }

      const callerUid =
        req.vehicleCaller?.authMethod === 'firebase_jwt'
          ? req.vehicleCaller.ownerId.replace(/^fb_/, '')
          : null;
      const vehicleId =
        typeof body.vehicleId === 'string' && body.vehicleId.trim()
          ? body.vehicleId.trim().slice(0, 128)
          : rawReport.vehicleId || '';
      const sideImageStoragePath =
        sanitizeOwnerSideImagePath(body.sideImageStoragePath, callerUid) ??
        sanitizeOwnerSideImagePath(rawReport.sideImageStoragePath, callerUid);

      try {
        const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
        const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
        const reqBaseUrl = host ? `${proto}://${host}` : undefined;

        const generated = await heavyTaskQueue.enqueue(() =>
          generateAndStorePremiumVehiclePdf({
            report: rawReport,
            uid: callerUid,
            vehicleId,
            sideImageStoragePath,
            baseUrl: reqBaseUrl,
          })
        );

        if (callerUid) {
          productionAuditTrail.record({
            uid: callerUid,
            action: 'pdf_generated',
            resource: 'premium_pdf',
            plate: rawReport.plate,
            outcome: 'ok',
            detail: `PDF generado bajo demanda (${generated.metadata.reportNumber}).`,
          });
        }

        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ok: true,
          pdfReport: generated.metadata,
          // Return base64 so authenticated clients can also mirror into Firebase Storage or trigger instant download
          pdfBase64: generated.buffer.toString('base64'),
        });
      } catch {
        res.status(500).json({ error: 'No fue posible generar el documento PDF en este momento.' });
      }
    }
  );

  // Verify real private PDF existence & mint a short-lived UID-authorized temporary URL (zero re-query / zero recharge)
  app.post(
    '/api/v1/reports/premium-pdf/access',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      if (req.vehicleCaller?.authMethod !== 'firebase_jwt') {
        res.status(401).json({
          ok: false,
          exists: false,
          error: 'Inicia sesión con tu cuenta verificada para acceder a tus informes privados.',
        });
        return;
      }

      const callerUid = req.vehicleCaller.ownerId.replace(/^fb_/, '');
      const body = (req.body ?? {}) as Record<string, unknown>;
      const storagePath = typeof body.storagePath === 'string' ? body.storagePath.trim() : '';
      if (!storagePath || !storagePath.startsWith(`users/${callerUid}/`) || storagePath.includes('..') || storagePath.includes('\\')) {
        productionAuditTrail.record({
          uid: callerUid,
          action: 'access_denied',
          resource: 'premium_pdf_access',
          outcome: 'denied',
          detail: 'Intento bloqueado de acceder a informe PDF fuera del UID propietario.',
        });
        res.status(403).json({
          ok: false,
          exists: false,
          error: 'Acceso denegado: el archivo solicitado no pertenece a tu cuenta.',
        });
        return;
      }

      const access = verifyStoredPremiumPdfAccess({ uid: callerUid, storagePath });
      res.setHeader('Cache-Control', 'no-store');
      if (!access.exists) {
        res.status(404).json({
          ok: false,
          exists: false,
          error: 'El archivo PDF aún no se encuentra disponible en el almacenamiento privado.',
        });
        return;
      }

      productionAuditTrail.record({
        uid: callerUid,
        action: 'pdf_accessed',
        resource: 'premium_pdf_access',
        outcome: 'ok',
        detail: `URL temporal emitida para redescarga sin cobro (${access.fileName}).`,
      });

      res.json({
        ok: true,
        exists: true,
        storagePath: access.storagePath,
        sizeBytes: access.sizeBytes,
        sha256Hex: access.sha256Hex,
        fileName: access.fileName,
        temporaryUrl: access.temporaryUrl,
        expiresAtMs: access.expiresAtMs,
      });
    }
  );

  // ============================================================================
  // ONE PAY PAYMENT GATEWAY ROUTES (https://docs.onepay.la · Exclusive Gateway)
  // ============================================================================
  function requireVerifiedFirebaseUid(
    req: AuthedVehicleRequest,
    res: express.Response
  ): string | null {
    if (req.vehicleCaller?.authMethod !== 'firebase_jwt') {
      res.status(401).json({
        ok: false,
        error: 'firebase_auth_required',
        message:
          'Inicia sesión con tu cuenta de Google verificada para gestionar pagos y conservar tus informes en la nube.',
      });
      return null;
    }
    return req.vehicleCaller.ownerId.replace(/^fb_/, '');
  }

  // Public non-secret One Pay pricing, sandbox/production mode & enabled Colombian methods
  app.get('/api/v1/payments/onepay/config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      config: onePayService.getConfig(),
    });
  });

  // List authenticated user's One Pay transactions (optionally filtered by plate)
  app.get(
    '/api/v1/payments/onepay/orders',
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      const uid = requireVerifiedFirebaseUid(req, res);
      if (!uid) return;
      const plate = typeof req.query.plate === 'string' ? req.query.plate : undefined;
      const transactions = onePayService.listTransactionsForUid(uid, plate);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        transactions,
      });
    }
  );

  // Create (or idempotently reuse) a One Pay payment order for Historial Vehicular Premium
  app.post(
    '/api/v1/payments/onepay/orders',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const uid = requireVerifiedFirebaseUid(req, res);
      if (!uid) return;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const plate = typeof body.plate === 'string' ? body.plate : '';
      const vehicleId = typeof body.vehicleId === 'string' ? body.vehicleId.trim().slice(0, 128) : '';
      const email = typeof body.email === 'string' ? body.email : undefined;
      const phone = typeof body.phone === 'string' ? body.phone : undefined;
      const preferredMethod =
        typeof body.preferredMethod === 'string' ? body.preferredMethod.trim().slice(0, 48) : undefined;
      const forceNewOrder = body.forceNewOrder === true;

      const result = await onePayService.createPremiumHistoryPayment({
        uid,
        email,
        phone,
        plate,
        vehicleId,
        preferredMethod,
        forceNewOrder,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.status(result.statusCode).json({
        ok: result.ok,
        reusedExisting: result.reusedExisting ?? false,
        errorCode: result.errorCode ?? null,
        message: result.message,
        transaction: result.transaction ?? null,
        receipt: result.transaction ? buildOnePayReceiptSummary(result.transaction) : null,
      });
    }
  );

  // Authoritatively verify a specific One Pay transaction status against GET /v1/payments/{id}
  app.get(
    '/api/v1/payments/onepay/orders/:transactionId/status',
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const uid = requireVerifiedFirebaseUid(req, res);
      if (!uid) return;
      const transactionId = String(req.params.transactionId ?? '').trim();
      if (!transactionId || transactionId.length > 100) {
        res.status(400).json({ ok: false, message: 'Identificador de transacción inválido.' });
        return;
      }

      const result = await onePayService.verifyTransactionStatusWithOnePay({
        uid,
        transactionId,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.status(result.statusCode).json({
        ok: result.ok,
        verifiedWithProvider: result.verifiedWithProvider ?? false,
        errorCode: result.errorCode ?? null,
        message: result.message,
        transaction: result.transaction ?? null,
        receipt: result.transaction ? buildOnePayReceiptSummary(result.transaction) : null,
      });
    }
  );

  // Fulfill an APPROVED One Pay purchase: verify payment -> query PlacAPI + Verifik -> consolidate -> auto-generate private A4 PDF
  app.post(
    '/api/v1/payments/onepay/orders/:transactionId/fulfill',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const uid = requireVerifiedFirebaseUid(req, res);
      if (!uid) return;
      const transactionId = String(req.params.transactionId ?? '').trim();
      if (!transactionId || transactionId.length > 100) {
        res.status(400).json({ ok: false, message: 'Identificador de transacción inválido.' });
        return;
      }

      let tx = onePayService.getTransactionForUid(uid, transactionId);
      if (!tx) {
        res.status(404).json({
          ok: false,
          errorCode: 'transaction_not_found',
          message: 'No encontramos la transacción solicitada en tu cuenta.',
        });
        return;
      }

      // Authoritatively verify against One Pay before unlocking paid queries
      if (tx.status === 'pendiente') {
        const verified = await onePayService.verifyTransactionStatusWithOnePay({
          uid,
          transactionId,
        });
        if (verified.transaction) {
          tx = verified.transaction;
        }
      }

      if (tx.status !== 'aprobado') {
        productionAuditTrail.record({
          uid,
          action: 'access_denied',
          resource: 'onepay_fulfill',
          plate: tx.plate,
          outcome: 'denied',
          detail: `Intento de liberar consultas/PDF bloqueado: transacción ${tx.transactionId} en estado ${tx.status}.`,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.status(402).json({
          ok: false,
          errorCode: 'payment_not_approved',
          message:
            tx.status === 'pendiente'
              ? 'Tu pago en One Pay aún está pendiente de confirmación. Completa el pago y vuelve a verificar.'
              : `No se puede generar el informe porque la transacción está en estado "${tx.status}".`,
          transaction: tx,
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const docType = typeof body.docType === 'string' ? body.docType : 'CC';
      const docNumber = typeof body.docNumber === 'string' ? body.docNumber : undefined;
      const primerApellido =
        typeof body.primerApellido === 'string' ? body.primerApellido : undefined;
      const ciudad = typeof body.ciudad === 'string' ? body.ciudad : undefined;
      const rawLat = body.lat;
      const rawLng = body.lng;
      const lat = typeof rawLat === 'number' && Number.isFinite(rawLat) ? rawLat : null;
      const lng = typeof rawLng === 'number' && Number.isFinite(rawLng) ? rawLng : null;
      const vehicleId =
        typeof body.vehicleId === 'string' && body.vehicleId.trim()
          ? body.vehicleId.trim().slice(0, 128)
          : tx.vehicleId;
      const sideImageStoragePath = sanitizeOwnerSideImagePath(body.sideImageStoragePath, uid);

      // Step 6: Query PlacAPI & Verifik via VehicleIntelligenceService ONLY after verified approval
      const queryResult = await vehicleIntelligenceService.queryVehicle({
        plate: tx.plate,
        docType: docType as ColombianDocumentType,
        docNumber,
        primerApellido,
        ciudad,
        lat,
        lng,
        refresh: false,
        callerId: req.vehicleCaller!.ownerId,
        uid,
        vehicleId,
        triggerMode: 'initial',
      });

      if (queryResult.status === 'rate_limited') {
        if (queryResult.retryAfterSeconds) {
          res.setHeader('Retry-After', String(queryResult.retryAfterSeconds));
        }
        res.status(429).json({ ...queryResult, ok: false, transaction: tx });
        return;
      }

      // Step 7 & 8: Consolidate & automatically generate private A4 PDF inside bounded async queue
      let pdfReport: PremiumPdfReportMetadata | null = null;
      let consolidatedReportId = tx.fulfilledReportId || `rep_${tx.plate}_${Date.now().toString(36)}`;
      if (queryResult.intelligence || queryResult.bundle) {
        try {
          const consolidatedReport = buildPremiumVehicleHistoryReport({
            plate: queryResult.plate,
            intelligence: queryResult.intelligence,
            bundle: queryResult.bundle,
          });
          if (vehicleId) {
            consolidatedReport.vehicleId = vehicleId;
          }
          consolidatedReportId = consolidatedReport.reportId;

          const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
            .split(',')[0]
            .trim();
          const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
            .split(',')[0]
            .trim();
          const reqBaseUrl = host ? `${proto}://${host}` : undefined;

          const generatedPdf = await heavyTaskQueue.enqueue(() =>
            generateAndStorePremiumVehiclePdf({
              report: consolidatedReport,
              uid,
              vehicleId,
              sideImageStoragePath,
              baseUrl: reqBaseUrl,
            })
          );
          pdfReport = generatedPdf.metadata;
        } catch {
          pdfReport = null;
        }
      }

      const fulfilledTx =
        onePayService.markTransactionFulfilled({
          uid,
          transactionId: tx.transactionId,
          reportId: consolidatedReportId,
          reportNumber: pdfReport?.reportNumber ?? null,
        }) ?? tx;

      productionAuditTrail.record({
        uid,
        action: 'payment_fulfilled',
        resource: 'onepay_fulfill',
        plate: tx.plate,
        outcome: pdfReport ? 'ok' : 'partial',
        detail: `Compra ${tx.transactionId} ejecutada post-aprobación One Pay${pdfReport ? ` · PDF ${pdfReport.reportNumber}` : ''}.`,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ...queryResult,
        ok: true,
        transaction: fulfilledTx,
        receipt: buildOnePayReceiptSummary(fulfilledTx),
        pdfReport,
      });
    }
  );

  // Cancel a pending One Pay charge (official POST /v1/charges/{id}/cancel) or register refund request
  app.post(
    '/api/v1/payments/onepay/orders/:transactionId/cancel-or-refund',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const uid = requireVerifiedFirebaseUid(req, res);
      if (!uid) return;
      const transactionId = String(req.params.transactionId ?? '').trim();
      const body = (req.body ?? {}) as Record<string, unknown>;
      const reason = typeof body.reason === 'string' ? body.reason : undefined;

      const result = await onePayService.cancelOrRequestRefund({
        uid,
        transactionId,
        reason,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.status(result.statusCode).json({
        ok: result.ok,
        message: result.message,
        transaction: result.transaction ?? null,
        receipt: result.transaction ? buildOnePayReceiptSummary(result.transaction) : null,
      });
    }
  );

  // Reconcile all pending One Pay transactions owned by the authenticated user
  app.post(
    '/api/v1/payments/onepay/reconcile',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const uid = requireVerifiedFirebaseUid(req, res);
      if (!uid) return;

      const summary = await onePayService.reconcileTransactionsForUid(uid);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        ...summary,
      });
    }
  );

  // ============================================================================
  // PRODUCTION READINESS, SIGNED PER-UID BACKUP & AUDIT TRAIL ENDPOINTS
  // (Backend-only operational routes — zero impact on existing visual UI)
  // ============================================================================
  app.get('/api/v1/system/readiness', (_req, res) => {
    const onePayCfg = onePayService.getConfig();
    const imgStatus = vehicleImageService.getStatusSnapshot();
    const firebaseConfigExists = fs.existsSync(path.resolve(process.cwd(), 'firebase-applet-config.json'));
    const hasMapsKey = Boolean((process.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim());
    const hasCustomEncryptionKey = Boolean((process.env.VEHICLE_DATA_ENCRYPTION_KEY ?? '').trim());
    const hasCustomStorageSecret = Boolean((process.env.TROPPA_STORAGE_SIGNING_SECRET ?? '').trim());
    const hasCustomQrSecret = Boolean((process.env.TROPPA_REPORT_VERIFY_SECRET ?? '').trim());

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      mode: IS_PROD ? 'production' : 'development',
      checkedAt: new Date().toISOString(),
      integrations: {
        placapi: {
          configured: isPlacApiConfigured(),
          requiredEnv: ['PLACAPI_API_KEY'],
        },
        verifik: {
          configured: isVerifikConfigured(),
          requiredEnv: ['VERIFIK_TOKEN'],
        },
        gemini: {
          configured: imgStatus.tiers.tier4_gemini_representative.available,
          requiredEnv: ['GEMINI_API_KEY'],
        },
        googleMaps: {
          configured: hasMapsKey,
          requiredEnv: ['VITE_GOOGLE_MAPS_API_KEY'],
        },
        onePay: {
          exclusiveGateway: true,
          configured: onePayCfg.configured,
          environment: onePayCfg.environment,
          webhookSignatureConfigured: onePayCfg.webhookConfigured,
          requiredEnv: ['ONEPAY_API_KEY', 'ONEPAY_WEBHOOK_SECRET', 'ONEPAY_WEBHOOK_TOKEN'],
        },
        firebaseAuthAndFirestore: {
          configured: firebaseConfigExists,
        },
        privateStorage: {
          configured: true,
          persistentSigningSecretConfigured: hasCustomStorageSecret,
          requiredProdEnv: ['TROPPA_STORAGE_SIGNING_SECRET', 'TROPPA_REPORT_VERIFY_SECRET'],
        },
        encryptionAtRest: {
          enabled: true,
          persistentKeyConfigured: hasCustomEncryptionKey,
          requiredProdEnv: ['VEHICLE_DATA_ENCRYPTION_KEY', 'VEHICLE_DATA_HASH_SALT'],
        },
        notifications: {
          inAppAndBrowserSupported: true,
          backgroundPushConfigured: Boolean((process.env.FCM_SERVER_KEY ?? process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? '').trim()),
        },
      },
      securityFlags: {
        persistentQrSecretConfigured: hasCustomQrSecret,
        hstsEnabled: IS_PROD,
      },
      queue: heavyTaskQueue.getStats(),
      performance: performanceMonitor.getSnapshot(),
    });
  });

  app.get(
    '/api/v1/account/backup/export',
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      const uid = requireVerifiedFirebaseUid(req, res);
      if (!uid) return;

      const transactions = onePayService.listTransactionsForUid(uid);
      const receipts = transactions.map((t) => buildOnePayReceiptSummary(t));
      const queryCacheRecords = vehicleQueryCacheService.listOwnerRecords({ uid });
      const privateFiles = listPrivateFilesMetadataForOwner(uid);
      const auditLogs = productionAuditTrail.listForUid(uid, 120);

      const envelope = buildSignedAccountBackup(uid, {
        onePayTransactions: transactions,
        receipts,
        queryCacheRecords,
        privateFiles,
        auditLogs,
      });

      productionAuditTrail.record({
        uid,
        action: 'backup_exported',
        resource: 'account_backup',
        outcome: 'ok',
        detail: `Copia de seguridad firmada SHA-256 exportada (${transactions.length} pagos, ${privateFiles.length} archivos privados).`,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        backup: envelope,
      });
    }
  );

  app.get(
    '/api/v1/account/audit-log',
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      const uid = requireVerifiedFirebaseUid(req, res);
      if (!uid) return;

      const rawLimit = Number(req.query.limit ?? 80);
      const limitCount = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, Math.floor(rawLimit))) : 80;
      const entries = productionAuditTrail.listForUid(uid, limitCount);

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        count: entries.length,
        entries,
      });
    }
  );

  // Public Secure QR Verification Endpoint (ZERO personal data, ZERO private document download!)
  app.get('/api/v1/reports/verify/:reportNumber', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`qr:${ip}`, 30, 60_000)) {
      res.status(429).json({ error: 'Demasiadas verificaciones. Intenta de nuevo en un minuto.' });
      return;
    }

    const reportNumber = String(req.params.reportNumber ?? '').trim();
    const token = String(req.query.v ?? '').trim();
    const result = verifyReportQrToken(reportNumber, token);

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const wantsJson =
      String(req.headers.accept ?? '').includes('application/json') ||
      String(req.query.format ?? '') === 'json';

    if (wantsJson) {
      res.status(result.valid ? 200 : 404).json(result);
      return;
    }

    const escapeHtml = (s: string) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const statusBadgeBg = result.valid ? '#ECFCCB' : '#FEE2E2';
    const statusBadgeFg = result.valid ? '#365314' : '#991B1B';
    const statusText = result.valid
      ? 'INFORME AUTÉNTICO VERIFICADO'
      : result.expired
        ? 'VIGENCIA EXPIRADA'
        : 'VERIFICACIÓN NO VÁLIDA';

    const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Verificación de Informe · Troppa</title>
  <style>
    body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#EFF1F2;color:#1D1F24;padding:24px 16px;}
    .card{max-width:460px;margin:0 auto;background:#fff;border-radius:22px;overflow:hidden;box-shadow:0 8px 28px rgba(0,0,0,0.08);}
    .top{background:#B5ED33;padding:20px 22px;display:flex;align-items:center;justify-content:space-between;}
    .brand{font-size:24px;font-weight:800;letter-spacing:-0.04em;color:#1D1F24;}
    .pill{background:#1D1F24;color:#B5ED33;font-size:10px;font-weight:700;padding:5px 10px;border-radius:999px;letter-spacing:0.04em;}
    .body{padding:22px;}
    .status{display:inline-block;padding:6px 12px;border-radius:999px;font-size:11px;font-weight:700;background:${statusBadgeBg};color:${statusBadgeFg};margin-bottom:14px;}
    h1{font-size:18px;margin:0 0 8px;}
    p{font-size:13px;line-height:1.55;color:#4B5058;margin:0 0 14px;}
    .grid{background:#F7F8F9;border-radius:14px;padding:14px;display:grid;gap:10px;font-size:12.5px;}
    .row{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #ECEEF0;padding-bottom:8px;}
    .row:last-child{border-bottom:none;padding-bottom:0;}
    .k{color:#767C86;}
    .v{font-weight:700;color:#1D1F24;text-align:right;}
    .note{margin-top:16px;background:#FEF3C7;color:#92400E;border-radius:12px;padding:12px;font-size:11.5px;line-height:1.45;}
  </style>
</head>
<body>
  <main class="card">
    <div class="top">
      <div class="brand">Troppa</div>
      <div class="pill">VERIFICACIÓN QR</div>
    </div>
    <div class="body">
      <div class="status">${escapeHtml(statusText)}</div>
      <h1>Historial Vehicular Premium</h1>
      <p>${escapeHtml(result.message)}</p>
      <div class="grid">
        <div class="row"><span class="k">Número de informe</span><span class="v">${escapeHtml(result.reportNumber)}</span></div>
        ${result.maskedPlate ? `<div class="row"><span class="k">Placa (enmascarada)</span><span class="v">${escapeHtml(result.maskedPlate)}</span></div>` : ''}
        ${result.consultedAt ? `<div class="row"><span class="k">Fecha de consulta</span><span class="v">${escapeHtml(result.consultedAt)}</span></div>` : ''}
        ${result.sha256Prefix ? `<div class="row"><span class="k">Huella SHA-256</span><span class="v">${escapeHtml(result.sha256Prefix)}</span></div>` : ''}
        <div class="row"><span class="k">Tipo de documento</span><span class="v">Informe privado de consulta</span></div>
      </div>
      <div class="note">
        <strong>Aviso importante:</strong> Este documento es un informe privado informativo de Troppa y <strong>NO es un certificado oficial del RUNT</strong>. Por privacidad (Ley 1581 de 2012), este QR nunca expone datos personales ni permite descargar documentos privados sin autorización del titular.
      </div>
    </div>
  </main>
</body>
</html>`;

    res.status(result.valid ? 200 : 404).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
  });

  // VehicleImageService: non-sensitive status & priority-tier availability (never exposes API keys)
  app.get('/api/v1/vehicles/image/status', async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json(vehicleImageService.getStatusSnapshot(identity?.ownerId));
  });

  // VehicleImageService: 5-tier priority resolution (1. User photo -> 2. Licensed OEM -> 3. Authorized catalog -> 4. Gemini representative -> 5. Generic silhouette)
  const handleResolveVehicleImage = async (
    req: AuthedVehicleRequest,
    res: express.Response
  ) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const resolved = await vehicleImageService.resolveVehicleImage({
      vehicleType: typeof body.vehicleType === 'string' ? body.vehicleType : 'moto',
      brand: typeof body.brand === 'string' ? body.brand : '',
      line: typeof body.line === 'string' ? body.line : '',
      model: typeof body.model === 'string' ? body.model : '',
      year: typeof body.year === 'string' ? body.year : '',
      color: typeof body.color === 'string' ? body.color : '',
      bodywork: typeof body.bodywork === 'string' ? body.bodywork : '',
      version: typeof body.version === 'string' ? body.version : '',
      trimLevel: typeof body.trimLevel === 'string' ? body.trimLevel : '',
      generation: typeof body.generation === 'string' ? body.generation : '',
      powertrain: typeof body.powertrain === 'string' ? body.powertrain : '',
      engineSpec: typeof body.engineSpec === 'string' ? body.engineSpec : '',
      vehicleClassLabel: typeof body.vehicleClassLabel === 'string' ? body.vehicleClassLabel : '',
      displacementCc: typeof body.displacementCc === 'string' ? body.displacementCc : '',
      plate: typeof body.plate === 'string' ? body.plate : '',
      vehicleId: typeof body.vehicleId === 'string' ? body.vehicleId : '',
      userPhotoStoragePath:
        typeof body.userPhotoStoragePath === 'string' ? body.userPhotoStoragePath : null,
      allowAiGeneration: body.allowAiGeneration !== false,
      forceRegenerate: body.forceRegenerate === true,
      callerId: req.vehicleCaller!.ownerId,
    });
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.json(resolved);
  };

  app.post(
    '/api/v1/vehicles/image/resolve',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    handleResolveVehicleImage
  );

  app.post(
    '/api/v1/vehicles/side-image/resolve',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    handleResolveVehicleImage
  );

  // CarImages API: public non-secret SDK bootstrap config (NEVER returns CARIMAGES_API_SECRET)
  app.get('/api/v1/carimages/sdk-config', (_req, res) => {
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.json(carImagesService.getPublicSdkConfig());
  });

  // CarImages API: non-sensitive status, quota & cache metrics (never exposes credentials)
  app.get('/api/v1/carimages/status', async (req, res) => {
    const identity = await resolveCallerIdentity(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json(carImagesService.getStatusSnapshot(identity?.ownerId));
  });

  // CarImages API: server-verified 2D exact model lookup (uses check:true + X-Api-Secret server-side)
  app.post(
    '/api/v1/carimages/resolve',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawView = typeof body.view === 'string' ? body.view : 'side';
      const safeView =
        rawView === 'side' ||
        rawView === 'side-r' ||
        rawView === 'front34' ||
        rawView === 'front34-r' ||
        rawView === 'front' ||
        rawView === 'rear34' ||
        rawView === 'rear34-r' ||
        rawView === 'rear'
          ? rawView
          : 'side';
      const rawFormat = typeof body.format === 'string' ? body.format : 'webp';
      const safeFormat = rawFormat === 'png' || rawFormat === 'jpg' ? rawFormat : 'webp';
      const safeWidth =
        typeof body.width === 'number' && Number.isFinite(body.width)
          ? Math.min(1200, Math.max(200, Math.round(body.width)))
          : 800;

      const resolved = await carImagesService.resolveVehicle2D({
        vehicleType: typeof body.vehicleType === 'string' ? body.vehicleType : 'carro',
        brand: typeof body.brand === 'string' ? body.brand : '',
        line: typeof body.line === 'string' ? body.line : '',
        model: typeof body.model === 'string' ? body.model : '',
        year: typeof body.year === 'string' ? body.year : '',
        generation: typeof body.generation === 'string' ? body.generation : '',
        version: typeof body.version === 'string' ? body.version : '',
        trimLevel: typeof body.trimLevel === 'string' ? body.trimLevel : '',
        bodywork: typeof body.bodywork === 'string' ? body.bodywork : '',
        color: typeof body.color === 'string' ? body.color : '',
        vehicleClassLabel: typeof body.vehicleClassLabel === 'string' ? body.vehicleClassLabel : '',
        displacementCc: typeof body.displacementCc === 'string' ? body.displacementCc : '',
        powertrain: typeof body.powertrain === 'string' ? body.powertrain : '',
        engineSpec: typeof body.engineSpec === 'string' ? body.engineSpec : '',
        view: safeView,
        width: safeWidth,
        format: safeFormat,
        callerId: req.vehicleCaller!.ownerId,
      });

      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.status(resolved.rateLimited ? 429 : 200).json(resolved);
    }
  );

  // CarImages API: lazy on-demand 3D GLB availability lookup (never auto-invoked on home screen)
  app.post(
    '/api/v1/carimages/3d/resolve',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const resolved = await carImagesService.resolveVehicle3D({
        vehicleType: typeof body.vehicleType === 'string' ? body.vehicleType : 'carro',
        brand: typeof body.brand === 'string' ? body.brand : '',
        line: typeof body.line === 'string' ? body.line : '',
        model: typeof body.model === 'string' ? body.model : '',
        year: typeof body.year === 'string' ? body.year : '',
        callerId: req.vehicleCaller!.ownerId,
      });

      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.status(resolved.rateLimited ? 429 : 200).json(resolved);
    }
  );

  // VehicleImageService: server-side background removal + pixel-level alpha verification for user photos & cutouts
  app.post(
    '/api/v1/vehicles/image/remove-background',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const imageDataUrl =
        typeof body.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
      const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
        imageDataUrl
      );
      if (!match) {
        res.status(400).json({
          ok: false,
          error: 'Formato de imagen inválido. Envía PNG, JPEG o WebP en base64.',
        });
        return;
      }

      const rawBuf = Buffer.from(match[2], 'base64');
      if (rawBuf.byteLength < 256 || rawBuf.byteLength > 10 * 1024 * 1024) {
        res.status(413).json({
          ok: false,
          error: 'La imagen debe pesar entre 256 B y 10 MB.',
        });
        return;
      }

      const outputFormat = body.outputFormat === 'webp' ? 'webp' : 'png';
      const vehicleColorHint =
        typeof body.vehicleColorHint === 'string' ? body.vehicleColorHint.slice(0, 48) : '';
      const rawSource = typeof body.sourceProvider === 'string' ? body.sourceProvider : 'unknown';
      const safeSourceProvider =
        rawSource === 'user_photo' ||
        rawSource === 'manufacturer_official' ||
        rawSource === 'carimages_api' ||
        rawSource === 'authorized_catalog' ||
        rawSource === 'gemini_representative'
          ? rawSource
          : 'unknown';
      const vehicleType = body.vehicleType === 'moto' ? 'moto' : 'carro';

      try {
        const result = await vehicleBackgroundRemovalService.processVehicleImageBackground(rawBuf, {
          outputFormat,
          vehicleColorHint,
          vehicleType,
          sourceProvider: safeSourceProvider,
          flipToFaceLeft: body.flipToFaceLeft === true,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.status(result.blockedByLicense ? 403 : 200).json({
          ok: result.ok,
          dataUrl: `data:${result.mimeType};base64,${result.buffer.toString('base64')}`,
          mimeType: result.mimeType,
          modified: result.modified,
          blockedByLicense: result.blockedByLicense,
          reason: result.reason,
          cacheHit: result.cacheHit,
          alphaReport: result.alphaReport,
          qualityReport: result.qualityReport,
          segmentationMethod: result.segmentationMethod,
        });
      } catch {
        res.status(422).json({
          ok: false,
          error: 'No se pudo procesar la transparencia de esta imagen.',
        });
      }
    }
  );

  // VehicleImageValidationService: automatic pre-display validation (11-attribute identity + pixel transparency + advisory Gemini Vision)
  app.post(
    '/api/v1/vehicles/image/validate',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const expected =
        body.expectedVehicle && typeof body.expectedVehicle === 'object'
          ? (body.expectedVehicle as Record<string, unknown>)
          : null;
      if (!expected) {
        res.status(400).json({
          ok: false,
          error: 'Debes enviar expectedVehicle con marca y línea comercial del vehículo.',
        });
        return;
      }

      let imageBuffer: Buffer | null = null;
      let mimeType: string | undefined;
      if (typeof body.imageDataUrl === 'string' && body.imageDataUrl.trim()) {
        const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
          body.imageDataUrl.trim()
        );
        if (!match) {
          res.status(400).json({
            ok: false,
            error: 'Formato de imageDataUrl inválido. Usa PNG, JPEG o WebP en base64.',
          });
          return;
        }
        imageBuffer = Buffer.from(match[2], 'base64');
        if (imageBuffer.byteLength < 64 || imageBuffer.byteLength > 10 * 1024 * 1024) {
          res.status(413).json({
            ok: false,
            error: 'La imagen debe pesar entre 64 B y 10 MB.',
          });
          return;
        }
        mimeType = match[1] === 'jpg' ? 'image/jpeg' : `image/${match[1]}`;
      }

      const candidate =
        body.candidateMetadata && typeof body.candidateMetadata === 'object'
          ? (body.candidateMetadata as Record<string, unknown>)
          : null;
      const rawSource = typeof body.sourceProvider === 'string' ? body.sourceProvider : 'unknown';
      const safeSourceProvider =
        rawSource === 'user_photo' ||
        rawSource === 'manufacturer_official' ||
        rawSource === 'carimages_api' ||
        rawSource === 'authorized_catalog' ||
        rawSource === 'gemini_representative' ||
        rawSource === 'generic_silhouette'
          ? rawSource
          : 'unknown';

      const str = (obj: Record<string, unknown> | null, key: string, max = 64): string =>
        obj && typeof obj[key] === 'string' ? obj[key].trim().slice(0, max) : '';

      try {
        const report = await vehicleImageValidationService.validateVehicleImage({
          expectedVehicle: {
            vehicleType: str(expected, 'vehicleType', 20) || 'carro',
            vehicleClassLabel: str(expected, 'vehicleClassLabel', 60),
            brand: str(expected, 'brand', 60),
            line: str(expected, 'line', 60),
            model: str(expected, 'model', 60),
            year: str(expected, 'year', 8),
            generation: str(expected, 'generation', 48),
            version: str(expected, 'version', 48),
            trimLevel: str(expected, 'trimLevel', 48),
            bodywork: str(expected, 'bodywork', 48),
            color: str(expected, 'color', 48),
            displacementCc: str(expected, 'displacementCc', 24),
            powertrain: str(expected, 'powertrain', 24),
            engineSpec: str(expected, 'engineSpec', 48),
          },
          candidateMetadata: candidate
            ? {
                vehicleType: str(candidate, 'vehicleType', 20) || str(expected, 'vehicleType', 20) || 'carro',
                vehicleClassLabel: str(candidate, 'vehicleClassLabel', 60),
                brand: str(candidate, 'brand', 60),
                line: str(candidate, 'line', 60),
                model: str(candidate, 'model', 60),
                year: str(candidate, 'year', 8),
                generation: str(candidate, 'generation', 48),
                version: str(candidate, 'version', 48),
                trimLevel: str(candidate, 'trimLevel', 48),
                bodywork: str(candidate, 'bodywork', 48),
                color: str(candidate, 'color', 48),
                displacementCc: str(candidate, 'displacementCc', 24),
                powertrain: str(candidate, 'powertrain', 24),
                engineSpec: str(candidate, 'engineSpec', 48),
              }
            : null,
          imageBuffer,
          mimeType,
          sourceProvider: safeSourceProvider,
          runAdvisoryAiCheck: body.runAdvisoryAiCheck === true,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ok: true,
          report,
        });
      } catch {
        res.status(422).json({
          ok: false,
          error: 'No se pudo completar la validación automática de la imagen.',
        });
      }
    }
  );

  // PlacAPI Full Bundle Verification (POST /api/consulta-full · 3 credits) enriched with VehicleIntelligenceService
  app.post(
    '/api/v1/placapi/full-verify',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const callerId = req.vehicleCaller!.ownerId;

    const plate = typeof req.body?.plate === 'string' ? req.body.plate : '';
    const docType = typeof req.body?.docType === 'string' ? req.body.docType : 'CC';
    const docNumber = typeof req.body?.docNumber === 'string' ? req.body.docNumber : '';
    const primerApellido = typeof req.body?.primerApellido === 'string' ? req.body.primerApellido : undefined;
    const ciudad = typeof req.body?.ciudad === 'string' ? req.body.ciudad : undefined;
    const rawLat = req.body?.lat;
    const rawLng = req.body?.lng;
    const lat = typeof rawLat === 'number' && Number.isFinite(rawLat) ? rawLat : null;
    const lng = typeof rawLng === 'number' && Number.isFinite(rawLng) ? rawLng : null;
    const refresh = req.body?.refresh === true;

    const result = await executePlacApiFullVerification(
      {
        plate,
        docType: docType as ColombianDocumentType,
        docNumber,
        primerApellido,
        ciudad,
        lat,
        lng,
        refresh,
      },
      { callerId }
    );

    if (result.status === 'invalid_request') {
      res.status(400).json(result);
      return;
    }
    if (result.status === 'rate_limited') {
      if (result.creditUsage?.retryAfterSeconds) {
        res.setHeader('Retry-After', String(result.creditUsage.retryAfterSeconds));
      }
      res.status(429).json(result);
      return;
    }
    if (result.status === 'credits_exhausted') {
      res.status(402).json(result);
      return;
    }

    // Attach normalized UnifiedVehicleIntelligence metadata (attribution, inconsistencies, partial status, retention)
    if (result.bundle) {
      const placAdapter = new PlacApiIntelligenceAdapter();
      const verifikAdapter = new VerifikIntelligenceAdapter();
      const verifikBlock = result.bundle.propietarios ?? null;
      const consultedAt = result.bundle.consultedAt || new Date().toISOString();
      const reportId = result.bundle.reportId || `vis_${result.plate}_${Date.now().toString(36)}`;

      const { intelligence } = vehicleIntelligenceService.normalizeContributions({
        plate: result.plate,
        reportId,
        consultedAt,
        contributions: [
          {
            providerId: placAdapter.id,
            providerName: placAdapter.name,
            capabilities: placAdapter.capabilities,
            configured: result.configured,
            attempted: true,
            ok: result.ok,
            fromCache: result.fromCache === true,
            latencyMs: result.latencyMs,
            consultedAt,
            updatedAt: result.bundle.consultedAt,
            retention: placAdapter.retention,
            providerRequestId: reportId,
            message: result.message,
            placApiBundle: result.bundle,
          },
          {
            providerId: verifikAdapter.id,
            providerName: verifikAdapter.name,
            capabilities: verifikAdapter.capabilities,
            configured: isVerifikConfigured(),
            attempted: Boolean(verifikBlock),
            ok: Boolean(verifikBlock?.available),
            fromCache: false,
            latencyMs: 0,
            consultedAt,
            updatedAt: verifikBlock?.providerCertifiedAt ?? verifikBlock?.consultedAt ?? null,
            retention: verifikAdapter.retention,
            providerRequestId: verifikBlock?.providerRequestId ?? null,
            errorCode: verifikBlock && !verifikBlock.available ? verifikBlock.status : null,
            statusOverride: !isVerifikConfigured()
              ? 'unavailable'
              : verifikBlock?.available
                ? undefined
                : verifikBlock?.status === 'not_found'
                  ? 'unavailable'
                  : 'query_error',
            message:
              verifikBlock?.errorMessage ??
              (verifikBlock?.available
                ? 'Historial anónimo de propietarios, financiación y prendas consultado en Verifik.'
                : 'Verifik pendiente de configuración o sin registros para esta placa.'),
            verifikBlock,
          },
        ],
      });

      result.bundle.intelligence = intelligence;
      result.intelligence = intelligence;
    }

    res.json(result);
  });

  // PlacAPI Individual Official Service Proxy (RUNT, Traspasos, Multas, Comparendos, Impuestos, Avalúo, Pérdida Total, Hurto, Prendas RGM, Pico y Placa, Licencia, Suspensión)
  // Routed through VehicleQueryCacheService with independent refresh policies per domain & zero-credit cache hits.
  app.post(
    '/api/v1/placapi/service/:serviceId',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const rawServiceId = String(req.params.serviceId ?? '').trim();
      if (!isPlacApiServiceId(rawServiceId) || rawServiceId === 'consulta_full') {
        res.status(400).json({
          ok: false,
          status: 'invalid_request',
          message:
            'Servicio de PlacAPI no reconocido. Usa consulta_runt, apto_traspaso, multas, comparendos, impuestos, avaluo, perdida_total, reporte_hurto, garantias_rgm, pico_y_placa, licencia o suspension_licencia.',
        });
        return;
      }

      const serviceToDomain: Record<string, VehicleDataDomain> = {
        pico_y_placa: 'pico_y_placa',
        multas: 'fines_simit',
        comparendos: 'fines_simit',
        impuestos: 'taxes',
        avaluo: 'commercial_valuation',
        perdida_total: 'accidents_claims',
        reporte_hurto: 'accidents_claims',
        garantias_rgm: 'liens_embargoes_pledges',
        licencia: 'driver_license',
        suspension_licencia: 'driver_license',
        consulta_runt: 'technical_specs',
        apto_traspaso: 'technical_specs',
      };
      const domain: VehicleDataDomain = serviceToDomain[rawServiceId] ?? 'technical_specs';

      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawLat = body.lat;
      const rawLng = body.lng;
      const plateStr = typeof body.plate === 'string' ? body.plate : '';
      const vehicleIdStr = typeof body.vehicleId === 'string' ? body.vehicleId.trim().slice(0, 128) : '';
      const rawTrigger = typeof body.triggerMode === 'string' ? body.triggerMode : undefined;
      const triggerMode: RefreshTriggerMode =
        rawTrigger === 'scheduled' || rawTrigger === 'manual' || rawTrigger === 'initial'
          ? rawTrigger
          : body.refresh === true
            ? 'manual'
            : 'initial';
      const linkedExpiryDateIso =
        typeof body.linkedExpiryDateIso === 'string' ? body.linkedExpiryDateIso.slice(0, 40) : null;

      const ownerId = req.vehicleCaller!.ownerId;
      const cacheExec = await vehicleQueryCacheService.executeWithIntelligentCache({
        uid: ownerId,
        vehicleId: vehicleIdStr || plateStr || rawServiceId,
        plate: plateStr || 'SINPLACA',
        providerId: 'placapi',
        providerName: 'PlacAPI',
        endpoint: `/api/v1/placapi/service/${rawServiceId}`,
        domain,
        triggerMode,
        refresh: body.refresh === true,
        linkedExpiryDateIso,
        providerMaxRetentionDays: 30,
        providerAllowsScheduled: VEHICLE_DOMAIN_REFRESH_POLICIES[domain].allowScheduledRefresh,
        fetcher: async () => {
          const upstream = await executePlacApiServiceQuery(
            {
              serviceId: rawServiceId,
              plate: plateStr || undefined,
              docType: typeof body.docType === 'string' ? body.docType : undefined,
              docNumber: typeof body.docNumber === 'string' ? body.docNumber : undefined,
              primerApellido: typeof body.primerApellido === 'string' ? body.primerApellido : undefined,
              ciudad: typeof body.ciudad === 'string' ? body.ciudad : undefined,
              departamento: typeof body.departamento === 'string' ? body.departamento : undefined,
              lat: typeof rawLat === 'number' && Number.isFinite(rawLat) ? rawLat : null,
              lng: typeof rawLng === 'number' && Number.isFinite(rawLng) ? rawLng : null,
              refresh: body.refresh === true,
            },
            { callerId: ownerId }
          );
          const verificationStatus =
            upstream.ok
              ? 'verified'
              : upstream.status === 'pending_credentials' ||
                  upstream.status === 'invalid_request' ||
                  upstream.status === 'not_found'
                ? 'unavailable'
                : 'query_error';
          return {
            ok: upstream.ok,
            payload: upstream,
            verificationStatus,
            authorizedResult: {
              reportId: `plac_${rawServiceId}_${Date.now().toString(36)}`,
              completeness: upstream.ok ? 'complete' : 'unavailable',
              summaryHeadline: (upstream.message || `Consulta ${rawServiceId} procesada.`).slice(0, 180),
              recordsCount: upstream.data ? 1 : 0,
              fieldsUpdated: [rawServiceId, domain],
              hasAlerts: !upstream.ok,
              highlights: {
                serviceId: rawServiceId,
                domain,
                ok: upstream.ok,
              },
            },
            sourceUpdatedAt: new Date().toISOString(),
            creditsConsumed: upstream.fromCache ? 0 : (upstream.ok ? 1 : 0),
            cacheable: upstream.ok,
          };
        },
      });

      const result = cacheExec.payload;
      if (!result) {
        res.status(200).json({
          ok: false,
          status: 'scheduled_skipped',
          message: 'Consulta programada omitida por política contractual del proveedor.',
          servedFromCache: cacheExec.servedFromCache,
          deduplicatedReason: cacheExec.deduplicatedReason,
          cooldownRemainingSeconds: cacheExec.cooldownRemainingSeconds,
          queryCacheRecord: cacheExec.record,
        });
        return;
      }

      if (result.status === 'invalid_request') {
        res.status(400).json(result);
        return;
      }
      if (result.status === 'rate_limited') {
        if (result.creditUsage?.retryAfterSeconds) {
          res.setHeader('Retry-After', String(result.creditUsage.retryAfterSeconds));
        }
        res.status(429).json(result);
        return;
      }
      if (result.status === 'credits_exhausted') {
        res.status(402).json(result);
        return;
      }

      res.json({
        ...result,
        fromCache: cacheExec.servedFromCache || result.fromCache,
        servedFromCache: cacheExec.servedFromCache,
        deduplicatedReason: cacheExec.deduplicatedReason,
        cooldownRemainingSeconds: cacheExec.cooldownRemainingSeconds,
        queryCacheRecord: cacheExec.record,
      });
    }
  );

  // Owner-scoped automatic monitoring notifications & audit logs
  app.get('/api/vehicles/monitoring/notifications', requireVehicleCaller, (req: AuthedVehicleRequest, res) => {
    const ownerId = req.vehicleCaller!.ownerId;
    res.json({
      ...listOwnerNotifications(ownerId),
      auditLogs: getAuditLogsForOwner(ownerId),
    });
  });

  app.post(
    '/api/vehicles/monitoring/run',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      const ownerId = req.vehicleCaller!.ownerId;
      const summary = runVehicleMonitoringCycle(new Date());
      res.json({
        summary,
        ...listOwnerNotifications(ownerId),
      });
    }
  );

  app.patch(
    '/api/vehicles/monitoring/notifications/:notifId/read',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      const notifId = String(req.params.notifId ?? '').trim();
      if (!isValidEntityId(notifId)) {
        res.status(400).json({ error: 'Identificador de notificación inválido.' });
        return;
      }
      const updated = markOwnerNotificationRead(req.vehicleCaller!.ownerId, notifId);
      if (!updated) {
        res.status(404).json({ error: 'Notificación no encontrada.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  // Ley 1581 de 2012 Right to Erasure
  app.delete(
    '/api/vehicles/privacy/purge',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      const ownerId = req.vehicleCaller!.ownerId;
      const cleanUid = ownerId.replace(/^fb_/, '');
      const result = purgeOwnerPersonalData(ownerId);
      const purgedCacheEntries = vehicleQueryCacheService.purgeOwnerCache(cleanUid);
      const purgedAuditEntries = productionAuditTrail.purgeForUid(cleanUid);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        policy: 'ley_1581_erasure_completed',
        purgedCacheEntries,
        purgedAuditEntries,
        ...result,
      });
    }
  );

  // Main Integral Lookup: plate + owner document type/number + consents
  app.post(
    '/api/vehicles/lookup',
    requireSafeOrigin,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const ownerId = req.vehicleCaller!.ownerId;
      const rateKey = `${ownerId}:${req.ip ?? 'local'}`;
      const limitCheck = checkVehicleLookupRateLimit(rateKey);
      if (!limitCheck.allowed) {
        res.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
        res.status(429).json({
          error: `Límite de consultas vehiculares alcanzado para prevenir enumeración. Intenta nuevamente en ${limitCheck.retryAfterSeconds} segundos.`,
          retryAfterSeconds: limitCheck.retryAfterSeconds,
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const allowedCategories = new Set<IntegralVehicleCategory>([
        'carro',
        'camioneta',
        'moto',
        'electrico',
        'hibrido',
        'comercial',
      ]);
      const rawCategory = typeof body.vehicleCategory === 'string' ? body.vehicleCategory : 'carro';
      const normalizedRaw = rawCategory === 'motocicleta' ? 'moto' : rawCategory;
      const vehicleCategory: IntegralVehicleCategory = allowedCategories.has(
        normalizedRaw as IntegralVehicleCategory
      )
        ? (normalizedRaw as IntegralVehicleCategory)
        : 'carro';

      const result = await executeIntegralVehicleLookup({
        ownerId,
        plate: typeof body.plate === 'string' ? body.plate : '',
        documentType: (typeof body.documentType === 'string'
          ? body.documentType
          : 'CC') as ColombianDocumentType,
        documentNumber: typeof body.documentNumber === 'string' ? body.documentNumber : '',
        vehicleCategory,
        cityCode: isValidPicoCityCode(body.cityCode) ? body.cityCode : 'bogota',
        dataTreatmentAuthorized: body.dataTreatmentAuthorized === true,
        ownerQueryAuthorized: body.ownerQueryAuthorized === true,
      });

      if (!result.ok) {
        res.status(result.statusCode).json({
          error: result.error,
          fieldErrors: result.fieldErrors ?? {},
        });
        return;
      }

      res.status(result.cached ? 200 : 201).json({
        cached: result.cached,
        remainingQuota: limitCheck.remaining,
        vehicle: result.dossier,
      });
    }
  );

  // List authorized owner vehicles
  app.get('/api/vehicles', requireVehicleCaller, (req: AuthedVehicleRequest, res) => {
    const vehicles = listOwnerVehicles(req.vehicleCaller!.ownerId);
    res.json({
      count: vehicles.length,
      authMethod: req.vehicleCaller!.authMethod,
      vehicles,
    });
  });

  // Get full vehicle dossier by ID
  app.get('/api/vehicles/:id', requireVehicleCaller, (req: AuthedVehicleRequest, res) => {
    const dossier = resolveAuthorizedDossierOrRespond(req, res);
    if (!dossier) return;
    res.json({ vehicle: dossier });
  });

  // Domain-specific endpoints (SOAT, Tecnomecánica, Fines, Taxes, History, Restrictions)
  app.get('/api/vehicles/:id/soat', requireVehicleCaller, (req: AuthedVehicleRequest, res) => {
    const dossier = resolveAuthorizedDossierOrRespond(req, res);
    if (!dossier) return;
    res.json({
      vehicleId: dossier.id,
      plate: dossier.plate,
      lastUpdatedAt: dossier.soat.lastUpdatedAt,
      soat: dossier.soat,
    });
  });

  app.get(
    '/api/vehicles/:id/tecnomecanica',
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      const dossier = resolveAuthorizedDossierOrRespond(req, res);
      if (!dossier) return;
      res.json({
        vehicleId: dossier.id,
        plate: dossier.plate,
        lastUpdatedAt: dossier.tecnomecanica.lastUpdatedAt,
        tecnomecanica: dossier.tecnomecanica,
      });
    }
  );

  app.get('/api/vehicles/:id/fines', requireVehicleCaller, (req: AuthedVehicleRequest, res) => {
    const dossier = resolveAuthorizedDossierOrRespond(req, res);
    if (!dossier) return;
    res.json({
      vehicleId: dossier.id,
      plate: dossier.plate,
      lastUpdatedAt: dossier.fines.lastUpdatedAt,
      fines: dossier.fines,
    });
  });

  app.get('/api/vehicles/:id/taxes', requireVehicleCaller, (req: AuthedVehicleRequest, res) => {
    const dossier = resolveAuthorizedDossierOrRespond(req, res);
    if (!dossier) return;
    res.json({
      vehicleId: dossier.id,
      plate: dossier.plate,
      lastUpdatedAt: dossier.taxes.lastUpdatedAt,
      taxes: dossier.taxes,
    });
  });

  app.get('/api/vehicles/:id/history', requireVehicleCaller, (req: AuthedVehicleRequest, res) => {
    const dossier = resolveAuthorizedDossierOrRespond(req, res);
    if (!dossier) return;
    res.json({
      vehicleId: dossier.id,
      plate: dossier.plate,
      lastUpdatedAt: dossier.history.lastUpdatedAt,
      history: dossier.history,
    });
  });

  app.get(
    '/api/vehicles/:id/restrictions',
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      const dossier = resolveAuthorizedDossierOrRespond(req, res);
      if (!dossier) return;
      res.json({
        vehicleId: dossier.id,
        plate: dossier.plate,
        lastUpdatedAt: dossier.restrictions.lastUpdatedAt,
        restrictions: dossier.restrictions,
      });
    }
  );

  // Manual global or per-source refresh
  app.post(
    '/api/vehicles/:id/refresh',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (req: AuthedVehicleRequest, res) => {
      const vehicleId = String(req.params.id ?? '').trim();
      if (!isValidEntityId(vehicleId)) {
        res.status(400).json({ error: 'Identificador de vehículo inválido.' });
        return;
      }
      const source =
        typeof req.query.source === 'string'
          ? req.query.source
          : typeof req.body?.source === 'string'
            ? req.body.source
            : 'all';

      const result = await refreshAuthorizedVehicle({
        ownerId: req.vehicleCaller!.ownerId,
        vehicleId,
        source,
      });
      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }
      res.json({
        refreshedSources: result.refreshedSources,
        vehicle: result.dossier,
      });
    }
  );

  // Owner-verified official data synchronization (triggers real change detection & 30/15/7/3/1d alerts)
  app.patch(
    '/api/vehicles/:id/verified-data',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      const vehicleId = String(req.params.id ?? '').trim();
      if (!isValidEntityId(vehicleId)) {
        res.status(400).json({ error: 'Identificador de vehículo inválido.' });
        return;
      }
      const patch = (req.body ?? {}) as Parameters<typeof syncOwnerVerifiedOfficialData>[0]['patch'];
      const result = syncOwnerVerifiedOfficialData({
        ownerId: req.vehicleCaller!.ownerId,
        vehicleId,
        patch,
      });
      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }
      res.json({
        changesDetected: result.changesDetected,
        vehicle: result.dossier,
      });
    }
  );

  // Delete single authorized vehicle dossier
  app.delete(
    '/api/vehicles/:id',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    (req: AuthedVehicleRequest, res) => {
      const vehicleId = String(req.params.id ?? '').trim();
      if (!isValidEntityId(vehicleId)) {
        res.status(400).json({ error: 'Identificador de vehículo inválido.' });
        return;
      }
      const result = deleteAuthorizedVehicle(req.vehicleCaller!.ownerId, vehicleId);
      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }
      res.json({ ok: true, deleted: true });
    }
  );

  // =========================================================================
  // TROPPI COLOMBIAN TRAFFIC LAW INTELLIGENCE (RAG + VECTOR + OFFICIAL UPDATER)
  // =========================================================================

  // Knowledge base status & official sources metadata (centralized, never duplicated per user)
  app.get('/api/v1/troppi/legal/status', (_req, res) => {
    const kb = troppiLegalIntelligenceService.getKnowledgeBaseStatus();
    const updater = legalKnowledgeUpdater.getStatusSummary();
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({
      ok: true,
      knowledgeBase: kb,
      updater,
    });
  });

  // Retrieve full intact legal article by record ID (never truncated or split out of context)
  app.get('/api/v1/troppi/legal/article/:id', (req, res) => {
    const id = String(req.params.id ?? '').trim();
    if (!id || id.length > 120 || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      res.status(400).json({ error: 'Identificador de artículo jurídico inválido.' });
      return;
    }
    const article = troppiLegalIntelligenceService.getArticleById(id);
    if (!article) {
      res.status(404).json({ error: 'Artículo o norma no encontrado en la base jurídica oficial.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ ok: true, article });
  });

  const VALID_LEGAL_CITIES = new Set<string>([
    'Nacional', 'Bogotá', 'Medellín', 'Cali', 'Barranquilla', 'Cartagena',
    'Bucaramanga', 'Pereira', 'Manizales', 'Ibagué', 'Villavicencio', 'Otros municipios',
  ]);

  const VALID_TRAFFIC_PROCEDURE_TOPICS = new Set<TrafficProcedureTopicId>([
    'verificar_procedimiento',
    'derechos_control_vial',
    'causales_inmovilizacion',
    'como_impugnar',
    'notificacion_fotomultas',
    'plazos_legales',
    'descuentos_cursos',
    'recuperar_vehiculo_inmovilizado',
  ]);

  const VALID_LEGAL_DRAFT_TYPES = new Set<LegalDraftDocumentType>([
    'derecho_peticion',
    'solicitud_informacion',
    'solicitud_audiencia',
    'recurso_administrativo',
  ]);

  const resolveSanitizedLegalVehicleContext = async (
    req: express.Request
  ): Promise<LegalVehicleContextSnapshot | null> => {
    const rawVeh =
      req.body?.vehicleContext && typeof req.body.vehicleContext === 'object'
        ? (req.body.vehicleContext as Record<string, unknown>)
        : null;

    let vehicleContext: LegalVehicleContextSnapshot | null = null;
    if (rawVeh) {
      const clampStr = (v: unknown, max = 60) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
      const vType = rawVeh.vehicleType === 'moto' || rawVeh.vehicleType === 'car' ? rawVeh.vehicleType : undefined;
      const validDocStatus = (v: unknown) =>
        v === 'valid' || v === 'expiring_soon' || v === 'expired' || v === 'unknown' ? v : undefined;

      vehicleContext = {
        vehicleId: clampStr(rawVeh.vehicleId, 80),
        vehicleType: vType,
        plate: clampStr(rawVeh.plate, 12),
        brand: clampStr(rawVeh.brand, 40),
        line: clampStr(rawVeh.line, 40),
        modelYear: typeof rawVeh.modelYear === 'number' && Number.isFinite(rawVeh.modelYear) ? rawVeh.modelYear : undefined,
        serviceType: clampStr(rawVeh.serviceType, 30),
        displacementCc: typeof rawVeh.displacementCc === 'number' && Number.isFinite(rawVeh.displacementCc) ? rawVeh.displacementCc : undefined,
        city: clampStr(rawVeh.city, 40),
        soatStatus: validDocStatus(rawVeh.soatStatus),
        soatExpiryDate: clampStr(rawVeh.soatExpiryDate, 30),
        rtmStatus: validDocStatus(rawVeh.rtmStatus),
        rtmExpiryDate: clampStr(rawVeh.rtmExpiryDate, 30),
        finesCount: typeof rawVeh.finesCount === 'number' && Number.isFinite(rawVeh.finesCount) ? Math.max(0, Math.round(rawVeh.finesCount)) : undefined,
        finesTotalCop: typeof rawVeh.finesTotalCop === 'number' && Number.isFinite(rawVeh.finesTotalCop) ? Math.max(0, Math.round(rawVeh.finesTotalCop)) : undefined,
        hasRestrictionsOrEmbargoes:
          typeof rawVeh.hasRestrictionsOrEmbargoes === 'boolean' ? rawVeh.hasRestrictionsOrEmbargoes : undefined,
      };
    }

    // If caller is authenticated and provides a stored vehicleId, enrich strictly from cached dossier (0 paid calls)
    try {
      const caller = await resolveCallerIdentity(req);
      if (caller && vehicleContext?.vehicleId && isValidEntityId(vehicleContext.vehicleId)) {
        const storedLookup = getAuthorizedVehicleById(caller.ownerId, vehicleContext.vehicleId);
        const dossier = storedLookup.authorized ? storedLookup.dossier : null;
        if (dossier) {
          const parsedYear = dossier.runt.modelYear ? parseInt(String(dossier.runt.modelYear), 10) : NaN;
          vehicleContext = {
            ...vehicleContext,
            plate: vehicleContext.plate ?? dossier.plate,
            vehicleType: vehicleContext.vehicleType ?? (dossier.vehicleType === 'moto' ? 'moto' : 'car'),
            brand: vehicleContext.brand ?? (dossier.runt.brand || undefined),
            line: vehicleContext.line ?? (dossier.runt.line || undefined),
            modelYear: vehicleContext.modelYear ?? (Number.isFinite(parsedYear) ? parsedYear : undefined),
            serviceType: vehicleContext.serviceType ?? dossier.serviceType,
            city: vehicleContext.city ?? (dossier.restrictions.cityLabel || undefined),
            soatExpiryDate: vehicleContext.soatExpiryDate ?? (dossier.soat.expiryDate || undefined),
            rtmExpiryDate: vehicleContext.rtmExpiryDate ?? (dossier.tecnomecanica.expiryDate || undefined),
          };
        }
      }
    } catch {
      // Non-fatal: continue with already-provided sanitized vehicle snapshot
    }

    return vehicleContext;
  };

  // Ask Troppi a Colombian traffic/transport/mobility legal question (hybrid RAG + vehicle context, ZERO paid API calls)
  app.post('/api/v1/troppi/legal/ask', requireSafeOrigin, rateLimitWrites, async (req, res) => {
    const rawQuestion = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (rawQuestion.length < 3 || rawQuestion.length > 1200) {
      res.status(400).json({ error: 'Envía una consulta jurídica válida entre 3 y 1200 caracteres.' });
      return;
    }

    const rawCity = typeof req.body?.city === 'string' ? req.body.city.trim() : null;
    const requestedCity = rawCity && VALID_LEGAL_CITIES.has(rawCity) ? (rawCity as LegalJurisdictionCity) : null;
    const vehicleContext = await resolveSanitizedLegalVehicleContext(req);

    const updaterSummary = legalKnowledgeUpdater.getStatusSummary();
    const answer = await troppiLegalIntelligenceService.answerLegalQuestion({
      question: rawQuestion,
      city: requestedCity,
      vehicleContext,
      staleSourceWarning: updaterSummary.staleSourceWarning,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      answer,
    });
  });

  // Trigger manual verification against official .gov.co repositories (authenticated callers only)
  app.post(
    '/api/v1/troppi/legal/check-updates',
    requireSafeOrigin,
    rateLimitWrites,
    requireVehicleCaller,
    async (_req: AuthedVehicleRequest, res) => {
      const outcome = await legalKnowledgeUpdater.checkOfficialSources();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        ...outcome,
      });
    }
  );

  // Colombian traffic rights & procedures structured orientation (grounded exclusively in TroppiLegalIntelligenceService)
  app.post('/api/v1/troppi/legal/procedure-guidance', requireSafeOrigin, rateLimitWrites, async (req, res) => {
    const rawTopic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
    const rawQuestion = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 1200) : '';

    let resolvedTopic: TrafficProcedureTopicId | null = VALID_TRAFFIC_PROCEDURE_TOPICS.has(
      rawTopic as TrafficProcedureTopicId
    )
      ? (rawTopic as TrafficProcedureTopicId)
      : null;

    if (!resolvedTopic && rawQuestion.length >= 3) {
      const intent = detectProcedureIntent(rawQuestion);
      resolvedTopic = intent.topic ?? 'verificar_procedimiento';
    }

    if (!resolvedTopic) {
      res.status(400).json({
        error: 'Indica un tema válido de orientación procedimental o una consulta jurídica de al menos 3 caracteres.',
      });
      return;
    }

    const rawCity = typeof req.body?.city === 'string' ? req.body.city.trim() : null;
    const requestedCity = rawCity && VALID_LEGAL_CITIES.has(rawCity) ? (rawCity as LegalJurisdictionCity) : null;
    const rawModality = typeof req.body?.modality === 'string' ? req.body.modality.trim() : '';
    const modality: 'presencial' | 'fotomulta_sast' | 'no_determinada' =
      rawModality === 'presencial' || rawModality === 'fotomulta_sast' ? rawModality : 'no_determinada';
    const infractionDate =
      typeof req.body?.infractionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.infractionDate.trim())
        ? req.body.infractionDate.trim()
        : null;
    const notificationDate =
      typeof req.body?.notificationDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.notificationDate.trim())
        ? req.body.notificationDate.trim()
        : null;

    const vehicleContext = await resolveSanitizedLegalVehicleContext(req);
    const guidance = troppiTrafficRightsService.getTrafficProcedureGuidance({
      topic: resolvedTopic,
      question: rawQuestion || undefined,
      city: requestedCity,
      modality,
      infractionDate,
      notificationDate,
      vehicleContext,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      guidance,
    });
  });

  // Formal Colombian legal draft generator (NEVER auto-submits to any authority)
  app.post('/api/v1/troppi/legal/draft-document', requireSafeOrigin, rateLimitWrites, async (req, res) => {
    const rawDraftType = typeof req.body?.draftType === 'string' ? req.body.draftType.trim() : '';
    if (!VALID_LEGAL_DRAFT_TYPES.has(rawDraftType as LegalDraftDocumentType)) {
      res.status(400).json({
        error:
          'Tipo de borrador inválido. Opciones permitidas: derecho_peticion, solicitud_informacion, solicitud_audiencia, recurso_administrativo.',
      });
      return;
    }

    const clamp = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
    const rawModality = typeof req.body?.modality === 'string' ? req.body.modality.trim() : '';
    const modality: 'presencial' | 'fotomulta_sast' | 'no_determinada' =
      rawModality === 'presencial' || rawModality === 'fotomulta_sast' ? rawModality : 'no_determinada';

    const vehicleContext = await resolveSanitizedLegalVehicleContext(req);
    const draft = troppiTrafficRightsService.generateLegalDraft(
      {
        draftType: rawDraftType as LegalDraftDocumentType,
        plate: clamp(req.body?.plate, 12),
        comparendoNumber: clamp(req.body?.comparendoNumber, 64),
        infractionCode: clamp(req.body?.infractionCode, 24),
        infractionDate: clamp(req.body?.infractionDate, 10),
        notificationDate: clamp(req.body?.notificationDate, 10),
        authorityName: clamp(req.body?.authorityName, 140),
        city: clamp(req.body?.city, 48),
        modality,
        petitionerName: clamp(req.body?.petitionerName, 100),
        petitionerEmail: clamp(req.body?.petitionerEmail, 120),
        factsSummary: clamp(req.body?.factsSummary, 1000),
        specificRequest: clamp(req.body?.specificRequest, 800),
      },
      vehicleContext
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      draft,
    });
  });

  // Multimodal comparendo photo/PDF & text analyzer (server-side Gemini Vision + verified fact-date law)
  app.post('/api/v1/troppi/legal/analyze-comparendo', requireSafeOrigin, rateLimitWrites, async (req, res) => {
    const rawBase64 = typeof req.body?.base64Data === 'string' ? req.body.base64Data.trim() : '';
    const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : '';
    const rawFileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim().slice(0, 120) : '';
    const rawDocumentText = typeof req.body?.documentText === 'string' ? req.body.documentText.trim().slice(0, 4000) : '';
    const rawUserNotes = typeof req.body?.userNotes === 'string' ? req.body.userNotes.trim().slice(0, 1000) : '';

    if (!rawBase64 && rawDocumentText.length < 5 && rawUserNotes.length < 5) {
      res.status(400).json({
        error: 'Adjunta una fotografía o PDF de un comparendo (JPG, PNG, WebP o PDF) o incluye el texto del comparendo.',
      });
      return;
    }

    if (rawBase64) {
      if (!isAllowedAttachmentMime(rawMime)) {
        res.status(400).json({
          error: 'Formato de archivo no permitido. Usa únicamente imágenes JPG, PNG, WebP o documentos PDF.',
        });
        return;
      }
      if (rawBase64.length > 11_500_000) {
        res.status(413).json({
          error: 'El archivo adjunto supera el límite máximo permitido de 8 MB.',
        });
        return;
      }
    }

    const vehicleContext = await resolveSanitizedLegalVehicleContext(req);

    try {
      const analysis = await troppiTrafficRightsService.analyzeComparendo({
        base64Data: rawBase64 || undefined,
        mimeType: rawMime || undefined,
        fileName: rawFileName || undefined,
        documentText: rawDocumentText || undefined,
        userNotes: rawUserNotes || undefined,
        vehicleContext,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        analysis,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo procesar el archivo del comparendo.';
      res.status(400).json({ error: message });
    }
  });

  // Troppi Colombian Spanish voice transcription fallback endpoint (Gemini 3.5 Transcribe, server-side only)
  app.post('/api/v1/troppi/voice/transcribe', requireSafeOrigin, rateLimitWrites, async (req, res) => {
    const rawAudioBase64 = req.body?.audioBase64;
    const rawMimeType = req.body?.mimeType;

    const result = await transcribeColombianAudio(rawAudioBase64, rawMimeType);
    res.setHeader('Cache-Control', 'no-store');
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json(result);
  });

  // Colombian VehicleCatalogService endpoints (10 categories, cascading Brand -> Line -> Year -> Gen -> Version -> CC -> Fuel -> Color)
  app.get('/api/v1/vehicles/catalog/status', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ ok: true, ...vehicleCatalogService.getStatusSnapshot() });
  });

  app.get('/api/v1/vehicles/catalog/types', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ ok: true, types: vehicleCatalogService.getCategories() });
  });

  app.get('/api/v1/vehicles/catalog/brands', (req, res) => {
    const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : null;
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ ok: true, categoryId, brands: vehicleCatalogService.getBrands(categoryId) });
  });

  app.get('/api/v1/vehicles/catalog/lines', (req, res) => {
    const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : null;
    const brand = typeof req.query.brand === 'string' ? req.query.brand : null;
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({
      ok: true,
      categoryId,
      brand,
      lines: vehicleCatalogService.getLines(categoryId, brand),
    });
  });

  app.get('/api/v1/vehicles/catalog/details', (req, res) => {
    const details = vehicleCatalogService.getModelDetails({
      categoryId: typeof req.query.categoryId === 'string' ? req.query.categoryId : null,
      brand: typeof req.query.brand === 'string' ? req.query.brand : null,
      line: typeof req.query.line === 'string' ? req.query.line : null,
      year: typeof req.query.year === 'string' ? req.query.year : null,
      generation: typeof req.query.generation === 'string' ? req.query.generation : null,
      version: typeof req.query.version === 'string' ? req.query.version : null,
    });
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ ok: true, ...details });
  });

  app.get('/api/v1/vehicles/catalog/validate', (req, res) => {
    const validation = vehicleCatalogService.validateCombination({
      categoryId: typeof req.query.categoryId === 'string' ? req.query.categoryId : null,
      brand: typeof req.query.brand === 'string' ? req.query.brand : null,
      line: typeof req.query.line === 'string' ? req.query.line : null,
      year: typeof req.query.year === 'string' ? req.query.year : null,
      generation: typeof req.query.generation === 'string' ? req.query.generation : null,
      version: typeof req.query.version === 'string' ? req.query.version : null,
    });
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({ ok: true, ...validation });
  });

  app.get('/api/v1/vehicles/catalog/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : null;
    const brand = typeof req.query.brand === 'string' ? req.query.brand : null;
    const result = await vehicleCatalogService.searchModels(q, {
      categoryId,
      brand,
      limit: 20,
    });
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({ ok: true, ...result });
  });

  // Troppi Colombian Spanish AI spoken response synthesis (Gemini 3.8 Flash Lite TTS)
  app.post('/api/v1/troppi/voice/speak', requireSafeOrigin, rateLimitWrites, async (req, res) => {
    const result = await synthesizeTroppiSpeech({
      text: req.body?.text,
      isLegal: req.body?.isLegal,
      citations: req.body?.citations,
    });
    res.setHeader('Cache-Control', 'no-store');
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        error: result.error,
      });
      return;
    }
    res.json(result);
  });

  const httpServer = http.createServer(app);
  attachTroppiVoiceWebSocket(httpServer, {
    isOriginAllowed: isSafeUpgradeOrigin,
    checkRateLimit,
  });
  attachTroppiLiveConversationWebSocket(httpServer, {
    isOriginAllowed: isSafeUpgradeOrigin,
    checkRateLimit,
  });

  // --- Vite / Static Frontend Serving ---
  const mountStaticFrontend = () => {
    app.use(express.static(DIST_DIR, { maxAge: '1h', index: 'index.html' }));
    app.get('*', (_req, res) => {
      const indexPath = path.join(DIST_DIR, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(200).type('text/plain').send('No Me Lavo server is running.');
      }
    });
  };

  if (!IS_PROD) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: { server: httpServer },
          watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (viteErr) {
      console.error('Vite dev middleware unavailable, falling back to static dist:', viteErr);
      mountStaticFrontend();
    }
  } else {
    mountStaticFrontend();
  }

  // Centralized error handler: return clean JSON without leaking stack traces
  app.use(
    (
      err: { status?: number; type?: string },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({ error: 'El contenido enviado excede el tamaño máximo permitido.' });
        return;
      }
      if (err?.type === 'entity.parse.failed' || err?.status === 400) {
        res.status(400).json({ error: 'El cuerpo JSON de la solicitud no es válido.' });
        return;
      }
      res.status(500).json({ error: 'Error interno del servidor.' });
    }
  );

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `No me lavo app server listening on http://0.0.0.0:${PORT} (mode=${IS_PROD ? 'production' : 'development'})`
    );
    // Start background automatic monitoring worker after port is bound
    startVehicleMonitoringWorker();
    // Periodic provider retention & expiry sweep every 30 minutes (Ley 1581 & provider contractual TTLs)
    vehicleQueryCacheService.purgeExpiredEntries();
    setInterval(() => {
      vehicleQueryCacheService.purgeExpiredEntries();
    }, 30 * 60_000).unref();

    // Pre-warm centralized Colombian Traffic Law KB & schedule daily official .gov.co verification
    troppiLegalIntelligenceService.ensureInitialized();
    setInterval(() => {
      legalKnowledgeUpdater.checkOfficialSources().catch(() => {
        // Non-fatal: retains last verified version and sets staleSourceWarning
      });
    }, 24 * 60 * 60_000).unref();
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
