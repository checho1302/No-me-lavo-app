import {
  extractPlateFirstNumericDigit,
  extractPlateLastNumericDigit,
  validateColombianPlate,
  type ColombianCityCode,
  type GarageVehicleRecord,
  type TrafficLightTone,
} from './garageLogic.ts';
import {
  formatShortDisplayDate,
  getTodayIsoDate,
  parseLocalDateOnly,
  type VehicleType,
} from './vehicleLogic.ts';

export type VehiclePowertrain = 'combustion' | 'hibrido' | 'electrico';

export interface TimeWindow {
  startMin: number; // minutes since 00:00
  endMin: number; // minutes since 00:00
  label: string;
}

export interface ColombianHoliday {
  dateIso: string; // YYYY-MM-DD
  name: string;
  isPuenteMonday: boolean;
  isRegionalPlanRetorno: boolean;
  category: 'fijo' | 'emiliani' | 'semana_santa';
}

export interface OfficialPicoNotice {
  id: string;
  cityCode: ColombianCityCode;
  title: string;
  summary: string;
  publishedDate: string; // YYYY-MM-DD
  effectiveFrom: string;
  decreeRef: string;
  severity: 'info' | 'important' | 'change';
  sourceName: string;
  sourceUrl: string;
}

export interface CityVehicleRuleSpec {
  applies: boolean;
  digitPosition: 'last' | 'first' | 'none';
  mode:
    | 'calendar_parity_bogota'
    | 'weekday_digit_map'
    | 'weekday_plus_saturday_map'
    | 'cartagena_moto_parity_and_dia_sin_moto'
    | 'barranquilla_night_zone_advisory'
    | 'exempt'
    | 'unknown';
  scheduleSummary: string;
  windows: TimeWindow[];
  saturdayWindows?: TimeWindow[];
  weekdayDigits?: Record<1 | 2 | 3 | 4 | 5, number[]>;
  saturdayCycleDigits?: number[][];
  summary: string;
  specialNote?: string;
}

export interface CityEvHybridRule {
  electricExempt: boolean;
  electricRequiresRegistration: boolean;
  electricDetail: string;
  hybridStatus: 'exempt_registered' | 'verify_local_decree' | 'not_exempt';
  hybridRequiresRegistration: boolean;
  hybridDetail: string;
  legalBasis: string;
  registrationUrl: string;
}

export interface CitySolidarioInfo {
  available: boolean;
  programName: string;
  summary: string;
  modalities: string[];
  requirements: string[];
  regionalExcludedNote?: string;
  officialUrl: string;
}

export interface CityRegionalInfo {
  applies: boolean;
  title: string;
  summary: string;
  evenWindow?: TimeWindow;
  oddWindow?: TimeWindow;
  motosExempt: boolean;
  solidarioApplies: boolean;
  corridors: string[];
  sourceName: string;
  sourceUrl: string;
  validity: string;
  lastUpdated: string;
}

export interface CityHolidayPolicy {
  ordinarySuspendedOnHolidays: boolean;
  summary: string;
  specialMeasures: string[];
}

export interface CityPicoYPlacaConfig {
  code: ColombianCityCode;
  name: string;
  shortName: string;
  department: string;
  center: { lat: number; lng: number };
  radiusKm: number;
  authorityName: string;
  authorityUrl: string;
  officialNewsUrl: string;
  decreeReference: string;
  decreeValidity: string;
  lastUpdated: string; // YYYY-MM-DD
  rotationCadence:
    | 'calendario_par_impar'
    | 'semestral'
    | 'trimestral'
    | 'sin_rotacion_particular'
    | 'no_aplica';
  hasRotatingDecreeWarning: boolean;
  carsRule: CityVehicleRuleSpec;
  motosRule: CityVehicleRuleSpec;
  evHybridExceptions: CityEvHybridRule;
  solidario: CitySolidarioInfo;
  regionalRule: CityRegionalInfo;
  holidayPolicy: CityHolidayPolicy;
  officialNotices: OfficialPicoNotice[];
}

export interface DetailedPicoEvaluation {
  dateIso: string;
  cityCode: ColombianCityCode;
  cityName: string;
  plate: string;
  vehicleType: VehicleType;
  powertrain: VehiclePowertrain;
  relevantDigit: number | null;
  digitPositionLabel: string;
  tone: TrafficLightTone;
  status:
    | 'restricted'
    | 'regional_restricted'
    | 'free'
    | 'exempt_moto'
    | 'exempt_ev'
    | 'exempt_hybrid'
    | 'advisory_zone'
    | 'pending_verification';
  statusLabel: string;
  headline: string;
  detail: string;
  scheduleLabel: string;
  activeWindows: TimeWindow[];
  restrictedDigitsToday: number[] | null;
  isRestrictedDay: boolean;
  isRegionalDay: boolean;
  regionalWindowLabel: string | null;
  holiday: ColombianHoliday | null;
  isWeekend: boolean;
  isExempt: boolean;
  needsLocalVerification: boolean;
  specialAlerts: string[];
  // Mandatory traceability fields per restriction
  sourceName: string;
  sourceUrl: string;
  decreeReference: string;
  decreeValidity: string;
  lastUpdated: string;
}

export interface MonthlyCalendarCell {
  dateIso: string;
  dayNumber: number;
  dayOfWeek: number; // 0=Sun..6=Sat
  isCurrentMonth: boolean;
  isToday: boolean;
  evaluation: DetailedPicoEvaluation;
}

export interface MonthlyCalendarSummary {
  year: number;
  monthIndex: number; // 0..11
  monthLabel: string;
  cells: MonthlyCalendarCell[];
  restrictedDaysCount: number;
  regionalDaysCount: number;
  holidayDaysCount: number;
  freeDaysCount: number;
}

export type AlertLeadMinutes = 15 | 30 | 60 | 120;

export interface PicoYPlacaAlertSettings {
  enabled: boolean;
  leadMinutes: AlertLeadMinutes;
  notifyNightBefore: boolean;
  notifyOfficialChanges: boolean;
  browserNotificationsEnabled: boolean;
  acknowledgedNoticeIds: string[];
}

export interface PreRestrictionAlertEvaluation {
  severity: 'active' | 'imminent' | 'tomorrow' | 'clear';
  tone: TrafficLightTone;
  headline: string;
  detail: string;
  minutesRemaining: number | null;
  nextWindowLabel: string | null;
}

export interface GeolocationCityMatch {
  matched: boolean;
  cityCode: ColombianCityCode | null;
  cityName: string | null;
  distanceKm: number | null;
  message: string;
}

export interface MultiVehicleDayRow {
  vehicleId: string;
  plate: string;
  headline: string;
  vehicleType: VehicleType;
  powertrain: VehiclePowertrain;
  cityCode: ColombianCityCode;
  today: DetailedPicoEvaluation;
  tomorrow: DetailedPicoEvaluation;
  nextRegionalHoliday: DetailedPicoEvaluation | null;
}

export const PICO_ALERT_SETTINGS_STORAGE_KEY = 'nomelavo_pico_alert_settings_v1';

const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const WEEKDAYS_ES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

export const POWERTRAIN_LABELS: Record<VehiclePowertrain, string> = {
  combustion: 'Gasolina / Diésel',
  hibrido: 'Híbrido (HEV / PHEV)',
  electrico: '100% Eléctrico',
};

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const d = new Date(year, monthIndex, day, 0, 0, 0, 0);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 0, 0, 0, 0);
  return next;
}

function nextMondayOnOrAfter(year: number, monthIndex: number, day: number): Date {
  const d = new Date(year, monthIndex, day, 0, 0, 0, 0);
  const dow = d.getDay(); // 0=Sun, 1=Mon
  if (dow === 1) return d;
  const offset = dow === 0 ? 1 : 8 - dow;
  return addDays(d, offset);
}

/**
 * Meeus/Jones/Butcher Gregorian Easter algorithm.
 */
export function computeEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=Mar, 4=Apr
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

/**
 * Generates all 18 official Colombian national holidays under Ley 51 de 1983 (Ley Emiliani)
 * plus Domingo de Resurrección (Plan Retorno Regional marker).
 */
export function getColombianHolidaysForYear(year: number): ColombianHoliday[] {
  const easter = computeEasterSunday(year);
  const list: ColombianHoliday[] = [];

  const pushDate = (
    d: Date,
    name: string,
    category: ColombianHoliday['category'],
    forceRegional = false
  ) => {
    const isMon = d.getDay() === 1;
    list.push({
      dateIso: toIsoDate(d.getFullYear(), d.getMonth(), d.getDate()),
      name,
      isPuenteMonday: isMon,
      isRegionalPlanRetorno: isMon || forceRegional,
      category,
    });
  };

  // Fixed statutory holidays
  pushDate(new Date(year, 0, 1), 'Año Nuevo', 'fijo');
  pushDate(new Date(year, 4, 1), 'Día del Trabajo', 'fijo');
  pushDate(new Date(year, 6, 20), 'Día de la Independencia', 'fijo');
  pushDate(new Date(year, 7, 7), 'Batalla de Boyacá', 'fijo');
  pushDate(new Date(year, 11, 8), 'Inmaculada Concepción', 'fijo');
  pushDate(new Date(year, 11, 25), 'Navidad', 'fijo');

  // Semana Santa
  pushDate(addDays(easter, -3), 'Jueves Santo', 'semana_santa');
  pushDate(addDays(easter, -2), 'Viernes Santo', 'semana_santa');
  pushDate(easter, 'Domingo de Resurrección (Plan Retorno)', 'semana_santa', true);

  // Ley Emiliani (shifted to following Monday)
  pushDate(nextMondayOnOrAfter(year, 0, 6), 'Día de los Reyes Magos', 'emiliani');
  pushDate(nextMondayOnOrAfter(year, 2, 19), 'Día de San José', 'emiliani');
  pushDate(addDays(easter, 43), 'Ascensión del Señor', 'emiliani');
  pushDate(addDays(easter, 64), 'Corpus Christi', 'emiliani');
  pushDate(addDays(easter, 71), 'Sagrado Corazón de Jesús', 'emiliani');
  pushDate(nextMondayOnOrAfter(year, 5, 29), 'San Pedro y San Pablo', 'emiliani');
  pushDate(nextMondayOnOrAfter(year, 7, 15), 'Asunción de la Virgen', 'emiliani');
  pushDate(nextMondayOnOrAfter(year, 9, 12), 'Día de la Raza', 'emiliani');
  pushDate(nextMondayOnOrAfter(year, 10, 1), 'Todos los Santos', 'emiliani');
  pushDate(nextMondayOnOrAfter(year, 10, 11), 'Independencia de Cartagena', 'emiliani');

  // Sort chronologically & deduplicate by dateIso if two holidays ever collide
  list.sort((a, b) => a.dateIso.localeCompare(b.dateIso));
  const seen = new Set<string>();
  return list.filter((h) => {
    if (seen.has(h.dateIso)) return false;
    seen.add(h.dateIso);
    return true;
  });
}

const holidayYearCache = new Map<number, Map<string, ColombianHoliday>>();

export function getColombianHolidayOnDate(date: Date): ColombianHoliday | null {
  const year = date.getFullYear();
  let map = holidayYearCache.get(year);
  if (!map) {
    map = new Map();
    for (const h of getColombianHolidaysForYear(year)) {
      map.set(h.dateIso, h);
    }
    holidayYearCache.set(year, map);
  }
  const iso = toIsoDate(year, date.getMonth(), date.getDate());
  return map.get(iso) ?? null;
}

export function getUpcomingColombianHolidays(
  fromDate: Date = new Date(),
  count = 8
): ColombianHoliday[] {
  const fromIso = toIsoDate(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  const all = [
    ...getColombianHolidaysForYear(fromDate.getFullYear()),
    ...getColombianHolidaysForYear(fromDate.getFullYear() + 1),
  ];
  return all.filter((h) => h.dateIso >= fromIso).slice(0, count);
}

/**
 * Verifiable, city-specific Pico y Placa configurations for Colombia.
 * Zero generic rules: every city defines its own schedule, digit rule, moto rule,
 * EV/hybrid exception, Solidario/Congestion policy, Regional/holiday rules, and official decree metadata.
 */
export const COLOMBIA_PICO_CITIES: CityPicoYPlacaConfig[] = [
  {
    code: 'bogota',
    name: 'Bogotá D.C.',
    shortName: 'Bogotá',
    department: 'Cundinamarca / Distrito Capital',
    center: { lat: 4.6533, lng: -74.0836 },
    radiusKm: 65,
    authorityName: 'Secretaría Distrital de Movilidad de Bogotá',
    authorityUrl: 'https://www.movilidadbogota.gov.co/web/pico_y_placa',
    officialNewsUrl: 'https://www.movilidadbogota.gov.co/web/noticias',
    decreeReference: 'Decreto Distrital 003 de 2023 y resoluciones SDM vigentes',
    decreeValidity: 'Vigente 2026 (esquema calendario par/impar continuo)',
    lastUpdated: '2026-12-01',
    rotationCadence: 'calendario_par_impar',
    hasRotatingDecreeWarning: false,
    carsRule: {
      applies: true,
      digitPosition: 'last',
      mode: 'calendar_parity_bogota',
      scheduleSummary: 'Lunes a viernes · 6:00 a.m. – 9:00 p.m.',
      windows: [{ startMin: 360, endMin: 1260, label: '6:00 a.m. – 9:00 p.m.' }],
      summary:
        'Días calendario impares circulan placas terminadas en 1, 2, 3, 4 y 5 (restricción para 6, 7, 8, 9 y 0). Días calendario pares circulan 6, 7, 8, 9 y 0 (restricción para 1, 2, 3, 4 y 5).',
    },
    motosRule: {
      applies: false,
      digitPosition: 'none',
      mode: 'exempt',
      scheduleSummary: 'Exentas en Bogotá D.C.',
      windows: [],
      summary:
        'Las motocicletas particulares están exentas de Pico y Placa ordinario y Regional en Bogotá D.C.',
    },
    evHybridExceptions: {
      electricExempt: true,
      electricRequiresRegistration: true,
      electricDetail:
        'Los vehículos 100% eléctricos están exentos por Ley 1964 de 2019. Verifica tu inscripción en el Registro de Exceptuados de la Secretaría Distrital de Movilidad.',
      hybridStatus: 'exempt_registered',
      hybridRequiresRegistration: true,
      hybridDetail:
        'Los vehículos híbridos (eléctrico-gasolina) están exentos en Bogotá previa inscripción y validación en el Registro de Exceptuados de la SDM.',
      legalBasis: 'Ley 1964 de 2019 · Decreto Distrital 003 de 2023 (SDM Bogotá)',
      registrationUrl: 'https://www.movilidadbogota.gov.co/web/registro_de_vehiculos_exceptuados',
    },
    solidario: {
      available: true,
      programName: 'Pico y Placa Solidario (Bogotá)',
      summary:
        'Permiso oficial de la Secretaría Distrital de Movilidad que permite eximir tu carro particular del Pico y Placa ordinario mediante aporte económico.',
      modalities: [
        'Permiso diario (1 día hábil)',
        'Permiso mensual (1 mes calendario)',
        'Permiso semestral (6 meses)',
      ],
      requirements: [
        'SOAT y Revisión Tecnomecánica vigentes en RUNT.',
        'Estar a paz y salvo por multas de tránsito (SIMIT).',
        'Tarifa oficial calculada según avalúo comercial, impacto ambiental y municipio de matrícula.',
      ],
      regionalExcludedNote:
        'Importante: el Pico y Placa Solidario NO aplica como excepción para el Pico y Placa Regional de los puentes festivos.',
      officialUrl: 'https://picoyplacasolidario.movilidadbogota.gov.co/',
    },
    regionalRule: {
      applies: true,
      title: 'Pico y Placa Regional · 9 Corredores de Ingreso a Bogotá',
      summary:
        'Aplica el lunes festivo de todos los puentes festivos (y Domingo de Resurrección en Semana Santa) para el ingreso de vehículos particulares a Bogotá por los 9 corredores habilitados.',
      evenWindow: { startMin: 720, endMin: 960, label: '12:00 m. – 4:00 p.m.' },
      oddWindow: { startMin: 960, endMin: 1200, label: '4:00 p.m. – 8:00 p.m.' },
      motosExempt: true,
      solidarioApplies: false,
      corridors: [
        'Autopista Norte (desde peaje Andes hasta Portal Norte)',
        'Autopista Sur (desde límite municipal de Soacha hasta Av. Boyacá)',
        'Avenida Centenario / Calle 13 (desde Río Bogotá hasta Av. Ciudad de Cali)',
        'Calle 80 (desde puente de Guadua hasta Portal 80)',
        'Carrera 7ª (desde calle 245 hasta calle 183)',
        'Avenida Boyacá – Vía al Llano (desde túnel Argelino Durán Quintero hasta antigua vía al Llano)',
        'Vía Suba – Cota (desde Río Bogotá hasta Av. Calle 170)',
        'Vía La Calera (desde peaje Patios hasta Av. Carrera 7ª)',
        'Vía a Choachí (desde vía a Monserrate hasta Av. Circunvalar)',
      ],
      sourceName: 'Secretaría Distrital de Movilidad · Plan Retorno Regional',
      sourceUrl: 'https://www.movilidadbogota.gov.co/web/pico_y_placa',
      validity: 'Todos los puentes festivos nacionales y Semana Santa (Plan Retorno)',
      lastUpdated: '2026-12-01',
    },
    holidayPolicy: {
      ordinarySuspendedOnHolidays: true,
      summary:
        'El Pico y Placa ordinario NO aplica en festivos nacionales; sin embargo, los lunes festivos de puente rige el Pico y Placa Regional en los 9 corredores de entrada a Bogotá.',
      specialMeasures: [
        'Pico y Placa Regional obligatorio de 12:00 m. a 8:00 p.m. en los 9 ingresos de Bogotá los lunes festivos.',
        'Reversible en la Carrera 7ª (sentido norte–sur desde calle 245 hasta calle 183) en horarios de Plan Retorno según anuncios SDM.',
        'En Navidad / fin de año verificar levantamiento o continuidad oficial decretada por la Alcaldía Mayor.',
      ],
    },
    officialNotices: [
      {
        id: 'bog-2026-regional',
        cityCode: 'bogota',
        title: 'Pico y Placa Regional activo en todos los puentes festivos',
        summary:
          'De 12:00 m. a 4:00 p.m. ingresan placas terminadas en par (0, 2, 4, 6, 8) y de 4:00 p.m. a 8:00 p.m. ingresan impares (1, 3, 5, 7, 9). El permiso Solidario no exime el Regional.',
        publishedDate: '2026-11-28',
        effectiveFrom: 'Puentes festivos 2026',
        decreeRef: 'Resolución SDM Plan Retorno Regional',
        severity: 'important',
        sourceName: 'Secretaría Distrital de Movilidad',
        sourceUrl: 'https://www.movilidadbogota.gov.co/web/pico_y_placa',
      },
      {
        id: 'bog-2026-esquema',
        cityCode: 'bogota',
        title: 'Se mantiene esquema par/impar calendario de lunes a viernes',
        summary:
          'Días impares circulan 1-2-3-4-5; días pares circulan 6-7-8-9-0 en horario continuo de 6:00 a.m. a 9:00 p.m.',
        publishedDate: '2026-11-15',
        effectiveFrom: 'Vigente 2026',
        decreeRef: 'Decreto Distrital 003 de 2023',
        severity: 'info',
        sourceName: 'Secretaría Distrital de Movilidad',
        sourceUrl: 'https://www.movilidadbogota.gov.co/web/noticias',
      },
    ],
  },
  {
    code: 'medellin',
    name: 'Medellín y Valle de Aburrá',
    shortName: 'Medellín',
    department: 'Antioquia',
    center: { lat: 6.2442, lng: -75.5812 },
    radiusKm: 55,
    authorityName: 'Secretaría de Movilidad de Medellín',
    authorityUrl: 'https://www.medellin.gov.co/es/secretaria-de-movilidad/',
    officialNewsUrl: 'https://www.medellin.gov.co/es/sala-de-prensa/',
    decreeReference: 'Decreto Municipal Pico y Placa Valle de Aburrá (rotación semestral)',
    decreeValidity: 'Segundo semestre 2026 (rotación semestral · verificar cambio de semestre)',
    lastUpdated: '2026-12-01',
    rotationCadence: 'semestral',
    hasRotatingDecreeWarning: true,
    carsRule: {
      applies: true,
      digitPosition: 'last',
      mode: 'weekday_digit_map',
      scheduleSummary: 'Lunes a viernes · 5:00 a.m. – 8:00 p.m.',
      windows: [{ startMin: 300, endMin: 1200, label: '5:00 a.m. – 8:00 p.m.' }],
      // Rotación vigente 2.º semestre Medellín (sujeta a actualización semestral oficial)
      weekdayDigits: {
        1: [6, 9],
        2: [5, 7],
        3: [1, 8],
        4: [0, 2],
        5: [3, 4],
      },
      summary:
        'Aplica a carros particulares según el ÚLTIMO dígito de la placa, de lunes a viernes de 5:00 a.m. a 8:00 p.m. en los 10 municipios del Valle de Aburrá.',
      specialNote:
        'Vías con exención parcial en Medellín: Sistema Vial del Río (Autopista Sur, Av. Regional y Av. Paralela), Av. Las Palmas y vía a Occidente (verificar tramos en Bello e Itagüí).',
    },
    motosRule: {
      applies: true,
      digitPosition: 'first',
      mode: 'weekday_digit_map',
      scheduleSummary: 'Lunes a viernes · 5:00 a.m. – 8:00 p.m. (PRIMER dígito)',
      windows: [{ startMin: 300, endMin: 1200, label: '5:00 a.m. – 8:00 p.m.' }],
      weekdayDigits: {
        1: [6, 9],
        2: [5, 7],
        3: [1, 8],
        4: [0, 2],
        5: [3, 4],
      },
      summary:
        'En Medellín y el Valle de Aburrá, las motocicletas de 2 y 4 tiempos SÍ tienen Pico y Placa según el PRIMER dígito numérico de la placa (ej. MTR89G usa el dígito 8).',
    },
    evHybridExceptions: {
      electricExempt: true,
      electricRequiresRegistration: true,
      electricDetail:
        'Vehículos 100% eléctricos y dedicados a gas natural vehicular están exentos en el Valle de Aburrá (verificar registro en Movilidad en Línea si no aparece automático por RUNT).',
      hybridStatus: 'exempt_registered',
      hybridRequiresRegistration: true,
      hybridDetail:
        'Vehículos híbridos (eléctrico-gasolina) están exentos en Medellín previa inscripción aprobada en la Secretaría de Movilidad de Medellín.',
      legalBasis: 'Ley 1964 de 2019 · Decreto Distrital de Movilidad de Medellín',
      registrationUrl: 'https://www.medellin.gov.co/movilidadenlinea/',
    },
    solidario: {
      available: false,
      programName: 'No disponible en Medellín',
      summary:
        'Medellín y el Área Metropolitana del Valle de Aburrá no cuentan actualmente con permiso pago tipo "Pico y Placa Solidario" para vehículos particulares.',
      modalities: [],
      requirements: [
        'Solo aplican exenciones reglamentarias (eléctricos, híbridos inscritos, personas con discapacidad, emergencias, etc.).',
      ],
      officialUrl: 'https://www.medellin.gov.co/movilidadenlinea/',
    },
    regionalRule: {
      applies: false,
      title: 'Corredores regionales y salidas del Valle de Aburrá',
      summary:
        'Medellín no aplica un esquema de "Pico y Placa Regional" de ingreso por paridad como Bogotá, pero en puentes festivos operan contraflujos y reversibles en la Autopista Medellín–Bogotá, Túnel de Oriente y vía al Suroeste.',
      motosExempt: true,
      solidarioApplies: false,
      corridors: [
        'Túnel de Oriente (contraflujos dominicales / festivos)',
        'Autopista Medellín – Bogotá',
        'Troncal del Suroeste (Amagá – Primavera)',
      ],
      sourceName: 'Secretaría de Movilidad de Medellín · Devimed / Concesión Túnel Aburrá Oriente',
      sourceUrl: 'https://www.medellin.gov.co/es/secretaria-de-movilidad/',
      validity: 'Medidas operativas por puente festivo',
      lastUpdated: '2026-12-01',
    },
    holidayPolicy: {
      ordinarySuspendedOnHolidays: true,
      summary:
        'No rige el Pico y Placa ordinario los sábados, domingos ni días festivos nacionales en el Valle de Aburrá.',
      specialMeasures: [
        'Contraflujo en sentido Rionegro–Medellín por el Túnel de Oriente los domingos y festivos en la tarde.',
        'Verificar levantamiento temporal en semana de diciembre / enero anunciado cada año por la Alcaldía de Medellín.',
      ],
    },
    officialNotices: [
      {
        id: 'med-2026-rotacion',
        cityCode: 'medellin',
        title: 'Rotación semestral vigente en el Valle de Aburrá (5:00 a.m. – 8:00 p.m.)',
        summary:
          'Recuerda que para motos aplica el PRIMER dígito numérico y para carros el ÚLTIMO dígito. Confirma posibles cambios de rotación al inicio de cada semestre en la Secretaría de Movilidad.',
        publishedDate: '2026-11-25',
        effectiveFrom: '2.º semestre 2026',
        decreeRef: 'Decreto Distrital de Pico y Placa Medellín',
        severity: 'change',
        sourceName: 'Secretaría de Movilidad de Medellín',
        sourceUrl: 'https://www.medellin.gov.co/es/secretaria-de-movilidad/',
      },
    ],
  },
  {
    code: 'cali',
    name: 'Cali',
    shortName: 'Cali',
    department: 'Valle del Cauca',
    center: { lat: 3.4516, lng: -76.532 },
    radiusKm: 50,
    authorityName: 'Secretaría de Movilidad de Santiago de Cali',
    authorityUrl: 'https://www.cali.gov.co/movilidad/',
    officialNewsUrl: 'https://www.cali.gov.co/movilidad/publicaciones/',
    decreeReference: 'Decreto Distrital de Pico y Placa Santiago de Cali (rotación semestral)',
    decreeValidity: 'Segundo semestre 2026 (verificar rotación semestral oficial)',
    lastUpdated: '2026-12-01',
    rotationCadence: 'semestral',
    hasRotatingDecreeWarning: true,
    carsRule: {
      applies: true,
      digitPosition: 'last',
      mode: 'weekday_digit_map',
      scheduleSummary: 'Lunes a viernes · 6:00 a.m. – 7:00 p.m.',
      windows: [{ startMin: 360, endMin: 1140, label: '6:00 a.m. – 7:00 p.m.' }],
      weekdayDigits: {
        1: [3, 4],
        2: [5, 6],
        3: [7, 8],
        4: [9, 0],
        5: [1, 2],
      },
      summary:
        'Aplica a vehículos particulares de lunes a viernes en horario de 13 horas continuas (6:00 a.m. a 7:00 p.m.) según el último dígito de la placa.',
    },
    motosRule: {
      applies: false,
      digitPosition: 'none',
      mode: 'exempt',
      scheduleSummary: 'Exentas en Cali',
      windows: [],
      summary:
        'Las motocicletas están exentas de la medida de Pico y Placa en Santiago de Cali (verificar decretos temporales de restricción nocturna si se expiden).',
    },
    evHybridExceptions: {
      electricExempt: true,
      electricRequiresRegistration: true,
      electricDetail:
        'Los vehículos 100% eléctricos están exentos en Cali conforme a la Ley 1964 de 2019 y el decreto distrital vigente.',
      hybridStatus: 'exempt_registered',
      hybridRequiresRegistration: true,
      hybridDetail:
        'Los vehículos híbridos están exentos del Pico y Placa en Cali acreditando su tecnología en la tarjeta de propiedad / registro ante Secretaría de Movilidad.',
      legalBasis: 'Ley 1964 de 2019 · Decreto Distrital Secretaría de Movilidad de Cali',
      registrationUrl: 'https://www.cali.gov.co/movilidad/',
    },
    solidario: {
      available: true,
      programName: 'Tasa por Congestión (Santiago de Cali)',
      summary:
        'Equivalente oficial en Cali al Pico y Placa Solidario: permite circular durante el día de restricción pagando la Tasa por Congestión establecida por el Distrito.',
      modalities: [
        'Pago mensual',
        'Pago semestral',
        'Pago anual (con descuento por pronto pago según decreto)',
      ],
      requirements: [
        'SOAT y Revisión Tecnomecánica vigentes.',
        'Liquidación directa en los canales autorizados de la Alcaldía de Santiago de Cali.',
      ],
      officialUrl: 'https://www.cali.gov.co/movilidad/',
    },
    regionalRule: {
      applies: false,
      title: 'Accesos a Santiago de Cali (Jamundí, Palmira, Yumbo)',
      summary:
        'Cali no opera Pico y Placa Regional en puentes festivos; en retornos masivos se implementan operativos de tránsito en el sur (Av. Cañasgordas / vía Jamundí) y salida a Palmira.',
      motosExempt: true,
      solidarioApplies: false,
      corridors: ['Vía Cali – Jamundí', 'Recta Cali – Palmira', 'Salida al Mar (Km 18)'],
      sourceName: 'Secretaría de Movilidad de Cali',
      sourceUrl: 'https://www.cali.gov.co/movilidad/',
      validity: 'Planes operativos en puentes festivos y Feria de Cali',
      lastUpdated: '2026-12-01',
    },
    holidayPolicy: {
      ordinarySuspendedOnHolidays: true,
      summary:
        'No aplica Pico y Placa en sábados, domingos ni días festivos nacionales en Santiago de Cali.',
      specialMeasures: [
        'En Feria de Cali (25 al 30 de diciembre) y fin de año verificar si la Alcaldía decreta levantamiento temporal.',
      ],
    },
    officialNotices: [
      {
        id: 'cali-2026-semestre',
        cityCode: 'cali',
        title: 'Horario de 6:00 a.m. a 7:00 p.m. y Tasa por Congestión activa',
        summary:
          'El Pico y Placa en Cali rige 13 horas continuas de lunes a viernes para carros particulares (motos exentas). Consulta la rotación vigente al cambio de semestre.',
        publishedDate: '2026-11-22',
        effectiveFrom: '2.º semestre 2026',
        decreeRef: 'Decreto Distrital Secretaría de Movilidad Cali',
        severity: 'important',
        sourceName: 'Secretaría de Movilidad de Cali',
        sourceUrl: 'https://www.cali.gov.co/movilidad/',
      },
    ],
  },
  {
    code: 'barranquilla',
    name: 'Barranquilla',
    shortName: 'Barranquilla',
    department: 'Atlántico',
    center: { lat: 10.9685, lng: -74.7813 },
    radiusKm: 45,
    authorityName: 'Secretaría de Tránsito y Seguridad Vial de Barranquilla',
    authorityUrl: 'https://www.barranquilla.gov.co/transito',
    officialNewsUrl: 'https://www.barranquilla.gov.co/transito/noticias',
    decreeReference: 'Decretos Distritales de Movilidad de Barranquilla',
    decreeValidity: 'Vigente 2026 (sin Pico y Placa general a carros particulares)',
    lastUpdated: '2026-12-01',
    rotationCadence: 'sin_rotacion_particular',
    hasRotatingDecreeWarning: false,
    carsRule: {
      applies: false,
      digitPosition: 'none',
      mode: 'exempt',
      scheduleSummary: 'Sin Pico y Placa general a particulares',
      windows: [],
      summary:
        'Barranquilla NO aplica Pico y Placa general para vehículos particulares (la medida ordinaria aplica únicamente a taxis y servicio público individual).',
    },
    motosRule: {
      applies: false,
      digitPosition: 'none',
      mode: 'barranquilla_night_zone_advisory',
      scheduleSummary: 'Sin dígito · Reglas zonales y nocturnas (11:00 p.m. – 5:00 a.m.)',
      windows: [],
      summary:
        'Las motocicletas en Barranquilla no tienen Pico y Placa por dígito, pero deben cumplir los decretos distritales de restricción nocturna (11:00 p.m. a 5:00 a.m.) y zonas restringidas de parrillero hombre.',
      specialNote:
        'Verifica el polígono vigente de restricción de motocicletas y parrillero en la Secretaría de Tránsito de Barranquilla.',
    },
    evHybridExceptions: {
      electricExempt: true,
      electricRequiresRegistration: false,
      electricDetail:
        'Vehículos eléctricos circulan libremente sin restricción de Pico y Placa particular en Barranquilla.',
      hybridStatus: 'exempt_registered',
      hybridRequiresRegistration: false,
      hybridDetail:
        'Vehículos híbridos circulan sin restricción de Pico y Placa ordinario al no existir restricción general para particulares en la ciudad.',
      legalBasis: 'Normativa Distrital de Tránsito de Barranquilla · Ley 1964 de 2019',
      registrationUrl: 'https://www.barranquilla.gov.co/transito',
    },
    solidario: {
      available: false,
      programName: 'No aplica en Barranquilla',
      summary:
        'No se requiere permiso de Pico y Placa Solidario porque los carros particulares no tienen restricción ordinaria por dígito en Barranquilla.',
      modalities: [],
      requirements: [],
      officialUrl: 'https://www.barranquilla.gov.co/transito',
    },
    regionalRule: {
      applies: false,
      title: 'Sin Pico y Placa Regional · Eventos especiales (Carnaval)',
      summary:
        'Barranquilla no tiene Pico y Placa Regional de festivos; sin embargo, durante el Carnaval de Barranquilla y partidos de la Selección Colombia pueden decretarse cierres viales y medidas temporales.',
      motosExempt: true,
      solidarioApplies: false,
      corridors: ['Vía 40 (eventos Carnaval)', 'Circunvalar y acceso Vía al Mar'],
      sourceName: 'Secretaría de Tránsito y Seguridad Vial de Barranquilla',
      sourceUrl: 'https://www.barranquilla.gov.co/transito',
      validity: 'Temporada de Carnaval y eventos masivos',
      lastUpdated: '2026-12-01',
    },
    holidayPolicy: {
      ordinarySuspendedOnHolidays: true,
      summary:
        'Sin Pico y Placa ordinario para particulares en festivos. Durante el Carnaval de Barranquilla pueden expedirse decretos especiales para particulares y motos.',
      specialMeasures: [
        'Revisar decretos especiales de Pico y Placa temporal en los días de Carnaval de Barranquilla (febrero/marzo).',
        'Restricciones nocturnas y de zona para motocicletas mantienen vigilancia especial en festivos.',
      ],
    },
    officialNotices: [
      {
        id: 'baq-2026-particulares',
        cityCode: 'barranquilla',
        title: 'Particulares libres de Pico y Placa ordinario · Vigilancia a decretos de motos',
        summary:
          'Los carros particulares no tienen restricción por placa en Barranquilla; motociclistas deben revisar las zonas y horarios restringidos en el portal de Tránsito.',
        publishedDate: '2026-11-20',
        effectiveFrom: 'Vigente 2026',
        decreeRef: 'Secretaría de Tránsito de Barranquilla',
        severity: 'info',
        sourceName: 'Secretaría de Tránsito de Barranquilla',
        sourceUrl: 'https://www.barranquilla.gov.co/transito',
      },
    ],
  },
  {
    code: 'bucaramanga',
    name: 'Bucaramanga y Área Metropolitana',
    shortName: 'Bucaramanga',
    department: 'Santander',
    center: { lat: 7.1193, lng: -73.1227 },
    radiusKm: 45,
    authorityName: 'Dirección de Tránsito de Bucaramanga (DTB)',
    authorityUrl: 'https://www.transitobucaramanga.gov.co/',
    officialNewsUrl: 'https://www.transitobucaramanga.gov.co/noticias/',
    decreeReference: 'Resolución DTB Bucaramanga (rotación trimestral · incluye sábados)',
    decreeValidity: 'Trimestre IV 2026 (rotación trimestral · incluye sábados 9:00 a.m. – 1:00 p.m.)',
    lastUpdated: '2026-12-01',
    rotationCadence: 'trimestral',
    hasRotatingDecreeWarning: true,
    carsRule: {
      applies: true,
      digitPosition: 'last',
      mode: 'weekday_plus_saturday_map',
      scheduleSummary: 'Lun–Vie 6:00 a.m. – 8:00 p.m. · Sáb 9:00 a.m. – 1:00 p.m.',
      windows: [{ startMin: 360, endMin: 1200, label: '6:00 a.m. – 8:00 p.m.' }],
      saturdayWindows: [{ startMin: 540, endMin: 780, label: '9:00 a.m. – 1:00 p.m.' }],
      weekdayDigits: {
        1: [3, 4],
        2: [5, 6],
        3: [7, 8],
        4: [9, 0],
        5: [1, 2],
      },
      saturdayCycleDigits: [
        [1, 2],
        [3, 4],
        [5, 6],
        [7, 8],
        [9, 0],
      ],
      summary:
        'Bucaramanga aplica Pico y Placa de lunes a viernes (6:00 a.m. – 8:00 p.m.) Y TAMBIÉN LOS SÁBADOS (9:00 a.m. – 1:00 p.m.) con rotación semanal de 2 dígitos según el último dígito.',
    },
    motosRule: {
      applies: true,
      digitPosition: 'last',
      mode: 'weekday_plus_saturday_map',
      scheduleSummary: 'Lun–Vie 6:00 a.m. – 8:00 p.m. · Sáb 9:00 a.m. – 1:00 p.m.',
      windows: [{ startMin: 360, endMin: 1200, label: '6:00 a.m. – 8:00 p.m.' }],
      saturdayWindows: [{ startMin: 540, endMin: 780, label: '9:00 a.m. – 1:00 p.m.' }],
      weekdayDigits: {
        1: [3, 4],
        2: [5, 6],
        3: [7, 8],
        4: [9, 0],
        5: [1, 2],
      },
      saturdayCycleDigits: [
        [1, 2],
        [3, 4],
        [5, 6],
        [7, 8],
        [9, 0],
      ],
      summary:
        'Las motocicletas en Bucaramanga tienen el mismo Pico y Placa que los carros particulares según el último dígito numérico, incluyendo la franja de sábados (9:00 a.m. a 1:00 p.m.).',
    },
    evHybridExceptions: {
      electricExempt: true,
      electricRequiresRegistration: true,
      electricDetail:
        'Los vehículos 100% eléctricos están exentos en Bucaramanga (Ley 1964 de 2019), tramitando la inscripción ante la Dirección de Tránsito de Bucaramanga.',
      hybridStatus: 'verify_local_decree',
      hybridRequiresRegistration: true,
      hybridDetail:
        'En Bucaramanga la exención plena aplica a vehículos 100% eléctricos; para híbridos verifica la resolución trimestral vigente ante la DTB antes de circular en horario restringido.',
      legalBasis: 'Ley 1964 de 2019 · Resolución Dirección de Tránsito de Bucaramanga',
      registrationUrl: 'https://www.transitobucaramanga.gov.co/',
    },
    solidario: {
      available: false,
      programName: 'No disponible en Bucaramanga',
      summary:
        'Bucaramanga y su Área Metropolitana no ofrecen permiso pago tipo Pico y Placa Solidario.',
      modalities: [],
      requirements: [],
      officialUrl: 'https://www.transitobucaramanga.gov.co/',
    },
    regionalRule: {
      applies: false,
      title: 'Área Metropolitana (Floridablanca, Girón, Piedecuesta)',
      summary:
        'La medida metropolitana se coordina entre Bucaramanga, Floridablanca, Girón y Piedecuesta (verificar vigencia por municipio y exención de placas foráneas con tiquete de peaje el mismo día).',
      motosExempt: false,
      solidarioApplies: false,
      corridors: ['Autopista Floridablanca – Bucaramanga', 'Anillo Vial', 'Vía a Girón'],
      sourceName: 'Dirección de Tránsito de Bucaramanga',
      sourceUrl: 'https://www.transitobucaramanga.gov.co/',
      validity: 'Trimestral · incluye vehículos foráneos con excepción de peaje del día',
      lastUpdated: '2026-12-01',
    },
    holidayPolicy: {
      ordinarySuspendedOnHolidays: true,
      summary:
        'Los domingos y días festivos nacionales NO aplica el Pico y Placa en Bucaramanga. Recuerda que los sábados no festivos SÍ tienen restricción de 9:00 a.m. a 1:00 p.m.',
      specialMeasures: [
        'Sábados no festivos tienen Pico y Placa obligatorio de 9:00 a.m. a 1:00 p.m.',
        'Vehículos de otras ciudades pueden circular el día de ingreso presentando tiquete de peaje del mismo día (según resolución DTB).',
      ],
    },
    officialNotices: [
      {
        id: 'bga-2026-sabados',
        cityCode: 'bucaramanga',
        title: 'Recuerda el Pico y Placa sabatino (9:00 a.m. – 1:00 p.m.) y rotación trimestral',
        summary:
          'Aplica a carros particulares y motocicletas. La DTB rota los dígitos cada 3 meses (enero, abril, julio y octubre). Confirma la tabla del trimestre en el portal oficial.',
        publishedDate: '2026-11-26',
        effectiveFrom: 'Trimestre IV 2026',
        decreeRef: 'Resolución DTB Bucaramanga',
        severity: 'change',
        sourceName: 'Dirección de Tránsito de Bucaramanga',
        sourceUrl: 'https://www.transitobucaramanga.gov.co/',
      },
    ],
  },
  {
    code: 'cartagena',
    name: 'Cartagena de Indias',
    shortName: 'Cartagena',
    department: 'Bolívar',
    center: { lat: 10.391, lng: -75.4794 },
    radiusKm: 45,
    authorityName: 'DATT Cartagena (Departamento Administrativo de Tránsito y Transporte)',
    authorityUrl: 'https://www.transitocartagena.gov.co/',
    officialNewsUrl: 'https://www.transitocartagena.gov.co/',
    decreeReference: 'Decreto Distrital DATT Cartagena (carros 2 franjas · motos par/impar + Día sin Moto)',
    decreeValidity: 'Trimestre IV 2026 (verificar rotación trimestral DATT)',
    lastUpdated: '2026-12-01',
    rotationCadence: 'trimestral',
    hasRotatingDecreeWarning: true,
    carsRule: {
      applies: true,
      digitPosition: 'last',
      mode: 'weekday_digit_map',
      scheduleSummary: 'Lun–Vie · 7:00 a.m. – 9:00 a.m. y 6:00 p.m. – 8:00 p.m.',
      windows: [
        { startMin: 420, endMin: 540, label: '7:00 a.m. – 9:00 a.m.' },
        { startMin: 1080, endMin: 1200, label: '6:00 p.m. – 8:00 p.m.' },
      ],
      weekdayDigits: {
        1: [9, 0],
        2: [1, 2],
        3: [3, 4],
        4: [5, 6],
        5: [7, 8],
      },
      summary:
        'Carros particulares en Cartagena operan con DOS franjas pico (7:00 a.m.–9:00 a.m. y 6:00 p.m.–8:00 p.m.) de lunes a viernes según el último dígito, con rotación trimestral DATT.',
    },
    motosRule: {
      applies: true,
      digitPosition: 'last',
      mode: 'cartagena_moto_parity_and_dia_sin_moto',
      scheduleSummary: 'Lun–Vie 5:00 a.m. – 11:00 p.m. (par/impar + Día sin Moto)',
      windows: [{ startMin: 300, endMin: 1380, label: '5:00 a.m. – 11:00 p.m.' }],
      summary:
        'Las motocicletas en Cartagena tienen esquema propio: restricción par/impar según la fecha de lunes a viernes (5:00 a.m. – 11:00 p.m.), además del "Día sin Moto" (2.º y último viernes de cada mes) y restricción nocturna.',
      specialNote:
        'También aplican restricciones de parrillero en barrios turísticos (Bocagrande, Castillogrande, El Laguito, Manga y Centro Histórico).',
    },
    evHybridExceptions: {
      electricExempt: true,
      electricRequiresRegistration: true,
      electricDetail:
        'Vehículos 100% eléctricos están exentos conforme a la Ley 1964 de 2019 (verificar registro ante el DATT Cartagena).',
      hybridStatus: 'verify_local_decree',
      hybridRequiresRegistration: true,
      hybridDetail:
        'La exención para híbridos en Cartagena depende del decreto distrital vigente del DATT; valida directamente antes de circular en horas pico.',
      legalBasis: 'Ley 1964 de 2019 · Decreto Distrital DATT Cartagena',
      registrationUrl: 'https://www.transitocartagena.gov.co/',
    },
    solidario: {
      available: false,
      programName: 'No disponible en Cartagena',
      summary:
        'El DATT Cartagena no cuenta con modalidad de Pico y Placa Solidario pago para particulares.',
      modalities: [],
      requirements: [],
      officialUrl: 'https://www.transitocartagena.gov.co/',
    },
    regionalRule: {
      applies: false,
      title: 'Corredores turísticos y Centro Histórico',
      summary:
        'Cartagena no aplica Pico y Placa Regional en festivos, pero en temporada alta y puentes festivos el DATT aplica planes especiales en Centro Histórico, Bocagrande y Vía al Mar.',
      motosExempt: false,
      solidarioApplies: false,
      corridors: ['Avenida Santander / Centro Histórico', 'Bocagrande y El Laguito', 'Vía al Mar'],
      sourceName: 'DATT Cartagena',
      sourceUrl: 'https://www.transitocartagena.gov.co/',
      validity: 'Temporadas turísticas y puentes festivos',
      lastUpdated: '2026-12-01',
    },
    holidayPolicy: {
      ordinarySuspendedOnHolidays: true,
      summary:
        'El Pico y Placa ordinario de carros no aplica en festivos nacionales; para motocicletas verificar decretos de temporada turística, Centro Histórico y restricción nocturna.',
      specialMeasures: [
        'Día sin Moto el 2.º y último viernes hábil de cada mes (verificar excepciones vigentes en DATT).',
        'En Fiestas de Independencia (noviembre) y temporada decembrina verificar cierres viales y decretos especiales.',
      ],
    },
    officialNotices: [
      {
        id: 'ctg-2026-datt',
        cityCode: 'cartagena',
        title: 'Franjas pico para carros y esquema par/impar + Día sin Moto para motocicletas',
        summary:
          'Los carros particulares tienen dos franjas (7–9 a.m. y 6–8 p.m.) con rotación trimestral DATT. Motos mantienen par/impar y Día sin Moto el 2.º y último viernes del mes.',
        publishedDate: '2026-11-24',
        effectiveFrom: 'Trimestre IV 2026',
        decreeRef: 'Decreto Distrital DATT Cartagena',
        severity: 'important',
        sourceName: 'DATT Cartagena',
        sourceUrl: 'https://www.transitocartagena.gov.co/',
      },
    ],
  },
  {
    code: 'pereira',
    name: 'Pereira',
    shortName: 'Pereira',
    department: 'Risaralda',
    center: { lat: 4.8133, lng: -75.6961 },
    radiusKm: 35,
    authorityName: 'Instituto de Movilidad de Pereira',
    authorityUrl: 'https://www.movilidadpereira.gov.co/',
    officialNewsUrl: 'https://www.movilidadpereira.gov.co/',
    decreeReference: 'Decreto Municipal Instituto de Movilidad de Pereira',
    decreeValidity: 'Vigente 2026 (verificar actualizaciones anuales del Instituto de Movilidad)',
    lastUpdated: '2026-12-01',
    rotationCadence: 'semestral',
    hasRotatingDecreeWarning: true,
    carsRule: {
      applies: true,
      digitPosition: 'last',
      mode: 'weekday_digit_map',
      scheduleSummary: 'Lunes a viernes · 6:00 a.m. – 8:00 p.m.',
      windows: [{ startMin: 360, endMin: 1200, label: '6:00 a.m. – 8:00 p.m.' }],
      weekdayDigits: {
        1: [0, 1],
        2: [2, 3],
        3: [4, 5],
        4: [6, 7],
        5: [8, 9],
      },
      summary:
        'Aplica a carros particulares de lunes a viernes (6:00 a.m. – 8:00 p.m.) según el último dígito de la placa en el perímetro urbano de Pereira.',
    },
    motosRule: {
      applies: true,
      digitPosition: 'first',
      mode: 'weekday_digit_map',
      scheduleSummary: 'Lunes a viernes · 6:00 a.m. – 8:00 p.m. (PRIMER dígito)',
      windows: [{ startMin: 360, endMin: 1200, label: '6:00 a.m. – 8:00 p.m.' }],
      weekdayDigits: {
        1: [0, 1],
        2: [2, 3],
        3: [4, 5],
        4: [6, 7],
        5: [8, 9],
      },
      summary:
        'En Pereira, las motocicletas, mototriciclos y cuatrimotos tienen Pico y Placa según el PRIMER dígito numérico de la placa (6:00 a.m. – 8:00 p.m.).',
    },
    evHybridExceptions: {
      electricExempt: true,
      electricRequiresRegistration: true,
      electricDetail:
        'Vehículos 100% eléctricos están exentos (Ley 1964 de 2019), registrando la exención ante el Instituto de Movilidad de Pereira.',
      hybridStatus: 'verify_local_decree',
      hybridRequiresRegistration: true,
      hybridDetail:
        'Consulta la vigencia de exención para híbridos directamente con el Instituto de Movilidad de Pereira.',
      legalBasis: 'Ley 1964 de 2019 · Decreto Municipal de Pereira',
      registrationUrl: 'https://www.movilidadpereira.gov.co/',
    },
    solidario: {
      available: false,
      programName: 'No disponible en Pereira',
      summary: 'Pereira no cuenta con permiso de Pico y Placa Solidario pago.',
      modalities: [],
      requirements: [],
      officialUrl: 'https://www.movilidadpereira.gov.co/',
    },
    regionalRule: {
      applies: false,
      title: 'Corredor Pereira – Dosquebradas – Autopistas del Café',
      summary:
        'Sin Pico y Placa Regional en festivos; vías nacionales de paso como Variante Condina y Variante La Romelia–El Pollo cuentan con excepciones específicas según decreto.',
      motosExempt: true,
      solidarioApplies: false,
      corridors: ['Variante Condina', 'Autopistas del Café', 'Viaducto César Gaviria Trujillo'],
      sourceName: 'Instituto de Movilidad de Pereira',
      sourceUrl: 'https://www.movilidadpereira.gov.co/',
      validity: 'Vigente 2026',
      lastUpdated: '2026-12-01',
    },
    holidayPolicy: {
      ordinarySuspendedOnHolidays: true,
      summary: 'Sin Pico y Placa en sábados, domingos ni días festivos nacionales en Pereira.',
      specialMeasures: [
        'Verificar corredores nacionales exentos (Variante Condina y acceso al aeropuerto Matecaña) en el decreto vigente.',
      ],
    },
    officialNotices: [
      {
        id: 'pei-2026-motos',
        cityCode: 'pereira',
        title: 'Motocicletas en Pereira se rigen por el primer dígito numérico',
        summary:
          'Horario continuo de 6:00 a.m. a 8:00 p.m. de lunes a viernes para carros (último dígito) y motos (primer dígito numérico).',
        publishedDate: '2026-11-18',
        effectiveFrom: 'Vigente 2026',
        decreeRef: 'Instituto de Movilidad de Pereira',
        severity: 'info',
        sourceName: 'Instituto de Movilidad de Pereira',
        sourceUrl: 'https://www.movilidadpereira.gov.co/',
      },
    ],
  },
  {
    code: 'manizales',
    name: 'Manizales',
    shortName: 'Manizales',
    department: 'Caldas',
    center: { lat: 5.0689, lng: -75.5174 },
    radiusKm: 30,
    authorityName: 'Secretaría de Movilidad de Manizales',
    authorityUrl: 'https://manizales.gov.co/',
    officialNewsUrl: 'https://manizales.gov.co/',
    decreeReference: 'Decreto Municipal Secretaría de Movilidad de Manizales',
    decreeValidity: 'Vigente 2026 (aplica en corredores céntricos demarcados)',
    lastUpdated: '2026-12-01',
    rotationCadence: 'semestral',
    hasRotatingDecreeWarning: true,
    carsRule: {
      applies: true,
      digitPosition: 'last',
      mode: 'weekday_digit_map',
      scheduleSummary: 'Lunes a viernes · 6:00 a.m. – 8:00 p.m. (polígono céntrico)',
      windows: [{ startMin: 360, endMin: 1200, label: '6:00 a.m. – 8:00 p.m.' }],
      weekdayDigits: {
        1: [1, 2],
        2: [3, 4],
        3: [5, 6],
        4: [7, 8],
        5: [9, 0],
      },
      summary:
        'Aplica a carros particulares de lunes a viernes (6:00 a.m. – 8:00 p.m.) en los corredores céntricos (Av. Paralela, Av. Santander, Av. Kevin Ángel y Centro Histórico).',
    },
    motosRule: {
      applies: false,
      digitPosition: 'none',
      mode: 'exempt',
      scheduleSummary: 'Exentas en Manizales',
      windows: [],
      summary:
        'Las motocicletas particulares están exentas de Pico y Placa en Manizales.',
    },
    evHybridExceptions: {
      electricExempt: true,
      electricRequiresRegistration: true,
      electricDetail:
        'Los vehículos 100% eléctricos están exentos de Pico y Placa en Manizales (Ley 1964 de 2019).',
      hybridStatus: 'verify_local_decree',
      hybridRequiresRegistration: true,
      hybridDetail:
        'Verifica ante la Secretaría de Movilidad de Manizales los requisitos locales vigentes para vehículos híbridos.',
      legalBasis: 'Ley 1964 de 2019 · Secretaría de Movilidad de Manizales',
      registrationUrl: 'https://manizales.gov.co/',
    },
    solidario: {
      available: false,
      programName: 'No disponible en Manizales',
      summary: 'Manizales no opera permiso pago de Pico y Placa Solidario.',
      modalities: [],
      requirements: [],
      officialUrl: 'https://manizales.gov.co/',
    },
    regionalRule: {
      applies: false,
      title: 'Sin Pico y Placa Regional · Feria de Manizales',
      summary:
        'No aplica Pico y Placa Regional en festivos; durante la Feria de Manizales (primera semana de enero) pueden emitirse medidas especiales de movilidad.',
      motosExempt: true,
      solidarioApplies: false,
      corridors: ['Av. Santander', 'Av. Paralela', 'Av. Kevin Ángel'],
      sourceName: 'Secretaría de Movilidad de Manizales',
      sourceUrl: 'https://manizales.gov.co/',
      validity: 'Vigente 2026',
      lastUpdated: '2026-12-01',
    },
    holidayPolicy: {
      ordinarySuspendedOnHolidays: true,
      summary: 'No aplica Pico y Placa en fines de semana ni festivos nacionales en Manizales.',
      specialMeasures: [
        'Verificar medidas temporales durante la Feria de Manizales en enero.',
      ],
    },
    officialNotices: [
      {
        id: 'mzl-2026-poligono',
        cityCode: 'manizales',
        title: 'Restricción focalizada en corredores principales de Manizales',
        summary:
          'Rige para carros particulares de lunes a viernes de 6:00 a.m. a 8:00 p.m. en Av. Paralela, Av. Santander, Av. Kevin Ángel y Centro. Motos exentas.',
        publishedDate: '2026-11-16',
        effectiveFrom: 'Vigente 2026',
        decreeRef: 'Secretaría de Movilidad de Manizales',
        severity: 'info',
        sourceName: 'Secretaría de Movilidad de Manizales',
        sourceUrl: 'https://manizales.gov.co/',
      },
    ],
  },
  {
    code: 'otra',
    name: 'Otra ciudad de Colombia',
    shortName: 'Otra ciudad',
    department: 'Consulta autoridad municipal',
    center: { lat: 4.5709, lng: -74.2973 },
    radiusKm: 0,
    authorityName: 'Secretaría de Tránsito Municipal / RUNT',
    authorityUrl: 'https://www.runt.gov.co/consultaCiudadana/',
    officialNewsUrl: 'https://www.mintransporte.gov.co/',
    decreeReference: 'Decreto municipal local (pendiente de fuente verificada)',
    decreeValidity: 'Consultar decreto vigente de tu municipio',
    lastUpdated: '2026-12-01',
    rotationCadence: 'no_aplica',
    hasRotatingDecreeWarning: true,
    carsRule: {
      applies: false,
      digitPosition: 'last',
      mode: 'unknown',
      scheduleSummary: 'Pendiente de verificar decreto municipal',
      windows: [],
      summary:
        'No Me Lavo no aplica reglas genéricas: consulta el decreto vigente directamente en la Secretaría de Tránsito de tu municipio.',
    },
    motosRule: {
      applies: false,
      digitPosition: 'last',
      mode: 'unknown',
      scheduleSummary: 'Pendiente de verificar decreto municipal',
      windows: [],
      summary:
        'Consulta directamente si tu municipio establece restricciones locales para motocicletas.',
    },
    evHybridExceptions: {
      electricExempt: true,
      electricRequiresRegistration: true,
      electricDetail:
        'A nivel nacional la Ley 1964 de 2019 promueve la exención para vehículos 100% eléctricos; verifica el trámite local en tu Secretaría de Tránsito.',
      hybridStatus: 'verify_local_decree',
      hybridRequiresRegistration: true,
      hybridDetail:
        'La exención para vehículos híbridos depende exclusivamente del decreto de cada municipio.',
      legalBasis: 'Ley 1964 de 2019 · Normativa municipal local',
      registrationUrl: 'https://www.mintransporte.gov.co/',
    },
    solidario: {
      available: false,
      programName: 'Verificar en autoridad local',
      summary:
        'La existencia de cobros por congestión o permisos solidarios depende de cada autoridad municipal.',
      modalities: [],
      requirements: [],
      officialUrl: 'https://www.mintransporte.gov.co/',
    },
    regionalRule: {
      applies: false,
      title: 'Sin Pico y Placa Regional verificado para este municipio',
      summary:
        'Si ingresas a Bogotá en puente festivo, selecciona Bogotá D.C. para verificar el Pico y Placa Regional de los 9 corredores.',
      motosExempt: true,
      solidarioApplies: false,
      corridors: [],
      sourceName: 'Ministerio de Transporte / Autoridad Municipal',
      sourceUrl: 'https://www.mintransporte.gov.co/',
      validity: 'Consultar autoridad local',
      lastUpdated: '2026-12-01',
    },
    holidayPolicy: {
      ordinarySuspendedOnHolidays: true,
      summary:
        'En la mayoría de municipios el Pico y Placa ordinario no opera en festivos, pero debes confirmar planes especiales locales.',
      specialMeasures: ['Verificar anuncios de la Secretaría de Tránsito municipal en puentes festivos.'],
    },
    officialNotices: [],
  },
];

export function getPicoCityConfig(cityCode: ColombianCityCode): CityPicoYPlacaConfig {
  return (
    COLOMBIA_PICO_CITIES.find((c) => c.code === cityCode) ??
    COLOMBIA_PICO_CITIES[0]
  );
}

/**
 * Checks if a given date is the 2nd or last Friday of its month (Cartagena Día sin Moto).
 */
export function isCartagenaDiaSinMoto(date: Date): boolean {
  if (date.getDay() !== 5) return false; // Friday only
  const day = date.getDate();
  // 2nd Friday falls between day 8 and 14
  if (day >= 8 && day <= 14) return true;
  // Last Friday: adding 7 days lands in the next month
  const nextWeek = addDays(date, 7);
  return nextWeek.getMonth() !== date.getMonth();
}

/**
 * Deterministic Saturday rotation index for Bucaramanga's 5-week Saturday cycle.
 */
function getBucaramangaSaturdayCycleIndex(date: Date): number {
  // Reference Saturday: 2026-01-03 -> index 0 ([1, 2])
  const ref = new Date(2026, 0, 3, 0, 0, 0, 0);
  const current = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  const diffWeeks = Math.round((current.getTime() - ref.getTime()) / (7 * 86_400_000));
  return ((diffWeeks % 5) + 5) % 5;
}

export function extractRelevantDigitForCity(
  plate: string,
  vehicleType: VehicleType,
  cityCode: ColombianCityCode
): { digit: number | null; positionLabel: string } {
  const config = getPicoCityConfig(cityCode);
  const rule = vehicleType === 'moto' ? config.motosRule : config.carsRule;

  if (rule.digitPosition === 'first') {
    return {
      digit: extractPlateFirstNumericDigit(plate),
      positionLabel: 'Primer dígito numérico',
    };
  }
  if (rule.digitPosition === 'last') {
    return {
      digit: extractPlateLastNumericDigit(plate),
      positionLabel: 'Último dígito numérico',
    };
  }
  return {
    digit: extractPlateLastNumericDigit(plate),
    positionLabel: 'Último dígito (referencia)',
  };
}

/**
 * Core city-specific Colombian Pico y Placa evaluator.
 * Evaluates a specific plate, vehicle type, powertrain, city, and calendar date.
 * Never invents generic rules across cities and always attaches official source, validity, and lastUpdated.
 */
export function evaluatePicoYPlacaForDate(params: {
  plate: string;
  vehicleType: VehicleType;
  powertrain?: VehiclePowertrain;
  cityCode: ColombianCityCode;
  date?: Date;
}): DetailedPicoEvaluation {
  const {
    plate,
    vehicleType,
    powertrain = 'combustion',
    cityCode,
    date = new Date(),
  } = params;

  const config = getPicoCityConfig(cityCode);
  const normalizedPlate = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const dateIso = toIsoDate(date.getFullYear(), date.getMonth(), date.getDate());
  const dayOfWeek = date.getDay(); // 0=Sun..6=Sat
  const dayOfMonth = date.getDate();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const holiday = getColombianHolidayOnDate(date);

  const { digit, positionLabel } = extractRelevantDigitForCity(
    normalizedPlate,
    vehicleType,
    cityCode
  );
  const lastDigit = extractPlateLastNumericDigit(normalizedPlate);
  const rule = vehicleType === 'moto' ? config.motosRule : config.carsRule;
  const specialAlerts: string[] = [];

  if (config.hasRotatingDecreeWarning && config.code !== 'otra') {
    specialAlerts.push(
      `Rotación ${config.rotationCadence}: verifica el decreto vigente de ${config.authorityName} ante cambios de periodo.`
    );
  }
  if (rule.specialNote) {
    specialAlerts.push(rule.specialNote);
  }

  const baseTraceability = {
    dateIso,
    cityCode: config.code,
    cityName: config.name,
    plate: normalizedPlate,
    vehicleType,
    powertrain,
    relevantDigit: digit,
    digitPositionLabel: positionLabel,
    holiday,
    isWeekend,
    sourceName: config.authorityName,
    sourceUrl: config.authorityUrl,
    decreeReference: config.decreeReference,
    decreeValidity: config.decreeValidity,
    lastUpdated: config.lastUpdated,
  };

  // 1. Unknown / unverified city ("otra") -> never invent generic rules
  if (config.code === 'otra' || rule.mode === 'unknown') {
    return {
      ...baseTraceability,
      tone: 'yellow',
      status: 'pending_verification',
      statusLabel: 'Pendiente de consulta local',
      headline: 'Sin regla genérica · Consulta tu municipio',
      detail:
        'No Me Lavo no usa reglas genéricas para ciudades sin decreto cargado. Verifica la normativa vigente directamente en tu Secretaría de Tránsito municipal.',
      scheduleLabel: 'Consultar decreto municipal',
      activeWindows: [],
      restrictedDigitsToday: null,
      isRestrictedDay: false,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: false,
      needsLocalVerification: true,
      specialAlerts,
    };
  }

  // 2. Missing plate digit
  if (digit === null) {
    return {
      ...baseTraceability,
      tone: 'yellow',
      status: 'pending_verification',
      statusLabel: 'Placa sin dígito',
      headline: 'Ingresa una placa válida',
      detail: 'Registra una placa colombiana válida para evaluar automáticamente la restricción.',
      scheduleLabel: rule.scheduleSummary,
      activeWindows: [],
      restrictedDigitsToday: null,
      isRestrictedDay: false,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: false,
      needsLocalVerification: true,
      specialAlerts,
    };
  }

  // 3. Bogotá Regional Pico y Placa on Puente Festivo Monday / Domingo de Resurrección
  if (
    config.code === 'bogota' &&
    holiday?.isRegionalPlanRetorno &&
    config.regionalRule.applies
  ) {
    if (vehicleType === 'moto') {
      return {
        ...baseTraceability,
        tone: 'green',
        status: 'exempt_moto',
        statusLabel: 'Exento · Plan Retorno',
        headline: `Motocicletas exentas (${holiday.name})`,
        detail: `Hoy es ${holiday.name}. Las motocicletas están exentas del Pico y Placa Regional en los 9 corredores de ingreso a Bogotá.`,
        scheduleLabel: 'Sin restricción para motos',
        activeWindows: [],
        restrictedDigitsToday: null,
        isRestrictedDay: false,
        isRegionalDay: true,
        regionalWindowLabel: 'Motos exentas',
        isExempt: true,
        needsLocalVerification: false,
        specialAlerts: [
          'Aplica Plan Retorno y reversibles en accesos a Bogotá (ej. Carrera 7ª norte–sur).',
        ],
        sourceName: config.regionalRule.sourceName,
        sourceUrl: config.regionalRule.sourceUrl,
        decreeValidity: config.regionalRule.validity,
        lastUpdated: config.regionalRule.lastUpdated,
      };
    }

    // Electric & Hybrid check for Regional: Note Ley 1964/2019 electric exemption applies,
    // while Pico y Placa Solidario does NOT exempt Regional.
    if (powertrain === 'electrico') {
      return {
        ...baseTraceability,
        tone: 'green',
        status: 'exempt_ev',
        statusLabel: 'Eléctrico exento · Regional',
        headline: `Vehículo 100% eléctrico exento (${holiday.name})`,
        detail:
          'Los vehículos 100% eléctricos registrados ante la SDM están exentos del Pico y Placa Regional de ingreso a Bogotá (Ley 1964 de 2019).',
        scheduleLabel: 'Exento por registro eléctrico',
        activeWindows: [],
        restrictedDigitsToday: null,
        isRestrictedDay: false,
        isRegionalDay: true,
        regionalWindowLabel: 'Eléctrico exento (con registro SDM)',
        isExempt: true,
        needsLocalVerification: false,
        specialAlerts: [
          'Verifica que tu placa figure activa en el Registro de Exceptuados de la Secretaría Distrital de Movilidad.',
        ],
        sourceName: config.regionalRule.sourceName,
        sourceUrl: config.regionalRule.sourceUrl,
        decreeValidity: config.regionalRule.validity,
        lastUpdated: config.regionalRule.lastUpdated,
      };
    }

    const isEvenPlate = (lastDigit ?? digit) % 2 === 0;
    const allowedWindow = isEvenPlate
      ? config.regionalRule.evenWindow!
      : config.regionalRule.oddWindow!;
    const restrictedWindow = isEvenPlate
      ? config.regionalRule.oddWindow!
      : config.regionalRule.evenWindow!;

    return {
      ...baseTraceability,
      tone: 'yellow',
      status: 'regional_restricted',
      statusLabel: 'Pico y Placa Regional',
      headline: `Ingreso a Bogotá restringido de ${restrictedWindow.label}`,
      detail: `${holiday.name}: por los 9 corredores de ingreso a Bogotá tu placa (${
        isEvenPlate ? 'par' : 'impar'
      }, termina en ${lastDigit ?? digit}) SOLO puede ingresar de ${
        allowedWindow.label
      } y tiene restricción de ingreso de ${restrictedWindow.label}.`,
      scheduleLabel: `Restricción ingreso: ${restrictedWindow.label}`,
      activeWindows: [restrictedWindow],
      restrictedDigitsToday: isEvenPlate ? [0, 2, 4, 6, 8] : [1, 3, 5, 7, 9],
      isRestrictedDay: true,
      isRegionalDay: true,
      regionalWindowLabel: `Ingresas ${allowedWindow.label} · Restricción ${restrictedWindow.label}`,
      isExempt: false,
      needsLocalVerification: false,
      specialAlerts: [
        'El Pico y Placa Solidario NO aplica como excepción para el Pico y Placa Regional.',
        ...(powertrain === 'hibrido'
          ? ['Vehículos híbridos: verifica tu registro vigente de exceptuado ante la SDM antes de ingresar.']
          : []),
      ],
      sourceName: config.regionalRule.sourceName,
      sourceUrl: config.regionalRule.sourceUrl,
      decreeValidity: config.regionalRule.validity,
      lastUpdated: config.regionalRule.lastUpdated,
    };
  }

  // 4. Vehicle-type specific exemptions (e.g. motos in Bogotá, Cali, Manizales; cars in Barranquilla)
  if (rule.mode === 'exempt') {
    return {
      ...baseTraceability,
      tone: 'green',
      status: vehicleType === 'moto' ? 'exempt_moto' : 'free',
      statusLabel: vehicleType === 'moto' ? 'Motos exentas' : 'Sin restricción',
      headline:
        vehicleType === 'moto'
          ? `Motocicletas exentas en ${config.shortName}`
          : `Sin Pico y Placa particular en ${config.shortName}`,
      detail: rule.summary,
      scheduleLabel: rule.scheduleSummary,
      activeWindows: [],
      restrictedDigitsToday: null,
      isRestrictedDay: false,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: true,
      needsLocalVerification: false,
      specialAlerts,
    };
  }

  // 5. Barranquilla motorcycles: no digit rule, but nocturnal & zone rules
  if (rule.mode === 'barranquilla_night_zone_advisory') {
    return {
      ...baseTraceability,
      tone: 'yellow',
      status: 'advisory_zone',
      statusLabel: 'Regla zonal / nocturna',
      headline: 'Sin dígito · Revisa restricción nocturna y parrillero',
      detail: rule.summary,
      scheduleLabel: rule.scheduleSummary,
      activeWindows: [],
      restrictedDigitsToday: null,
      isRestrictedDay: false,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: false,
      needsLocalVerification: false,
      specialAlerts,
    };
  }

  // 6. Electric & Hybrid local exemptions (applied strictly according to each city's legal policy!)
  if (powertrain === 'electrico' && config.evHybridExceptions.electricExempt) {
    return {
      ...baseTraceability,
      tone: 'green',
      status: 'exempt_ev',
      statusLabel: 'Exento · 100% Eléctrico',
      headline: `Vehículo eléctrico exento en ${config.shortName}`,
      detail: config.evHybridExceptions.electricDetail,
      scheduleLabel: 'Exento por Ley 1964/2019',
      activeWindows: [],
      restrictedDigitsToday: null,
      isRestrictedDay: false,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: true,
      needsLocalVerification: false,
      specialAlerts: config.evHybridExceptions.electricRequiresRegistration
        ? [`Requiere inscripción / validación ante ${config.authorityName}.`]
        : [],
    };
  }

  if (
    powertrain === 'hibrido' &&
    config.evHybridExceptions.hybridStatus === 'exempt_registered'
  ) {
    return {
      ...baseTraceability,
      tone: 'green',
      status: 'exempt_hybrid',
      statusLabel: 'Exento · Híbrido inscrito',
      headline: `Vehículo híbrido exento en ${config.shortName}`,
      detail: config.evHybridExceptions.hybridDetail,
      scheduleLabel: 'Exento previa inscripción local',
      activeWindows: [],
      restrictedDigitsToday: null,
      isRestrictedDay: false,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: true,
      needsLocalVerification: false,
      specialAlerts: config.evHybridExceptions.hybridRequiresRegistration
        ? [`Asegúrate de tener registro activo de vehículo híbrido ante ${config.authorityName}.`]
        : [],
    };
  }

  if (
    powertrain === 'hibrido' &&
    config.evHybridExceptions.hybridStatus === 'verify_local_decree'
  ) {
    specialAlerts.unshift(config.evHybridExceptions.hybridDetail);
  }

  // 7. National holidays (ordinary Pico y Placa suspended)
  if (holiday && config.holidayPolicy.ordinarySuspendedOnHolidays) {
    return {
      ...baseTraceability,
      tone: 'green',
      status: 'free',
      statusLabel: 'Festivo · Sin restricción',
      headline: `Libre por festivo (${holiday.name})`,
      detail: `${holiday.name}: ${config.holidayPolicy.summary}`,
      scheduleLabel: 'Sin Pico y Placa ordinario',
      activeWindows: [],
      restrictedDigitsToday: null,
      isRestrictedDay: false,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: true,
      needsLocalVerification: false,
      specialAlerts: [...config.holidayPolicy.specialMeasures, ...specialAlerts],
    };
  }

  // 8. Sundays are free in all configured Colombian cities
  if (dayOfWeek === 0) {
    return {
      ...baseTraceability,
      tone: 'green',
      status: 'free',
      statusLabel: 'Domingo sin restricción',
      headline: `Circula libre en ${config.shortName}`,
      detail: `Los domingos no aplica Pico y Placa ordinario en ${config.name}.`,
      scheduleLabel: 'Libre todo el día',
      activeWindows: [],
      restrictedDigitsToday: null,
      isRestrictedDay: false,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: true,
      needsLocalVerification: false,
      specialAlerts,
    };
  }

  // 9. Saturdays: Bucaramanga HAS Saturday Pico y Placa; other cities are free
  if (dayOfWeek === 6) {
    if (
      rule.mode === 'weekday_plus_saturday_map' &&
      rule.saturdayCycleDigits &&
      rule.saturdayWindows
    ) {
      const cycleIdx = getBucaramangaSaturdayCycleIndex(date);
      const restrictedDigits = rule.saturdayCycleDigits[cycleIdx] ?? [];
      const isRestricted = restrictedDigits.includes(digit);
      const satWindowLabel = rule.saturdayWindows.map((w) => w.label).join(' y ');

      if (isRestricted) {
        return {
          ...baseTraceability,
          tone: 'red',
          status: 'restricted',
          statusLabel: 'Pico y Placa sabatino',
          headline: `Restricción este sábado en ${config.shortName}`,
          detail: `Sábado con restricción para placas terminadas en ${restrictedDigits.join(' y ')} de ${satWindowLabel} (${config.decreeReference}).`,
          scheduleLabel: `Sábado · ${satWindowLabel}`,
          activeWindows: rule.saturdayWindows,
          restrictedDigitsToday: restrictedDigits,
          isRestrictedDay: true,
          isRegionalDay: false,
          regionalWindowLabel: null,
          isExempt: false,
          needsLocalVerification: config.hasRotatingDecreeWarning,
          specialAlerts,
        };
      }

      return {
        ...baseTraceability,
        tone: 'green',
        status: 'free',
        statusLabel: 'Circula este sábado',
        headline: `Sin restricción hoy en ${config.shortName}`,
        detail: `Este sábado tienen Pico y Placa los dígitos ${restrictedDigits.join(' y ')} (${satWindowLabel}). Tu dígito (${digit}) puede circular.`,
        scheduleLabel: 'Libre hoy',
        activeWindows: [],
        restrictedDigitsToday: restrictedDigits,
        isRestrictedDay: false,
        isRegionalDay: false,
        regionalWindowLabel: null,
        isExempt: false,
        needsLocalVerification: false,
        specialAlerts,
      };
    }

    return {
      ...baseTraceability,
      tone: 'green',
      status: 'free',
      statusLabel: 'Sábado sin restricción',
      headline: `Circula libre en ${config.shortName}`,
      detail: `Los sábados no aplica Pico y Placa ordinario en ${config.name}.`,
      scheduleLabel: 'Libre todo el día',
      activeWindows: [],
      restrictedDigitsToday: null,
      isRestrictedDay: false,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: true,
      needsLocalVerification: false,
      specialAlerts,
    };
  }

  // 10. Weekday evaluation — strictly per city mode!
  // 10A. Bogotá Calendar Parity
  if (rule.mode === 'calendar_parity_bogota') {
    const isOddDay = dayOfMonth % 2 === 1;
    const allowedDigits = isOddDay ? [1, 2, 3, 4, 5] : [6, 7, 8, 9, 0];
    const restrictedDigits = isOddDay ? [6, 7, 8, 9, 0] : [1, 2, 3, 4, 5];
    const isRestricted = restrictedDigits.includes(digit);

    if (isRestricted) {
      return {
        ...baseTraceability,
        tone: 'red',
        status: 'restricted',
        statusLabel: 'Tiene Pico y Placa',
        headline: `Restricción en Bogotá · ${rule.windows[0].label}`,
        detail: `Día calendario ${isOddDay ? 'impar' : 'par'} (${dayOfMonth}): tienen Pico y Placa los dígitos ${restrictedDigits.join(', ')}. Circulan ${allowedDigits.join(', ')}.`,
        scheduleLabel: rule.windows[0].label,
        activeWindows: rule.windows,
        restrictedDigitsToday: restrictedDigits,
        isRestrictedDay: true,
        isRegionalDay: false,
        regionalWindowLabel: null,
        isExempt: false,
        needsLocalVerification: false,
        specialAlerts,
      };
    }

    return {
      ...baseTraceability,
      tone: 'green',
      status: 'free',
      statusLabel: 'Circula hoy',
      headline: 'Sin Pico y Placa en Bogotá',
      detail: `Día calendario ${isOddDay ? 'impar' : 'par'} (${dayOfMonth}): tu placa (dígito ${digit}) puede circular. Tienen restricción ${restrictedDigits.join(', ')}.`,
      scheduleLabel: 'Libre todo el día',
      activeWindows: [],
      restrictedDigitsToday: restrictedDigits,
      isRestrictedDay: false,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: false,
      needsLocalVerification: false,
      specialAlerts,
    };
  }

  // 10B. Cartagena Motos: Día sin Moto (2nd & last Friday) + Par/Impar calendar
  if (rule.mode === 'cartagena_moto_parity_and_dia_sin_moto') {
    const diaSinMoto = isCartagenaDiaSinMoto(date);
    if (diaSinMoto) {
      return {
        ...baseTraceability,
        tone: 'red',
        status: 'restricted',
        statusLabel: 'Día sin Moto',
        headline: 'Día sin Moto en Cartagena',
        detail:
          'Hoy corresponde al 2.º o último viernes del mes ("Día sin Moto" en Cartagena). Restricción general para motocicletas según decreto DATT vigente.',
        scheduleLabel: '5:00 a.m. – 11:00 p.m.',
        activeWindows: rule.windows,
        restrictedDigitsToday: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
        isRestrictedDay: true,
        isRegionalDay: false,
        regionalWindowLabel: null,
        isExempt: false,
        needsLocalVerification: true,
        specialAlerts,
      };
    }

    const isEvenDate = dayOfMonth % 2 === 0;
    const restrictedDigits = isEvenDate ? [0, 2, 4, 6, 8] : [1, 3, 5, 7, 9];
    const isRestricted = restrictedDigits.includes(digit);

    if (isRestricted) {
      return {
        ...baseTraceability,
        tone: 'red',
        status: 'restricted',
        statusLabel: 'Pico y Placa moto',
        headline: `Restricción moto Cartagena (${isEvenDate ? 'pares' : 'impares'})`,
        detail: `Fecha ${isEvenDate ? 'par' : 'impar'} (${dayOfMonth}): motos con placa terminada en ${
          isEvenDate ? 'par (0, 2, 4, 6, 8)' : 'impar (1, 3, 5, 7, 9)'
        } tienen restricción de 5:00 a.m. a 11:00 p.m. según DATT.`,
        scheduleLabel: '5:00 a.m. – 11:00 p.m.',
        activeWindows: rule.windows,
        restrictedDigitsToday: restrictedDigits,
        isRestrictedDay: true,
        isRegionalDay: false,
        regionalWindowLabel: null,
        isExempt: false,
        needsLocalVerification: true,
        specialAlerts,
      };
    }

    return {
      ...baseTraceability,
      tone: 'green',
      status: 'free',
      statusLabel: 'Circula hoy',
      headline: 'Moto habilitada hoy en Cartagena',
      detail: `Fecha ${isEvenDate ? 'par' : 'impar'} (${dayOfMonth}): hoy tienen restricción las placas ${
        isEvenDate ? 'pares' : 'impares'
      }. Tu placa (dígito ${digit}) puede circular respetando zonas de parrillero.`,
      scheduleLabel: 'Libre por dígito (verificar zonas)',
      activeWindows: [],
      restrictedDigitsToday: restrictedDigits,
      isRestrictedDay: false,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: false,
      needsLocalVerification: false,
      specialAlerts,
    };
  }

  // 10C. Weekday 2-digit mapping (Medellín, Cali, Bucaramanga, Cartagena cars, Pereira, Manizales)
  const weekdayKey = dayOfWeek as 1 | 2 | 3 | 4 | 5;
  const restrictedDigits = rule.weekdayDigits?.[weekdayKey] ?? [];
  const isRestricted = restrictedDigits.includes(digit);
  const windowLabel = rule.windows.map((w) => w.label).join(' y ');
  const weekdayName = WEEKDAYS_ES[dayOfWeek];

  if (isRestricted) {
    return {
      ...baseTraceability,
      tone: 'red',
      status: 'restricted',
      statusLabel: 'Tiene Pico y Placa',
      headline: `Restricción hoy en ${config.shortName} · ${windowLabel}`,
      detail: `${weekdayName} en ${config.name}: restricción para ${
        vehicleType === 'moto' ? 'motocicletas' : 'carros particulares'
      } con ${positionLabel.toLowerCase()} ${restrictedDigits.join(' y ')} (${windowLabel}).`,
      scheduleLabel: windowLabel,
      activeWindows: rule.windows,
      restrictedDigitsToday: restrictedDigits,
      isRestrictedDay: true,
      isRegionalDay: false,
      regionalWindowLabel: null,
      isExempt: false,
      needsLocalVerification: config.hasRotatingDecreeWarning,
      specialAlerts,
    };
  }

  return {
    ...baseTraceability,
    tone: 'green',
    status: 'free',
    statusLabel: 'Circula hoy',
    headline: `Sin Pico y Placa en ${config.shortName}`,
    detail: `${weekdayName} en ${config.name}: hoy restringe ${positionLabel.toLowerCase()} ${restrictedDigits.join(' y ')}. Tu placa (${positionLabel.toLowerCase()} ${digit}) circula libre.`,
    scheduleLabel: 'Libre todo el día',
    activeWindows: [],
    restrictedDigitsToday: restrictedDigits,
    isRestrictedDay: false,
    isRegionalDay: false,
    regionalWindowLabel: null,
    isExempt: false,
    needsLocalVerification: false,
    specialAlerts,
  };
}

/**
 * Generates a full Monday-first monthly calendar grid with exact day-by-day evaluation.
 */
export function buildMonthlyPicoCalendar(params: {
  plate: string;
  vehicleType: VehicleType;
  powertrain?: VehiclePowertrain;
  cityCode: ColombianCityCode;
  year: number;
  monthIndex: number; // 0..11
  today?: Date;
}): MonthlyCalendarSummary {
  const {
    plate,
    vehicleType,
    powertrain = 'combustion',
    cityCode,
    year,
    monthIndex,
    today = new Date(),
  } = params;

  const todayIso = toIsoDate(today.getFullYear(), today.getMonth(), today.getDate());
  const firstOfMonth = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const lastOfMonth = new Date(year, monthIndex + 1, 0, 0, 0, 0, 0);

  // Monday-first grid offset (Mon=0 .. Sun=6)
  const firstDowMonday = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = addDays(firstOfMonth, -firstDowMonday);
  const totalDaysInMonth = lastOfMonth.getDate();
  const totalCells = Math.ceil((firstDowMonday + totalDaysInMonth) / 7) * 7;

  const cells: MonthlyCalendarCell[] = [];
  let restrictedDaysCount = 0;
  let regionalDaysCount = 0;
  let holidayDaysCount = 0;
  let freeDaysCount = 0;

  for (let i = 0; i < totalCells; i += 1) {
    const d = addDays(gridStart, i);
    const isCurrentMonth = d.getMonth() === monthIndex && d.getFullYear() === year;
    const evaluation = evaluatePicoYPlacaForDate({
      plate,
      vehicleType,
      powertrain,
      cityCode,
      date: d,
    });

    if (isCurrentMonth) {
      if (evaluation.holiday) holidayDaysCount += 1;
      if (evaluation.isRegionalDay && evaluation.isRestrictedDay) {
        regionalDaysCount += 1;
      } else if (evaluation.isRestrictedDay) {
        restrictedDaysCount += 1;
      } else {
        freeDaysCount += 1;
      }
    }

    cells.push({
      dateIso: evaluation.dateIso,
      dayNumber: d.getDate(),
      dayOfWeek: d.getDay(),
      isCurrentMonth,
      isToday: evaluation.dateIso === todayIso,
      evaluation,
    });
  }

  return {
    year,
    monthIndex,
    monthLabel: `${MONTHS_ES[monthIndex] ?? ''} ${year}`,
    cells,
    restrictedDaysCount,
    regionalDaysCount,
    holidayDaysCount,
    freeDaysCount,
  };
}

export function formatMinutesAsClock(totalMin: number): string {
  const clamped = ((totalMin % 1440) + 1440) % 1440;
  const hours24 = Math.floor(clamped / 60);
  const mins = clamped % 60;
  const suffix = hours24 >= 12 ? 'p.m.' : 'a.m.';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export function formatDurationMinutes(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  if (safe < 60) return `${safe} min`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

/**
 * Evaluates pre-restriction alerts based on current clock time, today's windows,
 * tomorrow's windows, and user-configured lead time.
 */
export function evaluatePreRestrictionAlert(
  todayEval: DetailedPicoEvaluation,
  tomorrowEval: DetailedPicoEvaluation,
  settings: PicoYPlacaAlertSettings,
  now: Date = new Date()
): PreRestrictionAlertEvaluation {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  // 1. Check if currently inside an active restriction window right now
  if (todayEval.isRestrictedDay && todayEval.activeWindows.length > 0) {
    for (const w of todayEval.activeWindows) {
      if (nowMinutes >= w.startMin && nowMinutes < w.endMin) {
        const remaining = w.endMin - nowMinutes;
        return {
          severity: 'active',
          tone: 'red',
          headline: `Restricción activa ahora · Finaliza en ${formatDurationMinutes(remaining)}`,
          detail: `Franja en curso (${w.label}) en ${todayEval.cityName}. Evita comparendo C14 e inmovilización.`,
          minutesRemaining: remaining,
          nextWindowLabel: w.label,
        };
      }
    }

    // 2. Check upcoming window later today
    const nextWindow = todayEval.activeWindows.find((w) => w.startMin > nowMinutes);
    if (nextWindow) {
      const untilStart = nextWindow.startMin - nowMinutes;
      if (settings.enabled && untilStart <= settings.leadMinutes) {
        return {
          severity: 'imminent',
          tone: 'red',
          headline: `Alerta previa: inicia en ${formatDurationMinutes(untilStart)}`,
          detail: `Tu Pico y Placa en ${todayEval.cityName} comienza a las ${formatMinutesAsClock(
            nextWindow.startMin
          )} (${nextWindow.label}).`,
          minutesRemaining: untilStart,
          nextWindowLabel: nextWindow.label,
        };
      }
      return {
        severity: 'imminent',
        tone: 'yellow',
        headline: `Hoy tienes restricción en ${formatDurationMinutes(untilStart)}`,
        detail: `Comienza a las ${formatMinutesAsClock(nextWindow.startMin)} (${nextWindow.label}). Alerta configurada ${settings.leadMinutes} min antes.`,
        minutesRemaining: untilStart,
        nextWindowLabel: nextWindow.label,
      };
    }
  }

  // 3. Check tomorrow's restriction (especially when night-before alert is enabled)
  if (tomorrowEval.isRestrictedDay && tomorrowEval.activeWindows.length > 0) {
    const firstTomorrow = tomorrowEval.activeWindows[0];
    const minsUntilTomorrowStart = 1440 - nowMinutes + firstTomorrow.startMin;
    const isNightBeforeTrigger = settings.notifyNightBefore && nowMinutes >= 19 * 60;

    return {
      severity: 'tomorrow',
      tone: isNightBeforeTrigger ? 'yellow' : 'yellow',
      headline: tomorrowEval.isRegionalDay
        ? `Mañana hay Pico y Placa Regional (${tomorrowEval.holiday?.name ?? 'Festivo'})`
        : `Mañana tienes Pico y Placa desde las ${formatMinutesAsClock(firstTomorrow.startMin)}`,
      detail: `${tomorrowEval.cityName}: ${tomorrowEval.scheduleLabel}. Faltan ${formatDurationMinutes(
        minsUntilTomorrowStart
      )} para iniciar.`,
      minutesRemaining: minsUntilTomorrowStart,
      nextWindowLabel: firstTomorrow.label,
    };
  }

  return {
    severity: 'clear',
    tone: 'green',
    headline: 'Sin restricciones próximas hoy ni mañana',
    detail: `Tu placa ${todayEval.plate || 'registrada'} circula libre hoy y mañana en ${todayEval.cityName}.`,
    minutesRemaining: null,
    nextWindowLabel: null,
  };
}

/**
 * Matches user latitude/longitude to the nearest supported Colombian city via Haversine distance.
 */
export function matchCoordinatesToColombianCity(
  lat: number,
  lng: number
): GeolocationCityMatch {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      matched: false,
      cityCode: null,
      cityName: null,
      distanceKm: null,
      message: 'Coordenadas inválidas para detectar tu ciudad.',
    };
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const haversineKm = (aLat: number, aLng: number, bLat: number, bLng: number): number => {
    const R = 6371;
    const dLat = toRad(bLat - aLat);
    const dLng = toRad(bLng - aLng);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  let bestCity: CityPicoYPlacaConfig | null = null;
  let bestDist = Infinity;

  for (const city of COLOMBIA_PICO_CITIES) {
    if (city.code === 'otra' || city.radiusKm <= 0) continue;
    const d = haversineKm(lat, lng, city.center.lat, city.center.lng);
    if (d < bestDist) {
      bestDist = d;
      bestCity = city;
    }
  }

  const roundedDist = Math.round(bestDist * 10) / 10;
  if (bestCity && bestDist <= Math.max(bestCity.radiusKm, 75)) {
    return {
      matched: true,
      cityCode: bestCity.code,
      cityName: bestCity.name,
      distanceKm: roundedDist,
      message: `Ubicación detectada en ${bestCity.name} (a ${roundedDist} km del centro urbano).`,
    };
  }

  return {
    matched: false,
    cityCode: 'otra',
    cityName: null,
    distanceKm: Number.isFinite(roundedDist) ? roundedDist : null,
    message:
      'Tu ubicación actual está fuera del área metropolitana de las 8 ciudades con decreto cargado. Selecciona una ciudad manualmente o consulta tu Secretaría de Tránsito local.',
  };
}

/**
 * Evaluates Pico y Placa simultaneously for every vehicle in the user's Virtual Garage.
 */
export function evaluateMultiVehicleGaragePico(
  vehicles: GarageVehicleRecord[],
  now: Date = new Date(),
  overrideCityCode?: ColombianCityCode | null
): MultiVehicleDayRow[] {
  const tomorrow = addDays(now, 1);
  const upcomingHolidays = getUpcomingColombianHolidays(now, 12);
  const nextRegionalHoliday = upcomingHolidays.find((h) => h.isRegionalPlanRetorno) ?? null;
  const nextRegionalDate = nextRegionalHoliday
    ? parseLocalDateOnly(nextRegionalHoliday.dateIso)
    : null;

  return vehicles.map((veh) => {
    const cityCode = overrideCityCode ?? veh.meta.city;
    const powertrain: VehiclePowertrain = veh.meta.powertrain ?? 'combustion';
    const headline =
      [veh.profile.vehicle.brand, veh.profile.vehicle.model].filter(Boolean).join(' ') ||
      (veh.profile.vehicle.type === 'carro' ? 'Automóvil' : 'Motocicleta');

    return {
      vehicleId: veh.id,
      plate: veh.plate,
      headline,
      vehicleType: veh.profile.vehicle.type,
      powertrain,
      cityCode,
      today: evaluatePicoYPlacaForDate({
        plate: veh.plate,
        vehicleType: veh.profile.vehicle.type,
        powertrain,
        cityCode,
        date: now,
      }),
      tomorrow: evaluatePicoYPlacaForDate({
        plate: veh.plate,
        vehicleType: veh.profile.vehicle.type,
        powertrain,
        cityCode,
        date: tomorrow,
      }),
      nextRegionalHoliday: nextRegionalDate
        ? evaluatePicoYPlacaForDate({
            plate: veh.plate,
            vehicleType: veh.profile.vehicle.type,
            powertrain,
            cityCode,
            date: nextRegionalDate,
          })
        : null,
    };
  });
}

export function createDefaultPicoAlertSettings(): PicoYPlacaAlertSettings {
  return {
    enabled: true,
    leadMinutes: 30,
    notifyNightBefore: true,
    notifyOfficialChanges: true,
    browserNotificationsEnabled: false,
    acknowledgedNoticeIds: [],
  };
}

export function loadPicoAlertSettings(): PicoYPlacaAlertSettings {
  const defaults = createDefaultPicoAlertSettings();
  try {
    const raw = localStorage.getItem(PICO_ALERT_SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PicoYPlacaAlertSettings>;
    const validLead =
      parsed.leadMinutes === 15 ||
      parsed.leadMinutes === 30 ||
      parsed.leadMinutes === 60 ||
      parsed.leadMinutes === 120
        ? parsed.leadMinutes
        : 30;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : defaults.enabled,
      leadMinutes: validLead,
      notifyNightBefore:
        typeof parsed.notifyNightBefore === 'boolean'
          ? parsed.notifyNightBefore
          : defaults.notifyNightBefore,
      notifyOfficialChanges:
        typeof parsed.notifyOfficialChanges === 'boolean'
          ? parsed.notifyOfficialChanges
          : defaults.notifyOfficialChanges,
      browserNotificationsEnabled: Boolean(parsed.browserNotificationsEnabled),
      acknowledgedNoticeIds: Array.isArray(parsed.acknowledgedNoticeIds)
        ? parsed.acknowledgedNoticeIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return defaults;
  }
}

export function savePicoAlertSettings(settings: PicoYPlacaAlertSettings): void {
  try {
    localStorage.setItem(PICO_ALERT_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getAllOfficialNotices(cityCode?: ColombianCityCode): OfficialPicoNotice[] {
  const notices = cityCode
    ? getPicoCityConfig(cityCode).officialNotices
    : COLOMBIA_PICO_CITIES.flatMap((c) => c.officialNotices);
  return [...notices].sort((a, b) => b.publishedDate.localeCompare(a.publishedDate));
}

export function formatFullDateEs(dateIso: string): string {
  const d = parseLocalDateOnly(dateIso);
  if (!d) return dateIso;
  const weekday = WEEKDAYS_ES[d.getDay()];
  return `${weekday}, ${formatShortDisplayDate(dateIso)}`;
}

export function quickValidateAndEvaluatePlate(input: {
  rawPlate: string;
  vehicleType?: VehicleType;
  powertrain?: VehiclePowertrain;
  cityCode: ColombianCityCode;
  date?: Date;
}): { ok: true; evaluation: DetailedPicoEvaluation } | { ok: false; error: string } {
  const check = validateColombianPlate(input.rawPlate, input.vehicleType);
  if (!check.valid) {
    return {
      ok: false,
      error: check.error ?? 'Placa colombiana inválida.',
    };
  }
  const type = input.vehicleType ?? check.detectedType ?? 'carro';
  return {
    ok: true,
    evaluation: evaluatePicoYPlacaForDate({
      plate: check.normalized,
      vehicleType: type,
      powertrain: input.powertrain ?? 'combustion',
      cityCode: input.cityCode,
      date: input.date ?? new Date(),
    }),
  };
}

export function getTomorrowDate(now: Date = new Date()): Date {
  return addDays(now, 1);
}

export { getTodayIsoDate };
