import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ColombianCityCode } from '../src/utils/garageLogic.ts';
import { COLOMBIAN_CITIES, validateColombianPlate } from '../src/utils/garageLogic.ts';
import {
  buildDueLeadDayReminders,
  buildPlannedReminderSchedule,
  classifySoatState,
  getTaxJurisdiction,
  INTEGRAL_VEHICLE_CATEGORIES,
  isValidColombianDocumentType,
  LEY_1581_CONSENT_VERSION,
  maskSensitiveVehicleIdentifier,
  REMINDER_LEAD_DAYS,
  validateIntegralLookupInput,
  type AdapterStatus,
  type ColombianDocumentType,
  type DashboardIndicatorTone,
  type FineDossierItem,
  type FinesDossier,
  type IntegralVehicleCategory,
  type IntegralVehicleDossier,
  type ProviderAdapterReport,
  type ReminderLeadDay,
  type RestrictionsDossier,
  type RuntVehicleData,
  type SoatDossier,
  type TaxesDossier,
  type TecnomecanicaDossier,
  type VehicleHistoryDossier,
} from '../src/utils/vehicleLookupLogic.ts';
import {
  evaluatePicoYPlacaForDate,
  getPicoCityConfig,
  getUpcomingColombianHolidays,
} from '../src/utils/picoYPlacaLogic.ts';
import { evaluateDocumentStatus, getTodayIsoDate } from '../src/utils/vehicleLogic.ts';
import {
  classifySoatTariffCategory,
  getAuthorizedProvidersDirectory,
  isSafeProviderHttpsUrl,
  RUNT_SOAT_PORTAL_URL,
} from './insuranceProviders.ts';
import { getOfficialMobilityDirectory } from './finesProviders.ts';
import {
  getRtmAndPeritajeDirectory,
  RUNT_CDA_DIRECTORY_URL,
  RUNT_RTM_CONSULTATION_URL,
} from './rtmPeritajeProviders.ts';
import {
  createSanitizedAuditEntry,
  hashAuditActor,
  hashOwnerDocument,
  type SanitizedAuditEntry,
} from './vehicleSecurity.ts';

const DATA_DIR = path.resolve(process.cwd(), '.nomelavo-data');
const LOOKUP_STORE_PATH = path.resolve(DATA_DIR, 'vehicle-lookup-store.json');
const VALID_CITY_SET = new Set<string>(COLOMBIAN_CITIES.map((c) => c.code));
const CACHE_TTL_MS = 10 * 60_000; // 10 minutes secure cache

export interface VehicleMonitoringNotification {
  id: string;
  ownerId: string;
  vehicleId: string;
  plate: string;
  dedupeKey: string;
  category:
    | 'soat_expiry'
    | 'rtm_expiry'
    | 'new_fines'
    | 'fines_discount'
    | 'pico_y_placa'
    | 'vehicle_taxes'
    | 'document_change';
  title: string;
  body: string;
  severity: DashboardIndicatorTone;
  read: boolean;
  deliveryChannel: 'in_app_ready_fcm_pending' | 'in_app_and_fcm_configured';
  createdAt: string;
}

interface StoredVehicleLookup {
  id: string;
  ownerId: string;
  ownerDocHash: string; // HMAC-SHA256 digest only — ZERO raw cédula stored!
  dossier: IntegralVehicleDossier;
}

interface VehicleLookupStore {
  vehicles: StoredVehicleLookup[];
  notifications: VehicleMonitoringNotification[];
  emittedDedupeKeys: string[];
  auditLogs: SanitizedAuditEntry[];
  lastMonitoringRunAt: string | null;
}

const EMPTY_STORE: VehicleLookupStore = {
  vehicles: [],
  notifications: [],
  emittedDedupeKeys: [],
  auditLogs: [],
  lastMonitoringRunAt: null,
};

function loadLookupStore(): VehicleLookupStore {
  try {
    if (fs.existsSync(LOOKUP_STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(LOOKUP_STORE_PATH, 'utf8')) as Partial<VehicleLookupStore>;
      return {
        vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        emittedDedupeKeys: Array.isArray(parsed.emittedDedupeKeys) ? parsed.emittedDedupeKeys : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        lastMonitoringRunAt: typeof parsed.lastMonitoringRunAt === 'string' ? parsed.lastMonitoringRunAt : null,
      };
    }
  } catch {
    // Fallback cleanly
  }
  return structuredClone(EMPTY_STORE);
}

function saveLookupStore(store: VehicleLookupStore): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(LOOKUP_STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Continue in memory if filesystem is read-only
  }
}

let store: VehicleLookupStore = loadLookupStore();

// Bounded TTL lookup cache keyed by ownerId + plate + ownerDocHash
const responseCache = new Map<string, { expiresAt: number; vehicleId: string }>();

function isEnvConfigured(varName: string): boolean {
  const val = (process.env[varName] ?? '').trim();
  return Boolean(val && !val.startsWith('MY_') && !val.startsWith('REPLACE_'));
}

function isAdapterConfigured(urlEnv: string, keyEnv: string): boolean {
  const url = (process.env[urlEnv] ?? '').trim();
  return isEnvConfigured(urlEnv) && isEnvConfigured(keyEnv) && isSafeProviderHttpsUrl(url);
}

/**
 * Controlled HTTP fetch with timeout & max 1 retry on transient network/5xx failure.
 * Never fabricates fallback vehicle records if an authorized endpoint fails.
 */
async function fetchAuthorizedAdapterJson(
  urlEnv: string,
  keyEnv: string,
  queryParams: Record<string, string>,
  timeoutMs = 5000
): Promise<{ status: AdapterStatus; latencyMs: number; data: Record<string, unknown> | null; note: string }> {
  const started = Date.now();
  const rawUrl = (process.env[urlEnv] ?? '').trim();
  const apiKey = (process.env[keyEnv] ?? '').trim();

  if (!isEnvConfigured(urlEnv) || !isEnvConfigured(keyEnv) || !isSafeProviderHttpsUrl(rawUrl)) {
    return {
      status: 'pending_credentials',
      latencyMs: Date.now() - started,
      data: null,
      note: 'Integración lista en adaptador; pendiente de convenio comercial/institucional y credenciales API en variables de servidor.',
    };
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const endpoint = new URL(rawUrl);
      for (const [k, v] of Object.entries(queryParams)) {
        endpoint.searchParams.set(k, v);
      }
      const resp = await fetch(endpoint.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (resp.ok) {
        const json = (await resp.json()) as Record<string, unknown>;
        return {
          status: 'configured',
          latencyMs: Date.now() - started,
          data: json,
          note: 'Respuesta obtenida desde proveedor autorizado configurado.',
        };
      }
      if (resp.status < 500 || attempt === 1) {
        return {
          status: 'upstream_unavailable',
          latencyMs: Date.now() - started,
          data: null,
          note: `El proveedor autorizado respondió con estado HTTP ${resp.status}. No se inventan datos.`,
        };
      }
    } catch {
      if (attempt === 1) {
        return {
          status: 'upstream_unavailable',
          latencyMs: Date.now() - started,
          data: null,
          note: 'Tiempo de espera agotado o error de red al consultar proveedor autorizado. Respuesta parcial preservada.',
        };
      }
    }
  }

  return {
    status: 'upstream_unavailable',
    latencyMs: Date.now() - started,
    data: null,
    note: 'Proveedor no disponible temporalmente.',
  };
}

// --- 9 Independent Colombian Automotive Provider Adapters ---

async function queryRuntAdapter(input: {
  plate: string;
  docType: ColombianDocumentType;
  vehicleCategory: IntegralVehicleCategory;
  existing?: RuntVehicleData;
}): Promise<{ data: RuntVehicleData; report: ProviderAdapterReport }> {
  const checkedAt = new Date().toISOString();
  const catDef =
    INTEGRAL_VEHICLE_CATEGORIES.find((c) => c.id === input.vehicleCategory) ??
    INTEGRAL_VEHICLE_CATEGORIES[0];

  const probe = await fetchAuthorizedAdapterJson('RUNT_VEHICLE_API_URL', 'RUNT_VEHICLE_API_KEY', {
    placa: input.plate,
    tipoDocumento: input.docType,
  });

  const existing = input.existing;
  const upstream = probe.data;

  const brand =
    (typeof upstream?.marca === 'string' && upstream.marca.trim()) || existing?.brand || null;
  const line =
    (typeof upstream?.linea === 'string' && upstream.linea.trim()) || existing?.line || null;
  const modelYear =
    (typeof upstream?.modelo === 'string' && upstream.modelo.trim()) ||
    (typeof upstream?.modelo === 'number' ? String(upstream.modelo) : null) ||
    existing?.modelYear ||
    null;
  const color =
    (typeof upstream?.color === 'string' && upstream.color.trim()) || existing?.color || null;
  const bodyType =
    (typeof upstream?.carroceria === 'string' && upstream.carroceria.trim()) ||
    existing?.bodyType ||
    null;
  const displacementCc =
    typeof upstream?.cilindraje === 'number' && Number.isFinite(upstream.cilindraje)
      ? Math.round(upstream.cilindraje)
      : existing?.displacementCc ?? null;
  const fuelType =
    (typeof upstream?.combustible === 'string' && upstream.combustible.trim()) ||
    existing?.fuelType ||
    (catDef.powertrain === 'electrico'
      ? 'Eléctrico (seleccionado)'
      : catDef.powertrain === 'hibrido'
        ? 'Híbrido (seleccionado)'
        : null);

  const maskedEngine =
    maskSensitiveVehicleIdentifier(typeof upstream?.numeroMotor === 'string' ? upstream.numeroMotor : null) ??
    existing?.maskedEngineNumber ??
    null;
  const maskedChassis =
    maskSensitiveVehicleIdentifier(typeof upstream?.numeroChasis === 'string' ? upstream.numeroChasis : null) ??
    existing?.maskedChassisNumber ??
    null;
  const maskedVin =
    maskSensitiveVehicleIdentifier(typeof upstream?.vin === 'string' ? upstream.vin : null) ??
    existing?.maskedVin ??
    null;

  const hasVerifiedFields = Boolean(brand || modelYear || existing?.vehicleStatus);

  const data: RuntVehicleData = {
    status: probe.status,
    tone: hasVerifiedFields ? 'green' : 'gray',
    sourceName: 'RUNT · Registro Único Nacional de Tránsito',
    sourceUrl: RUNT_SOAT_PORTAL_URL,
    lastUpdatedAt: checkedAt,
    plate: input.plate,
    brand,
    line,
    modelYear,
    color,
    vehicleClass:
      (typeof upstream?.claseVehiculo === 'string' && upstream.claseVehiculo) ||
      existing?.vehicleClass ||
      catDef.label,
    serviceType:
      (typeof upstream?.tipoServicio === 'string' && upstream.tipoServicio) ||
      existing?.serviceType ||
      (catDef.serviceType === 'publico' ? 'Público / Comercial' : 'Particular'),
    bodyType,
    displacementCc,
    fuelType,
    maskedEngineNumber: maskedEngine,
    maskedChassisNumber: maskedChassis,
    maskedVin,
    vehicleStatus:
      (typeof upstream?.estadoVehiculo === 'string' && upstream.estadoVehiculo) ||
      existing?.vehicleStatus ||
      null,
    initialRegistrationDate:
      (typeof upstream?.fechaMatricula === 'string' && upstream.fechaMatricula) ||
      existing?.initialRegistrationDate ||
      null,
    transitAuthority:
      (typeof upstream?.organismoTransito === 'string' && upstream.organismoTransito) ||
      existing?.transitAuthority ||
      null,
    registrationInfo:
      (typeof upstream?.informacionMatricula === 'string' && upstream.informacionMatricula) ||
      existing?.registrationInfo ||
      null,
    ownershipLimitations:
      (typeof upstream?.limitacionesPropiedad === 'string' && upstream.limitacionesPropiedad) ||
      existing?.ownershipLimitations ||
      null,
    liensAndPledges:
      (typeof upstream?.gravamenesPrendas === 'string' && upstream.gravamenesPrendas) ||
      existing?.liensAndPledges ||
      null,
    technicalSummaryNote: hasVerifiedFields
      ? 'Datos técnicos verificados y sincronizados con identificadores sensibles enmascarados.'
      : 'La consulta automática API con RUNT requiere convenio con Concesión RUNT 2.0 y autorización de acceso. No evadimos captchas: consulta en RUNT Consulta Ciudadana y sincroniza aquí.',
  };

  return {
    data,
    report: {
      id: 'runt',
      name: 'RUNT · Registro Único Nacional de Tránsito',
      category: 'Ficha técnica, matrícula, SOAT y RTM',
      status: probe.status,
      operational: probe.status === 'configured',
      sourceUrl: RUNT_SOAT_PORTAL_URL,
      lastCheckedAt: checkedAt,
      latencyMs: probe.latencyMs,
      message: probe.note,
      commercialRequirement:
        'Convenio institucional o comercial autorizado con Concesión RUNT 2.0 S.A.S. (consulta por placa + documento con autorización del titular).',
      technicalRequirement:
        'Configurar RUNT_VEHICLE_API_URL y RUNT_VEHICLE_API_KEY (TLS mutuo/Bearer según contrato) en variables de servidor.',
    },
  };
}

async function querySoatAndInsurersAdapter(input: {
  plate: string;
  vehicleType: 'carro' | 'moto';
  displacementCc: number | null;
  vehicleCategory: IntegralVehicleCategory;
  leadDays: ReminderLeadDay[];
  existing?: SoatDossier;
}): Promise<{ data: SoatDossier; report: ProviderAdapterReport }> {
  const checkedAt = new Date().toISOString();
  const started = Date.now();
  const dir = getAuthorizedProvidersDirectory();
  const tariff = classifySoatTariffCategory({
    vehicleType: input.vehicleType,
    displacementCc: input.displacementCc,
    vehicleClass: input.vehicleCategory === 'camioneta' ? 'campero_camioneta' : undefined,
  });

  const probe = await fetchAuthorizedAdapterJson('RUNT_SOAT_API_URL', 'RUNT_SOAT_API_KEY', {
    placa: input.plate,
  });

  const expiryDate = input.existing?.expiryDate ?? null;
  const classification = classifySoatState({
    expiryDate,
    verifiedByOfficialSource: Boolean(expiryDate),
    sourceUnavailable: probe.status === 'upstream_unavailable',
  });

  const soatInsurers = dir.providers
    .filter((p) => p.supportsSoat)
    .map((p) => ({
      id: p.id,
      shortName: p.shortName,
      officialSoatUrl: p.officialSoatUrl,
      integrationStatus: p.integrationStatus,
    }));

  const anyInsurerConfigured = soatInsurers.some((i) => i.integrationStatus === 'configured');

  const data: SoatDossier = {
    status: probe.status,
    classification: classification.classification,
    classificationLabel: classification.label,
    tone: classification.tone,
    sourceName: 'RUNT SOAT · Superfinanciera Colombia',
    sourceUrl: RUNT_SOAT_PORTAL_URL,
    lastUpdatedAt: checkedAt,
    policyNumber: input.existing?.policyNumber ?? null,
    insurerName: input.existing?.insurerName ?? null,
    issueDate: input.existing?.issueDate ?? null,
    validFrom: input.existing?.validFrom ?? null,
    expiryDate,
    daysRemaining: classification.daysRemaining,
    renewalStatus:
      classification.classification === 'vencido'
        ? 'Renovación urgente requerida'
        : classification.classification === 'proximo_a_vencer'
          ? 'Ventana de renovación abierta'
          : classification.classification === 'vigente'
            ? 'Póliza vigente — sin renovación inmediata'
            : 'Pendiente de verificación oficial en RUNT',
    tariffCategoryLabel: tariff.categoryLabel,
    tariffNote: tariff.tariffNote,
    history: input.existing?.history ?? [],
    reminderSchedule: buildPlannedReminderSchedule(expiryDate, input.leadDays),
    authorizedInsurers: soatInsurers,
  };

  return {
    data,
    report: {
      id: 'aseguradoras',
      name: 'Aseguradoras Autorizadas SOAT & Todo Riesgo',
      category: 'Cotización y emisión SOAT / Seguros',
      status: anyInsurerConfigured ? 'configured' : 'pending_credentials',
      operational: anyInsurerConfigured,
      sourceUrl: 'https://www.superfinanciera.gov.co/',
      lastCheckedAt: checkedAt,
      latencyMs: Date.now() - started,
      message: anyInsurerConfigured
        ? 'Al menos una aseguradora autorizada configurada en servidor.'
        : 'Clasificación tarifaria Superfinanciera operativa; emisión directa pendiente de convenio de intermediación con aseguradoras (SURA, Bolívar, Mundial, AXA Colpatria, Estado).',
      commercialRequirement:
        'Acuerdo comercial de intermediación / agencia de seguros vigilada por Superfinanciera con cada aseguradora.',
      technicalRequirement:
        'Configurar *_SOAT_API_URL y *_SOAT_API_KEY + RUNT_SOAT_API_URL/KEY en el servidor.',
    },
  };
}

async function queryTecnomecanicaAdapter(input: {
  plate: string;
  cityCode: ColombianCityCode;
  leadDays: ReminderLeadDay[];
  existing?: TecnomecanicaDossier;
}): Promise<TecnomecanicaDossier> {
  const checkedAt = new Date().toISOString();
  const rtmDir = getRtmAndPeritajeDirectory();
  const probe = await fetchAuthorizedAdapterJson('RUNT_RTM_API_URL', 'RUNT_RTM_API_KEY', {
    placa: input.plate,
  });

  const expiryDate = input.existing?.expiryDate ?? null;
  const evalDoc = evaluateDocumentStatus(expiryDate, new Date(), 30);

  let tone: DashboardIndicatorTone = 'gray';
  let statusLabel = 'Pendiente de verificación';
  if (expiryDate) {
    if (evalDoc.status === 'expired') {
      tone = 'red';
      statusLabel = 'Vencida';
    } else if (evalDoc.status === 'expiring_soon') {
      tone = 'yellow';
      statusLabel = `Próxima a vencer (${evalDoc.daysRemaining}d)`;
    } else if (evalDoc.status === 'valid') {
      tone = 'green';
      statusLabel = `Vigente (${evalDoc.daysRemaining} días)`;
    }
  } else if (probe.status === 'upstream_unavailable') {
    statusLabel = 'No disponible';
  }

  const cityCdas = rtmDir.cdaCenters.filter((c) => c.cityCode === input.cityCode);

  return {
    status: probe.status,
    tone,
    statusLabel,
    sourceName: 'RUNT Revisión Tecnomecánica · Red CDA',
    sourceUrl: RUNT_RTM_CONSULTATION_URL,
    lastUpdatedAt: checkedAt,
    certificateNumber: input.existing?.certificateNumber ?? null,
    issueDate: input.existing?.issueDate ?? null,
    expiryDate,
    cdaName: input.existing?.cdaName ?? null,
    daysRemaining: evalDoc.daysRemaining,
    nextMandatoryDate: expiryDate,
    history: input.existing?.history ?? [],
    reminderSchedule: buildPlannedReminderSchedule(expiryDate, input.leadDays),
    cdaDirectoryUrl: RUNT_CDA_DIRECTORY_URL,
    availableCdaCount: cityCdas.length || rtmDir.cdaCenters.length,
  };
}

async function querySimitAndMobilityAdapter(input: {
  plate: string;
  cityCode: ColombianCityCode;
  existing?: FinesDossier;
}): Promise<{
  data: FinesDossier;
  simitReport: ProviderAdapterReport;
  mobilityReport: ProviderAdapterReport;
}> {
  const checkedAt = new Date().toISOString();
  const mobDir = getOfficialMobilityDirectory();
  const simitAuth = mobDir.authorities.find((a) => a.id === 'simit')!;
  const localAuth = mobDir.authorities.find((a) => a.cityCode === input.cityCode) ?? simitAuth;

  const [simitProbe, localProbe] = await Promise.all([
    fetchAuthorizedAdapterJson('SIMIT_API_URL', 'SIMIT_API_KEY', { placa: input.plate }),
    fetchAuthorizedAdapterJson(
      `MOVILIDAD_${input.cityCode.toUpperCase()}_API_URL`,
      `MOVILIDAD_${input.cityCode.toUpperCase()}_API_KEY`,
      { placa: input.plate }
    ),
  ]);

  const vehicleFines: FineDossierItem[] = input.existing?.vehicleFines ?? [];
  const ownerPersonFines: FineDossierItem[] = input.existing?.ownerPersonFines ?? [];

  const activeVehicleFines = vehicleFines.filter((f) => f.status !== 'pagado');
  const activeOwnerFines = ownerPersonFines.filter((f) => f.status !== 'pagado');
  const vehiclePendingTotalCop = activeVehicleFines.reduce((sum, f) => sum + f.pendingAmountCop, 0);
  const ownerPendingTotalCop = activeOwnerFines.reduce((sum, f) => sum + f.pendingAmountCop, 0);
  const agreementsCount = [...vehicleFines, ...ownerPersonFines].filter(
    (f) => f.status === 'acuerdo_pago'
  ).length;

  const wasVerified = Boolean(
    input.existing &&
      (input.existing.status === 'configured' ||
        input.existing.status === 'operational' ||
        input.existing.statusLabel.startsWith('Verificado') ||
        vehicleFines.length > 0 ||
        ownerPersonFines.length > 0)
  );

  let tone: DashboardIndicatorTone = 'gray';
  let statusLabel = 'Pendiente de verificación SIMIT';

  if (activeVehicleFines.length > 0) {
    tone = 'red';
    statusLabel = `${activeVehicleFines.length} infracción(es) del vehículo`;
  } else if (activeOwnerFines.length > 0) {
    tone = 'yellow';
    statusLabel = `Sin multas del vehículo · ${activeOwnerFines.length} del propietario`;
  } else if (wasVerified) {
    tone = 'green';
    statusLabel = 'Verificado sin comparendos pendientes';
  }

  const data: FinesDossier = {
    status: simitProbe.status,
    tone,
    statusLabel,
    sourceName: simitAuth.name,
    sourceUrl: simitAuth.officialQueryUrl,
    localAuthorityName: localAuth.name,
    localAuthorityUrl: localAuth.officialQueryUrl,
    lastUpdatedAt: checkedAt,
    attributionPolicyNote:
      'No Me Lavo separa estrictamente las infracciones asociadas a la placa del vehículo (ej. fotomultas o comparendos al automotor) de aquellas impuestas a la persona (documento del propietario). Nunca se atribuyen automáticamente todas las multas personales al vehículo.',
    vehicleFines,
    ownerPersonFines,
    vehiclePendingTotalCop,
    ownerPendingTotalCop,
    paymentAgreementsCount: agreementsCount,
  };

  return {
    data,
    simitReport: {
      id: 'simit',
      name: 'SIMIT · Federación Colombiana de Municipios',
      category: 'Multas, comparendos y fotomultas nacionales',
      status: simitProbe.status,
      operational: simitProbe.status === 'configured',
      sourceUrl: simitAuth.officialQueryUrl,
      lastCheckedAt: checkedAt,
      latencyMs: simitProbe.latencyMs,
      message: simitProbe.note,
      commercialRequirement:
        'Convenio interadministrativo o contrato de acceso autorizado con la Federación Colombiana de Municipios (SIMIT). No se evaden captchas del portal público.',
      technicalRequirement: 'Configurar SIMIT_API_URL y SIMIT_API_KEY con esquema contractual homologado.',
    },
    mobilityReport: {
      id: 'secretarias_movilidad',
      name: `Secretarías de Movilidad (${localAuth.shortName})`,
      category: 'Comparendos locales, cursos pedagógicos e impugnación',
      status: localProbe.status,
      operational: localProbe.status === 'configured',
      sourceUrl: localAuth.officialQueryUrl,
      lastCheckedAt: checkedAt,
      latencyMs: localProbe.latencyMs,
      message: localProbe.note,
      commercialRequirement:
        'Convenio con cada Secretaría de Movilidad municipal (Bogotá SDM/VUS, Medellín, Cali, Barranquilla, Bucaramanga, Cartagena).',
      technicalRequirement:
        'Configurar MOVILIDAD_<CIUDAD>_API_URL y MOVILIDAD_<CIUDAD>_API_KEY en el servidor.',
    },
  };
}

async function queryHaciendaTaxesAdapter(input: {
  plate: string;
  cityCode: ColombianCityCode;
  existing?: TaxesDossier;
}): Promise<{ data: TaxesDossier; report: ProviderAdapterReport }> {
  const checkedAt = new Date().toISOString();
  const jurisdiction = getTaxJurisdiction(input.cityCode);
  const envPrefix = `HACIENDA_${input.cityCode.toUpperCase()}`;
  const probe = await fetchAuthorizedAdapterJson(`${envPrefix}_API_URL`, `${envPrefix}_API_KEY`, {
    placa: input.plate,
  });

  const existing = input.existing;
  const hasPending = Boolean(existing && existing.pendingYears.length > 0);
  const hasVerifiedPaid = Boolean(
    existing && !hasPending && existing.statusLabel.toLowerCase().includes('al día')
  );

  let tone: DashboardIndicatorTone = 'gray';
  let statusLabel = 'Pendiente de verificación en Hacienda';
  if (hasPending) {
    const dueEval = existing?.paymentDeadline
      ? evaluateDocumentStatus(existing.paymentDeadline, new Date(), 30)
      : null;
    tone = dueEval?.status === 'expired' ? 'red' : 'yellow';
    statusLabel =
      dueEval?.status === 'expired'
        ? `Vigencia(s) en mora (${existing!.pendingYears.join(', ')})`
        : `Pendiente vigencia ${existing!.pendingYears.join(', ')}`;
  } else if (hasVerifiedPaid) {
    tone = 'green';
    statusLabel = 'Impuesto al día (verificado)';
  }

  const data: TaxesDossier = {
    status: probe.status,
    tone,
    statusLabel,
    sourceName: jurisdiction.authorityName,
    sourceUrl: jurisdiction.officialTaxPortalUrl,
    liquidationUrl: jurisdiction.liquidationUrl,
    minTransporteBaseUrl: jurisdiction.minTransporteBaseUrl,
    lastUpdatedAt: checkedAt,
    registrationDepartment: jurisdiction.departmentName,
    commercialAppraisalCop: existing?.commercialAppraisalCop ?? null,
    taxableBaseCop: existing?.taxableBaseCop ?? null,
    pendingYears: existing?.pendingYears ?? [],
    pendingAmountCop: existing?.pendingAmountCop ?? null,
    interestCop: existing?.interestCop ?? null,
    activeDiscountsNote: jurisdiction.discountPolicyNote,
    discountDeadline: existing?.discountDeadline ?? null,
    paymentDeadline: existing?.paymentDeadline ?? null,
    calendarNote: jurisdiction.calendarNote,
    jurisdictionDisclaimer:
      'Colombia no cuenta con una única API nacional unificada para impuestos vehiculares: cada departamento y Bogotá D.C. administra su propia Secretaría de Hacienda y calendario tributario.',
  };

  return {
    data,
    report: {
      id: 'secretarias_hacienda',
      name: `Secretarías de Hacienda (${jurisdiction.departmentName})`,
      category: 'Impuesto vehicular, avalúo y liquidación departamental',
      status: probe.status,
      operational: probe.status === 'configured',
      sourceUrl: jurisdiction.officialTaxPortalUrl,
      lastCheckedAt: checkedAt,
      latencyMs: probe.latencyMs,
      message: `${probe.note} Jurisdicción seleccionada: ${jurisdiction.departmentName}.`,
      commercialRequirement:
        'Convenio tecnológico individual con la Secretaría de Hacienda de Bogotá D.C. o cada Gobernación departamental.',
      technicalRequirement:
        'Configurar HACIENDA_<CIUDAD>_API_URL y HACIENDA_<CIUDAD>_API_KEY por jurisdicción.',
    },
  };
}

async function queryHistoryFasecoldaAppraisalAdapters(input: {
  plate: string;
  existing?: VehicleHistoryDossier;
}): Promise<{
  data: VehicleHistoryDossier;
  fasecoldaReport: ProviderAdapterReport;
  historyReport: ProviderAdapterReport;
  appraisalReport: ProviderAdapterReport;
}> {
  const checkedAt = new Date().toISOString();

  const [fasecoldaProbe, historyProbe, appraisalProbe] = await Promise.all([
    fetchAuthorizedAdapterJson('FASECOLDA_API_URL', 'FASECOLDA_API_KEY', { placa: input.plate }),
    fetchAuthorizedAdapterJson('VEHICLE_HISTORY_API_URL', 'VEHICLE_HISTORY_API_KEY', {
      placa: input.plate,
    }),
    fetchAuthorizedAdapterJson('APPRAISAL_API_URL', 'APPRAISAL_API_KEY', { placa: input.plate }),
  ]);

  const freeTierItems: VehicleHistoryDossier['freeTierItems'] = [
    {
      id: 'runt_basic_history',
      label: 'Estado de matrícula, SOAT, RTM y limitaciones básicas',
      tier: 'free',
      status: isAdapterConfigured('RUNT_VEHICLE_API_URL', 'RUNT_VEHICLE_API_KEY')
        ? 'configured'
        : 'official_portal_only',
      summary:
        'Consulta ciudadana gratuita disponible directamente en el portal oficial del RUNT con placa y documento del propietario.',
      sourceName: 'RUNT Consulta Ciudadana',
      sourceUrl: RUNT_SOAT_PORTAL_URL,
    },
    {
      id: 'policia_theft_notice',
      label: 'Verificación de antecedentes y reportes de hurto',
      tier: 'free',
      status: 'official_portal_only',
      summary:
        'Los reportes oficiales de hurto se validan mediante la Policía Nacional / RUNT / DIJIN; nunca asumas ausencia de hurto sin certificado oficial.',
      sourceName: 'RUNT / Policía Nacional',
      sourceUrl: 'https://www.runt.gov.co/consultaCiudadana/',
    },
    {
      id: 'mintransporte_sibga',
      label: 'Base gravable oficial (SIBGA)',
      tier: 'free',
      status: 'official_portal_only',
      summary:
        'Consulta pública anual de bases gravables publicada por el Ministerio de Transporte de Colombia.',
      sourceName: 'Ministerio de Transporte · SIBGA',
      sourceUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
    },
  ];

  const paidTierItems: VehicleHistoryDossier['paidTierItems'] = [
    {
      id: 'runt_historico_pago',
      label: 'Histórico Vehicular Oficial RUNT (accidentes, traspasos, propietarios anonimizados, prendas y embargos)',
      tier: 'paid',
      status: historyProbe.status,
      summary:
        'Informe oficial pago emitido por Concesión RUNT (incluye historial de propietarios sin exponer identidades personales innecesarias, traspasos, prendas, embargos, limitaciones de dominio, accidentes reportados, RTM y seguros).',
      sourceName: 'RUNT Histórico Vehicular (Servicio Pago)',
      sourceUrl: 'https://www.runt.gov.co/ciudadano/historico-vehicular',
    },
    {
      id: 'fasecolda_siniestros',
      label: 'Siniestros asegurados y Guía de Valores Fasecolda',
      tier: 'paid',
      status: fasecoldaProbe.status,
      summary:
        'Consulta de reclamaciones/siniestros asegurados (mayor cuantía/pérdida total) y avalúo comercial de referencia según Guía de Valores Fasecolda (requiere licencia comercial).',
      sourceName: 'Fasecolda (Licencia Comercial)',
      sourceUrl: 'https://www.fasecolda.com/',
    },
    {
      id: 'inspections_mileage',
      label: 'Kilometraje registrado e historial de inspecciones / peritajes',
      tier: 'paid',
      status: appraisalProbe.status,
      summary:
        'Registros históricos de kilometraje e inspecciones técnicas emitidos por centros autorizados (Colserauto, Automás) sujetos a convenio.',
      sourceName: 'Proveedores Autorizados de Peritaje',
      sourceUrl: 'https://www.colserauto.com/',
    },
  ];

  const data: VehicleHistoryDossier = {
    status: historyProbe.status,
    tone: historyProbe.status === 'configured' ? 'green' : 'gray',
    statusLabel:
      historyProbe.status === 'configured'
        ? 'Proveedor de historial conectado'
        : 'Consulta oficial disponible (gratuito y pago diferenciados)',
    sourceName: 'RUNT Histórico Vehicular · Fasecolda · SIBGA',
    sourceUrl: 'https://www.runt.gov.co/ciudadano/historico-vehicular',
    lastUpdatedAt: checkedAt,
    noAbsenceGuaranteeDisclaimer:
      'Aviso legal obligatorio: la ausencia de registros en las fuentes consultadas NO certifica ni debe interpretarse como ausencia de accidentes, siniestros, embargos, prendas, multas o reportes de hurto. Verifica siempre con el Histórico Vehicular Oficial del RUNT y peritaje físico/SIJIN antes de comprar un vehículo.',
    freeTierItems,
    paidTierItems,
    recordedMileageKm: input.existing?.recordedMileageKm ?? null,
    commercialAppraisalSource:
      appraisalProbe.status === 'configured'
        ? 'Proveedor comercial configurado'
        : 'Guía de Valores Fasecolda / SIBGA MinTransporte (consulta oficial)',
  };

  return {
    data,
    fasecoldaReport: {
      id: 'fasecolda',
      name: 'Fasecolda · Guía de Valores y Siniestros',
      category: 'Avalúo comercial y siniestros asegurados',
      status: fasecoldaProbe.status,
      operational: fasecoldaProbe.status === 'configured',
      sourceUrl: 'https://www.fasecolda.com/',
      lastCheckedAt: checkedAt,
      latencyMs: fasecoldaProbe.latencyMs,
      message: fasecoldaProbe.note,
      commercialRequirement:
        'Licencia comercial vigente con Fasecolda para consumo de Guía de Valores y consulta de siniestros asegurados.',
      technicalRequirement: 'Configurar FASECOLDA_API_URL y FASECOLDA_API_KEY en el servidor.',
    },
    historyReport: {
      id: 'historial_vehicular',
      name: 'Proveedores de Historial Vehicular (RUNT Histórico)',
      category: 'Antecedentes, traspasos, prendas, embargos y hurto',
      status: historyProbe.status,
      operational: historyProbe.status === 'configured',
      sourceUrl: 'https://www.runt.gov.co/ciudadano/historico-vehicular',
      lastCheckedAt: checkedAt,
      latencyMs: historyProbe.latencyMs,
      message: historyProbe.note,
      commercialRequirement:
        'Convenio pago por transacción con RUNT Histórico Vehicular o integrador autorizado (servicio pago diferenciado del gratuito).',
      technicalRequirement: 'Configurar VEHICLE_HISTORY_API_URL y VEHICLE_HISTORY_API_KEY.',
    },
    appraisalReport: {
      id: 'avaluos_comerciales',
      name: 'Avalúos Comerciales y Bases Gravables',
      category: 'Referencia de valor comercial y base gravable',
      status: appraisalProbe.status,
      operational: appraisalProbe.status === 'configured',
      sourceUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
      lastCheckedAt: checkedAt,
      latencyMs: appraisalProbe.latencyMs,
      message: appraisalProbe.note,
      commercialRequirement:
        'Licencia comercial con proveedor de avalúos (Fasecolda / Motor / Guía de Valores) o consulta manual gratuita en SIBGA.',
      technicalRequirement: 'Configurar APPRAISAL_API_URL y APPRAISAL_API_KEY.',
    },
  };
}

function queryPicoYPlacaAdapter(input: {
  plate: string;
  vehicleType: 'carro' | 'moto';
  powertrain: 'combustion' | 'hibrido' | 'electrico';
  cityCode: ColombianCityCode;
  now?: Date;
}): { data: RestrictionsDossier; report: ProviderAdapterReport } {
  const started = Date.now();
  const now = input.now ?? new Date();
  const tomorrow = new Date(now.getTime() + 86_400_000);
  const cityConfig = getPicoCityConfig(input.cityCode);

  const todayEval = evaluatePicoYPlacaForDate({
    plate: input.plate,
    vehicleType: input.vehicleType,
    powertrain: input.powertrain,
    cityCode: input.cityCode,
    date: now,
  });

  const tomorrowEval = evaluatePicoYPlacaForDate({
    plate: input.plate,
    vehicleType: input.vehicleType,
    powertrain: input.powertrain,
    cityCode: input.cityCode,
    date: tomorrow,
  });

  // Scan next 14 days to find the next active restriction date
  let nextRestrictionDate: string | null = null;
  let nextRestrictionSummary = 'Sin restricción programada en los próximos 14 días según normativa vigente.';
  for (let offset = 1; offset <= 14; offset++) {
    const candidate = new Date(now.getTime() + offset * 86_400_000);
    const ev = evaluatePicoYPlacaForDate({
      plate: input.plate,
      vehicleType: input.vehicleType,
      powertrain: input.powertrain,
      cityCode: input.cityCode,
      date: candidate,
    });
    if (ev.isRestrictedDay) {
      nextRestrictionDate = ev.dateIso;
      nextRestrictionSummary = `Próxima restricción el ${ev.dateIso} (${ev.scheduleLabel}).`;
      break;
    }
  }

  const upcomingHolidays = getUpcomingColombianHolidays(now, 2);
  const specialHolidaySummary = upcomingHolidays.length
    ? `Próximo festivo nacional: ${upcomingHolidays[0].name} (${upcomingHolidays[0].dateIso}). ${cityConfig.holidayPolicy.summary}`
    : cityConfig.holidayPolicy.summary;

  const exemptionsSummary =
    input.powertrain === 'electrico'
      ? cityConfig.evHybridExceptions.electricDetail
      : input.powertrain === 'hibrido'
        ? cityConfig.evHybridExceptions.hybridDetail
        : `${cityConfig.evHybridExceptions.electricDetail} ${cityConfig.solidario.available ? cityConfig.solidario.summary : ''}`.trim();

  const regionalSummary = cityConfig.regionalRule.applies
    ? `${cityConfig.regionalRule.title}: ${cityConfig.regionalRule.summary}`
    : `Sin Pico y Placa Regional ordinario en ${cityConfig.name}. ${cityConfig.regionalRule.summary}`;

  const tone: DashboardIndicatorTone = todayEval.isRestrictedDay
    ? 'red'
    : tomorrowEval.isRestrictedDay
      ? 'yellow'
      : 'green';

  const data: RestrictionsDossier = {
    status: 'operational',
    tone,
    sourceName: `${todayEval.sourceName} (Act. ${todayEval.lastUpdated})`,
    sourceUrl: todayEval.sourceUrl,
    lastUpdatedAt: now.toISOString(),
    cityCode: input.cityCode,
    cityLabel: cityConfig.name,
    canCirculateToday: !todayEval.isRestrictedDay,
    todayStatusLabel: todayEval.statusLabel,
    todayDetail: todayEval.detail,
    todaySchedule: todayEval.scheduleLabel,
    canCirculateTomorrow: !tomorrowEval.isRestrictedDay,
    tomorrowStatusLabel: tomorrowEval.statusLabel,
    tomorrowDetail: tomorrowEval.detail,
    nextRestrictionDate,
    nextRestrictionSummary,
    regionalSummary,
    exemptionsSummary,
    specialRestrictionsSummary: specialHolidaySummary,
    preRestrictionAlertNote: tomorrowEval.isRestrictedDay
      ? `Alerta automática programada: mañana tienes restricción (${tomorrowEval.scheduleLabel}). Se notifica la noche anterior y 1 hora antes del inicio.`
      : 'Monitoreo activo: recibirás aviso previo antes de la próxima jornada de restricción.',
  };

  return {
    data,
    report: {
      id: 'pico_y_placa',
      name: 'Motor Oficial Pico y Placa Colombia',
      category: 'Restricciones municipales, regionales y festivos',
      status: 'operational',
      operational: true,
      sourceUrl: todayEval.sourceUrl,
      lastCheckedAt: now.toISOString(),
      latencyMs: Date.now() - started,
      message: `Operativo con normativa municipal verificada de ${cityConfig.name} (${cityConfig.decreeValidity}).`,
      commercialRequirement: 'Ninguno — normativa pública oficial verificada por ciudad.',
      technicalRequirement:
        'Operativo. Opcionalmente puede enlazarse PICO_Y_PLACA_OFFICIAL_FEED_URL (.gov.co HTTPS) para sincronización automática de decretos.',
    },
  };
}

function buildRecommendedServices(dossier: {
  soat: SoatDossier;
  tecnomecanica: TecnomecanicaDossier;
  fines: FinesDossier;
  taxes: TaxesDossier;
  restrictions: RestrictionsDossier;
  history: VehicleHistoryDossier;
}): IntegralVehicleDossier['recommendedServices'] {
  const recs: IntegralVehicleDossier['recommendedServices'] = [];

  if (dossier.soat.tone === 'red' || dossier.soat.tone === 'yellow') {
    recs.push({
      id: 'rec-soat',
      title: dossier.soat.tone === 'red' ? 'Renovar SOAT de inmediato' : 'Cotizar renovación de SOAT',
      reason: `${dossier.soat.classificationLabel} · ${dossier.soat.tariffCategoryLabel}`,
      priority: dossier.soat.tone,
      actionType: 'soat',
      url: dossier.soat.sourceUrl,
    });
  } else {
    recs.push({
      id: 'rec-soat-verify',
      title: 'Verificar póliza SOAT en RUNT',
      reason: 'Confirma fecha de vencimiento para activar recordatorios automáticos 30/15/7/3/1 días.',
      priority: 'gray',
      actionType: 'soat',
      url: dossier.soat.sourceUrl,
    });
  }

  if (dossier.tecnomecanica.tone === 'red' || dossier.tecnomecanica.tone === 'yellow') {
    recs.push({
      id: 'rec-rtm',
      title: 'Agendar cita en Centro CDA habilitado',
      reason: `${dossier.tecnomecanica.statusLabel} · ${dossier.tecnomecanica.availableCdaCount} centros referenciados.`,
      priority: dossier.tecnomecanica.tone,
      actionType: 'rtm_cda',
      url: dossier.tecnomecanica.cdaDirectoryUrl,
    });
  }

  if (dossier.fines.vehicleFines.some((f) => f.status !== 'pagado')) {
    recs.push({
      id: 'rec-fines',
      title: 'Revisar descuentos y curso pedagógico SIMIT',
      reason: 'Aprovecha hasta 50% o 25% de descuento dentro de los plazos legales de la Ley 769.',
      priority: 'red',
      actionType: 'fines',
      url: dossier.fines.sourceUrl,
    });
  }

  if (!dossier.restrictions.canCirculateToday || !dossier.restrictions.canCirculateTomorrow) {
    recs.push({
      id: 'rec-pico',
      title: 'Planear movilidad / Pico y Placa Solidario',
      reason: dossier.restrictions.todayDetail,
      priority: dossier.restrictions.tone,
      actionType: 'pico_y_placa',
      url: dossier.restrictions.sourceUrl,
    });
  }

  recs.push({
    id: 'rec-taxes',
    title: `Liquidar impuesto vehicular (${dossier.taxes.registrationDepartment})`,
    reason: dossier.taxes.activeDiscountsNote,
    priority: dossier.taxes.tone,
    actionType: 'taxes',
    url: dossier.taxes.liquidationUrl,
  });

  recs.push({
    id: 'rec-history',
    title: 'Consultar Histórico Vehicular Oficial RUNT',
    reason: 'Verifica antecedentes completos, prendas, embargos y siniestros antes de comprar o vender.',
    priority: 'gray',
    actionType: 'history',
    url: dossier.history.sourceUrl,
  });

  return recs;
}

function computeOverallHealth(parts: {
  soat: DashboardIndicatorTone;
  rtm: DashboardIndicatorTone;
  fines: DashboardIndicatorTone;
  taxes: DashboardIndicatorTone;
  restrictions: DashboardIndicatorTone;
}): { tone: DashboardIndicatorTone; headline: string; subline: string } {
  const tones = [parts.soat, parts.rtm, parts.fines, parts.taxes, parts.restrictions];
  const redCount = tones.filter((t) => t === 'red').length;
  const yellowCount = tones.filter((t) => t === 'yellow').length;
  const grayCount = tones.filter((t) => t === 'gray').length;

  if (redCount > 0) {
    return {
      tone: 'red',
      headline:
        redCount === 1
          ? '1 obligación vencida o restricción activa hoy'
          : `${redCount} alertas críticas requieren atención`,
      subline: 'Revisa los indicadores en rojo y usa los enlaces oficiales para regularizar.',
    };
  }
  if (yellowCount > 0) {
    return {
      tone: 'yellow',
      headline: `${yellowCount} ${yellowCount === 1 ? 'obligación próxima' : 'obligaciones próximas'} a vencer o en alerta`,
      subline: 'Anticípate a vencimientos y restricciones con recordatorios automáticos.',
    };
  }
  if (grayCount >= 3) {
    return {
      tone: 'gray',
      headline: 'Consulta parcial completada · Fuentes institucionales pendientes de convenio API',
      subline:
        'Pico y Placa y clasificación tarifaria están activos; verifica tus fechas oficiales en RUNT, SIMIT y Hacienda para activar el monitoreo completo.',
    };
  }
  return {
    tone: 'green',
    headline: 'Obligaciones verificadas al día',
    subline: 'Sin pendientes críticos detectados en las fuentes verificadas.',
  };
}

// --- Public Engine Operations ---

export async function executeIntegralVehicleLookup(input: {
  ownerId: string;
  plate: string;
  documentType: ColombianDocumentType;
  documentNumber: string;
  vehicleCategory: IntegralVehicleCategory;
  cityCode: ColombianCityCode;
  dataTreatmentAuthorized: boolean;
  ownerQueryAuthorized: boolean;
}): Promise<
  | { ok: true; cached: boolean; dossier: IntegralVehicleDossier }
  | { ok: false; statusCode: number; error: string; fieldErrors?: Record<string, string> }
> {
  const safeCity: ColombianCityCode = VALID_CITY_SET.has(input.cityCode) ? input.cityCode : 'bogota';
  const validation = validateIntegralLookupInput({
    ...input,
    cityCode: safeCity,
  });

  if (!validation.valid) {
    return {
      ok: false,
      statusCode: 400,
      error: Object.values(validation.errors)[0] ?? 'Datos de consulta vehicular inválidos.',
      fieldErrors: validation.errors as Record<string, string>,
    };
  }

  const catDef =
    INTEGRAL_VEHICLE_CATEGORIES.find((c) => c.id === input.vehicleCategory) ??
    INTEGRAL_VEHICLE_CATEGORIES[0];

  const docHash = hashOwnerDocument(input.documentType, validation.normalizedPlate + ':' + input.documentNumber.replace(/[\s.\-]/g, '').toUpperCase());
  const cacheKey = `${input.ownerId}:${validation.normalizedPlate}:${docHash}`;

  const existingRecord = store.vehicles.find(
    (v) => v.ownerId === input.ownerId && v.dossier.plate === validation.normalizedPlate
  );

  const cachedEntry = responseCache.get(cacheKey);
  if (cachedEntry && Date.now() < cachedEntry.expiresAt && existingRecord) {
    return { ok: true, cached: true, dossier: existingRecord.dossier };
  }

  const now = new Date();
  const leadDays: ReminderLeadDay[] = existingRecord?.dossier.reminderLeadDays ?? [...REMINDER_LEAD_DAYS];

  // Parallel asynchronous provider queries with partial-response tolerance
  const [runtRes, soatRes, rtmRes, finesRes, taxesRes, historyRes] = await Promise.all([
    queryRuntAdapter({
      plate: validation.normalizedPlate,
      docType: input.documentType,
      vehicleCategory: input.vehicleCategory,
      existing: existingRecord?.dossier.runt,
    }),
    querySoatAndInsurersAdapter({
      plate: validation.normalizedPlate,
      vehicleType: catDef.vehicleType,
      displacementCc: existingRecord?.dossier.runt.displacementCc ?? null,
      vehicleCategory: input.vehicleCategory,
      leadDays,
      existing: existingRecord?.dossier.soat,
    }),
    queryTecnomecanicaAdapter({
      plate: validation.normalizedPlate,
      cityCode: safeCity,
      leadDays,
      existing: existingRecord?.dossier.tecnomecanica,
    }),
    querySimitAndMobilityAdapter({
      plate: validation.normalizedPlate,
      cityCode: safeCity,
      existing: existingRecord?.dossier.fines,
    }),
    queryHaciendaTaxesAdapter({
      plate: validation.normalizedPlate,
      cityCode: safeCity,
      existing: existingRecord?.dossier.taxes,
    }),
    queryHistoryFasecoldaAppraisalAdapters({
      plate: validation.normalizedPlate,
      existing: existingRecord?.dossier.history,
    }),
  ]);

  const picoRes = queryPicoYPlacaAdapter({
    plate: validation.normalizedPlate,
    vehicleType: catDef.vehicleType,
    powertrain: catDef.powertrain,
    cityCode: safeCity,
    now,
  });

  const providers: ProviderAdapterReport[] = [
    picoRes.report,
    runtRes.report,
    soatRes.report,
    finesRes.simitReport,
    finesRes.mobilityReport,
    taxesRes.report,
    historyRes.fasecoldaReport,
    historyRes.historyReport,
    historyRes.appraisalReport,
  ];

  const overall = computeOverallHealth({
    soat: soatRes.data.tone,
    rtm: rtmRes.tone,
    fines: finesRes.data.tone,
    taxes: taxesRes.data.tone,
    restrictions: picoRes.data.tone,
  });

  const vehicleId = existingRecord?.id ?? `vhl-${crypto.randomUUID().slice(0, 12)}`;
  const historyEntry = {
    id: `upd-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: now.toISOString(),
    source: 'Motor Integral (9 adaptadores)',
    summary: `Consulta ejecutada para ${validation.formattedPlate} (${safeCity}).`,
    changesDetected: existingRecord
      ? ['Actualización de fuentes disponibles completada.']
      : ['Registro inicial creado con consentimiento Ley 1581 de 2012.'],
  };

  const dossier: IntegralVehicleDossier = {
    id: vehicleId,
    plate: validation.normalizedPlate,
    formattedPlate: validation.formattedPlate,
    vehicleCategory: input.vehicleCategory,
    vehicleType: catDef.vehicleType,
    powertrain: catDef.powertrain,
    serviceType: catDef.serviceType,
    cityCode: safeCity,
    maskedOwnerDoc: validation.maskedDocument,
    documentType: input.documentType,
    consentReceipt: {
      version: LEY_1581_CONSENT_VERSION,
      acceptedAt: now.toISOString(),
      retentionDays: 90,
      rawDocumentStored: false,
    },
    lastUpdatedAt: now.toISOString(),
    overallTone: overall.tone,
    overallHeadline: overall.headline,
    overallSubline: overall.subline,
    runt: runtRes.data,
    soat: soatRes.data,
    tecnomecanica: rtmRes,
    fines: finesRes.data,
    taxes: taxesRes.data,
    history: historyRes.data,
    restrictions: picoRes.data,
    recommendedServices: buildRecommendedServices({
      soat: soatRes.data,
      tecnomecanica: rtmRes,
      fines: finesRes.data,
      taxes: taxesRes.data,
      restrictions: picoRes.data,
      history: historyRes.data,
    }),
    providers,
    updateHistory: [historyEntry, ...(existingRecord?.dossier.updateHistory ?? [])].slice(0, 20),
    monitoringEnabled: existingRecord?.dossier.monitoringEnabled ?? true,
    reminderLeadDays: leadDays,
  };

  const nextStored: StoredVehicleLookup = {
    id: vehicleId,
    ownerId: input.ownerId,
    ownerDocHash: docHash,
    dossier,
  };

  store.vehicles = [
    nextStored,
    ...store.vehicles.filter((v) => v.id !== vehicleId),
  ].slice(0, 200);

  store.auditLogs = [
    createSanitizedAuditEntry({
      ownerId: input.ownerId,
      action: 'vehicle_lookup',
      plate: validation.normalizedPlate,
      maskedOwnerDoc: validation.maskedDocument,
      sourcesQueried: providers.map((p) => p.id),
      outcome: providers.every((p) => p.operational) ? 'ok' : 'partial',
    }),
    ...store.auditLogs,
  ].slice(0, 300);

  responseCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, vehicleId });
  evaluateMonitoringForVehicle(nextStored, now);
  saveLookupStore(store);

  return { ok: true, cached: false, dossier };
}

export function listOwnerVehicles(ownerId: string): IntegralVehicleDossier[] {
  return store.vehicles
    .filter((v) => v.ownerId === ownerId)
    .map((v) => v.dossier);
}

export function getAuthorizedVehicleById(
  ownerId: string,
  vehicleId: string
): { found: boolean; authorized: boolean; dossier: IntegralVehicleDossier | null } {
  const match = store.vehicles.find((v) => v.id === vehicleId);
  if (!match) return { found: false, authorized: false, dossier: null };
  if (match.ownerId !== ownerId) return { found: true, authorized: false, dossier: null };
  return { found: true, authorized: true, dossier: match.dossier };
}

export async function refreshAuthorizedVehicle(input: {
  ownerId: string;
  vehicleId: string;
  source?: string;
}): Promise<
  | { ok: true; dossier: IntegralVehicleDossier; refreshedSources: string[] }
  | { ok: false; statusCode: number; error: string }
> {
  const idx = store.vehicles.findIndex((v) => v.id === input.vehicleId);
  if (idx === -1) return { ok: false, statusCode: 404, error: 'Vehículo no encontrado.' };
  if (store.vehicles[idx].ownerId !== input.ownerId) {
    return { ok: false, statusCode: 403, error: 'No tienes autorización para actualizar este vehículo.' };
  }

  const current = store.vehicles[idx].dossier;
  const targetSource = (input.source ?? 'all').toLowerCase();
  const now = new Date();
  const refreshedSources: string[] = [];

  let nextRunt = current.runt;
  let nextSoat = current.soat;
  let nextRtm = current.tecnomecanica;
  let nextFines = current.fines;
  let nextTaxes = current.taxes;
  let nextHistory = current.history;
  let nextRestrictions = current.restrictions;
  const providerMap = new Map(current.providers.map((p) => [p.id, p]));

  if (targetSource === 'all' || targetSource === 'runt') {
    const res = await queryRuntAdapter({
      plate: current.plate,
      docType: current.documentType,
      vehicleCategory: current.vehicleCategory,
      existing: current.runt,
    });
    nextRunt = res.data;
    providerMap.set(res.report.id, res.report);
    refreshedSources.push('runt');
  }

  if (targetSource === 'all' || targetSource === 'soat') {
    const res = await querySoatAndInsurersAdapter({
      plate: current.plate,
      vehicleType: current.vehicleType,
      displacementCc: nextRunt.displacementCc,
      vehicleCategory: current.vehicleCategory,
      leadDays: current.reminderLeadDays,
      existing: current.soat,
    });
    nextSoat = res.data;
    providerMap.set(res.report.id, res.report);
    refreshedSources.push('soat');
  }

  if (targetSource === 'all' || targetSource === 'rtm' || targetSource === 'tecnomecanica') {
    nextRtm = await queryTecnomecanicaAdapter({
      plate: current.plate,
      cityCode: current.cityCode,
      leadDays: current.reminderLeadDays,
      existing: current.tecnomecanica,
    });
    refreshedSources.push('tecnomecanica');
  }

  if (targetSource === 'all' || targetSource === 'fines' || targetSource === 'simit') {
    const res = await querySimitAndMobilityAdapter({
      plate: current.plate,
      cityCode: current.cityCode,
      existing: current.fines,
    });
    nextFines = res.data;
    providerMap.set(res.simitReport.id, res.simitReport);
    providerMap.set(res.mobilityReport.id, res.mobilityReport);
    refreshedSources.push('fines');
  }

  if (targetSource === 'all' || targetSource === 'taxes' || targetSource === 'hacienda') {
    const res = await queryHaciendaTaxesAdapter({
      plate: current.plate,
      cityCode: current.cityCode,
      existing: current.taxes,
    });
    nextTaxes = res.data;
    providerMap.set(res.report.id, res.report);
    refreshedSources.push('taxes');
  }

  if (targetSource === 'all' || targetSource === 'history') {
    const res = await queryHistoryFasecoldaAppraisalAdapters({
      plate: current.plate,
      existing: current.history,
    });
    nextHistory = res.data;
    providerMap.set(res.fasecoldaReport.id, res.fasecoldaReport);
    providerMap.set(res.historyReport.id, res.historyReport);
    providerMap.set(res.appraisalReport.id, res.appraisalReport);
    refreshedSources.push('history');
  }

  if (targetSource === 'all' || targetSource === 'pico_y_placa' || targetSource === 'restrictions') {
    const res = queryPicoYPlacaAdapter({
      plate: current.plate,
      vehicleType: current.vehicleType,
      powertrain: current.powertrain,
      cityCode: current.cityCode,
      now,
    });
    nextRestrictions = res.data;
    providerMap.set(res.report.id, res.report);
    refreshedSources.push('pico_y_placa');
  }

  const overall = computeOverallHealth({
    soat: nextSoat.tone,
    rtm: nextRtm.tone,
    fines: nextFines.tone,
    taxes: nextTaxes.tone,
    restrictions: nextRestrictions.tone,
  });

  const updatedDossier: IntegralVehicleDossier = {
    ...current,
    lastUpdatedAt: now.toISOString(),
    overallTone: overall.tone,
    overallHeadline: overall.headline,
    overallSubline: overall.subline,
    runt: nextRunt,
    soat: nextSoat,
    tecnomecanica: nextRtm,
    fines: nextFines,
    taxes: nextTaxes,
    history: nextHistory,
    restrictions: nextRestrictions,
    providers: Array.from(providerMap.values()),
    recommendedServices: buildRecommendedServices({
      soat: nextSoat,
      tecnomecanica: nextRtm,
      fines: nextFines,
      taxes: nextTaxes,
      restrictions: nextRestrictions,
      history: nextHistory,
    }),
    updateHistory: [
      {
        id: `upd-${crypto.randomUUID().slice(0, 8)}`,
        timestamp: now.toISOString(),
        source: targetSource === 'all' ? 'Actualización manual completa' : `Fuente: ${targetSource}`,
        summary: `Se consultaron ${refreshedSources.join(', ')}.`,
        changesDetected: [],
      },
      ...current.updateHistory,
    ].slice(0, 20),
  };

  store.vehicles[idx] = { ...store.vehicles[idx], dossier: updatedDossier };
  store.auditLogs = [
    createSanitizedAuditEntry({
      ownerId: input.ownerId,
      action: 'vehicle_refresh',
      plate: current.plate,
      maskedOwnerDoc: current.maskedOwnerDoc,
      sourcesQueried: refreshedSources,
      outcome: 'ok',
    }),
    ...store.auditLogs,
  ].slice(0, 300);

  evaluateMonitoringForVehicle(store.vehicles[idx], now);
  saveLookupStore(store);

  return { ok: true, dossier: updatedDossier, refreshedSources };
}

/**
 * Allows the authorized owner to record real verified official data obtained directly from
 * RUNT, SIMIT, or Secretaría de Hacienda portals, triggering real change detection and alerts.
 */
export function syncOwnerVerifiedOfficialData(input: {
  ownerId: string;
  vehicleId: string;
  patch: {
    brand?: string;
    line?: string;
    modelYear?: string;
    color?: string;
    displacementCc?: number | null;
    transitAuthority?: string;
    engineNumber?: string;
    chassisNumber?: string;
    vin?: string;
    soatExpiryDate?: string | null;
    soatPolicyNumber?: string;
    soatInsurerName?: string;
    rtmExpiryDate?: string | null;
    rtmCertificateNumber?: string;
    rtmCdaName?: string;
    taxStatus?: 'al_dia' | 'pendiente';
    taxPendingYear?: number | null;
    taxAmountCop?: number | null;
    taxPaymentDeadline?: string | null;
    newFine?: {
      infractionNumber: string;
      kind: 'comparendo' | 'fotomulta' | 'multa';
      scope: 'vehicle' | 'owner_person';
      date: string;
      transitAuthority: string;
      description: string;
      originalAmountCop: number;
      pendingAmountCop: number;
      discountDeadline?: string | null;
    };
    reminderLeadDays?: number[];
    monitoringEnabled?: boolean;
  };
}): { ok: true; dossier: IntegralVehicleDossier; changesDetected: string[] } | { ok: false; statusCode: number; error: string } {
  const idx = store.vehicles.findIndex((v) => v.id === input.vehicleId);
  if (idx === -1) return { ok: false, statusCode: 404, error: 'Vehículo no encontrado.' };
  if (store.vehicles[idx].ownerId !== input.ownerId) {
    return { ok: false, statusCode: 403, error: 'No tienes autorización para modificar este vehículo.' };
  }

  const now = new Date();
  const current = store.vehicles[idx].dossier;
  const p = input.patch;
  const changesDetected: string[] = [];

  const nextLeadDays: ReminderLeadDay[] = Array.isArray(p.reminderLeadDays)
    ? (p.reminderLeadDays.filter((d) =>
        (REMINDER_LEAD_DAYS as readonly number[]).includes(d)
      ) as ReminderLeadDay[])
    : current.reminderLeadDays;
  const effectiveLeadDays = nextLeadDays.length > 0 ? nextLeadDays : current.reminderLeadDays;

  // RUNT verified specs (masking sensitive motor/chasis/VIN)
  const nextRunt: RuntVehicleData = {
    ...current.runt,
    brand: typeof p.brand === 'string' && p.brand.trim() ? p.brand.trim().slice(0, 60) : current.runt.brand,
    line: typeof p.line === 'string' && p.line.trim() ? p.line.trim().slice(0, 60) : current.runt.line,
    modelYear:
      typeof p.modelYear === 'string' && /^\d{4}$/.test(p.modelYear.trim())
        ? p.modelYear.trim()
        : current.runt.modelYear,
    color: typeof p.color === 'string' && p.color.trim() ? p.color.trim().slice(0, 40) : current.runt.color,
    displacementCc:
      typeof p.displacementCc === 'number' && Number.isFinite(p.displacementCc) && p.displacementCc > 0
        ? Math.round(p.displacementCc)
        : current.runt.displacementCc,
    transitAuthority:
      typeof p.transitAuthority === 'string' && p.transitAuthority.trim()
        ? p.transitAuthority.trim().slice(0, 80)
        : current.runt.transitAuthority,
    maskedEngineNumber:
      maskSensitiveVehicleIdentifier(p.engineNumber) ?? current.runt.maskedEngineNumber,
    maskedChassisNumber:
      maskSensitiveVehicleIdentifier(p.chassisNumber) ?? current.runt.maskedChassisNumber,
    maskedVin: maskSensitiveVehicleIdentifier(p.vin) ?? current.runt.maskedVin,
    lastUpdatedAt: now.toISOString(),
  };
  if (nextRunt.brand || nextRunt.modelYear) {
    nextRunt.tone = 'green';
    nextRunt.technicalSummaryNote =
      'Ficha técnica registrada desde verificación oficial RUNT con identificadores sensibles enmascarados.';
  }

  // SOAT update & change detection
  let nextSoat = current.soat;
  if (p.soatExpiryDate !== undefined || p.soatInsurerName || p.soatPolicyNumber) {
    const newExpiry =
      p.soatExpiryDate === null
        ? null
        : typeof p.soatExpiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.soatExpiryDate)
          ? p.soatExpiryDate
          : current.soat.expiryDate;
    if (newExpiry && newExpiry !== current.soat.expiryDate) {
      changesDetected.push(
        current.soat.expiryDate
          ? `Renovación/cambio SOAT detectado: nuevo vencimiento ${newExpiry}.`
          : `Vigencia SOAT registrada: vence ${newExpiry}.`
      );
      emitDeduplicatedNotification({
        ownerId: input.ownerId,
        vehicleId: current.id,
        plate: current.plate,
        dedupeKey: `${current.id}:document_change:soat:${newExpiry}`,
        category: 'document_change',
        title: `SOAT actualizado · ${current.formattedPlate}`,
        body: `Se registró nueva vigencia SOAT con vencimiento ${newExpiry}. Recordatorios 30/15/7/3/1 días activados.`,
        severity: 'green',
        now,
      });
    }
    const cls = classifySoatState({ expiryDate: newExpiry, verifiedByOfficialSource: Boolean(newExpiry), now });
    nextSoat = {
      ...current.soat,
      expiryDate: newExpiry,
      policyNumber:
        typeof p.soatPolicyNumber === 'string' && p.soatPolicyNumber.trim()
          ? p.soatPolicyNumber.trim().slice(0, 40)
          : current.soat.policyNumber,
      insurerName:
        typeof p.soatInsurerName === 'string' && p.soatInsurerName.trim()
          ? p.soatInsurerName.trim().slice(0, 80)
          : current.soat.insurerName,
      classification: cls.classification,
      classificationLabel: cls.label,
      tone: cls.tone,
      daysRemaining: cls.daysRemaining,
      reminderSchedule: buildPlannedReminderSchedule(newExpiry, effectiveLeadDays),
      lastUpdatedAt: now.toISOString(),
    };
  }

  // RTM update
  let nextRtm = current.tecnomecanica;
  if (p.rtmExpiryDate !== undefined || p.rtmCdaName || p.rtmCertificateNumber) {
    const newRtmExpiry =
      p.rtmExpiryDate === null
        ? null
        : typeof p.rtmExpiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.rtmExpiryDate)
          ? p.rtmExpiryDate
          : current.tecnomecanica.expiryDate;
    if (newRtmExpiry && newRtmExpiry !== current.tecnomecanica.expiryDate) {
      changesDetected.push(`Tecnomecánica actualizada: vence ${newRtmExpiry}.`);
    }
    const evalRtm = evaluateDocumentStatus(newRtmExpiry, now, 30);
    const tone: DashboardIndicatorTone = !newRtmExpiry
      ? 'gray'
      : evalRtm.status === 'expired'
        ? 'red'
        : evalRtm.status === 'expiring_soon'
          ? 'yellow'
          : 'green';
    nextRtm = {
      ...current.tecnomecanica,
      expiryDate: newRtmExpiry,
      nextMandatoryDate: newRtmExpiry,
      certificateNumber:
        typeof p.rtmCertificateNumber === 'string' && p.rtmCertificateNumber.trim()
          ? p.rtmCertificateNumber.trim().slice(0, 40)
          : current.tecnomecanica.certificateNumber,
      cdaName:
        typeof p.rtmCdaName === 'string' && p.rtmCdaName.trim()
          ? p.rtmCdaName.trim().slice(0, 80)
          : current.tecnomecanica.cdaName,
      daysRemaining: evalRtm.daysRemaining,
      tone,
      statusLabel: !newRtmExpiry
        ? 'Pendiente de verificación'
        : evalRtm.status === 'expired'
          ? 'Vencida'
          : evalRtm.status === 'expiring_soon'
            ? `Próxima a vencer (${evalRtm.daysRemaining}d)`
            : `Vigente (${evalRtm.daysRemaining} días)`,
      reminderSchedule: buildPlannedReminderSchedule(newRtmExpiry, effectiveLeadDays),
      lastUpdatedAt: now.toISOString(),
    };
  }

  // Taxes update
  let nextTaxes = current.taxes;
  if (p.taxStatus) {
    if (p.taxStatus === 'al_dia') {
      nextTaxes = {
        ...current.taxes,
        tone: 'green',
        statusLabel: 'Impuesto al día (verificado)',
        pendingYears: [],
        pendingAmountCop: 0,
        lastUpdatedAt: now.toISOString(),
      };
      changesDetected.push('Impuesto vehicular marcado al día.');
    } else {
      const year =
        typeof p.taxPendingYear === 'number' && p.taxPendingYear >= 2015 && p.taxPendingYear <= 2035
          ? Math.round(p.taxPendingYear)
          : now.getFullYear();
      const deadline =
        typeof p.taxPaymentDeadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.taxPaymentDeadline)
          ? p.taxPaymentDeadline
          : null;
      const dueEval = deadline ? evaluateDocumentStatus(deadline, now, 30) : null;
      nextTaxes = {
        ...current.taxes,
        tone: dueEval?.status === 'expired' ? 'red' : 'yellow',
        statusLabel: `Pendiente vigencia ${year}`,
        pendingYears: [year],
        pendingAmountCop:
          typeof p.taxAmountCop === 'number' && Number.isFinite(p.taxAmountCop) && p.taxAmountCop >= 0
            ? Math.round(p.taxAmountCop)
            : current.taxes.pendingAmountCop,
        paymentDeadline: deadline,
        lastUpdatedAt: now.toISOString(),
      };
      changesDetected.push(`Obligación tributaria ${year} registrada.`);
      emitDeduplicatedNotification({
        ownerId: input.ownerId,
        vehicleId: current.id,
        plate: current.plate,
        dedupeKey: `${current.id}:vehicle_taxes:${year}:registered`,
        category: 'vehicle_taxes',
        title: `Nueva obligación tributaria ${year} · ${current.formattedPlate}`,
        body: `Se registró impuesto vehicular pendiente en ${current.taxes.registrationDepartment}.`,
        severity: nextTaxes.tone,
        now,
      });
    }
  }

  // Fines update (strictly separating vehicle vs owner_person!)
  let nextFines = current.fines;
  if (p.newFine && p.newFine.infractionNumber.trim()) {
    const newItem: FineDossierItem = {
      id: `fine-${crypto.randomUUID().slice(0, 8)}`,
      infractionNumber: p.newFine.infractionNumber.trim().slice(0, 40),
      kind: p.newFine.kind,
      scope: p.newFine.scope,
      date: /^\d{4}-\d{2}-\d{2}$/.test(p.newFine.date) ? p.newFine.date : getTodayIsoDate(),
      transitAuthority: p.newFine.transitAuthority.trim().slice(0, 80) || current.fines.localAuthorityName,
      description: p.newFine.description.trim().slice(0, 180) || 'Comparendo registrado desde consulta SIMIT',
      originalAmountCop: Math.max(0, Math.round(p.newFine.originalAmountCop)),
      interestCop: 0,
      pendingAmountCop: Math.max(0, Math.round(p.newFine.pendingAmountCop)),
      status: 'pendiente',
      applicableDiscountPct: 50,
      discountDeadline:
        p.newFine.discountDeadline && /^\d{4}-\d{2}-\d{2}$/.test(p.newFine.discountDeadline)
          ? p.newFine.discountDeadline
          : null,
      paymentAgreement: null,
      officialPaymentUrl: current.fines.sourceUrl,
    };

    const vehicleFines =
      newItem.scope === 'vehicle'
        ? [newItem, ...current.fines.vehicleFines]
        : current.fines.vehicleFines;
    const ownerPersonFines =
      newItem.scope === 'owner_person'
        ? [newItem, ...current.fines.ownerPersonFines]
        : current.fines.ownerPersonFines;

    const vehiclePendingTotalCop = vehicleFines
      .filter((f) => f.status !== 'pagado')
      .reduce((s, f) => s + f.pendingAmountCop, 0);
    const ownerPendingTotalCop = ownerPersonFines
      .filter((f) => f.status !== 'pagado')
      .reduce((s, f) => s + f.pendingAmountCop, 0);

    nextFines = {
      ...current.fines,
      vehicleFines,
      ownerPersonFines,
      vehiclePendingTotalCop,
      ownerPendingTotalCop,
      tone: vehiclePendingTotalCop > 0 ? 'red' : ownerPendingTotalCop > 0 ? 'yellow' : 'green',
      statusLabel:
        vehiclePendingTotalCop > 0
          ? `${vehicleFines.filter((f) => f.status !== 'pagado').length} infracción(es) del vehículo`
          : `Sin multas del vehículo · ${ownerPersonFines.length} del propietario`,
      lastUpdatedAt: now.toISOString(),
    };
    changesDetected.push(
      `Nueva infracción (${newItem.scope === 'vehicle' ? 'vehículo' : 'propietario'}): ${newItem.infractionNumber}.`
    );
    emitDeduplicatedNotification({
      ownerId: input.ownerId,
      vehicleId: current.id,
      plate: current.plate,
      dedupeKey: `${current.id}:new_fines:${newItem.infractionNumber}`,
      category: 'new_fines',
      title: `Nueva multa detectada · ${current.formattedPlate}`,
      body: `Comparendo ${newItem.infractionNumber} (${newItem.scope === 'vehicle' ? 'asociado al vehículo' : 'asociado al propietario'}).`,
      severity: newItem.scope === 'vehicle' ? 'red' : 'yellow',
      now,
    });
  }

  const overall = computeOverallHealth({
    soat: nextSoat.tone,
    rtm: nextRtm.tone,
    fines: nextFines.tone,
    taxes: nextTaxes.tone,
    restrictions: current.restrictions.tone,
  });

  const updated: IntegralVehicleDossier = {
    ...current,
    lastUpdatedAt: now.toISOString(),
    overallTone: overall.tone,
    overallHeadline: overall.headline,
    overallSubline: overall.subline,
    runt: nextRunt,
    soat: nextSoat,
    tecnomecanica: nextRtm,
    fines: nextFines,
    taxes: nextTaxes,
    monitoringEnabled:
      typeof p.monitoringEnabled === 'boolean' ? p.monitoringEnabled : current.monitoringEnabled,
    reminderLeadDays: effectiveLeadDays,
    recommendedServices: buildRecommendedServices({
      soat: nextSoat,
      tecnomecanica: nextRtm,
      fines: nextFines,
      taxes: nextTaxes,
      restrictions: current.restrictions,
      history: current.history,
    }),
    updateHistory: [
      {
        id: `upd-${crypto.randomUUID().slice(0, 8)}`,
        timestamp: now.toISOString(),
        source: 'Sincronización de datos verificados por el propietario',
        summary: changesDetected.join(' ') || 'Preferencias de monitoreo actualizadas.',
        changesDetected,
      },
      ...current.updateHistory,
    ].slice(0, 20),
  };

  store.vehicles[idx] = { ...store.vehicles[idx], dossier: updated };
  store.auditLogs = [
    createSanitizedAuditEntry({
      ownerId: input.ownerId,
      action: 'verified_data_sync',
      plate: current.plate,
      maskedOwnerDoc: current.maskedOwnerDoc,
      sourcesQueried: ['owner_verified_portal_sync'],
      outcome: 'ok',
    }),
    ...store.auditLogs,
  ].slice(0, 300);

  evaluateMonitoringForVehicle(store.vehicles[idx], now);
  saveLookupStore(store);

  return { ok: true, dossier: updated, changesDetected };
}

export function deleteAuthorizedVehicle(
  ownerId: string,
  vehicleId: string
): { ok: true } | { ok: false; statusCode: number; error: string } {
  const match = store.vehicles.find((v) => v.id === vehicleId);
  if (!match) return { ok: false, statusCode: 404, error: 'Vehículo no encontrado.' };
  if (match.ownerId !== ownerId) {
    return { ok: false, statusCode: 403, error: 'No tienes autorización para eliminar este vehículo.' };
  }
  store.vehicles = store.vehicles.filter((v) => v.id !== vehicleId);
  store.notifications = store.notifications.filter((n) => n.vehicleId !== vehicleId);
  store.auditLogs = [
    createSanitizedAuditEntry({
      ownerId,
      action: 'vehicle_delete',
      plate: match.dossier.plate,
      maskedOwnerDoc: match.dossier.maskedOwnerDoc,
      sourcesQueried: ['local_store'],
      outcome: 'ok',
    }),
    ...store.auditLogs,
  ].slice(0, 300);
  saveLookupStore(store);
  return { ok: true };
}

/**
 * Ley 1581 de 2012 Right to Erasure (Supresión de datos personales).
 */
export function purgeOwnerPersonalData(ownerId: string): {
  deletedVehicles: number;
  deletedNotifications: number;
} {
  const deletedVehicles = store.vehicles.filter((v) => v.ownerId === ownerId).length;
  const deletedNotifications = store.notifications.filter((n) => n.ownerId === ownerId).length;

  store.vehicles = store.vehicles.filter((v) => v.ownerId !== ownerId);
  store.notifications = store.notifications.filter((n) => n.ownerId !== ownerId);
  for (const key of responseCache.keys()) {
    if (key.startsWith(`${ownerId}:`)) responseCache.delete(key);
  }
  store.auditLogs = [
    createSanitizedAuditEntry({
      ownerId,
      action: 'privacy_purge',
      sourcesQueried: ['ley_1581_erasure'],
      outcome: 'ok',
    }),
    ...store.auditLogs,
  ].slice(0, 300);
  saveLookupStore(store);

  return { deletedVehicles, deletedNotifications };
}

// --- Backend Automatic Monitoring & Deduplicated Notification Engine ---

function isFcmServerConfigured(): boolean {
  return (
    isEnvConfigured('FCM_PROJECT_ID') &&
    isEnvConfigured('FCM_CLIENT_EMAIL') &&
    isEnvConfigured('FCM_PRIVATE_KEY')
  );
}

function emitDeduplicatedNotification(input: {
  ownerId: string;
  vehicleId: string;
  plate: string;
  dedupeKey: string;
  category: VehicleMonitoringNotification['category'];
  title: string;
  body: string;
  severity: DashboardIndicatorTone;
  now: Date;
}): boolean {
  if (store.emittedDedupeKeys.includes(input.dedupeKey)) {
    return false;
  }
  const notif: VehicleMonitoringNotification = {
    id: `ntf-${crypto.randomUUID().slice(0, 10)}`,
    ownerId: input.ownerId,
    vehicleId: input.vehicleId,
    plate: input.plate,
    dedupeKey: input.dedupeKey,
    category: input.category,
    title: input.title,
    body: input.body,
    severity: input.severity,
    read: false,
    deliveryChannel: isFcmServerConfigured()
      ? 'in_app_and_fcm_configured'
      : 'in_app_ready_fcm_pending',
    createdAt: input.now.toISOString(),
  };

  store.emittedDedupeKeys = [input.dedupeKey, ...store.emittedDedupeKeys].slice(0, 2000);
  store.notifications = [notif, ...store.notifications].slice(0, 500);
  return true;
}

function evaluateMonitoringForVehicle(record: StoredVehicleLookup, now: Date = new Date()): number {
  const d = record.dossier;
  if (!d.monitoringEnabled) return 0;

  let created = 0;

  // 1. SOAT reminders (30, 15, 7, 3, 1 days + expired)
  for (const rem of buildDueLeadDayReminders({
    vehicleId: d.id,
    plate: d.formattedPlate,
    category: 'soat_expiry',
    obligationLabel: 'SOAT',
    dueDate: d.soat.expiryDate,
    enabledLeadDays: d.reminderLeadDays,
    now,
  })) {
    if (
      emitDeduplicatedNotification({
        ownerId: record.ownerId,
        vehicleId: d.id,
        plate: d.plate,
        dedupeKey: rem.dedupeKey,
        category: 'soat_expiry',
        title: rem.title,
        body: rem.body,
        severity: rem.severity,
        now,
      })
    ) {
      created += 1;
    }
  }

  // 2. Tecnomecánica reminders (30, 15, 7, 3, 1 days + expired)
  for (const rem of buildDueLeadDayReminders({
    vehicleId: d.id,
    plate: d.formattedPlate,
    category: 'rtm_expiry',
    obligationLabel: 'Revisión Tecnomecánica',
    dueDate: d.tecnomecanica.expiryDate,
    enabledLeadDays: d.reminderLeadDays,
    now,
  })) {
    if (
      emitDeduplicatedNotification({
        ownerId: record.ownerId,
        vehicleId: d.id,
        plate: d.plate,
        dedupeKey: rem.dedupeKey,
        category: 'rtm_expiry',
        title: rem.title,
        body: rem.body,
        severity: rem.severity,
        now,
      })
    ) {
      created += 1;
    }
  }

  // 3. Tax deadline reminders
  for (const rem of buildDueLeadDayReminders({
    vehicleId: d.id,
    plate: d.formattedPlate,
    category: 'vehicle_taxes',
    obligationLabel: `Impuesto vehicular (${d.taxes.registrationDepartment})`,
    dueDate: d.taxes.paymentDeadline,
    enabledLeadDays: d.reminderLeadDays,
    now,
  })) {
    if (
      emitDeduplicatedNotification({
        ownerId: record.ownerId,
        vehicleId: d.id,
        plate: d.plate,
        dedupeKey: rem.dedupeKey,
        category: 'vehicle_taxes',
        title: rem.title,
        body: rem.body,
        severity: rem.severity,
        now,
      })
    ) {
      created += 1;
    }
  }

  // 4. Fine discount deadlines
  for (const fine of [...d.fines.vehicleFines, ...d.fines.ownerPersonFines]) {
    if (fine.status === 'pagado' || !fine.discountDeadline) continue;
    for (const rem of buildDueLeadDayReminders({
      vehicleId: d.id,
      plate: d.formattedPlate,
      category: 'fines_discount',
      obligationLabel: `Descuento comparendo ${fine.infractionNumber}`,
      dueDate: fine.discountDeadline,
      enabledLeadDays: d.reminderLeadDays,
      now,
    })) {
      if (
        emitDeduplicatedNotification({
          ownerId: record.ownerId,
          vehicleId: d.id,
          plate: d.plate,
          dedupeKey: `${rem.dedupeKey}:${fine.infractionNumber}`,
          category: 'fines_discount',
          title: rem.title,
          body: rem.body,
          severity: rem.severity,
          now,
        })
      ) {
        created += 1;
      }
    }
  }

  // 5. Pico y Placa pre-restriction automatic alert (evaluates fresh for today & tomorrow)
  const picoFresh = queryPicoYPlacaAdapter({
    plate: d.plate,
    vehicleType: d.vehicleType,
    powertrain: d.powertrain,
    cityCode: d.cityCode,
    now,
  });
  record.dossier.restrictions = picoFresh.data;

  const todayIso = now.toISOString().slice(0, 10);
  if (!picoFresh.data.canCirculateToday) {
    if (
      emitDeduplicatedNotification({
        ownerId: record.ownerId,
        vehicleId: d.id,
        plate: d.plate,
        dedupeKey: `${d.id}:pico_y_placa:${todayIso}:today`,
        category: 'pico_y_placa',
        title: `Pico y Placa activo hoy · ${d.formattedPlate}`,
        body: `${picoFresh.data.cityLabel}: ${picoFresh.data.todaySchedule}. ${picoFresh.data.todayDetail}`,
        severity: 'red',
        now,
      })
    ) {
      created += 1;
    }
  } else if (!picoFresh.data.canCirculateTomorrow) {
    const tomorrowIso = new Date(now.getTime() + 86_400_000).toISOString().slice(0, 10);
    if (
      emitDeduplicatedNotification({
        ownerId: record.ownerId,
        vehicleId: d.id,
        plate: d.plate,
        dedupeKey: `${d.id}:pico_y_placa:${tomorrowIso}:advance`,
        category: 'pico_y_placa',
        title: `Aviso previo Pico y Placa mañana · ${d.formattedPlate}`,
        body: `Mañana (${tomorrowIso}) aplica restricción en ${picoFresh.data.cityLabel}. ${picoFresh.data.tomorrowDetail}`,
        severity: 'yellow',
        now,
      })
    ) {
      created += 1;
    }
  }

  return created;
}

export function runVehicleMonitoringCycle(now: Date = new Date()): {
  evaluatedVehicles: number;
  newNotifications: number;
  ranAt: string;
  fcmConfigured: boolean;
} {
  let newNotifications = 0;
  for (const record of store.vehicles) {
    newNotifications += evaluateMonitoringForVehicle(record, now);
  }
  store.lastMonitoringRunAt = now.toISOString();
  saveLookupStore(store);

  return {
    evaluatedVehicles: store.vehicles.length,
    newNotifications,
    ranAt: store.lastMonitoringRunAt,
    fcmConfigured: isFcmServerConfigured(),
  };
}

let monitoringTimer: NodeJS.Timeout | null = null;
export function startVehicleMonitoringWorker(): void {
  if (monitoringTimer) return;
  // Runs every 15 minutes in background on Express server without requiring an open client tab
  monitoringTimer = setInterval(() => {
    try {
      runVehicleMonitoringCycle(new Date());
    } catch {
      // Never crash server on background cycle
    }
  }, 15 * 60_000);
  monitoringTimer.unref?.();
}

export function listOwnerNotifications(ownerId: string): {
  notifications: VehicleMonitoringNotification[];
  unreadCount: number;
  lastMonitoringRunAt: string | null;
  fcmConfigured: boolean;
} {
  const list = store.notifications.filter((n) => n.ownerId === ownerId);
  return {
    notifications: list,
    unreadCount: list.filter((n) => !n.read).length,
    lastMonitoringRunAt: store.lastMonitoringRunAt,
    fcmConfigured: isFcmServerConfigured(),
  };
}

export function markOwnerNotificationRead(
  ownerId: string,
  notificationId: string
): boolean {
  const match = store.notifications.find(
    (n) => n.id === notificationId && n.ownerId === ownerId
  );
  if (!match) return false;
  match.read = true;
  saveLookupStore(store);
  return true;
}

export function getGlobalProvidersStatusReport(): {
  generatedAt: string;
  operationalCount: number;
  pendingCount: number;
  fcmPushConfigured: boolean;
  providers: ProviderAdapterReport[];
} {
  const now = new Date();
  const checkedAt = now.toISOString();
  const providers: ProviderAdapterReport[] = [
    {
      id: 'pico_y_placa',
      name: 'Motor Oficial Pico y Placa Colombia',
      category: 'Restricciones municipales, regionales y festivos',
      status: 'operational',
      operational: true,
      sourceUrl: 'https://www.movilidadbogota.gov.co/',
      lastCheckedAt: checkedAt,
      latencyMs: 1,
      message: 'Operativo en tiempo real para Bogotá, Medellín, Cali, Barranquilla, Bucaramanga y Cartagena.',
      commercialRequirement: 'Ninguno (normativa pública oficial).',
      technicalRequirement: 'Operativo. Feed opcional PICO_Y_PLACA_OFFICIAL_FEED_URL (.gov.co).',
    },
    {
      id: 'runt',
      name: 'RUNT · Registro Único Nacional de Tránsito',
      category: 'Ficha técnica, matrícula, limitaciones, SOAT y RTM',
      status: isAdapterConfigured('RUNT_VEHICLE_API_URL', 'RUNT_VEHICLE_API_KEY')
        ? 'configured'
        : 'pending_credentials',
      operational: isAdapterConfigured('RUNT_VEHICLE_API_URL', 'RUNT_VEHICLE_API_KEY'),
      sourceUrl: RUNT_SOAT_PORTAL_URL,
      lastCheckedAt: checkedAt,
      latencyMs: 0,
      message: isAdapterConfigured('RUNT_VEHICLE_API_URL', 'RUNT_VEHICLE_API_KEY')
        ? 'Credenciales configuradas en servidor.'
        : 'Pendiente de convenio con Concesión RUNT 2.0 y credenciales API. Enlace oficial disponible.',
      commercialRequirement: 'Convenio autorizado con Concesión RUNT 2.0 S.A.S.',
      technicalRequirement: 'Variables RUNT_VEHICLE_API_URL, RUNT_VEHICLE_API_KEY, RUNT_SOAT_API_*, RUNT_RTM_API_*.',
    },
    {
      id: 'simit',
      name: 'SIMIT · Federación Colombiana de Municipios',
      category: 'Multas, comparendos, fotomultas y acuerdos de pago',
      status: isAdapterConfigured('SIMIT_API_URL', 'SIMIT_API_KEY')
        ? 'configured'
        : 'pending_credentials',
      operational: isAdapterConfigured('SIMIT_API_URL', 'SIMIT_API_KEY'),
      sourceUrl: 'https://www.fcm.org.co/simit/#/home-public',
      lastCheckedAt: checkedAt,
      latencyMs: 0,
      message: isAdapterConfigured('SIMIT_API_URL', 'SIMIT_API_KEY')
        ? 'Credenciales configuradas en servidor.'
        : 'Pendiente de convenio oficial con FCM-SIMIT. No se evaden captchas; enlace oficial disponible.',
      commercialRequirement: 'Convenio interadministrativo/comercial con Federación Colombiana de Municipios.',
      technicalRequirement: 'Variables SIMIT_API_URL y SIMIT_API_KEY.',
    },
    {
      id: 'secretarias_movilidad',
      name: 'Secretarías de Movilidad Municipales',
      category: 'Comparendos locales, cursos pedagógicos e impugnación',
      status: isAdapterConfigured('MOVILIDAD_BOGOTA_API_URL', 'MOVILIDAD_BOGOTA_API_KEY')
        ? 'configured'
        : 'pending_credentials',
      operational: isAdapterConfigured('MOVILIDAD_BOGOTA_API_URL', 'MOVILIDAD_BOGOTA_API_KEY'),
      sourceUrl: 'https://www.movilidadbogota.gov.co/',
      lastCheckedAt: checkedAt,
      latencyMs: 0,
      message: 'Pendiente de convenios municipales individuales. Directorio oficial operativo.',
      commercialRequirement: 'Convenio con cada Secretaría de Movilidad y CIA habilitados.',
      technicalRequirement: 'Variables MOVILIDAD_<CIUDAD>_API_URL y MOVILIDAD_<CIUDAD>_API_KEY.',
    },
    {
      id: 'secretarias_hacienda',
      name: 'Secretarías de Hacienda Departamentales',
      category: 'Impuesto vehicular por jurisdicción y calendario tributario',
      status: isAdapterConfigured('HACIENDA_BOGOTA_API_URL', 'HACIENDA_BOGOTA_API_KEY')
        ? 'configured'
        : 'pending_credentials',
      operational: isAdapterConfigured('HACIENDA_BOGOTA_API_URL', 'HACIENDA_BOGOTA_API_KEY'),
      sourceUrl: 'https://www.haciendabogota.gov.co/',
      lastCheckedAt: checkedAt,
      latencyMs: 0,
      message: 'Directorio oficial por departamento operativo; liquidación API pendiente por jurisdicción.',
      commercialRequirement: 'Convenio individual con SDH Bogotá y cada Gobernación departamental.',
      technicalRequirement: 'Variables HACIENDA_<CIUDAD>_API_URL y HACIENDA_<CIUDAD>_API_KEY.',
    },
    {
      id: 'aseguradoras',
      name: 'Aseguradoras Autorizadas (SURA, Bolívar, Mundial, AXA, Estado, Allianz)',
      category: 'Cotización y emisión de SOAT y Seguros Todo Riesgo',
      status: getAuthorizedProvidersDirectory().providers.some(
        (p) => p.integrationStatus === 'configured'
      )
        ? 'configured'
        : 'pending_credentials',
      operational: getAuthorizedProvidersDirectory().providers.some(
        (p) => p.integrationStatus === 'configured'
      ),
      sourceUrl: 'https://www.superfinanciera.gov.co/',
      lastCheckedAt: checkedAt,
      latencyMs: 0,
      message: 'Clasificador tarifario Superfinanciera operativo; emisión en línea pendiente de convenio.',
      commercialRequirement: 'Contrato de intermediación de seguros vigilada por Superfinanciera.',
      technicalRequirement: 'Variables SURA_SOAT_API_*, BOLIVAR_SOAT_API_*, MUNDIAL_SOAT_API_*, etc.',
    },
    {
      id: 'fasecolda',
      name: 'Fasecolda · Guía de Valores y Siniestros',
      category: 'Avalúo comercial y siniestros asegurados',
      status: isAdapterConfigured('FASECOLDA_API_URL', 'FASECOLDA_API_KEY')
        ? 'configured'
        : 'pending_credentials',
      operational: isAdapterConfigured('FASECOLDA_API_URL', 'FASECOLDA_API_KEY'),
      sourceUrl: 'https://www.fasecolda.com/',
      lastCheckedAt: checkedAt,
      latencyMs: 0,
      message: 'Pendiente de licencia comercial Fasecolda.',
      commercialRequirement: 'Suscripción/licencia comercial con Fasecolda.',
      technicalRequirement: 'Variables FASECOLDA_API_URL y FASECOLDA_API_KEY.',
    },
    {
      id: 'historial_vehicular',
      name: 'Historial Vehicular Certificado (RUNT Histórico)',
      category: 'Accidentes, traspasos, prendas, embargos y hurto (servicio pago)',
      status: isAdapterConfigured('VEHICLE_HISTORY_API_URL', 'VEHICLE_HISTORY_API_KEY')
        ? 'configured'
        : 'pending_credentials',
      operational: isAdapterConfigured('VEHICLE_HISTORY_API_URL', 'VEHICLE_HISTORY_API_KEY'),
      sourceUrl: 'https://www.runt.gov.co/ciudadano/historico-vehicular',
      lastCheckedAt: checkedAt,
      latencyMs: 0,
      message: 'Diferenciado en consulta gratuita vs informe pago; API pendiente de contrato.',
      commercialRequirement: 'Contrato pago por consulta con Concesión RUNT o integrador autorizado.',
      technicalRequirement: 'Variables VEHICLE_HISTORY_API_URL y VEHICLE_HISTORY_API_KEY.',
    },
    {
      id: 'avaluos_comerciales',
      name: 'Avalúos Comerciales y SIBGA MinTransporte',
      category: 'Avalúo comercial y base gravable oficial',
      status: isAdapterConfigured('APPRAISAL_API_URL', 'APPRAISAL_API_KEY')
        ? 'configured'
        : 'pending_credentials',
      operational: isAdapterConfigured('APPRAISAL_API_URL', 'APPRAISAL_API_KEY'),
      sourceUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
      lastCheckedAt: checkedAt,
      latencyMs: 0,
      message: 'Enlace oficial SIBGA disponible; API comercial pendiente de licencia.',
      commercialRequirement: 'Licencia de proveedor de avalúos automotrices en Colombia.',
      technicalRequirement: 'Variables APPRAISAL_API_URL y APPRAISAL_API_KEY.',
    },
  ];

  const operationalCount = providers.filter((p) => p.operational).length;
  return {
    generatedAt: checkedAt,
    operationalCount,
    pendingCount: providers.length - operationalCount,
    fcmPushConfigured: isFcmServerConfigured(),
    providers,
  };
}

export function getAuditLogsForOwner(ownerId: string): SanitizedAuditEntry[] {
  const actorHash = hashAuditActor(ownerId);
  return store.auditLogs.filter((a) => a.actorHash === actorHash).slice(0, 25);
}

export function resetLookupStoreForTests(): void {
  store = structuredClone(EMPTY_STORE);
  responseCache.clear();
}

export { isValidColombianDocumentType, validateColombianPlate };
