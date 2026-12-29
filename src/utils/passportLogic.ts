import {
  calculateGpsSegmentKm,
  formatDecimalEs,
  generateLocalId,
  getTodayIsoDate,
} from './vehicleLogic';

export type PlaceCategory = 'mirador' | 'curvas' | 'pueblo' | 'lago' | 'aventura';
export type RideDifficulty = 'Suave' | 'Media' | 'Exigente';

export interface PassportPlace {
  id: string;
  name: string;
  region: string;
  category: PlaceCategory;
  altitudeM: number;
  difficulty: RideDifficulty;
  latitude: number;
  longitude: number;
  checkInRadiusM: number;
  description: string;
  isCustom?: boolean;
  visited: boolean;
  visitedAt: string | null; // ISO timestamp or YYYY-MM-DD
  visitedByGps: boolean;
  visitCount: number;
}

export interface ActiveRodadaState {
  active: boolean;
  title: string;
  startedAt: string; // ISO
  distanceKm: number;
  maxSpeedKmh: number;
  checkedInPlaceIds: string[];
  targetPlaceId: string | null;
}

export interface CompletedRodada {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  startedAt: string;
  endedAt: string;
  durationMinutes: number;
  distanceKm: number;
  avgSpeedKmh: number;
  visitedPlaceIds: string[];
  visitedPlaceNames: string[];
  vehicleLabel?: string;
}

export interface CommunityRideEvent {
  id: string;
  title: string;
  organizer: string;
  dateLabel: string;
  timeLabel: string;
  meetingPoint: string;
  destinationName: string;
  difficulty: RideDifficulty;
  ridersCount: number;
  joined: boolean;
  isUserCreated?: boolean;
  notes?: string;
}

export interface CommunityCheckInPost {
  id: string;
  riderName: string;
  bikeLabel: string;
  placeName: string;
  timeLabel: string;
  km: number;
  note: string;
  likes: number;
  liked: boolean;
}

export interface MotoPassportState {
  riderName: string;
  riderClub: string;
  places: PassportPlace[];
  activeRodada: ActiveRodadaState | null;
  rodadasHistory: CompletedRodada[];
  communityRides: CommunityRideEvent[];
  communityFeed: CommunityCheckInPost[];
}

export interface RiderRankInfo {
  level: number;
  title: string;
  nextTitle: string | null;
  visitedCount: number;
  totalPlaces: number;
  completionPct: number;
  totalRodadaKm: number;
  totalRodadas: number;
}

export interface GpsCheckInResult {
  updatedPlaces: PassportPlace[];
  newlyVisitedIds: string[];
  newlyVisitedPlaces: PassportPlace[];
  nearestPending: { place: PassportPlace; distanceM: number } | null;
}

export const PASSPORT_STORAGE_KEY = 'nomelavo_moto_passport_v1';

export const PLACE_CATEGORY_LABELS: Record<PlaceCategory, string> = {
  mirador: 'Mirador',
  curvas: 'Curvas',
  pueblo: 'Pueblo',
  lago: 'Embalse / Lago',
  aventura: 'Aventura',
};

export const DEFAULT_PASSPORT_PLACES: PassportPlace[] = [
  {
    id: 'place-patios',
    name: 'Alto de Patios',
    region: 'Vía La Calera',
    category: 'curvas',
    altitudeM: 3000,
    difficulty: 'Suave',
    latitude: 4.6669,
    longitude: -74.0114,
    checkInRadiusM: 650,
    description: 'Clásica subida de curvas saliendo por la Calle 85 con vista sobre los cerros.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
  {
    id: 'place-calera-mirador',
    name: 'Mirador de La Calera',
    region: 'La Calera, Cundinamarca',
    category: 'mirador',
    altitudeM: 2920,
    difficulty: 'Suave',
    latitude: 4.7186,
    longitude: -73.9689,
    checkInRadiusM: 750,
    description: 'Parada obligada para café caliente y panorámica nocturna o de amanecer.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
  {
    id: 'place-cabana-alpina',
    name: 'Cabaña Alpina Sopó',
    region: 'Sopó, Cundinamarca',
    category: 'pueblo',
    altitudeM: 2580,
    difficulty: 'Suave',
    latitude: 4.9089,
    longitude: -73.9383,
    checkInRadiusM: 700,
    description: 'Rodada dominguera por la Sabana Norte, ideal para grupo o estreno de moto.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
  {
    id: 'place-tomine',
    name: 'Embalse de Tominé',
    region: 'Guatavita, Cundinamarca',
    category: 'lago',
    altitudeM: 2610,
    difficulty: 'Suave',
    latitude: 4.9372,
    longitude: -73.835,
    checkInRadiusM: 1200,
    description: 'Carretera bordeando el espejo de agua con brisa fría y curvas fluidas.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
  {
    id: 'place-guatavita',
    name: 'Guatavita · Pueblo Blanco',
    region: 'Guatavita, Cundinamarca',
    category: 'pueblo',
    altitudeM: 2680,
    difficulty: 'Suave',
    latitude: 4.9344,
    longitude: -73.8342,
    checkInRadiusM: 900,
    description: 'Arquitectura blanca, arepas de chócolo y excelente ambiente motero.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
  {
    id: 'place-alto-vino',
    name: 'Alto del Vino',
    region: 'Vía La Vega',
    category: 'curvas',
    altitudeM: 2850,
    difficulty: 'Media',
    latitude: 4.8439,
    longitude: -74.2628,
    checkInRadiusM: 750,
    description: 'Ascenso por la Calle 80 hacia tierra caliente con curvas técnicas y neblina.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
  {
    id: 'place-choachi',
    name: 'Choachí · Ruta de Montaña',
    region: 'Choachí, Cundinamarca',
    category: 'curvas',
    altitudeM: 1923,
    difficulty: 'Media',
    latitude: 4.5275,
    longitude: -73.9225,
    checkInRadiusM: 1000,
    description: 'Descenso escénico por el Páramo de Cruz Verde con vistas a los cerros orientales.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
  {
    id: 'place-suesca',
    name: 'Rocas de Suesca',
    region: 'Suesca, Cundinamarca',
    category: 'aventura',
    altitudeM: 2584,
    difficulty: 'Media',
    latitude: 5.1039,
    longitude: -73.7975,
    checkInRadiusM: 1000,
    description: 'Farallones de roca, vías secundarias tranquilas y paradas de desayuno.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
  {
    id: 'place-sisga',
    name: 'Represa del Sisga',
    region: 'Chocontá, Cundinamarca',
    category: 'lago',
    altitudeM: 2680,
    difficulty: 'Media',
    latitude: 5.0861,
    longitude: -73.7192,
    checkInRadiusM: 1200,
    description: 'Puente sobre el embalse y paso obligado rumbo a Boyacá o Machetá.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
  {
    id: 'place-tequendama',
    name: 'Salto del Tequendama',
    region: 'San Antonio del Tequendama',
    category: 'mirador',
    altitudeM: 2467,
    difficulty: 'Media',
    latitude: 4.5761,
    longitude: -74.2964,
    checkInRadiusM: 800,
    description: 'Curvas al suroccidente hacia la cascada histórica y clima templado.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
  {
    id: 'place-piedras-tunjo',
    name: 'Piedras del Tunjo',
    region: 'Facatativá, Cundinamarca',
    category: 'aventura',
    altitudeM: 2610,
    difficulty: 'Suave',
    latitude: 4.8136,
    longitude: -74.3497,
    checkInRadiusM: 850,
    description: 'Parque arqueológico y ruta corta por el occidente de la Sabana.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
  {
    id: 'place-villa-leyva',
    name: 'Villa de Leyva · Plaza Mayor',
    region: 'Boyacá',
    category: 'pueblo',
    altitudeM: 2149,
    difficulty: 'Exigente',
    latitude: 5.6339,
    longitude: -73.5236,
    checkInRadiusM: 1200,
    description: 'Gran rodada de fin de semana atravesando la sabana y los valles boyacenses.',
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  },
];

export const DEFAULT_COMMUNITY_RIDES: CommunityRideEvent[] = [
  {
    id: 'ride-comm-1',
    title: 'Café de madrugada en Alto de Patios',
    organizer: 'Parche Cerros Bogotá',
    dateLabel: 'Sábado',
    timeLabel: '6:30 a. m.',
    meetingPoint: 'Bomba Terpel Calle 85 con 7ª',
    destinationName: 'Alto de Patios',
    difficulty: 'Suave',
    ridersCount: 14,
    joined: false,
    notes: 'Ritmo tranquilo, todas las cilindradas bienvenidas. Revisar impermeable.',
  },
  {
    id: 'ride-comm-2',
    title: 'Vuelta a Tominé y Guatavita sin lluvia',
    organizer: 'Ruteros Sabana Norte',
    dateLabel: 'Domingo',
    timeLabel: '7:15 a. m.',
    meetingPoint: 'Peaje Andes Autopista Norte',
    destinationName: 'Guatavita · Pueblo Blanco',
    difficulty: 'Suave',
    ridersCount: 22,
    joined: false,
    notes: 'Parada en Sopó para desayunar y regreso por La Calera.',
  },
  {
    id: 'ride-comm-3',
    title: 'Curvas técnicas a Choachí y café',
    organizer: 'Club 2 Ruedas CO',
    dateLabel: 'Domingo',
    timeLabel: '8:00 a. m.',
    meetingPoint: 'Av. Circunvalar · Entrada Vía Choachí',
    destinationName: 'Choachí · Ruta de Montaña',
    difficulty: 'Media',
    ridersCount: 9,
    joined: false,
    notes: 'Llevar guantes secos y buena presión de llantas para descenso.',
  },
];

export const DEFAULT_COMMUNITY_FEED: CommunityCheckInPost[] = [
  {
    id: 'post-comm-1',
    riderName: 'Camilo R.',
    bikeLabel: 'Yamaha MT-03 · 321 cc',
    placeName: 'Alto del Vino',
    timeLabel: 'Hace 35 min',
    km: 48.6,
    note: 'Subida despejada y pavimento seco hasta el mirador. Cero lluvia por ahora.',
    likes: 11,
    liked: false,
  },
  {
    id: 'post-comm-2',
    riderName: 'Laura M.',
    bikeLabel: 'Suzuki Gixxer 250 · 249 cc',
    placeName: 'Embalse de Tominé',
    timeLabel: 'Hace 2 h',
    km: 64.2,
    note: 'Sello desbloqueado por GPS rodeando el embalse. Brisa fría pero cielo abierto.',
    likes: 18,
    liked: false,
  },
  {
    id: 'post-comm-3',
    riderName: 'Andrés V.',
    bikeLabel: 'Royal Enfield Himalayan · 411 cc',
    placeName: 'Rocas de Suesca',
    timeLabel: 'Ayer',
    km: 82.4,
    note: 'Excelente ruta para evitar tráfico de salida norte. Buen café cerca de las rocas.',
    likes: 24,
    liked: false,
  },
];

export function createDefaultMotoPassportState(): MotoPassportState {
  return {
    riderName: 'Motero Troppa',
    riderClub: 'Bogotá · Colombia',
    places: DEFAULT_PASSPORT_PLACES.map((p) => ({ ...p })),
    activeRodada: null,
    rodadasHistory: [],
    communityRides: DEFAULT_COMMUNITY_RIDES.map((r) => ({ ...r })),
    communityFeed: DEFAULT_COMMUNITY_FEED.map((p) => ({ ...p })),
  };
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return Number.POSITIVE_INFINITY;
  }
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatDistanceMetersEs(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${formatDecimalEs(meters / 1000, 1)} km`;
}

export function evaluateRiderRank(
  places: PassportPlace[],
  rodadasHistory: CompletedRodada[],
  activeRodada?: ActiveRodadaState | null
): RiderRankInfo {
  const totalPlaces = places.length;
  const visitedCount = places.filter((p) => p.visited).length;
  const completionPct =
    totalPlaces > 0 ? Math.min(100, Math.round((visitedCount / totalPlaces) * 100)) : 0;

  const historyKm = rodadasHistory.reduce(
    (acc, r) => acc + (Number.isFinite(r.distanceKm) ? r.distanceKm : 0),
    0
  );
  const activeKm = activeRodada?.active ? activeRodada.distanceKm : 0;
  const totalRodadaKm = Math.round((historyKm + activeKm) * 10) / 10;

  let level = 1;
  let title = 'Novato de Ruta';
  let nextTitle: string | null = 'Rutero Sabanero';

  if (visitedCount >= 10 || totalRodadaKm >= 600) {
    level = 5;
    title = 'Leyenda Motera';
    nextTitle = null;
  } else if (visitedCount >= 7 || totalRodadaKm >= 350) {
    level = 4;
    title = 'Conquistador Andino';
    nextTitle = 'Leyenda Motera';
  } else if (visitedCount >= 4 || totalRodadaKm >= 150) {
    level = 3;
    title = 'Explorador de Curvas';
    nextTitle = 'Conquistador Andino';
  } else if (visitedCount >= 1 || totalRodadaKm >= 30) {
    level = 2;
    title = 'Rutero Sabanero';
    nextTitle = 'Explorador de Curvas';
  }

  return {
    level,
    title,
    nextTitle,
    visitedCount,
    totalPlaces,
    completionPct,
    totalRodadaKm,
    totalRodadas: rodadasHistory.length,
  };
}

/**
 * Evaluates a live GPS coordinate against all Passport places.
 * Automatically checks off ("chulea") any place whose check-in radius contains the GPS fix.
 */
export function evaluateGpsCheckIns(
  places: PassportPlace[],
  gpsLat: number,
  gpsLng: number,
  accuracyM?: number | null,
  nowIso: string = new Date().toISOString(),
  alreadyCheckedInThisRide: string[] = []
): GpsCheckInResult {
  const poorAccuracy =
    typeof accuracyM === 'number' && Number.isFinite(accuracyM) && accuracyM > 250;

  const newlyVisitedIds: string[] = [];
  const newlyVisitedPlaces: PassportPlace[] = [];
  let nearestPending: { place: PassportPlace; distanceM: number } | null = null;

  const updatedPlaces = places.map((place) => {
    const distM = haversineDistanceMeters(gpsLat, gpsLng, place.latitude, place.longitude);

    if (!place.visited) {
      if (!nearestPending || distM < nearestPending.distanceM) {
        nearestPending = { place, distanceM: distM };
      }
    }

    const effectiveRadius = Math.max(150, place.checkInRadiusM);
    const isInside = !poorAccuracy && distM <= effectiveRadius;

    if (isInside && (!place.visited || !alreadyCheckedInThisRide.includes(place.id))) {
      const updated: PassportPlace = {
        ...place,
        visited: true,
        visitedAt: nowIso,
        visitedByGps: true,
        visitCount: place.visitCount + 1,
      };
      newlyVisitedIds.push(place.id);
      newlyVisitedPlaces.push(updated);
      return updated;
    }

    return place;
  });

  // Recompute nearest pending if a place just got checked in
  if (newlyVisitedIds.length > 0) {
    nearestPending = null;
    for (const place of updatedPlaces) {
      if (place.visited) continue;
      const distM = haversineDistanceMeters(gpsLat, gpsLng, place.latitude, place.longitude);
      if (!nearestPending || distM < nearestPending.distanceM) {
        nearestPending = { place, distanceM: distM };
      }
    }
  }

  return {
    updatedPlaces,
    newlyVisitedIds,
    newlyVisitedPlaces,
    nearestPending,
  };
}

export function startRodadaSession(
  state: MotoPassportState,
  options: {
    title?: string;
    targetPlaceId?: string | null;
    nowIso?: string;
  } = {}
): MotoPassportState {
  const nowIso = options.nowIso ?? new Date().toISOString();
  const targetPlace = options.targetPlaceId
    ? state.places.find((p) => p.id === options.targetPlaceId) ?? null
    : null;
  const cleanTitle =
    options.title?.trim() ||
    (targetPlace ? `Rodada a ${targetPlace.name}` : 'Rodada libre GPS');

  return {
    ...state,
    activeRodada: {
      active: true,
      title: cleanTitle,
      startedAt: nowIso,
      distanceKm: 0,
      maxSpeedKmh: 0,
      checkedInPlaceIds: [],
      targetPlaceId: targetPlace?.id ?? null,
    },
  };
}

export interface RodadaGpsFix {
  lat: number;
  lng: number;
  accuracyM?: number | null;
  speedKmh?: number | null;
  timestampMs: number;
}

export function applyGpsFixToRodada(
  state: MotoPassportState,
  prevFix: RodadaGpsFix | null,
  nextFix: RodadaGpsFix,
  nowIso: string = new Date().toISOString()
): {
  nextState: MotoPassportState;
  deltaKm: number;
  newlyCheckedInPlaces: PassportPlace[];
} {
  if (!state.activeRodada?.active) {
    return { nextState: state, deltaKm: 0, newlyCheckedInPlaces: [] };
  }

  let deltaKm = 0;
  if (prevFix) {
    const elapsedMs = Math.max(0, nextFix.timestampMs - prevFix.timestampMs);
    deltaKm = calculateGpsSegmentKm(
      prevFix.lat,
      prevFix.lng,
      nextFix.lat,
      nextFix.lng,
      nextFix.accuracyM,
      elapsedMs
    );
  }

  const checkIn = evaluateGpsCheckIns(
    state.places,
    nextFix.lat,
    nextFix.lng,
    nextFix.accuracyM,
    nowIso,
    state.activeRodada.checkedInPlaceIds
  );

  const mergedCheckedIds = Array.from(
    new Set([...state.activeRodada.checkedInPlaceIds, ...checkIn.newlyVisitedIds])
  );
  const safeSpeed =
    typeof nextFix.speedKmh === 'number' && Number.isFinite(nextFix.speedKmh) && nextFix.speedKmh >= 0
      ? Math.round(nextFix.speedKmh)
      : 0;

  const nextDistanceKm =
    Math.round((state.activeRodada.distanceKm + deltaKm) * 100) / 100;

  const nextState: MotoPassportState = {
    ...state,
    places: checkIn.updatedPlaces,
    activeRodada: {
      ...state.activeRodada,
      distanceKm: nextDistanceKm,
      maxSpeedKmh: Math.max(state.activeRodada.maxSpeedKmh, safeSpeed),
      checkedInPlaceIds: mergedCheckedIds,
    },
  };

  return {
    nextState,
    deltaKm,
    newlyCheckedInPlaces: checkIn.newlyVisitedPlaces,
  };
}

export function finishRodadaSession(
  state: MotoPassportState,
  options: {
    nowIso?: string;
    vehicleLabel?: string;
    saveToHistory?: boolean;
  } = {}
): { nextState: MotoPassportState; completed: CompletedRodada | null } {
  const active = state.activeRodada;
  if (!active || !active.active) {
    return { nextState: state, completed: null };
  }

  const nowIso = options.nowIso ?? new Date().toISOString();
  const startMs = Date.parse(active.startedAt);
  const endMs = Date.parse(nowIso);
  const durationMinutes =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
      ? Math.max(1, Math.round((endMs - startMs) / 60_000))
      : 1;

  const distanceKm = Math.round(active.distanceKm * 10) / 10;
  const avgSpeedKmh =
    distanceKm > 0 && durationMinutes > 0
      ? Math.round((distanceKm / (durationMinutes / 60)) * 10) / 10
      : 0;

  const visitedPlaceNames = active.checkedInPlaceIds
    .map((id) => state.places.find((p) => p.id === id)?.name)
    .filter((name): name is string => Boolean(name));

  const save = options.saveToHistory !== false;
  const completed: CompletedRodada | null = save
    ? {
        id: generateLocalId('rod'),
        title: active.title,
        date: getTodayIsoDate(new Date(endMs || Date.now())),
        startedAt: active.startedAt,
        endedAt: nowIso,
        durationMinutes,
        distanceKm,
        avgSpeedKmh,
        visitedPlaceIds: [...active.checkedInPlaceIds],
        visitedPlaceNames,
        vehicleLabel: options.vehicleLabel,
      }
    : null;

  return {
    completed,
    nextState: {
      ...state,
      activeRodada: null,
      rodadasHistory: completed
        ? [completed, ...state.rodadasHistory].slice(0, 60)
        : state.rodadasHistory,
    },
  };
}

export interface AddCustomPlaceInput {
  name: string;
  region: string;
  category: PlaceCategory;
  difficulty: RideDifficulty;
  latitude: number;
  longitude: number;
  altitudeM?: number;
  checkInRadiusM?: number;
  description?: string;
}

export function addCustomPassportPlace(
  state: MotoPassportState,
  input: AddCustomPlaceInput
): MotoPassportState {
  const newPlace: PassportPlace = {
    id: generateLocalId('place'),
    name: input.name.trim(),
    region: input.region.trim() || 'Cundinamarca',
    category: input.category,
    altitudeM:
      typeof input.altitudeM === 'number' && Number.isFinite(input.altitudeM) && input.altitudeM > 0
        ? Math.round(input.altitudeM)
        : 2600,
    difficulty: input.difficulty,
    latitude: Number(input.latitude.toFixed(5)),
    longitude: Number(input.longitude.toFixed(5)),
    checkInRadiusM:
      typeof input.checkInRadiusM === 'number' &&
      Number.isFinite(input.checkInRadiusM) &&
      input.checkInRadiusM >= 150
        ? Math.min(3000, Math.round(input.checkInRadiusM))
        : 700,
    description: input.description?.trim() || 'Destino agregado por ti a tu Pasaporte Motero.',
    isCustom: true,
    visited: false,
    visitedAt: null,
    visitedByGps: false,
    visitCount: 0,
  };

  return {
    ...state,
    places: [newPlace, ...state.places],
  };
}

export function removePassportPlace(
  state: MotoPassportState,
  placeId: string
): MotoPassportState {
  return {
    ...state,
    places: state.places.filter((p) => p.id !== placeId || !p.isCustom),
  };
}

export function resetPlaceVisited(
  state: MotoPassportState,
  placeId: string
): MotoPassportState {
  return {
    ...state,
    places: state.places.map((p) =>
      p.id === placeId
        ? { ...p, visited: false, visitedAt: null, visitedByGps: false }
        : p
    ),
  };
}

export function toggleCommunityRideJoin(
  state: MotoPassportState,
  rideId: string
): MotoPassportState {
  return {
    ...state,
    communityRides: state.communityRides.map((ride) => {
      if (ride.id !== rideId) return ride;
      const nextJoined = !ride.joined;
      return {
        ...ride,
        joined: nextJoined,
        ridersCount: Math.max(1, ride.ridersCount + (nextJoined ? 1 : -1)),
      };
    }),
  };
}

export function createCommunityRide(
  state: MotoPassportState,
  input: {
    title: string;
    dateLabel: string;
    timeLabel: string;
    meetingPoint: string;
    destinationName: string;
    difficulty: RideDifficulty;
    notes?: string;
  }
): MotoPassportState {
  const newRide: CommunityRideEvent = {
    id: generateLocalId('ride'),
    title: input.title.trim(),
    organizer: state.riderName.trim() || 'Motero Troppa',
    dateLabel: input.dateLabel.trim() || 'Este fin de semana',
    timeLabel: input.timeLabel.trim() || '7:00 a. m.',
    meetingPoint: input.meetingPoint.trim(),
    destinationName: input.destinationName.trim(),
    difficulty: input.difficulty,
    ridersCount: 1,
    joined: true,
    isUserCreated: true,
    notes: input.notes?.trim() || undefined,
  };

  return {
    ...state,
    communityRides: [newRide, ...state.communityRides].slice(0, 30),
  };
}

export function deleteCommunityRide(
  state: MotoPassportState,
  rideId: string
): MotoPassportState {
  return {
    ...state,
    communityRides: state.communityRides.filter((r) => r.id !== rideId || !r.isUserCreated),
  };
}

export function toggleCommunityPostLike(
  state: MotoPassportState,
  postId: string
): MotoPassportState {
  return {
    ...state,
    communityFeed: state.communityFeed.map((post) => {
      if (post.id !== postId) return post;
      const nextLiked = !post.liked;
      return {
        ...post,
        liked: nextLiked,
        likes: Math.max(0, post.likes + (nextLiked ? 1 : -1)),
      };
    }),
  };
}

export function publishCommunityCheckIn(
  state: MotoPassportState,
  input: {
    placeName: string;
    note: string;
    km: number;
    bikeLabel: string;
  }
): MotoPassportState {
  const post: CommunityCheckInPost = {
    id: generateLocalId('post'),
    riderName: state.riderName.trim() || 'Motero Troppa',
    bikeLabel: input.bikeLabel.trim() || 'Motocicleta',
    placeName: input.placeName.trim(),
    timeLabel: 'Ahora',
    km: Math.max(0, Math.round(input.km * 10) / 10),
    note: input.note.trim(),
    likes: 1,
    liked: true,
  };
  return {
    ...state,
    communityFeed: [post, ...state.communityFeed].slice(0, 40),
  };
}

export function parseMotoPassportState(raw: unknown): MotoPassportState {
  const defaults = createDefaultMotoPassportState();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<MotoPassportState>;

  const validCategories = new Set<PlaceCategory>([
    'mirador',
    'curvas',
    'pueblo',
    'lago',
    'aventura',
  ]);
  const validDifficulties = new Set<RideDifficulty>(['Suave', 'Media', 'Exigente']);

  const parsedPlaces: PassportPlace[] = Array.isArray(obj.places)
    ? obj.places
        .filter(
          (p): p is PassportPlace =>
            Boolean(p) &&
            typeof p.id === 'string' &&
            typeof p.name === 'string' &&
            typeof p.latitude === 'number' &&
            Number.isFinite(p.latitude) &&
            typeof p.longitude === 'number' &&
            Number.isFinite(p.longitude)
        )
        .map((p) => ({
          ...p,
          region: typeof p.region === 'string' ? p.region : 'Cundinamarca',
          category: validCategories.has(p.category) ? p.category : 'mirador',
          altitudeM:
            typeof p.altitudeM === 'number' && Number.isFinite(p.altitudeM)
              ? Math.round(p.altitudeM)
              : 2600,
          difficulty: validDifficulties.has(p.difficulty) ? p.difficulty : 'Suave',
          checkInRadiusM:
            typeof p.checkInRadiusM === 'number' && Number.isFinite(p.checkInRadiusM)
              ? Math.max(150, Math.round(p.checkInRadiusM))
              : 750,
          description: typeof p.description === 'string' ? p.description : '',
          visited: Boolean(p.visited),
          visitedAt: typeof p.visitedAt === 'string' ? p.visitedAt : null,
          visitedByGps: Boolean(p.visitedByGps),
          visitCount:
            typeof p.visitCount === 'number' && Number.isFinite(p.visitCount) && p.visitCount >= 0
              ? Math.round(p.visitCount)
              : p.visited
                ? 1
                : 0,
        }))
    : defaults.places;

  // Ensure all default places are present even if catalog expands in future
  const existingIds = new Set(parsedPlaces.map((p) => p.id));
  const mergedPlaces = [
    ...parsedPlaces,
    ...defaults.places.filter((dp) => !existingIds.has(dp.id)),
  ];

  const activeRodada: ActiveRodadaState | null =
    obj.activeRodada &&
    typeof obj.activeRodada === 'object' &&
    obj.activeRodada.active === true &&
    typeof obj.activeRodada.startedAt === 'string'
      ? {
          active: true,
          title:
            typeof obj.activeRodada.title === 'string' && obj.activeRodada.title.trim()
              ? obj.activeRodada.title
              : 'Rodada GPS',
          startedAt: obj.activeRodada.startedAt,
          distanceKm:
            typeof obj.activeRodada.distanceKm === 'number' &&
            Number.isFinite(obj.activeRodada.distanceKm) &&
            obj.activeRodada.distanceKm >= 0
              ? Math.round(obj.activeRodada.distanceKm * 100) / 100
              : 0,
          maxSpeedKmh:
            typeof obj.activeRodada.maxSpeedKmh === 'number' &&
            Number.isFinite(obj.activeRodada.maxSpeedKmh)
              ? Math.max(0, Math.round(obj.activeRodada.maxSpeedKmh))
              : 0,
          checkedInPlaceIds: Array.isArray(obj.activeRodada.checkedInPlaceIds)
            ? obj.activeRodada.checkedInPlaceIds.filter((id): id is string => typeof id === 'string')
            : [],
          targetPlaceId:
            typeof obj.activeRodada.targetPlaceId === 'string'
              ? obj.activeRodada.targetPlaceId
              : null,
        }
      : null;

  const rodadasHistory: CompletedRodada[] = Array.isArray(obj.rodadasHistory)
    ? obj.rodadasHistory
        .filter(
          (r): r is CompletedRodada =>
            Boolean(r) &&
            typeof r.id === 'string' &&
            typeof r.title === 'string' &&
            typeof r.date === 'string' &&
            typeof r.distanceKm === 'number'
        )
        .slice(0, 60)
    : [];

  const communityRides: CommunityRideEvent[] =
    Array.isArray(obj.communityRides) && obj.communityRides.length > 0
      ? obj.communityRides.filter(
          (r): r is CommunityRideEvent =>
            Boolean(r) && typeof r.id === 'string' && typeof r.title === 'string'
        )
      : defaults.communityRides;

  const communityFeed: CommunityCheckInPost[] =
    Array.isArray(obj.communityFeed) && obj.communityFeed.length > 0
      ? obj.communityFeed.filter(
          (p): p is CommunityCheckInPost =>
            Boolean(p) && typeof p.id === 'string' && typeof p.placeName === 'string'
        )
      : defaults.communityFeed;

  const rawRiderName =
    typeof obj.riderName === 'string' ? obj.riderName.trim() : '';
  const migratedRiderName =
    !rawRiderName || rawRiderName.toLowerCase() === 'motero no me lavo'
      ? defaults.riderName
      : rawRiderName;

  return {
    riderName: migratedRiderName,
    riderClub:
      typeof obj.riderClub === 'string' && obj.riderClub.trim()
        ? obj.riderClub.trim()
        : defaults.riderClub,
    places: mergedPlaces,
    activeRodada,
    rodadasHistory,
    communityRides,
    communityFeed,
  };
}

export function loadMotoPassportState(): MotoPassportState {
  try {
    const raw = localStorage.getItem(PASSPORT_STORAGE_KEY);
    if (!raw) return createDefaultMotoPassportState();
    return parseMotoPassportState(JSON.parse(raw));
  } catch {
    return createDefaultMotoPassportState();
  }
}

export function saveMotoPassportState(state: MotoPassportState): void {
  try {
    localStorage.setItem(PASSPORT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors cleanly
  }
}
