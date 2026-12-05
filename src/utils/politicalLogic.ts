import { COLOMBIA_LOCALITIES } from '../data/colombiaCatalog';
import {
  ELECTION_MILESTONES,
  LEGISLATIVE_BILLS,
  POLITICAL_NEWS,
  SUPERAPP_SERVICES,
  TERRITORY_INDICATORS,
} from '../data/colombiaPoliticalData';
import type {
  CitizenProfileState,
  ElectionMilestone,
  GlobalSearchResult,
  SavedPollingStation,
  SuperappNotification,
  SuperappService,
  TerritoryElectoralIndicator,
} from '../types/political';
import type { WeatherAlert, WeatherStation } from '../types/weather';
import type { SosAlert } from './sosLogic';

const CITIZEN_PROFILE_STORAGE_KEY = 'nomelavo_citizen_profile_v1';
const NOTIF_READ_STORAGE_KEY = 'nomelavo_notif_read_v1';
const RECENT_SEARCH_STORAGE_KEY = 'nomelavo_recent_searches_v1';

export const DEFAULT_CITIZEN_PROFILE: CitizenProfileState = {
  displayName: 'Ciudadano Activo',
  roleLabel: 'Votante verificado · Colombia',
  territoryKey: 'bogota',
  pinnedServiceIds: [
    'srv-puesto-votacion',
    'srv-mapa-vivo',
    'srv-comparador-propuestas',
    'srv-veeduria-reporte',
  ],
  reminderEventIds: ['evt-elecciones-territoriales-2027'],
  bookmarkedNewsIds: [],
  completedChecklistIds: ['chk-valid-id'],
  billVotes: {},
  savedPollingStation: null,
  reducedMotion: false,
};

export interface ElectionCountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isPast: boolean;
  totalSeconds: number;
}

export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function computeElectionCountdown(
  targetIso: string,
  nowMs: number = Date.now()
): ElectionCountdownParts {
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs) || targetMs <= nowMs) {
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isPast: true,
      totalSeconds: 0,
    };
  }
  const totalSeconds = Math.floor((targetMs - nowMs) / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, isPast: false, totalSeconds };
}

export function getNextMajorElection(
  milestones: ElectionMilestone[] = ELECTION_MILESTONES,
  nowMs: number = Date.now()
): ElectionMilestone {
  const upcomingMajor = milestones
    .filter((m) => m.isMajorElection && Date.parse(m.dateIso) > nowMs)
    .sort((a, b) => Date.parse(a.dateIso) - Date.parse(b.dateIso));
  if (upcomingMajor.length > 0) return upcomingMajor[0];
  const anyUpcoming = milestones
    .filter((m) => Date.parse(m.dateIso) > nowMs)
    .sort((a, b) => Date.parse(a.dateIso) - Date.parse(b.dateIso));
  return anyUpcoming[0] ?? milestones[0];
}

export function resolveTerritoryKeyForCity(city: string): string {
  const norm = normalizeSearchText(city);
  if (norm.includes('bogota')) return 'bogota';
  if (norm.includes('medellin') || norm.includes('antioquia')) return 'medellin';
  if (norm.includes('cali') || norm.includes('valle')) return 'cali';
  if (norm.includes('barranquilla') || norm.includes('atlantico')) return 'barranquilla';
  return 'nacional';
}

export function getTerritoryIndicators(territoryKey: string): TerritoryElectoralIndicator {
  const key = normalizeSearchText(territoryKey);
  return TERRITORY_INDICATORS[key] ?? TERRITORY_INDICATORS.nacional;
}

export function formatNumberEs(value: number): string {
  return new Intl.NumberFormat('es-CO').format(Math.round(value));
}

export function formatMilestoneDateEs(dateIso: string): string {
  const date = new Date(dateIso);
  if (Number.isNaN(date.getTime())) return dateIso;
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'America/Bogota',
  }).format(date);
}

export function getRecommendedServices(
  city: string,
  pinnedServiceIds: string[],
  services: SuperappService[] = SUPERAPP_SERVICES
): SuperappService[] {
  const pinned = new Set(pinnedServiceIds);
  const normCity = normalizeSearchText(city);
  return services
    .filter((s) => !pinned.has(s.id))
    .sort((a, b) => {
      const aMatch = (a.recommendedFor ?? []).some((t) => normalizeSearchText(t) === normCity) ? 1 : 0;
      const bMatch = (b.recommendedFor ?? []).some((t) => normalizeSearchText(t) === normCity) ? 1 : 0;
      return bMatch - aMatch;
    })
    .slice(0, 4);
}

export function lookupPollingStation(
  rawDocument: string,
  localityHint: string = 'Chapinero',
  cityHint: string = 'Bogotá'
): { ok: true; station: SavedPollingStation } | { ok: false; error: string } {
  const digits = rawDocument.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 10) {
    return {
      ok: false,
      error: 'Ingresa un número de cédula válido entre 6 y 10 dígitos.',
    };
  }

  let hash = 0;
  for (let i = 0; i < digits.length; i += 1) {
    hash = (hash * 31 + digits.charCodeAt(i)) % 10_000;
  }

  const matchedLocality =
    COLOMBIA_LOCALITIES.find(
      (l) =>
        normalizeSearchText(l.name) === normalizeSearchText(localityHint) ||
        normalizeSearchText(l.city) === normalizeSearchText(cityHint)
    ) ?? COLOMBIA_LOCALITIES[0];

  const stationTemplates = [
    { name: `Colegio Distrital ${matchedLocality.name}`, address: 'Cra 13 # 63-24' },
    { name: `Universidad Nacional · Sede ${matchedLocality.name}`, address: 'Av. El Dorado # 45-10' },
    { name: `Centro Cívico ${matchedLocality.name}`, address: 'Cl 72 # 10-38' },
    { name: `Institución Educativa República de Colombia`, address: 'Av. Boyacá # 68A-15' },
    { name: `Parque Biblioteca ${matchedLocality.name}`, address: 'Cra 7 # 54-18' },
  ];

  const picked = stationTemplates[hash % stationTemplates.length];
  const tableNumber = (hash % 42) + 1;
  const latJitter = ((hash % 11) - 5) * 0.0012;
  const lngJitter = (((hash >> 3) % 11) - 5) * 0.0012;

  return {
    ok: true,
    station: {
      documentLast4: digits.slice(-4),
      department: matchedLocality.region,
      municipality: matchedLocality.city,
      locality: matchedLocality.name,
      stationName: picked.name,
      address: `${picked.address}, ${matchedLocality.name}`,
      tableNumber,
      latitude: Number((matchedLocality.latitude + latJitter).toFixed(5)),
      longitude: Number((matchedLocality.longitude + lngJitter).toFixed(5)),
      checkedAtIso: new Date().toISOString(),
    },
  };
}

export function checkJuradoStatus(rawDocument: string): {
  ok: true;
  designated: boolean;
  documentLast4: string;
  summary: string;
  trainingDateLabel: string;
  compensationInfo: string;
} | { ok: false; error: string } {
  const digits = rawDocument.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 10) {
    return { ok: false, error: 'Ingresa un número de cédula válido entre 6 y 10 dígitos.' };
  }
  const lastDigit = Number(digits[digits.length - 1]);
  const designated = lastDigit % 4 === 0;
  return {
    ok: true,
    designated,
    documentLast4: digits.slice(-4),
    summary: designated
      ? 'Preseleccionado en censo de jurados para simulacro y jornada territorial 2027.'
      : 'No figuras designado como jurado de votación en el corte preliminar vigente.',
    trainingDateLabel: designated ? '19 al 24 de octubre de 2027 · Sede Registraduría' : 'No aplica',
    compensationInfo: 'Los jurados tienen derecho a 1 día compensatorio remunerado dentro de los 45 días siguientes.',
  };
}

export function searchSuperapp(
  query: string,
  options?: {
    stations?: WeatherStation[];
    services?: SuperappService[];
    milestones?: ElectionMilestone[];
  }
): GlobalSearchResult[] {
  const norm = normalizeSearchText(query);
  const services = options?.services ?? SUPERAPP_SERVICES;
  const milestones = options?.milestones ?? ELECTION_MILESTONES;
  const stations = options?.stations ?? [];

  if (!norm) {
    return services.slice(0, 5).map((s, idx) => ({
      id: `srv:${s.id}`,
      kind: 'servicio',
      kindLabel: s.categoryLabel,
      title: s.title,
      subtitle: `${s.entity} · ${s.estimatedTime}`,
      targetSection: 'servicios',
      actionType: s.actionType,
      refId: s.id,
      score: 100 - idx,
    }));
  }

  const results: GlobalSearchResult[] = [];

  for (const s of services) {
    const haystack = normalizeSearchText(
      `${s.title} ${s.shortTitle} ${s.description} ${s.categoryLabel} ${s.entity} ${s.keywords.join(' ')}`
    );
    if (haystack.includes(norm)) {
      const titleHit = normalizeSearchText(s.title).includes(norm) ? 40 : 0;
      results.push({
        id: `srv:${s.id}`,
        kind: 'servicio',
        kindLabel: `Servicio · ${s.categoryLabel}`,
        title: s.title,
        subtitle: s.description,
        targetSection: 'servicios',
        actionType: s.actionType,
        refId: s.id,
        score: 80 + titleHit,
      });
    }
  }

  for (const m of milestones) {
    const haystack = normalizeSearchText(
      `${m.title} ${m.shortTitle} ${m.summary} ${m.categoryLabel} ${m.entity}`
    );
    if (haystack.includes(norm)) {
      results.push({
        id: `evt:${m.id}`,
        kind: 'evento',
        kindLabel: `Calendario · ${formatMilestoneDateEs(m.dateIso)}`,
        title: m.title,
        subtitle: `${m.entity} · ${m.scope}`,
        targetSection: 'calendario',
        refId: m.id,
        score: 75,
      });
    }
  }

  for (const n of POLITICAL_NEWS) {
    const haystack = normalizeSearchText(
      `${n.title} ${n.summary} ${n.categoryLabel} ${n.territory} ${n.source}`
    );
    if (haystack.includes(norm)) {
      results.push({
        id: `news:${n.id}`,
        kind: 'novedad',
        kindLabel: `Novedad · ${n.categoryLabel}`,
        title: n.title,
        subtitle: `${n.source} · ${n.publishedAtLabel}`,
        targetSection: 'inicio',
        refId: n.id,
        score: 70,
      });
    }
  }

  for (const b of LEGISLATIVE_BILLS) {
    const haystack = normalizeSearchText(`${b.code} ${b.title} ${b.topic} ${b.summary} ${b.chamber}`);
    if (haystack.includes(norm)) {
      results.push({
        id: `bill:${b.id}`,
        kind: 'proyecto',
        kindLabel: `Congreso · ${b.code}`,
        title: b.title,
        subtitle: `${b.chamber} · ${b.stage}`,
        targetSection: 'servicios',
        actionType: 'modal_congreso',
        refId: b.id,
        score: 68,
      });
    }
  }

  for (const loc of COLOMBIA_LOCALITIES) {
    const haystack = normalizeSearchText(`${loc.name} ${loc.city} ${loc.region}`);
    if (haystack.includes(norm)) {
      results.push({
        id: `loc:${loc.id}`,
        kind: 'localidad',
        kindLabel: 'Territorio',
        title: `${loc.name}, ${loc.city}`,
        subtitle: `${loc.region} · Cambiar territorio activo`,
        targetSection: 'inicio',
        refId: loc.id,
        score: 64,
      });
    }
  }

  for (const st of stations) {
    const haystack = normalizeSearchText(`${st.name} ${st.locality} ${st.city}`);
    if (haystack.includes(norm)) {
      results.push({
        id: `st:${st.id}`,
        kind: 'estacion',
        kindLabel: 'Estación SAB',
        title: st.name,
        subtitle: `${st.locality}, ${st.city} · Ver ficha en el mapa`,
        targetSection: 'mapa',
        refId: st.id,
        score: 55,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, 12);
}

export function mergeSuperappNotifications(params: {
  baseNotifications: SuperappNotification[];
  reminderEventIds: string[];
  weatherAlerts: WeatherAlert[];
  sosAlerts: SosAlert[];
  readIds: string[];
}): SuperappNotification[] {
  const readSet = new Set(params.readIds);
  const items: SuperappNotification[] = [];

  for (const sos of params.sosAlerts.slice(0, 3)) {
    const id = `sos-notif-${sos.id}`;
    items.push({
      id,
      title: `SOS activo en ${sos.locality}`,
      message: sos.description,
      category: 'ciudadania',
      categoryLabel: 'Emergencia SOS',
      createdAtLabel: 'En vivo',
      read: readSet.has(id),
      priority: 'alta',
      targetSection: 'mapa',
      targetAction: 'existing_sos',
    });
  }

  for (const alert of params.weatherAlerts.slice(0, 4)) {
    const id = `weather-notif-${alert.id}`;
    items.push({
      id,
      title: alert.title,
      message: alert.description,
      category: 'clima',
      categoryLabel: 'Clima territorial',
      createdAtLabel: 'En vivo',
      read: readSet.has(id),
      priority: alert.severity === 'warning' ? 'alta' : alert.severity === 'watch' ? 'media' : 'normal',
      targetSection: 'mapa',
      targetAction: 'existing_alertas',
    });
  }

  for (const evtId of params.reminderEventIds) {
    const milestone = ELECTION_MILESTONES.find((m) => m.id === evtId);
    if (!milestone) continue;
    const id = `reminder-${milestone.id}`;
    items.push({
      id,
      title: `Recordatorio: ${milestone.shortTitle}`,
      message: `${formatMilestoneDateEs(milestone.dateIso)} · ${milestone.entity}`,
      category: 'recordatorio',
      categoryLabel: 'Recordatorio electoral',
      createdAtLabel: formatMilestoneDateEs(milestone.dateIso),
      read: readSet.has(id),
      priority: 'media',
      targetSection: 'calendario',
    });
  }

  for (const base of params.baseNotifications) {
    items.push({
      ...base,
      read: base.read || readSet.has(base.id),
    });
  }

  return items;
}

export function countUnreadNotifications(items: SuperappNotification[]): number {
  return items.filter((n) => !n.read).length;
}

export function loadCitizenProfile(): CitizenProfileState {
  try {
    const raw = localStorage.getItem(CITIZEN_PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_CITIZEN_PROFILE;
    const parsed = JSON.parse(raw) as Partial<CitizenProfileState>;
    return {
      ...DEFAULT_CITIZEN_PROFILE,
      ...parsed,
      pinnedServiceIds:
        Array.isArray(parsed.pinnedServiceIds) && parsed.pinnedServiceIds.length > 0
          ? parsed.pinnedServiceIds
          : DEFAULT_CITIZEN_PROFILE.pinnedServiceIds,
      reminderEventIds: Array.isArray(parsed.reminderEventIds)
        ? parsed.reminderEventIds
        : DEFAULT_CITIZEN_PROFILE.reminderEventIds,
      bookmarkedNewsIds: Array.isArray(parsed.bookmarkedNewsIds) ? parsed.bookmarkedNewsIds : [],
      completedChecklistIds: Array.isArray(parsed.completedChecklistIds)
        ? parsed.completedChecklistIds
        : DEFAULT_CITIZEN_PROFILE.completedChecklistIds,
      billVotes: parsed.billVotes && typeof parsed.billVotes === 'object' ? parsed.billVotes : {},
    };
  } catch {
    return DEFAULT_CITIZEN_PROFILE;
  }
}

export function saveCitizenProfile(state: CitizenProfileState): void {
  try {
    localStorage.setItem(CITIZEN_PROFILE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadReadNotificationIds(): string[] {
  try {
    const raw = localStorage.getItem(NOTIF_READ_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveReadNotificationIds(ids: string[]): void {
  try {
    localStorage.setItem(NOTIF_READ_STORAGE_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // Ignore storage errors
  }
}

export function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function saveRecentSearches(items: string[]): void {
  try {
    localStorage.setItem(RECENT_SEARCH_STORAGE_KEY, JSON.stringify(items.slice(0, 6)));
  } catch {
    // Ignore storage errors
  }
}
