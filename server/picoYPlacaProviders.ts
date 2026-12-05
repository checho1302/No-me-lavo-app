import type { ColombianCityCode } from '../src/utils/garageLogic.ts';
import {
  COLOMBIA_PICO_CITIES,
  evaluatePicoYPlacaForDate,
  getAllOfficialNotices,
  getUpcomingColombianHolidays,
  matchCoordinatesToColombianCity,
  type CityPicoYPlacaConfig,
  type DetailedPicoEvaluation,
  type GeolocationCityMatch,
  type OfficialPicoNotice,
  type VehiclePowertrain,
} from '../src/utils/picoYPlacaLogic.ts';
import { parseLocalDateOnly, type VehicleType } from '../src/utils/vehicleLogic.ts';

const VALID_CITY_CODES = new Set<string>(COLOMBIA_PICO_CITIES.map((c) => c.code));

export function isValidPicoCityCode(value: unknown): value is ColombianCityCode {
  return typeof value === 'string' && VALID_CITY_CODES.has(value);
}

/**
 * Validates optional external municipal open-data feed URLs configured via server env vars.
 * Blocks loopback, link-local, private RFC1918 hosts, and non-HTTPS schemes.
 */
export function isSafeOfficialFeedUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return host.endsWith('.gov.co') || host.endsWith('.datos.gov.co');
  } catch {
    return false;
  }
}

export interface PicoDirectoryResponse {
  country: 'CO';
  policy: 'city_specific_official_decrees';
  serverTimeIso: string;
  liveFeedConfigured: boolean;
  note: string;
  cities: CityPicoYPlacaConfig[];
  notices: OfficialPicoNotice[];
  upcomingHolidays: ReturnType<typeof getUpcomingColombianHolidays>;
}

export function getPicoYPlacaDirectory(now: Date = new Date()): PicoDirectoryResponse {
  const liveFeedConfigured = isSafeOfficialFeedUrl(process.env.PICO_Y_PLACA_OFFICIAL_FEED_URL);

  return {
    country: 'CO',
    policy: 'city_specific_official_decrees',
    serverTimeIso: now.toISOString(),
    liveFeedConfigured,
    note: 'Cada ciudad aplica exclusivamente su normativa municipal vigente con fuente oficial, vigencia y fecha de actualización. No se aplican reglas genéricas entre municipios.',
    cities: COLOMBIA_PICO_CITIES,
    notices: getAllOfficialNotices(),
    upcomingHolidays: getUpcomingColombianHolidays(now, 10),
  };
}

export function resolveColombianCityByCoords(
  lat: number,
  lng: number
): { ok: true; match: GeolocationCityMatch } | { ok: false; error: string } {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, error: 'Latitud y longitud deben ser numéricas.' };
  }
  if (lat < -4.5 || lat > 13.5 || lng < -82.0 || lng > -66.0) {
    return {
      ok: true,
      match: {
        matched: false,
        cityCode: 'otra',
        cityName: null,
        distanceKm: null,
        message:
          'Las coordenadas detectadas están fuera del territorio continental colombiano. Selecciona manualmente una ciudad de Colombia.',
      },
    };
  }

  return {
    ok: true,
    match: matchCoordinatesToColombianCity(lat, lng),
  };
}

export function evaluatePicoOnServer(input: {
  plate: string;
  vehicleType: VehicleType;
  powertrain: VehiclePowertrain;
  cityCode: ColombianCityCode;
  dateIso?: string | null;
}): { ok: true; evaluation: DetailedPicoEvaluation } | { ok: false; error: string } {
  const cleanPlate = input.plate.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (!/^[A-Z]{3}\d{2}[A-Z0-9]?$/.test(cleanPlate)) {
    return {
      ok: false,
      error: 'Formato de placa colombiana inválido (usa ej. KLO456 o MTR89G).',
    };
  }

  let targetDate = new Date();
  if (input.dateIso) {
    const parsed = parseLocalDateOnly(input.dateIso);
    if (!parsed) {
      return { ok: false, error: 'Fecha inválida. Usa formato AAAA-MM-DD.' };
    }
    targetDate = parsed;
  }

  return {
    ok: true,
    evaluation: evaluatePicoYPlacaForDate({
      plate: cleanPlate,
      vehicleType: input.vehicleType,
      powertrain: input.powertrain,
      cityCode: input.cityCode,
      date: targetDate,
    }),
  };
}
