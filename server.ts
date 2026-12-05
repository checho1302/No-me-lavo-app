import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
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
const IS_PROD = process.env.NODE_ENV === 'production';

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

  // Security headers + lightweight gzip compression for JSON APIs > 2 KB
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');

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

  // Tighten JSON body size limits: 2 MB only for citizen reports with optional photos, 64 KB elsewhere
  const smallJsonParser = express.json({ limit: '64kb' });
  const reportJsonParser = express.json({ limit: '2mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/v1/reports' && req.method === 'POST') {
      reportJsonParser(req, res, next);
      return;
    }
    smallJsonParser(req, res, next);
  });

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
      const result = purgeOwnerPersonalData(req.vehicleCaller!.ownerId);
      res.json({
        ok: true,
        policy: 'ley_1581_erasure_completed',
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

  // Start background automatic monitoring worker (runs independently of open client tabs)
  startVehicleMonitoringWorker();

  const httpServer = http.createServer(app);

  // --- Vite / Static Frontend Serving ---
  const distDir = path.resolve(process.cwd(), 'dist');
  if (!IS_PROD) {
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
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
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
    console.log(`No me lavo app server listening on http://localhost:${PORT}`);
  });
}

startServer();
