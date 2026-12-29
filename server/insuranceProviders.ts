import { validateColombianPlate } from '../src/utils/garageLogic.ts';
import { isPlacApiConfigured } from './placapiProvider.ts';

export type ProviderIntegrationStatus = 'configured' | 'pending_credentials';

export interface AuthorizedInsuranceProvider {
  id: 'sura' | 'bolivar' | 'mundial' | 'axa_colpatria' | 'estado' | 'allianz';
  name: string;
  shortName: string;
  regulatedBy: string;
  supportsSoat: boolean;
  supportsTodoRiesgo: boolean;
  officialPortalUrl: string;
  officialSoatUrl: string;
  envKeyName: string;
  apiBaseUrlEnvName: string;
  integrationStatus: ProviderIntegrationStatus;
  integrationNote: string;
}

export interface ProviderDirectoryResponse {
  country: 'CO';
  runtLookupStatus: ProviderIntegrationStatus;
  runtOfficialUrl: string;
  superfinancieraNote: string;
  providers: Array<Omit<AuthorizedInsuranceProvider, 'envKeyName' | 'apiBaseUrlEnvName'>>;
}

interface ProviderDefinition extends Omit<AuthorizedInsuranceProvider, 'integrationStatus' | 'integrationNote'> {}

const PROVIDER_DEFINITIONS: ProviderDefinition[] = [
  {
    id: 'sura',
    name: 'Seguros Generales Suramericana S.A. (SURA)',
    shortName: 'Seguros SURA',
    regulatedBy: 'Superintendencia Financiera de Colombia',
    supportsSoat: true,
    supportsTodoRiesgo: true,
    officialPortalUrl: 'https://www.segurossura.com.co/',
    officialSoatUrl: 'https://www.suraenlinea.com/soat/sura/seguro-obligatorio',
    envKeyName: 'SURA_SOAT_API_KEY',
    apiBaseUrlEnvName: 'SURA_SOAT_API_URL',
  },
  {
    id: 'bolivar',
    name: 'Seguros Comerciales Bolívar S.A.',
    shortName: 'Seguros Bolívar',
    regulatedBy: 'Superintendencia Financiera de Colombia',
    supportsSoat: true,
    supportsTodoRiesgo: true,
    officialPortalUrl: 'https://www.segurosbolivar.com/',
    officialSoatUrl: 'https://www.segurosbolivar.com/soat',
    envKeyName: 'BOLIVAR_SOAT_API_KEY',
    apiBaseUrlEnvName: 'BOLIVAR_SOAT_API_URL',
  },
  {
    id: 'mundial',
    name: 'Compañía Mundial de Seguros S.A.',
    shortName: 'Seguros Mundial',
    regulatedBy: 'Superintendencia Financiera de Colombia',
    supportsSoat: true,
    supportsTodoRiesgo: true,
    officialPortalUrl: 'https://www.segurosmundial.com.co/',
    officialSoatUrl: 'https://soatmundial.com.co/',
    envKeyName: 'MUNDIAL_SOAT_API_KEY',
    apiBaseUrlEnvName: 'MUNDIAL_SOAT_API_URL',
  },
  {
    id: 'axa_colpatria',
    name: 'AXA Colpatria Seguros S.A.',
    shortName: 'AXA Colpatria',
    regulatedBy: 'Superintendencia Financiera de Colombia',
    supportsSoat: true,
    supportsTodoRiesgo: true,
    officialPortalUrl: 'https://www.axacolpatria.co/',
    officialSoatUrl: 'https://www.axacolpatria.co/portalpublico-soat/',
    envKeyName: 'AXA_SOAT_API_KEY',
    apiBaseUrlEnvName: 'AXA_SOAT_API_URL',
  },
  {
    id: 'estado',
    name: 'Seguros del Estado S.A.',
    shortName: 'Seguros del Estado',
    regulatedBy: 'Superintendencia Financiera de Colombia',
    supportsSoat: true,
    supportsTodoRiesgo: true,
    officialPortalUrl: 'https://www.segurosdelestado.com/',
    officialSoatUrl: 'https://www.segurosdelestado.com/pages/soat',
    envKeyName: 'ESTADO_SOAT_API_KEY',
    apiBaseUrlEnvName: 'ESTADO_SOAT_API_URL',
  },
  {
    id: 'allianz',
    name: 'Allianz Seguros S.A.',
    shortName: 'Allianz Colombia',
    regulatedBy: 'Superintendencia Financiera de Colombia',
    supportsSoat: false,
    supportsTodoRiesgo: true,
    officialPortalUrl: 'https://www.allianz.co/',
    officialSoatUrl: 'https://www.allianz.co/seguros/personas/autos.html',
    envKeyName: 'ALLIANZ_INSURANCE_API_KEY',
    apiBaseUrlEnvName: 'ALLIANZ_INSURANCE_API_URL',
  },
];

export const RUNT_SOAT_PORTAL_URL = 'https://www.runt.gov.co/consultaCiudadana/#/consultaVehiculo';

function isConfiguredEnv(varName: string): boolean {
  const val = (process.env[varName] ?? '').trim();
  return Boolean(val && !val.startsWith('MY_') && !val.startsWith('REPLACE_'));
}

/**
 * Validates that any server-configured outbound provider URL is strictly HTTPS
 * and does not target private, loopback, or cloud-metadata addresses.
 */
export function isSafeProviderHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getAuthorizedProvidersDirectory(): ProviderDirectoryResponse {
  const runtConfigured =
    isPlacApiConfigured() ||
    (isConfiguredEnv('RUNT_SOAT_API_KEY') &&
      isConfiguredEnv('RUNT_SOAT_API_URL') &&
      isSafeProviderHttpsUrl(process.env.RUNT_SOAT_API_URL ?? ''));

  const providers = PROVIDER_DEFINITIONS.map((def) => {
    const configured =
      isConfiguredEnv(def.envKeyName) &&
      isConfiguredEnv(def.apiBaseUrlEnvName) &&
      isSafeProviderHttpsUrl(process.env[def.apiBaseUrlEnvName] ?? '');

    return {
      id: def.id,
      name: def.name,
      shortName: def.shortName,
      regulatedBy: def.regulatedBy,
      supportsSoat: def.supportsSoat,
      supportsTodoRiesgo: def.supportsTodoRiesgo,
      officialPortalUrl: def.officialPortalUrl,
      officialSoatUrl: def.officialSoatUrl,
      integrationStatus: (configured ? 'configured' : 'pending_credentials') as ProviderIntegrationStatus,
      integrationNote: configured
        ? 'API autorizada configurada en servidor.'
        : 'Integración API pendiente de convenio comercial y credenciales autorizadas. Disponible enlace al canal oficial.',
    };
  });

  return {
    country: 'CO',
    runtLookupStatus: runtConfigured ? 'configured' : 'pending_credentials',
    runtOfficialUrl: RUNT_SOAT_PORTAL_URL,
    superfinancieraNote:
      'Las tarifas máximas del SOAT en Colombia son reguladas anualmente por la Superintendencia Financiera de Colombia. No Me Lavo no simula pólizas ni transacciones.',
    providers,
  };
}

export function classifySoatTariffCategory(input: {
  vehicleType: 'moto' | 'carro';
  displacementCc: number | null;
  vehicleClass?: string;
}): {
  categoryCode: string;
  categoryLabel: string;
  tariffNote: string;
} {
  if (input.vehicleType === 'moto') {
    const cc = input.displacementCc ?? 0;
    if (cc > 0 && cc < 100) {
      return {
        categoryCode: 'MOTO_MENOR_100',
        categoryLabel: 'Motocicleta menor a 100 cc (rango diferencial)',
        tariffNote: 'Aplica tarifa regulada vigente por Superfinanciera para motos < 100 cc.',
      };
    }
    if (cc >= 100 && cc <= 200) {
      return {
        categoryCode: 'MOTO_100_200',
        categoryLabel: 'Motocicleta entre 100 cc y 200 cc (rango diferencial)',
        tariffNote: 'Aplica tarifa regulada vigente por Superfinanciera para motos de 100 a 200 cc.',
      };
    }
    if (cc > 200) {
      return {
        categoryCode: 'MOTO_MAYOR_200',
        categoryLabel: 'Motocicleta mayor a 200 cc',
        tariffNote: 'Aplica tarifa regulada vigente por Superfinanciera para motos > 200 cc.',
      };
    }
    return {
      categoryCode: 'MOTO_PENDIENTE_CC',
      categoryLabel: 'Motocicleta (ingresa cilindraje para clasificar tarifa)',
      tariffNote: 'El cilindraje determina la categoría tarifaria del SOAT en Colombia.',
    };
  }

  const cc = input.displacementCc ?? 0;
  if (input.vehicleClass === 'campero_camioneta') {
    return {
      categoryCode: cc > 2500 ? 'CAMPERO_MAYOR_2500' : cc >= 1500 ? 'CAMPERO_1500_2500' : 'CAMPERO_MENOR_1500',
      categoryLabel:
        cc > 2500
          ? 'Campero o camioneta > 2.500 cc'
          : cc >= 1500
            ? 'Campero o camioneta 1.500 – 2.500 cc'
            : 'Campero o camioneta < 1.500 cc',
      tariffNote: 'Aplica tarifa regulada Superfinanciera según cilindraje y antigüedad del vehículo.',
    };
  }

  if (cc > 2500) {
    return {
      categoryCode: 'AUTO_MAYOR_2500',
      categoryLabel: 'Automóvil familiar > 2.500 cc',
      tariffNote: 'Aplica tarifa regulada Superfinanciera según cilindraje y modelo (año).',
    };
  }
  if (cc >= 1500) {
    return {
      categoryCode: 'AUTO_1500_2500',
      categoryLabel: 'Automóvil familiar 1.500 – 2.500 cc',
      tariffNote: 'Aplica tarifa regulada Superfinanciera según cilindraje y modelo (año).',
    };
  }
  if (cc > 0) {
    return {
      categoryCode: 'AUTO_MENOR_1500',
      categoryLabel: 'Automóvil familiar < 1.500 cc',
      tariffNote: 'Aplica tarifa regulada Superfinanciera según cilindraje y modelo (año).',
    };
  }

  return {
    categoryCode: 'AUTO_PENDIENTE_CC',
    categoryLabel: 'Automóvil particular (ingresa cilindraje para clasificar tarifa)',
    tariffNote: 'El cilindraje y la antigüedad determinan la tarifa exacta regulada por Superfinanciera.',
  };
}

export async function lookupSoatByPlate(rawPlate: string): Promise<{
  ok: boolean;
  status: 'integration_pending' | 'invalid_plate' | 'upstream_unavailable';
  plate: string;
  formattedPlate: string;
  detectedType: 'moto' | 'carro' | null;
  checkedAt: string;
  officialPortalUrl: string;
  message: string;
  policy: null;
}> {
  const checkedAt = new Date().toISOString();
  const validation = validateColombianPlate(rawPlate);
  if (!validation.valid) {
    return {
      ok: false,
      status: 'invalid_plate',
      plate: validation.normalized,
      formattedPlate: validation.formatted,
      detectedType: null,
      checkedAt,
      officialPortalUrl: RUNT_SOAT_PORTAL_URL,
      message: validation.error ?? 'Placa colombiana inválida.',
      policy: null,
    };
  }

  const runtApiUrl = (process.env.RUNT_SOAT_API_URL ?? '').trim();
  const runtApiKey = (process.env.RUNT_SOAT_API_KEY ?? '').trim();

  if (!isConfiguredEnv('RUNT_SOAT_API_KEY') || !isConfiguredEnv('RUNT_SOAT_API_URL') || !isSafeProviderHttpsUrl(runtApiUrl)) {
    return {
      ok: true,
      status: 'integration_pending',
      plate: validation.normalized,
      formattedPlate: validation.formatted,
      detectedType: validation.detectedType,
      checkedAt,
      officialPortalUrl: RUNT_SOAT_PORTAL_URL,
      message: isPlacApiConfigured()
        ? 'PlacAPI está activo en el servidor: realiza la consulta desde "Consulta integral" (requiere placa + documento del propietario por normativa RUNT) para traer automáticamente SOAT, RTM, RUNT y multas.'
        : 'La consulta automática por API con RUNT requiere PLACAPI_API_KEY o convenio autorizado en el servidor. Puedes consultar directamente en el portal oficial del RUNT y registrar los datos reales aquí.',
      policy: null,
    };
  }

  // Real authorized adapter boundary (never fabricates fallback data if upstream fails)
  try {
    const endpoint = new URL(runtApiUrl);
    endpoint.searchParams.set('placa', validation.normalized);
    const resp = await fetch(endpoint.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${runtApiKey}`,
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      return {
        ok: false,
        status: 'upstream_unavailable',
        plate: validation.normalized,
        formattedPlate: validation.formatted,
        detectedType: validation.detectedType,
        checkedAt,
        officialPortalUrl: RUNT_SOAT_PORTAL_URL,
        message: 'El servicio oficial RUNT no respondió en este momento. Consulta directamente en el portal ciudadano.',
        policy: null,
      };
    }
    return {
      ok: false,
      status: 'upstream_unavailable',
      plate: validation.normalized,
      formattedPlate: validation.formatted,
      detectedType: validation.detectedType,
      checkedAt,
      officialPortalUrl: RUNT_SOAT_PORTAL_URL,
      message: 'Respuesta de adaptador pendiente de mapeo contractual con el proveedor RUNT.',
      policy: null,
    };
  } catch {
    return {
      ok: false,
      status: 'upstream_unavailable',
      plate: validation.normalized,
      formattedPlate: validation.formatted,
      detectedType: validation.detectedType,
      checkedAt,
      officialPortalUrl: RUNT_SOAT_PORTAL_URL,
      message: 'No se pudo conectar con la API autorizada en este momento. Usa el portal oficial RUNT.',
      policy: null,
    };
  }
}

export function requestSoatQuotes(input: {
  plate: string;
  vehicleType: 'moto' | 'carro';
  displacementCc: number | null;
  vehicleClass?: string;
}): {
  ok: boolean;
  plate: string;
  formattedPlate: string;
  tariffCategory: ReturnType<typeof classifySoatTariffCategory>;
  generatedAt: string;
  simulated: false;
  offers: Array<{
    providerId: AuthorizedInsuranceProvider['id'];
    providerName: string;
    shortName: string;
    regulatedBy: string;
    status: 'pending_commercial_agreement';
    quotedPriceCop: null;
    officialSoatUrl: string;
    note: string;
  }>;
  error?: string;
} {
  const validation = validateColombianPlate(input.plate, input.vehicleType);
  const generatedAt = new Date().toISOString();
  const tariffCategory = classifySoatTariffCategory({
    vehicleType: input.vehicleType,
    displacementCc: input.displacementCc,
    vehicleClass: input.vehicleClass,
  });

  if (!validation.valid) {
    return {
      ok: false,
      plate: validation.normalized,
      formattedPlate: validation.formatted,
      tariffCategory,
      generatedAt,
      simulated: false,
      offers: [],
      error: validation.error ?? 'Placa inválida.',
    };
  }

  const directory = getAuthorizedProvidersDirectory();
  const soatProviders = directory.providers.filter((p) => p.supportsSoat);

  return {
    ok: true,
    plate: validation.normalized,
    formattedPlate: validation.formatted,
    tariffCategory,
    generatedAt,
    simulated: false,
    offers: soatProviders.map((provider) => ({
      providerId: provider.id,
      providerName: provider.name,
      shortName: provider.shortName,
      regulatedBy: provider.regulatedBy,
      status: 'pending_commercial_agreement',
      quotedPriceCop: null,
      officialSoatUrl: provider.officialSoatUrl,
      note:
        provider.integrationStatus === 'configured'
          ? 'Proveedor configurado; pendiente firma de contrato de emisión SOAT.'
          : 'Cotización en tiempo real pendiente de acuerdo comercial y credenciales API. Puedes cotizar directamente en el portal oficial de la aseguradora.',
    })),
  };
}

export function requestAuthorizedCheckout(input: {
  plate: string;
  providerId: string;
  product: 'soat' | 'todo_riesgo';
}): {
  ok: boolean;
  status: 'integration_pending' | 'invalid_request';
  simulated: false;
  plate: string;
  providerName: string | null;
  officialCheckoutUrl: string | null;
  message: string;
} {
  const validation = validateColombianPlate(input.plate);
  if (!validation.valid) {
    return {
      ok: false,
      status: 'invalid_request',
      simulated: false,
      plate: validation.normalized,
      providerName: null,
      officialCheckoutUrl: null,
      message: validation.error ?? 'Placa colombiana inválida.',
    };
  }

  const provider = PROVIDER_DEFINITIONS.find((p) => p.id === input.providerId);
  if (!provider) {
    return {
      ok: false,
      status: 'invalid_request',
      simulated: false,
      plate: validation.normalized,
      providerName: null,
      officialCheckoutUrl: null,
      message: 'Proveedor asegurador no reconocido en la lista autorizada.',
    };
  }

  return {
    ok: true,
    status: 'integration_pending',
    simulated: false,
    plate: validation.normalized,
    providerName: provider.shortName,
    officialCheckoutUrl:
      input.product === 'soat' ? provider.officialSoatUrl : provider.officialPortalUrl,
    message: `La compra directa dentro de la app con ${provider.shortName} está pendiente de acuerdo comercial y credenciales API autorizadas. No Me Lavo no simula compras ni emite pólizas falsas: puedes completar tu trámite en el canal oficial de ${provider.shortName} y hacer seguimiento aquí.`,
  };
}
