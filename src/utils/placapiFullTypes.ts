import type { ColombianDocumentType } from './vehicleLookupLogic.ts';

import type { UnifiedVehicleIntelligence } from './vehicleIntelligenceTypes.ts';

export interface PlacApiVehicleSignals {
  regrabados: boolean | string | null;
  repotenciado: boolean | string | null;
  importado: boolean | string | null;
  vehiculoEnsenanza: boolean | string | null;
  antiguoClasico: boolean | string | null;
  seguridadEstado: boolean | string | null;
}

export interface PlacApiTarjetaOperacion {
  numero: string | null;
  empresa: string | null;
  modalidad: string | null;
  radioAccion: string | null;
  fechaExpedicion: string | null;
  fechaVencimiento: string | null;
  estado: string | null;
}

export interface PlacApiPolizaRcAmparo {
  nombre: string;
  valorAsegurado: number | null;
  deducible: string | null;
}

export interface PlacApiPolizaRcItem {
  numeroPoliza: string | null;
  tipo: string | null;
  aseguradora: string | null;
  fechaInicio: string | null;
  fechaVencimiento: string | null;
  estado: string | null;
  amparos: PlacApiPolizaRcAmparo[];
}

export interface PlacApiTramiteItem {
  tipo: string;
  fecha: string | null;
  organismo: string | null;
  estado: string | null;
  detalle: string | null;
}

export interface PlacApiNormalizacion {
  tieneDeficiencia: boolean;
  estado: string | null;
  descripcion: string | null;
  fecha: string | null;
}

export interface PlacApiVehicleBlock {
  plate: string;
  marca: string | null;
  linea: string | null;
  modelo: string | null;
  color: string | null;
  claseVehiculo: string | null;
  tipoVehiculoDetectado: 'moto' | 'carro' | 'carga' | 'publico' | null;
  tipoServicio: string | null;
  carroceria: string | null;
  cilindraje: number | null;
  combustible: string | null;
  estadoVehiculo: string | null;
  fechaMatricula: string | null;
  organismoTransito: string | null;
  numeroLicenciaTransito: string | null;
  maskedNumeroSerie: string | null;
  maskedNumeroMotor: string | null;
  maskedNumeroChasis: string | null;
  maskedVin: string | null;
  capacidadCargaKg: number | null;
  pesoBrutoKg: number | null;
  ejes: number | null;
  llantas: number | null;
  pasajeros: number | null;
  puertas: number | null;
  signals: PlacApiVehicleSignals;
  tarjetaOperacion: PlacApiTarjetaOperacion | null;
  polizasRc: PlacApiPolizaRcItem[];
  tramites: PlacApiTramiteItem[];
  normalizacion: PlacApiNormalizacion | null;
}

export interface PlacApiSoatItem {
  numeroPoliza: string | null;
  aseguradora: string | null;
  fechaExpedicion: string | null;
  fechaInicio: string | null;
  fechaVencimiento: string | null;
  estado: string | null;
  tarifaTipo: string | null;
}

export interface PlacApiSoatBlock {
  vigente: PlacApiSoatItem | null;
  historico: PlacApiSoatItem[];
  diasParaVencer?: number | null;
}

export interface PlacApiRtmItem {
  numeroCertificado: string | null;
  cda: string | null;
  fechaExpedicion: string | null;
  fechaVencimiento: string | null;
  estado: string | null;
  vigente: boolean | null;
}

export interface PlacApiRtmBlock {
  vigente: PlacApiRtmItem | null;
  historico: PlacApiRtmItem[];
  exento?: boolean | null;
  fechaPrimeraRevision?: string | null;
  diasParaVencer?: number | null;
}

export interface PlacApiEmbargoItem {
  tipo: string;
  entidad: string | null;
  documento: string | null; // Número de oficio de la limitación
  fecha: string | null;
  estado: string | null;
  detalle: string | null;
}

export interface PlacApiAntecedentesBlock {
  tieneLimitaciones: boolean;
  embargos: PlacApiEmbargoItem[];
  prendas: string[];
  reportesHurto: string | null;
  resumen: string | null;
  historicoPropietarios?: number | null;
}

export interface PlacApiTraspasoBlock {
  aptoTraspaso: boolean | null;
  estadoVehiculo: string | null;
  historicoPropietarios: number | null;
  traspasosCount: number;
  traspasos: PlacApiTramiteItem[];
  bloqueos: string[];
  tienePrendas: boolean | null;
  tieneGravamenes: boolean | null;
}

export interface PlacApiAcuerdoPagoItem {
  numeroAcuerdo: string | null;
  secretaria: string | null;
  estado: string | null;
  valorTotal: number | null;
  saldoPendiente: number | null;
  cuotasPendientes: number | null;
  proximaCuota: string | null;
}

export interface PlacApiSimitComparendoItem {
  numero: string;
  placa: string | null;
  tipo: 'comparendo' | 'fotomulta' | 'multa';
  fecha: string | null;
  secretaria: string | null;
  departamento: string | null;
  estadoCartera: string | null;
  estado: string | null;
  codigoInfraccion: string | null;
  descripcion: string;
  valorOriginal: number;
  intereses: number;
  valorPagar: number;
  asociadaDocumento: boolean;
  asociadaPlaca: boolean;
}

export interface PlacApiSimitBlock {
  status: string | null;
  totalDeuda: number;
  comparendos: PlacApiSimitComparendoItem[];
  acuerdosPago: PlacApiAcuerdoPagoItem[];
}

export interface PlacApiImpuestoAnioItem {
  anio: number;
  valor: number | null;
  pagado: boolean | null;
}

export interface PlacApiImpuestoBlock {
  estado: string | null;
  alDia: boolean | null;
  departamento: string | null;
  vigenciasPendientes: number[];
  valorPendiente: number | null;
  baseGravable: number | null;
  fechaLimite: string | null;
  fechaDescuento: string | null;
  anios?: PlacApiImpuestoAnioItem[];
  portalUrl?: string | null;
}

export interface PlacApiFichaTecnicaField {
  key: string;
  label: string;
  value: string;
}

export interface PlacApiFasecoldaBlock {
  codigo: string | null;
  valorComercial: number | null;
  referencia: string | null;
  origen: string | null;
  vigencia: string | null;
  fichaTecnica: PlacApiFichaTecnicaField[];
  rangoMercado?: {
    min: number | null;
    max: number | null;
  } | null;
}

export interface PlacApiPicoYPlacaCityItem {
  ciudad: string;
  aplicaHoy: boolean | null;
  puedeCircularHoy: boolean | null;
  horario: string | null;
  digitoPlaca: string | null;
  detalle: string | null;
}

export interface PlacApiPicoYPlacaBlock {
  ubicacion: {
    ciudad: string | null;
    departamento: string | null;
    origen: 'gps' | 'ciudad' | 'todas';
  } | null;
  digitoPlaca: string | null;
  tipoVehiculo: string | null;
  aplicaHoy: boolean | null;
  puedeCircularHoy: boolean | null;
  horario: string | null;
  detalle: string | null;
  ciudades: PlacApiPicoYPlacaCityItem[];
}

export interface PlacApiSiniestroReclamacion {
  fecha: string | null;
  tipo: string | null;
  aseguradora: string | null;
  amparo: string | null;
  valorIndemnizado: number | null;
  perdidaTotal: boolean;
  descripcion: string | null;
}

export interface PlacApiSiniestrosBlock {
  available: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  perdidaTotal: boolean | null;
  totalReclamaciones: number;
  reclamaciones: PlacApiSiniestroReclamacion[];
  disclaimer: string;
}

export interface PlacApiLicenciaCategoria {
  categoria: string;
  fechaExpedicion: string | null;
  fechaVencimiento: string | null;
  estado: string | null;
}

export interface PlacApiLicenciaBlock {
  encontrada: boolean;
  estado: string | null;
  organismoTransito: string | null;
  fechaExpedicion: string | null;
  fechaVencimiento: string | null;
  restricciones: string | null;
  categorias: PlacApiLicenciaCategoria[];
  errorCode?: string | null;
  errorMessage?: string | null;
}

export interface PlacApiSourceNotice {
  source: string;
  status: string;
  errorCode: string | null;
  message: string;
}

export type VerifikOwnerCategory = 'persona_natural' | 'persona_juridica' | 'no_especificado';

export interface VerifikOwnershipDuration {
  years: number | null;
  months: number | null;
  days: number | null;
  totalDays: number | null;
  label: string | null;
}

/**
 * Privacy-safe, anonymized vehicle ownership tenure entry sourced from Verifik RUNT Owners.
 * Third-party personal names and identification numbers are NEVER stored or transmitted.
 */
export interface VerifikAnonymizedOwnerEntry {
  order: number;
  label: string;
  ownerCategory: VerifikOwnerCategory;
  isCurrent: boolean;
  acquisitionDate: string | null;
  endDate: string | null;
  duration: VerifikOwnershipDuration | null;
  financingType: string | null;
  financialEntity: string | null;
  financingMonths: number | null;
  pledgeStatus: string | null;
  pledgeActive: boolean | null;
}

export interface VerifikFinancingEntry {
  ownerOrder: number;
  financingType: string | null;
  financialEntity: string | null;
  financingMonths: number | null;
  startDate: string | null;
  endDate: string | null;
}

export interface VerifikPledgeEntry {
  ownerOrder: number;
  status: string;
  active: boolean | null;
  financialEntity: string | null;
  financingType: string | null;
  startDate: string | null;
  endDate: string | null;
}

export interface VerifikOwnershipHistoryBlock {
  available: boolean;
  provider: 'verifik';
  status:
    | 'ok'
    | 'pending_credentials'
    | 'not_found'
    | 'rate_limited'
    | 'credits_exhausted'
    | 'upstream_unavailable';
  consultedAt: string;
  ownersCount: number | null;
  ownershipChangesCount: number | null;
  ownersHistory: VerifikAnonymizedOwnerEntry[];
  financingHistory: VerifikFinancingEntry[];
  pledgesHistory: VerifikPledgeEntry[];
  hasActivePledge: boolean | null;
  privacyProtected: true;
  privacyNotice: string;
  providerCertifiedAt: string | null;
  providerRequestId: string | null;
  errorMessage?: string | null;
}

export interface PlacApiFullBundle {
  reportId?: string;
  consultedAt: string;
  plate: string;
  vehicle: PlacApiVehicleBlock;
  soat: PlacApiSoatBlock;
  rtm: PlacApiRtmBlock;
  antecedentes: PlacApiAntecedentesBlock;
  traspaso?: PlacApiTraspasoBlock;
  propietarios?: VerifikOwnershipHistoryBlock | null;
  simit: PlacApiSimitBlock;
  impuesto: PlacApiImpuestoBlock;
  fasecolda: PlacApiFasecoldaBlock;
  picoYPlaca: PlacApiPicoYPlacaBlock;
  siniestros: PlacApiSiniestrosBlock;
  licencia: PlacApiLicenciaBlock;
  sourceNotices?: PlacApiSourceNotice[];
  intelligence?: UnifiedVehicleIntelligence | null;
}

export type PlacApiServiceId =
  | 'consulta_full'
  | 'consulta_runt'
  | 'apto_traspaso'
  | 'multas'
  | 'comparendos'
  | 'impuestos'
  | 'avaluo'
  | 'perdida_total'
  | 'reporte_hurto'
  | 'garantias_rgm'
  | 'pico_y_placa'
  | 'licencia'
  | 'suspension_licencia';

export interface PlacApiCreditUsageMeta {
  creditsCost: number;
  creditsCharged: number;
  fromCache: boolean;
  upstreamCode?: string | null;
  freeNoResultsLeft?: number | null;
  remainingCredits?: number | null;
  dailyCreditsUsed?: number;
  dailyCreditsLimit?: number;
  retryAfterSeconds?: number | null;
}

export interface PlacApiFullVerifyRequest {
  plate: string;
  docType: ColombianDocumentType;
  docNumber: string;
  primerApellido?: string;
  ciudad?: string;
  lat?: number | null;
  lng?: number | null;
  refresh?: boolean;
}

export interface PlacApiFullVerifyResponse {
  ok: boolean;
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
  creditsCharged?: number;
  fromCache?: boolean;
  creditUsage?: PlacApiCreditUsageMeta;
  latencyMs: number;
  plate: string;
  maskedDocument: string;
  message: string;
  bundle: PlacApiFullBundle | null;
  intelligence?: UnifiedVehicleIntelligence | null;
}

export function formatCopCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return 'No reportado';
  return `$${Math.round(amount).toLocaleString('es-CO')} COP`;
}

export function formatFichaFieldLabel(rawKey: string): string {
  const spaced = rawKey
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
  if (!spaced) return rawKey;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

export function summarizeFullBundleAlerts(bundle: PlacApiFullBundle): {
  criticalCount: number;
  warningCount: number;
  highlights: string[];
} {
  let criticalCount = 0;
  let warningCount = 0;
  const highlights: string[] = [];

  if (bundle.siniestros.available && bundle.siniestros.perdidaTotal === true) {
    criticalCount += 1;
    highlights.push('Registra pérdida total en aseguradoras');
  }
  if (bundle.antecedentes.tieneLimitaciones || bundle.antecedentes.embargos.length > 0) {
    criticalCount += 1;
    highlights.push(`${bundle.antecedentes.embargos.length || 1} limitación(es) o embargo(s) en RUNT`);
  } else if (bundle.propietarios?.available && bundle.propietarios.hasActivePledge === true) {
    warningCount += 1;
    highlights.push('Registra prenda o financiación vigente (Verifik)');
  }
  if (bundle.simit.totalDeuda > 0 || bundle.simit.comparendos.length > 0) {
    warningCount += 1;
    highlights.push(`${bundle.simit.comparendos.length} comparendo(s) en SIMIT`);
  }
  if (bundle.vehicle.normalizacion?.tieneDeficiencia) {
    warningCount += 1;
    highlights.push('Registro con alerta de normalización de matrícula');
  }
  if (bundle.impuesto.alDia === false || bundle.impuesto.vigenciasPendientes.length > 0) {
    warningCount += 1;
    highlights.push('Vigencia(s) de impuesto pendiente(s)');
  }

  return { criticalCount, warningCount, highlights };
}

