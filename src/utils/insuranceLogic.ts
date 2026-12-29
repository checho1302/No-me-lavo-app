import {
  evaluateDocumentStatus,
  formatShortDisplayDate,
  generateLocalId,
  parseLocalDateOnly,
  type VehicleType,
} from './vehicleLogic.ts';
import type { TrafficLightTone } from './garageLogic.ts';

export type AuthorizedInsurerId =
  | 'sura'
  | 'bolivar'
  | 'mundial'
  | 'axa_colpatria'
  | 'estado'
  | 'allianz';

export interface InsuranceProviderInfo {
  id: AuthorizedInsurerId;
  name: string;
  shortName: string;
  regulatedBy: string;
  supportsSoat: boolean;
  supportsTodoRiesgo: boolean;
  officialPortalUrl: string;
  officialSoatUrl: string;
  integrationStatus: 'configured' | 'pending_credentials';
  integrationNote: string;
}

export const COLOMBIA_INSURERS_CATALOG: InsuranceProviderInfo[] = [
  {
    id: 'sura',
    name: 'Seguros Generales Suramericana S.A. (SURA)',
    shortName: 'Seguros SURA',
    regulatedBy: 'Superintendencia Financiera de Colombia',
    supportsSoat: true,
    supportsTodoRiesgo: true,
    officialPortalUrl: 'https://www.segurossura.com.co/',
    officialSoatUrl: 'https://www.suraenlinea.com/soat/sura/seguro-obligatorio',
    integrationStatus: 'pending_credentials',
    integrationNote: 'Integración API pendiente de convenio comercial y credenciales autorizadas.',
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
    integrationStatus: 'pending_credentials',
    integrationNote: 'Integración API pendiente de convenio comercial y credenciales autorizadas.',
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
    integrationStatus: 'pending_credentials',
    integrationNote: 'Integración API pendiente de convenio comercial y credenciales autorizadas.',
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
    integrationStatus: 'pending_credentials',
    integrationNote: 'Integración API pendiente de convenio comercial y credenciales autorizadas.',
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
    integrationStatus: 'pending_credentials',
    integrationNote: 'Integración API pendiente de convenio comercial y credenciales autorizadas.',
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
    integrationStatus: 'pending_credentials',
    integrationNote: 'Integración API pendiente de convenio comercial y credenciales autorizadas.',
  },
];

export const RUNT_OFFICIAL_CONSULTATION_URL =
  'https://www.runt.gov.co/consultaCiudadana/#/consultaVehiculo';

export type InsurancePolicyKind = 'soat' | 'todo_riesgo' | 'rc_extracontractual';

export interface SoatPolicyRecord {
  status: 'pending_query' | 'verified';
  policyNumber: string;
  insurer: string;
  issueDate: string | null; // YYYY-MM-DD (Fecha de expedición)
  expiryDate: string | null; // YYYY-MM-DD (Fecha de vencimiento)
  lastConsultedAt: string | null; // YYYY-MM-DD
  sourceLabel: string;
  documentId: string | null; // Reference to IndexedDB vault document
}

export interface TodoRiesgoPolicyRecord {
  id: string;
  insurer: string;
  policyNumber: string;
  coverageType: 'todo_riesgo' | 'perdida_total' | 'rc_extracontractual';
  issueDate: string | null; // YYYY-MM-DD
  expiryDate: string | null; // YYYY-MM-DD
  alertDaysBefore: number;
  deductibleNote: string;
  assistancePhone: string;
  documentId: string | null;
}

export interface InsuranceHistoryEntry {
  id: string;
  kind: InsurancePolicyKind;
  insurer: string;
  policyNumber: string;
  issueDate: string | null;
  expiryDate: string | null;
  recordedAt: string; // YYYY-MM-DD
  sourceLabel: string;
  documentId: string | null;
  notes?: string;
}

export type PurchaseOrderStatus =
  | 'redirected_to_provider'
  | 'pending_provider_validation'
  | 'policy_verified'
  | 'cancelled';

export interface InsurancePurchaseOrder {
  id: string;
  plate: string;
  product: 'soat' | 'todo_riesgo';
  providerId: AuthorizedInsurerId;
  providerName: string;
  createdAt: string; // ISO date or YYYY-MM-DD
  updatedAt: string;
  status: PurchaseOrderStatus;
  channel: 'external_official_portal' | 'authorized_api';
  externalReference: string;
  notes: string;
}

export interface StoredDocumentMeta {
  id: string;
  plate: string;
  kind: 'soat_pdf' | 'todo_riesgo_pdf' | 'tarjeta_propiedad' | 'otro';
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
  sha256Hex: string;
  uploadedAt: string; // ISO string
  label: string;
}

export interface AlertRuleConfig {
  enabled: boolean;
  daysBefore: number[]; // e.g., [30, 15, 7, 1]
}

export interface VehicleInsuranceState {
  plate: string;
  soat: SoatPolicyRecord;
  alertConfig: AlertRuleConfig;
  todoRiesgoPolicies: TodoRiesgoPolicyRecord[];
  history: InsuranceHistoryEntry[];
  orders: InsurancePurchaseOrder[];
  documentsMeta: StoredDocumentMeta[];
}

export interface InsuranceStoreState {
  version: 1;
  byPlate: Record<string, VehicleInsuranceState>;
}

export interface SoatValiditySummary {
  tone: TrafficLightTone;
  statusLabel: string;
  daysRemaining: number | null;
  validityProgressPct: number | null;
  issueDateFormatted: string;
  expiryDateFormatted: string;
  isPendingQuery: boolean;
  triggeredAlert: {
    severity: 'warning' | 'urgent';
    title: string;
    message: string;
  } | null;
}

export interface TriggeredInsuranceAlert {
  id: string;
  plate: string;
  kind: 'soat' | 'todo_riesgo';
  tone: TrafficLightTone;
  title: string;
  message: string;
  daysRemaining: number;
}

export const INSURANCE_STORAGE_KEY = 'nomelavo_insurance_module_v1';
export const MAX_VAULT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_VAULT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function createDefaultVehicleInsuranceState(plate: string): VehicleInsuranceState {
  const cleanPlate = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return {
    plate: cleanPlate,
    soat: {
      status: 'pending_query',
      policyNumber: '',
      insurer: '',
      issueDate: null,
      expiryDate: null,
      lastConsultedAt: null,
      sourceLabel: 'Pendiente de consulta en RUNT',
      documentId: null,
    },
    alertConfig: {
      enabled: true,
      daysBefore: [30, 15, 7, 1],
    },
    todoRiesgoPolicies: [],
    history: [],
    orders: [],
    documentsMeta: [],
  };
}

export function evaluateSoatValidity(
  soat: SoatPolicyRecord,
  alertConfig: AlertRuleConfig,
  now: Date = new Date()
): SoatValiditySummary {
  const issueDateFormatted = soat.issueDate
    ? formatShortDisplayDate(soat.issueDate)
    : 'Pendiente de consulta';
  const expiryDateFormatted = soat.expiryDate
    ? formatShortDisplayDate(soat.expiryDate)
    : 'Pendiente de consulta';

  if (!soat.expiryDate) {
    return {
      tone: 'yellow',
      statusLabel: 'Pendiente de consulta',
      daysRemaining: null,
      validityProgressPct: null,
      issueDateFormatted,
      expiryDateFormatted,
      isPendingQuery: true,
      triggeredAlert: null,
    };
  }

  const maxThreshold =
    alertConfig.enabled && alertConfig.daysBefore.length > 0
      ? Math.max(...alertConfig.daysBefore)
      : 30;
  const docEval = evaluateDocumentStatus(soat.expiryDate, now, maxThreshold);

  let validityProgressPct: number | null = null;
  if (soat.issueDate && soat.expiryDate) {
    const start = parseLocalDateOnly(soat.issueDate);
    const end = parseLocalDateOnly(soat.expiryDate);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (start && end && end.getTime() > start.getTime()) {
      const totalMs = end.getTime() - start.getTime();
      const elapsedMs = Math.max(0, today.getTime() - start.getTime());
      validityProgressPct = Math.max(0, Math.min(100, Math.round((elapsedMs / totalMs) * 100)));
    }
  }

  const tone: TrafficLightTone =
    docEval.status === 'valid'
      ? 'green'
      : docEval.status === 'expired'
        ? 'red'
        : 'yellow';

  let triggeredAlert: SoatValiditySummary['triggeredAlert'] = null;
  if (alertConfig.enabled && docEval.daysRemaining !== null) {
    if (docEval.daysRemaining < 0) {
      triggeredAlert = {
        severity: 'urgent',
        title: 'SOAT vencido — No circules sin póliza vigente',
        message: `Tu SOAT venció hace ${Math.abs(docEval.daysRemaining)} ${
          Math.abs(docEval.daysRemaining) === 1 ? 'día' : 'días'
        }. Renueva únicamente en aseguradoras autorizadas.`,
      };
    } else if (docEval.daysRemaining <= maxThreshold) {
      triggeredAlert = {
        severity: docEval.daysRemaining <= 7 ? 'urgent' : 'warning',
        title:
          docEval.daysRemaining === 0
            ? 'Tu SOAT vence hoy'
            : `Alerta de vencimiento: faltan ${docEval.daysRemaining} ${
                docEval.daysRemaining === 1 ? 'día' : 'días'
              }`,
        message: `El SOAT vence el ${expiryDateFormatted}. Puedes renovar con hasta 30 días de anticipación sin perder días de vigencia.`,
      };
    }
  }

  return {
    tone,
    statusLabel: docEval.label,
    daysRemaining: docEval.daysRemaining,
    validityProgressPct,
    issueDateFormatted,
    expiryDateFormatted,
    isPendingQuery: false,
    triggeredAlert,
  };
}

export function evaluateAllVehicleInsuranceAlerts(
  state: VehicleInsuranceState,
  now: Date = new Date()
): TriggeredInsuranceAlert[] {
  const alerts: TriggeredInsuranceAlert[] = [];
  const soatEval = evaluateSoatValidity(state.soat, state.alertConfig, now);

  if (soatEval.triggeredAlert && soatEval.daysRemaining !== null) {
    alerts.push({
      id: `alert-soat-${state.plate}`,
      plate: state.plate,
      kind: 'soat',
      tone: soatEval.tone,
      title: soatEval.triggeredAlert.title,
      message: soatEval.triggeredAlert.message,
      daysRemaining: soatEval.daysRemaining,
    });
  }

  for (const policy of state.todoRiesgoPolicies) {
    if (!policy.expiryDate) continue;
    const windowDays = Math.max(1, policy.alertDaysBefore || 30);
    const evalDoc = evaluateDocumentStatus(policy.expiryDate, now, windowDays);
    if (
      (evalDoc.status === 'expired' || evalDoc.status === 'expiring_soon') &&
      evalDoc.daysRemaining !== null
    ) {
      alerts.push({
        id: `alert-tr-${policy.id}`,
        plate: state.plate,
        kind: 'todo_riesgo',
        tone: evalDoc.status === 'expired' ? 'red' : 'yellow',
        title:
          evalDoc.status === 'expired'
            ? `Seguro Todo Riesgo vencido (${policy.insurer || 'Póliza'})`
            : `Renovación Todo Riesgo próxima (${evalDoc.label})`,
        message: `Póliza ${policy.policyNumber || 'sin número'} con ${
          policy.insurer || 'aseguradora'
        } vence el ${formatShortDisplayDate(policy.expiryDate)}.`,
        daysRemaining: evalDoc.daysRemaining,
      });
    }
  }

  return alerts.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

/**
 * Validates uploaded document bytes against declared MIME type to prevent disguised
 * HTML/SVG/script uploads into the document vault.
 */
export function validateDocumentSignature(
  bytes: Uint8Array,
  declaredMime: string,
  sizeBytes: number
): { valid: boolean; error?: string } {
  if (!ALLOWED_VAULT_MIME_TYPES.has(declaredMime)) {
    return {
      valid: false,
      error: 'Solo se permiten archivos PDF, JPG, PNG o WebP.',
    };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, error: 'El archivo está vacío.' };
  }
  if (sizeBytes > MAX_VAULT_FILE_BYTES) {
    return { valid: false, error: 'El archivo supera el límite seguro de 5 MB.' };
  }
  if (bytes.length < 4) {
    return { valid: false, error: 'El archivo es inválido o está corrupto.' };
  }

  if (declaredMime === 'application/pdf') {
    // %PDF-
    const isPdf =
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46;
    if (!isPdf) {
      return { valid: false, error: 'El archivo no tiene una firma PDF válida.' };
    }
    return { valid: true };
  }

  if (declaredMime === 'image/png') {
    // 89 50 4E 47
    const isPng =
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47;
    if (!isPng) {
      return { valid: false, error: 'El archivo no tiene una firma PNG válida.' };
    }
    return { valid: true };
  }

  if (declaredMime === 'image/jpeg') {
    // FF D8 FF
    const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (!isJpg) {
      return { valid: false, error: 'El archivo no tiene una firma JPEG válida.' };
    }
    return { valid: true };
  }

  if (declaredMime === 'image/webp') {
    // RIFF....WEBP
    const isWebp =
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;
    if (!isWebp) {
      return { valid: false, error: 'El archivo no tiene una firma WebP válida.' };
    }
    return { valid: true };
  }

  return { valid: false, error: 'Formato de documento no soportado.' };
}

export function sanitizeDownloadFilename(rawName: string): string {
  const cleaned = rawName
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 80);
  return cleaned || 'poliza_vehiculo.pdf';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function classifySoatCategoryClient(
  vehicleType: VehicleType,
  displacementCc: number | null
): string {
  const cc = displacementCc ?? 0;
  if (vehicleType === 'moto') {
    if (cc > 0 && cc < 100) return 'Motocicleta < 100 cc (rango diferencial Superfinanciera)';
    if (cc >= 100 && cc <= 200) return 'Motocicleta 100 – 200 cc (rango diferencial Superfinanciera)';
    if (cc > 200) return 'Motocicleta > 200 cc';
    return 'Motocicleta (cilindraje pendiente)';
  }
  if (cc > 2500) return 'Automóvil particular > 2.500 cc';
  if (cc >= 1500) return 'Automóvil particular 1.500 – 2.500 cc';
  if (cc > 0) return 'Automóvil particular < 1.500 cc';
  return 'Automóvil particular (cilindraje pendiente)';
}

export function createManualOrderTracker(input: {
  plate: string;
  product: 'soat' | 'todo_riesgo';
  providerId: AuthorizedInsurerId;
  providerName: string;
  externalReference?: string;
  notes?: string;
}): InsurancePurchaseOrder {
  const nowIso = new Date().toISOString().slice(0, 10);
  return {
    id: generateLocalId('ord'),
    plate: input.plate.toUpperCase().replace(/[^A-Z0-9]/g, ''),
    product: input.product,
    providerId: input.providerId,
    providerName: input.providerName,
    createdAt: nowIso,
    updatedAt: nowIso,
    status: 'redirected_to_provider',
    channel: 'external_official_portal',
    externalReference: (input.externalReference ?? '').trim(),
    notes:
      (input.notes ?? '').trim() ||
      'Trámite iniciado en el portal oficial de la aseguradora (seguimiento manual).',
  };
}

export function getPurchaseStatusMeta(status: PurchaseOrderStatus): {
  label: string;
  tone: TrafficLightTone;
} {
  switch (status) {
    case 'policy_verified':
      return { label: 'Póliza emitida y verificada', tone: 'green' };
    case 'pending_provider_validation':
      return { label: 'Pago en validación RUNT', tone: 'yellow' };
    case 'cancelled':
      return { label: 'Cancelada / No completada', tone: 'red' };
    default:
      return { label: 'Redirigido a portal oficial', tone: 'yellow' };
  }
}

export function loadInsuranceStore(): InsuranceStoreState {
  try {
    const raw = localStorage.getItem(INSURANCE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<InsuranceStoreState>;
      if (parsed && typeof parsed === 'object' && parsed.byPlate && typeof parsed.byPlate === 'object') {
        return { version: 1, byPlate: parsed.byPlate };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return { version: 1, byPlate: {} };
}

export function saveInsuranceStore(store: InsuranceStoreState): void {
  try {
    localStorage.setItem(INSURANCE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function getVehicleInsuranceState(
  store: InsuranceStoreState,
  plate: string,
  syncGarageSoat?: { expiryDate: string | null; insurer: string }
): VehicleInsuranceState {
  const cleanPlate = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const existing = store.byPlate[cleanPlate];
  const base = existing ?? createDefaultVehicleInsuranceState(cleanPlate);

  if (
    syncGarageSoat &&
    !base.soat.expiryDate &&
    syncGarageSoat.expiryDate
  ) {
    return {
      ...base,
      soat: {
        ...base.soat,
        status: 'verified',
        expiryDate: syncGarageSoat.expiryDate,
        insurer: base.soat.insurer || syncGarageSoat.insurer,
        sourceLabel: 'Sincronizado desde Mi Garaje',
      },
    };
  }
  return base;
}

export function updateVehicleInsuranceState(
  store: InsuranceStoreState,
  plate: string,
  nextState: VehicleInsuranceState
): InsuranceStoreState {
  const cleanPlate = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return {
    version: 1,
    byPlate: {
      ...store.byPlate,
      [cleanPlate]: {
        ...nextState,
        plate: cleanPlate,
      },
    },
  };
}
