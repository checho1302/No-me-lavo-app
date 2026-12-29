import type { GarageVehicleRecord } from './garageLogic.ts';

export type CarImagesMediaType = 'any' | 'car' | 'moto';
export type CarImagesView =
  | 'side'
  | 'side-r'
  | 'front34'
  | 'front34-r'
  | 'front'
  | 'rear34'
  | 'rear34-r'
  | 'rear';
export type CarImagesStandardColor =
  | 'silver'
  | 'black'
  | 'grey'
  | 'blue'
  | 'red'
  | 'white';
export type CarImagesFormat = 'webp' | 'png' | 'jpg';

export interface CarImagesNormalizationInput {
  vehicleType?: 'carro' | 'moto' | string;
  brand?: string | null;
  line?: string | null;
  model?: string | null;
  year?: string | number | null;
  generation?: string | null;
  version?: string | null;
  trimLevel?: string | null;
  bodywork?: string | null;
  color?: string | null;
  vehicleClassLabel?: string | null;
  displacementCc?: string | number | null;
  powertrain?: string | null;
  engineSpec?: string | null;
  view?: CarImagesView;
  width?: number;
  format?: CarImagesFormat;
}

export interface CarImagesVehicleQuery {
  make: string;
  model: string;
  year: string;
  type: CarImagesMediaType;
  view: CarImagesView;
  color?: CarImagesStandardColor;
  width: number;
  format: CarImagesFormat;
  isMotorcycle: boolean;
  generation?: string;
  version?: string;
  trimLevel?: string;
  bodywork?: string;
  displacementCc?: string;
  engineSpec?: string;
  rawColor?: string;
}

export interface CarImagesSdkImgAttributes {
  'data-ci-make': string;
  'data-ci-model': string;
  'data-ci-year': string;
  'data-ci-type': CarImagesMediaType;
  'data-ci-view': CarImagesView;
  'data-ci-width': string;
  'data-ci-format': CarImagesFormat;
  'data-ci-color'?: CarImagesStandardColor;
}

export interface CarImagesNormalizedResult {
  eligible: boolean;
  reason?: string;
  query: CarImagesVehicleQuery | null;
  renderKey: string;
  sdkAttributes: CarImagesSdkImgAttributes | null;
  altText: string;
}

/**
 * Compact persisted reference stored on each vehicle document in Firestore
 * (and restored across sign-out / reinstall / device changes).
 * Never stores secrets or expiring signed tokens.
 */
export interface CarImagesPersistedRef {
  provider: 'carimages_api';
  make: string;
  model: string;
  year: string;
  type: CarImagesMediaType;
  view: CarImagesView;
  color?: CarImagesStandardColor;
  width: number;
  format: CarImagesFormat;
  renderKey: string;
  verifiedFound: boolean;
  verifiedAt: string;
  storagePath?: string;
}

/**
 * Compact persisted 3D reference stored on each vehicle document in Firestore
 * ONLY when 3D availability has been explicitly checked on demand.
 */
export interface Vehicle3DPersistedRef {
  provider: 'carimages_api_3d';
  make: string;
  model: string;
  year: string;
  available: boolean;
  checkedAt: string;
  defaultView?: string;
}

const GENERIC_MODEL_PLACEHOLDERS = new Set([
  'automovil',
  'automoviles',
  'carro',
  'vehiculo',
  'moto',
  'motocicleta',
  'camioneta',
  'campero',
  'suv',
  'sedan',
  'hatchback',
  'pickup',
  'sin dato',
  'sin datos',
  'no disponible',
  'pendiente',
  'n/a',
  'na',
  'none',
  'null',
  'otro',
  'otros',
  'desconocido',
]);

const BRAND_CANONICAL_MAP: Record<string, string> = {
  bmw: 'BMW',
  'bmw motorrad': 'BMW',
  'mercedes benz': 'Mercedes-Benz',
  'mercedes-benz': 'Mercedes-Benz',
  mercedes: 'Mercedes-Benz',
  renault: 'Renault',
  'renault sofasa': 'Renault',
  'renault-sofasa': 'Renault',
  chevrolet: 'Chevrolet',
  'chevrolet gm': 'Chevrolet',
  'gm colmotores': 'Chevrolet',
  mazda: 'Mazda',
  'mazda motor': 'Mazda',
  toyota: 'Toyota',
  kia: 'Kia',
  'kia motors': 'Kia',
  hyundai: 'Hyundai',
  nissan: 'Nissan',
  suzuki: 'Suzuki',
  'suzuki motor': 'Suzuki',
  honda: 'Honda',
  'honda motos': 'Honda',
  yamaha: 'Yamaha',
  'incolmotos yamaha': 'Yamaha',
  'yamaha motor': 'Yamaha',
  ford: 'Ford',
  volkswagen: 'Volkswagen',
  vw: 'Volkswagen',
  audi: 'Audi',
  jeep: 'Jeep',
  subaru: 'Subaru',
  peugeot: 'Peugeot',
  citroen: 'Citroen',
  volvo: 'Volvo',
  mini: 'Mini',
  byd: 'BYD',
  chery: 'Chery',
  changan: 'Changan',
  jac: 'JAC',
  fiat: 'Fiat',
  seat: 'SEAT',
  cupra: 'Cupra',
  mitsubishi: 'Mitsubishi',
  isuzu: 'Isuzu',
  mg: 'MG',
  porsche: 'Porsche',
  lexus: 'Lexus',
  'land rover': 'Land Rover',
  tesla: 'Tesla',
  akt: 'AKT',
  'akt motos': 'AKT',
  bajaj: 'Bajaj',
  'bajaj auto': 'Bajaj',
  'auteco bajaj': 'Bajaj',
  'uma bajaj': 'Bajaj',
  tvs: 'TVS',
  'tvs motor': 'TVS',
  'auteco tvs': 'TVS',
  ktm: 'KTM',
  'auteco ktm': 'KTM',
  kawasaki: 'Kawasaki',
  'auteco kawasaki': 'Kawasaki',
  ducati: 'Ducati',
  triumph: 'Triumph',
  'royal enfield': 'Royal Enfield',
  'harley davidson': 'Harley-Davidson',
  'harley-davidson': 'Harley-Davidson',
  hero: 'Hero',
  'hero motocorp': 'Hero',
  victory: 'Victory',
  'auteco victory': 'Victory',
  cfmoto: 'CFMoto',
  'cf moto': 'CFMoto',
  benelli: 'Benelli',
  husqvarna: 'Husqvarna',
  aprilia: 'Aprilia',
  vespa: 'Vespa',
  kymco: 'Kymco',
  sym: 'SYM',
  voge: 'Voge',
  zongshen: 'Zongshen',
  'moto guzzi': 'Moto Guzzi',
  indian: 'Indian',
};

const MOTO_ONLY_BRANDS = new Set([
  'AKT',
  'Bajaj',
  'TVS',
  'KTM',
  'Kawasaki',
  'Ducati',
  'Triumph',
  'Royal Enfield',
  'Harley-Davidson',
  'Hero',
  'Victory',
  'CFMoto',
  'Benelli',
  'Husqvarna',
  'Aprilia',
  'Vespa',
  'Kymco',
  'SYM',
  'Voge',
  'Moto Guzzi',
  'Indian',
]);

interface ModelNormalizationRule {
  make: string;
  pattern: RegExp;
  canonical: string;
  isMoto?: boolean;
}

/**
 * Exact commercial model canonicalization rules for RUNT / PlacApi / Verifik lines
 * covering the most common Colombian cars and motorcycles plus official provider examples.
 * Rules match exact commercial lines and NEVER broaden to a different model.
 */
const EXACT_MODEL_RULES: readonly ModelNormalizationRule[] = [
  // BMW Cars & Motorcycles
  { make: 'BMW', pattern: /\b(3\s*series|serie\s*3|31[68]i?|32[058]i?|33[05]i?|m340i?)\b/i, canonical: '3 Series', isMoto: false },
  { make: 'BMW', pattern: /\b(1\s*series|serie\s*1|11[68]i?|12[058]i?|m135i?)\b/i, canonical: '1 Series', isMoto: false },
  { make: 'BMW', pattern: /\b(2\s*series|serie\s*2|218i?|220i?|m235i?|m240i?)\b/i, canonical: '2 Series', isMoto: false },
  { make: 'BMW', pattern: /\b(4\s*series|serie\s*4|420i?|430i?|m440i?)\b/i, canonical: '4 Series', isMoto: false },
  { make: 'BMW', pattern: /\b(5\s*series|serie\s*5|520i?|530i?|540i?)\b/i, canonical: '5 Series', isMoto: false },
  { make: 'BMW', pattern: /\bg\s*-?\s*310\s*-?\s*gs\b/i, canonical: 'G 310 GS', isMoto: true },
  { make: 'BMW', pattern: /\bg\s*-?\s*310\s*-?\s*r\b/i, canonical: 'G 310 R', isMoto: true },
  { make: 'BMW', pattern: /\bf\s*-?\s*850\s*-?\s*gs\b/i, canonical: 'F 850 GS', isMoto: true },
  { make: 'BMW', pattern: /\bf\s*-?\s*750\s*-?\s*gs\b/i, canonical: 'F 750 GS', isMoto: true },
  { make: 'BMW', pattern: /\br\s*-?\s*1250\s*-?\s*gs\b/i, canonical: 'R 1250 GS', isMoto: true },
  { make: 'BMW', pattern: /\bs\s*-?\s*1000\s*-?\s*rr\b/i, canonical: 'S 1000 RR', isMoto: true },

  // Yamaha Motorcycles (exact separation: MT-03 != MT-07 != MT-09, FZ 2.0 != FZ 25)
  { make: 'Yamaha', pattern: /\bmt[\s-]*0?3\b/i, canonical: 'MT-03', isMoto: true },
  { make: 'Yamaha', pattern: /\bmt[\s-]*0?7\b/i, canonical: 'MT-07', isMoto: true },
  { make: 'Yamaha', pattern: /\bmt[\s-]*0?9\b/i, canonical: 'MT-09', isMoto: true },
  { make: 'Yamaha', pattern: /\bmt[\s-]*15\b/i, canonical: 'MT-15', isMoto: true },
  { make: 'Yamaha', pattern: /\bn\s*-?\s*max(\s*155|\s*connected)?\b/i, canonical: 'NMAX 155', isMoto: true },
  { make: 'Yamaha', pattern: /\bfz(?:\s*-?\s*s|\s*16)?[\s-]*(?:v?2\.0|version\s*2)\b/i, canonical: 'FZ 2.0', isMoto: true },
  { make: 'Yamaha', pattern: /\bfz[\s-]*25\b/i, canonical: 'FZ 25', isMoto: true },
  { make: 'Yamaha', pattern: /\bfz[\s-]*16\b/i, canonical: 'FZ 16', isMoto: true },
  { make: 'Yamaha', pattern: /\bxtz[\s-]*125\b/i, canonical: 'XTZ 125', isMoto: true },
  { make: 'Yamaha', pattern: /\bxtz[\s-]*150\b/i, canonical: 'XTZ 150', isMoto: true },
  { make: 'Yamaha', pattern: /\bxtz[\s-]*250\b/i, canonical: 'XTZ 250', isMoto: true },
  { make: 'Yamaha', pattern: /\byzf[\s-]*r3\b|\br3\b/i, canonical: 'YZF-R3', isMoto: true },
  { make: 'Yamaha', pattern: /\byzf[\s-]*r15\b|\br15\b/i, canonical: 'YZF-R15', isMoto: true },
  { make: 'Yamaha', pattern: /\bxmax\s*300\b/i, canonical: 'XMAX 300', isMoto: true },
  { make: 'Yamaha', pattern: /\btenere\s*700\b/i, canonical: 'Tenere 700', isMoto: true },

  // AKT Motorcycles
  { make: 'AKT', pattern: /\b(?:ak\s*-?\s*125\s*-?\s*)?nkd(?:\s*-?\s*125)?\b/i, canonical: 'NKD 125', isMoto: true },
  { make: 'AKT', pattern: /\b(?:ak\s*-?\s*125\s*-?\s*)?cr4(?:\s*-?\s*125)?\b/i, canonical: 'CR4 125', isMoto: true },
  { make: 'AKT', pattern: /\b(?:ak\s*-?\s*200\s*-?\s*)?tt(?:\s*ds|\s*rally)?\s*-?\s*200\b/i, canonical: 'TT 200', isMoto: true },
  { make: 'AKT', pattern: /\bttx\s*-?\s*200\b/i, canonical: 'TTX 200', isMoto: true },
  { make: 'AKT', pattern: /\bdynamic(?:\s*pro|\s*r)?\s*-?\s*125\b/i, canonical: 'Dynamic 125', isMoto: true },

  // Bajaj Motorcycles
  { make: 'Bajaj', pattern: /\b(?:pulsar\s*)?ns\s*-?\s*200\b/i, canonical: 'Pulsar NS 200', isMoto: true },
  { make: 'Bajaj', pattern: /\b(?:pulsar\s*)?ns\s*-?\s*160\b/i, canonical: 'Pulsar NS 160', isMoto: true },
  { make: 'Bajaj', pattern: /\b(?:pulsar\s*)?ns\s*-?\s*125\b/i, canonical: 'Pulsar NS 125', isMoto: true },
  { make: 'Bajaj', pattern: /\b(?:pulsar\s*)?n\s*-?\s*250\b/i, canonical: 'Pulsar N250', isMoto: true },
  { make: 'Bajaj', pattern: /\b(?:pulsar\s*)?rs\s*-?\s*200\b/i, canonical: 'Pulsar RS 200', isMoto: true },
  { make: 'Bajaj', pattern: /\bpulsar\s*180\b/i, canonical: 'Pulsar 180', isMoto: true },
  { make: 'Bajaj', pattern: /\bdominar\s*400\b/i, canonical: 'Dominar 400', isMoto: true },
  { make: 'Bajaj', pattern: /\bdominar\s*250\b/i, canonical: 'Dominar 250', isMoto: true },
  { make: 'Bajaj', pattern: /\bboxer\s*(?:ct\s*)?100\b/i, canonical: 'Boxer CT 100', isMoto: true },

  // Suzuki Motorcycles & Cars
  { make: 'Suzuki', pattern: /\bgn\s*-?\s*125[a-z]?\b/i, canonical: 'GN 125', isMoto: true },
  { make: 'Suzuki', pattern: /\bgixxer\s*(?:sf\s*)?250\b/i, canonical: 'Gixxer 250', isMoto: true },
  { make: 'Suzuki', pattern: /\bgixxer\s*(?:sf\s*)?150\b/i, canonical: 'Gixxer 150', isMoto: true },
  { make: 'Suzuki', pattern: /\bdr\s*-?\s*150\b/i, canonical: 'DR 150', isMoto: true },
  { make: 'Suzuki', pattern: /\bv[\s-]*strom\s*(?:sx\s*)?250\b/i, canonical: 'V-Strom 250', isMoto: true },
  { make: 'Suzuki', pattern: /\bv[\s-]*strom\s*650\b/i, canonical: 'V-Strom 650', isMoto: true },
  { make: 'Suzuki', pattern: /\bswift\b/i, canonical: 'Swift', isMoto: false },
  { make: 'Suzuki', pattern: /\bvitara\b/i, canonical: 'Vitara', isMoto: false },
  { make: 'Suzuki', pattern: /\bjimny\b/i, canonical: 'Jimny', isMoto: false },

  // Honda Motorcycles & Cars
  { make: 'Honda', pattern: /\bcb\s*-?\s*190\s*r\b/i, canonical: 'CB 190R', isMoto: true },
  { make: 'Honda', pattern: /\bcb\s*-?\s*125\s*f\b/i, canonical: 'CB 125F', isMoto: true },
  { make: 'Honda', pattern: /\bcb\s*-?\s*300\s*f\b/i, canonical: 'CB 300F', isMoto: true },
  { make: 'Honda', pattern: /\bcb\s*-?\s*500\s*x\b/i, canonical: 'CB 500X', isMoto: true },
  { make: 'Honda', pattern: /\bxr\s*-?\s*150\s*l?\b/i, canonical: 'XR 150L', isMoto: true },
  { make: 'Honda', pattern: /\bxr\s*-?\s*190\s*l?\b/i, canonical: 'XR 190L', isMoto: true },
  { make: 'Honda', pattern: /\bxre\s*-?\s*300\b/i, canonical: 'XRE 300', isMoto: true },
  { make: 'Honda', pattern: /\bpcx\s*-?\s*160\b/i, canonical: 'PCX 160', isMoto: true },
  { make: 'Honda', pattern: /\bcivic\b/i, canonical: 'Civic', isMoto: false },
  { make: 'Honda', pattern: /\bcr[\s-]*v\b/i, canonical: 'CR-V', isMoto: false },
  { make: 'Honda', pattern: /\bhr[\s-]*v\b/i, canonical: 'HR-V', isMoto: false },

  // TVS Motorcycles
  { make: 'TVS', pattern: /\braider\s*-?\s*125\b/i, canonical: 'Raider 125', isMoto: true },
  { make: 'TVS', pattern: /\bapache\s*(?:rtr\s*)?200(?:\s*4v)?\b/i, canonical: 'Apache RTR 200', isMoto: true },
  { make: 'TVS', pattern: /\bapache\s*(?:rtr\s*)?160(?:\s*4v)?\b/i, canonical: 'Apache RTR 160', isMoto: true },
  { make: 'TVS', pattern: /\bntorq\s*-?\s*125\b/i, canonical: 'Ntorq 125', isMoto: true },

  // KTM Motorcycles
  { make: 'KTM', pattern: /\b(?:200\s*duke|duke\s*-?\s*200)\b/i, canonical: 'Duke 200', isMoto: true },
  { make: 'KTM', pattern: /\b(?:250\s*duke|duke\s*-?\s*250)\b/i, canonical: 'Duke 250', isMoto: true },
  { make: 'KTM', pattern: /\b(?:390\s*duke|duke\s*-?\s*390)\b/i, canonical: 'Duke 390', isMoto: true },
  { make: 'KTM', pattern: /\b(?:390\s*adventure|adventure\s*390)\b/i, canonical: '390 Adventure', isMoto: true },

  // Renault Cars (Colombia top sellers)
  { make: 'Renault', pattern: /\bduster\s*oroch\b|\boroch\b/i, canonical: 'Oroch', isMoto: false },
  { make: 'Renault', pattern: /\bduster\b/i, canonical: 'Duster', isMoto: false },
  { make: 'Renault', pattern: /\bstepway\b/i, canonical: 'Stepway', isMoto: false },
  { make: 'Renault', pattern: /\bsandero\b/i, canonical: 'Sandero', isMoto: false },
  { make: 'Renault', pattern: /\blogan\b/i, canonical: 'Logan', isMoto: false },
  { make: 'Renault', pattern: /\bkwid\b/i, canonical: 'Kwid', isMoto: false },
  { make: 'Renault', pattern: /\bkoleos\b/i, canonical: 'Koleos', isMoto: false },
  { make: 'Renault', pattern: /\bcaptur\b/i, canonical: 'Captur', isMoto: false },
  { make: 'Renault', pattern: /\barkana\b/i, canonical: 'Arkana', isMoto: false },
  { make: 'Renault', pattern: /\bkardian\b/i, canonical: 'Kardian', isMoto: false },

  // Mazda Cars
  { make: 'Mazda', pattern: /\bcx[\s-]*30\b/i, canonical: 'CX-30', isMoto: false },
  { make: 'Mazda', pattern: /\bcx[\s-]*50\b/i, canonical: 'CX-50', isMoto: false },
  { make: 'Mazda', pattern: /\bcx[\s-]*5\b/i, canonical: 'CX-5', isMoto: false },
  { make: 'Mazda', pattern: /\bcx[\s-]*3\b/i, canonical: 'CX-3', isMoto: false },
  { make: 'Mazda', pattern: /\bcx[\s-]*9\b/i, canonical: 'CX-9', isMoto: false },
  { make: 'Mazda', pattern: /\b(?:mazda\s*)?3\b/i, canonical: 'Mazda 3', isMoto: false },
  { make: 'Mazda', pattern: /\b(?:mazda\s*)?2\b/i, canonical: 'Mazda 2', isMoto: false },

  // Chevrolet Cars
  { make: 'Chevrolet', pattern: /\bonix\b/i, canonical: 'Onix', isMoto: false },
  { make: 'Chevrolet', pattern: /\bspark\s*gt\b/i, canonical: 'Spark GT', isMoto: false },
  { make: 'Chevrolet', pattern: /\bspark\b/i, canonical: 'Spark', isMoto: false },
  { make: 'Chevrolet', pattern: /\btracker\b/i, canonical: 'Tracker', isMoto: false },
  { make: 'Chevrolet', pattern: /\bcaptiva\b/i, canonical: 'Captiva', isMoto: false },
  { make: 'Chevrolet', pattern: /\bsail\b/i, canonical: 'Sail', isMoto: false },
  { make: 'Chevrolet', pattern: /\bjoy\b/i, canonical: 'Joy', isMoto: false },
  { make: 'Chevrolet', pattern: /\bcolorado\b/i, canonical: 'Colorado', isMoto: false },

  // Toyota Cars
  { make: 'Toyota', pattern: /\bcorolla\s*cross\b/i, canonical: 'Corolla Cross', isMoto: false },
  { make: 'Toyota', pattern: /\bcorolla\b/i, canonical: 'Corolla', isMoto: false },
  { make: 'Toyota', pattern: /\bhilux\b/i, canonical: 'Hilux', isMoto: false },
  { make: 'Toyota', pattern: /\bfortuner\b/i, canonical: 'Fortuner', isMoto: false },
  { make: 'Toyota', pattern: /\b(?:land\s*cruiser\s*)?prado\b/i, canonical: 'Land Cruiser Prado', isMoto: false },
  { make: 'Toyota', pattern: /\brav[\s-]*4\b/i, canonical: 'RAV4', isMoto: false },
  { make: 'Toyota', pattern: /\byaris\s*cross\b/i, canonical: 'Yaris Cross', isMoto: false },
  { make: 'Toyota', pattern: /\byaris\b/i, canonical: 'Yaris', isMoto: false },

  // Kia Cars
  { make: 'Kia', pattern: /\bpicanto\b/i, canonical: 'Picanto', isMoto: false },
  { make: 'Kia', pattern: /\bsportage\b/i, canonical: 'Sportage', isMoto: false },
  { make: 'Kia', pattern: /\bseltos\b/i, canonical: 'Seltos', isMoto: false },
  { make: 'Kia', pattern: /\bstonic\b/i, canonical: 'Stonic', isMoto: false },
  { make: 'Kia', pattern: /\brio\b/i, canonical: 'Rio', isMoto: false },
  { make: 'Kia', pattern: /\bcerato\b/i, canonical: 'Cerato', isMoto: false },
  { make: 'Kia', pattern: /\bk3\b/i, canonical: 'K3', isMoto: false },

  // Nissan & VW & Hyundai
  { make: 'Nissan', pattern: /\bversa\b/i, canonical: 'Versa', isMoto: false },
  { make: 'Nissan', pattern: /\bkicks\b/i, canonical: 'Kicks', isMoto: false },
  { make: 'Nissan', pattern: /\bmarch\b/i, canonical: 'March', isMoto: false },
  { make: 'Nissan', pattern: /\bsentra\b/i, canonical: 'Sentra', isMoto: false },
  { make: 'Nissan', pattern: /\bfrontier\b|\bnp300\b/i, canonical: 'Frontier', isMoto: false },
  { make: 'Nissan', pattern: /\bx[\s-]*trail\b/i, canonical: 'X-Trail', isMoto: false },
  { make: 'Volkswagen', pattern: /\bt[\s-]*cross\b/i, canonical: 'T-Cross', isMoto: false },
  { make: 'Volkswagen', pattern: /\bnivus\b/i, canonical: 'Nivus', isMoto: false },
  { make: 'Volkswagen', pattern: /\bjetta\b/i, canonical: 'Jetta', isMoto: false },
  { make: 'Volkswagen', pattern: /\bpolo\b/i, canonical: 'Polo', isMoto: false },
  { make: 'Volkswagen', pattern: /\bvirtus\b/i, canonical: 'Virtus', isMoto: false },
  { make: 'Volkswagen', pattern: /\btaos\b/i, canonical: 'Taos', isMoto: false },
  { make: 'Volkswagen', pattern: /\btiguan\b/i, canonical: 'Tiguan', isMoto: false },
  { make: 'Hyundai', pattern: /\btucson\b/i, canonical: 'Tucson', isMoto: false },
  { make: 'Hyundai', pattern: /\bkona\b/i, canonical: 'Kona', isMoto: false },
  { make: 'Hyundai', pattern: /\bhb20\b/i, canonical: 'HB20', isMoto: false },
  { make: 'Hyundai', pattern: /\bgrand\s*i10\b|\bi10\b/i, canonical: 'i10', isMoto: false },
];

const RUNT_TRIM_NOISE_PATTERNS: readonly RegExp[] = [
  /\b(?:4x2|4x4|awd|fwd|rwd|2wd)\b/gi,
  /\b(?:aut(?:omatico|omatica)?|mec(?:anico|anica)?|mt|at|cvt|dct|dsg|tiptronic|tm|tp)\b/gi,
  /\b(?:[2345]p|[2345]\s*puertas?)\b/gi,
  /\b(?:hb|hatchback|sedan|wagon|station\s*wagon|suv|cabina\s*doble|doble\s*cabina)\b/gi,
  /\b(?:fi|abs|cbs|efi|euro\s*[23456]|e[23456]|inyeccion)\b/gi,
  /\b(?:gasolina|diesel|hibrido|hibrida|hybrid|electrico|electrica|gnv|flex)\b/gi,
  /\b(?:full\s*equipo|full|edition|special\s*edition|limited|edicion\s*especial)\b/gi,
  /\b(?:intens|zen|life|iconic|outsider|dynamique|expression|authentique)\b/gi,
  /\b(?:grand\s*touring|touring|prime|signature|carbon\s*edition)\b/gi,
  /\b(?:ltz|premier|activ|rs|ls|lt|se|sel|le|xle|xei|xli|seg|glx|gls|gl|sx|ex|lx)\b/gi,
  /\b(?:advance|exclusive|sense|emotion|vibrant|desire|zenith|comfortline|highline|trendline)\b/gi,
  /\b\d\.\d\s*[lt]?\b/gi,
];

function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function cleanText(raw: unknown, maxLen = 80): string {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function titleCaseToken(token: string): string {
  if (!token) return '';
  if (/^[A-Z0-9-]{2,5}$/.test(token) && /[0-9-]/.test(token)) {
    return token.toUpperCase();
  }
  if (/^(bmw|ktm|tvs|akt|byd|jac|mg|vw|gt|gx|rs|sv|cr|xr|cb|mt|fz|gn|ns|gs|rr|rv|xl|xs)$/i.test(token)) {
    return token.toUpperCase();
  }
  return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
}

export function normalizeCarImagesMake(rawBrand: unknown): string {
  const cleaned = cleanText(rawBrand, 60);
  if (!cleaned) return '';
  const key = stripAccents(cleaned)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!key || GENERIC_MODEL_PLACEHOLDERS.has(key)) return '';
  if (BRAND_CANONICAL_MAP[key]) {
    return BRAND_CANONICAL_MAP[key];
  }
  // Check prefix matches (e.g. "RENAULT S.A.", "YAMAHA MOTOR CO")
  for (const [alias, canonical] of Object.entries(BRAND_CANONICAL_MAP)) {
    if (key === alias || key.startsWith(`${alias} `)) {
      return canonical;
    }
  }
  return cleaned
    .split(/\s+/)
    .map(titleCaseToken)
    .join(' ')
    .slice(0, 48);
}

export function normalizeCarImagesYear(rawYear: unknown): string {
  const digits = cleanText(rawYear, 12).replace(/[^0-9]/g, '');
  if (digits.length !== 4) return '';
  const num = Number(digits);
  if (!Number.isFinite(num) || num < 1950 || num > 2035) return '';
  return digits;
}

export function mapRuntColorToCarImagesColor(
  rawColor: unknown
): CarImagesStandardColor | undefined {
  const cleaned = stripAccents(cleanText(rawColor, 48)).toLowerCase();
  if (!cleaned) return undefined;

  // Check silver before grey so "plata" / "plateado" resolves to 'silver'
  if (/\b(plata|platead[oa]|silver|aluminio|cromad[oa]|titanio\s*claro|champan)\b/.test(cleaned)) {
    return 'silver';
  }
  if (/\b(negro|negra|black|azabache|onice|ebano|nebulosa|obsidiana|carbon)\b/.test(cleaned)) {
    return 'black';
  }
  if (/\b(blanco|blanca|white|perla|nieve|marfil|glaciar|polar|alabastro)\b/.test(cleaned)) {
    return 'white';
  }
  if (/\b(gris|gray|grey|grafito|plomo|ceniza|humo|acero|antracita|titanio|gunmetal|maquina)\b/.test(cleaned)) {
    return 'grey';
  }
  if (/\b(azul|blue|celeste|marino|cobalto|turquesa|zafiro|indigo|petroleo|navy)\b/.test(cleaned)) {
    return 'blue';
  }
  if (/\b(rojo|roja|red|vinotinto|vino|burdeos|carmesi|escarlata|rubi|cereza|granate|bermellon)\b/.test(cleaned)) {
    return 'red';
  }

  // Unsupported CarImages standard hues (green, yellow, orange, brown, beige, purple):
  // omit data-ci-color so CarImages returns the model's authentic studio color instead of miscoloring.
  return undefined;
}

export function normalizeCarImagesModel(params: {
  make: string;
  line?: unknown;
  model?: unknown;
  displacementCc?: unknown;
}): { model: string; matchedRuleIsMoto?: boolean } {
  const make = params.make;
  const rawLine = cleanText(params.line, 80);
  const rawModel = cleanText(params.model, 80);

  // Pick best non-year commercial model string (RUNT stores commercial line in `line` and sometimes year in `model`)
  const candidates = [rawLine, rawModel].filter((c) => {
    if (!c) return false;
    if (/^\d{4}$/.test(c)) return false;
    const lowered = stripAccents(c).toLowerCase();
    return !GENERIC_MODEL_PLACEHOLDERS.has(lowered);
  });

  if (candidates.length === 0) {
    return { model: '' };
  }

  const combinedForMatch = stripAccents(candidates.join(' ')).replace(/\s+/g, ' ').trim();

  // 1. Check exact commercial line rules for this make first
  for (const rule of EXACT_MODEL_RULES) {
    if (rule.make.toLowerCase() === make.toLowerCase() && rule.pattern.test(combinedForMatch)) {
      return { model: rule.canonical, matchedRuleIsMoto: rule.isMoto };
    }
  }

  // 2. Clean the primary candidate by removing duplicate brand prefix and trailing RUNT noise
  let working = stripAccents(candidates[0]);
  const escapedMake = make.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  working = working.replace(new RegExp(`^${escapedMake}\\b[\\s-]*`, 'i'), '').trim();

  // Strip embedded year tokens like "2022" unless the model itself would vanish
  const withoutYears = working.replace(/\b(19[5-9]\d|20[0-3]\d)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (withoutYears.length >= 2) {
    working = withoutYears;
  }

  // Strip RUNT trim/transmission/emission noise while preserving core model name
  for (const noiseRe of RUNT_TRIM_NOISE_PATTERNS) {
    const stripped = working.replace(noiseRe, ' ').replace(/\s+/g, ' ').trim();
    if (stripped.length >= 2) {
      working = stripped;
    }
  }

  working = working.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!working || GENERIC_MODEL_PLACEHOLDERS.has(working.toLowerCase())) {
    return { model: '' };
  }

  // Avoid brand-only echo (e.g., line="YAMAHA" when make="Yamaha")
  if (working.toLowerCase() === make.toLowerCase()) {
    return { model: '' };
  }

  const formatted = working
    .split(/\s+/)
    .slice(0, 5)
    .map(titleCaseToken)
    .join(' ')
    .slice(0, 48);

  return { model: formatted };
}

/**
 * Normalizes RUNT / PlacApi / Verifik vehicle specs into exact CarImages API parameters.
 * Strictly blocks brand-only lookups (requires both make and commercial model/line).
 */
export function normalizeVehicleForCarImages(
  input: CarImagesNormalizationInput
): CarImagesNormalizedResult {
  const make = normalizeCarImagesMake(input.brand);
  if (!make || make.length < 2) {
    return {
      eligible: false,
      reason: 'missing_make',
      query: null,
      renderKey: '',
      sdkAttributes: null,
      altText: 'Vehículo',
    };
  }

  const { model, matchedRuleIsMoto } = normalizeCarImagesModel({
    make,
    line: input.line,
    model: input.model,
    displacementCc: input.displacementCc,
  });

  if (!model || model.length < 1) {
    return {
      eligible: false,
      reason: 'missing_model',
      query: null,
      renderKey: '',
      sdkAttributes: null,
      altText: make,
    };
  }

  const year = normalizeCarImagesYear(input.year);
  const rawType = stripAccents(cleanText(input.vehicleType, 20)).toLowerCase();
  const rawClass = stripAccents(cleanText(input.vehicleClassLabel, 40)).toLowerCase();
  const isMotorcycle =
    matchedRuleIsMoto === true ||
    rawType === 'moto' ||
    rawType === 'motocicleta' ||
    rawClass.includes('moto') ||
    rawClass.includes('scooter') ||
    MOTO_ONLY_BRANDS.has(make);

  // Per Troppa & CarImages official docs: always use data-ci-type="any" so both cars and
  // motorcycles resolve smoothly through the unified CarImages endpoint.
  const type: CarImagesMediaType = 'any';
  const view: CarImagesView = input.view ?? 'side';
  const width = Math.min(1200, Math.max(200, Math.round(input.width ?? 800)));
  const format: CarImagesFormat = input.format ?? 'webp';
  const mappedColor = isMotorcycle ? undefined : mapRuntColorToCarImagesColor(input.color);

  const extractedTrim =
    cleanText(input.trimLevel, 48) ||
    extractTrimLevelFromLine(cleanText(input.line || input.model, 80));
  const extractedEngine =
    cleanText(input.engineSpec, 48) ||
    extractEngineSpecFromLine(cleanText(input.line || input.model, 80), input.powertrain);
  const cleanedBodywork = cleanText(input.bodywork, 48);
  const cleanedDisplacement = normalizeDisplacementCc(input.displacementCc, cleanText(input.line || input.model, 80));

  const query: CarImagesVehicleQuery = {
    make,
    model,
    year,
    type,
    view,
    ...(mappedColor ? { color: mappedColor } : {}),
    width,
    format,
    isMotorcycle,
    ...(cleanText(input.generation, 48) ? { generation: cleanText(input.generation, 48) } : {}),
    ...(cleanText(input.version, 48) ? { version: cleanText(input.version, 48) } : {}),
    ...(extractedTrim ? { trimLevel: extractedTrim } : {}),
    ...(cleanedBodywork ? { bodywork: cleanedBodywork } : {}),
    ...(cleanedDisplacement ? { displacementCc: cleanedDisplacement } : {}),
    ...(extractedEngine ? { engineSpec: extractedEngine } : {}),
    ...(cleanText(input.color, 48) ? { rawColor: cleanText(input.color, 48) } : {}),
  };

  const renderKeyParts = [
    'ci_v1',
    make.toLowerCase(),
    model.toLowerCase(),
    year || 'any_year',
    type,
    view,
    mappedColor ?? 'original',
    String(width),
    format,
  ];
  const renderKey = renderKeyParts
    .join('|')
    .replace(/[^a-z0-9|_.-]/g, '_')
    .slice(0, 140);

  const sdkAttributes: CarImagesSdkImgAttributes = {
    'data-ci-make': make,
    'data-ci-model': model,
    'data-ci-year': year,
    'data-ci-type': type,
    'data-ci-view': view,
    'data-ci-width': String(width),
    'data-ci-format': format,
    ...(mappedColor ? { 'data-ci-color': mappedColor } : {}),
  };

  const altText = [make, model, year].filter(Boolean).join(' ');

  return {
    eligible: true,
    query,
    renderKey,
    sdkAttributes,
    altText,
  };
}

/**
 * Full 11-attribute canonical vehicle identity profile used across Troppa's image
 * resolution, background removal, and automatic validation services.
 */
export interface ExactVehicleIdentityProfile {
  vehicleClass: string;
  vehicleType: 'carro' | 'moto';
  brand: string;
  line: string;
  year: string;
  generation: string;
  version: string;
  trimLevel: string;
  bodywork: string;
  color: string;
  mappedStandardColor?: CarImagesStandardColor;
  displacementCc: number | null;
  engineSpec: string;
  isCompleteEnoughForLookup: boolean;
  missingCoreFields: string[];
}

export interface VehicleIdentityComparisonResult {
  compatible: boolean;
  brandMatch: boolean;
  lineMatch: boolean;
  yearMatch: boolean | 'unverified';
  generationMatch: boolean | 'unverified';
  versionMatch: boolean | 'unverified';
  trimMatch: boolean | 'unverified';
  colorMatch: boolean | 'unverified';
  vehicleTypeMatch: boolean;
  displacementMatch: boolean | 'unverified';
  bodyworkMatch: boolean | 'unverified';
  engineMatch: boolean | 'unverified';
  exactVersionConfirmed: boolean;
  requiresUserConfirmation: boolean;
  mismatchReasons: string[];
  unverifiedAttributes: string[];
}

export function extractTrimLevelFromLine(rawLine: string, explicitTrim?: string | null): string {
  const explicit = cleanText(explicitTrim, 48);
  if (explicit) return explicit;
  const text = cleanText(rawLine, 80);
  if (!text) return '';
  const match = text.match(
    /\b(grand\s+touring(?:\s+lx)?|touring|signature|carbon\s+edition|prime|premier|limited|platinum|titanium|exclusive|luxury|intens|zen|life|iconic|outsider|dynamique|highline|comfortline|trendline|sportline|x-?line|gt-?line|ltz|premier|activ|rs|se|sel|xle|xse|xei|seg|glx|gls|abs\s*fi|fi\s*abs|abs|cbs|connected|pro|max|plus)\b/i
  );
  return match ? match[0].replace(/\s+/g, ' ').trim().slice(0, 48) : '';
}

export function extractEngineSpecFromLine(
  rawLine: string,
  powertrain?: string | null,
  explicitEngine?: string | null
): string {
  const explicit = cleanText(explicitEngine, 48);
  if (explicit) return explicit;
  const text = cleanText(rawLine, 80);
  const parts: string[] = [];
  const motorMatch = text.match(
    /\b(\d\.\d\s*(?:t|turbo|tsi|tfsi|gdi|skyactiv(?:-g|-x)?|mhev|hev|phev|vti|dci|tdi|crdi|l)?|skyactiv(?:-g|-x)?|ecoboost|e-?tech|e-?power|turbo|mhev|phev|hybrid|hibrid[oa]|electric[oa]|ev|fi|efi)\b/i
  );
  if (motorMatch) {
    parts.push(motorMatch[0].replace(/\s+/g, ' ').trim());
  }
  const pt = cleanText(powertrain, 24).toLowerCase();
  if ((pt === 'hibrido' || pt === 'electrico') && !parts.some((p) => /hibrid|hybrid|electr|ev/i.test(p))) {
    parts.push(pt === 'electrico' ? 'Eléctrico' : 'Híbrido');
  }
  return parts.join(' ').trim().slice(0, 48);
}

export function normalizeDisplacementCc(rawCc?: unknown, rawLine?: string): string {
  const directDigits = cleanText(rawCc, 16).replace(/[^0-9]/g, '');
  if (directDigits) {
    const n = Number(directDigits);
    if (Number.isFinite(n) && n >= 49 && n <= 8000) {
      return String(Math.round(n));
    }
  }
  if (rawLine) {
    // Only extract explicit motorcycle-style displacement tokens like "200 CC", "NS 200", "160", "125"
    const explicitCc = rawLine.match(/\b(\d{2,4})\s*cc\b/i);
    if (explicitCc) {
      const n = Number(explicitCc[1]);
      if (Number.isFinite(n) && n >= 49 && n <= 8000) return String(n);
    }
    const motoCodeCc = rawLine.match(
      /\b(?:ns|rs|nkd|cr4|tt|ttx|xtz|xre|xr|cb|dr|gn|fz|gixxer|raider|apache|duke|dominar|pulsar|nmax|xmax|pcx|mt|v-?strom|tenere|g|f|r|s)[\s-]*0?(\d{2,4})\b/i
    );
    if (motoCodeCc) {
      const n = Number(motoCodeCc[1]);
      if (Number.isFinite(n) && n >= 100 && n <= 1600) return String(n);
    }
  }
  return '';
}

function normalizeBodyworkFamily(rawBodywork: string, vehicleType: 'carro' | 'moto'): string {
  const norm = stripAccents(cleanText(rawBodywork, 48)).toLowerCase();
  if (!norm) return '';
  if (vehicleType === 'moto') {
    if (/\b(scooter|automatica|ciclomotor|moped)\b/.test(norm)) return 'moto_scooter';
    if (/\b(enduro|adventure|trail|doble\s*proposito|touring)\b/.test(norm)) return 'moto_adventure';
    if (/\b(sport|deportiva|superbike|carenada)\b/.test(norm)) return 'moto_sport';
    if (/\b(naked|street|urbana|trabajo|motocicleta)\b/.test(norm)) return 'moto_naked';
    return norm;
  }
  if (/\b(pickup|pick-up|camioneta\s*estacas|doble\s*cabina|plat[oó]n)\b/.test(norm)) return 'pickup';
  if (/\b(suv|campero|crossover|wagon|station\s*wagon|camioneta)\b/.test(norm)) return 'suv';
  if (/\b(hatchback|hatch|5\s*puertas|compacto)\b/.test(norm)) return 'hatchback';
  if (/\b(sedan|coupe|berlin)\b/.test(norm)) return 'sedan';
  return norm;
}

export function extractVehicleIdentityProfile(
  input: CarImagesNormalizationInput
): ExactVehicleIdentityProfile {
  const normalized = normalizeVehicleForCarImages(input);
  const brand = normalized.query?.make ?? normalizeCarImagesMake(input.brand);
  const line = normalized.query?.model ?? '';
  const year = normalizeCarImagesYear(input.year);
  const isMoto =
    normalized.query?.isMotorcycle ??
    (stripAccents(cleanText(input.vehicleType, 20)).toLowerCase() === 'moto' ||
      stripAccents(cleanText(input.vehicleClassLabel, 40)).toLowerCase().includes('moto'));
  const vehicleType: 'carro' | 'moto' = isMoto ? 'moto' : 'carro';
  const rawLineText = cleanText(input.line || input.model, 80);
  const trimLevel = extractTrimLevelFromLine(rawLineText, input.trimLevel);
  const version = cleanText(input.version, 48) || trimLevel;
  const generation = cleanText(input.generation, 48);
  const bodywork = cleanText(input.bodywork, 48);
  const color = cleanText(input.color, 48);
  const mappedStandardColor = mapRuntColorToCarImagesColor(color);
  const displacementStr = normalizeDisplacementCc(input.displacementCc, rawLineText);
  const displacementCc = displacementStr ? Number(displacementStr) : null;
  const engineSpec = extractEngineSpecFromLine(rawLineText, input.powertrain, input.engineSpec);
  const vehicleClass =
    cleanText(input.vehicleClassLabel, 48) || (vehicleType === 'moto' ? 'Motocicleta' : 'Automóvil');

  const missingCoreFields: string[] = [];
  if (!brand) missingCoreFields.push('brand');
  if (!line) missingCoreFields.push('line');
  if (!year) missingCoreFields.push('year');

  return {
    vehicleClass,
    vehicleType,
    brand,
    line,
    year,
    generation,
    version,
    trimLevel,
    bodywork,
    color,
    mappedStandardColor,
    displacementCc,
    engineSpec,
    isCompleteEnoughForLookup: Boolean(brand && line),
    missingCoreFields,
  };
}

function normalizeComparableToken(val: string): string {
  return stripAccents(cleanText(val, 64))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Strictly compares an expected registered vehicle against a candidate image/catalog record.
 * Enforces anti-confusion rules:
 * - Blocks brand-only or category-only matches.
 * - Blocks cross-model substitution (Mazda CX-30 != CX-5 != Mazda 3; Pulsar NS 200 != NS 160 != RS 200).
 * - Blocks cross-generation substitution when generation is known.
 * - Blocks motorcycle displacement mismatch (200cc != 160cc).
 * - Flags `requiresUserConfirmation: true` whenever version/trim/generation/color cannot be definitively proven.
 */
export function areVehicleIdentitiesCompatible(
  expectedInput: CarImagesNormalizationInput | ExactVehicleIdentityProfile,
  candidateInput: CarImagesNormalizationInput | ExactVehicleIdentityProfile,
  options?: {
    providerIgnoresMotoColor?: boolean;
    yearTolerance?: number;
  }
): VehicleIdentityComparisonResult {
  const expected: ExactVehicleIdentityProfile =
    'isCompleteEnoughForLookup' in expectedInput
      ? expectedInput
      : extractVehicleIdentityProfile(expectedInput);
  const candidate: ExactVehicleIdentityProfile =
    'isCompleteEnoughForLookup' in candidateInput
      ? candidateInput
      : extractVehicleIdentityProfile(candidateInput);

  const mismatchReasons: string[] = [];
  const unverifiedAttributes: string[] = [];

  if (!expected.brand || !expected.line) {
    mismatchReasons.push('El vehículo esperado no tiene marca y línea comercial exactas.');
  }
  if (!candidate.brand || !candidate.line) {
    mismatchReasons.push('El candidato no especifica marca y línea comercial exactas (búsqueda genérica bloqueada).');
  }

  const vehicleTypeMatch = expected.vehicleType === candidate.vehicleType;
  if (!vehicleTypeMatch) {
    mismatchReasons.push(
      `Tipo de vehículo incompatible: esperado ${expected.vehicleType}, recibido ${candidate.vehicleType}.`
    );
  }

  const brandMatch =
    Boolean(expected.brand && candidate.brand) &&
    normalizeComparableToken(expected.brand) === normalizeComparableToken(candidate.brand);
  if (!brandMatch) {
    mismatchReasons.push(
      `Marca incompatible: esperada ${expected.brand || 'sin dato'}, recibida ${candidate.brand || 'sin dato'}.`
    );
  }

  // Exact commercial line match: NEVER allow CX-30 vs CX-5, Mazda 3 vs CX-30, Pulsar NS 200 vs NS 160 / RS 200
  const expLineNorm = normalizeComparableToken(expected.line);
  const candLineNorm = normalizeComparableToken(candidate.line);
  const lineMatch = Boolean(expLineNorm && candLineNorm && expLineNorm === candLineNorm);
  if (!lineMatch) {
    mismatchReasons.push(
      `Línea comercial incompatible: esperada "${expected.line || 'sin dato'}", recibida "${candidate.line || 'sin dato'}".`
    );
  }

  // Motorcycle displacement guard (critical for Pulsar NS 200 vs NS 160, Duke 200 vs 250, XTZ 125 vs 150)
  let displacementMatch: boolean | 'unverified' = 'unverified';
  if (expected.vehicleType === 'moto') {
    if (expected.displacementCc !== null && candidate.displacementCc !== null) {
      const diff = Math.abs(expected.displacementCc - candidate.displacementCc);
      displacementMatch = diff <= 12; // allows 199cc vs 200cc nominal RUNT difference
      if (!displacementMatch) {
        mismatchReasons.push(
          `Cilindraje incompatible para motocicleta: esperado ${expected.displacementCc} cc, recibido ${candidate.displacementCc} cc.`
        );
      }
    } else if (expected.displacementCc !== null) {
      unverifiedAttributes.push('displacementCc');
    }
  } else if (expected.displacementCc !== null && candidate.displacementCc !== null) {
    displacementMatch = Math.abs(expected.displacementCc - candidate.displacementCc) <= 150;
  }

  // Year & Generation guard
  let yearMatch: boolean | 'unverified' = 'unverified';
  const yearTol = options?.yearTolerance ?? 0;
  if (expected.year && candidate.year) {
    const diff = Math.abs(Number(expected.year) - Number(candidate.year));
    yearMatch = diff <= yearTol;
    if (!yearMatch) {
      mismatchReasons.push(
        `Año del modelo incompatible: esperado ${expected.year}, recibido ${candidate.year}.`
      );
    }
  } else if (expected.year) {
    unverifiedAttributes.push('year');
  }

  let generationMatch: boolean | 'unverified' = 'unverified';
  if (expected.generation && candidate.generation) {
    const expGen = normalizeComparableToken(expected.generation);
    const candGen = normalizeComparableToken(candidate.generation);
    generationMatch = expGen === candGen || expGen.includes(candGen) || candGen.includes(expGen);
    if (!generationMatch) {
      mismatchReasons.push(
        `Generación incompatible: esperada "${expected.generation}", recibida "${candidate.generation}".`
      );
    }
  } else if (expected.generation) {
    unverifiedAttributes.push('generation');
  }

  // Bodywork family check (only reject clear conflicts like SUV vs Sedan or Scooter vs Naked)
  let bodyworkMatch: boolean | 'unverified' = 'unverified';
  const expBody = normalizeBodyworkFamily(expected.bodywork, expected.vehicleType);
  const candBody = normalizeBodyworkFamily(candidate.bodywork, candidate.vehicleType);
  if (expBody && candBody) {
    bodyworkMatch = expBody === candBody;
    if (!bodyworkMatch) {
      mismatchReasons.push(
        `Carrocería incompatible: esperada "${expected.bodywork}", recibida "${candidate.bodywork}".`
      );
    }
  } else if (expBody) {
    unverifiedAttributes.push('bodywork');
  }

  // Version & Trim Level checks (do not auto-reject when provider omits trim, but mark unverified so user confirmation is requested)
  let versionMatch: boolean | 'unverified' = 'unverified';
  if (expected.version && candidate.version) {
    const expVer = normalizeComparableToken(expected.version);
    const candVer = normalizeComparableToken(candidate.version);
    versionMatch = expVer === candVer || expVer.includes(candVer) || candVer.includes(expVer);
    if (!versionMatch) {
      mismatchReasons.push(
        `Versión incompatible: esperada "${expected.version}", recibida "${candidate.version}".`
      );
    }
  } else if (expected.version) {
    unverifiedAttributes.push('version');
  }

  let trimMatch: boolean | 'unverified' = 'unverified';
  if (expected.trimLevel && candidate.trimLevel) {
    const expTrim = normalizeComparableToken(expected.trimLevel);
    const candTrim = normalizeComparableToken(candidate.trimLevel);
    trimMatch = expTrim === candTrim || expTrim.includes(candTrim) || candTrim.includes(expTrim);
    if (!trimMatch) {
      mismatchReasons.push(
        `Nivel de equipamiento incompatible: esperado "${expected.trimLevel}", recibido "${candidate.trimLevel}".`
      );
    }
  } else if (expected.trimLevel) {
    unverifiedAttributes.push('trimLevel');
  }

  // Engine / Motorization check
  let engineMatch: boolean | 'unverified' = 'unverified';
  if (expected.engineSpec && candidate.engineSpec) {
    const expEng = normalizeComparableToken(expected.engineSpec);
    const candEng = normalizeComparableToken(candidate.engineSpec);
    engineMatch = expEng === candEng || expEng.includes(candEng) || candEng.includes(expEng);
    if (!engineMatch) {
      mismatchReasons.push(
        `Motorización incompatible: esperada "${expected.engineSpec}", recibida "${candidate.engineSpec}".`
      );
    }
  } else if (expected.engineSpec) {
    unverifiedAttributes.push('engineSpec');
  }

  // Color check (honoring CarImages API motorcycle color limitation without faking a match)
  let colorMatch: boolean | 'unverified' = 'unverified';
  if (expected.color) {
    if (options?.providerIgnoresMotoColor && expected.vehicleType === 'moto') {
      colorMatch = 'unverified';
      unverifiedAttributes.push('color');
    } else if (candidate.color || candidate.mappedStandardColor) {
      const expStd = expected.mappedStandardColor;
      const candStd = candidate.mappedStandardColor ?? mapRuntColorToCarImagesColor(candidate.color);
      if (expStd && candStd) {
        colorMatch = expStd === candStd;
      } else {
        const expCol = normalizeComparableToken(expected.color);
        const candCol = normalizeComparableToken(candidate.color);
        colorMatch = Boolean(expCol && candCol && (expCol.includes(candCol) || candCol.includes(expCol)));
      }
      if (!colorMatch) {
        mismatchReasons.push(
          `Color incompatible: esperado "${expected.color}", recibido "${candidate.color || candStd || 'otro'}".`
        );
      }
    } else {
      unverifiedAttributes.push('color');
    }
  }

  const compatible =
    mismatchReasons.length === 0 &&
    vehicleTypeMatch &&
    brandMatch &&
    lineMatch &&
    displacementMatch !== false &&
    generationMatch !== false &&
    yearMatch !== false;

  const exactVersionConfirmed =
    compatible &&
    yearMatch !== 'unverified' &&
    generationMatch !== 'unverified' &&
    versionMatch !== 'unverified' &&
    trimMatch !== 'unverified' &&
    colorMatch !== 'unverified';

  const requiresUserConfirmation =
    !compatible ||
    unverifiedAttributes.includes('version') ||
    unverifiedAttributes.includes('trimLevel') ||
    unverifiedAttributes.includes('generation') ||
    unverifiedAttributes.includes('color');

  return {
    compatible,
    brandMatch,
    lineMatch,
    yearMatch,
    generationMatch,
    versionMatch,
    trimMatch,
    colorMatch,
    vehicleTypeMatch,
    displacementMatch,
    bodyworkMatch,
    engineMatch,
    exactVersionConfirmed,
    requiresUserConfirmation,
    mismatchReasons,
    unverifiedAttributes,
  };
}

export function normalizeGarageVehicleForCarImages(
  vehicle: GarageVehicleRecord
): CarImagesNormalizedResult {
  return normalizeVehicleForCarImages({
    vehicleType: vehicle.profile.vehicle.type,
    brand: vehicle.profile.vehicle.brand,
    line: vehicle.meta.line,
    model: vehicle.profile.vehicle.model,
    year: vehicle.profile.vehicle.year,
    generation: vehicle.meta.generation,
    version: vehicle.meta.version,
    trimLevel: vehicle.meta.trimLevel,
    bodywork: vehicle.meta.bodywork,
    color: vehicle.meta.color,
    vehicleClassLabel: vehicle.meta.vehicleClassLabel,
    displacementCc: vehicle.profile.vehicle.displacementCc,
    powertrain: vehicle.meta.powertrain,
    engineSpec: vehicle.meta.engineSpec,
  });
}

const VALID_CARIMAGES_TYPES = new Set<CarImagesMediaType>(['any', 'car', 'moto']);
const VALID_CARIMAGES_VIEWS = new Set<CarImagesView>([
  'side',
  'side-r',
  'front34',
  'front34-r',
  'front',
  'rear34',
  'rear34-r',
  'rear',
]);
const VALID_CARIMAGES_COLORS = new Set<CarImagesStandardColor>([
  'silver',
  'black',
  'grey',
  'blue',
  'red',
  'white',
]);
const VALID_CARIMAGES_FORMATS = new Set<CarImagesFormat>(['webp', 'png', 'jpg']);

export function sanitizeCarImagesPersistedRef(raw: unknown): CarImagesPersistedRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const make = cleanText(obj.make, 48);
  const model = cleanText(obj.model, 48);
  if (!make || !model) return null;
  const year = normalizeCarImagesYear(obj.year);
  const type: CarImagesMediaType =
    typeof obj.type === 'string' && VALID_CARIMAGES_TYPES.has(obj.type as CarImagesMediaType)
      ? (obj.type as CarImagesMediaType)
      : 'any';
  const view: CarImagesView =
    typeof obj.view === 'string' && VALID_CARIMAGES_VIEWS.has(obj.view as CarImagesView)
      ? (obj.view as CarImagesView)
      : 'side';
  const color =
    typeof obj.color === 'string' && VALID_CARIMAGES_COLORS.has(obj.color as CarImagesStandardColor)
      ? (obj.color as CarImagesStandardColor)
      : undefined;
  const format: CarImagesFormat =
    typeof obj.format === 'string' && VALID_CARIMAGES_FORMATS.has(obj.format as CarImagesFormat)
      ? (obj.format as CarImagesFormat)
      : 'webp';
  const widthRaw =
    typeof obj.width === 'number' && Number.isFinite(obj.width) ? Math.round(obj.width) : 800;
  const width = Math.min(1200, Math.max(200, widthRaw));
  const renderKey = cleanText(obj.renderKey, 140);
  const verifiedAt = cleanText(obj.verifiedAt, 40) || new Date().toISOString();
  const storagePathRaw = cleanText(obj.storagePath, 320);

  return {
    provider: 'carimages_api',
    make,
    model,
    year,
    type,
    view,
    ...(color ? { color } : {}),
    width,
    format,
    renderKey: renderKey || `ci_v1|${make.toLowerCase()}|${model.toLowerCase()}|${year || 'any_year'}`,
    verifiedFound: obj.verifiedFound === true,
    verifiedAt,
    ...(storagePathRaw && !storagePathRaw.includes('..') ? { storagePath: storagePathRaw } : {}),
  };
}

export function sanitizeVehicle3DPersistedRef(raw: unknown): Vehicle3DPersistedRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const make = cleanText(obj.make, 48);
  const model = cleanText(obj.model, 48);
  if (!make || !model) return null;
  const year = normalizeCarImagesYear(obj.year);
  const checkedAt = cleanText(obj.checkedAt, 40) || new Date().toISOString();
  const defaultView = cleanText(obj.defaultView, 24);
  return {
    provider: 'carimages_api_3d',
    make,
    model,
    year,
    available: obj.available === true,
    checkedAt,
    ...(defaultView ? { defaultView } : {}),
  };
}

export interface BenchmarkVehicleSpec {
  label: string;
  input: CarImagesNormalizationInput;
  expectedMake: string;
  expectedModel: string;
  expectedYear: string;
  isMotorcycle: boolean;
}

/**
 * Official provider example + representative Colombian fleet vehicles for automated validation.
 */
export const CARIMAGES_REFERENCE_BENCHMARK_VEHICLES: readonly BenchmarkVehicleSpec[] = [
  {
    label: 'BMW 3 Series 2022 (Ejemplo oficial CarImages API)',
    input: {
      vehicleType: 'carro',
      brand: 'BMW',
      line: '3 Series',
      model: '320i',
      year: '2022',
      color: 'Gris Mineral',
    },
    expectedMake: 'BMW',
    expectedModel: '3 Series',
    expectedYear: '2022',
    isMotorcycle: false,
  },
  {
    label: 'Renault Duster 2023 (Colombia)',
    input: {
      vehicleType: 'carro',
      brand: 'RENAULT-SOFASA',
      line: 'DUSTER INTENS 1.3T 4X2 AUT',
      model: '2023',
      year: '2023',
      color: 'Blanco Glacial',
    },
    expectedMake: 'Renault',
    expectedModel: 'Duster',
    expectedYear: '2023',
    isMotorcycle: false,
  },
  {
    label: 'Mazda 3 2021 (Colombia)',
    input: {
      vehicleType: 'carro',
      brand: 'MAZDA',
      line: 'MAZDA 3 GRAND TOURING 2.0 AT',
      model: '3',
      year: '2021',
      color: 'Rojo Diamante',
    },
    expectedMake: 'Mazda',
    expectedModel: 'Mazda 3',
    expectedYear: '2021',
    isMotorcycle: false,
  },
  {
    label: 'Chevrolet Onix 2022 (Colombia)',
    input: {
      vehicleType: 'carro',
      brand: 'CHEVROLET',
      line: 'ONIX TURBO RS HB 5P MT',
      model: 'ONIX',
      year: '2022',
      color: 'Negro Metalizado',
    },
    expectedMake: 'Chevrolet',
    expectedModel: 'Onix',
    expectedYear: '2022',
    isMotorcycle: false,
  },
];

/**
 * Exact 10 Colombian motorcycles specified for CarImages API coverage testing.
 */
export const COLOMBIAN_MOTORCYCLE_COVERAGE_BENCHMARK: readonly BenchmarkVehicleSpec[] = [
  {
    label: 'AKT NKD 125',
    input: { vehicleType: 'moto', brand: 'AKT MOTOS', line: 'AK 125 NKD E3', year: '2023', color: 'Negro Mate' },
    expectedMake: 'AKT',
    expectedModel: 'NKD 125',
    expectedYear: '2023',
    isMotorcycle: true,
  },
  {
    label: 'Bajaj Pulsar NS 200',
    input: { vehicleType: 'moto', brand: 'AUTECO BAJAJ', line: 'PULSAR NS 200 FI ABS', year: '2023', color: 'Gris Grafito' },
    expectedMake: 'Bajaj',
    expectedModel: 'Pulsar NS 200',
    expectedYear: '2023',
    isMotorcycle: true,
  },
  {
    label: 'Yamaha MT-03',
    input: { vehicleType: 'moto', brand: 'INCOLMOTOS YAMAHA', line: 'MT 03 ABS', year: '2024', color: 'Azul Racing' },
    expectedMake: 'Yamaha',
    expectedModel: 'MT-03',
    expectedYear: '2024',
    isMotorcycle: true,
  },
  {
    label: 'Yamaha NMAX 155',
    input: { vehicleType: 'moto', brand: 'YAMAHA', line: 'NMAX CONNECTED 155 ABS', year: '2024', color: 'Negro' },
    expectedMake: 'Yamaha',
    expectedModel: 'NMAX 155',
    expectedYear: '2024',
    isMotorcycle: true,
  },
  {
    label: 'Yamaha FZ 2.0',
    input: { vehicleType: 'moto', brand: 'YAMAHA', line: 'FZ16 2.0 FI', year: '2022', color: 'Azul' },
    expectedMake: 'Yamaha',
    expectedModel: 'FZ 2.0',
    expectedYear: '2022',
    isMotorcycle: true,
  },
  {
    label: 'Suzuki GN 125',
    input: { vehicleType: 'moto', brand: 'SUZUKI MOTOR', line: 'GN125H EURO 3', year: '2023', color: 'Rojo' },
    expectedMake: 'Suzuki',
    expectedModel: 'GN 125',
    expectedYear: '2023',
    isMotorcycle: true,
  },
  {
    label: 'Honda CB 190R',
    input: { vehicleType: 'moto', brand: 'HONDA', line: 'CB190R FI', year: '2023', color: 'Rojo' },
    expectedMake: 'Honda',
    expectedModel: 'CB 190R',
    expectedYear: '2023',
    isMotorcycle: true,
  },
  {
    label: 'TVS Raider 125',
    input: { vehicleType: 'moto', brand: 'AUTECO TVS', line: 'RAIDER 125 FI', year: '2024', color: 'Amarillo' },
    expectedMake: 'TVS',
    expectedModel: 'Raider 125',
    expectedYear: '2024',
    isMotorcycle: true,
  },
  {
    label: 'KTM Duke 200',
    input: { vehicleType: 'moto', brand: 'AUTECO KTM', line: '200 DUKE NG ABS', year: '2023', color: 'Naranja' },
    expectedMake: 'KTM',
    expectedModel: 'Duke 200',
    expectedYear: '2023',
    isMotorcycle: true,
  },
  {
    label: 'BMW G 310 GS',
    input: { vehicleType: 'moto', brand: 'BMW MOTORRAD', line: 'G310GS ABS', year: '2023', color: 'Blanco Polar' },
    expectedMake: 'BMW',
    expectedModel: 'G 310 GS',
    expectedYear: '2023',
    isMotorcycle: true,
  },
];
