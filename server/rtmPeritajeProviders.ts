import {
  COLOMBIAN_CITIES,
  validateColombianPlate,
  type ColombianCityCode,
} from '../src/utils/garageLogic.ts';
import { isSafeProviderHttpsUrl } from './insuranceProviders.ts';
import { isPlacApiConfigured } from './placapiProvider.ts';

export type RtmIntegrationStatus = 'configured' | 'pending_credentials';
export type PeritajeVehicleClass = 'carro' | 'camioneta' | 'moto';
export type PeritajePlanTier = 'basico' | 'completo' | 'premium';

export interface AuthorizedCdaCenter {
  id: string;
  name: string;
  network: string;
  cityCode: ColombianCityCode;
  cityLabel: string;
  zone: string;
  address: string;
  latitude: number;
  longitude: number;
  vehicleClasses: PeritajeVehicleClass[];
  runtRegistryNote: string;
  officialPortalUrl: string;
  availabilityStatus: 'pending_provider_api';
  livePriceCop: null;
  pricingNote: string;
  integrationStatus: RtmIntegrationStatus;
}

export interface AuthorizedPeritajeProvider {
  id: string;
  name: string;
  shortName: string;
  coverage: string;
  vehicleClasses: PeritajeVehicleClass[];
  officialPortalUrl: string;
  integrationStatus: RtmIntegrationStatus;
  integrationNote: string;
}

interface CdaDefinition
  extends Omit<
    AuthorizedCdaCenter,
    'availabilityStatus' | 'livePriceCop' | 'pricingNote' | 'integrationStatus'
  > {
  apiUrlEnv: string;
  apiKeyEnv: string;
}

interface PeritajeProviderDefinition
  extends Omit<AuthorizedPeritajeProvider, 'integrationStatus' | 'integrationNote'> {
  apiUrlEnv: string;
  apiKeyEnv: string;
}

export const RUNT_RTM_CONSULTATION_URL =
  'https://www.runt.gov.co/consultaCiudadana/#/consultaVehiculo';
export const RUNT_CDA_DIRECTORY_URL = 'https://www.runt.gov.co/directorio-de-actores';

const CDA_DEFINITIONS: CdaDefinition[] = [
  {
    id: 'cda_automas_bogota_norte',
    name: 'CDA Automás · Sede Calle 134 / Norte',
    network: 'Automás',
    cityCode: 'bogota',
    cityLabel: 'Bogotá D.C.',
    zone: 'Usaquén / Norte',
    address: 'Corredor Autopista Norte · Consultar sede exacta en portal oficial Automás',
    latitude: 4.7168,
    longitude: -74.0532,
    vehicleClasses: ['carro', 'camioneta', 'moto'],
    runtRegistryNote: 'Verificar habilitación vigente en Directorio de Actores RUNT',
    officialPortalUrl: 'https://www.automas.com.co/',
    apiUrlEnv: 'CDA_AUTOMAS_API_URL',
    apiKeyEnv: 'CDA_AUTOMAS_API_KEY',
  },
  {
    id: 'cda_diagnostiya_bogota_centro',
    name: 'CDA Diagnostiyá · Sede Av. Boyacá / Occidente',
    network: 'Diagnostiyá',
    cityCode: 'bogota',
    cityLabel: 'Bogotá D.C.',
    zone: 'Engativá / Occidente',
    address: 'Corredor Av. Boyacá · Consultar dirección exacta en portal oficial Diagnostiyá',
    latitude: 4.6822,
    longitude: -74.0935,
    vehicleClasses: ['carro', 'camioneta', 'moto'],
    runtRegistryNote: 'Verificar habilitación vigente en Directorio de Actores RUNT',
    officialPortalUrl: 'https://diagnostiya.com/',
    apiUrlEnv: 'CDA_DIAGNOSTIYA_API_URL',
    apiKeyEnv: 'CDA_DIAGNOSTIYA_API_KEY',
  },
  {
    id: 'cda_bogota_sur_carrera30',
    name: 'CDA Red Nacional · Sector Carrera 30 / Sur',
    network: 'Red CDA RUNT',
    cityCode: 'bogota',
    cityLabel: 'Bogotá D.C.',
    zone: 'Puente Aranda / Sur',
    address: 'Corredor NQS / Carrera 30 · Consultar sedes habilitadas en RUNT',
    latitude: 4.6145,
    longitude: -74.1012,
    vehicleClasses: ['carro', 'camioneta', 'moto'],
    runtRegistryNote: 'Consulta oficial de centros habilitados en RUNT',
    officialPortalUrl: RUNT_CDA_DIRECTORY_URL,
    apiUrlEnv: 'CDA_NETWORK_API_URL',
    apiKeyEnv: 'CDA_NETWORK_API_KEY',
  },
  {
    id: 'cda_medellin_poblado',
    name: 'CDA Automás · Valle de Aburrá / Medellín',
    network: 'Automás',
    cityCode: 'medellin',
    cityLabel: 'Medellín / Valle de Aburrá',
    zone: 'Av. Las Vegas / Sur',
    address: 'Corredor Av. Las Vegas · Confirmar sede vigente en Automás / RUNT',
    latitude: 6.2116,
    longitude: -75.5762,
    vehicleClasses: ['carro', 'camioneta', 'moto'],
    runtRegistryNote: 'Verificar habilitación vigente en Directorio de Actores RUNT',
    officialPortalUrl: 'https://www.automas.com.co/',
    apiUrlEnv: 'CDA_AUTOMAS_API_URL',
    apiKeyEnv: 'CDA_AUTOMAS_API_KEY',
  },
  {
    id: 'cda_cali_sur',
    name: 'CDA Red Valle · Santiago de Cali',
    network: 'Red CDA RUNT',
    cityCode: 'cali',
    cityLabel: 'Cali',
    zone: 'Sur / Autopista Suroriental',
    address: 'Corredor Autopista Suroriental · Consultar sedes habilitadas en RUNT',
    latitude: 3.4138,
    longitude: -76.5335,
    vehicleClasses: ['carro', 'camioneta', 'moto'],
    runtRegistryNote: 'Consulta oficial de centros habilitados en RUNT',
    officialPortalUrl: RUNT_CDA_DIRECTORY_URL,
    apiUrlEnv: 'CDA_NETWORK_API_URL',
    apiKeyEnv: 'CDA_NETWORK_API_KEY',
  },
  {
    id: 'cda_barranquilla_norte',
    name: 'CDA Red Atlántico · Barranquilla',
    network: 'Red CDA RUNT',
    cityCode: 'barranquilla',
    cityLabel: 'Barranquilla',
    zone: 'Vía 40 / Norte',
    address: 'Corredor Vía 40 · Consultar sedes habilitadas en RUNT',
    latitude: 10.9964,
    longitude: -74.7962,
    vehicleClasses: ['carro', 'camioneta', 'moto'],
    runtRegistryNote: 'Consulta oficial de centros habilitados en RUNT',
    officialPortalUrl: RUNT_CDA_DIRECTORY_URL,
    apiUrlEnv: 'CDA_NETWORK_API_URL',
    apiKeyEnv: 'CDA_NETWORK_API_KEY',
  },
  {
    id: 'cda_bucaramanga_centro',
    name: 'CDA Red Santander · Bucaramanga',
    network: 'Red CDA RUNT',
    cityCode: 'bucaramanga',
    cityLabel: 'Bucaramanga',
    zone: 'Av. Quebradaseca / Centro',
    address: 'Corredor Quebradaseca · Consultar sedes habilitadas en RUNT',
    latitude: 7.1254,
    longitude: -73.1198,
    vehicleClasses: ['carro', 'camioneta', 'moto'],
    runtRegistryNote: 'Consulta oficial de centros habilitados en RUNT',
    officialPortalUrl: RUNT_CDA_DIRECTORY_URL,
    apiUrlEnv: 'CDA_NETWORK_API_URL',
    apiKeyEnv: 'CDA_NETWORK_API_KEY',
  },
  {
    id: 'cda_cartagena_bosque',
    name: 'CDA Red Bolívar · Cartagena',
    network: 'Red CDA RUNT',
    cityCode: 'cartagena',
    cityLabel: 'Cartagena',
    zone: 'El Bosque / Transversal 54',
    address: 'Corredor Transversal 54 · Consultar sedes habilitadas en RUNT',
    latitude: 10.391,
    longitude: -75.5144,
    vehicleClasses: ['carro', 'camioneta', 'moto'],
    runtRegistryNote: 'Consulta oficial de centros habilitados en RUNT',
    officialPortalUrl: RUNT_CDA_DIRECTORY_URL,
    apiUrlEnv: 'CDA_NETWORK_API_URL',
    apiKeyEnv: 'CDA_NETWORK_API_KEY',
  },
];

const PERITAJE_PROVIDER_DEFINITIONS: PeritajeProviderDefinition[] = [
  {
    id: 'colserauto',
    name: 'Colserauto · Peritajes e Inspecciones Vehiculares',
    shortName: 'Colserauto',
    coverage: 'Bogotá, Medellín, Cali, Barranquilla y principales ciudades',
    vehicleClasses: ['carro', 'camioneta', 'moto'],
    officialPortalUrl: 'https://www.colserauto.com/',
    apiUrlEnv: 'PERITAJE_COLSERAUTO_API_URL',
    apiKeyEnv: 'PERITAJE_COLSERAUTO_API_KEY',
  },
  {
    id: 'automas_peritaje',
    name: 'Automás · Peritaje Técnico de Compra y Venta',
    shortName: 'Automás Peritajes',
    coverage: 'Red nacional de centros Automás',
    vehicleClasses: ['carro', 'camioneta', 'moto'],
    officialPortalUrl: 'https://www.automas.com.co/peritaje/',
    apiUrlEnv: 'PERITAJE_AUTOMAS_API_URL',
    apiKeyEnv: 'PERITAJE_AUTOMAS_API_KEY',
  },
  {
    id: 'sura_autos_diagnostico',
    name: 'Centros de Servicios Autos SURA · Inspección Técnica',
    shortName: 'Centros Autos SURA',
    coverage: 'Bogotá, Medellín, Cali, Barranquilla y Bucaramanga',
    vehicleClasses: ['carro', 'camioneta'],
    officialPortalUrl: 'https://www.segurossura.com.co/',
    apiUrlEnv: 'PERITAJE_SURA_API_URL',
    apiKeyEnv: 'PERITAJE_SURA_API_KEY',
  },
  {
    id: 'autotest_colombia',
    name: 'AutoTest Colombia · Peritaje Especializado',
    shortName: 'AutoTest',
    coverage: 'Bogotá y cobertura a domicilio / sede según disponibilidad oficial',
    vehicleClasses: ['carro', 'camioneta', 'moto'],
    officialPortalUrl: 'https://www.runt.gov.co/directorio-de-actores',
    apiUrlEnv: 'PERITAJE_AUTOTEST_API_URL',
    apiKeyEnv: 'PERITAJE_AUTOTEST_API_KEY',
  },
];

const VALID_CITY_CODES = new Set<string>(COLOMBIAN_CITIES.map((c) => c.code));

function isConfiguredEnv(varName: string): boolean {
  const val = (process.env[varName] ?? '').trim();
  return Boolean(val && !val.startsWith('MY_') && !val.startsWith('REPLACE_'));
}

export function getRtmAndPeritajeDirectory(): {
  country: 'CO';
  policy: 'official_runt_and_authorized_providers_only';
  runtRtmStatus: RtmIntegrationStatus;
  runtOfficialUrl: string;
  runtCdaDirectoryUrl: string;
  tariffRegulationNote: string;
  cdaCenters: AuthorizedCdaCenter[];
  peritajeProviders: AuthorizedPeritajeProvider[];
} {
  const runtConfigured =
    isPlacApiConfigured() ||
    (isConfiguredEnv('RUNT_RTM_API_KEY') &&
      isConfiguredEnv('RUNT_RTM_API_URL') &&
      isSafeProviderHttpsUrl(process.env.RUNT_RTM_API_URL ?? ''));

  const cdaCenters: AuthorizedCdaCenter[] = CDA_DEFINITIONS.map((def) => {
    const configured =
      isConfiguredEnv(def.apiKeyEnv) &&
      isConfiguredEnv(def.apiUrlEnv) &&
      isSafeProviderHttpsUrl(process.env[def.apiUrlEnv] ?? '');

    return {
      id: def.id,
      name: def.name,
      network: def.network,
      cityCode: def.cityCode,
      cityLabel: def.cityLabel,
      zone: def.zone,
      address: def.address,
      latitude: def.latitude,
      longitude: def.longitude,
      vehicleClasses: def.vehicleClasses,
      runtRegistryNote: def.runtRegistryNote,
      officialPortalUrl: def.officialPortalUrl,
      availabilityStatus: 'pending_provider_api',
      livePriceCop: null,
      pricingNote:
        'Tarifa regulada dentro de pisos y techos del Ministerio de Transporte (en UVT + SICOV/RUNT/ANSV). Precio exacto y disponibilidad en vivo pendientes de convenio API con el CDA.',
      integrationStatus: configured ? 'configured' : 'pending_credentials',
    };
  });

  const peritajeProviders: AuthorizedPeritajeProvider[] = PERITAJE_PROVIDER_DEFINITIONS.map(
    (def) => {
      const configured =
        isConfiguredEnv(def.apiKeyEnv) &&
        isConfiguredEnv(def.apiUrlEnv) &&
        isSafeProviderHttpsUrl(process.env[def.apiUrlEnv] ?? '');
      return {
        id: def.id,
        name: def.name,
        shortName: def.shortName,
        coverage: def.coverage,
        vehicleClasses: def.vehicleClasses,
        officialPortalUrl: def.officialPortalUrl,
        integrationStatus: configured ? 'configured' : 'pending_credentials',
        integrationNote: configured
          ? 'API de cotización y agendamiento configurada en servidor.'
          : 'Cotización en tiempo real y agendamiento directo pendientes de acuerdo comercial y credenciales API. Consulta tarifas vigentes en el portal oficial.',
      };
    }
  );

  return {
    country: 'CO',
    policy: 'official_runt_and_authorized_providers_only',
    runtRtmStatus: runtConfigured ? 'configured' : 'pending_credentials',
    runtOfficialUrl: RUNT_RTM_CONSULTATION_URL,
    runtCdaDirectoryUrl: RUNT_CDA_DIRECTORY_URL,
    tariffRegulationNote:
      'Las tarifas de la Revisión Técnico-Mecánica en Colombia se rigen por rangos regulados en UVT por el Ministerio de Transporte más valores RUNT, SICOV y ANSV. No Me Lavo no publica precios ni horarios ficticios como si fueran reales.',
    cdaCenters,
    peritajeProviders,
  };
}

export async function lookupRtmByPlate(rawPlate: string): Promise<{
  ok: boolean;
  status: 'integration_pending' | 'invalid_plate' | 'upstream_unavailable';
  simulated: false;
  plate: string;
  formattedPlate: string;
  checkedAt: string;
  officialPortalUrl: string;
  message: string;
  certificate: null;
}> {
  const checkedAt = new Date().toISOString();
  const validation = validateColombianPlate(rawPlate);
  if (!validation.valid) {
    return {
      ok: false,
      status: 'invalid_plate',
      simulated: false,
      plate: validation.normalized,
      formattedPlate: validation.formatted,
      checkedAt,
      officialPortalUrl: RUNT_RTM_CONSULTATION_URL,
      message: validation.error ?? 'Placa colombiana inválida.',
      certificate: null,
    };
  }

  const apiUrl = (process.env.RUNT_RTM_API_URL ?? '').trim();
  const apiKey = (process.env.RUNT_RTM_API_KEY ?? '').trim();

  if (
    !isConfiguredEnv('RUNT_RTM_API_KEY') ||
    !isConfiguredEnv('RUNT_RTM_API_URL') ||
    !isSafeProviderHttpsUrl(apiUrl)
  ) {
    return {
      ok: true,
      status: 'integration_pending',
      simulated: false,
      plate: validation.normalized,
      formattedPlate: validation.formatted,
      checkedAt,
      officialPortalUrl: RUNT_RTM_CONSULTATION_URL,
      message: isPlacApiConfigured()
        ? `PlacAPI está activo en el servidor: consulta ${validation.formatted} desde "Consulta integral" (placa + documento del propietario por normativa RUNT) para traer automáticamente tu Tecnomecánica y SOAT.`
        : `La consulta automática de vigencia de Revisión Tecnomecánica para ${validation.formatted} requiere PLACAPI_API_KEY o convenio autorizado del RUNT en el servidor. Consulta directamente en el portal ciudadano del RUNT y registra tu certificado real aquí.`,
      certificate: null,
    };
  }

  try {
    const endpoint = new URL(apiUrl);
    endpoint.searchParams.set('placa', validation.normalized);
    const resp = await fetch(endpoint.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      return {
        ok: false,
        status: 'upstream_unavailable',
        simulated: false,
        plate: validation.normalized,
        formattedPlate: validation.formatted,
        checkedAt,
        officialPortalUrl: RUNT_RTM_CONSULTATION_URL,
        message: 'El servicio autorizado del RUNT no respondió en este momento.',
        certificate: null,
      };
    }
    return {
      ok: false,
      status: 'upstream_unavailable',
      simulated: false,
      plate: validation.normalized,
      formattedPlate: validation.formatted,
      checkedAt,
      officialPortalUrl: RUNT_RTM_CONSULTATION_URL,
      message: 'Adaptador RUNT RTM pendiente de mapeo contractual del certificado oficial.',
      certificate: null,
    };
  } catch {
    return {
      ok: false,
      status: 'upstream_unavailable',
      simulated: false,
      plate: validation.normalized,
      formattedPlate: validation.formatted,
      checkedAt,
      officialPortalUrl: RUNT_RTM_CONSULTATION_URL,
      message: 'No se pudo conectar con la API autorizada del RUNT. Usa el portal ciudadano oficial.',
      certificate: null,
    };
  }
}

export function requestCdaAppointment(input: {
  plate: string;
  cdaId: string;
  preferredDate?: string;
  preferredTime?: string;
}): {
  ok: boolean;
  status: 'integration_pending' | 'invalid_request';
  simulated: false;
  plate: string;
  cdaName: string | null;
  officialPortalUrl: string | null;
  confirmedSlot: null;
  message: string;
} {
  const plateCheck = validateColombianPlate(input.plate);
  if (!plateCheck.valid) {
    return {
      ok: false,
      status: 'invalid_request',
      simulated: false,
      plate: plateCheck.normalized,
      cdaName: null,
      officialPortalUrl: null,
      confirmedSlot: null,
      message: plateCheck.error ?? 'Placa colombiana inválida.',
    };
  }

  const cda = CDA_DEFINITIONS.find((c) => c.id === input.cdaId);
  if (!cda) {
    return {
      ok: false,
      status: 'invalid_request',
      simulated: false,
      plate: plateCheck.normalized,
      cdaName: null,
      officialPortalUrl: null,
      confirmedSlot: null,
      message: 'Centro de Diagnóstico Automotor (CDA) no reconocido en el directorio.',
    };
  }

  return {
    ok: true,
    status: 'integration_pending',
    simulated: false,
    plate: plateCheck.normalized,
    cdaName: cda.name,
    officialPortalUrl: cda.officialPortalUrl,
    confirmedSlot: null,
    message: `La reserva en tiempo real con ${cda.name} está pendiente de integración API y convenio con el CDA. No Me Lavo no simula cupos ni confirma citas ficticias: agenda en el canal oficial del centro y registra tu cita aquí para recibir recordatorios, confirmarla, reprogramarla o cancelarla.`,
  };
}

export function requestPeritajeQuotes(input: {
  plate: string;
  vehicleClass: PeritajeVehicleClass;
  planTier: PeritajePlanTier;
  cityCode?: string;
}): {
  ok: boolean;
  simulated: false;
  plate: string;
  formattedPlate: string;
  vehicleClass: PeritajeVehicleClass;
  planTier: PeritajePlanTier;
  cityCode: ColombianCityCode;
  generatedAt: string;
  offers: Array<{
    providerId: string;
    providerName: string;
    shortName: string;
    coverage: string;
    status: 'pending_commercial_agreement';
    quotedPriceCop: null;
    availabilityStatus: 'pending_provider_api';
    officialPortalUrl: string;
    note: string;
  }>;
  error?: string;
} {
  const generatedAt = new Date().toISOString();
  const safeCity: ColombianCityCode =
    typeof input.cityCode === 'string' && VALID_CITY_CODES.has(input.cityCode)
      ? (input.cityCode as ColombianCityCode)
      : 'bogota';
  const validation = validateColombianPlate(input.plate);

  if (!validation.valid) {
    return {
      ok: false,
      simulated: false,
      plate: validation.normalized,
      formattedPlate: validation.formatted,
      vehicleClass: input.vehicleClass,
      planTier: input.planTier,
      cityCode: safeCity,
      generatedAt,
      offers: [],
      error: validation.error ?? 'Placa colombiana inválida.',
    };
  }

  const matchingProviders = PERITAJE_PROVIDER_DEFINITIONS.filter((p) =>
    p.vehicleClasses.includes(input.vehicleClass)
  );

  return {
    ok: true,
    simulated: false,
    plate: validation.normalized,
    formattedPlate: validation.formatted,
    vehicleClass: input.vehicleClass,
    planTier: input.planTier,
    cityCode: safeCity,
    generatedAt,
    offers: matchingProviders.map((prov) => ({
      providerId: prov.id,
      providerName: prov.name,
      shortName: prov.shortName,
      coverage: prov.coverage,
      status: 'pending_commercial_agreement',
      quotedPriceCop: null,
      availabilityStatus: 'pending_provider_api',
      officialPortalUrl: prov.officialPortalUrl,
      note: 'Tarifa y agenda en vivo pendientes de convenio comercial con el proveedor. Solicita la cotización exacta en su portal oficial y registra el servicio aquí para hacer seguimiento.',
    })),
  };
}
