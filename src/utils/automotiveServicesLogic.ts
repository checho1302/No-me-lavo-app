export type AutomotiveCategoryId =
  | 'all'
  | 'taller_mecanico'
  | 'montallantas'
  | 'lavadero'
  | 'combustible'
  | 'carga_electrica'
  | 'parqueadero'
  | 'cda'
  | 'peritaje'
  | 'concesionario'
  | 'repuestos'
  | 'grua'
  | 'asistencia_vial'
  | 'taller_especializado'
  | 'cambio_aceite';

export type SpecificAutomotiveCategoryId = Exclude<AutomotiveCategoryId, 'all'>;

export type PlacePriceLevel =
  | 'PRICE_LEVEL_FREE'
  | 'PRICE_LEVEL_INEXPENSIVE'
  | 'PRICE_LEVEL_MODERATE'
  | 'PRICE_LEVEL_EXPENSIVE'
  | 'PRICE_LEVEL_VERY_EXPENSIVE';

export type AutomotiveDataProvider = 'google_places' | 'openstreetmap';

export interface AutomotiveCategoryMeta {
  id: SpecificAutomotiveCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  accentHex: string;
  googleIncludedTypes: string[];
  googleTextQueryEs: string;
  osmFilters: string[];
}

export interface PlacePhotoAttribution {
  displayName: string;
  uri: string | null;
}

export interface PlacePhotoReference {
  /** Dynamic photo resource name from Places API (New) — never cached persistently per GMP ToS */
  name: string;
  widthPx: number | null;
  heightPx: number | null;
  authorAttributions: PlacePhotoAttribution[];
}

export interface AutomotivePlace {
  id: string;
  name: string;
  category: SpecificAutomotiveCategoryId;
  provider: AutomotiveDataProvider;
  providerLabel: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  formattedAddress: string | null;
  phone: string | null;
  internationalPhone: string | null;
  websiteUri: string | null;
  googleMapsUri: string | null;
  directionsUri: string | null;
  rating: number | null;
  userRatingCount: number | null;
  priceLevel: PlacePriceLevel | null;
  openNow: boolean | null;
  weekdayDescriptions: string[];
  rawOpeningHours: string | null;
  businessStatus: string | null;
  services: string[];
  photos: PlacePhotoReference[];
}

export interface AutomotiveFilterState {
  category: AutomotiveCategoryId;
  query: string;
  radiusKm: number;
  openNowOnly: boolean;
  minRating: number;
  priceLevel: PlacePriceLevel | 'all';
  sortBy: 'distance' | 'rating' | 'relevance';
}

export interface EmergencyNumberItem {
  id: string;
  number: string;
  telHref: string;
  title: string;
  entity: string;
  description: string;
  scope: 'nacional' | 'vial' | 'local';
  priority: 'critical' | 'high' | 'standard';
}

export interface InsurerRoadsideLine {
  insurer: string;
  shortCode: string;
  telHref: string;
  note: string;
}

export interface EmergencyGuideStep {
  title: string;
  detail: string;
}

export interface RoadEmergencyGuide {
  id: string;
  title: string;
  subtitle: string;
  urgency: 'critica' | 'alta' | 'preventiva';
  legalReference?: string;
  recommendedCategory?: SpecificAutomotiveCategoryId;
  steps: EmergencyGuideStep[];
  doNotDo: string[];
}

export interface ColombianServiceCity {
  code: string;
  label: string;
  department: string;
  latitude: number;
  longitude: number;
}

export const COLOMBIAN_SERVICE_CITIES: ColombianServiceCity[] = [
  { code: 'bogota', label: 'Bogotá D.C.', department: 'Cundinamarca', latitude: 4.6486, longitude: -74.0628 },
  { code: 'medellin', label: 'Medellín', department: 'Antioquia', latitude: 6.2442, longitude: -75.5812 },
  { code: 'cali', label: 'Cali', department: 'Valle del Cauca', latitude: 3.4516, longitude: -76.532 },
  { code: 'barranquilla', label: 'Barranquilla', department: 'Atlántico', latitude: 10.9685, longitude: -74.7813 },
  { code: 'bucaramanga', label: 'Bucaramanga', department: 'Santander', latitude: 7.1193, longitude: -73.1227 },
  { code: 'cartagena', label: 'Cartagena', department: 'Bolívar', latitude: 10.391, longitude: -75.4794 },
  { code: 'pereira', label: 'Pereira', department: 'Risaralda', latitude: 4.8133, longitude: -75.6961 },
  { code: 'manizales', label: 'Manizales', department: 'Caldas', latitude: 5.0703, longitude: -75.5138 },
];

export const AUTOMOTIVE_CATEGORIES: AutomotiveCategoryMeta[] = [
  {
    id: 'taller_mecanico',
    label: 'Talleres mecánicos',
    shortLabel: 'Talleres',
    description: 'Mecánica general, frenos, suspensión y diagnóstico.',
    accentHex: '#0284C7',
    googleIncludedTypes: ['car_repair'],
    googleTextQueryEs: 'taller mecánico automotriz',
    osmFilters: ['["shop"="car_repair"]', '["craft"="car_repair"]'],
  },
  {
    id: 'montallantas',
    label: 'Montallantas',
    shortLabel: 'Montallantas',
    description: 'Despinche, calibración, alineación y balanceo.',
    accentHex: '#EA580C',
    googleIncludedTypes: ['tire_shop'],
    googleTextQueryEs: 'montallantas serviteca alineación y balanceo',
    osmFilters: ['["shop"="tyres"]', '["service:vehicle:tyres"="yes"]'],
  },
  {
    id: 'lavadero',
    label: 'Lavaderos de carros',
    shortLabel: 'Lavaderos',
    description: 'Lavado general, polichado, detallado y motos.',
    accentHex: '#06B6D4',
    googleIncludedTypes: ['car_wash'],
    googleTextQueryEs: 'lavadero de carros y motos',
    osmFilters: ['["amenity"="car_wash"]'],
  },
  {
    id: 'combustible',
    label: 'Estaciones de combustible',
    shortLabel: 'Combustible',
    description: 'Gasolina corriente, extra, ACPM y gas natural vehicular.',
    accentHex: '#16A34A',
    googleIncludedTypes: ['gas_station'],
    googleTextQueryEs: 'estación de servicio gasolina',
    osmFilters: ['["amenity"="fuel"]'],
  },
  {
    id: 'carga_electrica',
    label: 'Estaciones de carga eléctrica',
    shortLabel: 'Carga EV',
    description: 'Electrolineras y puntos de carga para vehículos eléctricos.',
    accentHex: '#10B981',
    googleIncludedTypes: ['electric_vehicle_charging_station'],
    googleTextQueryEs: 'estación de carga vehículo eléctrico electrolinera',
    osmFilters: ['["amenity"="charging_station"]'],
  },
  {
    id: 'parqueadero',
    label: 'Parqueaderos',
    shortLabel: 'Parqueaderos',
    description: 'Parqueaderos públicos, cubiertos y por horas/mensualidad.',
    accentHex: '#4F46E5',
    googleIncludedTypes: ['parking'],
    googleTextQueryEs: 'parqueadero público carros y motos',
    osmFilters: ['["amenity"="parking"]["access"!="private"]'],
  },
  {
    id: 'cda',
    label: 'Centros de diagnóstico automotor',
    shortLabel: 'CDA',
    description: 'Revisión técnico-mecánica y de emisiones contaminantes.',
    accentHex: '#7C3AED',
    googleIncludedTypes: [],
    googleTextQueryEs: 'CDA centro de diagnóstico automotor revisión tecnomecánica',
    osmFilters: ['["amenity"="vehicle_inspection"]', '["shop"="car_repair"]["name"~"CDA|Diagnóstico|Tecnomec",i]'],
  },
  {
    id: 'peritaje',
    label: 'Centros de peritaje',
    shortLabel: 'Peritajes',
    description: 'Inspección vehicular precompra, avalúo y peritaje técnico.',
    accentHex: '#9333EA',
    googleIncludedTypes: [],
    googleTextQueryEs: 'centro de peritaje vehicular inspección precompra',
    osmFilters: ['["name"~"Peritaje|Automas|Colserauto|Sura Autos",i]'],
  },
  {
    id: 'concesionario',
    label: 'Concesionarios',
    shortLabel: 'Concesionarios',
    description: 'Venta de vehículos nuevos, usados y posventa oficial.',
    accentHex: '#2563EB',
    googleIncludedTypes: ['car_dealer'],
    googleTextQueryEs: 'concesionario de carros y motos',
    osmFilters: ['["shop"="car"]', '["shop"="motorcycle"]'],
  },
  {
    id: 'repuestos',
    label: 'Tiendas de repuestos',
    shortLabel: 'Repuestos',
    description: 'Autopartes, baterías, filtros, frenos y accesorios.',
    accentHex: '#D97706',
    googleIncludedTypes: ['auto_parts_store'],
    googleTextQueryEs: 'tienda de repuestos autopartes carros y motos',
    osmFilters: ['["shop"="car_parts"]', '["shop"="motorcycle_parts"]'],
  },
  {
    id: 'grua',
    label: 'Servicios de grúa',
    shortLabel: 'Grúas',
    description: 'Grúa cama baja, remolque urbano y rescate vehicular 24h.',
    accentHex: '#DC2626',
    googleIncludedTypes: [],
    googleTextQueryEs: 'servicio de grúa 24 horas remolque vehicular',
    osmFilters: ['["name"~"Grúa|Gruas|Remolque",i]'],
  },
  {
    id: 'asistencia_vial',
    label: 'Asistencia en carretera',
    shortLabel: 'Asistencia vial',
    description: 'Desvare en vía, paso de corriente, cerrajería y auxilio vial.',
    accentHex: '#E11D48',
    googleIncludedTypes: [],
    googleTextQueryEs: 'asistencia vial desvare en carretera carro taller',
    osmFilters: ['["name"~"Asistencia|Desvare|Carro Taller|Auxilio Vial",i]'],
  },
  {
    id: 'taller_especializado',
    label: 'Talleres especializados',
    shortLabel: 'Especializados',
    description: 'Electricidad automotriz, latonería, pintura, cajas y motos.',
    accentHex: '#0D9488',
    googleIncludedTypes: ['auto_repair_shop'],
    googleTextQueryEs: 'taller automotriz especializado electricidad latonería inyección',
    osmFilters: ['["shop"="motorcycle_repair"]', '["shop"="car_repair"]["service:vehicle:electrical"="yes"]'],
  },
  {
    id: 'cambio_aceite',
    label: 'Centros de cambio de aceite',
    shortLabel: 'Cambio de aceite',
    description: 'Lubricentros, cambio de aceite, filtros y fluidos.',
    accentHex: '#B45309',
    googleIncludedTypes: [],
    googleTextQueryEs: 'lubricentro cambio de aceite y filtros automotriz',
    osmFilters: ['["service:vehicle:oil_change"="yes"]', '["name"~"Lubricentro|Cambio de Aceite|Lubricantes",i]'],
  },
];

export const CATEGORY_BY_ID: Record<SpecificAutomotiveCategoryId, AutomotiveCategoryMeta> =
  AUTOMOTIVE_CATEGORIES.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<SpecificAutomotiveCategoryId, AutomotiveCategoryMeta>
  );

export const OFFICIAL_EMERGENCY_NUMBERS_CO: EmergencyNumberItem[] = [
  {
    id: 'linea-123',
    number: '123',
    telHref: 'tel:123',
    title: 'Línea Única de Emergencias',
    entity: 'Policía Nacional · Ambulancia · Bomberos · Tránsito',
    description: 'Atención inmediata 24/7 para accidentes con lesionados, incendios, hurtos y emergencias médicas en todo el país.',
    scope: 'nacional',
    priority: 'critical',
  },
  {
    id: 'ditra-767',
    number: '#767',
    telHref: 'tel:%23767',
    title: 'Policía de Tránsito y Carreteras',
    entity: 'Dirección de Tránsito y Transporte (DITRA) · INVÍAS',
    description: 'Reporte de siniestros en vías nacionales, cierres viales, derrumbes y solicitud de apoyo en carretera.',
    scope: 'vial',
    priority: 'critical',
  },
  {
    id: 'bomberos-119',
    number: '119',
    telHref: 'tel:119',
    title: 'Bomberos de Colombia',
    entity: 'Cuerpo Oficial de Bomberos',
    description: 'Incendios vehiculares, fuga o derrame de combustible, personas atrapadas o cortocircuitos en baterías.',
    scope: 'nacional',
    priority: 'high',
  },
  {
    id: 'cruz-roja-132',
    number: '132',
    telHref: 'tel:132',
    title: 'Cruz Roja Colombiana',
    entity: 'Socorro y Atención Prehospitalaria',
    description: 'Orientación de primeros auxilios y despacho de atención médica de emergencia.',
    scope: 'nacional',
    priority: 'high',
  },
  {
    id: 'defensa-civil-144',
    number: '144',
    telHref: 'tel:144',
    title: 'Defensa Civil Colombiana',
    entity: 'Gestión del Riesgo y Rescate',
    description: 'Apoyo ante emergencias climáticas, inundaciones en vías y deslizamientos.',
    scope: 'nacional',
    priority: 'standard',
  },
  {
    id: 'movilidad-195',
    number: '195',
    telHref: 'tel:195',
    title: 'Línea de Atención y Movilidad (Bogotá)',
    entity: 'Alcaldía de Bogotá · Secretaría Distrital de Movilidad',
    description: 'Información de trámites, patios, grúas oficiales y novedades de movilidad en Bogotá D.C.',
    scope: 'local',
    priority: 'standard',
  },
];

export const INSURER_ROADSIDE_LINES_CO: InsurerRoadsideLine[] = [
  { insurer: 'Seguros SURA', shortCode: '#888', telHref: 'tel:%23888', note: 'Asistencia vial según cobertura de póliza Todo Riesgo.' },
  { insurer: 'Seguros Bolívar', shortCode: '#322', telHref: 'tel:%23322', note: 'Grúa, carro taller y conductor elegido (si está activo).' },
  { insurer: 'Allianz Colombia', shortCode: '#265', telHref: 'tel:%23265', note: 'Asistencia en carretera y reporte de siniestros.' },
  { insurer: 'MAPFRE Colombia', shortCode: '#624', telHref: 'tel:%23624', note: 'Auxilio mecánico, grúa y orientación legal.' },
  { insurer: 'AXA Colpatria', shortCode: '#247', telHref: 'tel:%23247', note: 'Línea de asistencia automotriz 24/7.' },
  { insurer: 'Seguros del Estado', shortCode: '#388', telHref: 'tel:%23388', note: 'Asistencia vehicular para pólizas voluntarias vigentes.' },
  { insurer: 'La Equidad Seguros', shortCode: '#324', telHref: 'tel:%23324', note: 'Atención de siniestros y servicio de grúa.' },
  { insurer: 'SBS Seguros', shortCode: '#360', telHref: 'tel:%23360', note: 'Asistencia vial y orientación ante accidentes.' },
];

export const ROAD_EMERGENCY_GUIDES_CO: RoadEmergencyGuide[] = [
  {
    id: 'accidente-lesionados',
    title: 'Accidente de tránsito con personas lesionadas',
    subtitle: 'Protocolo PAS (Proteger, Avisar, Socorrer) y activación del SOAT',
    urgency: 'critica',
    legalReference: 'Código Nacional de Tránsito (Ley 769 de 2002) · Cobertura obligatoria SOAT',
    recommendedCategory: 'asistencia_vial',
    steps: [
      {
        title: '1. Protege la zona y enciende estacionarias',
        detail: 'Detén el vehículo en lugar seguro, enciende luces de parqueo, ponte chaleco reflectivo y ubica triángulos reflectivos (mínimo 30 m en ciudad, 50–100 m en carretera).',
      },
      {
        title: '2. Llama inmediatamente al 123 (o #767 en carretera)',
        detail: 'Informa ubicación exacta (dirección, kilómetro o punto de referencia), número de lesionados y si hay derrame de combustible o vehículos incendiados.',
      },
      {
        title: '3. No muevas a los heridos ni retires el casco',
        detail: 'Salvo peligro inminente de incendio o explosión, no traslades personas lesionadas ni retires el casco a un motociclista para evitar agravar lesiones cervicales.',
      },
      {
        title: '4. No muevas los vehículos si hay lesionados',
        detail: 'Espera a la autoridad de tránsito para el levantamiento del croquis (IPAT) y ten a la mano SOAT vigente, licencia de conducción y tarjeta de propiedad.',
      },
      {
        title: '5. Atención médica con cargo al SOAT',
        detail: 'Toda IPS (clínica u hospital público o privado) está obligada por ley a atender urgencias por accidente de tránsito presentando el SOAT o placa del vehículo.',
      },
    ],
    doNotDo: [
      'No abandones el lugar del accidente si hay heridos.',
      'No suministres agua, alimentos ni medicamentos a personas lesionadas.',
      'No firmes acuerdos bajo presión sin verificar tu estado físico.',
    ],
  },
  {
    id: 'choque-simple',
    title: 'Choque simple (solo daños materiales)',
    subtitle: 'Retiro obligatorio de vehículos tras registro probatorio',
    urgency: 'alta',
    legalReference: 'Ley 2251 de 2022 (Art. 16) — Choques simples en Colombia',
    recommendedCategory: 'taller_mecanico',
    steps: [
      {
        title: '1. Verifica que no haya lesionados',
        detail: 'Confirma que todos los ocupantes y peatones se encuentren bien. Si alguien manifiesta dolor o lesión, aplica el protocolo de accidente con heridos.',
      },
      {
        title: '2. Toma fotos y video rápido antes de mover los vehículos',
        detail: 'Registra planos generales (ubicación en la vía, señalización, marcas de frenado) y planos cerrados de los daños y las placas de todos los vehículos involucrados.',
      },
      {
        title: '3. Retira los vehículos de la calzada de inmediato',
        detail: 'Por la Ley 2251 de 2022, en choques solo latas debes despejar la vía tras tomar las pruebas; bloquear el tráfico puede generar comparendo.',
      },
      {
        title: '4. Intercambia datos y contacta tu aseguradora',
        detail: 'Anota nombre, cédula, teléfono, placa y aseguradora del otro conductor. Si tienes póliza Todo Riesgo, repórtalo por la línea de tu aseguradora.',
      },
      {
        title: '5. Conciliación o centro de conciliación autorizado',
        detail: 'Si no hay acuerdo inmediato ni seguro, acude a un centro de conciliación con las fotografías y videos tomados en el sitio.',
      },
    ],
    doNotDo: [
      'No bloquees el tráfico esperando agente de tránsito en un choque simple (ya no levantan croquis salvo negativa injustificada a retirar vehículos o sospecha de embriaguez).',
      'No discutas ni bloquees el paso a otros conductores.',
    ],
  },
  {
    id: 'varada-carretera',
    title: 'Varada mecánica en ciudad o carretera',
    subtitle: 'Señalización segura y solicitud de grúa o asistencia vial',
    urgency: 'alta',
    legalReference: 'Art. 30 Ley 769 de 2002 (Equipo de prevención y seguridad)',
    recommendedCategory: 'grua',
    steps: [
      {
        title: '1. Orilla el vehículo fuera de los carriles activos',
        detail: 'Activa luces estacionarias de inmediato, baja la velocidad suavemente y detente en la berma o bahía más segura posible.',
      },
      {
        title: '2. Señaliza con triángulos reflectivos y chaleco',
        detail: 'Coloca los dos triángulos reflectivos visibles en la parte trasera (y delantera en vías de doble sentido) antes de inspeccionar el vehículo.',
      },
      {
        title: '3. Protege a los ocupantes',
        detail: 'En autopistas o carreteras rápidas, todos los pasajeros deben descender por el costado opuesto al tráfico y ubicarse detrás de la baranda o en zona segura.',
      },
      {
        title: '4. Solicita grúa o asistencia vial verificada',
        detail: 'Si cuentas con póliza Todo Riesgo, llama primero al numeral de tu aseguradora (suele incluir grúa sin costo). En vías concesionadas o nacionales, marca #767 para grúa de la concesión.',
      },
    ],
    doNotDo: [
      'Nunca te ubiques detrás del vehículo dándole la espalda al tráfico.',
      'No aceptes remolques informales con cuerdas en vías rápidas.',
    ],
  },
  {
    id: 'llanta-o-bateria',
    title: 'Llanta pinchada o descarga de batería',
    subtitle: 'Cambio seguro en vía o ubicación de montallantas cercano',
    urgency: 'preventiva',
    recommendedCategory: 'montallantas',
    steps: [
      {
        title: '1. Estaciona en superficie plana y firme',
        detail: 'Evita usar el gato en pendientes, tierra blanda o sobre carriles de circulación. Activa freno de mano y deja el vehículo en primera o Parking (P).',
      },
      {
        title: '2. Coloca tacos y afloja tuercas antes de elevar',
        detail: 'Bloquea las ruedas contrarias con los tacos del kit de carretera, afloja media vuelta las tuercas con la llanta en el suelo y luego eleva el vehículo desde el punto de apoyo del chasis.',
      },
      {
        title: '3. Revisa presión y dirígete a un montallantas',
        detail: 'Si montaste llanta temporal de repuesto (tipo galleta), respeta el límite de velocidad indicado (usualmente máx. 80 km/h) y busca el montallantas más cercano en el mapa.',
      },
      {
        title: '4. Si es batería descargada (paso de corriente)',
        detail: 'Conecta primero positivo (+) a positivo (+), luego negativo (-) de la batería donante a una pieza metálica sin pintura (masa) del motor del vehículo varado.',
      },
    ],
    doNotDo: [
      'No te metas debajo de un vehículo sostenido únicamente por el gato.',
      'No inviertas polaridades al pasar corriente en vehículos con electrónica moderna o híbridos.',
    ],
  },
  {
    id: 'sobrecalentamiento-frenos',
    title: 'Sobrecalentamiento del motor o falla de frenos',
    subtitle: 'Maniobras de emergencia para detenerte sin daños ni quemaduras',
    urgency: 'critica',
    recommendedCategory: 'taller_especializado',
    steps: [
      {
        title: '1. Ante testigo de temperatura alta o vapor',
        detail: 'Apaga el aire acondicionado, oríllate en cuanto sea seguro y apaga el motor para evitar daños graves en empaque de culata.',
      },
      {
        title: '2. Espera mínimo 30–45 minutos antes de abrir el depósito',
        detail: 'El sistema de refrigeración trabaja bajo alta presión. Nunca destapes el radiador o vaso de expansión en caliente por riesgo de quemaduras severas.',
      },
      {
        title: '3. Ante pérdida de frenos en bajada',
        detail: 'Enciende estacionarias, reduce marchas progresivamente (freno de motor), bombea el pedal suavemente si está esponjoso y aplica el freno de mano de forma gradual (nunca de golpe a alta velocidad).',
      },
      {
        title: '4. Traslada el vehículo en grúa al taller',
        detail: 'No continúes conduciendo con fuga de refrigerante, testigo rojo de presión de aceite o pérdida de líquido de frenos.',
      },
    ],
    doNotDo: [
      'NUNCA abras la tapa del radiador ni eches agua fría sobre un motor recaliente.',
      'No apagues el switch por completo mientras ruedas a velocidad (puedes bloquear la dirección).',
    ],
  },
];

export function isValidAutomotiveCategory(value: unknown): value is AutomotiveCategoryId {
  if (value === 'all') return true;
  return typeof value === 'string' && value in CATEGORY_BY_ID;
}

export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Number((2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))).toFixed(2));
}

export function formatDistanceLabelEs(distanceKm: number): string {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return '—';
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  return `${distanceKm.toFixed(1).replace('.', ',')} km`;
}

export function formatPriceLevelEs(priceLevel: PlacePriceLevel | null): string | null {
  switch (priceLevel) {
    case 'PRICE_LEVEL_FREE':
      return 'Gratuito';
    case 'PRICE_LEVEL_INEXPENSIVE':
      return '$ · Económico';
    case 'PRICE_LEVEL_MODERATE':
      return '$$ · Moderado';
    case 'PRICE_LEVEL_EXPENSIVE':
      return '$$$ · Alto';
    case 'PRICE_LEVEL_VERY_EXPENSIVE':
      return '$$$$ · Premium';
    default:
      return null;
  }
}

export function sanitizeExternalHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizePhoneForTelHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[^+0-9#*]/g, '');
  if (cleaned.length < 3 || cleaned.length > 20) return null;
  return `tel:${cleaned.replace('#', '%23')}`;
}

export function buildGoogleMapsDirectionsUrl(place: {
  latitude: number;
  longitude: number;
  id?: string;
  directionsUri?: string | null;
}): string {
  const verified = sanitizeExternalHttpUrl(place.directionsUri);
  if (verified) return verified;
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('destination', `${place.latitude.toFixed(6)},${place.longitude.toFixed(6)}`);
  if (place.id && !place.id.startsWith('osm-')) {
    url.searchParams.set('destination_place_id', place.id);
  }
  return url.toString();
}

export function buildWazeNavigationUrl(place: { latitude: number; longitude: number }): string {
  const url = new URL('https://waze.com/ul');
  url.searchParams.set('ll', `${place.latitude.toFixed(6)},${place.longitude.toFixed(6)}`);
  url.searchParams.set('navigate', 'yes');
  return url.toString();
}

const PLACE_TYPE_LABELS_ES: Record<string, string> = {
  car_repair: 'Taller mecánico',
  auto_repair_shop: 'Mecánica y reparación',
  tire_shop: 'Montallantas y alineación',
  car_wash: 'Lavadero de vehículos',
  gas_station: 'Estación de combustible',
  electric_vehicle_charging_station: 'Carga eléctrica EV',
  parking: 'Parqueadero',
  car_dealer: 'Concesionario',
  auto_parts_store: 'Venta de repuestos',
  oil_change_service: 'Cambio de aceite',
  towing_service: 'Servicio de grúa',
  motorcycle_dealer: 'Concesionario de motos',
  motorcycle_repair: 'Taller de motos',
};

export function inferAutomotiveCategoryFromSignals(params: {
  requestedCategory?: AutomotiveCategoryId;
  primaryType?: string | null;
  types?: string[];
  name?: string;
}): SpecificAutomotiveCategoryId {
  if (params.requestedCategory && params.requestedCategory !== 'all') {
    return params.requestedCategory;
  }
  const lowerName = (params.name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const types = [params.primaryType ?? '', ...(params.types ?? [])].map((t) => t.toLowerCase());

  if (/\bcda\b|diagnostico automotor|tecnomecan/i.test(lowerName)) return 'cda';
  if (/peritaje|automas|colserauto/i.test(lowerName)) return 'peritaje';
  if (/grua|remolque/i.test(lowerName) || types.includes('towing_service')) return 'grua';
  if (/asistencia vial|desvare|carro taller|auxilio vial/i.test(lowerName)) return 'asistencia_vial';
  if (/lubricentro|cambio de aceite|lubricantes/i.test(lowerName)) return 'cambio_aceite';
  if (/montallantas|llantas|serviteca/i.test(lowerName) || types.includes('tire_shop')) {
    return 'montallantas';
  }
  if (types.includes('electric_vehicle_charging_station') || /electrolinera|carga electrica/i.test(lowerName)) {
    return 'carga_electrica';
  }
  if (types.includes('car_wash') || /lavadero|autolavado|car wash/i.test(lowerName)) return 'lavadero';
  if (types.includes('gas_station') || /terpel|primax|biomax|texaco|petrobras|estacion de servicio/i.test(lowerName)) {
    return 'combustible';
  }
  if (types.includes('parking') || /parqueadero|parking/i.test(lowerName)) return 'parqueadero';
  if (types.includes('car_dealer') || /concesionario/i.test(lowerName)) return 'concesionario';
  if (types.includes('auto_parts_store') || /repuestos|autopartes/i.test(lowerName)) return 'repuestos';
  if (/latoneria|pintura|electricidad automotriz|inyeccion|especializado|moto/i.test(lowerName)) {
    return 'taller_especializado';
  }
  return 'taller_mecanico';
}

export function extractRealServicesFromGooglePlace(raw: {
  primaryTypeDisplayName?: { text?: string };
  types?: string[];
  evChargeOptions?: {
    connectorCount?: number;
    connectorAggregation?: Array<{ type?: string; maxChargeRateKw?: number; count?: number }>;
  };
  fuelOptions?: {
    fuelPrices?: Array<{ type?: string }>;
  };
  parkingOptions?: Record<string, boolean | undefined>;
  paymentOptions?: Record<string, boolean | undefined>;
}): string[] {
  const out: string[] = [];
  const pushUnique = (label: string) => {
    const clean = label.trim();
    if (clean && !out.includes(clean)) out.push(clean);
  };

  if (raw.primaryTypeDisplayName?.text) {
    pushUnique(raw.primaryTypeDisplayName.text);
  }
  for (const t of raw.types ?? []) {
    const mapped = PLACE_TYPE_LABELS_ES[t];
    if (mapped) pushUnique(mapped);
  }
  if (raw.evChargeOptions?.connectorCount) {
    pushUnique(`${raw.evChargeOptions.connectorCount} conectores EV`);
  }
  if (raw.evChargeOptions?.connectorAggregation?.length) {
    for (const agg of raw.evChargeOptions.connectorAggregation.slice(0, 3)) {
      if (agg.maxChargeRateKw) {
        pushUnique(`Carga hasta ${Math.round(agg.maxChargeRateKw)} kW`);
      }
    }
  }
  if (raw.fuelOptions?.fuelPrices?.length) {
    pushUnique('Combustibles disponibles');
  }
  if (raw.parkingOptions?.freeParkingLot) pushUnique('Parqueadero gratuito');
  if (raw.parkingOptions?.paidParkingLot) pushUnique('Parqueadero pago');
  if (raw.parkingOptions?.valetParking) pushUnique('Valet parking');
  if (raw.paymentOptions?.acceptsCreditCards) pushUnique('Acepta tarjeta crédito');
  if (raw.paymentOptions?.acceptsDebitCards) pushUnique('Acepta tarjeta débito');

  return out.slice(0, 8);
}

export function normalizeGooglePlaceNew(
  raw: Record<string, unknown>,
  origin: { lat: number; lng: number },
  requestedCategory: AutomotiveCategoryId = 'all'
): AutomotivePlace | null {
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : null;
  const displayNameObj = raw.displayName as { text?: string } | undefined;
  const name = typeof displayNameObj?.text === 'string' ? displayNameObj.text.trim() : '';
  const location = raw.location as { latitude?: number; longitude?: number } | undefined;
  const lat = typeof location?.latitude === 'number' ? location.latitude : NaN;
  const lng = typeof location?.longitude === 'number' ? location.longitude : NaN;

  if (!id || !name || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  const primaryType = typeof raw.primaryType === 'string' ? raw.primaryType : null;
  const types = Array.isArray(raw.types)
    ? raw.types.filter((t): t is string => typeof t === 'string')
    : [];

  const category = inferAutomotiveCategoryFromSignals({
    requestedCategory,
    primaryType,
    types,
    name,
  });

  const currentOpening = raw.currentOpeningHours as
    | { openNow?: boolean; weekdayDescriptions?: string[] }
    | undefined;
  const regularOpening = raw.regularOpeningHours as
    | { openNow?: boolean; weekdayDescriptions?: string[] }
    | undefined;

  const openNow =
    typeof currentOpening?.openNow === 'boolean'
      ? currentOpening.openNow
      : typeof regularOpening?.openNow === 'boolean'
        ? regularOpening.openNow
        : null;

  const weekdayDescriptions = Array.isArray(currentOpening?.weekdayDescriptions)
    ? currentOpening.weekdayDescriptions.filter((s): s is string => typeof s === 'string')
    : Array.isArray(regularOpening?.weekdayDescriptions)
      ? regularOpening.weekdayDescriptions.filter((s): s is string => typeof s === 'string')
      : [];

  const googleMapsLinks = raw.googleMapsLinks as { directionsUri?: string; placeUri?: string } | undefined;

  const rawPhotos = Array.isArray(raw.photos) ? raw.photos : [];
  const photos: PlacePhotoReference[] = [];
  for (const ph of rawPhotos.slice(0, 4)) {
    if (!ph || typeof ph !== 'object') continue;
    const pObj = ph as {
      name?: unknown;
      widthPx?: unknown;
      heightPx?: unknown;
      authorAttributions?: Array<{ displayName?: unknown; uri?: unknown }>;
    };
    if (
      typeof pObj.name === 'string' &&
      /^places\/[A-Za-z0-9_-]{8,120}\/photos\/[A-Za-z0-9_-]{8,300}$/.test(pObj.name)
    ) {
      const attributions: PlacePhotoAttribution[] = Array.isArray(pObj.authorAttributions)
        ? pObj.authorAttributions
            .filter((a) => a && typeof a.displayName === 'string' && a.displayName.trim())
            .map((a) => ({
              displayName: String(a.displayName).trim(),
              uri: sanitizeExternalHttpUrl(a.uri),
            }))
        : [];
      photos.push({
        name: pObj.name,
        widthPx: typeof pObj.widthPx === 'number' ? pObj.widthPx : null,
        heightPx: typeof pObj.heightPx === 'number' ? pObj.heightPx : null,
        authorAttributions: attributions,
      });
    }
  }

  const validPriceLevels = new Set<PlacePriceLevel>([
    'PRICE_LEVEL_FREE',
    'PRICE_LEVEL_INEXPENSIVE',
    'PRICE_LEVEL_MODERATE',
    'PRICE_LEVEL_EXPENSIVE',
    'PRICE_LEVEL_VERY_EXPENSIVE',
  ]);
  const priceLevel =
    typeof raw.priceLevel === 'string' && validPriceLevels.has(raw.priceLevel as PlacePriceLevel)
      ? (raw.priceLevel as PlacePriceLevel)
      : null;

  const rating =
    typeof raw.rating === 'number' && Number.isFinite(raw.rating) && raw.rating >= 0 && raw.rating <= 5
      ? Number(raw.rating.toFixed(1))
      : null;
  const userRatingCount =
    typeof raw.userRatingCount === 'number' && Number.isFinite(raw.userRatingCount) && raw.userRatingCount >= 0
      ? Math.round(raw.userRatingCount)
      : null;

  return {
    id,
    name,
    category,
    provider: 'google_places',
    providerLabel: 'Google Maps Places',
    latitude: lat,
    longitude: lng,
    distanceKm: haversineKm(origin, { lat, lng }),
    formattedAddress:
      typeof raw.formattedAddress === 'string' && raw.formattedAddress.trim()
        ? raw.formattedAddress.trim()
        : typeof raw.shortFormattedAddress === 'string' && raw.shortFormattedAddress.trim()
          ? raw.shortFormattedAddress.trim()
          : null,
    phone:
      typeof raw.nationalPhoneNumber === 'string' && raw.nationalPhoneNumber.trim()
        ? raw.nationalPhoneNumber.trim()
        : typeof raw.internationalPhoneNumber === 'string' && raw.internationalPhoneNumber.trim()
          ? raw.internationalPhoneNumber.trim()
          : null,
    internationalPhone:
      typeof raw.internationalPhoneNumber === 'string' && raw.internationalPhoneNumber.trim()
        ? raw.internationalPhoneNumber.trim()
        : null,
    websiteUri: sanitizeExternalHttpUrl(raw.websiteUri),
    googleMapsUri: sanitizeExternalHttpUrl(raw.googleMapsUri ?? googleMapsLinks?.placeUri),
    directionsUri: sanitizeExternalHttpUrl(googleMapsLinks?.directionsUri),
    rating,
    userRatingCount,
    priceLevel,
    openNow,
    weekdayDescriptions,
    rawOpeningHours: null,
    businessStatus: typeof raw.businessStatus === 'string' ? raw.businessStatus : null,
    services: extractRealServicesFromGooglePlace({
      primaryTypeDisplayName: raw.primaryTypeDisplayName as { text?: string } | undefined,
      types,
      evChargeOptions: raw.evChargeOptions as Parameters<typeof extractRealServicesFromGooglePlace>[0]['evChargeOptions'],
      fuelOptions: raw.fuelOptions as Parameters<typeof extractRealServicesFromGooglePlace>[0]['fuelOptions'],
      parkingOptions: raw.parkingOptions as Record<string, boolean | undefined> | undefined,
      paymentOptions: raw.paymentOptions as Record<string, boolean | undefined> | undefined,
    }),
    photos,
  };
}

export function normalizeOsmOverpassElement(
  el: {
    type?: string;
    id?: number;
    lat?: number;
    lon?: number;
    center?: { lat?: number; lon?: number };
    tags?: Record<string, string>;
  },
  origin: { lat: number; lng: number },
  requestedCategory: AutomotiveCategoryId = 'all'
): AutomotivePlace | null {
  const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
  const lng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
  const tags = el.tags ?? {};
  const name = (tags.name || tags.brand || tags.operator || '').trim();

  if (!name || typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  const types: string[] = [];
  if (tags.amenity === 'fuel') types.push('gas_station');
  if (tags.amenity === 'car_wash') types.push('car_wash');
  if (tags.amenity === 'charging_station') types.push('electric_vehicle_charging_station');
  if (tags.amenity === 'parking') types.push('parking');
  if (tags.shop === 'tyres') types.push('tire_shop');
  if (tags.shop === 'car_repair' || tags.craft === 'car_repair') types.push('car_repair');
  if (tags.shop === 'car' || tags.shop === 'motorcycle') types.push('car_dealer');
  if (tags.shop === 'car_parts' || tags.shop === 'motorcycle_parts') types.push('auto_parts_store');

  const category = inferAutomotiveCategoryFromSignals({
    requestedCategory,
    types,
    name,
  });

  const addrParts = [
    tags['addr:street'],
    tags['addr:housenumber'] ? `#${tags['addr:housenumber']}` : null,
    tags['addr:suburb'] || tags['addr:neighbourhood'],
    tags['addr:city'],
  ].filter(Boolean);

  const services: string[] = [];
  if (tags.brand) services.push(tags.brand);
  if (tags['service:vehicle:oil_change'] === 'yes') services.push('Cambio de aceite');
  if (tags['service:vehicle:tyres'] === 'yes') services.push('Montallantas');
  if (tags['service:vehicle:electrical'] === 'yes') services.push('Electricidad automotriz');
  if (tags['service:vehicle:brakes'] === 'yes') services.push('Frenos');
  if (tags['fuel:octane_95'] === 'yes' || tags['fuel:gasoline'] === 'yes') services.push('Gasolina');
  if (tags['fuel:diesel'] === 'yes') services.push('ACPM / Diésel');
  if (tags['socket:type2']) services.push('Conector Tipo 2 EV');
  if (tags['socket:chademo']) services.push('Conector CHAdeMO');
  if (tags.covered === 'yes') services.push('Cubierto');
  if (tags.fee === 'yes') services.push('Tarifa por tiempo');
  if (tags.fee === 'no') services.push('Acceso gratuito');

  const rawHours = tags.opening_hours?.trim() || null;
  const openNow = rawHours === '24/7' ? true : null;

  return {
    id: `osm-${el.type ?? 'node'}-${el.id ?? Math.round(lat * 1e5)}`,
    name,
    category,
    provider: 'openstreetmap',
    providerLabel: 'OpenStreetMap (datos abiertos)',
    latitude: lat,
    longitude: lng,
    distanceKm: haversineKm(origin, { lat, lng }),
    formattedAddress: addrParts.length > 0 ? addrParts.join(' · ') : tags['addr:full'] || null,
    phone: tags.phone || tags['contact:phone'] || null,
    internationalPhone: tags.phone || tags['contact:phone'] || null,
    websiteUri: sanitizeExternalHttpUrl(tags.website || tags['contact:website']),
    googleMapsUri: null,
    directionsUri: null,
    // Never invent ratings or price levels for OSM entries
    rating: null,
    userRatingCount: null,
    priceLevel: null,
    openNow,
    weekdayDescriptions: rawHours ? [`Horario reportado (OSM): ${rawHours}`] : [],
    rawOpeningHours: rawHours,
    businessStatus: 'OPERATIONAL',
    services: services.length > 0 ? services.slice(0, 6) : [CATEGORY_BY_ID[category].label],
    photos: [],
  };
}

export function filterAndSortAutomotivePlaces(
  places: AutomotivePlace[],
  filters: AutomotiveFilterState
): AutomotivePlace[] {
  const normQuery = filters.query
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const filtered = places.filter((place) => {
    if (filters.category !== 'all' && place.category !== filters.category) {
      return false;
    }
    if (Number.isFinite(filters.radiusKm) && filters.radiusKm > 0 && place.distanceKm > filters.radiusKm) {
      return false;
    }
    if (filters.openNowOnly && place.openNow !== true) {
      return false;
    }
    if (filters.minRating > 0) {
      if (place.rating === null || place.rating < filters.minRating) {
        return false;
      }
    }
    if (filters.priceLevel !== 'all') {
      if (place.priceLevel !== filters.priceLevel) {
        return false;
      }
    }
    if (normQuery) {
      const haystack = [
        place.name,
        place.formattedAddress ?? '',
        CATEGORY_BY_ID[place.category].label,
        ...place.services,
      ]
        .join(' ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!haystack.includes(normQuery)) {
        return false;
      }
    }
    return true;
  });

  if (filters.sortBy === 'rating') {
    return [...filtered].sort((a, b) => {
      const ra = a.rating ?? -1;
      const rb = b.rating ?? -1;
      if (rb !== ra) return rb - ra;
      return a.distanceKm - b.distanceKm;
    });
  }
  if (filters.sortBy === 'distance') {
    return [...filtered].sort((a, b) => a.distanceKm - b.distanceKm);
  }
  return filtered;
}
