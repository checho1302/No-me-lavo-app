import type { VehicleType } from './vehicleLogic.ts';
import { COLOMBIAN_EXTENDED_VEHICLES } from './colombianCatalogExtended.ts';

export type VehicleCatalogCategoryId =
  | 'automovil'
  | 'motocicleta'
  | 'camioneta'
  | 'suv'
  | 'pickup'
  | 'electrico'
  | 'hibrido'
  | 'camion'
  | 'bus'
  | 'comercial';

export interface VehicleCatalogCategoryOption {
  id: VehicleCatalogCategoryId;
  label: string;
  vehicleType: VehicleType;
  defaultPowertrain: 'combustion' | 'hibrido' | 'electrico';
  defaultBodywork: string;
}

export interface VehicleCatalogGeneration {
  id: string;
  label: string;
  startYear: number;
  endYear: number;
}

export interface VehicleCatalogVersion {
  name: string;
  startYear?: number;
  endYear?: number;
  generationIds?: string[];
  engineSpec?: string;
  displacementCc?: string;
  batteryCapacityKwh?: string;
  transmissions?: string[];
  fuelTypes: string[];
  bodywork: string;
}

export interface VehicleCatalogModelEntry {
  id: string;
  categoryIds: VehicleCatalogCategoryId[];
  vehicleType: VehicleType;
  brand: string;
  line: string;
  aliases?: string[];
  startYear: number;
  endYear: number;
  generations: VehicleCatalogGeneration[];
  versions: VehicleCatalogVersion[];
  displacementsCc: string[];
  fuelTypes: string[];
  defaultBodywork: string;
  colors?: string[];
}

export const COLOMBIAN_VEHICLE_CATEGORIES: readonly VehicleCatalogCategoryOption[] = [
  {
    id: 'automovil',
    label: 'Automóvil',
    vehicleType: 'carro',
    defaultPowertrain: 'combustion',
    defaultBodywork: 'Sedán',
  },
  {
    id: 'motocicleta',
    label: 'Motocicleta',
    vehicleType: 'moto',
    defaultPowertrain: 'combustion',
    defaultBodywork: 'Naked',
  },
  {
    id: 'camioneta',
    label: 'Camioneta',
    vehicleType: 'carro',
    defaultPowertrain: 'combustion',
    defaultBodywork: 'Camioneta',
  },
  {
    id: 'suv',
    label: 'SUV',
    vehicleType: 'carro',
    defaultPowertrain: 'combustion',
    defaultBodywork: 'SUV',
  },
  {
    id: 'pickup',
    label: 'Pickup',
    vehicleType: 'carro',
    defaultPowertrain: 'combustion',
    defaultBodywork: 'Pickup Doble Cabina',
  },
  {
    id: 'electrico',
    label: 'Vehículo eléctrico',
    vehicleType: 'carro',
    defaultPowertrain: 'electrico',
    defaultBodywork: 'Eléctrico',
  },
  {
    id: 'hibrido',
    label: 'Vehículo híbrido',
    vehicleType: 'carro',
    defaultPowertrain: 'hibrido',
    defaultBodywork: 'Híbrido',
  },
  {
    id: 'camion',
    label: 'Camión',
    vehicleType: 'carro',
    defaultPowertrain: 'combustion',
    defaultBodywork: 'Camión / Furgón',
  },
  {
    id: 'bus',
    label: 'Bus',
    vehicleType: 'carro',
    defaultPowertrain: 'combustion',
    defaultBodywork: 'Bus / Busetón',
  },
  {
    id: 'comercial',
    label: 'Vehículo comercial',
    vehicleType: 'carro',
    defaultPowertrain: 'combustion',
    defaultBodywork: 'Van / Furgoneta',
  },
] as const;

export const COLOMBIAN_STANDARD_COLORS: readonly string[] = [
  'Blanco',
  'Blanco Perla',
  'Negro',
  'Negro Mate',
  'Plata',
  'Gris',
  'Gris Oscuro',
  'Gris Máquina',
  'Rojo',
  'Rojo Alma',
  'Vinotinto',
  'Azul',
  'Azul Marino',
  'Azul Celeste',
  'Verde',
  'Verde Lima',
  'Verde Oliva',
  'Amarillo',
  'Naranja',
  'Beige / Champaña',
  'Café / Bronce',
] as const;

export const COLOMBIAN_STANDARD_FUEL_TYPES: readonly string[] = [
  'Gasolina',
  'Diésel',
  'Híbrido',
  'Eléctrico',
  'Gasolina / Gas (GNV)',
] as const;

export const COLOMBIAN_STANDARD_TRANSMISSIONS_CAR: readonly string[] = [
  'Mecánica 5 vel.',
  'Mecánica 6 vel.',
  'Automática 6 vel.',
  'Automática 8 vel.',
  'CVT',
  'e-CVT',
  'DSG / Doble embrague',
  'Automática 1 vel. (Directa EV)',
] as const;

export const COLOMBIAN_STANDARD_TRANSMISSIONS_MOTO: readonly string[] = [
  'Mecánica 5 vel.',
  'Mecánica 6 vel.',
  'Automática CVT',
  'Semiautomática 4 vel.',
  'Automática directa EV',
] as const;

export const COLOMBIAN_STANDARD_BODYWORKS_CAR: readonly string[] = [
  'Sedán',
  'Hatchback',
  'SUV',
  'SUV Compacto',
  'Camioneta',
  'Pickup Doble Cabina',
  'Pickup Cabina Sencilla',
  'Coupé',
  'Station Wagon',
  'Van / Furgoneta',
  'Camión / Furgón',
  'Bus / Busetón',
] as const;

export const COLOMBIAN_STANDARD_BODYWORKS_MOTO: readonly string[] = [
  'Naked',
  'Urbana',
  'Deportiva',
  'Doble Propósito / Enduro',
  'Adventure / Touring',
  'Scooter',
  'Scooter Eléctrico',
  'Cruiser / Custom',
  'Semiautomática / Moped',
] as const;

/**
 * Curated, real catalog of vehicles commercialized in Colombia across all 10 categories
 * (Automóviles, Motocicletas, Camionetas, SUV, Pickups, Eléctricos, Híbridos, Camiones,
 * Buses y Vehículos comerciales). No fictitious references.
 */
export const COLOMBIAN_VEHICLE_CATALOG: readonly VehicleCatalogModelEntry[] = [
  // =========================================================================
  // MOTOCICLETAS (Colombia)
  // =========================================================================
  {
    id: 'yamaha-mt-03',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Yamaha',
    line: 'MT-03',
    aliases: ['MT03', 'MT 03'],
    startYear: 2016,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2016–2019)', startYear: 2016, endYear: 2019 },
      { id: 'gen2', label: '2nd Gen USD (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      {
        name: 'ABS',
        startYear: 2016,
        endYear: 2026,
        generationIds: ['gen1', 'gen2'],
        engineSpec: 'Bicilíndrico 321 cc DOHC 42 HP',
        displacementCc: '321',
        transmissions: ['Mecánica 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Naked',
      },
      {
        name: 'ABS Connected',
        startYear: 2024,
        endYear: 2026,
        generationIds: ['gen2'],
        engineSpec: 'Bicilíndrico 321 cc DOHC 42 HP',
        displacementCc: '321',
        transmissions: ['Mecánica 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Naked',
      },
    ],
    displacementsCc: ['321'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Naked',
    colors: ['Negro', 'Azul', 'Gris', 'Blanco'],
  },
  {
    id: 'yamaha-mt-07',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Yamaha',
    line: 'MT-07',
    aliases: ['MT07', 'MT 07'],
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2015–2017)', startYear: 2015, endYear: 2017 },
      { id: 'gen2', label: '2nd Gen (2018–2020)', startYear: 2018, endYear: 2020 },
      { id: 'gen3', label: '3rd Gen (2021–2026)', startYear: 2021, endYear: 2026 },
    ],
    versions: [
      { name: 'ABS', displacementCc: '689', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
      { name: 'Pure / Y-AMT', displacementCc: '689', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
    ],
    displacementsCc: ['689'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Naked',
    colors: ['Negro', 'Azul', 'Gris', 'Azul Celeste'],
  },
  {
    id: 'yamaha-mt-09',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Yamaha',
    line: 'MT-09',
    aliases: ['MT09', 'MT 09'],
    startYear: 2014,
    endYear: 2026,
    generations: [
      { id: 'gen2', label: '2nd Gen (2017–2020)', startYear: 2017, endYear: 2020 },
      { id: 'gen3', label: '3rd Gen (2021–2023)', startYear: 2021, endYear: 2023 },
      { id: 'gen4', label: '4th Gen (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      { name: 'Estándar ABS', displacementCc: '890', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
      { name: 'SP', displacementCc: '890', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
    ],
    displacementsCc: ['847', '890'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Naked',
    colors: ['Negro', 'Azul', 'Gris', 'Azul Celeste'],
  },
  {
    id: 'yamaha-nmax-155',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Yamaha',
    line: 'NMAX 155',
    aliases: ['NMAX', 'NMAX Connected'],
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2015–2019)', startYear: 2015, endYear: 2019 },
      { id: 'gen2', label: '2nd Gen Connected (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      { name: 'ABS', displacementCc: '155', fuelTypes: ['Gasolina'], bodywork: 'Scooter' },
      { name: 'Connected ABS', displacementCc: '155', fuelTypes: ['Gasolina'], bodywork: 'Scooter' },
    ],
    displacementsCc: ['155'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Scooter',
    colors: ['Negro', 'Gris', 'Blanco', 'Azul Marino', 'Rojo'],
  },
  {
    id: 'yamaha-fz25',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Yamaha',
    line: 'FZ 25',
    aliases: ['FZ25', 'FZ 250'],
    startYear: 2018,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2018–2026)', startYear: 2018, endYear: 2026 },
    ],
    versions: [
      { name: 'ABS', displacementCc: '249', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
    ],
    displacementsCc: ['249'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Naked',
    colors: ['Negro', 'Azul', 'Blanco', 'Gris'],
  },
  {
    id: 'yamaha-xtz-150',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Yamaha',
    line: 'XTZ 150',
    aliases: ['XTZ150'],
    startYear: 2019,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen FI (2019–2026)', startYear: 2019, endYear: 2026 },
    ],
    versions: [
      { name: 'FI', displacementCc: '149', fuelTypes: ['Gasolina'], bodywork: 'Doble Propósito' },
    ],
    displacementsCc: ['149'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Doble Propósito',
    colors: ['Azul', 'Blanco', 'Negro'],
  },
  {
    id: 'yamaha-xtz-125',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Yamaha',
    line: 'XTZ 125',
    aliases: ['XTZ125'],
    startYear: 2012,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2012–2026)', startYear: 2012, endYear: 2026 },
    ],
    versions: [
      { name: 'Estándar', displacementCc: '124', fuelTypes: ['Gasolina'], bodywork: 'Doble Propósito' },
    ],
    displacementsCc: ['124'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Doble Propósito',
    colors: ['Azul', 'Blanco', 'Negro'],
  },
  {
    id: 'yamaha-yzf-r3',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Yamaha',
    line: 'YZF-R3',
    aliases: ['R3', 'YZF R3'],
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2015–2018)', startYear: 2015, endYear: 2018 },
      { id: 'gen2', label: '2nd Gen (2019–2026)', startYear: 2019, endYear: 2026 },
    ],
    versions: [
      { name: 'ABS', displacementCc: '321', fuelTypes: ['Gasolina'], bodywork: 'Deportiva' },
    ],
    displacementsCc: ['321'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Deportiva',
    colors: ['Azul', 'Negro', 'Blanco'],
  },
  {
    id: 'bmw-s1000rr',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'BMW Motorrad',
    line: 'S1000RR',
    aliases: ['S 1000 RR', 'S1000 RR'],
    startYear: 2010,
    endYear: 2026,
    generations: [
      { id: 'k46', label: 'K46 (2010–2018)', startYear: 2010, endYear: 2018 },
      { id: 'k67', label: 'K67 (2019–2022)', startYear: 2019, endYear: 2022 },
      { id: 'k67-facelift', label: 'K67 Winglets (2023–2026)', startYear: 2023, endYear: 2026 },
    ],
    versions: [
      { name: 'Estándar', displacementCc: '999', fuelTypes: ['Gasolina'], bodywork: 'Deportiva' },
      { name: 'M Package', displacementCc: '999', fuelTypes: ['Gasolina'], bodywork: 'Deportiva' },
      { name: 'Sport', displacementCc: '999', fuelTypes: ['Gasolina'], bodywork: 'Deportiva' },
    ],
    displacementsCc: ['999'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Deportiva',
    colors: ['Blanco', 'Negro', 'Rojo', 'Gris'],
  },
  {
    id: 'bmw-g310r',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'BMW Motorrad',
    line: 'G 310 R',
    aliases: ['G310R'],
    startYear: 2017,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2017–2026)', startYear: 2017, endYear: 2026 },
    ],
    versions: [
      { name: 'ABS', displacementCc: '313', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
      { name: 'Sport', displacementCc: '313', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
    ],
    displacementsCc: ['313'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Naked',
    colors: ['Blanco', 'Negro', 'Azul', 'Rojo'],
  },
  {
    id: 'bmw-r1250gs',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'BMW Motorrad',
    line: 'R 1250 GS',
    aliases: ['R1250GS', 'R 1250 GS Adventure'],
    startYear: 2019,
    endYear: 2025,
    generations: [
      { id: 'k50', label: 'K50 / K51 (2019–2025)', startYear: 2019, endYear: 2025 },
    ],
    versions: [
      { name: 'Estándar', displacementCc: '1254', fuelTypes: ['Gasolina'], bodywork: 'Adventure' },
      { name: 'Adventure', displacementCc: '1254', fuelTypes: ['Gasolina'], bodywork: 'Adventure' },
      { name: 'Triple Black', displacementCc: '1254', fuelTypes: ['Gasolina'], bodywork: 'Adventure' },
      { name: 'Trophy', displacementCc: '1254', fuelTypes: ['Gasolina'], bodywork: 'Adventure' },
    ],
    displacementsCc: ['1254'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Adventure',
    colors: ['Negro', 'Blanco', 'Azul', 'Gris'],
  },
  {
    id: 'bmw-r1300gs',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'BMW Motorrad',
    line: 'R 1300 GS',
    aliases: ['R1300GS'],
    startYear: 2024,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      { name: 'Estándar', displacementCc: '1300', fuelTypes: ['Gasolina'], bodywork: 'Adventure' },
      { name: 'Triple Black', displacementCc: '1300', fuelTypes: ['Gasolina'], bodywork: 'Adventure' },
      { name: 'GS Trophy', displacementCc: '1300', fuelTypes: ['Gasolina'], bodywork: 'Adventure' },
      { name: 'Option 719 Tramuntana', displacementCc: '1300', fuelTypes: ['Gasolina'], bodywork: 'Adventure' },
    ],
    displacementsCc: ['1300'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Adventure',
    colors: ['Negro', 'Azul', 'Verde', 'Blanco'],
  },
  {
    id: 'bajaj-pulsar-ns200',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Bajaj',
    line: 'Pulsar NS 200',
    aliases: ['NS 200', 'NS200', 'Pulsar 200 NS'],
    startYear: 2013,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2013–2023)', startYear: 2013, endYear: 2023 },
      { id: 'facelift2024', label: '2024 Facelift USD (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      {
        name: 'Carburada',
        startYear: 2013,
        endYear: 2021,
        generationIds: ['gen1'],
        engineSpec: 'Monocilíndrico 199.5 cc DTS-i 23.5 HP',
        displacementCc: '199',
        transmissions: ['Mecánica 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Naked',
      },
      {
        name: 'FI',
        startYear: 2018,
        endYear: 2023,
        generationIds: ['gen1'],
        engineSpec: 'Monocilíndrico 199.5 cc FI DTS-i 24.1 HP',
        displacementCc: '199',
        transmissions: ['Mecánica 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Naked',
      },
      {
        name: 'FI ABS',
        startYear: 2020,
        endYear: 2026,
        generationIds: ['gen1', 'facelift2024'],
        engineSpec: 'Monocilíndrico 199.5 cc FI DTS-i 24.1 HP',
        displacementCc: '199',
        transmissions: ['Mecánica 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Naked',
      },
      {
        name: 'FI ABS UG',
        startYear: 2024,
        endYear: 2026,
        generationIds: ['facelift2024'],
        engineSpec: 'Monocilíndrico 199.5 cc FI DTS-i 24.1 HP (USD)',
        displacementCc: '199',
        transmissions: ['Mecánica 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Naked',
      },
    ],
    displacementsCc: ['199'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Naked',
    colors: ['Negro', 'Blanco', 'Rojo', 'Gris', 'Azul'],
  },
  {
    id: 'bajaj-dominar-400',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Bajaj',
    line: 'Dominar 400',
    aliases: ['Dominar 400 UG', 'Dominar 400 Touring'],
    startYear: 2017,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2017–2019)', startYear: 2017, endYear: 2019 },
      { id: 'ug', label: 'UG / Touring (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      { name: 'UG ABS', displacementCc: '373', fuelTypes: ['Gasolina'], bodywork: 'Sport Touring' },
      { name: 'Touring ABS', displacementCc: '373', fuelTypes: ['Gasolina'], bodywork: 'Sport Touring' },
    ],
    displacementsCc: ['373'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Sport Touring',
    colors: ['Verde', 'Negro', 'Gris'],
  },
  {
    id: 'suzuki-gixxer-250',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Suzuki',
    line: 'Gixxer 250',
    aliases: ['Gixxer 250 ABS', 'Gixxer SF 250'],
    startYear: 2019,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2019–2026)', startYear: 2019, endYear: 2026 },
    ],
    versions: [
      { name: 'Naked ABS', displacementCc: '249', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
      { name: 'SF 250 ABS', displacementCc: '249', fuelTypes: ['Gasolina'], bodywork: 'Deportiva' },
    ],
    displacementsCc: ['249'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Naked',
    colors: ['Negro', 'Azul', 'Plata', 'Rojo'],
  },
  {
    id: 'suzuki-vstrom-250',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Suzuki',
    line: 'V-Strom 250 SX',
    aliases: ['V-Strom 250', 'VStrom 250'],
    startYear: 2022,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen SX (2022–2026)', startYear: 2022, endYear: 2026 },
    ],
    versions: [
      { name: 'SX ABS', displacementCc: '249', fuelTypes: ['Gasolina'], bodywork: 'Adventure' },
    ],
    displacementsCc: ['249'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Adventure',
    colors: ['Amarillo', 'Naranja', 'Negro'],
  },
  {
    id: 'honda-cb190r',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Honda',
    line: 'CB 190R',
    aliases: ['CB190R', 'CB 190R 2.0'],
    startYear: 2016,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2016–2023)', startYear: 2016, endYear: 2023 },
      { id: 'gen2', label: '2.0 ABS (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      { name: 'Estándar', displacementCc: '184', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
      { name: '2.0 ABS', displacementCc: '184', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
    ],
    displacementsCc: ['184'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Naked',
    colors: ['Rojo', 'Negro', 'Gris', 'Azul'],
  },
  {
    id: 'honda-xr150l',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Honda',
    line: 'XR 150L',
    aliases: ['XR150L', 'XR 150'],
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2015–2026)', startYear: 2015, endYear: 2026 },
    ],
    versions: [
      { name: 'Estándar', displacementCc: '149', fuelTypes: ['Gasolina'], bodywork: 'Doble Propósito' },
    ],
    displacementsCc: ['149'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Doble Propósito',
    colors: ['Rojo', 'Blanco', 'Negro'],
  },
  {
    id: 'honda-pcx160',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Honda',
    line: 'PCX 160',
    aliases: ['PCX160'],
    startYear: 2022,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2022–2026)', startYear: 2022, endYear: 2026 },
    ],
    versions: [
      { name: 'ABS', displacementCc: '157', fuelTypes: ['Gasolina'], bodywork: 'Scooter' },
    ],
    displacementsCc: ['157'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Scooter',
    colors: ['Blanco', 'Negro', 'Gris', 'Rojo'],
  },
  {
    id: 'ktm-duke-390',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'KTM',
    line: '390 Duke',
    aliases: ['Duke 390'],
    startYear: 2014,
    endYear: 2026,
    generations: [
      { id: 'gen2', label: '2nd Gen (2017–2023)', startYear: 2017, endYear: 2023 },
      { id: 'gen3', label: '3rd Gen (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      { name: 'ABS', displacementCc: '399', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
      { name: 'NG ABS', displacementCc: '373', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
    ],
    displacementsCc: ['373', '399'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Naked',
    colors: ['Naranja', 'Azul', 'Negro', 'Blanco'],
  },
  {
    id: 'ktm-duke-200',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'KTM',
    line: '200 Duke',
    aliases: ['Duke 200'],
    startYear: 2013,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2013–2019)', startYear: 2013, endYear: 2019 },
      { id: 'ng', label: 'NG (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      { name: 'NG ABS', displacementCc: '200', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
    ],
    displacementsCc: ['200'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Naked',
    colors: ['Naranja', 'Negro', 'Blanco'],
  },
  {
    id: 'kawasaki-ninja-400',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Kawasaki',
    line: 'Ninja 400',
    aliases: ['Ninja 400 ABS', 'Ninja 500'],
    startYear: 2018,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2018–2026)', startYear: 2018, endYear: 2026 },
    ],
    versions: [
      { name: 'ABS', displacementCc: '399', fuelTypes: ['Gasolina'], bodywork: 'Deportiva' },
      { name: 'KRT Edition', displacementCc: '399', fuelTypes: ['Gasolina'], bodywork: 'Deportiva' },
    ],
    displacementsCc: ['399'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Deportiva',
    colors: ['Verde Lima', 'Negro', 'Blanco', 'Gris'],
  },
  {
    id: 'akt-nkd-125',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'AKT',
    line: 'NKD 125',
    aliases: ['NKD125', 'NKD Classic', 'NKD 125 EX'],
    startYear: 2010,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: 'Classic / EX (2010–2026)', startYear: 2010, endYear: 2026 },
    ],
    versions: [
      {
        name: 'Classic',
        startYear: 2010,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Monocilíndrico 124 cc 4T CGR 10.3 HP',
        displacementCc: '124',
        transmissions: ['Mecánica 5 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Urbana',
      },
      {
        name: 'EX',
        startYear: 2020,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Monocilíndrico 124 cc 4T CGR 10.3 HP',
        displacementCc: '124',
        transmissions: ['Mecánica 5 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Urbana',
      },
      {
        name: 'Mastech',
        startYear: 2021,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Monocilíndrico 124 cc 4T CGR 10.3 HP',
        displacementCc: '124',
        transmissions: ['Mecánica 5 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Urbana',
      },
    ],
    displacementsCc: ['124'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Urbana',
    colors: ['Negro', 'Blanco', 'Rojo', 'Gris', 'Verde Oliva'],
  },
  {
    id: 'tvs-apache-200',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'TVS',
    line: 'Apache RTR 200 4V',
    aliases: ['Apache 200', 'RTR 200'],
    startYear: 2017,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '4V FI ABS (2017–2026)', startYear: 2017, endYear: 2026 },
    ],
    versions: [
      { name: 'FI ABS', displacementCc: '198', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
      { name: 'Race Edition', displacementCc: '198', fuelTypes: ['Gasolina'], bodywork: 'Naked' },
    ],
    displacementsCc: ['198'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Naked',
    colors: ['Negro', 'Blanco', 'Azul', 'Rojo'],
  },
  {
    id: 'royal-enfield-himalayan-450',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Royal Enfield',
    line: 'Himalayan',
    aliases: ['Himalayan 450', 'Himalayan 411'],
    startYear: 2018,
    endYear: 2026,
    generations: [
      { id: 'gen1-411', label: '411 (2018–2023)', startYear: 2018, endYear: 2023 },
      { id: 'gen2-450', label: '450 Sherpa (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      { name: '450 Base / Pass / Summit', displacementCc: '452', fuelTypes: ['Gasolina'], bodywork: 'Adventure' },
      { name: '411 BS6', displacementCc: '411', fuelTypes: ['Gasolina'], bodywork: 'Adventure' },
    ],
    displacementsCc: ['452', '411'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Adventure',
    colors: ['Negro', 'Blanco', 'Gris', 'Beige / Champaña'],
  },
  {
    id: 'ducati-panigale-v4',
    categoryIds: ['motocicleta'],
    vehicleType: 'moto',
    brand: 'Ducati',
    line: 'Panigale V4',
    aliases: ['Panigale V4S', 'Panigale V4 S'],
    startYear: 2018,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2018–2024)', startYear: 2018, endYear: 2024 },
      { id: 'gen2', label: '7th Gen Superbike (2025–2026)', startYear: 2025, endYear: 2026 },
    ],
    versions: [
      { name: 'V4', displacementCc: '1103', fuelTypes: ['Gasolina'], bodywork: 'Deportiva' },
      { name: 'V4 S', displacementCc: '1103', fuelTypes: ['Gasolina'], bodywork: 'Deportiva' },
    ],
    displacementsCc: ['1103'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Deportiva',
    colors: ['Rojo', 'Negro'],
  },

  // =========================================================================
  // AUTOMÓVILES (Sedán & Hatchback Colombia)
  // =========================================================================
  {
    id: 'mazda-3',
    categoryIds: ['automovil', 'hibrido'],
    vehicleType: 'carro',
    brand: 'Mazda',
    line: 'Mazda 3',
    aliases: ['3', 'Mazda3', 'All-New Mazda 3'],
    startYear: 2005,
    endYear: 2026,
    generations: [
      { id: 'bk', label: '1st Gen (BK · 2005–2009)', startYear: 2005, endYear: 2009 },
      { id: 'bl', label: '2nd Gen All-New (BL · 2010–2013)', startYear: 2010, endYear: 2013 },
      { id: 'bm-bn', label: '3rd Gen Skyactiv (BM/BN · 2014–2018)', startYear: 2014, endYear: 2018 },
      { id: 'bp', label: '4th Gen (BP · 2019–2026)', startYear: 2019, endYear: 2026 },
    ],
    versions: [
      {
        name: '1.6 / 2.0 Sedán',
        startYear: 2005,
        endYear: 2013,
        generationIds: ['bk', 'bl'],
        engineSpec: '1.6L / 2.0L 4 cil. Aspirado',
        displacementCc: '1600',
        transmissions: ['Mecánica 5 vel.', 'Automática 4 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Sedán',
      },
      {
        name: 'Prime',
        startYear: 2014,
        endYear: 2026,
        generationIds: ['bm-bn', 'bp'],
        engineSpec: '2.0L Skyactiv-G 153 HP',
        displacementCc: '2000',
        transmissions: ['Mecánica 6 vel.', 'Automática 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Sedán',
      },
      {
        name: 'Touring',
        startYear: 2014,
        endYear: 2026,
        generationIds: ['bm-bn', 'bp'],
        engineSpec: '2.0L Skyactiv-G / MHEV 153 HP',
        displacementCc: '2000',
        transmissions: ['Automática 6 vel.', 'Mecánica 6 vel.'],
        fuelTypes: ['Gasolina', 'Híbrido'],
        bodywork: 'Sedán',
      },
      {
        name: 'Grand Touring',
        startYear: 2014,
        endYear: 2026,
        generationIds: ['bm-bn', 'bp'],
        engineSpec: '2.0L Skyactiv-G / MHEV 153 HP',
        displacementCc: '2000',
        transmissions: ['Automática 6 vel.'],
        fuelTypes: ['Gasolina', 'Híbrido'],
        bodywork: 'Sedán',
      },
      {
        name: 'Grand Touring LX',
        startYear: 2016,
        endYear: 2026,
        generationIds: ['bm-bn', 'bp'],
        engineSpec: '2.5L Skyactiv-G 186 HP / 2.0L MHEV',
        displacementCc: '2500',
        transmissions: ['Automática 6 vel.'],
        fuelTypes: ['Gasolina', 'Híbrido'],
        bodywork: 'Sedán',
      },
      {
        name: 'Grand Touring Hatchback',
        startYear: 2019,
        endYear: 2026,
        generationIds: ['bp'],
        engineSpec: '2.0L Skyactiv-G / MHEV 153 HP',
        displacementCc: '2000',
        transmissions: ['Automática 6 vel.'],
        fuelTypes: ['Gasolina', 'Híbrido'],
        bodywork: 'Hatchback',
      },
      {
        name: 'Carbon Edition',
        startYear: 2022,
        endYear: 2026,
        generationIds: ['bp'],
        engineSpec: '2.0L Skyactiv-G MHEV 153 HP',
        displacementCc: '2000',
        transmissions: ['Automática 6 vel.'],
        fuelTypes: ['Híbrido', 'Gasolina'],
        bodywork: 'Sedán',
      },
    ],
    displacementsCc: ['1600', '2000', '2500'],
    fuelTypes: ['Gasolina', 'Híbrido'],
    defaultBodywork: 'Sedán',
    colors: ['Rojo Alma', 'Gris Máquina', 'Blanco Perla', 'Negro', 'Plata', 'Azul Marino'],
  },
  {
    id: 'mazda-2',
    categoryIds: ['automovil'],
    vehicleType: 'carro',
    brand: 'Mazda',
    line: 'Mazda 2',
    aliases: ['2', 'Mazda2'],
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'dj', label: '3rd Gen (DJ · 2015–2026)', startYear: 2015, endYear: 2026 },
    ],
    versions: [
      { name: 'Prime', startYear: 2015, endYear: 2026, generationIds: ['dj'], engineSpec: '1.5L Skyactiv-G 108 HP', displacementCc: '1500', transmissions: ['Mecánica 6 vel.', 'Automática 6 vel.'], fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Touring', startYear: 2015, endYear: 2026, generationIds: ['dj'], engineSpec: '1.5L Skyactiv-G 108 HP', displacementCc: '1500', transmissions: ['Automática 6 vel.', 'Mecánica 6 vel.'], fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Grand Touring', startYear: 2015, endYear: 2026, generationIds: ['dj'], engineSpec: '1.5L Skyactiv-G 108 HP', displacementCc: '1500', transmissions: ['Automática 6 vel.'], fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Grand Touring LX Sedán', startYear: 2019, endYear: 2026, generationIds: ['dj'], engineSpec: '1.5L Skyactiv-G 108 HP', displacementCc: '1500', transmissions: ['Automática 6 vel.'], fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
      { name: 'Carbon Edition', startYear: 2023, endYear: 2026, generationIds: ['dj'], engineSpec: '2.0L Skyactiv-G 140 HP', displacementCc: '2000', transmissions: ['Automática 6 vel.'], fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
    ],
    displacementsCc: ['1500', '2000'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Hatchback',
    colors: ['Rojo Alma', 'Gris Máquina', 'Blanco', 'Plata', 'Negro', 'Azul'],
  },
  {
    id: 'toyota-corolla',
    categoryIds: ['automovil', 'hibrido'],
    vehicleType: 'carro',
    brand: 'Toyota',
    line: 'Corolla',
    aliases: ['Corolla Sedán', 'Corolla Hybrid'],
    startYear: 2008,
    endYear: 2026,
    generations: [
      { id: 'e140', label: '10th Gen (E140 · 2008–2013)', startYear: 2008, endYear: 2013 },
      { id: 'e170', label: '11th Gen (E170 · 2014–2018)', startYear: 2014, endYear: 2018 },
      { id: 'e210', label: '12th Gen (E210 · 2019–2026)', startYear: 2019, endYear: 2026 },
    ],
    versions: [
      { name: 'XLI', startYear: 2008, endYear: 2026, generationIds: ['e140', 'e170', 'e210'], engineSpec: '1.8L Dual VVT-i / Hybrid 122 HP', displacementCc: '1800', transmissions: ['CVT', 'e-CVT', 'Mecánica 6 vel.'], fuelTypes: ['Gasolina', 'Híbrido'], bodywork: 'Sedán' },
      { name: 'XEI', startYear: 2008, endYear: 2026, generationIds: ['e140', 'e170', 'e210'], engineSpec: '1.8L Hybrid 122 HP / 2.0L Dynamic Force', displacementCc: '1800', transmissions: ['e-CVT', 'CVT'], fuelTypes: ['Híbrido', 'Gasolina'], bodywork: 'Sedán' },
      { name: 'SEG', startYear: 2014, endYear: 2026, generationIds: ['e170', 'e210'], engineSpec: '1.8L Hybrid 122 HP', displacementCc: '1800', transmissions: ['e-CVT', 'CVT'], fuelTypes: ['Híbrido', 'Gasolina'], bodywork: 'Sedán' },
      { name: 'GR-Sport', startYear: 2022, endYear: 2026, generationIds: ['e210'], engineSpec: '2.0L Dynamic Force 168 HP', displacementCc: '2000', transmissions: ['CVT'], fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
    ],
    displacementsCc: ['1800', '2000'],
    fuelTypes: ['Gasolina', 'Híbrido'],
    defaultBodywork: 'Sedán',
    colors: ['Blanco', 'Blanco Perla', 'Plata', 'Gris Oscuro', 'Negro', 'Rojo', 'Azul Marino'],
  },
  {
    id: 'chevrolet-onix',
    categoryIds: ['automovil'],
    vehicleType: 'carro',
    brand: 'Chevrolet',
    line: 'Onix',
    aliases: ['Onix Turbo', 'Onix RS', 'Onix Premier'],
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2015–2019)', startYear: 2015, endYear: 2019 },
      { id: 'gen2', label: '2nd Gen Turbo (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      {
        name: 'LT',
        startYear: 2015,
        endYear: 2019,
        generationIds: ['gen1'],
        engineSpec: '1.4L SPE/4 98 HP',
        displacementCc: '1400',
        transmissions: ['Mecánica 5 vel.', 'Automática 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Hatchback',
      },
      {
        name: 'LTZ',
        startYear: 2015,
        endYear: 2019,
        generationIds: ['gen1'],
        engineSpec: '1.4L SPE/4 98 HP',
        displacementCc: '1400',
        transmissions: ['Automática 6 vel.', 'Mecánica 5 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Hatchback',
      },
      {
        name: 'LTZ Turbo Sedán',
        startYear: 2020,
        endYear: 2026,
        generationIds: ['gen2'],
        engineSpec: '1.0L Turbo 3 cil. 115 HP',
        displacementCc: '1000',
        transmissions: ['Mecánica 5 vel.', 'Automática 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Sedán',
      },
      {
        name: 'Premier Turbo Sedán',
        startYear: 2020,
        endYear: 2026,
        generationIds: ['gen2'],
        engineSpec: '1.0L Turbo 3 cil. 115 HP',
        displacementCc: '1000',
        transmissions: ['Automática 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Sedán',
      },
      {
        name: 'RS Turbo Hatchback',
        startYear: 2021,
        endYear: 2026,
        generationIds: ['gen2'],
        engineSpec: '1.0L Turbo 3 cil. 115 HP',
        displacementCc: '1000',
        transmissions: ['Mecánica 5 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Hatchback',
      },
    ],
    displacementsCc: ['1000', '1400'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Sedán',
    colors: ['Blanco', 'Plata', 'Gris', 'Negro', 'Rojo', 'Azul'],
  },
  {
    id: 'renault-logan',
    categoryIds: ['automovil'],
    vehicleType: 'carro',
    brand: 'Renault',
    line: 'Logan',
    startYear: 2012,
    endYear: 2026,
    generations: [
      { id: 'gen2', label: '2nd Gen (2015–2026)', startYear: 2015, endYear: 2026 },
    ],
    versions: [
      { name: 'Life', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
      { name: 'Zen', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
      { name: 'Intens', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
    ],
    displacementsCc: ['1600'],
    fuelTypes: ['Gasolina', 'Gasolina / Gas (GNV)'],
    defaultBodywork: 'Sedán',
    colors: ['Blanco', 'Plata', 'Gris', 'Negro', 'Rojo'],
  },
  {
    id: 'renault-sandero',
    categoryIds: ['automovil'],
    vehicleType: 'carro',
    brand: 'Renault',
    line: 'Sandero / Stepway',
    aliases: ['Sandero', 'Stepway'],
    startYear: 2012,
    endYear: 2026,
    generations: [
      { id: 'gen2', label: '2nd Gen (2015–2026)', startYear: 2015, endYear: 2026 },
    ],
    versions: [
      { name: 'Life', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Zen', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Stepway Intens', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
    ],
    displacementsCc: ['1600'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Hatchback',
    colors: ['Blanco', 'Plata', 'Gris', 'Rojo', 'Negro', 'Azul'],
  },
  {
    id: 'renault-kwid',
    categoryIds: ['automovil'],
    vehicleType: 'carro',
    brand: 'Renault',
    line: 'Kwid',
    startYear: 2019,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2019–2026)', startYear: 2019, endYear: 2026 },
    ],
    versions: [
      { name: 'Zen', displacementCc: '1000', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Intens', displacementCc: '1000', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Outsider', displacementCc: '1000', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
    ],
    displacementsCc: ['1000'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Hatchback',
    colors: ['Blanco', 'Plata', 'Rojo', 'Azul', 'Gris'],
  },
  {
    id: 'kia-picanto',
    categoryIds: ['automovil'],
    vehicleType: 'carro',
    brand: 'Kia',
    line: 'Picanto',
    aliases: ['Picanto Morning', 'Picanto GT-Line'],
    startYear: 2012,
    endYear: 2026,
    generations: [
      { id: 'ta', label: '2nd Gen (TA · 2012–2017)', startYear: 2012, endYear: 2017 },
      { id: 'ja', label: '3rd Gen (JA · 2018–2026)', startYear: 2018, endYear: 2026 },
    ],
    versions: [
      { name: 'Vibrant', displacementCc: '1000', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Zenith', displacementCc: '1250', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'GT-Line', displacementCc: '1250', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
    ],
    displacementsCc: ['1000', '1250'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Hatchback',
    colors: ['Blanco', 'Plata', 'Gris', 'Rojo', 'Negro', 'Azul'],
  },
  {
    id: 'kia-k3',
    categoryIds: ['automovil'],
    vehicleType: 'carro',
    brand: 'Kia',
    line: 'K3',
    aliases: ['K3 Sedán', 'K3 Cross'],
    startYear: 2024,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      { name: 'Desire', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
      { name: 'Vibrant', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
      { name: 'Zenith', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
      { name: 'GT-Line', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
      { name: 'Cross GT-Line', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
    ],
    displacementsCc: ['1600'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Sedán',
    colors: ['Blanco', 'Gris', 'Negro', 'Plata', 'Rojo', 'Azul'],
  },
  {
    id: 'hyundai-hb20',
    categoryIds: ['automovil'],
    vehicleType: 'carro',
    brand: 'Hyundai',
    line: 'HB20',
    aliases: ['HB20S', 'HB20 Getz', 'HB20 Accent'],
    startYear: 2020,
    endYear: 2026,
    generations: [
      { id: 'gen2', label: '2nd Gen (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      { name: 'Advance Hatchback', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Premium Sedán (HB20S)', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
    ],
    displacementsCc: ['1600'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Hatchback',
    colors: ['Blanco', 'Plata', 'Gris', 'Negro', 'Azul', 'Rojo'],
  },
  {
    id: 'nissan-versa',
    categoryIds: ['automovil'],
    vehicleType: 'carro',
    brand: 'Nissan',
    line: 'Versa',
    startYear: 2013,
    endYear: 2026,
    generations: [
      { id: 'n17', label: '2nd Gen (N17 · 2013–2019)', startYear: 2013, endYear: 2019 },
      { id: 'n18', label: '3rd Gen (N18 · 2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      { name: 'Sense', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
      { name: 'Advance', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
      { name: 'Exclusive', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
    ],
    displacementsCc: ['1600'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Sedán',
    colors: ['Blanco', 'Plata', 'Gris', 'Negro', 'Rojo', 'Azul'],
  },
  {
    id: 'suzuki-swift',
    categoryIds: ['automovil', 'hibrido'],
    vehicleType: 'carro',
    brand: 'Suzuki',
    line: 'Swift',
    aliases: ['Swift Hybrid', 'Swift Dzire'],
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'gen3', label: '3rd Gen (2018–2023)', startYear: 2018, endYear: 2023 },
      { id: 'gen4', label: '4th Gen (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      { name: 'GLX', displacementCc: '1200', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Híbrido MHEV', displacementCc: '1200', fuelTypes: ['Híbrido'], bodywork: 'Hatchback' },
    ],
    displacementsCc: ['1200'],
    fuelTypes: ['Híbrido', 'Gasolina'],
    defaultBodywork: 'Hatchback',
    colors: ['Blanco', 'Rojo', 'Plata', 'Gris', 'Azul', 'Negro'],
  },
  {
    id: 'volkswagen-polo',
    categoryIds: ['automovil'],
    vehicleType: 'carro',
    brand: 'Volkswagen',
    line: 'Polo',
    aliases: ['Polo Track', 'Polo Highline'],
    startYear: 2018,
    endYear: 2026,
    generations: [
      { id: 'aw', label: '6th Gen (AW · 2018–2026)', startYear: 2018, endYear: 2026 },
    ],
    versions: [
      { name: 'Track', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Comfortline TSI', displacementCc: '1000', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
      { name: 'Highline TSI', displacementCc: '1000', fuelTypes: ['Gasolina'], bodywork: 'Hatchback' },
    ],
    displacementsCc: ['1000', '1600'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Hatchback',
    colors: ['Blanco', 'Plata', 'Gris', 'Negro', 'Rojo'],
  },
  {
    id: 'honda-civic',
    categoryIds: ['automovil', 'hibrido'],
    vehicleType: 'carro',
    brand: 'Honda',
    line: 'Civic',
    startYear: 2016,
    endYear: 2026,
    generations: [
      { id: 'gen10', label: '10th Gen (FC · 2016–2021)', startYear: 2016, endYear: 2021 },
      { id: 'gen11', label: '11th Gen (FE · 2022–2026)', startYear: 2022, endYear: 2026 },
    ],
    versions: [
      { name: 'EX', displacementCc: '2000', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
      { name: 'Touring Turbo', displacementCc: '1500', fuelTypes: ['Gasolina'], bodywork: 'Sedán' },
      { name: 'e:HEV Híbrido', displacementCc: '2000', fuelTypes: ['Híbrido'], bodywork: 'Sedán' },
    ],
    displacementsCc: ['1500', '2000'],
    fuelTypes: ['Gasolina', 'Híbrido'],
    defaultBodywork: 'Sedán',
    colors: ['Blanco', 'Gris', 'Negro', 'Plata', 'Rojo', 'Azul'],
  },
  {
    id: 'bmw-serie-3',
    categoryIds: ['automovil', 'hibrido'],
    vehicleType: 'carro',
    brand: 'BMW',
    line: 'Serie 3',
    aliases: ['320i', '320i M Sport', '330i', '330e', '3 Series'],
    startYear: 2005,
    endYear: 2026,
    generations: [
      { id: 'e90', label: '5th Gen (E90 · 2005–2012)', startYear: 2005, endYear: 2012 },
      { id: 'f30', label: '6th Gen (F30 · 2013–2018)', startYear: 2013, endYear: 2018 },
      { id: 'g20', label: '7th Gen (G20 · 2019–2026)', startYear: 2019, endYear: 2026 },
    ],
    versions: [
      {
        name: '320i Executive',
        startYear: 2005,
        endYear: 2018,
        generationIds: ['e90', 'f30'],
        engineSpec: '2.0L 4 cil. / TwinPower Turbo 184 HP',
        displacementCc: '1998',
        transmissions: ['Automática 8 vel.', 'Automática 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Sedán',
      },
      {
        name: '320i Sport Line',
        startYear: 2013,
        endYear: 2026,
        generationIds: ['f30', 'g20'],
        engineSpec: '2.0L TwinPower Turbo 184 HP',
        displacementCc: '1998',
        transmissions: ['Automática Steptronic 8 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Sedán',
      },
      {
        name: '320i M Sport',
        startYear: 2015,
        endYear: 2026,
        generationIds: ['f30', 'g20'],
        engineSpec: '2.0L TwinPower Turbo 184 HP',
        displacementCc: '1998',
        transmissions: ['Automática Steptronic 8 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Sedán',
      },
      {
        name: '330i M Sport',
        startYear: 2016,
        endYear: 2026,
        generationIds: ['f30', 'g20'],
        engineSpec: '2.0L TwinPower Turbo 258 HP',
        displacementCc: '1998',
        transmissions: ['Automática Steptronic 8 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'Sedán',
      },
      {
        name: '330e Híbrido Enchufable',
        startYear: 2019,
        endYear: 2026,
        generationIds: ['g20'],
        engineSpec: '2.0L Turbo + Eléctrico PHEV 292 HP',
        displacementCc: '1998',
        batteryCapacityKwh: '12.0 kWh',
        transmissions: ['Automática Steptronic 8 vel.'],
        fuelTypes: ['Híbrido'],
        bodywork: 'Sedán',
      },
    ],
    displacementsCc: ['1998', '2000'],
    fuelTypes: ['Gasolina', 'Híbrido'],
    defaultBodywork: 'Sedán',
    colors: ['Blanco', 'Negro', 'Gris', 'Azul Marino', 'Plata'],
  },

  // =========================================================================
  // CAMIONETAS & SUV (Colombia)
  // =========================================================================
  {
    id: 'mazda-cx-30',
    categoryIds: ['suv', 'camioneta', 'hibrido'],
    vehicleType: 'carro',
    brand: 'Mazda',
    line: 'CX-30',
    aliases: ['CX30', 'CX 30'],
    startYear: 2020,
    endYear: 2026,
    generations: [
      { id: 'dm', label: '1st Gen (DM · 2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      {
        name: 'Prime',
        startYear: 2020,
        endYear: 2026,
        generationIds: ['dm'],
        engineSpec: '2.0L Skyactiv-G 153 HP',
        displacementCc: '2000',
        transmissions: ['Mecánica 6 vel.', 'Automática 6 vel.'],
        fuelTypes: ['Gasolina'],
        bodywork: 'SUV',
      },
      {
        name: 'Touring',
        startYear: 2020,
        endYear: 2026,
        generationIds: ['dm'],
        engineSpec: '2.0L Skyactiv-G / MHEV 153 HP',
        displacementCc: '2000',
        transmissions: ['Automática 6 vel.', 'Mecánica 6 vel.'],
        fuelTypes: ['Gasolina', 'Híbrido'],
        bodywork: 'SUV',
      },
      {
        name: 'Grand Touring',
        startYear: 2020,
        endYear: 2026,
        generationIds: ['dm'],
        engineSpec: '2.0L Skyactiv-G / MHEV 153 HP',
        displacementCc: '2000',
        transmissions: ['Automática 6 vel.'],
        fuelTypes: ['Gasolina', 'Híbrido'],
        bodywork: 'SUV',
      },
      {
        name: 'Grand Touring LX AWD',
        startYear: 2020,
        endYear: 2026,
        generationIds: ['dm'],
        engineSpec: '2.5L Skyactiv-G 186 HP / 2.0L MHEV',
        displacementCc: '2500',
        transmissions: ['Automática 6 vel.'],
        fuelTypes: ['Gasolina', 'Híbrido'],
        bodywork: 'SUV',
      },
    ],
    displacementsCc: ['2000', '2500'],
    fuelTypes: ['Gasolina', 'Híbrido'],
    defaultBodywork: 'SUV',
    colors: ['Rojo Alma', 'Gris Máquina', 'Blanco Perla', 'Negro', 'Plata', 'Azul Marino'],
  },
  {
    id: 'mazda-cx-5',
    categoryIds: ['suv', 'camioneta'],
    vehicleType: 'carro',
    brand: 'Mazda',
    line: 'CX-5',
    aliases: ['CX5'],
    startYear: 2013,
    endYear: 2026,
    generations: [
      { id: 'ke', label: '1st Gen (KE · 2013–2016)', startYear: 2013, endYear: 2016 },
      { id: 'kf', label: '2nd Gen (KF · 2017–2026)', startYear: 2017, endYear: 2026 },
    ],
    versions: [
      { name: 'Touring', startYear: 2013, endYear: 2026, generationIds: ['ke', 'kf'], engineSpec: '2.0L Skyactiv-G 154 HP', displacementCc: '2000', transmissions: ['Automática 6 vel.'], fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Grand Touring', startYear: 2013, endYear: 2026, generationIds: ['ke', 'kf'], engineSpec: '2.5L Skyactiv-G 188 HP', displacementCc: '2500', transmissions: ['Automática 6 vel.'], fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Grand Touring LX AWD', startYear: 2017, endYear: 2026, generationIds: ['kf'], engineSpec: '2.5L Skyactiv-G 188 HP AWD', displacementCc: '2500', transmissions: ['Automática 6 vel.'], fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Signature Turbo AWD', startYear: 2019, endYear: 2026, generationIds: ['kf'], engineSpec: '2.5L Skyactiv-G Turbo 228 HP AWD', displacementCc: '2500', transmissions: ['Automática 6 vel.'], fuelTypes: ['Gasolina'], bodywork: 'SUV' },
    ],
    displacementsCc: ['2000', '2500'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'SUV',
    colors: ['Rojo Alma', 'Gris Máquina', 'Blanco', 'Negro', 'Plata', 'Azul Marino'],
  },
  {
    id: 'toyota-corolla-cross',
    categoryIds: ['suv', 'camioneta', 'hibrido'],
    vehicleType: 'carro',
    brand: 'Toyota',
    line: 'Corolla Cross',
    aliases: ['Corolla Cross Hybrid', 'Corolla Cross Hibrida'],
    startYear: 2021,
    endYear: 2026,
    generations: [
      { id: 'xg10', label: '1st Gen (XG10 · 2021–2026)', startYear: 2021, endYear: 2026 },
    ],
    versions: [
      { name: 'XLI Gasolina', startYear: 2021, endYear: 2026, generationIds: ['xg10'], engineSpec: '2.0L Dynamic Force 168 HP', displacementCc: '1987', transmissions: ['CVT'], fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'XLI Hybrid', startYear: 2021, endYear: 2026, generationIds: ['xg10'], engineSpec: '1.8L Hybrid 122 HP', displacementCc: '1798', transmissions: ['e-CVT'], fuelTypes: ['Híbrido'], bodywork: 'SUV' },
      { name: 'XEI Hybrid', startYear: 2021, endYear: 2026, generationIds: ['xg10'], engineSpec: '1.8L Hybrid 122 HP', displacementCc: '1798', transmissions: ['e-CVT'], fuelTypes: ['Híbrido'], bodywork: 'SUV' },
      { name: 'SEG Hybrid', startYear: 2021, endYear: 2026, generationIds: ['xg10'], engineSpec: '1.8L Hybrid 122 HP', displacementCc: '1798', transmissions: ['e-CVT'], fuelTypes: ['Híbrido'], bodywork: 'SUV' },
      { name: 'GR-Sport Hybrid', startYear: 2023, endYear: 2026, generationIds: ['xg10'], engineSpec: '1.8L Hybrid 122 HP', displacementCc: '1798', transmissions: ['e-CVT'], fuelTypes: ['Híbrido'], bodywork: 'SUV' },
    ],
    displacementsCc: ['1798', '1987'],
    fuelTypes: ['Híbrido', 'Gasolina'],
    defaultBodywork: 'SUV',
    colors: ['Blanco Perla', 'Plata', 'Gris Oscuro', 'Negro', 'Rojo', 'Azul'],
  },
  {
    id: 'toyota-rav4',
    categoryIds: ['suv', 'camioneta', 'hibrido'],
    vehicleType: 'carro',
    brand: 'Toyota',
    line: 'RAV4',
    aliases: ['RAV 4', 'RAV4 Hybrid'],
    startYear: 2014,
    endYear: 2026,
    generations: [
      { id: 'xa40', label: '4th Gen (XA40 · 2014–2018)', startYear: 2014, endYear: 2018 },
      { id: 'xa50', label: '5th Gen (XA50 · 2019–2026)', startYear: 2019, endYear: 2026 },
    ],
    versions: [
      { name: 'LE Híbrida', displacementCc: '2500', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
      { name: 'XLE Híbrida', displacementCc: '2500', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
      { name: 'Limited AWD Híbrida', displacementCc: '2500', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
    ],
    displacementsCc: ['2500', '2000'],
    fuelTypes: ['Híbrido', 'Gasolina'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Plata', 'Gris', 'Negro', 'Azul', 'Rojo'],
  },
  {
    id: 'toyota-fortuner',
    categoryIds: ['suv', 'camioneta'],
    vehicleType: 'carro',
    brand: 'Toyota',
    line: 'Fortuner',
    aliases: ['SW4', 'Fortuner SW4'],
    startYear: 2012,
    endYear: 2026,
    generations: [
      { id: 'an160', label: '2nd Gen (AN160 · 2016–2026)', startYear: 2016, endYear: 2026 },
    ],
    versions: [
      { name: 'Urbana 4x2', displacementCc: '2700', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'SR 4x4 Diésel', displacementCc: '2400', fuelTypes: ['Diésel'], bodywork: 'SUV' },
      { name: 'SRV / Diamond 4x4 Diésel', displacementCc: '2800', fuelTypes: ['Diésel'], bodywork: 'SUV' },
    ],
    displacementsCc: ['2400', '2700', '2800'],
    fuelTypes: ['Diésel', 'Gasolina'],
    defaultBodywork: 'SUV',
    colors: ['Blanco Perla', 'Plata', 'Gris Oscuro', 'Negro', 'Café / Bronce'],
  },
  {
    id: 'toyota-prado',
    categoryIds: ['suv', 'camioneta'],
    vehicleType: 'carro',
    brand: 'Toyota',
    line: 'Land Cruiser Prado',
    aliases: ['Prado', 'TX-L'],
    startYear: 2012,
    endYear: 2026,
    generations: [
      { id: 'j150', label: 'J150 (2012–2023)', startYear: 2012, endYear: 2023 },
      { id: 'j250', label: 'J250 (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      { name: 'TX', displacementCc: '2800', fuelTypes: ['Diésel', 'Gasolina'], bodywork: 'SUV' },
      { name: 'TX-L', displacementCc: '2800', fuelTypes: ['Diésel', 'Gasolina'], bodywork: 'SUV' },
      { name: 'VX / First Edition', displacementCc: '2400', fuelTypes: ['Gasolina', 'Diésel'], bodywork: 'SUV' },
    ],
    displacementsCc: ['2400', '2800', '3000', '4000'],
    fuelTypes: ['Diésel', 'Gasolina'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Negro', 'Gris', 'Plata', 'Beige / Champaña'],
  },
  {
    id: 'renault-duster',
    categoryIds: ['suv', 'camioneta'],
    vehicleType: 'carro',
    brand: 'Renault',
    line: 'Duster',
    aliases: ['Duster Intens', 'Duster Iconic', 'Duster Dynamique'],
    startYear: 2012,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2012–2020)', startYear: 2012, endYear: 2020 },
      { id: 'gen2', label: '2nd Gen (2021–2026)', startYear: 2021, endYear: 2026 },
    ],
    versions: [
      { name: 'Expression 1.6', startYear: 2012, endYear: 2020, generationIds: ['gen1'], engineSpec: '1.6L 16V 105 HP', displacementCc: '1598', transmissions: ['Mecánica 5 vel.'], fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Dynamique 2.0 4x2 / 4x4', startYear: 2012, endYear: 2020, generationIds: ['gen1'], engineSpec: '2.0L 16V 143 HP', displacementCc: '1998', transmissions: ['Mecánica 6 vel.', 'Automática 4 vel.'], fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Zen 1.6', startYear: 2021, endYear: 2026, generationIds: ['gen2'], engineSpec: '1.6L SCe 114 HP', displacementCc: '1598', transmissions: ['Mecánica 5 vel.'], fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Intens 1.6', startYear: 2021, endYear: 2026, generationIds: ['gen2'], engineSpec: '1.6L SCe 114 HP', displacementCc: '1598', transmissions: ['Mecánica 5 vel.'], fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Iconic 1.3 Turbo', startYear: 2021, endYear: 2026, generationIds: ['gen2'], engineSpec: '1.3L TCe Turbo 154 HP', displacementCc: '1332', transmissions: ['CVT X-Tronic', 'Mecánica 6 vel.'], fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Iconic 4x4 Turbo', startYear: 2021, endYear: 2026, generationIds: ['gen2'], engineSpec: '1.3L TCe Turbo 154 HP 4x4', displacementCc: '1332', transmissions: ['Mecánica 6 vel.'], fuelTypes: ['Gasolina'], bodywork: 'SUV' },
    ],
    displacementsCc: ['1332', '1598', '1998'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Gris', 'Plata', 'Negro', 'Rojo', 'Azul', 'Verde Oliva'],
  },
  {
    id: 'chevrolet-tracker',
    categoryIds: ['suv', 'camioneta'],
    vehicleType: 'carro',
    brand: 'Chevrolet',
    line: 'Tracker',
    startYear: 2014,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2014–2019)', startYear: 2014, endYear: 2019 },
      { id: 'gen2', label: '2nd Gen Turbo (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      { name: 'LS Turbo', displacementCc: '1200', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'LTZ Turbo', displacementCc: '1200', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Premier Turbo', displacementCc: '1200', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'RS Turbo', displacementCc: '1200', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
    ],
    displacementsCc: ['1200', '1800'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Plata', 'Gris', 'Negro', 'Rojo', 'Azul'],
  },
  {
    id: 'kia-sportage',
    categoryIds: ['suv', 'camioneta', 'hibrido'],
    vehicleType: 'carro',
    brand: 'Kia',
    line: 'Sportage',
    startYear: 2014,
    endYear: 2026,
    generations: [
      { id: 'ql', label: '4th Gen (QL · 2016–2021)', startYear: 2016, endYear: 2021 },
      { id: 'nq5', label: '5th Gen (NQ5 · 2022–2026)', startYear: 2022, endYear: 2026 },
    ],
    versions: [
      { name: 'Desire', displacementCc: '2000', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Vibrant', displacementCc: '2000', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Zenith', displacementCc: '2000', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'X-Line / Híbrida', displacementCc: '1600', fuelTypes: ['Híbrido', 'Gasolina'], bodywork: 'SUV' },
    ],
    displacementsCc: ['1600', '2000'],
    fuelTypes: ['Gasolina', 'Híbrido'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Gris', 'Plata', 'Negro', 'Azul', 'Verde'],
  },
  {
    id: 'hyundai-tucson',
    categoryIds: ['suv', 'camioneta', 'hibrido'],
    vehicleType: 'carro',
    brand: 'Hyundai',
    line: 'Tucson',
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'tl', label: '3rd Gen (TL · 2016–2021)', startYear: 2016, endYear: 2021 },
      { id: 'nx4', label: '4th Gen (NX4 · 2022–2026)', startYear: 2022, endYear: 2026 },
    ],
    versions: [
      { name: 'Advance', displacementCc: '2000', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Premium', displacementCc: '2000', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Limited Híbrida', displacementCc: '1600', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
    ],
    displacementsCc: ['1600', '2000'],
    fuelTypes: ['Gasolina', 'Híbrido'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Gris', 'Plata', 'Negro', 'Azul Marino'],
  },
  {
    id: 'nissan-kicks',
    categoryIds: ['suv', 'camioneta'],
    vehicleType: 'carro',
    brand: 'Nissan',
    line: 'Kicks',
    aliases: ['Kicks Play'],
    startYear: 2017,
    endYear: 2026,
    generations: [
      { id: 'p15', label: '1st Gen (P15 · 2017–2025)', startYear: 2017, endYear: 2025 },
      { id: 'p16', label: '2nd Gen (P16 · 2025–2026)', startYear: 2025, endYear: 2026 },
    ],
    versions: [
      { name: 'Sense', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Advance', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Exclusive', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
    ],
    displacementsCc: ['1600', '2000'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Gris', 'Plata', 'Negro', 'Rojo', 'Azul'],
  },
  {
    id: 'volkswagen-t-cross',
    categoryIds: ['suv', 'camioneta'],
    vehicleType: 'carro',
    brand: 'Volkswagen',
    line: 'T-Cross',
    aliases: ['TCross'],
    startYear: 2020,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      { name: 'Trendline TSI', displacementCc: '1000', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Comfortline TSI', displacementCc: '1000', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
      { name: 'Highline TSI', displacementCc: '1000', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
    ],
    displacementsCc: ['1000', '1600'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Plata', 'Gris', 'Negro', 'Azul'],
  },
  {
    id: 'ford-escape',
    categoryIds: ['suv', 'camioneta', 'hibrido'],
    vehicleType: 'carro',
    brand: 'Ford',
    line: 'Escape',
    aliases: ['Escape Hybrid', 'Escape EcoBoost'],
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'gen3', label: '3rd Gen (2015–2019)', startYear: 2015, endYear: 2019 },
      { id: 'gen4', label: '4th Gen (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      { name: 'Active Híbrida', displacementCc: '2500', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
      { name: 'ST-Line Híbrida', displacementCc: '2500', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
      { name: 'Platinum Híbrida AWD', displacementCc: '2500', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
      { name: 'Titanium EcoBoost', displacementCc: '2000', fuelTypes: ['Gasolina'], bodywork: 'SUV' },
    ],
    displacementsCc: ['2000', '2500'],
    fuelTypes: ['Híbrido', 'Gasolina'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Plata', 'Gris', 'Negro', 'Azul', 'Rojo'],
  },

  // =========================================================================
  // PICKUPS (Colombia)
  // =========================================================================
  {
    id: 'toyota-hilux',
    categoryIds: ['pickup', 'camioneta'],
    vehicleType: 'carro',
    brand: 'Toyota',
    line: 'Hilux',
    startYear: 2006,
    endYear: 2026,
    generations: [
      { id: 'an10', label: '7th Gen (AN10 · 2006–2015)', startYear: 2006, endYear: 2015 },
      { id: 'an120', label: '8th Gen (AN120 · 2016–2026)', startYear: 2016, endYear: 2026 },
    ],
    versions: [
      { name: 'Cabina Doble 2.4 Diésel 4x4', displacementCc: '2400', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
      { name: 'SRV 2.8 Diésel 4x4', displacementCc: '2800', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
      { name: '2.7 Gasolina 4x4', displacementCc: '2700', fuelTypes: ['Gasolina'], bodywork: 'Pickup Doble Cabina' },
      { name: 'GR-Sport', displacementCc: '2800', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
    ],
    displacementsCc: ['2400', '2700', '2800'],
    fuelTypes: ['Diésel', 'Gasolina'],
    defaultBodywork: 'Pickup Doble Cabina',
    colors: ['Blanco', 'Plata', 'Gris Oscuro', 'Negro', 'Rojo'],
  },
  {
    id: 'ford-ranger',
    categoryIds: ['pickup', 'camioneta'],
    vehicleType: 'carro',
    brand: 'Ford',
    line: 'Ranger',
    aliases: ['Ranger Raptor', 'Ranger Limited'],
    startYear: 2014,
    endYear: 2026,
    generations: [
      { id: 't6', label: 'T6 (2014–2023)', startYear: 2014, endYear: 2023 },
      { id: 't6-2', label: 'Next-Gen (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      { name: 'XLS 4x4 Diésel', displacementCc: '2000', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
      { name: 'XLT Bi-Turbo 4x4', displacementCc: '2000', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
      { name: 'Limited+ V6 4x4', displacementCc: '3000', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
      { name: 'Raptor V6 EcoBoost', displacementCc: '3000', fuelTypes: ['Gasolina'], bodywork: 'Pickup Doble Cabina' },
    ],
    displacementsCc: ['2000', '2200', '3000', '3200'],
    fuelTypes: ['Diésel', 'Gasolina'],
    defaultBodywork: 'Pickup Doble Cabina',
    colors: ['Blanco', 'Gris', 'Plata', 'Negro', 'Azul', 'Naranja'],
  },
  {
    id: 'nissan-frontier',
    categoryIds: ['pickup', 'camioneta'],
    vehicleType: 'carro',
    brand: 'Nissan',
    line: 'Frontier',
    aliases: ['NP300', 'Frontier PRO-4X'],
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'd23', label: '3rd Gen (NP300 D23 · 2015–2026)', startYear: 2015, endYear: 2026 },
    ],
    versions: [
      { name: 'XE 4x4 Diésel', displacementCc: '2500', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
      { name: 'LE 4x4 Diésel', displacementCc: '2500', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
      { name: 'PRO-4X 4x4', displacementCc: '2500', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
      { name: 'Gasolina 2.5', displacementCc: '2500', fuelTypes: ['Gasolina'], bodywork: 'Pickup Doble Cabina' },
    ],
    displacementsCc: ['2500'],
    fuelTypes: ['Diésel', 'Gasolina'],
    defaultBodywork: 'Pickup Doble Cabina',
    colors: ['Blanco', 'Plata', 'Gris', 'Negro', 'Rojo'],
  },
  {
    id: 'chevrolet-colorado',
    categoryIds: ['pickup', 'camioneta'],
    vehicleType: 'carro',
    brand: 'Chevrolet',
    line: 'Colorado',
    aliases: ['Colorado Z71', 'Colorado High Country'],
    startYear: 2018,
    endYear: 2026,
    generations: [
      { id: 'gen2', label: '2nd Gen (2018–2026)', startYear: 2018, endYear: 2026 },
    ],
    versions: [
      { name: 'LTZ 4x4 Diésel', displacementCc: '2800', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
      { name: 'Z71 4x4 Diésel', displacementCc: '2800', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
      { name: 'High Country 4x4', displacementCc: '2800', fuelTypes: ['Diésel'], bodywork: 'Pickup Doble Cabina' },
    ],
    displacementsCc: ['2800'],
    fuelTypes: ['Diésel'],
    defaultBodywork: 'Pickup Doble Cabina',
    colors: ['Blanco', 'Gris', 'Negro', 'Plata', 'Azul', 'Rojo'],
  },
  {
    id: 'ram-700',
    categoryIds: ['pickup'],
    vehicleType: 'carro',
    brand: 'RAM',
    line: '700',
    aliases: ['RAM 700 SLT', 'RAM 700 Laramie'],
    startYear: 2020,
    endYear: 2026,
    generations: [
      { id: 'gen2', label: '2nd Gen (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      { name: 'SLT Cabina Doble', displacementCc: '1300', fuelTypes: ['Gasolina'], bodywork: 'Pickup Doble Cabina' },
      { name: 'Bighorn', displacementCc: '1300', fuelTypes: ['Gasolina'], bodywork: 'Pickup Doble Cabina' },
      { name: 'Laramie Turbo', displacementCc: '1000', fuelTypes: ['Gasolina'], bodywork: 'Pickup Doble Cabina' },
    ],
    displacementsCc: ['1000', '1300'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Pickup Doble Cabina',
    colors: ['Blanco', 'Plata', 'Gris', 'Rojo', 'Negro'],
  },

  // =========================================================================
  // VEHÍCULOS ELÉCTRICOS (Colombia)
  // =========================================================================
  {
    id: 'byd-yuan-up',
    categoryIds: ['electrico', 'suv'],
    vehicleType: 'carro',
    brand: 'BYD',
    line: 'Yuan Up',
    aliases: ['Yuan UP', 'Atto 2', 'Yuan Up GS'],
    startYear: 2024,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      {
        name: 'GS 380 km',
        startYear: 2024,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Eléctrico Síncrono 130 kW (174 HP)',
        batteryCapacityKwh: '45.1 kWh (Blade LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV Compacto',
      },
      {
        name: 'GL 380 km',
        startYear: 2024,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Eléctrico Síncrono 130 kW (174 HP)',
        batteryCapacityKwh: '45.1 kWh (Blade LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV Compacto',
      },
    ],
    displacementsCc: [],
    fuelTypes: ['Eléctrico'],
    defaultBodywork: 'SUV Compacto',
    colors: ['Blanco', 'Gris', 'Verde', 'Beige / Champaña', 'Negro'],
  },
  {
    id: 'byd-yuan-plus',
    categoryIds: ['electrico', 'suv'],
    vehicleType: 'carro',
    brand: 'BYD',
    line: 'Yuan Plus',
    aliases: ['Atto 3', 'Yuan Plus EV'],
    startYear: 2022,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2022–2026)', startYear: 2022, endYear: 2026 },
    ],
    versions: [
      {
        name: 'GL 400 km',
        startYear: 2022,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Eléctrico 150 kW (201 HP)',
        batteryCapacityKwh: '49.9 kWh (Blade LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV',
      },
      {
        name: 'GS 480 km',
        startYear: 2022,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Eléctrico 150 kW (201 HP)',
        batteryCapacityKwh: '60.5 kWh (Blade LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV',
      },
    ],
    displacementsCc: [],
    fuelTypes: ['Eléctrico'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Gris', 'Azul', 'Rojo', 'Verde'],
  },
  {
    id: 'byd-seagull',
    categoryIds: ['electrico', 'automovil'],
    vehicleType: 'carro',
    brand: 'BYD',
    line: 'Seagull',
    aliases: ['Dolphin Mini'],
    startYear: 2024,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      {
        name: 'GL 300 km',
        startYear: 2024,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Eléctrico 55 kW (74 HP)',
        batteryCapacityKwh: '30.08 kWh (Blade LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'Hatchback',
      },
      {
        name: 'GS 400 km',
        startYear: 2024,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Eléctrico 55 kW (74 HP)',
        batteryCapacityKwh: '38.0 kWh (Blade LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'Hatchback',
      },
    ],
    displacementsCc: [],
    fuelTypes: ['Eléctrico'],
    defaultBodywork: 'Hatchback',
    colors: ['Verde Lima', 'Blanco', 'Negro', 'Azul Celeste'],
  },
  {
    id: 'byd-dolphin',
    categoryIds: ['electrico', 'automovil'],
    vehicleType: 'carro',
    brand: 'BYD',
    line: 'Dolphin',
    startYear: 2022,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2022–2026)', startYear: 2022, endYear: 2026 },
    ],
    versions: [
      {
        name: 'GL 405 km',
        startYear: 2022,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Eléctrico 70 kW (94 HP)',
        batteryCapacityKwh: '44.9 kWh (Blade LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'Hatchback',
      },
      {
        name: 'GS 405 km',
        startYear: 2022,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Eléctrico 70 kW (94 HP)',
        batteryCapacityKwh: '44.9 kWh (Blade LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'Hatchback',
      },
    ],
    displacementsCc: [],
    fuelTypes: ['Eléctrico'],
    defaultBodywork: 'Hatchback',
    colors: ['Gris', 'Blanco', 'Azul Celeste', 'Beige / Champaña'],
  },
  {
    id: 'byd-seal',
    categoryIds: ['electrico', 'automovil'],
    vehicleType: 'carro',
    brand: 'BYD',
    line: 'Seal',
    startYear: 2023,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2023–2026)', startYear: 2023, endYear: 2026 },
    ],
    versions: [
      {
        name: 'RWD',
        startYear: 2023,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Eléctrico RWD 230 kW (308 HP)',
        batteryCapacityKwh: '82.5 kWh (Blade LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'Sedán',
      },
      {
        name: 'AWD Performance',
        startYear: 2023,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Dual Motor AWD 390 kW (523 HP)',
        batteryCapacityKwh: '82.5 kWh (Blade LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'Sedán',
      },
    ],
    displacementsCc: [],
    fuelTypes: ['Eléctrico'],
    defaultBodywork: 'Sedán',
    colors: ['Negro', 'Blanco', 'Gris', 'Azul Celeste'],
  },
  {
    id: 'tesla-model-3',
    categoryIds: ['electrico', 'automovil'],
    vehicleType: 'carro',
    brand: 'Tesla',
    line: 'Model 3',
    startYear: 2018,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2018–2023)', startYear: 2018, endYear: 2023 },
      { id: 'highland', label: 'Highland Refresh (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      {
        name: 'RWD Standard Range',
        startYear: 2018,
        endYear: 2026,
        generationIds: ['gen1', 'highland'],
        engineSpec: 'Eléctrico RWD 208 kW (279 HP)',
        batteryCapacityKwh: '60 kWh (LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'Sedán',
      },
      {
        name: 'Long Range AWD',
        startYear: 2018,
        endYear: 2026,
        generationIds: ['gen1', 'highland'],
        engineSpec: 'Dual Motor AWD 366 kW (491 HP)',
        batteryCapacityKwh: '75 kWh',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'Sedán',
      },
      {
        name: 'Performance AWD',
        startYear: 2019,
        endYear: 2026,
        generationIds: ['gen1', 'highland'],
        engineSpec: 'Dual Motor AWD Performance 380 kW (510 HP)',
        batteryCapacityKwh: '79 kWh',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'Sedán',
      },
    ],
    displacementsCc: [],
    fuelTypes: ['Eléctrico'],
    defaultBodywork: 'Sedán',
    colors: ['Blanco Perla', 'Negro', 'Gris Oscuro', 'Azul', 'Rojo'],
  },
  {
    id: 'tesla-model-y',
    categoryIds: ['electrico', 'suv'],
    vehicleType: 'carro',
    brand: 'Tesla',
    line: 'Model Y',
    startYear: 2020,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2020–2024)', startYear: 2020, endYear: 2024 },
      { id: 'juniper', label: 'Juniper Refresh (2025–2026)', startYear: 2025, endYear: 2026 },
    ],
    versions: [
      {
        name: 'RWD',
        startYear: 2020,
        endYear: 2026,
        generationIds: ['gen1', 'juniper'],
        engineSpec: 'Eléctrico RWD 220 kW (295 HP)',
        batteryCapacityKwh: '60 kWh (LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV',
      },
      {
        name: 'Long Range AWD',
        startYear: 2020,
        endYear: 2026,
        generationIds: ['gen1', 'juniper'],
        engineSpec: 'Dual Motor AWD 378 kW (507 HP)',
        batteryCapacityKwh: '75 kWh',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV',
      },
      {
        name: 'Performance',
        startYear: 2020,
        endYear: 2026,
        generationIds: ['gen1', 'juniper'],
        engineSpec: 'Dual Motor AWD 393 kW (527 HP)',
        batteryCapacityKwh: '75 kWh',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV',
      },
    ],
    displacementsCc: [],
    fuelTypes: ['Eléctrico'],
    defaultBodywork: 'SUV',
    colors: ['Blanco Perla', 'Negro', 'Gris Oscuro', 'Plata', 'Rojo', 'Azul'],
  },
  {
    id: 'renault-kwid-etech',
    categoryIds: ['electrico'],
    vehicleType: 'carro',
    brand: 'Renault',
    line: 'Kwid E-Tech',
    aliases: ['Kwid Electrico'],
    startYear: 2023,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2023–2026)', startYear: 2023, endYear: 2026 },
    ],
    versions: [
      {
        name: 'E-Tech 100% Eléctrico',
        startYear: 2023,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Eléctrico 48 kW (65 HP)',
        batteryCapacityKwh: '26.8 kWh',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'Hatchback',
      },
    ],
    displacementsCc: [],
    fuelTypes: ['Eléctrico'],
    defaultBodywork: 'Hatchback',
    colors: ['Blanco', 'Plata', 'Verde'],
  },
  {
    id: 'volvo-ex30',
    categoryIds: ['electrico', 'suv'],
    vehicleType: 'carro',
    brand: 'Volvo',
    line: 'EX30',
    startYear: 2024,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      {
        name: 'Core',
        startYear: 2024,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Single Motor RWD 200 kW (272 HP)',
        batteryCapacityKwh: '51 kWh (LFP)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV',
      },
      {
        name: 'Plus',
        startYear: 2024,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Single Motor Extended Range 200 kW (272 HP)',
        batteryCapacityKwh: '69 kWh (NMC)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV',
      },
      {
        name: 'Ultra',
        startYear: 2024,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Single Motor Extended Range / Twin AWD',
        batteryCapacityKwh: '69 kWh (NMC)',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV',
      },
    ],
    displacementsCc: [],
    fuelTypes: ['Eléctrico'],
    defaultBodywork: 'SUV',
    colors: ['Azul Celeste', 'Blanco', 'Negro', 'Gris', 'Amarillo'],
  },
  {
    id: 'kia-ev6',
    categoryIds: ['electrico', 'suv'],
    vehicleType: 'carro',
    brand: 'Kia',
    line: 'EV6',
    startYear: 2023,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2023–2026)', startYear: 2023, endYear: 2026 },
    ],
    versions: [
      {
        name: 'GT-Line',
        startYear: 2023,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Eléctrico RWD 168 kW / AWD 239 kW',
        batteryCapacityKwh: '77.4 kWh',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV',
      },
      {
        name: 'GT AWD',
        startYear: 2023,
        endYear: 2026,
        generationIds: ['gen1'],
        engineSpec: 'Dual Motor AWD 430 kW (576 HP)',
        batteryCapacityKwh: '77.4 kWh',
        transmissions: ['Automática 1 vel. (Directa EV)'],
        fuelTypes: ['Eléctrico'],
        bodywork: 'SUV',
      },
    ],
    displacementsCc: [],
    fuelTypes: ['Eléctrico'],
    defaultBodywork: 'SUV',
    colors: ['Gris', 'Blanco', 'Negro', 'Rojo', 'Azul'],
  },

  // =========================================================================
  // VEHÍCULOS HÍBRIDOS ADICIONALES (Colombia)
  // =========================================================================
  {
    id: 'byd-song-plus-dmi',
    categoryIds: ['hibrido', 'suv'],
    vehicleType: 'carro',
    brand: 'BYD',
    line: 'Song Plus DM-i',
    aliases: ['Song Plus'],
    startYear: 2023,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen DM-i (2023–2026)', startYear: 2023, endYear: 2026 },
    ],
    versions: [
      { name: 'DM-i Híbrido Enchufable', displacementCc: '1500', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
    ],
    displacementsCc: ['1500'],
    fuelTypes: ['Híbrido'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Gris', 'Negro', 'Azul'],
  },
  {
    id: 'kia-niro',
    categoryIds: ['hibrido', 'suv'],
    vehicleType: 'carro',
    brand: 'Kia',
    line: 'Niro',
    aliases: ['Niro Hybrid'],
    startYear: 2018,
    endYear: 2026,
    generations: [
      { id: 'de', label: '1st Gen (DE · 2018–2022)', startYear: 2018, endYear: 2022 },
      { id: 'sg2', label: '2nd Gen (SG2 · 2023–2026)', startYear: 2023, endYear: 2026 },
    ],
    versions: [
      { name: 'Vibrant Híbrida', displacementCc: '1600', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
      { name: 'Zenith Híbrida', displacementCc: '1600', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
    ],
    displacementsCc: ['1600'],
    fuelTypes: ['Híbrido'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Gris', 'Negro', 'Verde', 'Azul'],
  },
  {
    id: 'hyundai-kona-hybrid',
    categoryIds: ['hibrido', 'suv'],
    vehicleType: 'carro',
    brand: 'Hyundai',
    line: 'Kona',
    aliases: ['Kona Hybrid'],
    startYear: 2020,
    endYear: 2026,
    generations: [
      { id: 'os', label: '1st Gen (OS · 2020–2023)', startYear: 2020, endYear: 2023 },
      { id: 'sx2', label: '2nd Gen (SX2 · 2024–2026)', startYear: 2024, endYear: 2026 },
    ],
    versions: [
      { name: 'Premium Híbrida', displacementCc: '1600', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
      { name: 'Limited Híbrida', displacementCc: '1600', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
    ],
    displacementsCc: ['1600'],
    fuelTypes: ['Híbrido'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Gris', 'Negro', 'Verde', 'Azul'],
  },
  {
    id: 'suzuki-grand-vitara-hybrid',
    categoryIds: ['hibrido', 'suv'],
    vehicleType: 'carro',
    brand: 'Suzuki',
    line: 'Grand Vitara Híbrida',
    aliases: ['Grand Vitara'],
    startYear: 2023,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: 'MHEV (2023–2026)', startYear: 2023, endYear: 2026 },
    ],
    versions: [
      { name: 'GL 4x2 MHEV', displacementCc: '1500', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
      { name: 'GLX AllGrip 4x4 MHEV', displacementCc: '1500', fuelTypes: ['Híbrido'], bodywork: 'SUV' },
    ],
    displacementsCc: ['1500'],
    fuelTypes: ['Híbrido'],
    defaultBodywork: 'SUV',
    colors: ['Blanco', 'Gris', 'Plata', 'Negro', 'Rojo', 'Azul'],
  },

  // =========================================================================
  // CAMIONES (Colombia)
  // =========================================================================
  {
    id: 'chevrolet-nhr',
    categoryIds: ['camion', 'comercial'],
    vehicleType: 'carro',
    brand: 'Chevrolet',
    line: 'NHR Reward',
    aliases: ['NHR'],
    startYear: 2012,
    endYear: 2026,
    generations: [
      { id: 'euro4', label: 'Euro IV (2015–2022)', startYear: 2015, endYear: 2022 },
      { id: 'euro6', label: 'Euro VI (2023–2026)', startYear: 2023, endYear: 2026 },
    ],
    versions: [
      { name: 'Chasis Cabinado', displacementCc: '2999', fuelTypes: ['Diésel'], bodywork: 'Camión Estacas' },
      { name: 'Furgón', displacementCc: '2999', fuelTypes: ['Diésel'], bodywork: 'Furgón' },
    ],
    displacementsCc: ['2999'],
    fuelTypes: ['Diésel'],
    defaultBodywork: 'Camión Furgón',
    colors: ['Blanco'],
  },
  {
    id: 'chevrolet-npr',
    categoryIds: ['camion'],
    vehicleType: 'carro',
    brand: 'Chevrolet',
    line: 'NPR Reward',
    aliases: ['NPR'],
    startYear: 2010,
    endYear: 2026,
    generations: [
      { id: 'euro4', label: 'Euro IV (2015–2022)', startYear: 2015, endYear: 2022 },
      { id: 'euro6', label: 'Euro VI (2023–2026)', startYear: 2023, endYear: 2026 },
    ],
    versions: [
      { name: 'Estacas', displacementCc: '5193', fuelTypes: ['Diésel'], bodywork: 'Camión Estacas' },
      { name: 'Furgón', displacementCc: '5193', fuelTypes: ['Diésel'], bodywork: 'Furgón' },
    ],
    displacementsCc: ['5193'],
    fuelTypes: ['Diésel'],
    defaultBodywork: 'Camión Furgón',
    colors: ['Blanco'],
  },
  {
    id: 'hino-dutro',
    categoryIds: ['camion'],
    vehicleType: 'carro',
    brand: 'Hino',
    line: 'Dutro Serie 300',
    aliases: ['Dutro', 'Dutro Pro', 'Dutro Max'],
    startYear: 2012,
    endYear: 2026,
    generations: [
      { id: 'serie300', label: 'Serie 300 (2012–2026)', startYear: 2012, endYear: 2026 },
    ],
    versions: [
      { name: 'Dutro City', displacementCc: '4009', fuelTypes: ['Diésel'], bodywork: 'Camión Furgón' },
      { name: 'Dutro Pro', displacementCc: '4009', fuelTypes: ['Diésel'], bodywork: 'Camión Estacas' },
      { name: 'Dutro Max', displacementCc: '4009', fuelTypes: ['Diésel'], bodywork: 'Camión Furgón' },
    ],
    displacementsCc: ['4009'],
    fuelTypes: ['Diésel'],
    defaultBodywork: 'Camión Furgón',
    colors: ['Blanco'],
  },
  {
    id: 'foton-aumark',
    categoryIds: ['camion'],
    vehicleType: 'carro',
    brand: 'Foton',
    line: 'Aumark',
    aliases: ['Aumark S', 'FHR', 'FKR'],
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'aumark-s', label: 'Aumark S (2018–2026)', startYear: 2018, endYear: 2026 },
    ],
    versions: [
      { name: 'FHR 2.8T', displacementCc: '2776', fuelTypes: ['Diésel'], bodywork: 'Camión Furgón' },
      { name: 'FPR 4.5T', displacementCc: '3760', fuelTypes: ['Diésel'], bodywork: 'Camión Estacas' },
    ],
    displacementsCc: ['2776', '3760'],
    fuelTypes: ['Diésel'],
    defaultBodywork: 'Camión Furgón',
    colors: ['Blanco'],
  },
  {
    id: 'kenworth-t800',
    categoryIds: ['camion'],
    vehicleType: 'carro',
    brand: 'Kenworth',
    line: 'T800',
    startYear: 2005,
    endYear: 2026,
    generations: [
      { id: 't800', label: 'T800 Tractocamión', startYear: 2005, endYear: 2026 },
    ],
    versions: [
      { name: 'Tractocamión 6x4', displacementCc: '14900', fuelTypes: ['Diésel'], bodywork: 'Tractocamión' },
      { name: 'Volqueta Dobletroque', displacementCc: '14900', fuelTypes: ['Diésel'], bodywork: 'Volqueta' },
    ],
    displacementsCc: ['14900', '11800'],
    fuelTypes: ['Diésel'],
    defaultBodywork: 'Tractocamión',
    colors: ['Blanco', 'Rojo', 'Azul', 'Negro'],
  },

  // =========================================================================
  // BUSES (Colombia)
  // =========================================================================
  {
    id: 'chevrolet-npr-buseton',
    categoryIds: ['bus'],
    vehicleType: 'carro',
    brand: 'Chevrolet',
    line: 'NPR / FRR Busetón',
    aliases: ['NPR Buseton', 'FRR Buseton'],
    startYear: 2012,
    endYear: 2026,
    generations: [
      { id: 'buseton', label: 'Chasis Busetón (2012–2026)', startYear: 2012, endYear: 2026 },
    ],
    versions: [
      { name: 'Busetón 28 Pasajeros', displacementCc: '5193', fuelTypes: ['Diésel'], bodywork: 'Busetón' },
      { name: 'FRR Busetón 34 Pasajeros', displacementCc: '5193', fuelTypes: ['Diésel'], bodywork: 'Busetón' },
    ],
    displacementsCc: ['5193'],
    fuelTypes: ['Diésel'],
    defaultBodywork: 'Busetón',
    colors: ['Blanco', 'Amarillo', 'Azul'],
  },
  {
    id: 'mercedes-benz-of1721',
    categoryIds: ['bus'],
    vehicleType: 'carro',
    brand: 'Mercedes-Benz',
    line: 'OF 1721 / O 500',
    aliases: ['OF 1721', 'O500'],
    startYear: 2012,
    endYear: 2026,
    generations: [
      { id: 'euro5-6', label: 'Euro V / Euro VI (2012–2026)', startYear: 2012, endYear: 2026 },
    ],
    versions: [
      { name: 'OF 1721 Urbano', displacementCc: '4800', fuelTypes: ['Diésel'], bodywork: 'Bus Urbano' },
      { name: 'O 500 RS Intermunicipal', displacementCc: '11967', fuelTypes: ['Diésel'], bodywork: 'Bus Intermunicipal' },
    ],
    displacementsCc: ['4800', '11967'],
    fuelTypes: ['Diésel'],
    defaultBodywork: 'Bus',
    colors: ['Blanco', 'Azul', 'Amarillo', 'Verde'],
  },
  {
    id: 'hino-fc9j-bus',
    categoryIds: ['bus'],
    vehicleType: 'carro',
    brand: 'Hino',
    line: 'FC9J / AK8J Bus',
    aliases: ['FC9J', 'AK8J'],
    startYear: 2014,
    endYear: 2026,
    generations: [
      { id: 'serie500', label: 'Serie 500 Bus (2014–2026)', startYear: 2014, endYear: 2026 },
    ],
    versions: [
      { name: 'FC9J Busetón', displacementCc: '5123', fuelTypes: ['Diésel'], bodywork: 'Busetón' },
      { name: 'AK8J Intermunicipal', displacementCc: '7684', fuelTypes: ['Diésel'], bodywork: 'Bus' },
    ],
    displacementsCc: ['5123', '7684'],
    fuelTypes: ['Diésel'],
    defaultBodywork: 'Bus',
    colors: ['Blanco', 'Azul', 'Rojo'],
  },
  {
    id: 'byd-k9-bus',
    categoryIds: ['bus', 'electrico'],
    vehicleType: 'carro',
    brand: 'BYD',
    line: 'K9 / B12 Eléctrico',
    aliases: ['K9', 'B12'],
    startYear: 2020,
    endYear: 2026,
    generations: [
      { id: 'ev-bus', label: '100% Eléctrico (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      { name: 'Bus Eléctrico Padrón 12m', fuelTypes: ['Eléctrico'], bodywork: 'Bus Urbano Eléctrico' },
    ],
    displacementsCc: [],
    fuelTypes: ['Eléctrico'],
    defaultBodywork: 'Bus Urbano Eléctrico',
    colors: ['Amarillo', 'Verde', 'Azul', 'Blanco'],
  },

  // =========================================================================
  // VEHÍCULOS COMERCIALES / VANS (Colombia)
  // =========================================================================
  {
    id: 'renault-kangoo',
    categoryIds: ['comercial'],
    vehicleType: 'carro',
    brand: 'Renault',
    line: 'Kangoo',
    aliases: ['Kangoo Express', 'Kangoo E-Tech'],
    startYear: 2014,
    endYear: 2026,
    generations: [
      { id: 'gen2', label: '2nd Gen (2014–2026)', startYear: 2014, endYear: 2026 },
    ],
    versions: [
      { name: 'Express 1.6 Gasolina', displacementCc: '1600', fuelTypes: ['Gasolina'], bodywork: 'Furgoneta' },
      { name: 'E-Tech Eléctrica', fuelTypes: ['Eléctrico'], bodywork: 'Furgoneta' },
    ],
    displacementsCc: ['1600'],
    fuelTypes: ['Gasolina', 'Eléctrico'],
    defaultBodywork: 'Furgoneta',
    colors: ['Blanco', 'Plata', 'Gris'],
  },
  {
    id: 'chevrolet-n400',
    categoryIds: ['comercial'],
    vehicleType: 'carro',
    brand: 'Chevrolet',
    line: 'N400',
    aliases: ['N400 Cargo', 'N400 Pasajeros'],
    startYear: 2020,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2020–2026)', startYear: 2020, endYear: 2026 },
    ],
    versions: [
      { name: 'Cargo', displacementCc: '1500', fuelTypes: ['Gasolina'], bodywork: 'Van de Carga' },
      { name: 'Pasajeros', displacementCc: '1500', fuelTypes: ['Gasolina'], bodywork: 'Van Pasajeros' },
    ],
    displacementsCc: ['1500'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Van de Carga',
    colors: ['Blanco', 'Plata'],
  },
  {
    id: 'mercedes-benz-sprinter',
    categoryIds: ['comercial'],
    vehicleType: 'carro',
    brand: 'Mercedes-Benz',
    line: 'Sprinter',
    aliases: ['Sprinter 416', 'Sprinter 516', 'Sprinter 417'],
    startYear: 2015,
    endYear: 2026,
    generations: [
      { id: 'vs30', label: 'VS30 (2019–2026)', startYear: 2019, endYear: 2026 },
    ],
    versions: [
      { name: '416 / 417 Furgón', displacementCc: '2143', fuelTypes: ['Diésel'], bodywork: 'Van de Carga' },
      { name: '516 / 517 Pasajeros', displacementCc: '2143', fuelTypes: ['Diésel'], bodywork: 'Microbús' },
    ],
    displacementsCc: ['1950', '2143'],
    fuelTypes: ['Diésel'],
    defaultBodywork: 'Van de Carga',
    colors: ['Blanco', 'Plata', 'Gris'],
  },
  {
    id: 'dfsk-k01-c35',
    categoryIds: ['comercial'],
    vehicleType: 'carro',
    brand: 'DFSK',
    line: 'C35 / K01S',
    aliases: ['C35', 'K01S', 'C37'],
    startYear: 2016,
    endYear: 2026,
    generations: [
      { id: 'gen1', label: '1st Gen (2016–2026)', startYear: 2016, endYear: 2026 },
    ],
    versions: [
      { name: 'C35 Panel Carga', displacementCc: '1500', fuelTypes: ['Gasolina'], bodywork: 'Van de Carga' },
      { name: 'K01S Mini Truck', displacementCc: '1300', fuelTypes: ['Gasolina'], bodywork: 'Mini Camión' },
    ],
    displacementsCc: ['1300', '1500'],
    fuelTypes: ['Gasolina'],
    defaultBodywork: 'Van de Carga',
    colors: ['Blanco', 'Plata'],
  },
  {
    id: 'ford-transit',
    categoryIds: ['comercial'],
    vehicleType: 'carro',
    brand: 'Ford',
    line: 'Transit',
    aliases: ['Transit Van', 'E-Transit'],
    startYear: 2018,
    endYear: 2026,
    generations: [
      { id: 'gen4', label: '4th Gen (2018–2026)', startYear: 2018, endYear: 2026 },
    ],
    versions: [
      { name: 'Van Carga Diésel', displacementCc: '2000', fuelTypes: ['Diésel'], bodywork: 'Van de Carga' },
      { name: 'E-Transit Eléctrica', fuelTypes: ['Eléctrico'], bodywork: 'Van de Carga' },
    ],
    displacementsCc: ['2000'],
    fuelTypes: ['Diésel', 'Eléctrico'],
    defaultBodywork: 'Van de Carga',
    colors: ['Blanco', 'Plata'],
  },
  ...COLOMBIAN_EXTENDED_VEHICLES,
] as const;

function normalizeText(raw: string | null | undefined): string {
  return String(raw ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCompact(raw: string | null | undefined): string {
  return normalizeText(raw).replace(/[^a-z0-9]/g, '');
}

export function getCatalogCategoryById(
  categoryId: string | null | undefined
): VehicleCatalogCategoryOption | undefined {
  if (!categoryId) return undefined;
  return COLOMBIAN_VEHICLE_CATEGORIES.find((c) => c.id === categoryId);
}

/**
 * Maps legacy Troppa category IDs (e.g. 'campero', 'carga') to the canonical
 * 10-category Colombian catalog IDs without breaking saved data.
 */
export function normalizeCatalogCategoryId(
  rawId: string | null | undefined
): VehicleCatalogCategoryId | '' {
  const norm = normalizeText(rawId);
  if (!norm) return '';
  if (norm === 'campero') return 'suv';
  if (norm === 'carga') return 'pickup';
  const exact = COLOMBIAN_VEHICLE_CATEGORIES.find(
    (c) => c.id === norm || normalizeText(c.label) === norm
  );
  if (exact) return exact.id;
  if (norm.includes('moto')) return 'motocicleta';
  if (norm.includes('electric')) return 'electrico';
  if (norm.includes('hibrid')) return 'hibrido';
  if (norm.includes('pick') || norm.includes('platon')) return 'pickup';
  if (norm.includes('suv')) return 'suv';
  if (norm.includes('camioneta')) return 'camioneta';
  if (norm.includes('camion') || norm.includes('tracto')) return 'camion';
  if (norm.includes('bus') || norm.includes('microbus')) return 'bus';
  if (norm.includes('comercial') || norm.includes('furgon') || norm.includes('van')) return 'comercial';
  if (norm.includes('auto') || norm.includes('sedan') || norm.includes('hatch')) return 'automovil';
  return '';
}

export function getCatalogBrandsByCategory(
  categoryId: string | null | undefined
): string[] {
  const normalizedCat = normalizeCatalogCategoryId(categoryId);
  const filtered = normalizedCat
    ? COLOMBIAN_VEHICLE_CATALOG.filter((m) => m.categoryIds.includes(normalizedCat))
    : COLOMBIAN_VEHICLE_CATALOG;
  const set = new Set<string>();
  for (const item of filtered) {
    set.add(item.brand);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
}

export function getCatalogLinesByCategoryAndBrand(
  categoryId: string | null | undefined,
  brand: string | null | undefined
): VehicleCatalogModelEntry[] {
  const brandNorm = normalizeText(brand);
  if (!brandNorm) return [];
  const normalizedCat = normalizeCatalogCategoryId(categoryId);
  return COLOMBIAN_VEHICLE_CATALOG.filter((item) => {
    const brandMatches = normalizeText(item.brand) === brandNorm;
    if (!brandMatches) return false;
    if (!normalizedCat) return true;
    return item.categoryIds.includes(normalizedCat);
  }).sort((a, b) => a.line.localeCompare(b.line, 'es'));
}

export interface CatalogModelDetailOptions {
  model: VehicleCatalogModelEntry | null;
  years: string[];
  generations: VehicleCatalogGeneration[];
  versions: VehicleCatalogVersion[];
  engineSpecs: string[];
  displacementsCc: string[];
  batteryCapacitiesKwh: string[];
  transmissions: string[];
  fuelTypes: string[];
  bodyworks: string[];
  colors: string[];
  bodywork: string;
}

function versionMatchesYearAndGeneration(
  v: VehicleCatalogVersion,
  selectedYearNum: number,
  selectedGenId: string | null
): boolean {
  if (Number.isFinite(selectedYearNum) && selectedYearNum >= 1970) {
    if (typeof v.startYear === 'number' && selectedYearNum < v.startYear) return false;
    if (typeof v.endYear === 'number' && selectedYearNum > v.endYear) return false;
  }
  if (selectedGenId && Array.isArray(v.generationIds) && v.generationIds.length > 0) {
    if (!v.generationIds.includes(selectedGenId)) return false;
  }
  return true;
}

function inferDefaultTransmissions(model: VehicleCatalogModelEntry): string[] {
  if (model.vehicleType === 'moto') {
    if (model.fuelTypes.includes('Eléctrico') && model.fuelTypes.length === 1) {
      return ['Automática directa EV'];
    }
    if (normalizeText(model.defaultBodywork).includes('scooter')) {
      return ['Automática CVT'];
    }
    return ['Mecánica 6 vel.', 'Mecánica 5 vel.'];
  }
  if (model.fuelTypes.includes('Eléctrico') && model.fuelTypes.length === 1) {
    return ['Automática 1 vel. (Directa EV)'];
  }
  if (model.fuelTypes.includes('Híbrido')) {
    return ['Automática e-CVT / 6 vel.', 'CVT'];
  }
  return ['Automática 6 vel.', 'Mecánica 6 vel.', 'Mecánica 5 vel.', 'CVT'];
}

export function getCatalogModelDetails(params: {
  categoryId?: string | null;
  brand?: string | null;
  line?: string | null;
  year?: string | null;
  generation?: string | null;
  version?: string | null;
}): CatalogModelDetailOptions {
  const brandNorm = normalizeText(params.brand);
  const lineNorm = normalizeText(params.line);
  const lineCompact = normalizeCompact(params.line);
  const normalizedCat = normalizeCatalogCategoryId(params.categoryId);

  const matchesLine = (item: VehicleCatalogModelEntry): boolean => {
    if (normalizeText(item.line) === lineNorm || (lineCompact && normalizeCompact(item.line) === lineCompact)) {
      return true;
    }
    return (item.aliases ?? []).some(
      (a) => normalizeText(a) === lineNorm || (lineCompact && normalizeCompact(a) === lineCompact)
    );
  };

  const model =
    COLOMBIAN_VEHICLE_CATALOG.find((item) => {
      if (brandNorm && normalizeText(item.brand) !== brandNorm) return false;
      if (!matchesLine(item)) return false;
      if (normalizedCat && !item.categoryIds.includes(normalizedCat)) {
        return false;
      }
      return true;
    }) ??
    COLOMBIAN_VEHICLE_CATALOG.find(
      (item) => brandNorm && normalizeText(item.brand) === brandNorm && matchesLine(item)
    ) ??
    null;

  if (!model) {
    const currentYear = Math.max(new Date().getFullYear() + 1, 2026);
    const defaultYears: string[] = [];
    for (let y = currentYear; y >= 1970; y -= 1) {
      defaultYears.push(String(y));
    }
    const cat = getCatalogCategoryById(normalizedCat);
    const isMoto = cat?.vehicleType === 'moto';
    return {
      model: null,
      years: defaultYears,
      generations: [],
      versions: [],
      engineSpecs: [],
      displacementsCc: [],
      batteryCapacitiesKwh: [],
      transmissions: isMoto
        ? [...COLOMBIAN_STANDARD_TRANSMISSIONS_MOTO]
        : [...COLOMBIAN_STANDARD_TRANSMISSIONS_CAR],
      fuelTypes: [...COLOMBIAN_STANDARD_FUEL_TYPES],
      bodyworks: isMoto
        ? [...COLOMBIAN_STANDARD_BODYWORKS_MOTO]
        : [...COLOMBIAN_STANDARD_BODYWORKS_CAR],
      colors: [...COLOMBIAN_STANDARD_COLORS],
      bodywork: cat?.defaultBodywork ?? '',
    };
  }

  const maxY = Math.min(Math.max(model.endYear, model.startYear), Math.max(new Date().getFullYear() + 1, 2026));
  const years: string[] = [];
  for (let y = maxY; y >= model.startYear; y -= 1) {
    years.push(String(y));
  }

  const selectedYearNum = Number(String(params.year ?? '').replace(/\D/g, ''));
  const hasValidYear = Number.isFinite(selectedYearNum) && selectedYearNum >= 1970;
  const matchingGens = hasValidYear
    ? model.generations.filter(
        (g) => selectedYearNum >= g.startYear && selectedYearNum <= g.endYear
      )
    : model.generations;
  const generations = matchingGens.length > 0 ? matchingGens : model.generations;

  const genNorm = normalizeText(params.generation);
  const selectedGen = genNorm
    ? generations.find(
        (g) => normalizeText(g.label) === genNorm || normalizeText(g.id) === genNorm
      ) ?? null
    : generations.length === 1 && hasValidYear
      ? generations[0]
      : null;

  // Strictly filter versions by selected year & generation to block impossible combinations
  const filteredVersions = model.versions.filter((v) =>
    versionMatchesYearAndGeneration(v, hasValidYear ? selectedYearNum : NaN, selectedGen?.id ?? null)
  );
  const versions = filteredVersions.length > 0 ? filteredVersions : model.versions;

  const versionNorm = normalizeText(params.version);
  const selectedVersion = versionNorm
    ? versions.find((v) => normalizeText(v.name) === versionNorm) ?? null
    : null;

  const activeVersions = selectedVersion ? [selectedVersion] : versions;

  const engineSet = new Set<string>();
  const displacementsSet = new Set<string>();
  const batterySet = new Set<string>();
  const transmissionsSet = new Set<string>();
  const fuelSet = new Set<string>();
  const bodyworksSet = new Set<string>();

  for (const v of activeVersions) {
    if (v.engineSpec) engineSet.add(v.engineSpec);
    if (v.displacementCc) displacementsSet.add(v.displacementCc);
    if (v.batteryCapacityKwh) batterySet.add(v.batteryCapacityKwh);
    if (v.transmissions?.length) {
      for (const tr of v.transmissions) transmissionsSet.add(tr);
    }
    if (v.fuelTypes?.length) {
      for (const f of v.fuelTypes) fuelSet.add(f);
    }
    if (v.bodywork) bodyworksSet.add(v.bodywork);
  }

  if (displacementsSet.size === 0 && !fuelSet.has('Eléctrico')) {
    for (const cc of model.displacementsCc) displacementsSet.add(cc);
  }
  if (fuelSet.size === 0) {
    for (const f of model.fuelTypes) fuelSet.add(f);
  }
  if (transmissionsSet.size === 0) {
    for (const tr of inferDefaultTransmissions(model)) transmissionsSet.add(tr);
  }
  if (model.defaultBodywork) bodyworksSet.add(model.defaultBodywork);

  const colorSet = new Set<string>(model.colors ?? []);
  for (const std of COLOMBIAN_STANDARD_COLORS) {
    colorSet.add(std);
  }

  return {
    model,
    years,
    generations,
    versions,
    engineSpecs: Array.from(engineSet),
    displacementsCc: Array.from(displacementsSet),
    batteryCapacitiesKwh: Array.from(batterySet),
    transmissions: Array.from(transmissionsSet),
    fuelTypes: Array.from(fuelSet),
    bodyworks: Array.from(bodyworksSet),
    colors: Array.from(colorSet),
    bodywork: selectedVersion?.bodywork || Array.from(bodyworksSet)[0] || model.defaultBodywork,
  };
}

export interface CatalogCombinationValidationResult {
  valid: boolean;
  isCatalogModel: boolean;
  reason?: string;
}

/**
 * Prevents impossible combinations (brand vs category, line vs brand, year outside
 * real production span, generation outside year, or version unavailable for year/gen).
 */
export function validateCatalogCombination(params: {
  categoryId?: string | null;
  brand?: string | null;
  line?: string | null;
  year?: string | null;
  generation?: string | null;
  version?: string | null;
}): CatalogCombinationValidationResult {
  const details = getCatalogModelDetails({
    categoryId: params.categoryId,
    brand: params.brand,
    line: params.line,
  });
  const model = details.model;
  if (!model) {
    return { valid: true, isCatalogModel: false };
  }

  const normalizedCat = normalizeCatalogCategoryId(params.categoryId);
  if (normalizedCat && !model.categoryIds.includes(normalizedCat)) {
    return {
      valid: false,
      isCatalogModel: true,
      reason: `${model.brand} ${model.line} no corresponde a la categoría seleccionada.`,
    };
  }

  const yearStr = String(params.year ?? '').replace(/\D/g, '');
  if (yearStr.length === 4) {
    const yearNum = Number(yearStr);
    if (yearNum < model.startYear || yearNum > Math.max(model.endYear, 2026)) {
      return {
        valid: false,
        isCatalogModel: true,
        reason: `${model.brand} ${model.line} en Colombia está disponible entre ${model.startYear} y ${model.endYear}.`,
      };
    }

    const genNorm = normalizeText(params.generation);
    if (genNorm && model.generations.length > 0) {
      const matchedGen = model.generations.find(
        (g) => normalizeText(g.label) === genNorm || normalizeText(g.id) === genNorm
      );
      if (matchedGen && (yearNum < matchedGen.startYear || yearNum > matchedGen.endYear)) {
        return {
          valid: false,
          isCatalogModel: true,
          reason: `La generación ${matchedGen.label} no corresponde al año ${yearNum}.`,
        };
      }
    }

    const verNorm = normalizeText(params.version);
    if (verNorm && model.versions.length > 0) {
      const scopedDetails = getCatalogModelDetails({
        categoryId: params.categoryId,
        brand: params.brand,
        line: params.line,
        year: yearStr,
        generation: params.generation,
      });
      const versionAllowed = scopedDetails.versions.some(
        (v) => normalizeText(v.name) === verNorm
      );
      if (!versionAllowed) {
        return {
          valid: false,
          isCatalogModel: true,
          reason: `La versión "${params.version}" no existe para ${model.brand} ${model.line} ${yearStr}.`,
        };
      }
    }
  }

  return { valid: true, isCatalogModel: true };
}

export interface CatalogSearchMatch {
  model: VehicleCatalogModelEntry;
  primaryCategoryId: VehicleCatalogCategoryId;
  matchedVersion?: string;
  matchedEngineSpec?: string;
  matchedDisplacementCc?: string;
  matchedFuelType?: string;
  matchedTransmission?: string;
  matchedBatteryCapacityKwh?: string;
  matchedBodywork?: string;
}

/**
 * Searches commercial references across brand, line, aliases, and versions in Colombia
 * with accent/hyphen/space normalization and scored version ranking.
 */
export function searchCatalogModels(
  query: string,
  options?: { categoryId?: string | null; brand?: string | null; limit?: number }
): CatalogSearchMatch[] {
  const q = normalizeText(query);
  const qCompact = normalizeCompact(query);
  const normalizedCat = normalizeCatalogCategoryId(options?.categoryId);
  const brandNorm = normalizeText(options?.brand);
  const limit = Math.min(50, Math.max(1, options?.limit ?? 20));

  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const results: Array<{ score: number; match: CatalogSearchMatch }> = [];

  for (const item of COLOMBIAN_VEHICLE_CATALOG) {
    if (normalizedCat && !item.categoryIds.includes(normalizedCat)) continue;
    if (brandNorm && normalizeText(item.brand) !== brandNorm) continue;

    const primaryCategoryId =
      normalizedCat && item.categoryIds.includes(normalizedCat)
        ? normalizedCat
        : item.categoryIds[0];

    if (tokens.length === 0) {
      results.push({ score: 1, match: { model: item, primaryCategoryId } });
      continue;
    }

    const brandText = normalizeText(item.brand);
    const lineText = normalizeText(item.line);
    const aliasText = (item.aliases ?? []).map(normalizeText).join(' ');
    const versionInfos = item.versions.map((v) => ({
      v,
      norm: normalizeText(v.name),
      compact: normalizeCompact(v.name),
      extraNorm: normalizeText(`${v.name} ${v.engineSpec ?? ''} ${v.fuelTypes.join(' ')} ${v.bodywork}`),
    }));

    const fullHaystack = `${brandText} ${lineText} ${aliasText} ${item.fuelTypes.map(normalizeText).join(' ')} ${versionInfos
      .map((x) => x.extraNorm)
      .join(' ')}`;
    const fullCompact = normalizeCompact(fullHaystack);

    const allTokensMatch = tokens.every(
      (t) => fullHaystack.includes(t) || (t.length >= 2 && fullCompact.includes(normalizeCompact(t)))
    );
    if (!allTokensMatch) continue;

    // Identify tokens not already satisfied by brand + line alone (these target a specific version/trim/fuel)
    const baseModelText = `${brandText} ${lineText}`;
    const baseModelTokens = baseModelText.split(/\s+/).filter(Boolean);
    const baseModelCompact = normalizeCompact(baseModelText);
    const extraTokens = tokens.filter((t) => {
      if (baseModelTokens.includes(t)) return false;
      if (t.length >= 3 && (baseModelTokens.some((bt) => bt.includes(t)) || baseModelCompact.includes(normalizeCompact(t)))) {
        return false;
      }
      return true;
    });

    let score = 10;
    const brandLine = `${brandText} ${lineText}`;
    if (lineText === q || brandLine === q || normalizeCompact(brandLine) === qCompact) {
      score += 120;
    } else if (lineText.startsWith(q) || brandLine.startsWith(q)) {
      score += 70;
    } else if (tokens.every((t) => baseModelTokens.includes(t) || (t.length >= 3 && baseModelCompact.includes(normalizeCompact(t))))) {
      score += 45;
    }

    // Score each version by how many query/extra tokens it matches (preferring exact trim matches like "320i M Sport" or "Premier")
    let bestVer: VehicleCatalogVersion | undefined;
    let bestVerScore = 0;
    for (const info of versionInfos) {
      let vScore = 0;
      const vTokens = info.norm.split(/\s+/).filter(Boolean);
      for (const et of extraTokens) {
        if (vTokens.includes(et)) vScore += 18;
        else if (et.length >= 2 && (info.norm.includes(et) || info.compact.includes(normalizeCompact(et)))) {
          vScore += 10;
        } else if (et.length >= 2 && info.extraNorm.includes(et)) {
          vScore += 4;
        }
      }
      if (extraTokens.length === 0) {
        for (const t of tokens) {
          if (vTokens.includes(t) && !baseModelTokens.includes(t)) vScore += 12;
        }
      }
      // Bonus if the entire remaining phrase matches or appears in the version name
      if (extraTokens.length >= 2) {
        const extraPhrase = extraTokens.join(' ');
        if (info.norm === extraPhrase) vScore += 45;
        else if (info.norm.includes(extraPhrase)) vScore += 25;
        else if (extraTokens.every((et) => vTokens.includes(et) || (et.length >= 2 && (info.norm.includes(et) || info.extraNorm.includes(et))))) {
          vScore += 15;
        }
      } else if (extraTokens.length === 1 && info.norm === extraTokens[0]) {
        vScore += 30;
      }
      if (vScore > bestVerScore) {
        bestVerScore = vScore;
        bestVer = info.v;
      }
    }

    if (bestVerScore > 0) {
      score += Math.min(80, bestVerScore);
    }

    // Detect if query explicitly asks for hybrid/electric so we pick the right primary category & fuel
    const wantsHybrid = tokens.some((t) => t.startsWith('hibrid') || t.startsWith('hybrid'));
    const wantsElectric = tokens.some((t) => t.startsWith('electr') || t === 'ev');
    const resolvedCategoryId: VehicleCatalogCategoryId =
      normalizedCat && item.categoryIds.includes(normalizedCat)
        ? normalizedCat
        : wantsElectric && item.categoryIds.includes('electrico')
          ? 'electrico'
          : wantsHybrid && item.categoryIds.includes('hibrido')
            ? 'hibrido'
            : primaryCategoryId;

    const matchedFuelType = wantsHybrid && (bestVer?.fuelTypes.includes('Híbrido') || item.fuelTypes.includes('Híbrido'))
      ? 'Híbrido'
      : wantsElectric && (bestVer?.fuelTypes.includes('Eléctrico') || item.fuelTypes.includes('Eléctrico'))
        ? 'Eléctrico'
        : bestVer?.fuelTypes[0] ?? (item.fuelTypes.length === 1 ? item.fuelTypes[0] : undefined);

    results.push({
      score,
      match: {
        model: item,
        primaryCategoryId: resolvedCategoryId,
        matchedVersion: bestVer?.name,
        matchedEngineSpec: bestVer?.engineSpec,
        matchedDisplacementCc: bestVer?.displacementCc,
        matchedFuelType,
        matchedTransmission: bestVer?.transmissions?.[0],
        matchedBatteryCapacityKwh: bestVer?.batteryCapacityKwh,
        matchedBodywork: bestVer?.bodywork ?? item.defaultBodywork,
      },
    });
  }

  return results
    .sort((a, b) => b.score - a.score || a.match.model.line.localeCompare(b.match.model.line, 'es'))
    .slice(0, limit)
    .map((r) => r.match);
}

export interface PlacApiCatalogMappingResult {
  matchedCatalogModel: VehicleCatalogModelEntry | null;
  categoryId: VehicleCatalogCategoryId;
  brand: string;
  line: string;
  year: string;
  generation: string;
  version: string; // Empty if PlacApi did not provide an explicit version (never invented!)
  engineSpec: string;
  displacementCc: string;
  batteryCapacityKwh: string;
  transmission: string;
  fuelType: string;
  bodywork: string;
  color: string;
  isManualLine: boolean;
}

/**
 * Maps real PlacApi vehicle fields onto Troppa's dependent catalog selectors without
 * overwriting verified data with generic values or inventing missing versions.
 */
export function matchPlacApiToCatalog(input: {
  vehicleType?: string | null;
  vehicleClassLabel?: string | null;
  brand?: string | null;
  line?: string | null;
  year?: string | null;
  color?: string | null;
  bodywork?: string | null;
  fuelType?: string | null;
  displacementCc?: string | number | null;
  fasecoldaReferencia?: string | null;
}): PlacApiCatalogMappingResult {
  const rawBrand = String(input.brand ?? '').trim();
  const rawLine = String(input.line ?? '').trim();
  const rawYear = String(input.year ?? '').replace(/[^0-9]/g, '').slice(0, 4);
  const rawColor = String(input.color ?? '').trim();
  const rawBodywork = String(input.bodywork ?? '').trim();
  const rawFuel = String(input.fuelType ?? '').trim();
  const rawCc =
    input.displacementCc !== null && input.displacementCc !== undefined
      ? String(input.displacementCc).replace(/[^0-9]/g, '')
      : '';

  const brandNorm = normalizeText(rawBrand);
  const lineNorm = normalizeText(rawLine);

  let matchedModel: VehicleCatalogModelEntry | null = null;
  if (brandNorm && lineNorm) {
    matchedModel =
      COLOMBIAN_VEHICLE_CATALOG.find((item) => {
        const bNorm = normalizeText(item.brand);
        const brandOk =
          bNorm === brandNorm ||
          (brandNorm === 'bmw' && bNorm === 'bmw motorrad' && normalizeText(input.vehicleType) === 'moto') ||
          bNorm.startsWith(brandNorm) ||
          brandNorm.startsWith(bNorm);
        if (!brandOk) return false;
        const lNorm = normalizeText(item.line);
        if (lNorm === lineNorm || lineNorm.includes(lNorm) || lNorm.includes(lineNorm)) {
          return true;
        }
        return (item.aliases ?? []).some((a) => {
          const an = normalizeText(a);
          return an === lineNorm || lineNorm.includes(an);
        });
      }) ?? null;
  }

  let categoryId: VehicleCatalogCategoryId = 'automovil';
  if (matchedModel) {
    const fuelNorm = normalizeText(rawFuel);
    if (fuelNorm.includes('electr') && matchedModel.categoryIds.includes('electrico')) {
      categoryId = 'electrico';
    } else if (fuelNorm.includes('hibrid') && matchedModel.categoryIds.includes('hibrido')) {
      categoryId = 'hibrido';
    } else {
      categoryId = matchedModel.categoryIds[0];
    }
  } else {
    const inferredCat =
      normalizeCatalogCategoryId(input.fuelType) ||
      normalizeCatalogCategoryId(input.vehicleClassLabel) ||
      normalizeCatalogCategoryId(input.bodywork) ||
      (normalizeText(input.vehicleType) === 'moto' ? 'motocicleta' : 'automovil');
    categoryId = inferredCat || 'automovil';
  }

  let detectedVersionObj: VehicleCatalogVersion | null = null;
  if (matchedModel) {
    const versionSource = normalizeText(`${rawLine} ${input.fasecoldaReferencia ?? ''}`);
    detectedVersionObj =
      matchedModel.versions.find((v) => versionSource.includes(normalizeText(v.name))) ?? null;
  }

  const yearNum = Number(rawYear);
  const matchedGen =
    matchedModel && Number.isFinite(yearNum) && yearNum >= 1970
      ? matchedModel.generations.find(
          (g) => yearNum >= g.startYear && yearNum <= g.endYear
        )?.label ?? ''
      : '';

  return {
    matchedCatalogModel: matchedModel,
    categoryId,
    brand: matchedModel?.brand ?? rawBrand,
    line: matchedModel?.line ?? rawLine,
    year: rawYear,
    generation: matchedGen,
    version: detectedVersionObj?.name ?? '',
    engineSpec: detectedVersionObj?.engineSpec ?? '',
    displacementCc:
      rawCc ||
      detectedVersionObj?.displacementCc ||
      (matchedModel?.displacementsCc.length === 1 ? matchedModel.displacementsCc[0] : ''),
    batteryCapacityKwh: detectedVersionObj?.batteryCapacityKwh ?? '',
    transmission: detectedVersionObj?.transmissions?.[0] ?? '',
    fuelType: rawFuel || (matchedModel?.fuelTypes.length === 1 ? matchedModel.fuelTypes[0] : ''),
    bodywork: rawBodywork || detectedVersionObj?.bodywork || matchedModel?.defaultBodywork || '',
    color: rawColor,
    isManualLine: Boolean(rawLine && !matchedModel),
  };
}
