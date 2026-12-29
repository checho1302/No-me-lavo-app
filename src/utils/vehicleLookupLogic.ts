import type { ColombianCityCode } from './garageLogic.ts';
import { validateColombianPlate } from './garageLogic.ts';
import type { VehiclePowertrain } from './picoYPlacaLogic.ts';
import { evaluateDocumentStatus, getTodayIsoDate } from './vehicleLogic.ts';

export type ColombianDocumentType = 'CC' | 'CE' | 'NIT' | 'TI' | 'PPT' | 'PAS';

export type IntegralVehicleCategory =
  | 'carro'
  | 'camioneta'
  | 'moto'
  | 'electrico'
  | 'hibrido'
  | 'comercial';

export type DashboardIndicatorTone = 'green' | 'yellow' | 'red' | 'gray';

export type SoatClassification =
  | 'vigente'
  | 'proximo_a_vencer'
  | 'vencido'
  | 'no_disponible'
  | 'pendiente_verificacion';

export type AdapterStatus =
  | 'operational'
  | 'configured'
  | 'pending_credentials'
  | 'official_portal_only'
  | 'upstream_unavailable';

export const REMINDER_LEAD_DAYS = [30, 15, 7, 3, 1] as const;
export type ReminderLeadDay = (typeof REMINDER_LEAD_DAYS)[number];

export const LEY_1581_CONSENT_VERSION = 'CO-LEY-1581-2012-v1';

export interface DocumentTypeOption {
  code: ColombianDocumentType;
  label: string;
  shortLabel: string;
  hint: string;
}

export const COLOMBIAN_DOCUMENT_TYPES: DocumentTypeOption[] = [
  { code: 'CC', label: 'Cédula de Ciudadanía', shortLabel: 'C.C.', hint: '6 a 10 dígitos numéricos' },
  { code: 'CE', label: 'Cédula de Extranjería', shortLabel: 'C.E.', hint: '5 a 12 caracteres alfanuméricos' },
  { code: 'NIT', label: 'NIT (Persona Jurídica)', shortLabel: 'NIT', hint: '9 a 10 dígitos sin guion' },
  { code: 'TI', label: 'Tarjeta de Identidad', shortLabel: 'T.I.', hint: '6 a 11 dígitos numéricos' },
  { code: 'PPT', label: 'Permiso por Protección Temporal', shortLabel: 'PPT', hint: '6 a 12 caracteres alfanuméricos' },
  { code: 'PAS', label: 'Pasaporte', shortLabel: 'Pasaporte', hint: '6 a 15 caracteres alfanuméricos' },
];

export interface VehicleCategoryOption {
  id: IntegralVehicleCategory;
  label: string;
  vehicleType: 'carro' | 'moto';
  powertrain: VehiclePowertrain;
  serviceType: 'particular' | 'publico';
}

export const INTEGRAL_VEHICLE_CATEGORIES: VehicleCategoryOption[] = [
  { id: 'carro', label: 'Automóvil particular', vehicleType: 'carro', powertrain: 'combustion', serviceType: 'particular' },
  { id: 'camioneta', label: 'Camioneta / Campero', vehicleType: 'carro', powertrain: 'combustion', serviceType: 'particular' },
  { id: 'moto', label: 'Motocicleta', vehicleType: 'moto', powertrain: 'combustion', serviceType: 'particular' },
  { id: 'electrico', label: 'Vehículo eléctrico', vehicleType: 'carro', powertrain: 'electrico', serviceType: 'particular' },
  { id: 'hibrido', label: 'Vehículo híbrido', vehicleType: 'carro', powertrain: 'hibrido', serviceType: 'particular' },
  { id: 'comercial', label: 'Vehículo comercial / público', vehicleType: 'carro', powertrain: 'combustion', serviceType: 'publico' },
];

export interface TaxJurisdictionInfo {
  cityCode: ColombianCityCode;
  departmentName: string;
  authorityName: string;
  officialTaxPortalUrl: string;
  liquidationUrl: string;
  minTransporteBaseUrl: string;
  calendarNote: string;
  discountPolicyNote: string;
}

export const COLOMBIA_TAX_JURISDICTIONS: Record<ColombianCityCode, TaxJurisdictionInfo> = {
  bogota: {
    cityCode: 'bogota',
    departmentName: 'Bogotá D.C.',
    authorityName: 'Secretaría Distrital de Hacienda de Bogotá (SDH)',
    officialTaxPortalUrl: 'https://www.haciendabogota.gov.co/',
    liquidationUrl: 'https://oficinavirtual.shd.gov.co/OficinaVirtual/login.html',
    minTransporteBaseUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
    calendarNote: 'Calendario tributario distrital anual publicado por la SDH. Verifica la fecha límite de pronto pago y pago oportuno en la Oficina Virtual.',
    discountPolicyNote: 'Tradicionalmente aplica descuento por pronto pago (10%) según resolución vigente de la SDH; motocicletas <= 125 cc pagan únicamente derechos de semaforización.',
  },
  medellin: {
    cityCode: 'medellin',
    departmentName: 'Antioquia',
    authorityName: 'Gobernación de Antioquia · Impuesto Vehicular',
    officialTaxPortalUrl: 'https://www.vehiculosantioquia.com/',
    liquidationUrl: 'https://www.vehiculosantioquia.com/',
    minTransporteBaseUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
    calendarNote: 'Calendario tributario departamental fijado por la Secretaría de Hacienda de Antioquia.',
    discountPolicyNote: 'Consulta los porcentajes de descuento por pronto pago vigentes para vehículos a combustión, híbridos y eléctricos matriculados en Antioquia.',
  },
  cali: {
    cityCode: 'cali',
    departmentName: 'Valle del Cauca',
    authorityName: 'Gobernación del Valle del Cauca · Impuesto Automotor',
    officialTaxPortalUrl: 'https://www.vehiculosvalle.com.co/',
    liquidationUrl: 'https://www.vehiculosvalle.com.co/',
    minTransporteBaseUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
    calendarNote: 'Vencimientos escalonados por rango de placa según resolución anual de la Gobernación del Valle.',
    discountPolicyNote: 'Verifica fechas límite por rango de placa y posibles descuentos por pronto pago o matrícula eléctrica en el portal oficial.',
  },
  barranquilla: {
    cityCode: 'barranquilla',
    departmentName: 'Atlántico',
    authorityName: 'Gobernación del Atlántico · Secretaría de Hacienda',
    officialTaxPortalUrl: 'https://www.atlantico.gov.co/',
    liquidationUrl: 'https://www.atlantico.gov.co/index.php/impuesto-vehicular',
    minTransporteBaseUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
    calendarNote: 'Calendario tributario departamental del Atlántico para la vigencia actual.',
    discountPolicyNote: 'Consulta el estatuto tributario del Atlántico para pronto pago y alivios vigentes.',
  },
  bucaramanga: {
    cityCode: 'bucaramanga',
    departmentName: 'Santander',
    authorityName: 'Gobernación de Santander · Impuesto Vehicular',
    officialTaxPortalUrl: 'https://www.santander.gov.co/',
    liquidationUrl: 'https://www.santander.gov.co/',
    minTransporteBaseUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
    calendarNote: 'Vencimientos definidos por último dígito de placa según la Secretaría de Hacienda de Santander.',
    discountPolicyNote: 'Verifica fechas con descuento y liquidación en línea directamente en la Gobernación de Santander.',
  },
  cartagena: {
    cityCode: 'cartagena',
    departmentName: 'Bolívar',
    authorityName: 'Gobernación de Bolívar · Secretaría de Hacienda',
    officialTaxPortalUrl: 'https://www.bolivar.gov.co/',
    liquidationUrl: 'https://www.bolivar.gov.co/',
    minTransporteBaseUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
    calendarNote: 'Calendario departamental de impuesto sobre vehículos automotores de Bolívar.',
    discountPolicyNote: 'Consulta descuentos por pronto pago vigentes en el portal oficial de la Gobernación de Bolívar.',
  },
  pereira: {
    cityCode: 'pereira',
    departmentName: 'Risaralda',
    authorityName: 'Gobernación de Risaralda · Impuesto Vehicular',
    officialTaxPortalUrl: 'https://www.risaralda.gov.co/',
    liquidationUrl: 'https://www.risaralda.gov.co/',
    minTransporteBaseUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
    calendarNote: 'Calendario tributario departamental de Risaralda.',
    discountPolicyNote: 'Verifica fechas de pago oportuno y descuento en el portal de la Gobernación de Risaralda.',
  },
  manizales: {
    cityCode: 'manizales',
    departmentName: 'Caldas',
    authorityName: 'Gobernación de Caldas · Impuesto Vehicular',
    officialTaxPortalUrl: 'https://caldas.gov.co/',
    liquidationUrl: 'https://vehiculos.caldas.gov.co/',
    minTransporteBaseUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
    calendarNote: 'Calendario tributario departamental de Caldas.',
    discountPolicyNote: 'Consulta descuentos vigentes y liquidación oficial en la Gobernación de Caldas.',
  },
  otra: {
    cityCode: 'otra',
    departmentName: 'Otro departamento de Colombia',
    authorityName: 'Secretaría de Hacienda Departamental correspondiente',
    officialTaxPortalUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
    liquidationUrl: 'https://www.runt.gov.co/consultaCiudadana/',
    minTransporteBaseUrl: 'https://web.mintransporte.gov.co/Sibga/Home/Index',
    calendarNote: 'En Colombia el impuesto vehicular es administrado por cada departamento o por Bogotá D.C. según el organismo de matrícula.',
    discountPolicyNote: 'Consulta la base gravable oficial en SIBGA (Ministerio de Transporte) y liquida en la Secretaría de Hacienda de tu departamento.',
  },
};

export interface DocumentValidationResult {
  valid: boolean;
  normalized: string;
  masked: string;
  error?: string;
}

const VALID_DOC_TYPE_SET = new Set<ColombianDocumentType>(['CC', 'CE', 'NIT', 'TI', 'PPT', 'PAS']);

export function isValidColombianDocumentType(val: unknown): val is ColombianDocumentType {
  return typeof val === 'string' && VALID_DOC_TYPE_SET.has(val.toUpperCase() as ColombianDocumentType);
}

/**
 * Validates Colombian owner identification document numbers by type
 * and returns a masked representation suitable for UI and Ley 1581 logs.
 */
export function validateColombianDocument(
  docType: ColombianDocumentType,
  rawNumber: string
): DocumentValidationResult {
  const cleaned = rawNumber.trim().toUpperCase().replace(/[\s.\-]/g, '');
  if (!cleaned) {
    return {
      valid: false,
      normalized: '',
      masked: '',
      error: 'Ingresa el número de documento del propietario.',
    };
  }

  if (docType === 'CC') {
    if (!/^\d{6,10}$/.test(cleaned)) {
      return {
        valid: false,
        normalized: cleaned,
        masked: maskDocumentNumber(docType, cleaned),
        error: 'La Cédula de Ciudadanía (CC) debe tener entre 6 y 10 dígitos numéricos.',
      };
    }
  } else if (docType === 'TI') {
    if (!/^\d{6,11}$/.test(cleaned)) {
      return {
        valid: false,
        normalized: cleaned,
        masked: maskDocumentNumber(docType, cleaned),
        error: 'La Tarjeta de Identidad (TI) debe tener entre 6 y 11 dígitos numéricos.',
      };
    }
  } else if (docType === 'NIT') {
    if (!/^\d{9,10}$/.test(cleaned)) {
      return {
        valid: false,
        normalized: cleaned,
        masked: maskDocumentNumber(docType, cleaned),
        error: 'El NIT debe tener 9 o 10 dígitos numéricos (sin guion).',
      };
    }
  } else if (docType === 'CE' || docType === 'PPT') {
    if (!/^[A-Z0-9]{5,12}$/.test(cleaned)) {
      return {
        valid: false,
        normalized: cleaned,
        masked: maskDocumentNumber(docType, cleaned),
        error: `El documento ${docType} debe tener entre 5 y 12 caracteres alfanuméricos.`,
      };
    }
  } else if (docType === 'PAS') {
    if (!/^[A-Z0-9]{6,15}$/.test(cleaned)) {
      return {
        valid: false,
        normalized: cleaned,
        masked: maskDocumentNumber(docType, cleaned),
        error: 'El Pasaporte debe tener entre 6 y 15 caracteres alfanuméricos.',
      };
    }
  }

  return {
    valid: true,
    normalized: cleaned,
    masked: maskDocumentNumber(docType, cleaned),
  };
}

export function maskDocumentNumber(docType: ColombianDocumentType, rawNumber: string): string {
  const clean = rawNumber.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length <= 3) return `${docType} ••••`;
  const visible = clean.slice(-3);
  return `${docType} ••••${visible}`;
}

export function maskSensitiveVehicleIdentifier(raw: string | null | undefined, visibleTail = 4): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean) return null;
  if (clean.length <= visibleTail) return '••••';
  return `${'•'.repeat(Math.min(12, clean.length - visibleTail))}${clean.slice(-visibleTail)}`;
}

export function maskPlateForAudit(plate: string): string {
  const clean = plate.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length < 5) return '•••••';
  return `${clean.slice(0, 3)}••${clean.slice(-1)}`;
}

export interface LookupFormInput {
  plate: string;
  documentType: ColombianDocumentType;
  documentNumber: string;
  vehicleCategory: IntegralVehicleCategory;
  cityCode: ColombianCityCode;
  dataTreatmentAuthorized: boolean;
  ownerQueryAuthorized: boolean;
}

export interface LookupFormValidation {
  valid: boolean;
  errors: Partial<Record<keyof LookupFormInput, string>>;
  normalizedPlate: string;
  formattedPlate: string;
  detectedType: 'carro' | 'moto' | null;
  maskedDocument: string;
}

export function validateIntegralLookupInput(input: LookupFormInput): LookupFormValidation {
  const errors: Partial<Record<keyof LookupFormInput, string>> = {};
  const categoryDef =
    INTEGRAL_VEHICLE_CATEGORIES.find((c) => c.id === input.vehicleCategory) ??
    INTEGRAL_VEHICLE_CATEGORIES[0];

  const plateCheck = validateColombianPlate(input.plate, categoryDef.vehicleType);
  if (!plateCheck.valid) {
    errors.plate = plateCheck.error ?? 'Placa colombiana inválida.';
  } else if (input.vehicleCategory === 'moto' && /^[A-Z]{3}\d{3}$/.test(plateCheck.normalized)) {
    errors.plate = 'Las placas de motocicleta en Colombia usan formato ABC12D (3 letras, 2 números, 1 letra) o ABC12.';
  } else if (
    input.vehicleCategory !== 'moto' &&
    (/^[A-Z]{3}\d{2}[A-Z]$/.test(plateCheck.normalized) || /^[A-Z]{3}\d{2}$/.test(plateCheck.normalized))
  ) {
    errors.plate = 'Esta placa corresponde a motocicleta. Selecciona la categoría Motocicleta.';
  }

  const docCheck = validateColombianDocument(input.documentType, input.documentNumber);
  if (!docCheck.valid) {
    errors.documentNumber = docCheck.error ?? 'Número de documento inválido.';
  }

  if (!input.dataTreatmentAuthorized) {
    errors.dataTreatmentAuthorized =
      'Debes autorizar el tratamiento de datos personales conforme a la Ley 1581 de 2012.';
  }

  if (!input.ownerQueryAuthorized) {
    errors.ownerQueryAuthorized =
      'Debes confirmar que eres el propietario o cuentas con autorización del titular para consultar el vehículo.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedPlate: plateCheck.normalized,
    formattedPlate: plateCheck.formatted,
    detectedType: plateCheck.detectedType,
    maskedDocument: docCheck.masked,
  };
}

/**
 * Classifies SOAT into the 5 exact required states and maps to the 4-color indicator system.
 */
export function classifySoatState(input: {
  expiryDate: string | null;
  verifiedByOfficialSource: boolean;
  sourceUnavailable?: boolean;
  now?: Date;
}): {
  classification: SoatClassification;
  label: string;
  tone: DashboardIndicatorTone;
  daysRemaining: number | null;
} {
  if (input.sourceUnavailable && !input.expiryDate) {
    return {
      classification: 'no_disponible',
      label: 'No disponible',
      tone: 'gray',
      daysRemaining: null,
    };
  }
  if (!input.expiryDate) {
    return {
      classification: 'pendiente_verificacion',
      label: 'Pendiente de verificación',
      tone: 'gray',
      daysRemaining: null,
    };
  }

  const docEval = evaluateDocumentStatus(input.expiryDate, input.now ?? new Date(), 30);
  if (docEval.status === 'expired') {
    return {
      classification: 'vencido',
      label: 'Vencido',
      tone: 'red',
      daysRemaining: docEval.daysRemaining,
    };
  }
  if (docEval.status === 'expiring_soon') {
    return {
      classification: 'proximo_a_vencer',
      label: 'Próximo a vencer',
      tone: 'yellow',
      daysRemaining: docEval.daysRemaining,
    };
  }
  if (docEval.status === 'valid') {
    return {
      classification: 'vigente',
      label: input.verifiedByOfficialSource ? 'Vigente' : 'Vigente (registrado)',
      tone: 'green',
      daysRemaining: docEval.daysRemaining,
    };
  }

  return {
    classification: 'pendiente_verificacion',
    label: 'Pendiente de verificación',
    tone: 'gray',
    daysRemaining: null,
  };
}

export interface ScheduledReminderEvent {
  dedupeKey: string;
  category:
    | 'soat_expiry'
    | 'rtm_expiry'
    | 'new_fines'
    | 'fines_discount'
    | 'pico_y_placa'
    | 'vehicle_taxes'
    | 'document_change';
  leadDays: ReminderLeadDay | 0;
  dueDate: string;
  title: string;
  body: string;
  severity: DashboardIndicatorTone;
}

/**
 * Computes exact automatic reminders at 30, 15, 7, 3, and 1 day(s) before expiry/due date,
 * plus expired alert (0 days), with deterministic deduplication keys.
 */
export function buildDueLeadDayReminders(input: {
  vehicleId: string;
  plate: string;
  category: 'soat_expiry' | 'rtm_expiry' | 'vehicle_taxes' | 'fines_discount';
  obligationLabel: string;
  dueDate: string | null;
  enabledLeadDays?: readonly number[];
  now?: Date;
}): ScheduledReminderEvent[] {
  if (!input.dueDate) return [];
  const now = input.now ?? new Date();
  const evalDoc = evaluateDocumentStatus(input.dueDate, now, 30);
  if (evalDoc.daysRemaining === null) return [];

  const allowedDays = input.enabledLeadDays?.length ? input.enabledLeadDays : REMINDER_LEAD_DAYS;
  const events: ScheduledReminderEvent[] = [];

  if (evalDoc.daysRemaining < 0) {
    const overdueDays = Math.abs(evalDoc.daysRemaining);
    events.push({
      dedupeKey: `${input.vehicleId}:${input.category}:${input.dueDate}:expired`,
      category: input.category,
      leadDays: 0,
      dueDate: input.dueDate,
      title: `${input.obligationLabel} vencido · ${input.plate}`,
      body: `Tu ${input.obligationLabel} venció hace ${overdueDays} ${overdueDays === 1 ? 'día' : 'días'} (${input.dueDate}). Gestiona la renovación de inmediato.`,
      severity: 'red',
    });
    return events;
  }

  for (const lead of REMINDER_LEAD_DAYS) {
    if (!allowedDays.includes(lead)) continue;
    // Trigger when remaining days hit the reminder window (exact threshold or passed window inside next smaller threshold)
    const lowerBound =
      lead === 30 ? 16 : lead === 15 ? 8 : lead === 7 ? 4 : lead === 3 ? 2 : 0;
    if (evalDoc.daysRemaining <= lead && evalDoc.daysRemaining >= lowerBound) {
      events.push({
        dedupeKey: `${input.vehicleId}:${input.category}:${input.dueDate}:${lead}d`,
        category: input.category,
        leadDays: lead,
        dueDate: input.dueDate,
        title: `Recordatorio ${lead}d · ${input.obligationLabel} (${input.plate})`,
        body:
          evalDoc.daysRemaining === 0
            ? `Tu ${input.obligationLabel} vence hoy (${input.dueDate}).`
            : `Faltan ${evalDoc.daysRemaining} ${evalDoc.daysRemaining === 1 ? 'día' : 'días'} para el vencimiento de ${input.obligationLabel} (${input.dueDate}).`,
        severity: lead <= 3 ? 'red' : 'yellow',
      });
    }
  }

  return events;
}

/**
 * Generates full planned reminder schedule dates (30, 15, 7, 3, 1 days before expiry)
 * for display on SOAT, RTM, Taxes, and Fine Discount dashboards.
 */
export function buildPlannedReminderSchedule(
  dueDate: string | null,
  leadDays: readonly ReminderLeadDay[] = REMINDER_LEAD_DAYS,
  todayIso: string = getTodayIsoDate()
): Array<{
  leadDays: ReminderLeadDay;
  scheduledDate: string;
  status: 'past' | 'today' | 'upcoming';
}> {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return [];
  const [y, m, d] = dueDate.split('-').map(Number);
  const dueUtc = Date.UTC(y, m - 1, d);
  if (!Number.isFinite(dueUtc)) return [];

  return leadDays.map((lead) => {
    const target = new Date(dueUtc - lead * 86_400_000);
    const iso = `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(target.getUTCDate()).padStart(2, '0')}`;
    const status = iso < todayIso ? 'past' : iso === todayIso ? 'today' : 'upcoming';
    return { leadDays: lead, scheduledDate: iso, status };
  });
}

// --- Shared Normalized Integral Vehicle Dossier DTOs ---

export interface ProviderAdapterReport {
  id:
    | 'runt'
    | 'simit'
    | 'secretarias_movilidad'
    | 'secretarias_hacienda'
    | 'aseguradoras'
    | 'fasecolda'
    | 'historial_vehicular'
    | 'pico_y_placa'
    | 'avaluos_comerciales';
  name: string;
  category: string;
  status: AdapterStatus;
  operational: boolean;
  sourceUrl: string;
  lastCheckedAt: string;
  latencyMs: number;
  message: string;
  commercialRequirement: string;
  technicalRequirement: string;
}

export interface RuntVehicleData {
  status: AdapterStatus;
  tone: DashboardIndicatorTone;
  sourceName: string;
  sourceUrl: string;
  lastUpdatedAt: string;
  plate: string;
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
  technicalSummaryNote: string;
}

export interface SoatDossier {
  status: AdapterStatus;
  classification: SoatClassification;
  classificationLabel: string;
  tone: DashboardIndicatorTone;
  sourceName: string;
  sourceUrl: string;
  lastUpdatedAt: string;
  policyNumber: string | null;
  insurerName: string | null;
  issueDate: string | null;
  validFrom: string | null;
  expiryDate: string | null;
  daysRemaining: number | null;
  renewalStatus: string;
  tariffCategoryLabel: string;
  tariffNote: string;
  history: Array<{
    policyNumber: string;
    insurerName: string;
    validFrom: string;
    expiryDate: string;
    source: string;
  }>;
  reminderSchedule: Array<{
    leadDays: ReminderLeadDay;
    scheduledDate: string;
    status: 'past' | 'today' | 'upcoming';
  }>;
  authorizedInsurers: Array<{
    id: string;
    shortName: string;
    officialSoatUrl: string;
    integrationStatus: 'configured' | 'pending_credentials';
  }>;
}

export interface TecnomecanicaDossier {
  status: AdapterStatus;
  tone: DashboardIndicatorTone;
  statusLabel: string;
  sourceName: string;
  sourceUrl: string;
  lastUpdatedAt: string;
  certificateNumber: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  cdaName: string | null;
  daysRemaining: number | null;
  nextMandatoryDate: string | null;
  history: Array<{
    certificateNumber: string;
    cdaName: string;
    issueDate: string;
    expiryDate: string;
    result: string;
  }>;
  reminderSchedule: Array<{
    leadDays: ReminderLeadDay;
    scheduledDate: string;
    status: 'past' | 'today' | 'upcoming';
  }>;
  cdaDirectoryUrl: string;
  availableCdaCount: number;
}

export interface FineDossierItem {
  id: string;
  infractionNumber: string;
  kind: 'comparendo' | 'fotomulta' | 'multa';
  scope: 'vehicle' | 'owner_person';
  date: string;
  transitAuthority: string;
  description: string;
  originalAmountCop: number;
  interestCop: number;
  pendingAmountCop: number;
  status: 'pendiente' | 'acuerdo_pago' | 'en_impugnacion' | 'pagado';
  applicableDiscountPct: number | null;
  discountDeadline: string | null;
  paymentAgreement: string | null;
  officialPaymentUrl: string;
}

export interface FinesDossier {
  status: AdapterStatus;
  tone: DashboardIndicatorTone;
  statusLabel: string;
  sourceName: string;
  sourceUrl: string;
  localAuthorityName: string;
  localAuthorityUrl: string;
  lastUpdatedAt: string;
  attributionPolicyNote: string;
  vehicleFines: FineDossierItem[];
  ownerPersonFines: FineDossierItem[];
  vehiclePendingTotalCop: number;
  ownerPendingTotalCop: number;
  paymentAgreementsCount: number;
}

export interface TaxesDossier {
  status: AdapterStatus;
  tone: DashboardIndicatorTone;
  statusLabel: string;
  sourceName: string;
  sourceUrl: string;
  liquidationUrl: string;
  minTransporteBaseUrl: string;
  lastUpdatedAt: string;
  registrationDepartment: string;
  commercialAppraisalCop: number | null;
  taxableBaseCop: number | null;
  pendingYears: number[];
  pendingAmountCop: number | null;
  interestCop: number | null;
  activeDiscountsNote: string;
  discountDeadline: string | null;
  paymentDeadline: string | null;
  calendarNote: string;
  jurisdictionDisclaimer: string;
}

export interface HistorySectionItem {
  id: string;
  label: string;
  tier: 'free' | 'paid';
  status: AdapterStatus;
  summary: string;
  sourceName: string;
  sourceUrl: string;
}

export interface VehicleHistoryDossier {
  status: AdapterStatus;
  tone: DashboardIndicatorTone;
  statusLabel: string;
  sourceName: string;
  sourceUrl: string;
  lastUpdatedAt: string;
  noAbsenceGuaranteeDisclaimer: string;
  freeTierItems: HistorySectionItem[];
  paidTierItems: HistorySectionItem[];
  recordedMileageKm: number | null;
  commercialAppraisalSource: string;
}

export interface RestrictionsDossier {
  status: 'operational';
  tone: DashboardIndicatorTone;
  sourceName: string;
  sourceUrl: string;
  lastUpdatedAt: string;
  cityCode: ColombianCityCode;
  cityLabel: string;
  canCirculateToday: boolean;
  todayStatusLabel: string;
  todayDetail: string;
  todaySchedule: string;
  canCirculateTomorrow: boolean;
  tomorrowStatusLabel: string;
  tomorrowDetail: string;
  nextRestrictionDate: string | null;
  nextRestrictionSummary: string;
  regionalSummary: string;
  exemptionsSummary: string;
  specialRestrictionsSummary: string;
  preRestrictionAlertNote: string;
}

export interface VehicleUpdateHistoryEntry {
  id: string;
  timestamp: string;
  source: string;
  summary: string;
  changesDetected: string[];
}

export interface IntegralVehicleDossier {
  id: string;
  plate: string;
  formattedPlate: string;
  vehicleCategory: IntegralVehicleCategory;
  vehicleType: 'carro' | 'moto';
  powertrain: VehiclePowertrain;
  serviceType: 'particular' | 'publico';
  cityCode: ColombianCityCode;
  maskedOwnerDoc: string;
  documentType: ColombianDocumentType;
  consentReceipt: {
    version: string;
    acceptedAt: string;
    retentionDays: number;
    rawDocumentStored: false;
  };
  lastUpdatedAt: string;
  overallTone: DashboardIndicatorTone;
  overallHeadline: string;
  overallSubline: string;
  runt: RuntVehicleData;
  soat: SoatDossier;
  tecnomecanica: TecnomecanicaDossier;
  fines: FinesDossier;
  taxes: TaxesDossier;
  history: VehicleHistoryDossier;
  restrictions: RestrictionsDossier;
  recommendedServices: Array<{
    id: string;
    title: string;
    reason: string;
    priority: DashboardIndicatorTone;
    actionType: 'soat' | 'rtm_cda' | 'fines' | 'taxes' | 'pico_y_placa' | 'history' | 'maintenance';
    url?: string;
  }>;
  providers: ProviderAdapterReport[];
  updateHistory: VehicleUpdateHistoryEntry[];
  monitoringEnabled: boolean;
  reminderLeadDays: ReminderLeadDay[];
}

export function getTaxJurisdiction(cityCode: ColombianCityCode): TaxJurisdictionInfo {
  return COLOMBIA_TAX_JURISDICTIONS[cityCode] ?? COLOMBIA_TAX_JURISDICTIONS.otra;
}
