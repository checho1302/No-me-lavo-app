import {
  isValidColombianDocumentType,
  maskSensitiveVehicleIdentifier,
  type AdapterStatus,
  type ColombianDocumentType,
  type FineDossierItem,
} from '../src/utils/vehicleLookupLogic.ts';
import { validateColombianPlate } from '../src/utils/garageLogic.ts';
import {
  formatFichaFieldLabel,
  type PlacApiAcuerdoPagoItem,
  type PlacApiAntecedentesBlock,
  type PlacApiEmbargoItem,
  type PlacApiFasecoldaBlock,
  type PlacApiFichaTecnicaField,
  type PlacApiFullBundle,
  type PlacApiFullVerifyRequest,
  type PlacApiFullVerifyResponse,
  type PlacApiImpuestoAnioItem,
  type PlacApiImpuestoBlock,
  type PlacApiLicenciaBlock,
  type PlacApiLicenciaCategoria,
  type PlacApiNormalizacion,
  type PlacApiPicoYPlacaBlock,
  type PlacApiPicoYPlacaCityItem,
  type PlacApiPolizaRcAmparo,
  type PlacApiPolizaRcItem,
  type PlacApiRtmBlock,
  type PlacApiRtmItem,
  type PlacApiSimitBlock,
  type PlacApiSimitComparendoItem,
  type PlacApiSiniestroReclamacion,
  type PlacApiSiniestrosBlock,
  type PlacApiSoatBlock,
  type PlacApiSoatItem,
  type PlacApiCreditUsageMeta,
  type PlacApiServiceId,
  type PlacApiSourceNotice,
  type PlacApiTarjetaOperacion,
  type PlacApiTramiteItem,
  type PlacApiTraspasoBlock,
  type PlacApiVehicleBlock,
} from '../src/utils/placapiFullTypes.ts';
import {
  isVerifikConfigured,
  mergeVerifikIntoPlacApiBundle,
  queryVerifikVehicleOwners,
} from './verifikProvider.ts';
import {
  buildPlacApiCacheKey,
  normalizePlacApiDocType,
  parsePlacApiUpstreamError,
  PLACAPI_OFFICIAL_SERVICES,
  placApiGuardrails,
  resolvePlacApiServiceUrl,
} from './placapiGovernance.ts';

export const PLACAPI_PORTAL_URL = 'https://placapi.com/';
export const DEFAULT_PLACAPI_FULL_URL = 'https://placapi.com/api/consulta-full';
export const DEFAULT_PLACAPI_FINES_URL = 'https://placapi.com/api/multas';
export const DEFAULT_PLACAPI_COMPARENDOS_URL = 'https://placapi.com/api/comparendos';

export interface NormalizedPlacApiRunt {
  brand: string | null;
  line: string | null;
  modelYear: string | null;
  color: string | null;
  vehicleClass: string | null;
  serviceType: string | null;
  bodyType: string | null;
  displacementCc: number | null;
  fuelType: string | null;
  maskedEngineNumber: string | null;
  maskedChassisNumber: string | null;
  maskedVin: string | null;
  vehicleStatus: string | null;
  initialRegistrationDate: string | null;
  transitAuthority: string | null;
  registrationInfo: string | null;
  ownershipLimitations: string | null;
  liensAndPledges: string | null;
}

export interface NormalizedPlacApiSoatRecord {
  policyNumber: string | null;
  insurerName: string | null;
  issueDate: string | null;
  validFrom: string | null;
  expiryDate: string | null;
  status: string;
}

export interface NormalizedPlacApiRtmRecord {
  certificateNumber: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  cdaName: string | null;
  status: string;
}

export interface NormalizedPlacApiTaxes {
  status: 'al_dia' | 'pendiente' | null;
  pendingYears: number[];
  pendingAmountCop: number | null;
  commercialAppraisalCop: number | null;
  taxableBaseCop: number | null;
  paymentDeadline: string | null;
  discountDeadline: string | null;
  department: string | null;
}

export interface NormalizedPlacApiFasecolda {
  code: string | null;
  commercialValueCop: number | null;
  referenceYear: string | null;
}

export interface NormalizedPlacApiData {
  hasRuntData: boolean;
  runt: NormalizedPlacApiRunt;
  hasSoatData: boolean;
  soatCurrent: NormalizedPlacApiSoatRecord | null;
  soatHistory: NormalizedPlacApiSoatRecord[];
  hasRtmData: boolean;
  rtmCurrent: NormalizedPlacApiRtmRecord | null;
  rtmHistory: NormalizedPlacApiRtmRecord[];
  hasFinesData: boolean;
  vehicleFines: FineDossierItem[];
  ownerPersonFines: FineDossierItem[];
  hasTaxesData: boolean;
  taxes: NormalizedPlacApiTaxes;
  hasFasecoldaData: boolean;
  fasecolda: NormalizedPlacApiFasecolda;
}

export interface PlacApiQueryResult {
  configured: boolean;
  status: AdapterStatus;
  latencyMs: number;
  note: string;
  data: NormalizedPlacApiData | null;
}

export interface PlacApiFinesQueryResult {
  configured: boolean;
  status: AdapterStatus;
  latencyMs: number;
  note: string;
  fines: FineDossierItem[];
}

function isConfiguredEnv(varName: string): boolean {
  const val = (process.env[varName] ?? '').trim();
  return Boolean(val && !val.startsWith('MY_') && !val.startsWith('REPLACE_'));
}

/**
 * Validates that outbound PlacAPI endpoints are strictly HTTPS and never point
 * to localhost, loopback, link-local metadata, or private network ranges.
 */
export function isSafePlacApiUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
      /^(fc|fd|fe8|fe9|fea|feb)/i.test(host) ||
      /^::ffff:(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function cleanEnvValue(varName: string): string {
  const raw = (process.env[varName] ?? '').trim();
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

export function getPlacApiEndpointUrl(): string {
  const custom = cleanEnvValue('PLACAPI_API_URL');
  if (
    custom &&
    !custom.startsWith('MY_') &&
    !custom.startsWith('REPLACE_') &&
    !/\s/.test(custom) &&
    isSafePlacApiUrl(custom)
  ) {
    return custom;
  }
  return DEFAULT_PLACAPI_FULL_URL;
}

export function getPlacApiFinesEndpointUrl(): string {
  const custom = cleanEnvValue('PLACAPI_API_URL');
  if (custom && !/\s/.test(custom) && isSafePlacApiUrl(custom)) {
    try {
      const parsed = new URL(custom);
      if (parsed.pathname.includes('/api/consulta')) {
        parsed.pathname = parsed.pathname.replace(/\/api\/consulta(-full)?\/?$/, '/api/multas');
        return parsed.toString();
      }
    } catch {
      // Fallback to default PlacAPI fines endpoint
    }
  }
  return DEFAULT_PLACAPI_FINES_URL;
}

export function isPlacApiConfigured(): boolean {
  const key = cleanEnvValue('PLACAPI_API_KEY');
  if (!key || key.startsWith('MY_') || key.startsWith('REPLACE_')) return false;
  return isSafePlacApiUrl(getPlacApiEndpointUrl());
}

// --- Pure defensive payload parsing helpers ---

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * PlacAPI `/api/consulta-full` wraps every source block in `{ source, status, fetchedAt, mode, data }`.
 * This unwraps `.data` when present (preserving arrays or explicit null), while remaining
 * backwards-compatible with direct/flat block objects.
 */
function unwrapSourceSection(raw: unknown): unknown {
  const rec = asRecord(raw);
  if (!rec) return raw;
  if ('data' in rec) {
    return rec.data;
  }
  return rec;
}

function unwrapSourceRecord(raw: unknown): JsonRecord | null {
  return asRecord(unwrapSourceSection(raw));
}

function pickString(obj: JsonRecord | null, keys: string[], maxLen = 120): string | null {
  if (!obj) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed && trimmed !== '-' && trimmed.toLowerCase() !== 'null' && trimmed.toLowerCase() !== 'n/a') {
        return trimmed.slice(0, maxLen);
      }
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val).slice(0, maxLen);
    }
  }
  return null;
}

function pickNumber(obj: JsonRecord | null, keys: string[]): number | null {
  if (!obj) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return Math.round(val);
    }
    if (typeof val === 'string') {
      const cleaned = val.replace(/[$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(/,/g, '.');
      const parsed = Number(cleaned);
      if (Number.isFinite(parsed) && cleaned.length > 0) {
        return Math.round(parsed);
      }
    }
  }
  return null;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1950 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/**
 * Normalizes ISO timestamps, YYYY-MM-DD, and Colombian DD/MM/YYYY dates to YYYY-MM-DD.
 */
export function normalizeIsoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss...
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
    return null;
  }

  // DD/MM/YYYY or DD-MM-YYYY (common in Colombian RUNT / SIMIT outputs)
  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  return null;
}

function pickDate(obj: JsonRecord | null, keys: string[]): string | null {
  if (!obj) return null;
  for (const key of keys) {
    const normalized = normalizeIsoDate(obj[key]);
    if (normalized) return normalized;
  }
  return null;
}

function sortByLatestExpiry<T extends { expiryDate: string | null }>(records: T[]): T[] {
  return [...records].sort((a, b) => {
    const aDate = a.expiryDate ?? '0000-00-00';
    const bDate = b.expiryDate ?? '0000-00-00';
    return bDate.localeCompare(aDate);
  });
}

function normalizeSoatRecord(raw: unknown): NormalizedPlacApiSoatRecord | null {
  const rec = asRecord(raw);
  if (!rec) return null;

  const policyNumber = pickString(rec, [
    'numeroPoliza',
    'noPoliza',
    'poliza',
    'policyNumber',
    'numero_poliza',
  ], 48);
  const insurerName = pickString(rec, [
    'entidadExpideSoat',
    'aseguradora',
    'entidad',
    'insurerName',
    'compania',
    'razonSocial',
  ], 90);
  const issueDate = pickDate(rec, [
    'fechaExpedicion',
    'fecha_expedicion',
    'issueDate',
  ]);
  const validFrom = pickDate(rec, [
    'fechaInicioVigencia',
    'fechaInicio',
    'fecha_inicio',
    'validFrom',
  ]);
  const expiryDate = pickDate(rec, [
    'fechaFinVigencia',
    'fechaVencimiento',
    'fechaFin',
    'fecha_vencimiento',
    'expiryDate',
    'vencimiento',
  ]);
  const status =
    pickString(rec, ['estado', 'status', 'vigencia'], 40) ??
    (expiryDate ? 'Registrado en RUNT' : 'Sin detalle');

  if (!policyNumber && !insurerName && !expiryDate && !issueDate) {
    return null;
  }

  return {
    policyNumber,
    insurerName,
    issueDate,
    validFrom,
    expiryDate,
    status,
  };
}

function normalizeRtmRecord(raw: unknown): NormalizedPlacApiRtmRecord | null {
  const rec = asRecord(raw);
  if (!rec) return null;

  const certificateNumber = pickString(rec, [
    'certificadoNumero',
    'nroCertificado',
    'numeroCertificado',
    'certificado',
    'certificateNumber',
    'numero_certificado',
  ], 48);
  const issueDate = pickDate(rec, [
    'fechaExpedicion',
    'fechaRevision',
    'fecha_expedicion',
    'issueDate',
  ]);
  const expiryDate = pickDate(rec, [
    'fechaVencimiento',
    'fechaVigencia',
    'fechaFinVigencia',
    'fecha_vencimiento',
    'expiryDate',
    'vencimiento',
  ]);
  const cdaName = pickString(rec, [
    'cda',
    'cdaExpide',
    'nombreCda',
    'centroDiagnostico',
    'cdaName',
  ], 90);
  const rawVigenteBool = typeof rec.vigente === 'boolean' ? rec.vigente : null;
  const status =
    pickString(rec, ['estado', 'vigente', 'status'], 40) ??
    (rawVigenteBool === true ? 'VIGENTE' : rawVigenteBool === false ? 'VENCIDO' : null) ??
    (expiryDate ? 'Registrado en RUNT' : 'Sin detalle');

  if (!certificateNumber && !cdaName && !expiryDate && !issueDate) {
    return null;
  }

  return {
    certificateNumber,
    issueDate,
    expiryDate,
    cdaName,
    status,
  };
}

function normalizeFineStatus(rawStatus: string | null): FineDossierItem['status'] {
  const lower = (rawStatus ?? '').toLowerCase();
  if (lower.includes('pagad') || lower.includes('cancelad') || lower.includes('cerrad')) {
    return 'pagado';
  }
  if (lower.includes('acuerdo') || lower.includes('financi')) {
    return 'acuerdo_pago';
  }
  if (lower.includes('impugn') || lower.includes('apelac')) {
    return 'en_impugnacion';
  }
  return 'pendiente';
}

function normalizeFineKind(rawKind: string | null, description: string): FineDossierItem['kind'] {
  const combined = `${rawKind ?? ''} ${description}`.toLowerCase();
  if (combined.includes('foto') || combined.includes('cámara') || combined.includes('camara') || combined.includes('electr')) {
    return 'fotomulta';
  }
  if (combined.includes('multa') || combined.includes('resoluci')) {
    return 'multa';
  }
  return 'comparendo';
}

function normalizeFineRecord(
  raw: unknown,
  idx: number,
  fallbackPlate?: string
): FineDossierItem | null {
  const rec = asRecord(raw);
  if (!rec) return null;

  const infractionNumber =
    pickString(rec, [
      'comparendoId',
      'numeroComparendo',
      'comparendo',
      'numero',
      'infractionNumber',
      'numeroResolucion',
      'id',
    ], 48) ?? `SIMIT-${idx + 1}`;

  const rawPlate = pickString(rec, ['placa', 'plate'], 12)?.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const normalizedFallback = fallbackPlate?.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const rawScope = pickString(rec, ['scope', 'alcance', 'asociadoA'], 32)?.toLowerCase();

  let scope: 'vehicle' | 'owner_person' = 'vehicle';
  if (rec.asociadaPlaca === true) {
    scope = 'vehicle';
  } else if (rec.asociadaPlaca === false && rec.asociadaDocumento === true) {
    scope = 'owner_person';
  } else if (rawScope === 'owner_person' || rawScope === 'persona' || rawScope === 'propietario') {
    scope = 'owner_person';
  } else if (rawPlate && normalizedFallback && rawPlate !== normalizedFallback) {
    scope = 'owner_person';
  } else if (!rawPlate && normalizedFallback) {
    // When SIMIT returns a personal citation without vehicle plate, keep it separate from vehicle fines
    scope = 'owner_person';
  }

  const description =
    pickString(rec, [
      'infraccion',
      'descripcion',
      'description',
      'motivo',
      'codigoInfraccion',
      'codigo',
    ], 180) ?? 'Infracción reportada en SIMIT';

  const rawKind = pickString(rec, ['tipo', 'kind', 'clase', 'fotodeteccion'], 40);
  const transitAuthority =
    pickString(rec, ['organismo', 'secretaria', 'organismoTransito', 'autoridad', 'transitAuthority', 'ciudad'], 80) ??
    'SIMIT · Autoridad de Tránsito';
  const date =
    pickDate(rec, ['fecha', 'fechaComparendo', 'fechaImposicion', 'date']) ??
    new Date().toISOString().slice(0, 10);
  const originalAmountCop = Math.max(
    0,
    pickNumber(rec, ['valor', 'valorOriginal', 'valorInfraccion', 'originalAmountCop', 'monto']) ?? 0
  );
  const interestCop = Math.max(
    0,
    pickNumber(rec, ['intereses', 'valorInteres', 'interestCop']) ?? 0
  );
  const pendingAmountCop = Math.max(
    0,
    pickNumber(rec, ['valorPagar', 'totalPagar', 'saldo', 'pendingAmountCop', 'valor']) ??
      originalAmountCop + interestCop
  );
  const status = normalizeFineStatus(pickString(rec, ['estado', 'estadoComparendo', 'status'], 40));
  const discountDeadline = pickDate(rec, ['fechaLimiteDescuento', 'discountDeadline']);
  const agreementNumber = pickString(rec, ['numeroAcuerdo', 'acuerdoPago'], 40);

  return {
    id: `placapi-fine-${infractionNumber.replace(/[^A-Za-z0-9-]/g, '').slice(0, 24)}-${idx}`,
    infractionNumber,
    kind: normalizeFineKind(rawKind, description),
    scope,
    date,
    transitAuthority,
    description,
    originalAmountCop,
    interestCop,
    pendingAmountCop: status === 'pagado' ? 0 : pendingAmountCop,
    status,
    applicableDiscountPct: status === 'pendiente' ? 50 : null,
    discountDeadline,
    paymentAgreement: agreementNumber ?? null,
    officialPaymentUrl: 'https://www.fcm.org.co/simit/#/home-public',
  };
}

/**
 * Pure resilient normalizer for PlacAPI responses (`consulta-full`, `consulta`, `multas`).
 * Never invents missing dates or fines and masks sensitive vehicle identifiers.
 */
export function normalizePlacApiResponse(
  raw: unknown,
  fallbackPlate?: string
): NormalizedPlacApiData {
  const root = asRecord(raw) ?? {};
  const envelope = asRecord(root.data) ?? asRecord(root.resultado) ?? asRecord(root.result) ?? root;

  const runtObj =
    unwrapSourceRecord(envelope.vehicle) ??
    unwrapSourceRecord(envelope.runt) ??
    unwrapSourceRecord(envelope.vehiculo) ??
    asRecord(envelope.informacionGeneral) ??
    unwrapSourceRecord(root.vehicle) ??
    unwrapSourceRecord(root.runt) ??
    unwrapSourceRecord(root.vehiculo) ??
    envelope;

  const runtSpecsObj =
    asRecord(runtObj?.datosTecnicos) ??
    asRecord(runtObj?.informacionGeneral) ??
    asRecord(runtObj?.vehiculo) ??
    runtObj;

  const pickRuntStr = (keys: string[], maxLen = 120): string | null =>
    pickString(runtObj, keys, maxLen) ?? pickString(runtSpecsObj, keys, maxLen);
  const pickRuntNum = (keys: string[]): number | null =>
    pickNumber(runtObj, keys) ?? pickNumber(runtSpecsObj, keys);
  const pickRuntDate = (keys: string[]): string | null =>
    pickDate(runtObj, keys) ?? pickDate(runtSpecsObj, keys);

  const brand = pickRuntStr(['marca', 'brand'], 60);
  const line = pickRuntStr(['linea', 'line', 'referencia'], 60);
  const modelYearRaw = pickRuntStr(['modelo', 'anio', 'ano', 'modelYear', 'year'], 8);
  const modelYear = modelYearRaw && /^\d{4}$/.test(modelYearRaw) ? modelYearRaw : null;
  const color = pickRuntStr(['color'], 40);
  const vehicleClass = pickRuntStr(['claseVehiculo', 'clase', 'vehicleClass', 'tipoVehiculo'], 60);
  const serviceType = pickRuntStr(['tipoServicio', 'servicio', 'serviceType'], 40);
  const bodyType = pickRuntStr(['tipoCarroceria', 'carroceria', 'bodyType'], 50);
  const displacementCc = pickRuntNum(['cilindraje', 'cilindrada', 'displacementCc']);
  const fuelType = pickRuntStr(['tipoCombustible', 'combustible', 'fuelType'], 40);

  const rawEngine = pickRuntStr(['nroMotor', 'noMotor', 'numeroMotor', 'motor', 'engineNumber'], 48);
  const rawChassis = pickRuntStr(['nroChasis', 'noChasis', 'numeroChasis', 'chasis', 'chassisNumber'], 48);
  const rawVin = pickRuntStr(['vin', 'nroVin', 'noVin', 'numeroVin', 'numeroSerie', 'noSerie', 'serie'], 48);

  const vehicleStatus = pickRuntStr(['estadoVehiculo', 'estadoDelVehiculo', 'estado', 'vehicleStatus'], 50);
  const initialRegistrationDate = pickRuntDate(['fechaMatricula', 'fechaMatriculaInicial', 'initialRegistrationDate']);
  const transitAuthority = pickRuntStr(['autoridadTransito', 'organismoTransito', 'secretariaTransito', 'transitAuthority'], 90);
  const registrationInfo = pickRuntStr(['licenciaTransito', 'noLicenciaTransito', 'numeroLicenciaTransito', 'informacionMatricula'], 80);

  const antecedentesInner = unwrapSourceRecord(envelope.antecedentes ?? root.antecedentes);

  const rawLimitations =
    antecedentesInner?.embargos ??
    runtObj?.limitaciones ??
    runtObj?.limitacionesPropiedad ??
    envelope.limitaciones ??
    null;
  const ownershipLimitations =
    typeof rawLimitations === 'string' && rawLimitations.trim()
      ? rawLimitations.trim().slice(0, 180)
      : Array.isArray(rawLimitations)
        ? rawLimitations.length > 0
          ? `${rawLimitations.length} limitación(es) registrada(s) en RUNT`
          : 'Sin limitaciones reportadas en RUNT'
        : null;

  const rawLiens =
    antecedentesInner?.prendas ??
    runtObj?.gravamenes ??
    runtObj?.prendas ??
    runtObj?.gravamenesPrendas ??
    envelope.gravamenes ??
    null;
  const liensAndPledges =
    typeof rawLiens === 'string' && rawLiens.trim()
      ? rawLiens.trim().slice(0, 180)
      : Array.isArray(rawLiens)
        ? rawLiens.length > 0
          ? `${rawLiens.length} gravamen(es)/prenda(s) reportado(s)`
          : 'Sin gravámenes ni prendas reportados'
        : null;

  const runt: NormalizedPlacApiRunt = {
    brand,
    line,
    modelYear,
    color,
    vehicleClass,
    serviceType,
    bodyType,
    displacementCc: displacementCc && displacementCc > 0 ? displacementCc : null,
    fuelType,
    maskedEngineNumber: maskSensitiveVehicleIdentifier(rawEngine),
    maskedChassisNumber: maskSensitiveVehicleIdentifier(rawChassis),
    maskedVin: maskSensitiveVehicleIdentifier(rawVin),
    vehicleStatus,
    initialRegistrationDate,
    transitAuthority,
    registrationInfo,
    ownershipLimitations,
    liensAndPledges,
  };

  const hasRuntData = Boolean(
    runt.brand ||
      runt.line ||
      runt.modelYear ||
      runt.vehicleStatus ||
      runt.transitAuthority ||
      runt.displacementCc
  );

  // SOAT extraction (supports PlacAPI `{ data: { vigente, poliza, historico } }` as well as arrays)
  const rawSoatSource = unwrapSourceSection(
    envelope.soat ??
      envelope.polizasSoat ??
      runtObj?.soat ??
      runtObj?.polizasSoat ??
      root.soat
  );
  const rawSoatObj = asRecord(rawSoatSource);
  const rawSoatList = Array.isArray(rawSoatSource)
    ? rawSoatSource
    : [
        ...(rawSoatObj && !Array.isArray(rawSoatObj) ? [rawSoatObj] : []),
        ...asArray(rawSoatObj?.historico),
        ...asArray(rawSoatObj?.historial),
        ...asArray(rawSoatObj?.polizas),
      ];
  const soatHistory = sortByLatestExpiry(
    rawSoatList
      .map(normalizeSoatRecord)
      .filter((item): item is NormalizedPlacApiSoatRecord => item !== null)
      .filter(
        (item, index, arr) =>
          arr.findIndex(
            (other) =>
              other.policyNumber === item.policyNumber && other.expiryDate === item.expiryDate
          ) === index
      )
  ).slice(0, 10);
  const soatCurrent = soatHistory[0] ?? null;
  const hasSoatData = Boolean(soatCurrent);

  // Tecnomecánica (RTM) extraction
  const rawRtmSource = unwrapSourceSection(
    envelope.rtm ??
      envelope.tecnomecanica ??
      envelope.revisionTecnomecanica ??
      runtObj?.rtm ??
      runtObj?.tecnomecanica ??
      runtObj?.revisionTecnomecanica ??
      root.rtm ??
      root.tecnomecanica
  );
  const rawRtmObj = asRecord(rawRtmSource);
  const rawRtmList = Array.isArray(rawRtmSource)
    ? rawRtmSource
    : [
        ...(rawRtmObj && !Array.isArray(rawRtmObj) ? [rawRtmObj] : []),
        ...asArray(rawRtmObj?.historico),
        ...asArray(rawRtmObj?.historial),
        ...asArray(rawRtmObj?.certificados),
      ];
  const rtmHistory = sortByLatestExpiry(
    rawRtmList
      .map(normalizeRtmRecord)
      .filter((item): item is NormalizedPlacApiRtmRecord => item !== null)
      .filter(
        (item, index, arr) =>
          arr.findIndex(
            (other) =>
              other.certificateNumber === item.certificateNumber &&
              other.expiryDate === item.expiryDate
          ) === index
      )
  ).slice(0, 10);
  const rtmCurrent = rtmHistory[0] ?? null;
  const hasRtmData = Boolean(rtmCurrent);

  // SIMIT / Multas extraction
  const simitSection =
    unwrapSourceRecord(envelope.simit) ??
    unwrapSourceRecord(envelope.multas) ??
    unwrapSourceRecord(root.simit) ??
    unwrapSourceRecord(root.multas);
  const rawFinesList = Array.isArray(envelope.multas)
    ? envelope.multas
    : Array.isArray(envelope.comparendos)
      ? envelope.comparendos
      : Array.isArray(root.multas)
        ? root.multas
        : Array.isArray(root.comparendos)
          ? root.comparendos
          : simitSection
            ? [
                ...asArray(simitSection.comparendos),
                ...asArray(simitSection.multas),
                ...asArray(simitSection.infracciones),
                ...asArray(simitSection.items),
              ]
            : [];

  const normalizedFines = rawFinesList
    .map((item, idx) => normalizeFineRecord(item, idx, fallbackPlate))
    .filter((item): item is FineDossierItem => item !== null);

  const vehicleFines = normalizedFines.filter((f) => f.scope === 'vehicle');
  const ownerPersonFines = normalizedFines.filter((f) => f.scope === 'owner_person');
  const hasFinesData = Boolean(
    simitSection ||
      Array.isArray(envelope.multas) ||
      Array.isArray(envelope.comparendos) ||
      Array.isArray(root.multas) ||
      Array.isArray(root.comparendos) ||
      typeof envelope.totalDeuda === 'number' ||
      typeof root.totalDeuda === 'number'
  );

  // Fasecolda / Avalúo extraction
  const fasecoldaObj =
    unwrapSourceRecord(envelope.fasecolda) ??
    unwrapSourceRecord(envelope.avaluo) ??
    unwrapSourceRecord(root.fasecolda) ??
    unwrapSourceRecord(root.avaluo);
  const fasecolda: NormalizedPlacApiFasecolda = {
    code: pickString(fasecoldaObj, ['codigo', 'codigoFasecolda', 'code'], 24),
    commercialValueCop: pickNumber(fasecoldaObj, [
      'valorComercial',
      'valor',
      'avaluo',
      'commercialValueCop',
      'precio',
    ]),
    referenceYear: pickString(fasecoldaObj, ['vigencia', 'modelo', 'anio', 'ano', 'year'], 8),
  };
  const hasFasecoldaData = Boolean(fasecolda.code || fasecolda.commercialValueCop);

  // Taxes / Hacienda extraction (supports PlacAPI `{ impuestos: { status, data: { departamento, anios, totalPendiente } } }`)
  const taxesWrapper = asRecord(
    envelope.impuestos ?? envelope.impuesto ?? envelope.hacienda ?? root.impuestos ?? root.impuesto
  );
  const taxesObj = unwrapSourceRecord(taxesWrapper);
  const rawTaxYears = asArray(taxesObj?.anios);
  const unpaidFromAnios = rawTaxYears
    .map((entry) => asRecord(entry))
    .filter((rec): rec is JsonRecord => Boolean(rec && rec.pagado === false))
    .map((rec) => pickNumber(rec, ['anio', 'ano', 'year']))
    .filter((y): y is number => y !== null && y >= 2000 && y <= 2040);
  const rawPendingYears = [
    ...asArray(taxesObj?.vigenciasPendientes ?? taxesObj?.vigenciasAdeudadas ?? taxesObj?.pendingYears)
      .map((y) => (typeof y === 'number' ? Math.round(y) : Number(String(y).trim())))
      .filter((y) => Number.isFinite(y) && y >= 2000 && y <= 2040),
    ...unpaidFromAnios,
  ].filter((y, idx, arr) => arr.indexOf(y) === idx);
  const taxPendingAmount = pickNumber(taxesObj, ['totalPendiente', 'totalPagar', 'valorPendiente', 'saldo', 'pendingAmountCop']);
  const taxStatusRaw = (
    pickString(taxesObj, ['estado', 'status'], 40) ??
    pickString(taxesWrapper, ['status'], 40)
  )
    ?.toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const taxStatus: 'al_dia' | 'pendiente' | null =
    rawPendingYears.length > 0 || (taxPendingAmount !== null && taxPendingAmount > 0) || taxesObj?.deudaSinMonto === true
      ? 'pendiente'
      : (rawTaxYears.length > 0 && rawPendingYears.length === 0) ||
          (taxStatusRaw && (taxStatusRaw.includes('dia') || taxStatusRaw === 'ok' || taxStatusRaw.includes('pagad')))
        ? 'al_dia'
        : null;

  const taxes: NormalizedPlacApiTaxes = {
    status: taxStatus,
    pendingYears: rawPendingYears,
    pendingAmountCop: taxPendingAmount,
    commercialAppraisalCop:
      pickNumber(taxesObj, ['avaluoComercial', 'avaluo']) ?? fasecolda.commercialValueCop,
    taxableBaseCop: pickNumber(taxesObj, ['baseGravable', 'avaluoGravable']),
    paymentDeadline: pickDate(taxesObj, ['fechaLimite', 'fechaVencimiento', 'paymentDeadline']),
    discountDeadline: pickDate(taxesObj, ['fechaDescuento', 'discountDeadline']),
    department: pickString(taxesObj, ['departamento', 'jurisdiccion', 'ciudad'], 60) ??
      pickString(taxesWrapper, ['source'], 60),
  };
  const hasTaxesData = Boolean(
    taxes.status ||
      taxes.pendingYears.length > 0 ||
      taxes.pendingAmountCop !== null ||
      taxes.taxableBaseCop !== null ||
      rawTaxYears.length > 0
  );

  return {
    hasRuntData,
    runt,
    hasSoatData,
    soatCurrent,
    soatHistory,
    hasRtmData,
    rtmCurrent,
    rtmHistory,
    hasFinesData,
    vehicleFines,
    ownerPersonFines,
    hasTaxesData,
    taxes,
    hasFasecoldaData,
    fasecolda,
  };
}

/**
 * Executes a live consolidated query against PlacAPI (`POST /api/consulta-full` by default).
 * Sends `docNumber` strictly in-memory over HTTPS; never logs keys or owner documents.
 */
export async function queryPlacApiFull(input: {
  plate: string;
  docType: ColombianDocumentType;
  docNumber: string;
  callerId?: string;
  refresh?: boolean;
}): Promise<PlacApiQueryResult> {
  const started = Date.now();
  const apiKey = cleanEnvValue('PLACAPI_API_KEY');
  const endpointUrl = getPlacApiEndpointUrl();

  if (!apiKey || apiKey.startsWith('MY_') || apiKey.startsWith('REPLACE_')) {
    return {
      configured: false,
      status: 'pending_credentials',
      latencyMs: Date.now() - started,
      note: 'Agrega PLACAPI_API_KEY en Secrets para activar RUNT, SOAT, Tecnomecánica, SIMIT y Fasecolda en una sola consulta.',
      data: null,
    };
  }

  if (!isSafePlacApiUrl(endpointUrl)) {
    return {
      configured: false,
      status: 'upstream_unavailable',
      latencyMs: Date.now() - started,
      note: 'La URL configurada en PLACAPI_API_URL no es un destino HTTPS público válido.',
      data: null,
    };
  }

  const cleanPlate = input.plate.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const cleanDoc = input.docNumber.replace(/[\s.\-]/g, '').toUpperCase();
  const normalizedDocType = normalizePlacApiDocType(input.docType) ?? 'CC';
  const callerId = input.callerId?.trim() || 'system-lookup';
  const spec = PLACAPI_OFFICIAL_SERVICES.consulta_full;
  const cacheKey = buildPlacApiCacheKey({
    callerId,
    serviceId: 'consulta_full',
    plate: cleanPlate,
    docType: normalizedDocType,
    docNumber: cleanDoc,
    extra: 'normalized-dossier',
  });

  if (!input.refresh) {
    const cached = placApiGuardrails.getCached<PlacApiQueryResult>(cacheKey);
    if (cached.hit) {
      return {
        ...cached.value,
        latencyMs: Date.now() - started,
      };
    }
  }

  const rl = placApiGuardrails.checkRateLimit(callerId);
  if (!rl.allowed) {
    return {
      configured: true,
      status: 'upstream_unavailable',
      latencyMs: Date.now() - started,
      note: `Límite de consultas por minuto alcanzado. Intenta nuevamente en ${rl.retryAfterSeconds} segundos.`,
      data: null,
    };
  }

  const budget = placApiGuardrails.checkCreditBudget(callerId, spec.credits);
  if (!budget.allowed) {
    return {
      configured: true,
      status: 'upstream_unavailable',
      latencyMs: Date.now() - started,
      note: budget.reason ?? 'Se alcanzó el límite diario de control de créditos de PlacAPI.',
      data: null,
    };
  }

  return placApiGuardrails.runDeduplicated(`qfull:${cacheKey}`, async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const payload: Record<string, string | boolean> = {
          placa: cleanPlate,
          docType: normalizedDocType,
          docNumber: cleanDoc,
        };
        if (input.refresh) payload.refresh = true;

        const resp = await fetch(endpointUrl, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(spec.timeoutMs),
        });

        if (resp.ok) {
          const json = (await resp.json()) as unknown;
          const rootObj = asRecord(json);
          if (!rootObj) {
            return {
              configured: true,
              status: 'upstream_unavailable',
              latencyMs: Date.now() - started,
              note: 'PlacAPI devolvió una respuesta con formato inesperado. No se inventan datos.',
              data: null,
            };
          }
          const fromUpstreamCache = rootObj.fromCache === true;
          const reportedCost = pickNumber(rootObj, ['cost', 'creditsUsed']);
          const charged =
            reportedCost !== null ? Math.max(0, Math.round(reportedCost)) : fromUpstreamCache ? 0 : spec.credits;
          placApiGuardrails.recordCreditsCharged(callerId, charged);

          const normalized = normalizePlacApiResponse(json, cleanPlate);
          const okRes: PlacApiQueryResult = {
            configured: true,
            status: 'configured',
            latencyMs: Date.now() - started,
            note: 'Consulta unificada ejecutada en vivo mediante PlacAPI (RUNT, SOAT, RTM, SIMIT y Fasecolda).',
            data: normalized,
          };
          placApiGuardrails.setCached(cacheKey, okRes, spec.cacheTtlMs, false);
          return okRes;
        }

        let errBody: unknown = null;
        try {
          errBody = await resp.json();
        } catch {
          errBody = null;
        }
        const parsedErr = parsePlacApiUpstreamError(resp.status, errBody, resp.headers.get('retry-after'));
        if (parsedErr.remainingCredits !== null) {
          placApiGuardrails.recordUpstreamBalance(parsedErr.remainingCredits);
        }
        if (parsedErr.category === 'not_found') {
          if (parsedErr.charged) {
            placApiGuardrails.recordCreditsCharged(callerId, spec.credits);
          }
          const notFoundRes: PlacApiQueryResult = {
            configured: true,
            status: 'upstream_unavailable',
            latencyMs: Date.now() - started,
            note: parsedErr.message,
            data: null,
          };
          placApiGuardrails.setCached(cacheKey, notFoundRes, 24 * 60 * 60 * 1000, true);
          return notFoundRes;
        }

        if (!parsedErr.retryable || attempt === 1) {
          return {
            configured: true,
            status: 'upstream_unavailable',
            latencyMs: Date.now() - started,
            note: parsedErr.message,
            data: null,
          };
        }
      } catch {
        if (attempt === 1) {
          return {
            configured: true,
            status: 'upstream_unavailable',
            latencyMs: Date.now() - started,
            note: 'No fue posible conectar con PlacAPI en este momento (tiempo de espera o red). No se inventan datos.',
            data: null,
          };
        }
      }
    }

    return {
      configured: true,
      status: 'upstream_unavailable',
      latencyMs: Date.now() - started,
      note: 'PlacAPI no estuvo disponible temporalmente.',
      data: null,
    };
  });
}

/**
 * Queries PlacAPI's official SIMIT endpoints per OpenAPI 3.1:
 * - Plate present -> `POST /api/multas` (1 credit, placa* + optional docType/docNumber)
 * - Document only (no plate) -> `POST /api/comparendos` (1 credit, docType* + docNumber*)
 */
export async function queryPlacApiFines(input: {
  plate?: string;
  docType?: string;
  docNumber?: string;
  callerId?: string;
  refresh?: boolean;
}): Promise<PlacApiFinesQueryResult> {
  const started = Date.now();
  const apiKey = cleanEnvValue('PLACAPI_API_KEY');
  const baseEndpoint = getPlacApiEndpointUrl();

  if (!apiKey || apiKey.startsWith('MY_') || apiKey.startsWith('REPLACE_') || !isSafePlacApiUrl(baseEndpoint)) {
    return {
      configured: false,
      status: 'pending_credentials',
      latencyMs: Date.now() - started,
      note: 'PlacAPI no está configurado en el servidor.',
      fines: [],
    };
  }

  const cleanPlate = input.plate ? input.plate.replace(/[^A-Za-z0-9]/g, '').toUpperCase() : '';
  const cleanDoc = input.docNumber ? input.docNumber.replace(/[\s.\-]/g, '').toUpperCase() : '';
  const normalizedDocType = input.docType ? normalizePlacApiDocType(input.docType) : null;

  const isDocOnly = !cleanPlate && Boolean(cleanDoc);
  const serviceId: PlacApiServiceId = isDocOnly ? 'comparendos' : 'multas';
  const spec = PLACAPI_OFFICIAL_SERVICES[serviceId];
  const targetUrl = isDocOnly
    ? resolvePlacApiServiceUrl(baseEndpoint, 'comparendos')
    : getPlacApiFinesEndpointUrl();

  if (!isSafePlacApiUrl(targetUrl)) {
    return {
      configured: false,
      status: 'upstream_unavailable',
      latencyMs: Date.now() - started,
      note: 'La URL de PlacAPI SIMIT no es válida.',
      fines: [],
    };
  }

  const payload: Record<string, string | boolean> = {};
  if (cleanPlate) {
    payload.placa = cleanPlate;
  }
  if (cleanDoc) {
    payload.docType = normalizedDocType ?? 'CC';
    payload.docNumber = cleanDoc;
  }
  if (!payload.placa && !payload.docNumber) {
    return {
      configured: true,
      status: 'upstream_unavailable',
      latencyMs: Date.now() - started,
      note: 'Ingresa una placa o un documento válido para consultar SIMIT.',
      fines: [],
    };
  }
  if (input.refresh) {
    payload.refresh = true;
  }

  const callerId = input.callerId?.trim() || 'system-fines';
  const cacheKey = buildPlacApiCacheKey({
    callerId,
    serviceId,
    plate: cleanPlate,
    docType: String(payload.docType ?? ''),
    docNumber: cleanDoc,
  });

  if (!input.refresh) {
    const cached = placApiGuardrails.getCached<PlacApiFinesQueryResult>(cacheKey);
    if (cached.hit) {
      return {
        ...cached.value,
        latencyMs: Date.now() - started,
      };
    }
  }

  const rl = placApiGuardrails.checkRateLimit(callerId);
  if (!rl.allowed) {
    return {
      configured: true,
      status: 'upstream_unavailable',
      latencyMs: Date.now() - started,
      note: `Límite de consultas por minuto alcanzado. Intenta nuevamente en ${rl.retryAfterSeconds} segundos.`,
      fines: [],
    };
  }

  const budget = placApiGuardrails.checkCreditBudget(callerId, spec.credits);
  if (!budget.allowed) {
    return {
      configured: true,
      status: 'upstream_unavailable',
      latencyMs: Date.now() - started,
      note: budget.reason ?? 'Se alcanzó el límite diario de control de créditos de PlacAPI.',
      fines: [],
    };
  }

  return placApiGuardrails.runDeduplicated(`fines:${cacheKey}`, async () => {
    try {
      const resp = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(spec.timeoutMs),
      });

      if (!resp.ok) {
        let errBody: unknown = null;
        try {
          errBody = await resp.json();
        } catch {
          errBody = null;
        }
        const parsedErr = parsePlacApiUpstreamError(resp.status, errBody, resp.headers.get('retry-after'));
        if (parsedErr.remainingCredits !== null) {
          placApiGuardrails.recordUpstreamBalance(parsedErr.remainingCredits);
        }
        if (parsedErr.category === 'not_found' && parsedErr.charged) {
          placApiGuardrails.recordCreditsCharged(callerId, spec.credits);
        }
        const failRes: PlacApiFinesQueryResult = {
          configured: true,
          status: 'upstream_unavailable',
          latencyMs: Date.now() - started,
          note: parsedErr.message,
          fines: [],
        };
        if (parsedErr.category === 'not_found') {
          placApiGuardrails.setCached(cacheKey, failRes, 24 * 60 * 60 * 1000, true);
        }
        return failRes;
      }

      const json = (await resp.json()) as unknown;
      const rootObj = asRecord(json);
      if (!rootObj) {
        return {
          configured: true,
          status: 'upstream_unavailable',
          latencyMs: Date.now() - started,
          note: 'PlacAPI SIMIT devolvió una respuesta inválida. No se inventan datos.',
          fines: [],
        };
      }
      const fromUpstreamCache = rootObj.fromCache === true;
      const reportedCost = pickNumber(rootObj, ['cost', 'creditsUsed']);
      const charged =
        reportedCost !== null ? Math.max(0, Math.round(reportedCost)) : fromUpstreamCache ? 0 : spec.credits;
      placApiGuardrails.recordCreditsCharged(callerId, charged);

      const normalized = normalizePlacApiResponse(json, cleanPlate || undefined);
      const fines = [...normalized.vehicleFines, ...normalized.ownerPersonFines];
      const okRes: PlacApiFinesQueryResult = {
        configured: true,
        status: 'configured',
        latencyMs: Date.now() - started,
        note:
          fines.length > 0
            ? `Se encontraron ${fines.length} infracción(es) en SIMIT vía PlacAPI.`
            : 'Consulta SIMIT completada vía PlacAPI sin infracciones pendientes reportadas.',
        fines,
      };
      placApiGuardrails.setCached(cacheKey, okRes, spec.cacheTtlMs, false);
      return okRes;
    } catch {
      return {
        configured: true,
        status: 'upstream_unavailable',
        latencyMs: Date.now() - started,
        note: 'No fue posible conectar con PlacAPI SIMIT en este momento.',
        fines: [],
      };
    }
  });
}

// ============================================================================
// FULL BUNDLE NORMALIZER & LIVE VERIFICATION (PlacAPI v0.71.0+ Full Endpoint)
// ============================================================================

const SINIESTROS_DISCLAIMER =
  'Cobertura: el bloque de siniestros consulta reclamaciones ante aseguradoras (solo vehículos que estuvieron asegurados). Un resultado "perdidaTotal: false" significa «no figura en aseguradoras», no «nunca chocó».';

function pickBooleanOrString(obj: JsonRecord | null, keys: string[]): boolean | string | null {
  if (!obj) return null;
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'boolean') return val;
    if (Array.isArray(val)) {
      if (val.length === 0) return false;
      const items = val
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean);
      return items.length > 0 ? items.join(', ').slice(0, 80) : true;
    }
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'null') continue;
      const norm = trimmed.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (norm === 'si' || norm === 'true' || norm === 'yes') return true;
      if (norm === 'no' || norm === 'false') return false;
      return trimmed.slice(0, 60);
    }
  }
  return null;
}

function pickBoolean(obj: JsonRecord | null, keys: string[]): boolean | null {
  const res = pickBooleanOrString(obj, keys);
  if (typeof res === 'boolean') return res;
  return null;
}

function detectVehicleKindFromRuntClass(
  claseVehiculo: string | null,
  tipoServicio: string | null
): 'moto' | 'carro' | 'carga' | 'publico' | null {
  const cls = (claseVehiculo ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const svc = (tipoServicio ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (cls.includes('moto') || cls.includes('cuatrimoto') || cls.includes('ciclomotor')) return 'moto';
  if (cls.includes('camion') || cls.includes('tracto') || cls.includes('volqueta') || cls.includes('carga')) return 'carga';
  if (svc.includes('public')) return 'publico';
  if (cls) return 'carro';
  return null;
}

function parsePolizasRc(raw: unknown): PlacApiPolizaRcItem[] {
  return asArray(raw)
    .map((entry): PlacApiPolizaRcItem | null => {
      const rec = asRecord(entry);
      if (!rec) return null;
      const amparos: PlacApiPolizaRcAmparo[] = asArray(rec.amparos ?? rec.coberturas)
        .map((amp): PlacApiPolizaRcAmparo | null => {
          if (typeof amp === 'string' && amp.trim()) {
            return { nombre: amp.trim().slice(0, 100), valorAsegurado: null, deducible: null };
          }
          const aRec = asRecord(amp);
          if (!aRec) return null;
          const nombre = pickString(aRec, ['nombre', 'amparo', 'descripcion', 'cobertura'], 100);
          if (!nombre) return null;
          return {
            nombre,
            valorAsegurado: pickNumber(aRec, ['valorAsegurado', 'valor', 'limite', 'monto']),
            deducible: pickString(aRec, ['deducible'], 60),
          };
        })
        .filter((a): a is PlacApiPolizaRcAmparo => a !== null);

      const numeroPoliza = pickString(rec, ['numeroPoliza', 'nroPoliza', 'poliza', 'numero'], 48);
      const aseguradora = pickString(rec, ['aseguradora', 'entidad', 'compania'], 90);
      if (!numeroPoliza && !aseguradora && amparos.length === 0) return null;

      return {
        numeroPoliza,
        tipo: pickString(rec, ['tipoPoliza', 'tipo', 'modalidad'], 60),
        aseguradora,
        fechaInicio: pickDate(rec, ['fechaInicio', 'fechaInicioVigencia', 'fechaExpedicion']),
        fechaVencimiento: pickDate(rec, ['fechaVencimiento', 'fechaFinVigencia', 'fechaFin']),
        estado: pickString(rec, ['estado', 'vigente'], 40),
        amparos,
      };
    })
    .filter((item): item is PlacApiPolizaRcItem => item !== null)
    .slice(0, 12);
}

function parseTramites(raw: unknown): PlacApiTramiteItem[] {
  return asArray(raw)
    .map((entry): PlacApiTramiteItem | null => {
      const rec = asRecord(entry);
      if (!rec) return null;
      const tipo = pickString(rec, ['tramite', 'tipo', 'nombre', 'descripcion', 'tipoTramite'], 100);
      if (!tipo) return null;
      return {
        tipo,
        fecha: pickDate(rec, ['fecha', 'fechaTramite', 'fechaSolicitud', 'fechaRegistro']),
        organismo: pickString(rec, ['entidad', 'organismo', 'organismoTransito', 'secretaria'], 90),
        estado: pickString(rec, ['estado', 'status'], 40),
        detalle: pickString(rec, ['detalle', 'observaciones', 'registro', 'numeroSolicitud'], 140),
      };
    })
    .filter((item): item is PlacApiTramiteItem => item !== null)
    .slice(0, 40);
}

function parseSoatItems(rawSection: unknown): PlacApiSoatBlock {
  const unwrapped = unwrapSourceSection(rawSection);
  const sectionObj = asRecord(unwrapped);

  const mapItem = (entry: unknown): PlacApiSoatItem | null => {
    const rec = asRecord(entry);
    if (!rec) return null;
    const numeroPoliza = pickString(rec, ['poliza', 'numeroPoliza', 'noPoliza', 'numero_poliza'], 48);
    const aseguradora = pickString(rec, ['aseguradora', 'entidadExpideSoat', 'entidad', 'compania'], 90);
    const fechaExpedicion = pickDate(rec, ['fechaExpedicion', 'fechaExpediSoat', 'fecha_expedicion']);
    const fechaInicio = pickDate(rec, ['fechaInicioVigencia', 'fechaInicio', 'fecha_inicio']);
    const fechaVencimiento = pickDate(rec, ['fechaVencimiento', 'fechaFinVigencia', 'fechaFin', 'vencimiento']);
    const rawVigenteBool = typeof rec.vigente === 'boolean' ? rec.vigente : null;
    const estado =
      pickString(rec, ['estado', 'estadoSoat', 'vigencia', 'status'], 40) ??
      (rawVigenteBool === true ? 'VIGENTE' : rawVigenteBool === false ? 'VENCIDO' : null);
    const tarifaTipo = pickString(rec, ['tipoTarifa', 'tarifaTipo', 'tarifa'], 60);
    if (!numeroPoliza && !aseguradora && !fechaVencimiento && !fechaExpedicion) return null;
    return { numeroPoliza, aseguradora, fechaExpedicion, fechaInicio, fechaVencimiento, estado, tarifaTipo };
  };

  const rawHistList = Array.isArray(unwrapped)
    ? unwrapped
    : asArray(sectionObj?.historico ?? sectionObj?.historial ?? sectionObj?.polizas);

  const historico = rawHistList
    .map(mapItem)
    .filter((x): x is PlacApiSoatItem => x !== null)
    .sort((a, b) => (b.fechaVencimiento ?? '0000-00-00').localeCompare(a.fechaVencimiento ?? '0000-00-00'))
    .slice(0, 20);

  let vigente: PlacApiSoatItem | null = null;
  if (sectionObj) {
    if (asRecord(sectionObj.vigente)) {
      vigente = mapItem(sectionObj.vigente);
    } else if (asRecord(sectionObj.actual)) {
      vigente = mapItem(sectionObj.actual);
    } else {
      // PlacAPI v0.71.0+: `soat.data` holds `{ vigente: true, aseguradora, poliza, fechaExpedicion, fechaVencimiento, historico: [...] }`
      vigente = mapItem(sectionObj);
    }
  }
  if (!vigente) {
    vigente = historico[0] ?? null;
  } else if (!vigente.fechaInicio && vigente.numeroPoliza) {
    const matchingHist = historico.find((h) => h.numeroPoliza === vigente!.numeroPoliza);
    if (matchingHist?.fechaInicio) {
      vigente = { ...vigente, fechaInicio: matchingHist.fechaInicio, tarifaTipo: vigente.tarifaTipo ?? matchingHist.tarifaTipo };
    }
  }

  const diasParaVencer = pickNumber(sectionObj, ['diasParaVencer']);
  return {
    vigente,
    historico,
    ...(diasParaVencer !== null ? { diasParaVencer } : {}),
  };
}

function parseRtmItems(rawSection: unknown): PlacApiRtmBlock {
  const unwrapped = unwrapSourceSection(rawSection);
  const sectionObj = asRecord(unwrapped);

  const mapItem = (entry: unknown): PlacApiRtmItem | null => {
    const rec = asRecord(entry);
    if (!rec) return null;
    const numeroCertificado = pickString(
      rec,
      ['certificadoNumero', 'numeroCertificado', 'nroCertificado', 'certificado', 'numero'],
      48
    );
    const cda = pickString(rec, ['cda', 'cdaExpide', 'nombreCda', 'centroDiagnostico'], 90);
    const fechaExpedicion = pickDate(rec, ['fechaExpedicion', 'fechaRevision']);
    const fechaVencimiento = pickDate(rec, ['fechaVencimiento', 'fechaVigencia', 'fechaFinVigencia', 'vencimiento']);
    const vigenteFlag = pickBoolean(rec, ['vigente']);
    const exentoFlag = pickBoolean(rec, ['exento']);
    const fechaPrimeraRevision = pickDate(rec, ['fechaPrimeraRevision']);
    const estado =
      pickString(rec, ['estado', 'resultado', 'status'], 40) ??
      (exentoFlag === true
        ? 'EXENTO (VEHÍCULO NUEVO)'
        : vigenteFlag === true
          ? 'VIGENTE'
          : vigenteFlag === false
            ? 'VENCIDO'
            : null);
    if (!numeroCertificado && !cda && !fechaVencimiento && !fechaExpedicion && exentoFlag !== true) {
      return null;
    }
    return {
      numeroCertificado,
      cda: cda ?? (exentoFlag === true ? 'Exento por matrícula reciente' : null),
      fechaExpedicion,
      fechaVencimiento: fechaVencimiento ?? fechaPrimeraRevision,
      estado,
      vigente: vigenteFlag ?? (exentoFlag === true ? true : null),
    };
  };

  const rawHistList = Array.isArray(unwrapped)
    ? unwrapped
    : asArray(sectionObj?.historico ?? sectionObj?.historial ?? sectionObj?.certificados);

  const historico = rawHistList
    .map(mapItem)
    .filter((x): x is PlacApiRtmItem => x !== null)
    .sort((a, b) => (b.fechaVencimiento ?? '0000-00-00').localeCompare(a.fechaVencimiento ?? '0000-00-00'))
    .slice(0, 20);

  let vigente: PlacApiRtmItem | null = null;
  if (sectionObj) {
    if (asRecord(sectionObj.vigente)) {
      vigente = mapItem(sectionObj.vigente);
    } else if (asRecord(sectionObj.actual)) {
      vigente = mapItem(sectionObj.actual);
    } else {
      // PlacAPI v0.71.0+: `rtm.data` holds `{ vigente: true, exento, cda, certificadoNumero, fechaExpedicion, fechaVencimiento, historico: [...] }`
      vigente = mapItem(sectionObj);
    }
  }
  if (!vigente) {
    vigente = historico[0] ?? null;
  }

  const exento = pickBoolean(sectionObj, ['exento']);
  const fechaPrimeraRevision = pickDate(sectionObj, ['fechaPrimeraRevision']);
  const diasParaVencer = pickNumber(sectionObj, ['diasParaVencer']);

  return {
    vigente,
    historico,
    ...(exento !== null ? { exento } : {}),
    ...(fechaPrimeraRevision ? { fechaPrimeraRevision } : {}),
    ...(diasParaVencer !== null ? { diasParaVencer } : {}),
  };
}

function parseAntecedentes(rawSection: unknown, vehicleObj: JsonRecord | null): PlacApiAntecedentesBlock {
  const sec = unwrapSourceRecord(rawSection);
  const rawEmbargos = [
    ...asArray(sec?.embargos),
    ...asArray(sec?.limitaciones),
    ...asArray(vehicleObj?.limitaciones),
  ];

  const embargos: PlacApiEmbargoItem[] = rawEmbargos
    .map((entry): PlacApiEmbargoItem | null => {
      if (typeof entry === 'string' && entry.trim()) {
        return {
          tipo: 'Limitación registrada',
          entidad: null,
          documento: null,
          fecha: null,
          estado: null,
          detalle: entry.trim().slice(0, 180),
        };
      }
      const rec = asRecord(entry);
      if (!rec) return null;
      const tipo = pickString(rec, ['tipo', 'tipoLimitacion', 'clase', 'medida'], 80) ?? 'Limitación / Embargo';
      return {
        tipo,
        entidad: pickString(rec, ['entidad', 'entidadJuridica', 'juzgado', 'autoridad'], 90),
        documento: pickString(rec, ['documento', 'numeroOficio', 'nroOficio', 'oficio', 'radicado'], 64),
        fecha: pickDate(rec, ['fecha', 'fechaOficio', 'fechaRegistro', 'fechaExpedicion', 'fechaInscripcion']),
        estado: pickString(rec, ['estado', 'status'], 40),
        detalle: pickString(rec, ['detalle', 'observacion', 'descripcion'], 180),
      };
    })
    .filter((item): item is PlacApiEmbargoItem => item !== null)
    .slice(0, 30);

  const prendas: string[] = [
    ...asArray(sec?.prendas),
    ...asArray(sec?.gravamenes),
    ...asArray(vehicleObj?.prendas),
  ]
    .map((p) => {
      if (typeof p === 'string') return p.trim().slice(0, 140);
      const r = asRecord(p);
      if (!r) return '';
      const acreedor = pickString(r, ['acreedor', 'entidad', 'beneficiario', 'descripcion'], 110);
      const grado = pickString(r, ['grado', 'estado'], 30);
      const fecha = pickDate(r, ['fechaInscripcion', 'fecha']);
      return [acreedor, grado, fecha ? `Inscrita ${fecha}` : null].filter(Boolean).join(' · ');
    })
    .filter(Boolean)
    .slice(0, 20);

  const reportesHurto =
    pickString(sec, ['hurto', 'reporteHurto', 'reportesHurto', 'antecedenteHurto'], 140) ??
    (pickBoolean(sec, ['tieneHurto', 'reportadoRobado']) === true ? 'Registra alerta de hurto' : null);
  const tieneLimitaciones =
    pickBoolean(sec, ['tieneLimitaciones', 'tieneEmbargos']) ??
    (embargos.length > 0 || prendas.length > 0 || Boolean(reportesHurto));
  const historicoPropietarios = pickNumber(sec, ['historicoPropietarios', 'cantidadPropietarios']);
  const resumen =
    pickString(sec, ['resumen', 'mensaje', 'estado'], 180) ??
    (tieneLimitaciones
      ? `Se registran ${embargos.length} limitación(es)/embargo(s) y ${prendas.length} prenda(s).`
      : historicoPropietarios !== null
        ? `Sin limitaciones ni embargos reportados · Histórico de propietarios: ${historicoPropietarios}.`
        : 'Sin limitaciones, embargos ni prendas reportados en RUNT.');

  return {
    tieneLimitaciones,
    embargos,
    prendas,
    reportesHurto,
    resumen,
    ...(historicoPropietarios !== null ? { historicoPropietarios } : {}),
  };
}

function buildTraspasoBlock(params: {
  vehicle: PlacApiVehicleBlock;
  antecedentes: PlacApiAntecedentesBlock;
  rawTraspaso?: unknown;
}): PlacApiTraspasoBlock {
  const { vehicle, antecedentes, rawTraspaso } = params;
  const traspasoRec = unwrapSourceRecord(rawTraspaso);
  const detalle = asRecord(traspasoRec?.detalle);

  const traspasos = vehicle.tramites.filter((t) => {
    const hay = `${t.tipo} ${t.detalle ?? ''}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return (
      hay.includes('traspaso') ||
      hay.includes('transferencia') ||
      hay.includes('cambio de propietario') ||
      hay.includes('venta')
    );
  });

  const explicitBloqueos = asArray(traspasoRec?.bloqueos)
    .map((b) => {
      if (typeof b === 'string') return b.trim().slice(0, 140);
      const r = asRecord(b);
      return r ? pickString(r, ['mensaje', 'descripcion', 'motivo', 'tipo'], 140) ?? '' : '';
    })
    .filter(Boolean);

  const inferredBloqueos: string[] = [...explicitBloqueos];
  if (inferredBloqueos.length === 0) {
    if (antecedentes.embargos.length > 0) {
      inferredBloqueos.push(`${antecedentes.embargos.length} embargo(s) o limitación(es) judicial(es)`);
    }
    if (antecedentes.prendas.length > 0) {
      inferredBloqueos.push(`${antecedentes.prendas.length} prenda(s) o garantía(s) mobiliaria(s)`);
    }
    if (antecedentes.reportesHurto) {
      inferredBloqueos.push('Alerta de hurto registrada');
    }
    if (
      vehicle.estadoVehiculo &&
      /cancelad|inactiv|chata|desintegr/i.test(vehicle.estadoVehiculo)
    ) {
      inferredBloqueos.push(`Estado RUNT: ${vehicle.estadoVehiculo}`);
    }
  }

  const explicitApto = pickBoolean(traspasoRec, ['aptoTraspaso', 'apto']);
  const estadoVehiculo =
    pickString(traspasoRec, ['estado'], 50) ??
    pickString(detalle, ['estadoDelVehiculo'], 50) ??
    vehicle.estadoVehiculo;
  const tienePrendas =
    pickBoolean(detalle, ['tienePrendas']) ??
    (antecedentes.prendas.length > 0 ? true : antecedentes.tieneLimitaciones === false ? false : null);
  const tieneGravamenes =
    pickBoolean(detalle, ['tieneGravamenes']) ??
    (antecedentes.embargos.length > 0 ? true : antecedentes.tieneLimitaciones === false ? false : null);

  const inferredApto =
    explicitApto !== null
      ? explicitApto
      : inferredBloqueos.length > 0
        ? false
        : estadoVehiculo && /activ/i.test(estadoVehiculo) && !antecedentes.tieneLimitaciones
          ? true
          : null;

  return {
    aptoTraspaso: inferredApto,
    estadoVehiculo,
    historicoPropietarios: antecedentes.historicoPropietarios ?? null,
    traspasosCount: traspasos.length,
    traspasos,
    bloqueos: inferredBloqueos,
    tienePrendas,
    tieneGravamenes,
  };
}

function parseSimitFull(rawSection: unknown, fallbackPlate: string): PlacApiSimitBlock {
  const wrapper = asRecord(rawSection);
  const unwrapped = unwrapSourceSection(rawSection);
  const sec = asRecord(unwrapped);
  const rawComparendos = Array.isArray(unwrapped)
    ? unwrapped
    : [
        ...asArray(sec?.comparendos),
        ...asArray(sec?.multas),
        ...asArray(sec?.infracciones),
      ];

  const normalizedPlate = fallbackPlate.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

  const comparendos: PlacApiSimitComparendoItem[] = rawComparendos
    .map((entry, idx): PlacApiSimitComparendoItem | null => {
      const rec = asRecord(entry);
      if (!rec) return null;
      const numero =
        pickString(rec, ['comparendoId', 'numeroComparendo', 'numero', 'comparendo', 'numeroResolucion', 'id'], 48) ??
        `SIMIT-${idx + 1}`;
      const placa = pickString(rec, ['placa', 'plate'], 12)?.replace(/[^A-Za-z0-9]/g, '').toUpperCase() ?? null;
      const descripcion =
        pickString(rec, ['infraccion', 'descripcion', 'motivo', 'detalle'], 180) ??
        'Infracción reportada en SIMIT';
      const rawKind = pickString(rec, ['tipo', 'clase', 'fotodeteccion'], 40);
      const valorOriginal = Math.max(0, pickNumber(rec, ['valorOriginal', 'valor', 'valorInfraccion', 'monto']) ?? 0);
      const intereses = Math.max(0, pickNumber(rec, ['intereses', 'valorInteres']) ?? 0);
      const valorPagar = Math.max(0, pickNumber(rec, ['valorPagar', 'totalPagar', 'saldo', 'valor']) ?? valorOriginal + intereses);

      const asociadaPlacaExplicit = pickBoolean(rec, ['asociadaPlaca', 'asociadoPlaca']);
      const asociadaDocumentoExplicit = pickBoolean(rec, ['asociadaDocumento', 'asociadoDocumento']);
      const asociadaPlaca =
        asociadaPlacaExplicit !== null
          ? asociadaPlacaExplicit
          : Boolean(placa && normalizedPlate && placa === normalizedPlate);
      const asociadaDocumento =
        asociadaDocumentoExplicit !== null
          ? asociadaDocumentoExplicit
          : !asociadaPlaca;

      return {
        numero,
        placa,
        tipo: normalizeFineKind(rawKind, descripcion),
        fecha: pickDate(rec, ['fecha', 'fechaComparendo', 'fechaImposicion']),
        secretaria: pickString(rec, ['organismo', 'secretaria', 'organismoTransito', 'autoridad', 'ciudad'], 90),
        departamento: pickString(rec, ['departamento', 'depto'], 60),
        estadoCartera: pickString(rec, ['estadoCartera', 'cartera', 'estadoCobro'], 50),
        estado: pickString(rec, ['estado', 'estadoComparendo', 'status'], 40),
        codigoInfraccion: pickString(rec, ['codigo', 'codigoInfraccion'], 20),
        descripcion,
        valorOriginal,
        intereses,
        valorPagar,
        asociadaDocumento,
        asociadaPlaca,
      };
    })
    .filter((item): item is PlacApiSimitComparendoItem => item !== null)
    .slice(0, 50);

  // In PlacAPI v0.71.0+, `acuerdosPago` is a numeric count and `acuerdos` is the array!
  const rawAcuerdos = Array.isArray(sec?.acuerdosPago)
    ? sec.acuerdosPago
    : asArray(sec?.acuerdos ?? sec?.acuerdosDePago);

  const acuerdosPago: PlacApiAcuerdoPagoItem[] = rawAcuerdos
    .map((entry): PlacApiAcuerdoPagoItem | null => {
      const rec = asRecord(entry);
      if (!rec) return null;
      return {
        numeroAcuerdo: pickString(rec, ['numeroAcuerdo', 'resolucion', 'numero', 'id'], 48),
        secretaria: pickString(rec, ['secretaria', 'organismo', 'organismoTransito', 'entidad'], 90),
        estado: pickString(rec, ['estado', 'status'], 40),
        valorTotal: pickNumber(rec, ['valorTotal', 'valorAcuerdo', 'valor', 'montoTotal']),
        saldoPendiente: pickNumber(rec, ['saldoPendiente', 'pendiente', 'saldo', 'valorPagar']),
        cuotasPendientes: pickNumber(rec, ['cuotasPendientes', 'cuotasRestantes']),
        proximaCuota: pickDate(rec, ['proximaCuota', 'fechaProximaCuota', 'fechaResolucion', 'fechaVencimiento']),
      };
    })
    .filter((item): item is PlacApiAcuerdoPagoItem => item !== null)
    .slice(0, 20);

  const computedTotal = comparendos.reduce((sum, c) => sum + c.valorPagar, 0);
  const totalDeuda = pickNumber(sec, ['totalDeuda', 'totalPagar', 'deudaTotal']) ?? computedTotal;
  const pazSalvo = pickBoolean(sec, ['pazSalvo']);

  return {
    status:
      pickString(sec, ['status', 'estado'], 30) ??
      (pazSalvo === true ? 'Paz y salvo' : pickString(wrapper, ['status'], 30)),
    totalDeuda: Math.max(0, totalDeuda),
    comparendos,
    acuerdosPago,
  };
}

function parseFasecoldaFull(rawSection: unknown): PlacApiFasecoldaBlock {
  const sec = unwrapSourceRecord(rawSection);
  const fichaObj = asRecord(sec?.fichaTecnica ?? sec?.ficha ?? sec?.especificaciones);
  const fichaTecnica: PlacApiFichaTecnicaField[] = [];

  if (fichaObj) {
    for (const [key, val] of Object.entries(fichaObj)) {
      if (val === null || val === undefined) continue;
      let rendered = '';
      if (typeof val === 'boolean') {
        rendered = val ? 'Sí' : 'No';
      } else if (typeof val === 'number' && Number.isFinite(val)) {
        rendered = val.toLocaleString('es-CO');
      } else if (typeof val === 'string') {
        const trimmed = val.trim();
        if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'null') continue;
        rendered = trimmed.slice(0, 120);
      } else {
        continue;
      }
      fichaTecnica.push({
        key,
        label: formatFichaFieldLabel(key),
        value: rendered,
      });
      if (fichaTecnica.length >= 42) break;
    }
  }

  const marca = pickString(sec, ['marca'], 50);
  const linea = pickString(sec, ['linea'], 90);
  const referencia =
    pickString(sec, ['referencia', 'descripcion', 'nombre'], 120) ??
    ([marca, linea].filter(Boolean).join(' ') || null);

  const rangoObj = asRecord(sec?.rangoMercado);
  const rangoMin = pickNumber(rangoObj, ['min', 'minimo']);
  const rangoMax = pickNumber(rangoObj, ['max', 'maximo']);

  return {
    codigo: pickString(sec, ['codigo', 'codigoFasecolda', 'code'], 24),
    valorComercial: pickNumber(sec, ['valorComercial', 'valor', 'avaluo', 'precio']),
    referencia,
    origen: pickString(sec, ['origen', 'fuente', 'paisOrigen'], 60),
    vigencia: pickString(sec, ['vigencia', 'modelo', 'anio', 'ano', 'year'], 12),
    fichaTecnica,
    ...(rangoMin !== null || rangoMax !== null
      ? { rangoMercado: { min: rangoMin, max: rangoMax } }
      : {}),
  };
}

function parsePicoYPlacaFull(
  rawSection: unknown,
  options?: { usedGps?: boolean; usedCity?: boolean }
): PlacApiPicoYPlacaBlock {
  const wrapper = asRecord(rawSection);
  const unwrapped = unwrapSourceSection(rawSection);
  const innerObj = asRecord(unwrapped);

  // PlacAPI v0.71.0+: `ubicacion` sits on the outer `picoYPlaca` wrapper, while `picoYPlaca.data` is an array of city objects!
  const ubicObj = asRecord(wrapper?.ubicacion ?? innerObj?.ubicacion);
  const rawOrigin = pickString(ubicObj, ['origen', 'fuente', 'source'], 20)?.toLowerCase();
  const inferredOrigin: 'gps' | 'ciudad' | 'todas' =
    rawOrigin === 'gps' || rawOrigin === 'coords' || rawOrigin === 'latlng' || rawOrigin === 'geo'
      ? 'gps'
      : rawOrigin === 'ciudad' || rawOrigin === 'city'
        ? 'ciudad'
        : options?.usedGps
          ? 'gps'
          : options?.usedCity
            ? 'ciudad'
            : 'todas';
  const ubicacion = ubicObj
    ? {
        ciudad: pickString(ubicObj, ['ciudad', 'city', 'nombre'], 60),
        departamento: pickString(ubicObj, ['departamento', 'region'], 60),
        origen: inferredOrigin,
      }
    : null;

  const rawCities = Array.isArray(unwrapped)
    ? unwrapped
    : asArray(innerObj?.ciudades ?? innerObj?.cities ?? innerObj?.restricciones);

  const ciudades: PlacApiPicoYPlacaCityItem[] = rawCities
    .map((entry): PlacApiPicoYPlacaCityItem | null => {
      const rec = asRecord(entry);
      if (!rec) return null;
      const ciudad = pickString(rec, ['ciudad', 'city', 'nombre'], 60);
      if (!ciudad) return null;
      const aplicaHoy = pickBoolean(rec, ['hoyAplica', 'aplicaHoy', 'tieneRestriccion', 'restringido', 'aplica']);
      const puedeCircularHoy =
        pickBoolean(rec, ['puedeCircularHoy', 'puedeCircular']) ??
        (aplicaHoy !== null ? !aplicaHoy : null);
      const digitosHoyArr = asArray(rec.digitosHoy)
        .map((d) => String(d))
        .filter(Boolean);
      const nota = pickString(rec, ['detalle', 'nota', 'mensaje', 'regla', 'vigencia'], 160);
      const detalle =
        nota ??
        (digitosHoyArr.length > 0
          ? `Dígitos restringidos hoy: ${digitosHoyArr.join(', ')}`
          : null);
      return {
        ciudad,
        aplicaHoy,
        puedeCircularHoy,
        horario: pickString(rec, ['horarios', 'horario', 'schedule', 'horas'], 80),
        digitoPlaca: pickString(rec, ['digitoPlaca', 'digito'], 16),
        detalle,
      };
    })
    .filter((item): item is PlacApiPicoYPlacaCityItem => item !== null)
    .slice(0, 30);

  const primaryCity = ciudades.length === 1 ? ciudades[0] : null;
  const primaryRaw = Array.isArray(unwrapped) && unwrapped.length === 1 ? asRecord(unwrapped[0]) : innerObj;

  const aplicaHoy =
    pickBoolean(innerObj, ['hoyAplica', 'aplicaHoy', 'tieneRestriccion', 'restringido', 'aplica']) ??
    primaryCity?.aplicaHoy ??
    null;
  const puedeCircularHoy =
    pickBoolean(innerObj, ['puedeCircularHoy', 'puedeCircular']) ??
    primaryCity?.puedeCircularHoy ??
    (aplicaHoy !== null ? !aplicaHoy : null);

  return {
    ubicacion,
    digitoPlaca: pickString(primaryRaw, ['digitoPlaca', 'digito'], 16) ?? primaryCity?.digitoPlaca ?? null,
    tipoVehiculo: pickString(primaryRaw, ['tipoVehiculo', 'tipo'], 40),
    aplicaHoy,
    puedeCircularHoy,
    horario: pickString(primaryRaw, ['horarios', 'horario', 'schedule'], 80) ?? primaryCity?.horario ?? null,
    detalle: pickString(primaryRaw, ['detalle', 'nota', 'mensaje', 'regla', 'vigencia'], 180) ?? primaryCity?.detalle ?? null,
    ciudades,
  };
}

function parseSiniestrosFull(rawSection: unknown): PlacApiSiniestrosBlock {
  const sec = asRecord(rawSection);
  if (!sec) {
    return {
      available: false,
      errorCode: null,
      errorMessage: 'Sin información de siniestros devuelta en esta respuesta.',
      perdidaTotal: null,
      totalReclamaciones: 0,
      reclamaciones: [],
      disclaimer: SINIESTROS_DISCLAIMER,
    };
  }

  const errorCode = pickString(sec, ['errorCode', 'codigoError', 'error'], 60);
  const errorMessage = pickString(sec, ['errorMessage', 'mensajeError', 'message'], 180);
  const hasNullDataError = 'data' in sec && sec.data === null;

  if (hasNullDataError) {
    return {
      available: false,
      errorCode: errorCode ?? (sec.status === 'error' ? 'SOURCE_UNAVAILABLE' : null),
      errorMessage:
        errorMessage ??
        'La fuente complementaria de siniestros en aseguradoras no respondió temporalmente. El resto del reporte se entregó completo.',
      perdidaTotal: null,
      totalReclamaciones: 0,
      reclamaciones: [],
      disclaimer: SINIESTROS_DISCLAIMER,
    };
  }

  const inner = asRecord(sec.data) ?? sec;
  const rawList = [
    ...asArray(inner.reclamaciones),
    ...asArray(inner.siniestros),
    ...asArray(inner.eventos),
    ...asArray(inner.perdidasTotales),
    ...asArray(inner.reparaciones),
  ];

  const reclamaciones: PlacApiSiniestroReclamacion[] = rawList
    .map((entry): PlacApiSiniestroReclamacion | null => {
      const rec = asRecord(entry);
      if (!rec) return null;
      const amparo = pickString(rec, ['amparo', 'cobertura'], 80);
      const severidad = pickString(rec, ['severidad'], 30);
      const tipo = pickString(rec, ['tipo', 'clase', 'categoria'], 80) ?? amparo;
      const descripcion =
        pickString(rec, ['descripcion', 'detalle', 'causa', 'observacion'], 180) ??
        (severidad ? `Severidad: ${severidad}` : null);
      const perdidaTotal =
        pickBoolean(rec, ['perdidaTotal', 'esPerdidaTotal']) ??
        Boolean(
          (severidad ?? '').toLowerCase() === 'mayor' ||
            (tipo ?? '').toLowerCase().includes('total') ||
            (tipo ?? '').toLowerCase().includes('mayor') ||
            (descripcion ?? '').toLowerCase().includes('perdida total')
        );
      return {
        fecha: pickDate(rec, ['fecha', 'fechaSiniestro', 'fechaOcurrencia', 'fechaReclamacion']),
        tipo,
        aseguradora: pickString(rec, ['aseguradora', 'compania', 'entidad'], 90),
        amparo,
        valorIndemnizado: pickNumber(rec, ['valorIndemnizado', 'valor', 'monto', 'indemnizacion']),
        perdidaTotal,
        descripcion,
      };
    })
    .filter((item): item is PlacApiSiniestroReclamacion => item !== null)
    .slice(0, 30);

  const perdidaTotal =
    pickBoolean(inner, ['perdidaTotal', 'tienePerdidaTotal']) ??
    (reclamaciones.some((r) => r.perdidaTotal) ? true : false);

  const cobertura = pickString(inner, ['cobertura'], 240);

  return {
    available: true,
    errorCode: null,
    errorMessage: null,
    perdidaTotal,
    totalReclamaciones:
      pickNumber(inner, ['totalSiniestros', 'totalReclamaciones', 'cantidad']) ?? reclamaciones.length,
    reclamaciones,
    disclaimer: cobertura ? `${cobertura} ${SINIESTROS_DISCLAIMER}` : SINIESTROS_DISCLAIMER,
  };
}

function parseLicenciaFull(rawSection: unknown): PlacApiLicenciaBlock {
  const sec = asRecord(rawSection);
  const errorCode = pickString(sec, ['code', 'errorCode', 'codigoError', 'error'], 60);
  const rawErrMsg = pickString(sec, ['errorMessage', 'mensajeError', 'message'], 180);
  const errorMessage =
    errorCode === 'apellido_requerido'
      ? 'La fuente oficial exige el primer apellido del propietario para consultar la licencia. Agrégalo en el campo "Primer apellido" y vuelve a consultar.'
      : rawErrMsg;

  if (sec && (('data' in sec && sec.data === null) || errorCode === 'apellido_requerido')) {
    return {
      encontrada: false,
      estado: null,
      organismoTransito: null,
      fechaExpedicion: null,
      fechaVencimiento: null,
      restricciones: null,
      categorias: [],
      errorCode,
      errorMessage,
    };
  }

  const inner = asRecord(sec?.data) ?? sec;
  if (!inner) {
    return {
      encontrada: false,
      estado: null,
      organismoTransito: null,
      fechaExpedicion: null,
      fechaVencimiento: null,
      restricciones: null,
      categorias: [],
    };
  }

  // PlacAPI v0.71.0+ returns English RUNT driver keys (`licenses`, `category`, `status`, `otExpide`, `expeditionDate`, `dueDate`, `restrictions`)
  const categorias: PlacApiLicenciaCategoria[] = asArray(
    inner.licenses ?? inner.categorias ?? inner.licencias ?? inner.detalleCategorias
  )
    .map((entry): PlacApiLicenciaCategoria | null => {
      if (typeof entry === 'string' && entry.trim()) {
        return {
          categoria: entry.trim().toUpperCase().slice(0, 8),
          fechaExpedicion: null,
          fechaVencimiento: null,
          estado: null,
        };
      }
      const rec = asRecord(entry);
      if (!rec) return null;
      const categoria = pickString(rec, ['category', 'categoria', 'codigo', 'nombre', 'clase'], 12);
      if (!categoria) return null;
      return {
        categoria: categoria.toUpperCase(),
        fechaExpedicion: pickDate(rec, ['expeditionDate', 'fechaExpedicion', 'expedicion']),
        fechaVencimiento: pickDate(rec, ['dueDate', 'fechaVencimiento', 'vencimiento', 'vigencia']),
        estado: pickString(rec, ['status', 'estado'], 40),
      };
    })
    .filter((item): item is PlacApiLicenciaCategoria => item !== null)
    .slice(0, 12);

  const firstLicRec = asRecord(asArray(inner.licenses)[0]);

  const estado =
    pickString(inner, ['driverStatus', 'citizenStatus', 'estado', 'estadoLicencia', 'status'], 40) ??
    categorias[0]?.estado ??
    null;
  const organismoTransito =
    pickString(inner, ['organismoTransito', 'organismo', 'secretaria'], 90) ??
    pickString(firstLicRec, ['otExpide', 'authorityTransit'], 90);
  const fechaExpedicion =
    pickDate(inner, ['fechaExpedicion', 'expedicion']) ??
    categorias.find((c) => c.fechaExpedicion)?.fechaExpedicion ??
    null;
  const fechaVencimiento =
    pickDate(inner, ['fechaVencimiento', 'vencimiento', 'vigencia']) ??
    categorias.find((c) => c.fechaVencimiento)?.fechaVencimiento ??
    null;
  const restricciones =
    pickString(inner, ['restricciones', 'restriccion', 'observaciones'], 140) ??
    pickString(firstLicRec, ['restrictions', 'restricciones'], 140);

  const encontrada = Boolean(
    pickBoolean(inner, ['encontrada', 'activa', 'vigente']) ??
      (estado || categorias.length > 0 || fechaVencimiento || organismoTransito)
  );

  return {
    encontrada,
    estado,
    organismoTransito,
    fechaExpedicion,
    fechaVencimiento,
    restricciones,
    categorias,
    errorCode,
    errorMessage,
  };
}

function collectSourceNotice(label: string, rawSection: unknown): PlacApiSourceNotice | null {
  const sec = asRecord(rawSection);
  if (!sec) return null;
  const status = pickString(sec, ['status'], 30) ?? '';
  const errorCode = pickString(sec, ['code', 'errorCode', 'codigoError', 'error'], 60);
  const message =
    errorCode === 'apellido_requerido'
      ? 'Requiere el primer apellido del propietario para consultar la licencia.'
      : pickString(sec, ['errorMessage', 'mensajeError', 'message'], 180);
  const hasNullData = 'data' in sec && sec.data === null;
  if (status === 'error' || errorCode === 'apellido_requerido' || (hasNullData && (errorCode || message))) {
    return {
      source: label,
      status: status || 'error',
      errorCode,
      message: message ?? (errorCode ? `Código reportado: ${errorCode}` : 'Fuente sin respuesta en esta consulta.'),
    };
  }
  return null;
}

/**
 * Pure v0.71.0+ PlacAPI Full Bundle normalizer.
 * Handles both official wrapped `{ source, status, data }` envelopes from `POST /api/consulta-full`
 * and flat/legacy structures without fabricating missing values and while masking sensitive serials.
 */
export function normalizePlacApiFullBundle(
  raw: unknown,
  fallbackPlate = '',
  options?: { usedGps?: boolean; usedCity?: boolean }
): PlacApiFullBundle {
  const root = asRecord(raw) ?? {};
  const envelope =
    ('vehicle' in root || 'soat' in root || 'rtm' in root || 'simit' in root)
      ? root
      : asRecord(root.data) ?? asRecord(root.resultado) ?? asRecord(root.result) ?? root;

  const rawVehicleSection =
    envelope.vehicle ?? envelope.vehiculo ?? envelope.runt ?? root.vehicle ?? root.vehiculo;
  const vObj = unwrapSourceRecord(rawVehicleSection) ?? envelope;
  const vSpecs =
    asRecord(vObj?.fichaTecnica) ??
    asRecord(vObj?.datosTecnicos) ??
    asRecord(vObj?.informacionGeneral) ??
    vObj;

  const pickVStr = (keys: string[], maxLen = 120): string | null =>
    pickString(vObj, keys, maxLen) ?? pickString(vSpecs, keys, maxLen);
  const pickVNum = (keys: string[]): number | null =>
    pickNumber(vObj, keys) ?? pickNumber(vSpecs, keys);
  const pickVDate = (keys: string[]): string | null =>
    pickDate(vObj, keys) ?? pickDate(vSpecs, keys);
  const pickVBoolStr = (keys: string[]): boolean | string | null =>
    pickBooleanOrString(vObj, keys) ?? pickBooleanOrString(vSpecs, keys);

  const cleanPlate = (
    pickVStr(['placa', 'noPlaca', 'plate'], 12) ?? fallbackPlate
  )
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();

  const claseVehiculo = pickVStr(['claseVehiculo', 'clase', 'clasificacion', 'tipoVehiculo'], 60);
  const tipoServicio = pickVStr(['tipoServicio', 'servicio'], 40);

  const rawTarjeta = asRecord(vObj?.tarjetaOperacion ?? envelope.tarjetaOperacion);
  const tarjetaOperacion: PlacApiTarjetaOperacion | null = rawTarjeta
    ? {
        numero: pickString(rawTarjeta, ['numero', 'numeroTarjeta', 'nroTarjeta'], 48),
        empresa: pickString(rawTarjeta, ['empresa', 'empresaAfiliadora', 'razonSocial'], 90),
        modalidad: pickString(rawTarjeta, ['modalidad', 'modalidadServicio'], 60),
        radioAccion: pickString(rawTarjeta, ['radioAccion', 'radioDeAccion'], 60),
        fechaExpedicion: pickDate(rawTarjeta, ['fechaExpedicion', 'expedicion']),
        fechaVencimiento: pickDate(rawTarjeta, ['fechaVencimiento', 'vencimiento', 'fechaFin']),
        estado: pickString(rawTarjeta, ['estado', 'status'], 40),
      }
    : null;

  const rawNorm = vObj?.normalizacion ?? envelope.normalizacion;
  let normalizacion: PlacApiNormalizacion | null = null;
  if (typeof rawNorm === 'string' && rawNorm.trim()) {
    normalizacion = {
      tieneDeficiencia: true,
      estado: 'Reportado',
      descripcion: rawNorm.trim().slice(0, 180),
      fecha: null,
    };
  } else {
    const normObj = asRecord(rawNorm);
    if (normObj) {
      const estado = pickString(normObj, ['estado', 'status', 'tipo'], 60);
      const descripcion = pickString(normObj, ['descripcion', 'detalle', 'observacion', 'motivo'], 180);
      const tieneDeficiencia =
        pickBoolean(normObj, ['tieneDeficiencia', 'deficiencia', 'requiereNormalizacion', 'activo']) ??
        Boolean(estado || descripcion);
      normalizacion = {
        tieneDeficiencia,
        estado,
        descripcion,
        fecha: pickDate(normObj, ['fecha', 'fechaRegistro']),
      };
    }
  }

  const vehicle: PlacApiVehicleBlock = {
    plate: cleanPlate,
    marca: pickVStr(['marca', 'brand'], 60),
    linea: pickVStr(['linea', 'line', 'referencia'], 60),
    modelo: pickVStr(['modelo', 'anio', 'ano', 'year'], 8),
    color: pickVStr(['color'], 40),
    claseVehiculo,
    tipoVehiculoDetectado: detectVehicleKindFromRuntClass(claseVehiculo, tipoServicio),
    tipoServicio,
    carroceria: pickVStr(['carroceria', 'tipoCarroceria'], 50),
    cilindraje: pickVNum(['cilindraje', 'cilindrada']),
    combustible: pickVStr(['combustible', 'tipoCombustible'], 40),
    estadoVehiculo: pickVStr(['estadoVehiculo', 'estadoDelVehiculo', 'estado'], 50),
    fechaMatricula: pickVDate(['fechaMatricula', 'fechaMatriculaInicial']),
    organismoTransito: pickVStr(['organismoTransito', 'autoridadTransito', 'secretariaTransito'], 90),
    numeroLicenciaTransito: pickVStr(['numeroLicenciaTransito', 'licenciaTransito', 'noLicenciaTransito', 'nroLicenciaTransito'], 48),
    maskedNumeroSerie: maskSensitiveVehicleIdentifier(pickVStr(['numeroSerie', 'noSerie', 'nroSerie', 'serie'], 48)),
    maskedNumeroMotor: maskSensitiveVehicleIdentifier(pickVStr(['numeroMotor', 'noMotor', 'nroMotor', 'motor'], 48)),
    maskedNumeroChasis: maskSensitiveVehicleIdentifier(pickVStr(['numeroChasis', 'noChasis', 'nroChasis', 'chasis'], 48)),
    maskedVin: maskSensitiveVehicleIdentifier(pickVStr(['vin', 'noVin', 'nroVin', 'numeroVin'], 48)),
    capacidadCargaKg: pickVNum(['capacidadCargaKg', 'capacidadCarga', 'cargaKg']),
    pesoBrutoKg: pickVNum(['pesoBrutoKg', 'pesoBrutoVehicular', 'pesoBruto']),
    ejes: pickVNum(['ejes', 'noEjes', 'numeroEjes', 'nroEjes']),
    llantas: pickVNum(['llantas', 'noLlantas', 'numeroLlantas', 'nroLlantas']),
    pasajeros: pickVNum(['pasajeros', 'capacidadPasajeros', 'pasajerosSentados', 'pasajerosTotal']),
    puertas: pickVNum(['puertas', 'numeroPuertas', 'nroPuertas']),
    signals: {
      regrabados: pickVBoolStr(['regrabados', 'regrabado']),
      repotenciado: pickVBoolStr(['repotenciado']),
      importado: pickVBoolStr(['importado']),
      vehiculoEnsenanza: pickVBoolStr(['vehiculoEnsenanza', 'ensenanza']),
      antiguoClasico: pickVBoolStr(['antiguoClasico', 'clasico', 'antiguo']),
      seguridadEstado: pickVBoolStr(['seguridadEstado', 'seguridadDelEstado']),
    },
    tarjetaOperacion,
    polizasRc: parsePolizasRc(vObj?.polizasRc ?? envelope.polizasRc),
    tramites: parseTramites(vObj?.tramites ?? envelope.tramites),
    normalizacion,
  };

  const rawSoatSection = envelope.soat ?? vObj?.soat ?? root.soat;
  const rawRtmSection =
    envelope.rtm ?? envelope.tecnomecanica ?? vObj?.rtm ?? vObj?.tecnomecanica ?? root.rtm ?? root.tecnomecanica;
  const rawAntecedentesSection = envelope.antecedentes ?? root.antecedentes;
  const rawSimitSection = envelope.simit ?? envelope.multas ?? root.simit ?? root.multas;
  const rawImpuestoSection =
    envelope.impuestos ?? envelope.impuesto ?? envelope.hacienda ?? root.impuestos ?? root.impuesto;
  const rawFasecoldaSection = envelope.fasecolda ?? envelope.avaluo ?? root.fasecolda;
  const rawPicoSection = envelope.picoYPlaca ?? envelope.pico_y_placa ?? root.picoYPlaca;
  const rawSiniestrosSection = envelope.siniestros ?? envelope.perdidaTotal ?? root.siniestros;
  const rawLicenciaSection = envelope.licencia ?? envelope.licenciaConduccion ?? root.licencia;

  const soat = parseSoatItems(rawSoatSection);
  const rtm = parseRtmItems(rawRtmSection);
  const antecedentes = parseAntecedentes(rawAntecedentesSection, vObj);
  const simit = parseSimitFull(rawSimitSection, cleanPlate);

  const impWrapper = asRecord(rawImpuestoSection);
  const impObj = unwrapSourceRecord(rawImpuestoSection);
  const anios: PlacApiImpuestoAnioItem[] = asArray(impObj?.anios)
    .map((entry): PlacApiImpuestoAnioItem | null => {
      const rec = asRecord(entry);
      if (!rec) return null;
      const anio = pickNumber(rec, ['anio', 'ano', 'year']);
      if (anio === null || anio < 1990 || anio > 2040) return null;
      return {
        anio,
        valor: pickNumber(rec, ['valor', 'monto']),
        pagado: pickBoolean(rec, ['pagado']),
      };
    })
    .filter((item): item is PlacApiImpuestoAnioItem => item !== null)
    .sort((a, b) => b.anio - a.anio);

  const unpaidAnios = anios.filter((a) => a.pagado === false).map((a) => a.anio);
  const vigenciasPendientes = [
    ...asArray(impObj?.vigenciasPendientes ?? impObj?.vigenciasAdeudadas ?? impObj?.pendingYears)
      .map((y) => (typeof y === 'number' ? Math.round(y) : Number(String(y).trim())))
      .filter((y) => Number.isFinite(y) && y >= 1990 && y <= 2040),
    ...unpaidAnios,
  ].filter((y, idx, arr) => arr.indexOf(y) === idx);

  const rawValorPendiente = pickNumber(impObj, ['totalPendiente', 'valorPendiente', 'totalPagar', 'saldo', 'deuda']);
  const unpaidAniosSum = anios
    .filter((a) => a.pagado === false && a.valor !== null && a.valor > 0)
    .reduce((sum, a) => sum + (a.valor ?? 0), 0);
  const valorPendiente =
    rawValorPendiente !== null ? rawValorPendiente : unpaidAniosSum > 0 ? unpaidAniosSum : null;

  const deudaSinMonto = pickBoolean(impObj, ['deudaSinMonto']) === true;
  const impEstadoRaw = pickString(impObj, ['estado', 'status'], 50);
  const wrapperImpStatus = pickString(impWrapper, ['status'], 30);
  const impNorm = (impEstadoRaw ?? wrapperImpStatus ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const alDia =
    pickBoolean(impObj, ['alDia', 'pagado']) ??
    (vigenciasPendientes.length > 0 || deudaSinMonto || (valorPendiente !== null && valorPendiente > 0)
      ? false
      : (anios.length > 0 && vigenciasPendientes.length === 0) ||
          impNorm.includes('dia') ||
          impNorm.includes('pagad') ||
          impNorm === 'ok'
        ? true
        : null);

  const impEstado =
    impEstadoRaw ??
    (deudaSinMonto
      ? 'Vigencia pendiente (liquidar en portal)'
      : alDia === false
        ? 'Pendiente'
        : alDia === true
          ? 'Al día'
          : null);

  const rawPortalUrl = pickString(impWrapper, ['portalUrl'], 200) ?? pickString(impObj, ['portalUrl'], 200);
  const portalUrl = rawPortalUrl && isSafePlacApiUrl(rawPortalUrl) ? rawPortalUrl : null;

  const impuesto: PlacApiImpuestoBlock = {
    estado: impEstado,
    alDia,
    departamento:
      pickString(impObj, ['departamento', 'jurisdiccion', 'ciudad'], 60) ??
      pickString(impWrapper, ['source'], 60),
    vigenciasPendientes,
    valorPendiente,
    baseGravable: pickNumber(impObj, ['baseGravable', 'avaluoGravable', 'avaluo']),
    fechaLimite: pickDate(impObj, ['fechaLimite', 'fechaVencimiento']),
    fechaDescuento: pickDate(impObj, ['fechaDescuento', 'fechaProntoPago']),
    anios,
    portalUrl,
  };

  const fasecolda = parseFasecoldaFull(rawFasecoldaSection);
  const picoYPlaca = parsePicoYPlacaFull(rawPicoSection, options);
  const siniestros = parseSiniestrosFull(rawSiniestrosSection);
  const licencia = parseLicenciaFull(rawLicenciaSection);
  const traspaso = buildTraspasoBlock({
    vehicle,
    antecedentes,
    rawTraspaso: envelope.aptoTraspaso ?? envelope.traspaso ?? root.aptoTraspaso,
  });

  const sourceNotices = [
    collectSourceNotice('RUNT / Vehículo', rawVehicleSection),
    collectSourceNotice('SOAT', rawSoatSection),
    collectSourceNotice('Tecnomecánica (RTM)', rawRtmSection),
    collectSourceNotice('Antecedentes', rawAntecedentesSection),
    collectSourceNotice('SIMIT / Multas', rawSimitSection),
    collectSourceNotice('Impuesto vehicular', rawImpuestoSection),
    collectSourceNotice('Fasecolda', rawFasecoldaSection),
    collectSourceNotice('Pico y Placa', rawPicoSection),
    collectSourceNotice('Siniestros', rawSiniestrosSection),
    collectSourceNotice('Licencia de conducción', rawLicenciaSection),
  ].filter((n): n is PlacApiSourceNotice => n !== null);

  return {
    consultedAt: new Date().toISOString(),
    plate: cleanPlate,
    vehicle,
    soat,
    rtm,
    antecedentes,
    traspaso,
    simit,
    impuesto,
    fasecolda,
    picoYPlaca,
    siniestros,
    licencia,
    ...(sourceNotices.length > 0 ? { sourceNotices } : {}),
  };
}

/**
 * Executes a full single-call PlacAPI verification (`POST /api/consulta-full`, 3 credits)
 * passing plate, owner document, and optional location (lat/lng overrides ciudad; omitting both
 * returns all monitored cities). Enforces per-caller rate limiting, daily credit controls,
 * privacy-safe 24h caching (preventing duplicate credit burn), and official error contracts.
 * Keeps PLACAPI_API_KEY and raw docNumber strictly on the server and never logs them.
 */
export async function executePlacApiFullVerification(
  input: PlacApiFullVerifyRequest,
  options?: { callerId?: string; skipVerifikEnrichment?: boolean }
): Promise<PlacApiFullVerifyResponse> {
  const started = Date.now();
  const spec = PLACAPI_OFFICIAL_SERVICES.consulta_full;
  const callerId = options?.callerId?.trim() || 'anonymous';

  const plateCheck = validateColombianPlate(input.plate ?? '');
  if (!plateCheck.valid) {
    return {
      ok: false,
      status: 'invalid_request',
      configured: isPlacApiConfigured(),
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      latencyMs: Date.now() - started,
      plate: plateCheck.normalized,
      maskedDocument: '',
      message: plateCheck.error ?? 'Ingresa una placa colombiana válida (ej. ABC123 o BDQ25I).',
      bundle: null,
    };
  }

  const normalizedDocType =
    normalizePlacApiDocType(input.docType) ??
    (isValidColombianDocumentType(input.docType)
      ? (input.docType === 'PAS' ? 'PA' : input.docType)
      : 'CC');
  const cleanDoc = typeof input.docNumber === 'string'
    ? input.docNumber.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    : '';

  if (cleanDoc.length < 5 || cleanDoc.length > 15) {
    return {
      ok: false,
      status: 'invalid_request',
      configured: isPlacApiConfigured(),
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      latencyMs: Date.now() - started,
      plate: plateCheck.normalized,
      maskedDocument: '',
      message: 'Ingresa el número de documento del propietario (5 a 15 caracteres) requerido por RUNT y Licencia.',
      bundle: null,
    };
  }

  const maskedDocument = `${normalizedDocType} ••••${cleanDoc.slice(-3)}`;
  const apiKey = cleanEnvValue('PLACAPI_API_KEY');
  const endpointUrl = getPlacApiEndpointUrl();

  if (!apiKey || apiKey.startsWith('MY_') || apiKey.startsWith('REPLACE_')) {
    return {
      ok: false,
      status: 'pending_credentials',
      configured: false,
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      latencyMs: Date.now() - started,
      plate: plateCheck.normalized,
      maskedDocument,
      message:
        'Para ejecutar la Verificación Full en vivo, agrega tu llave PLACAPI_API_KEY en Settings -> Secrets (variables de entorno del servidor).',
      bundle: null,
    };
  }

  if (!isSafePlacApiUrl(endpointUrl)) {
    return {
      ok: false,
      status: 'upstream_unavailable',
      configured: false,
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      latencyMs: Date.now() - started,
      plate: plateCheck.normalized,
      maskedDocument,
      message: 'La variable PLACAPI_API_URL no apunta a un destino HTTPS público válido.',
      bundle: null,
    };
  }

  const body: Record<string, string | number | boolean> = {
    placa: plateCheck.normalized,
    docType: normalizedDocType,
    docNumber: cleanDoc,
  };

  const trimmedApellido =
    typeof input.primerApellido === 'string' && input.primerApellido.trim()
      ? input.primerApellido.trim().slice(0, 60)
      : '';
  if (trimmedApellido) {
    body.primerApellido = trimmedApellido;
  }

  // lat/lng takes precedence over ciudad per PlacAPI spec
  const hasValidLatLng =
    typeof input.lat === 'number' &&
    typeof input.lng === 'number' &&
    Number.isFinite(input.lat) &&
    Number.isFinite(input.lng) &&
    input.lat >= -90 &&
    input.lat <= 90 &&
    input.lng >= -180 &&
    input.lng <= 180;

  let locationCacheTag = 'todas';
  if (hasValidLatLng) {
    body.lat = Number(input.lat!.toFixed(6));
    body.lng = Number(input.lng!.toFixed(6));
    locationCacheTag = `gps:${input.lat!.toFixed(2)},${input.lng!.toFixed(2)}`;
  } else if (typeof input.ciudad === 'string' && input.ciudad.trim() && input.ciudad.trim().toLowerCase() !== 'todas') {
    body.ciudad = input.ciudad.trim().slice(0, 60);
    locationCacheTag = `city:${body.ciudad.toLowerCase()}`;
  }

  if (input.refresh === true) {
    body.refresh = true;
  }

  const cacheKey = buildPlacApiCacheKey({
    callerId,
    serviceId: 'consulta_full',
    plate: plateCheck.normalized,
    docType: normalizedDocType,
    docNumber: cleanDoc,
    extra: `${locationCacheTag}|${trimmedApellido.toLowerCase()}`,
  });

  // 1. Check privacy-safe 24h server cache (prevents accidental double credit burn)
  if (!input.refresh) {
    const cached = placApiGuardrails.getCached<PlacApiFullVerifyResponse>(cacheKey);
    if (cached.hit) {
      let resolvedCached = cached.value;
      if (
        !options?.skipVerifikEnrichment &&
        resolvedCached.ok &&
        resolvedCached.bundle &&
        !resolvedCached.bundle.propietarios?.available &&
        isVerifikConfigured()
      ) {
        const verifikRes = await queryVerifikVehicleOwners({
          plate: plateCheck.normalized,
          refresh: false,
          callerId,
        });
        const enrichedBundle = mergeVerifikIntoPlacApiBundle(
          {
            ...resolvedCached.bundle,
            reportId:
              resolvedCached.bundle.reportId ??
              `rep_${plateCheck.normalized}_${Date.now().toString(36)}`,
          },
          verifikRes.block
        );
        resolvedCached = {
          ...resolvedCached,
          bundle: enrichedBundle,
        };
        placApiGuardrails.setCached(cacheKey, resolvedCached, spec.cacheTtlMs, false);
      }

      const creditUsage = placApiGuardrails.buildCreditUsageMeta({
        creditsCost: spec.credits,
        creditsCharged: 0,
        fromCache: true,
        callerId,
        upstreamCode: resolvedCached.creditUsage?.upstreamCode ?? null,
        freeNoResultsLeft: resolvedCached.creditUsage?.freeNoResultsLeft ?? null,
      });
      return {
        ...resolvedCached,
        creditsCharged: 0,
        fromCache: true,
        creditUsage,
        latencyMs: Date.now() - started,
      };
    }
  }

  // 2. Enforce per-caller rolling rate limit
  const rl = placApiGuardrails.checkRateLimit(callerId);
  if (!rl.allowed) {
    const creditUsage = placApiGuardrails.buildCreditUsageMeta({
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      callerId,
      retryAfterSeconds: rl.retryAfterSeconds,
      upstreamCode: 'local_rate_limited',
    });
    return {
      ok: false,
      status: 'rate_limited',
      configured: true,
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      creditUsage,
      latencyMs: Date.now() - started,
      plate: plateCheck.normalized,
      maskedDocument,
      message: `Límite de consultas por minuto alcanzado. Intenta nuevamente en ${rl.retryAfterSeconds} segundos.`,
      bundle: null,
    };
  }

  // 3. Enforce per-caller & global daily credit control
  const budget = placApiGuardrails.checkCreditBudget(callerId, spec.credits);
  if (!budget.allowed) {
    const creditUsage = placApiGuardrails.buildCreditUsageMeta({
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      callerId,
      upstreamCode: 'daily_credit_limit_reached',
    });
    return {
      ok: false,
      status: 'credits_exhausted',
      configured: true,
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      creditUsage,
      latencyMs: Date.now() - started,
      plate: plateCheck.normalized,
      maskedDocument,
      message: budget.reason ?? 'Se alcanzó el tope diario de control de créditos.',
      bundle: null,
    };
  }

  // 4. Coalesce concurrent identical requests (zero duplicate credit burn)
  return placApiGuardrails.runDeduplicated(`full:${cacheKey}`, async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const resp = await fetch(endpointUrl, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(spec.timeoutMs),
        });

        if (resp.ok) {
          const json = (await resp.json()) as unknown;
          const rootObj = asRecord(json);
          if (!rootObj) {
            return {
              ok: false,
              status: 'upstream_unavailable',
              configured: true,
              creditsCost: spec.credits,
              creditsCharged: 0,
              fromCache: false,
              latencyMs: Date.now() - started,
              plate: plateCheck.normalized,
              maskedDocument,
              message: 'PlacAPI devolvió una respuesta con formato inesperado. No se inventan datos.',
              bundle: null,
            };
          }

          const fromUpstreamCache = rootObj.fromCache === true;
          const reportedCost = pickNumber(rootObj, ['cost', 'creditsUsed']);
          const creditsCharged =
            reportedCost !== null
              ? Math.max(0, Math.round(reportedCost))
              : fromUpstreamCache
                ? 0
                : spec.credits;
          placApiGuardrails.recordCreditsCharged(callerId, creditsCharged);

          let bundle: PlacApiFullBundle = {
            ...normalizePlacApiFullBundle(json, plateCheck.normalized, {
              usedGps: hasValidLatLng,
              usedCity: Boolean(!hasValidLatLng && body.ciudad),
            }),
            reportId: `rep_${plateCheck.normalized}_${Date.now().toString(36)}`,
          };

          // Enrich with complementary anonymized ownership, financing & pledges history from Verifik (if configured)
          if (!options?.skipVerifikEnrichment && isVerifikConfigured()) {
            const verifikRes = await queryVerifikVehicleOwners({
              plate: plateCheck.normalized,
              refresh: input.refresh === true,
              callerId,
            });
            bundle = mergeVerifikIntoPlacApiBundle(bundle, verifikRes.block);
          }

          const creditUsage = placApiGuardrails.buildCreditUsageMeta({
            creditsCost: spec.credits,
            creditsCharged,
            fromCache: fromUpstreamCache,
            callerId,
          });
          const okResponse: PlacApiFullVerifyResponse = {
            ok: true,
            status: 'ok',
            configured: true,
            creditsCost: spec.credits,
            creditsCharged,
            fromCache: fromUpstreamCache,
            creditUsage,
            latencyMs: Date.now() - started,
            plate: plateCheck.normalized,
            maskedDocument,
            message: fromUpstreamCache
              ? 'Verificación Full entregada desde caché oficial (sin consumo adicional).'
              : 'Verificación Full completada en vivo.',
            bundle,
          };
          placApiGuardrails.setCached(cacheKey, okResponse, spec.cacheTtlMs, false);
          return okResponse;
        }

        let errBody: unknown = null;
        try {
          errBody = await resp.json();
        } catch {
          errBody = null;
        }
        const parsedErr = parsePlacApiUpstreamError(
          resp.status,
          errBody,
          resp.headers.get('retry-after')
        );

        if (parsedErr.remainingCredits !== null) {
          placApiGuardrails.recordUpstreamBalance(parsedErr.remainingCredits);
        }

        const chargedOnErr =
          parsedErr.category === 'not_found' && parsedErr.charged ? spec.credits : 0;
        if (chargedOnErr > 0) {
          placApiGuardrails.recordCreditsCharged(callerId, chargedOnErr);
        }

        const creditUsage = placApiGuardrails.buildCreditUsageMeta({
          creditsCost: spec.credits,
          creditsCharged: chargedOnErr,
          fromCache: parsedErr.fromCache,
          callerId,
          upstreamCode: parsedErr.code,
          freeNoResultsLeft: parsedErr.freeNoResultsLeft,
          remainingCredits: parsedErr.remainingCredits,
          retryAfterSeconds: parsedErr.retryAfterSeconds,
        });

        const mappedStatus: PlacApiFullVerifyResponse['status'] =
          parsedErr.category === 'invalid_request'
            ? 'invalid_request'
            : parsedErr.category === 'credits_exhausted'
              ? 'credits_exhausted'
              : parsedErr.category === 'not_found'
                ? 'not_found'
                : parsedErr.category === 'rate_limited'
                  ? 'rate_limited'
                  : 'upstream_unavailable';

        if (!parsedErr.retryable || attempt === 1) {
          const failResponse: PlacApiFullVerifyResponse = {
            ok: false,
            status: mappedStatus,
            configured: true,
            creditsCost: spec.credits,
            creditsCharged: chargedOnErr,
            fromCache: parsedErr.fromCache,
            creditUsage,
            latencyMs: Date.now() - started,
            plate: plateCheck.normalized,
            maskedDocument,
            message: parsedErr.message,
            bundle: null,
          };
          if (parsedErr.category === 'not_found') {
            placApiGuardrails.setCached(cacheKey, failResponse, 24 * 60 * 60 * 1000, true);
          }
          return failResponse;
        }
      } catch {
        if (attempt === 1) {
          return {
            ok: false,
            status: 'upstream_unavailable',
            configured: true,
            creditsCost: spec.credits,
            creditsCharged: 0,
            fromCache: false,
            latencyMs: Date.now() - started,
            plate: plateCheck.normalized,
            maskedDocument,
            message: 'Tiempo de espera agotado o error de red consultando PlacAPI. No se descontaron créditos ni se inventan datos.',
            bundle: null,
          };
        }
      }
    }

    return {
      ok: false,
      status: 'upstream_unavailable',
      configured: true,
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      latencyMs: Date.now() - started,
      plate: plateCheck.normalized,
      maskedDocument,
      message: 'PlacAPI no estuvo disponible temporalmente. No se descontaron créditos.',
      bundle: null,
    };
  });
}

// ============================================================================
// MODULAR OFFICIAL PLACAPI SERVICE EXECUTOR (ALL 13 AUTHORIZED CO ENDPOINTS)
// ============================================================================

export interface PlacApiServiceQueryRequest {
  serviceId: Exclude<PlacApiServiceId, 'consulta_full'>;
  plate?: string;
  docType?: string;
  docNumber?: string;
  primerApellido?: string;
  ciudad?: string;
  lat?: number | null;
  lng?: number | null;
  departamento?: string;
  refresh?: boolean;
}

export interface PlacApiServiceQueryResponse {
  ok: boolean;
  serviceId: Exclude<PlacApiServiceId, 'consulta_full'>;
  endpointPath: string;
  status:
    | 'ok'
    | 'pending_credentials'
    | 'invalid_request'
    | 'not_found'
    | 'rate_limited'
    | 'credits_exhausted'
    | 'upstream_unavailable';
  configured: boolean;
  creditsCost: number;
  creditsCharged: number;
  fromCache: boolean;
  creditUsage?: PlacApiCreditUsageMeta;
  latencyMs: number;
  message: string;
  data: unknown | null;
}

function normalizeModularServiceResponse(
  serviceId: Exclude<PlacApiServiceId, 'consulta_full'>,
  rawJson: unknown,
  plate: string,
  options?: { usedGps?: boolean; usedCity?: boolean }
): unknown {
  const root = asRecord(rawJson);
  if (!root) return null;

  switch (serviceId) {
    case 'apto_traspaso': {
      const inner = unwrapSourceRecord(root) ?? root;
      const detalle = asRecord(inner.detalle);
      const bloqueos = asArray(inner.bloqueos)
        .map((b) => (typeof b === 'string' ? b.trim().slice(0, 140) : ''))
        .filter(Boolean);
      return {
        plate: pickString(inner, ['placa', 'plate'], 12) ?? plate,
        aptoTraspaso: pickBoolean(inner, ['aptoTraspaso']),
        estadoVehiculo: pickString(inner, ['estado'], 50) ?? pickString(detalle, ['estadoDelVehiculo'], 50),
        bloqueos,
        tieneGravamenes: pickBoolean(detalle, ['tieneGravamenes']),
        tienePrendas: pickBoolean(detalle, ['tienePrendas']),
        limitaciones: pickNumber(detalle, ['limitaciones']) ?? 0,
        garantias: pickNumber(detalle, ['garantias']) ?? 0,
      };
    }
    case 'consulta_runt': {
      const normalized = normalizePlacApiResponse(rawJson, plate);
      return normalized;
    }
    case 'multas':
    case 'comparendos':
      return parseSimitFull(rawJson, plate);
    case 'impuestos':
      return normalizePlacApiFullBundle({ impuestos: rawJson }, plate).impuesto;
    case 'avaluo':
      return parseFasecoldaFull(rawJson);
    case 'perdida_total':
      return parseSiniestrosFull(rawJson);
    case 'pico_y_placa':
      return parsePicoYPlacaFull(rawJson, options);
    case 'licencia':
      return parseLicenciaFull(rawJson);
    case 'suspension_licencia': {
      const inner = unwrapSourceRecord(root) ?? root;
      return {
        suspendida: pickBoolean(inner, ['suspendida']),
        cancelada: pickBoolean(inner, ['cancelada']),
        fechaDesde: pickDate(inner, ['fechaDesde']),
        fechaHasta: pickDate(inner, ['fechaHasta']),
        organismo: pickString(inner, ['organismo'], 90),
      };
    }
    case 'reporte_hurto': {
      const inner = unwrapSourceRecord(root) ?? root;
      const registros = asArray(inner.registros)
        .map((entry) => {
          const rec = asRecord(entry);
          if (!rec) return null;
          return {
            categoria: pickString(rec, ['categoria'], 40),
            tipoVinculacion: pickString(rec, ['tipoVinculacion'], 80),
            fechaVinculacion: pickDate(rec, ['fechaVinculacion']),
            estadoCaso: pickString(rec, ['estadoCaso'], 40),
            seccional: pickString(rec, ['seccional'], 100),
            delitos: asArray(rec.delitos)
              .map((d) => (typeof d === 'string' ? d.trim().slice(0, 140) : ''))
              .filter(Boolean)
              .slice(0, 5),
          };
        })
        .filter(Boolean)
        .slice(0, 20);
      return {
        plate: pickString(inner, ['placa'], 12) ?? plate,
        reportadoHurto: pickBoolean(inner, ['reportadoHurto']),
        denunciaHurtoActiva: pickBoolean(inner, ['denunciaHurtoActiva']),
        totalRegistros: pickNumber(inner, ['totalRegistros']) ?? registros.length,
        registros,
        cobertura: pickString(inner, ['cobertura'], 320),
      };
    }
    case 'garantias_rgm': {
      const inner = unwrapSourceRecord(root) ?? root;
      const garantias = asArray(inner.garantias)
        .map((entry) => {
          const rec = asRecord(entry);
          if (!rec) return null;
          return {
            folio: pickString(rec, ['folio'], 60),
            acreedores: asArray(rec.acreedores)
              .map((a) => (typeof a === 'string' ? a.trim().slice(0, 120) : ''))
              .filter(Boolean)
              .slice(0, 10),
            fechaInscripcion: pickString(rec, ['fechaInscripcion'], 48),
            ultimaOperacion: pickString(rec, ['ultimaOperacion'], 120),
          };
        })
        .filter(Boolean)
        .slice(0, 20);
      return {
        plate: pickString(inner, ['placa'], 12) ?? plate,
        tienePrenda: pickBoolean(inner, ['tienePrenda']) ?? garantias.length > 0,
        garantias,
      };
    }
    default:
      return null;
  }
}

/**
 * Executes any single official Colombian PlacApi service endpoint (`POST /api/<service>`)
 * validated strictly against OpenAPI 3.1, enforcing rate limits, daily credit caps,
 * hashed TTL cache, in-flight deduplication, and zero simulated data.
 */
export async function executePlacApiServiceQuery(
  input: PlacApiServiceQueryRequest,
  options?: { callerId?: string }
): Promise<PlacApiServiceQueryResponse> {
  const started = Date.now();
  const spec = PLACAPI_OFFICIAL_SERVICES[input.serviceId];
  const callerId = options?.callerId?.trim() || 'anonymous';

  let cleanPlate = '';
  if (spec.requiresPlate || (typeof input.plate === 'string' && input.plate.trim())) {
    const check = validateColombianPlate(input.plate ?? '');
    if (!check.valid) {
      return {
        ok: false,
        serviceId: input.serviceId,
        endpointPath: spec.path,
        status: 'invalid_request',
        configured: isPlacApiConfigured(),
        creditsCost: spec.credits,
        creditsCharged: 0,
        fromCache: false,
        latencyMs: Date.now() - started,
        message: check.error ?? 'Placa colombiana inválida.',
        data: null,
      };
    }
    cleanPlate = check.normalized;
  }

  let normalizedDocType: string | null = null;
  let cleanDoc = '';
  if (spec.requiresDocument || (spec.optionalDocument && input.docNumber?.trim())) {
    normalizedDocType = normalizePlacApiDocType(input.docType ?? 'CC');
    cleanDoc = typeof input.docNumber === 'string'
      ? input.docNumber.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
      : '';
    if (!normalizedDocType || cleanDoc.length < 5 || cleanDoc.length > 15) {
      return {
        ok: false,
        serviceId: input.serviceId,
        endpointPath: spec.path,
        status: 'invalid_request',
        configured: isPlacApiConfigured(),
        creditsCost: spec.credits,
        creditsCharged: 0,
        fromCache: false,
        latencyMs: Date.now() - started,
        message: 'Ingresa un tipo y número de documento válido (5 a 15 caracteres).',
        data: null,
      };
    }
  }

  const apiKey = cleanEnvValue('PLACAPI_API_KEY');
  const baseEndpoint = getPlacApiEndpointUrl();
  const targetUrl = resolvePlacApiServiceUrl(baseEndpoint, input.serviceId);

  if (!apiKey || apiKey.startsWith('MY_') || apiKey.startsWith('REPLACE_')) {
    return {
      ok: false,
      serviceId: input.serviceId,
      endpointPath: spec.path,
      status: 'pending_credentials',
      configured: false,
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      latencyMs: Date.now() - started,
      message: 'Agrega PLACAPI_API_KEY en Settings -> Secrets para ejecutar consultas en vivo.',
      data: null,
    };
  }

  if (!isSafePlacApiUrl(targetUrl)) {
    return {
      ok: false,
      serviceId: input.serviceId,
      endpointPath: spec.path,
      status: 'upstream_unavailable',
      configured: false,
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      latencyMs: Date.now() - started,
      message: 'Destino HTTPS de PlacAPI no válido.',
      data: null,
    };
  }

  const body: Record<string, string | number | boolean> = {};
  if (cleanPlate) body.placa = cleanPlate;
  if (normalizedDocType && cleanDoc) {
    body.docType = normalizedDocType;
    body.docNumber = cleanDoc;
  }
  if (input.serviceId === 'licencia' && typeof input.primerApellido === 'string' && input.primerApellido.trim()) {
    body.primerApellido = input.primerApellido.trim().slice(0, 60);
  }
  if (input.serviceId === 'impuestos' && typeof input.departamento === 'string' && input.departamento.trim()) {
    body.departamento = input.departamento.trim().slice(0, 60);
  }

  const hasValidLatLng =
    input.serviceId === 'pico_y_placa' &&
    typeof input.lat === 'number' &&
    typeof input.lng === 'number' &&
    Number.isFinite(input.lat) &&
    Number.isFinite(input.lng) &&
    input.lat >= -90 &&
    input.lat <= 90 &&
    input.lng >= -180 &&
    input.lng <= 180;

  let extraTag = '';
  if (input.serviceId === 'pico_y_placa') {
    if (hasValidLatLng) {
      body.lat = Number(input.lat!.toFixed(6));
      body.lng = Number(input.lng!.toFixed(6));
      extraTag = `gps:${input.lat!.toFixed(2)},${input.lng!.toFixed(2)}`;
    } else if (typeof input.ciudad === 'string' && input.ciudad.trim() && input.ciudad.trim().toLowerCase() !== 'todas') {
      body.ciudad = input.ciudad.trim().slice(0, 60);
      extraTag = `city:${body.ciudad.toLowerCase()}`;
    }
  } else if (body.primerApellido) {
    extraTag = String(body.primerApellido).toLowerCase();
  } else if (body.departamento) {
    extraTag = String(body.departamento).toLowerCase();
  }

  if (input.refresh === true && input.serviceId !== 'pico_y_placa') {
    body.refresh = true;
  }

  const cacheKey = buildPlacApiCacheKey({
    callerId,
    serviceId: input.serviceId,
    plate: cleanPlate,
    docType: normalizedDocType ?? '',
    docNumber: cleanDoc,
    extra: extraTag,
  });

  if (!input.refresh) {
    const cached = placApiGuardrails.getCached<PlacApiServiceQueryResponse>(cacheKey);
    if (cached.hit) {
      return {
        ...cached.value,
        creditsCharged: 0,
        fromCache: true,
        creditUsage: placApiGuardrails.buildCreditUsageMeta({
          creditsCost: spec.credits,
          creditsCharged: 0,
          fromCache: true,
          callerId,
        }),
        latencyMs: Date.now() - started,
      };
    }
  }

  const rl = placApiGuardrails.checkRateLimit(callerId);
  if (!rl.allowed) {
    return {
      ok: false,
      serviceId: input.serviceId,
      endpointPath: spec.path,
      status: 'rate_limited',
      configured: true,
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      creditUsage: placApiGuardrails.buildCreditUsageMeta({
        creditsCost: spec.credits,
        creditsCharged: 0,
        fromCache: false,
        callerId,
        retryAfterSeconds: rl.retryAfterSeconds,
      }),
      latencyMs: Date.now() - started,
      message: `Límite de consultas por minuto alcanzado. Intenta nuevamente en ${rl.retryAfterSeconds} segundos.`,
      data: null,
    };
  }

  const budget = placApiGuardrails.checkCreditBudget(callerId, spec.credits);
  if (!budget.allowed) {
    return {
      ok: false,
      serviceId: input.serviceId,
      endpointPath: spec.path,
      status: 'credits_exhausted',
      configured: true,
      creditsCost: spec.credits,
      creditsCharged: 0,
      fromCache: false,
      creditUsage: placApiGuardrails.buildCreditUsageMeta({
        creditsCost: spec.credits,
        creditsCharged: 0,
        fromCache: false,
        callerId,
      }),
      latencyMs: Date.now() - started,
      message: budget.reason ?? 'Tope diario de control de créditos alcanzado.',
      data: null,
    };
  }

  return placApiGuardrails.runDeduplicated(`svc:${cacheKey}`, async () => {
    try {
      const resp = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(spec.timeoutMs),
      });

      if (resp.ok) {
        const json = (await resp.json()) as unknown;
        const rootObj = asRecord(json);
        if (!rootObj) {
          return {
            ok: false,
            serviceId: input.serviceId,
            endpointPath: spec.path,
            status: 'upstream_unavailable',
            configured: true,
            creditsCost: spec.credits,
            creditsCharged: 0,
            fromCache: false,
            latencyMs: Date.now() - started,
            message: 'PlacAPI devolvió una respuesta inválida.',
            data: null,
          };
        }

        const fromUpstreamCache = rootObj.fromCache === true;
        const reportedCost = pickNumber(rootObj, ['cost', 'creditsUsed']);
        const creditsCharged =
          reportedCost !== null
            ? Math.max(0, Math.round(reportedCost))
            : fromUpstreamCache
              ? 0
              : spec.credits;
        placApiGuardrails.recordCreditsCharged(callerId, creditsCharged);

        const normalizedData = normalizeModularServiceResponse(input.serviceId, json, cleanPlate, {
          usedGps: hasValidLatLng,
          usedCity: Boolean(!hasValidLatLng && body.ciudad),
        });
        const okRes: PlacApiServiceQueryResponse = {
          ok: true,
          serviceId: input.serviceId,
          endpointPath: spec.path,
          status: 'ok',
          configured: true,
          creditsCost: spec.credits,
          creditsCharged,
          fromCache: fromUpstreamCache,
          creditUsage: placApiGuardrails.buildCreditUsageMeta({
            creditsCost: spec.credits,
            creditsCharged,
            fromCache: fromUpstreamCache,
            callerId,
          }),
          latencyMs: Date.now() - started,
          message: `${spec.label} consultado correctamente.`,
          data: normalizedData,
        };
        placApiGuardrails.setCached(cacheKey, okRes, spec.cacheTtlMs, false);
        return okRes;
      }

      let errBody: unknown = null;
      try {
        errBody = await resp.json();
      } catch {
        errBody = null;
      }
      const parsedErr = parsePlacApiUpstreamError(
        resp.status,
        errBody,
        resp.headers.get('retry-after')
      );
      if (parsedErr.remainingCredits !== null) {
        placApiGuardrails.recordUpstreamBalance(parsedErr.remainingCredits);
      }
      const charged = parsedErr.category === 'not_found' && parsedErr.charged ? spec.credits : 0;
      if (charged > 0) {
        placApiGuardrails.recordCreditsCharged(callerId, charged);
      }

      const failRes: PlacApiServiceQueryResponse = {
        ok: false,
        serviceId: input.serviceId,
        endpointPath: spec.path,
        status:
          parsedErr.category === 'invalid_request'
            ? 'invalid_request'
            : parsedErr.category === 'credits_exhausted'
              ? 'credits_exhausted'
              : parsedErr.category === 'not_found'
                ? 'not_found'
                : parsedErr.category === 'rate_limited'
                  ? 'rate_limited'
                  : 'upstream_unavailable',
        configured: true,
        creditsCost: spec.credits,
        creditsCharged: charged,
        fromCache: parsedErr.fromCache,
        creditUsage: placApiGuardrails.buildCreditUsageMeta({
          creditsCost: spec.credits,
          creditsCharged: charged,
          fromCache: parsedErr.fromCache,
          callerId,
          upstreamCode: parsedErr.code,
          freeNoResultsLeft: parsedErr.freeNoResultsLeft,
          remainingCredits: parsedErr.remainingCredits,
          retryAfterSeconds: parsedErr.retryAfterSeconds,
        }),
        latencyMs: Date.now() - started,
        message: parsedErr.message,
        data: null,
      };
      if (parsedErr.category === 'not_found') {
        placApiGuardrails.setCached(cacheKey, failRes, 24 * 60 * 60 * 1000, true);
      }
      return failRes;
    } catch {
      return {
        ok: false,
        serviceId: input.serviceId,
        endpointPath: spec.path,
        status: 'upstream_unavailable',
        configured: true,
        creditsCost: spec.credits,
        creditsCharged: 0,
        fromCache: false,
        latencyMs: Date.now() - started,
        message: 'Tiempo de espera agotado o error de red consultando PlacAPI. No se descontaron créditos.',
        data: null,
      };
    }
  });
}


