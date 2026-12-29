import {
  COLOMBIAN_CITIES,
  validateColombianPlate,
  type ColombianCityCode,
} from '../src/utils/garageLogic.ts';
import { isSafeProviderHttpsUrl } from './insuranceProviders.ts';
import { isPlacApiConfigured, queryPlacApiFines } from './placapiProvider.ts';
import type { FineDossierItem } from '../src/utils/vehicleLookupLogic.ts';

export type FinesIntegrationStatus = 'configured' | 'pending_credentials';

export interface OfficialMobilityAuthority {
  id: string;
  cityCode: ColombianCityCode | 'nacional';
  name: string;
  shortName: string;
  scope: 'nacional' | 'municipal';
  officialQueryUrl: string;
  officialPaymentUrl: string;
  impugnacionUrl: string;
  coursesInfoUrl: string;
  supportsPlateQuery: boolean;
  supportsDocumentQuery: boolean;
  requiresCaptchaInPortal: boolean;
  integrationStatus: FinesIntegrationStatus;
  integrationNote: string;
}

export interface AuthorizedCourseProvider {
  id: string;
  name: string;
  shortName: string;
  authority: string;
  coverage: string;
  modalities: Array<'presencial' | 'virtual'>;
  officialBookingUrl: string;
  integrationStatus: FinesIntegrationStatus;
  integrationNote: string;
}

interface AuthorityDefinition
  extends Omit<OfficialMobilityAuthority, 'integrationStatus' | 'integrationNote'> {
  apiUrlEnv: string;
  apiKeyEnv: string;
}

interface CourseProviderDefinition
  extends Omit<AuthorizedCourseProvider, 'integrationStatus' | 'integrationNote'> {
  apiUrlEnv: string;
  apiKeyEnv: string;
}

const AUTHORITY_DEFINITIONS: AuthorityDefinition[] = [
  {
    id: 'simit',
    cityCode: 'nacional',
    name: 'SIMIT · Federación Colombiana de Municipios',
    shortName: 'SIMIT Nacional',
    scope: 'nacional',
    officialQueryUrl: 'https://www.fcm.org.co/simit/#/home-public',
    officialPaymentUrl: 'https://www.fcm.org.co/simit/#/home-public',
    impugnacionUrl: 'https://www.fcm.org.co/simit/#/home-public',
    coursesInfoUrl: 'https://www.runt.gov.co/directorio-de-actores',
    supportsPlateQuery: true,
    supportsDocumentQuery: true,
    requiresCaptchaInPortal: true,
    apiUrlEnv: 'SIMIT_API_URL',
    apiKeyEnv: 'SIMIT_API_KEY',
  },
  {
    id: 'movilidad_bogota',
    cityCode: 'bogota',
    name: 'Secretaría Distrital de Movilidad de Bogotá',
    shortName: 'Movilidad Bogotá',
    scope: 'municipal',
    officialQueryUrl: 'https://consultas.transitobogota.gov.co:8010/publico/index3.php',
    officialPaymentUrl: 'https://www.movilidadbogota.gov.co/web/consulta_de_comparendos',
    impugnacionUrl: 'https://www.ventanillamovilidad.com.co/',
    coursesInfoUrl: 'https://www.ventanillamovilidad.com.co/tramites/curso-pedagogico-por-infraccion-a-las-normas-de-transito',
    supportsPlateQuery: true,
    supportsDocumentQuery: true,
    requiresCaptchaInPortal: true,
    apiUrlEnv: 'MOVILIDAD_BOGOTA_API_URL',
    apiKeyEnv: 'MOVILIDAD_BOGOTA_API_KEY',
  },
  {
    id: 'movilidad_medellin',
    cityCode: 'medellin',
    name: 'Secretaría de Movilidad de Medellín',
    shortName: 'Movilidad Medellín',
    scope: 'municipal',
    officialQueryUrl: 'https://www.medellin.gov.co/movilidadenlinea/',
    officialPaymentUrl: 'https://www.medellin.gov.co/movilidadenlinea/',
    impugnacionUrl: 'https://www.medellin.gov.co/es/secretaria-de-movilidad/',
    coursesInfoUrl: 'https://www.medellin.gov.co/es/secretaria-de-movilidad/',
    supportsPlateQuery: true,
    supportsDocumentQuery: true,
    requiresCaptchaInPortal: true,
    apiUrlEnv: 'MOVILIDAD_MEDELLIN_API_URL',
    apiKeyEnv: 'MOVILIDAD_MEDELLIN_API_KEY',
  },
  {
    id: 'movilidad_cali',
    cityCode: 'cali',
    name: 'Secretaría de Movilidad de Santiago de Cali',
    shortName: 'Movilidad Cali',
    scope: 'municipal',
    officialQueryUrl: 'https://www.cali.gov.co/movilidad/',
    officialPaymentUrl: 'https://www.cali.gov.co/movilidad/',
    impugnacionUrl: 'https://www.cali.gov.co/movilidad/',
    coursesInfoUrl: 'https://www.cali.gov.co/movilidad/',
    supportsPlateQuery: true,
    supportsDocumentQuery: true,
    requiresCaptchaInPortal: true,
    apiUrlEnv: 'MOVILIDAD_CALI_API_URL',
    apiKeyEnv: 'MOVILIDAD_CALI_API_KEY',
  },
  {
    id: 'movilidad_barranquilla',
    cityCode: 'barranquilla',
    name: 'Secretaría de Tránsito y Seguridad Vial de Barranquilla',
    shortName: 'Tránsito Barranquilla',
    scope: 'municipal',
    officialQueryUrl: 'https://www.barranquilla.gov.co/transito',
    officialPaymentUrl: 'https://www.barranquilla.gov.co/transito',
    impugnacionUrl: 'https://www.barranquilla.gov.co/transito',
    coursesInfoUrl: 'https://www.barranquilla.gov.co/transito',
    supportsPlateQuery: true,
    supportsDocumentQuery: true,
    requiresCaptchaInPortal: true,
    apiUrlEnv: 'MOVILIDAD_BARRANQUILLA_API_URL',
    apiKeyEnv: 'MOVILIDAD_BARRANQUILLA_API_KEY',
  },
  {
    id: 'movilidad_bucaramanga',
    cityCode: 'bucaramanga',
    name: 'Dirección de Tránsito de Bucaramanga',
    shortName: 'Tránsito Bucaramanga',
    scope: 'municipal',
    officialQueryUrl: 'https://www.transitobucaramanga.gov.co/',
    officialPaymentUrl: 'https://www.transitobucaramanga.gov.co/',
    impugnacionUrl: 'https://www.transitobucaramanga.gov.co/',
    coursesInfoUrl: 'https://www.transitobucaramanga.gov.co/',
    supportsPlateQuery: true,
    supportsDocumentQuery: true,
    requiresCaptchaInPortal: true,
    apiUrlEnv: 'MOVILIDAD_BUCARAMANGA_API_URL',
    apiKeyEnv: 'MOVILIDAD_BUCARAMANGA_API_KEY',
  },
  {
    id: 'movilidad_cartagena',
    cityCode: 'cartagena',
    name: 'DATT · Departamento Administrativo de Tránsito de Cartagena',
    shortName: 'DATT Cartagena',
    scope: 'municipal',
    officialQueryUrl: 'https://www.transitocartagena.gov.co/',
    officialPaymentUrl: 'https://www.transitocartagena.gov.co/',
    impugnacionUrl: 'https://www.transitocartagena.gov.co/',
    coursesInfoUrl: 'https://www.transitocartagena.gov.co/',
    supportsPlateQuery: true,
    supportsDocumentQuery: true,
    requiresCaptchaInPortal: true,
    apiUrlEnv: 'MOVILIDAD_CARTAGENA_API_URL',
    apiKeyEnv: 'MOVILIDAD_CARTAGENA_API_KEY',
  },
];

const COURSE_PROVIDER_DEFINITIONS: CourseProviderDefinition[] = [
  {
    id: 'vus_bogota',
    name: 'Ventanilla Única de Servicios · Secretaría de Movilidad Bogotá',
    shortName: 'VUS Bogotá (Cursos Oficiales)',
    authority: 'Secretaría Distrital de Movilidad de Bogotá',
    coverage: 'Bogotá D.C. (sedes oficiales)',
    modalities: ['presencial'],
    officialBookingUrl: 'https://www.ventanillamovilidad.com.co/tramites/curso-pedagogico-por-infraccion-a-las-normas-de-transito',
    apiUrlEnv: 'VUS_BOGOTA_API_URL',
    apiKeyEnv: 'VUS_BOGOTA_API_KEY',
  },
  {
    id: 'cia_runt_directory',
    name: 'Red de Centros Integrales de Atención (CIA) Habilitados por RUNT',
    shortName: 'Directorio CIA Habilitados (RUNT)',
    authority: 'Ministerio de Transporte / RUNT',
    coverage: 'Nacional (todas las ciudades)',
    modalities: ['presencial', 'virtual'],
    officialBookingUrl: 'https://www.runt.gov.co/directorio-de-actores',
    apiUrlEnv: 'CIA_COURSES_API_URL',
    apiKeyEnv: 'CIA_COURSES_API_KEY',
  },
  {
    id: 'movilidad_medellin_cursos',
    name: 'Cursos Pedagógicos · Secretaría de Movilidad de Medellín',
    shortName: 'Cursos Movilidad Medellín',
    authority: 'Secretaría de Movilidad de Medellín',
    coverage: 'Medellín y Valle de Aburrá',
    modalities: ['presencial'],
    officialBookingUrl: 'https://www.medellin.gov.co/es/secretaria-de-movilidad/',
    apiUrlEnv: 'MOVILIDAD_MEDELLIN_API_URL',
    apiKeyEnv: 'MOVILIDAD_MEDELLIN_API_KEY',
  },
  {
    id: 'movilidad_cali_cursos',
    name: 'Cursos Pedagógicos · Secretaría de Movilidad de Cali',
    shortName: 'Cursos Movilidad Cali',
    authority: 'Secretaría de Movilidad de Cali',
    coverage: 'Santiago de Cali',
    modalities: ['presencial'],
    officialBookingUrl: 'https://www.cali.gov.co/movilidad/',
    apiUrlEnv: 'MOVILIDAD_CALI_API_URL',
    apiKeyEnv: 'MOVILIDAD_CALI_API_KEY',
  },
];

const VALID_CITY_CODES = new Set<string>(COLOMBIAN_CITIES.map((c) => c.code));
const VALID_DOC_TYPES = new Set(['CC', 'CE', 'NIT', 'TI', 'PAS']);

function isConfiguredEnv(varName: string): boolean {
  const val = (process.env[varName] ?? '').trim();
  return Boolean(val && !val.startsWith('MY_') && !val.startsWith('REPLACE_'));
}

export function getOfficialMobilityDirectory(): {
  country: 'CO';
  policy: 'authorized_mechanisms_only';
  captchaPolicy: string;
  authorities: OfficialMobilityAuthority[];
  courseProviders: AuthorizedCourseProvider[];
} {
  const placApiActive = isPlacApiConfigured();
  const authorities: OfficialMobilityAuthority[] = AUTHORITY_DEFINITIONS.map((def) => {
    const directConfigured =
      isConfiguredEnv(def.apiKeyEnv) &&
      isConfiguredEnv(def.apiUrlEnv) &&
      isSafeProviderHttpsUrl(process.env[def.apiUrlEnv] ?? '');
    const configured = directConfigured || (def.id === 'simit' && placApiActive);

    return {
      id: def.id,
      cityCode: def.cityCode,
      name: def.name,
      shortName: def.shortName,
      scope: def.scope,
      officialQueryUrl: def.officialQueryUrl,
      officialPaymentUrl: def.officialPaymentUrl,
      impugnacionUrl: def.impugnacionUrl,
      coursesInfoUrl: def.coursesInfoUrl,
      supportsPlateQuery: def.supportsPlateQuery,
      supportsDocumentQuery: def.supportsDocumentQuery,
      requiresCaptchaInPortal: def.requiresCaptchaInPortal,
      integrationStatus: configured ? 'configured' : 'pending_credentials',
      integrationNote: directConfigured
        ? 'Integración API autorizada configurada en el servidor.'
        : def.id === 'simit' && placApiActive
          ? 'Consulta SIMIT habilitada en el servidor mediante PlacAPI.'
          : 'Integración API pendiente de convenio interadministrativo/comercial y credenciales autorizadas. No se evaden captchas: usa el enlace oficial para consultar directamente.',
    };
  });

  const courseProviders: AuthorizedCourseProvider[] = COURSE_PROVIDER_DEFINITIONS.map((def) => {
    const configured =
      isConfiguredEnv(def.apiKeyEnv) &&
      isConfiguredEnv(def.apiUrlEnv) &&
      isSafeProviderHttpsUrl(process.env[def.apiUrlEnv] ?? '');

    return {
      id: def.id,
      name: def.name,
      shortName: def.shortName,
      authority: def.authority,
      coverage: def.coverage,
      modalities: def.modalities,
      officialBookingUrl: def.officialBookingUrl,
      integrationStatus: configured ? 'configured' : 'pending_credentials',
      integrationNote: configured
        ? 'API de agendamiento autorizada configurada en servidor.'
        : 'Agendamiento directo en la app pendiente de convenio con el CIA o Secretaría de Movilidad. Disponible enlace oficial de agendamiento.',
    };
  });

  return {
    country: 'CO',
    policy: 'authorized_mechanisms_only',
    captchaPolicy:
      'No Me Lavo respeta los mecanismos de verificación y captchas oficiales de SIMIT y las Secretarías de Movilidad. Nunca inventa multas, fotomultas ni datos personales.',
    authorities,
    courseProviders,
  };
}

export async function lookupOfficialFines(input: {
  queryMode: 'plate' | 'document';
  plate?: string;
  documentType?: string;
  documentNumber?: string;
  cityCode?: string;
  callerId?: string;
}): Promise<{
  ok: boolean;
  status: 'ok' | 'integration_pending' | 'invalid_request' | 'upstream_unavailable';
  simulated: false;
  captchaBypassAttempted: false;
  checkedAt: string;
  queryMode: 'plate' | 'document';
  maskedQueryLabel: string;
  cityAuthority: OfficialMobilityAuthority;
  simitAuthority: OfficialMobilityAuthority;
  message: string;
  fines: FineDossierItem[];
}> {
  const checkedAt = new Date().toISOString();
  const directory = getOfficialMobilityDirectory();
  const simitAuthority = directory.authorities.find((a) => a.id === 'simit')!;
  const safeCityCode: ColombianCityCode =
    typeof input.cityCode === 'string' && VALID_CITY_CODES.has(input.cityCode)
      ? (input.cityCode as ColombianCityCode)
      : 'bogota';
  const cityAuthority =
    directory.authorities.find((a) => a.cityCode === safeCityCode) ?? simitAuthority;

  const mode: 'plate' | 'document' = input.queryMode === 'document' ? 'document' : 'plate';

  if (mode === 'plate') {
    const validation = validateColombianPlate(input.plate ?? '');
    if (!validation.valid) {
      return {
        ok: false,
        status: 'invalid_request',
        simulated: false,
        captchaBypassAttempted: false,
        checkedAt,
        queryMode: 'plate',
        maskedQueryLabel: validation.normalized,
        cityAuthority,
        simitAuthority,
        message: validation.error ?? 'Placa colombiana inválida.',
        fines: [],
      };
    }

    const simitDef = AUTHORITY_DEFINITIONS.find((a) => a.id === 'simit')!;
    const apiUrl = (process.env[simitDef.apiUrlEnv] ?? '').trim();
    const apiKey = (process.env[simitDef.apiKeyEnv] ?? '').trim();

    if (!isConfiguredEnv(simitDef.apiKeyEnv) || !isConfiguredEnv(simitDef.apiUrlEnv) || !isSafeProviderHttpsUrl(apiUrl)) {
      if (isPlacApiConfigured()) {
        const placRes = await queryPlacApiFines({
          plate: validation.normalized,
          callerId: input.callerId,
        });
        return {
          ok: placRes.status === 'configured',
          status: placRes.status === 'configured' ? 'ok' : 'upstream_unavailable',
          simulated: false,
          captchaBypassAttempted: false,
          checkedAt,
          queryMode: 'plate',
          maskedQueryLabel: validation.formatted,
          cityAuthority,
          simitAuthority,
          message: placRes.note,
          fines: placRes.fines,
        };
      }
      return {
        ok: true,
        status: 'integration_pending',
        simulated: false,
        captchaBypassAttempted: false,
        checkedAt,
        queryMode: 'plate',
        maskedQueryLabel: validation.formatted,
        cityAuthority,
        simitAuthority,
        message: `La consulta automática de multas, comparendos y fotomultas para ${validation.formatted} requiere PLACAPI_API_KEY o convenio autorizado con SIMIT / ${cityAuthority.shortName}. No evadimos captchas ni inventamos infracciones: abre el portal oficial y registra aquí tus datos reales.`,
        fines: [],
      };
    }

    // Real authorized API adapter boundary (never fabricates fallback fines)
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
          captchaBypassAttempted: false,
          checkedAt,
          queryMode: 'plate',
          maskedQueryLabel: validation.formatted,
          cityAuthority,
          simitAuthority,
          message: 'El servicio autorizado SIMIT no respondió en este momento. Consulta directamente en el portal oficial.',
          fines: [],
        };
      }
      return {
        ok: false,
        status: 'upstream_unavailable',
        simulated: false,
        captchaBypassAttempted: false,
        checkedAt,
        queryMode: 'plate',
        maskedQueryLabel: validation.formatted,
        cityAuthority,
        simitAuthority,
        message: 'Adaptador SIMIT pendiente de mapeo contractual del esquema oficial.',
        fines: [],
      };
    } catch {
      return {
        ok: false,
        status: 'upstream_unavailable',
        simulated: false,
        captchaBypassAttempted: false,
        checkedAt,
        queryMode: 'plate',
        maskedQueryLabel: validation.formatted,
        cityAuthority,
        simitAuthority,
        message: 'No fue posible conectar con el servicio autorizado. Usa el portal oficial SIMIT.',
        fines: [],
      };
    }
  }

  // Document lookup mode — validate strictly, mask immediately, never store or log raw PII
  const docType = typeof input.documentType === 'string' && VALID_DOC_TYPES.has(input.documentType.toUpperCase())
    ? input.documentType.toUpperCase()
    : 'CC';
  const rawDoc = typeof input.documentNumber === 'string'
    ? input.documentNumber.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    : '';
  if (rawDoc.length < 5 || rawDoc.length > 15) {
    return {
      ok: false,
      status: 'invalid_request',
      simulated: false,
      captchaBypassAttempted: false,
      checkedAt,
      queryMode: 'document',
      maskedQueryLabel: '',
      cityAuthority,
      simitAuthority,
      message: 'Ingresa un número de documento válido (5 a 15 caracteres alfanuméricos).',
      fines: [],
    };
  }

  const masked = `${docType} ••••${rawDoc.slice(-3)}`;

  if (isPlacApiConfigured()) {
    const placRes = await queryPlacApiFines({
      docType,
      docNumber: rawDoc,
      callerId: input.callerId,
    });
    return {
      ok: placRes.status === 'configured',
      status: placRes.status === 'configured' ? 'ok' : 'upstream_unavailable',
      simulated: false,
      captchaBypassAttempted: false,
      checkedAt,
      queryMode: 'document',
      maskedQueryLabel: masked,
      cityAuthority,
      simitAuthority,
      message: placRes.note,
      fines: placRes.fines,
    };
  }

  return {
    ok: true,
    status: 'integration_pending',
    simulated: false,
    captchaBypassAttempted: false,
    checkedAt,
    queryMode: 'document',
    maskedQueryLabel: masked,
    cityAuthority,
    simitAuthority,
    message: `La consulta automática por documento (${masked}) está pendiente de PLACAPI_API_KEY o convenio oficial con SIMIT y ${cityAuthority.shortName}. Por privacidad y respeto a los captchas oficiales, realiza la consulta en el portal oficial y registra tus comparendos aquí sin almacenar tu documento en nuestros servidores.`,
    fines: [],
  };
}

export function requestAuthorizedCourseScheduling(input: {
  providerId: string;
  plate: string;
  comparendoNumber?: string;
  preferredModality?: 'presencial' | 'virtual';
}): {
  ok: boolean;
  status: 'integration_pending' | 'invalid_request';
  simulated: false;
  providerName: string | null;
  officialBookingUrl: string | null;
  message: string;
} {
  const plateCheck = validateColombianPlate(input.plate);
  if (!plateCheck.valid) {
    return {
      ok: false,
      status: 'invalid_request',
      simulated: false,
      providerName: null,
      officialBookingUrl: null,
      message: plateCheck.error ?? 'Placa colombiana inválida.',
    };
  }

  const provider = COURSE_PROVIDER_DEFINITIONS.find((p) => p.id === input.providerId);
  if (!provider) {
    return {
      ok: false,
      status: 'invalid_request',
      simulated: false,
      providerName: null,
      officialBookingUrl: null,
      message: 'Proveedor de curso pedagógico no reconocido en la lista autorizada.',
    };
  }

  const cleanComp = typeof input.comparendoNumber === 'string'
    ? input.comparendoNumber.trim().replace(/[^A-Za-z0-9-]/g, '').slice(0, 32)
    : '';

  return {
    ok: true,
    status: 'integration_pending',
    simulated: false,
    providerName: provider.shortName,
    officialBookingUrl: provider.officialBookingUrl,
    message: `El agendamiento directo en la app con ${provider.shortName}${
      cleanComp ? ` para el comparendo ${cleanComp}` : ''
    } está pendiente de integración API autorizada. No Me Lavo no simula citas ni certificados de asistencia: agenda en el canal oficial habilitado y haz seguimiento aquí.`,
  };
}
