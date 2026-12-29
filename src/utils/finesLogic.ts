import {
  evaluateDocumentStatus,
  formatCop,
  formatShortDisplayDate,
  generateLocalId,
  getTodayIsoDate,
  parseLocalDateOnly,
} from './vehicleLogic.ts';
import type {
  ColombianCityCode,
  FineRecord,
  FinesObligation,
  TrafficLightTone,
} from './garageLogic.ts';

export type InfractionKind = 'comparendo' | 'fotomulta' | 'multa_ejecutoriada';

export type DetailedFineStatus =
  | 'pendiente'
  | 'en_impugnacion'
  | 'acuerdo_pago'
  | 'curso_realizado'
  | 'pagado'
  | 'anulado';

export interface DetailedFineItem {
  id: string;
  kind: InfractionKind;
  comparendoNumber: string;
  infractionCode: string; // e.g., C29, C02, D02 (user-entered from SIMIT)
  infractionDate: string; // YYYY-MM-DD (fecha de imposición)
  notificationDate: string | null; // YYYY-MM-DD (clave para fotomultas)
  cityCode: ColombianCityCode;
  location: string; // Lugar de la infracción
  description: string; // Descripción oficial del comparendo
  authorityName: string; // Secretaría de Movilidad / Policía de Tránsito
  originalAmountCop: number; // Valor base oficial registrado
  pendingAmountCop: number; // Valor pendiente de pago actual
  status: DetailedFineStatus;
  paymentDeadline: string | null; // Fecha límite de pago o cuota si aplica
  customDiscount50Deadline?: string | null; // Opcional si el portal SIMIT da fecha exacta
  customDiscount25Deadline?: string | null;
  officialSourceLabel: string; // Ej. SIMIT Oficial / Movilidad Bogotá
  paymentReference?: string;
  impugnacionRadicado?: string;
  impugnacionDate?: string | null;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type CourseAppointmentStatus =
  | 'agendada'
  | 'realizada_pendiente_simit'
  | 'reportada_simit'
  | 'cancelada';

export interface PedagogicalCourseAppointment {
  id: string;
  plate: string;
  fineId: string | null;
  comparendoNumber: string;
  providerId: string;
  providerName: string;
  modality: 'presencial' | 'virtual';
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  locationOrLink: string;
  status: CourseAppointmentStatus;
  bookingReference: string;
  createdAt: string;
}

export interface FinesAlertConfig {
  enabled: boolean;
  checkIntervalDays: 7 | 15 | 30;
  discountAlertDaysBefore: number; // e.g. 5 days before 50%/25% deadline
}

export interface VehicleFinesModuleState {
  plate: string;
  consultationStatus: 'pending' | 'verified';
  lastConsultedAt: string | null; // YYYY-MM-DD
  lastConsultedSource: string;
  alertConfig: FinesAlertConfig;
  items: DetailedFineItem[];
  courseAppointments: PedagogicalCourseAppointment[];
}

export interface FinesStoreState {
  version: 1;
  byPlate: Record<string, VehicleFinesModuleState>;
}

export interface StatutoryDiscountEvaluation {
  eligible: boolean;
  activePercent: 50 | 25 | 0;
  discount50Deadline: string | null; // YYYY-MM-DD
  discount25Deadline: string | null; // YYYY-MM-DD
  daysTo50Deadline: number | null;
  daysTo25Deadline: number | null;
  estimatedSavingsCop: number;
  estimatedPayableWithDiscountCop: number;
  requiresCourse: boolean;
  legalBasisLabel: string;
  statusText: string;
}

export interface FinesDebtSummary {
  consultationStatus: 'pending' | 'verified';
  activeCount: number;
  fotomultasCount: number;
  comparendosCount: number;
  impugnacionCount: number;
  historyCount: number;
  totalPendingCop: number;
  potentialDiscountSavingsCop: number;
  estimatedWithActiveDiscountCop: number;
  overallTone: TrafficLightTone;
  overallHeadline: string;
}

export interface FinesModuleAlert {
  id: string;
  tone: TrafficLightTone;
  category: 'descuento' | 'multa_pendiente' | 'verificacion_simit' | 'curso_cia';
  title: string;
  message: string;
  dueDate: string | null;
  daysRemaining: number | null;
}

export const FINES_STORAGE_KEY = 'nomelavo_fines_module_v1';

export const OFFICIAL_PAYMENT_PORTALS: Array<{
  id: string;
  cityCode: ColombianCityCode | 'nacional';
  name: string;
  description: string;
  url: string;
}> = [
  {
    id: 'simit_pse',
    cityCode: 'nacional',
    name: 'SIMIT · Pago en línea PSE (Nacional)',
    description: 'Consulta y paga comparendos y acuerdos en todo el país a través de la Federación Colombiana de Municipios.',
    url: 'https://www.fcm.org.co/simit/#/home-public',
  },
  {
    id: 'bogota_movilidad',
    cityCode: 'bogota',
    name: 'Secretaría de Movilidad de Bogotá (PSE / Liquidación)',
    description: 'Consulta comparendos, fotomultas y genera volantes de pago oficiales en Bogotá D.C.',
    url: 'https://www.movilidadbogota.gov.co/web/consulta_de_comparendos',
  },
  {
    id: 'medellin_movilidad',
    cityCode: 'medellin',
    name: 'Movilidad en Línea Medellín',
    description: 'Portal oficial para consulta y pago de fotodetecciones y comparendos en Medellín.',
    url: 'https://www.medellin.gov.co/movilidadenlinea/',
  },
  {
    id: 'cali_movilidad',
    cityCode: 'cali',
    name: 'Secretaría de Movilidad de Cali',
    description: 'Consulta y liquidación oficial de multas de tránsito en Santiago de Cali.',
    url: 'https://www.cali.gov.co/movilidad/',
  },
  {
    id: 'barranquilla_transito',
    cityCode: 'barranquilla',
    name: 'Tránsito y Seguridad Vial Barranquilla',
    description: 'Portal oficial de comparendos y acuerdos de pago en Barranquilla.',
    url: 'https://www.barranquilla.gov.co/transito',
  },
  {
    id: 'bucaramanga_transito',
    cityCode: 'bucaramanga',
    name: 'Dirección de Tránsito de Bucaramanga',
    description: 'Consulta y pago oficial de comparendos en Bucaramanga.',
    url: 'https://www.transitobucaramanga.gov.co/',
  },
  {
    id: 'cartagena_datt',
    cityCode: 'cartagena',
    name: 'DATT Cartagena',
    description: 'Portal oficial de consulta y pago de infracciones en Cartagena.',
    url: 'https://www.transitocartagena.gov.co/',
  },
];

export const PEDAGOGICAL_COURSE_GUIDE = {
  duration: '2 horas (presencial o virtual según habilitación del CIA)',
  legalBasis: 'Ley 1383 de 2010 (Art. 24) y Ley 1843 de 2017',
  rules: [
    {
      title: 'Comparendo presencial (agente en vía)',
      fiftyWindow: 'Días hábiles 1 al 5 después de la imposición → 50% de descuento',
      twentyFiveWindow: 'Días hábiles 6 al 20 después de la imposición → 25% de descuento',
    },
    {
      title: 'Fotomulta / comparendo electrónico (SAST)',
      fiftyWindow: 'Días hábiles 1 al 11 después de la notificación → 50% de descuento',
      twentyFiveWindow: 'Días hábiles 12 al 26 después de la notificación → 25% de descuento',
    },
  ],
  requirements: [
    'Documento de identidad original y número de comparendo verificado en SIMIT.',
    'Estar inscrito en el RUNT como persona natural.',
    'Agendar únicamente en la Secretaría de Movilidad o un CIA habilitado en el directorio RUNT.',
    'Realizar el pago del valor con descuento dentro del mismo plazo hábil (no aplica si ya estás en cobro coactivo o si impugnaste y se declaró contravención en fallo).',
  ],
};

export const IMPUGNACION_GUIDE = {
  summary:
    'Si consideras que un comparendo o fotomulta tiene errores de notificación, identificación o procedimiento, tienes derecho constitucional al debido proceso para impugnarlo ante la autoridad de tránsito.',
  deadlines: [
    {
      kind: 'Comparendo presencial',
      window: 'Dentro de los 5 días hábiles siguientes a la imposición del comparendo.',
    },
    {
      kind: 'Fotomulta / comparendo electrónico',
      window: 'Dentro de los 11 días hábiles siguientes a la fecha de notificación oficial.',
    },
  ],
  steps: [
    {
      step: 1,
      title: 'Verifica la notificación y pruebas',
      detail:
        'Descarga el comparendo, la evidencia fotográfica y la guía de envío en la Secretaría de Movilidad o SIMIT. Verifica que el envío haya sido dentro de los 3 días hábiles siguientes a la validación.',
    },
    {
      step: 2,
      title: 'Agenda audiencia pública de impugnación',
      detail:
        'Solicita cita de audiencia pública en la Ventanilla Única de Servicios (Bogotá) o la Secretaría de Movilidad correspondiente dentro del plazo hábil. El trámite es gratuito y no requiere tramitadores.',
    },
    {
      step: 3,
      title: 'Prepara tus argumentos y soportes',
      detail:
        'Reúne pruebas documentales (Sentencia C-038 de 2020 sobre plena identificación del conductor, calibración de cámara, señalización, constancia de domicilio RUNT o pruebas de que no conducías).',
    },
    {
      step: 4,
      title: 'Asiste a la audiencia y conserva el acta',
      detail:
        'Guarda el número de radicado y la resolución del inspector de tránsito. Recuerda que al impugnar se renuncia al descuento pronto pago si el fallo resulta desfavorable.',
    },
  ],
};

/**
 * Adds N business days (Mon-Fri) to a YYYY-MM-DD local date.
 * Note: Colombian public holidays vary each year; UI always displays a note to verify
 * exact holiday-adjusted dates in SIMIT or the local Secretaría de Movilidad.
 */
export function addBusinessDays(isoDate: string, businessDays: number): string | null {
  const base = parseLocalDateOnly(isoDate);
  if (!base || !Number.isFinite(businessDays) || businessDays < 0) return null;
  const cursor = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  let remaining = Math.floor(businessDays);
  while (remaining > 0) {
    cursor.setDate(cursor.getDate() + 1);
    const dow = cursor.getDay();
    if (dow !== 0 && dow !== 6) {
      remaining -= 1;
    }
  }
  const y = cursor.getFullYear();
  const m = String(cursor.getMonth() + 1).padStart(2, '0');
  const d = String(cursor.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffLocalDays(targetIso: string, now: Date = new Date()): number | null {
  const target = parseLocalDateOnly(targetIso);
  if (!target) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/**
 * Evaluates statutory pedagogical-course discount windows strictly from the real
 * user-recorded infraction/notification date without inventing amounts or fake discounts.
 */
export function evaluateStatutoryDiscounts(
  fine: DetailedFineItem,
  now: Date = new Date()
): StatutoryDiscountEvaluation {
  const amount = Math.max(0, Math.round(fine.pendingAmountCop));

  if (
    fine.status === 'pagado' ||
    fine.status === 'anulado' ||
    fine.status === 'acuerdo_pago' ||
    fine.kind === 'multa_ejecutoriada' ||
    amount === 0
  ) {
    return {
      eligible: false,
      activePercent: 0,
      discount50Deadline: null,
      discount25Deadline: null,
      daysTo50Deadline: null,
      daysTo25Deadline: null,
      estimatedSavingsCop: 0,
      estimatedPayableWithDiscountCop: amount,
      requiresCourse: false,
      legalBasisLabel:
        fine.kind === 'multa_ejecutoriada'
          ? 'Multa ejecutoriada / cobro coactivo (sin descuento por curso)'
          : 'No aplica descuento adicional',
      statusText:
        fine.status === 'pagado'
          ? 'Obligación pagada'
          : fine.status === 'anulado'
            ? 'Infracción anulada / exonerada'
            : fine.status === 'acuerdo_pago'
              ? 'Regida por acuerdo de pago vigente'
              : 'Sin ventana de descuento por curso',
    };
  }

  const isFotomulta = fine.kind === 'fotomulta';
  const baseDate = isFotomulta
    ? (fine.notificationDate || fine.infractionDate)
    : fine.infractionDate;

  const deadline50 =
    fine.customDiscount50Deadline ||
    addBusinessDays(baseDate, isFotomulta ? 11 : 5);
  const deadline25 =
    fine.customDiscount25Deadline ||
    addBusinessDays(baseDate, isFotomulta ? 26 : 20);

  const daysTo50 = deadline50 ? diffLocalDays(deadline50, now) : null;
  const daysTo25 = deadline25 ? diffLocalDays(deadline25, now) : null;

  const legalBasisLabel = isFotomulta
    ? 'Ley 1843/2017 (Fotomulta: 11 días hábiles 50% · 26 días hábiles 25%)'
    : 'Ley 1383/2010 Art. 24 (Comparendo: 5 días hábiles 50% · 20 días hábiles 25%)';

  if (fine.status === 'en_impugnacion') {
    return {
      eligible: false,
      activePercent: 0,
      discount50Deadline: deadline50,
      discount25Deadline: deadline25,
      daysTo50Deadline: daysTo50,
      daysTo25Deadline: daysTo25,
      estimatedSavingsCop: 0,
      estimatedPayableWithDiscountCop: amount,
      requiresCourse: false,
      legalBasisLabel,
      statusText: 'En proceso de impugnación (pendiente fallo de audiencia pública)',
    };
  }

  if (daysTo50 !== null && daysTo50 >= 0) {
    const savings = Math.round(amount * 0.5);
    return {
      eligible: true,
      activePercent: 50,
      discount50Deadline: deadline50,
      discount25Deadline: deadline25,
      daysTo50Deadline: daysTo50,
      daysTo25Deadline: daysTo25,
      estimatedSavingsCop: savings,
      estimatedPayableWithDiscountCop: amount - savings,
      requiresCourse: fine.status !== 'curso_realizado',
      legalBasisLabel,
      statusText:
        daysTo50 === 0
          ? 'Último día estimado para 50% con curso pedagógico'
          : `50% disponible (~${daysTo50} ${daysTo50 === 1 ? 'día' : 'días'} calendario hasta ${formatShortDisplayDate(deadline50)})`,
    };
  }

  if (daysTo25 !== null && daysTo25 >= 0) {
    const savings = Math.round(amount * 0.25);
    return {
      eligible: true,
      activePercent: 25,
      discount50Deadline: deadline50,
      discount25Deadline: deadline25,
      daysTo50Deadline: daysTo50,
      daysTo25Deadline: daysTo25,
      estimatedSavingsCop: savings,
      estimatedPayableWithDiscountCop: amount - savings,
      requiresCourse: fine.status !== 'curso_realizado',
      legalBasisLabel,
      statusText:
        daysTo25 === 0
          ? 'Último día estimado para 25% con curso pedagógico'
          : `25% disponible (~${daysTo25} ${daysTo25 === 1 ? 'día' : 'días'} calendario hasta ${formatShortDisplayDate(deadline25)})`,
    };
  }

  return {
    eligible: false,
    activePercent: 0,
    discount50Deadline: deadline50,
    discount25Deadline: deadline25,
    daysTo50Deadline: daysTo50,
    daysTo25Deadline: daysTo25,
    estimatedSavingsCop: 0,
    estimatedPayableWithDiscountCop: amount,
    requiresCourse: false,
    legalBasisLabel,
    statusText: 'Plazo legal de descuento por curso finalizado (verificar intereses o amnistías en SIMIT)',
  };
}

export function getFineStatusMeta(status: DetailedFineStatus): {
  label: string;
  tone: TrafficLightTone;
} {
  switch (status) {
    case 'pagado':
      return { label: 'Pagado', tone: 'green' };
    case 'anulado':
      return { label: 'Anulado / Exonerado', tone: 'green' };
    case 'curso_realizado':
      return { label: 'Curso realizado (por pagar)', tone: 'yellow' };
    case 'acuerdo_pago':
      return { label: 'Acuerdo de pago', tone: 'yellow' };
    case 'en_impugnacion':
      return { label: 'En impugnación', tone: 'yellow' };
    default:
      return { label: 'Pendiente de pago', tone: 'red' };
  }
}

export function getInfractionKindLabel(kind: InfractionKind): string {
  switch (kind) {
    case 'fotomulta':
      return 'Fotomulta (SAST)';
    case 'multa_ejecutoriada':
      return 'Multa ejecutoriada';
    default:
      return 'Comparendo presencial';
  }
}

export function summarizeVehicleFines(
  state: VehicleFinesModuleState,
  now: Date = new Date()
): FinesDebtSummary {
  const activeItems = state.items.filter(
    (f) => f.status !== 'pagado' && f.status !== 'anulado'
  );
  const historyItems = state.items.filter(
    (f) => f.status === 'pagado' || f.status === 'anulado'
  );

  let totalPendingCop = 0;
  let potentialDiscountSavingsCop = 0;

  for (const item of activeItems) {
    const amount = Math.max(0, Math.round(item.pendingAmountCop));
    totalPendingCop += amount;
    const disc = evaluateStatutoryDiscounts(item, now);
    potentialDiscountSavingsCop += disc.estimatedSavingsCop;
  }

  const estimatedWithActiveDiscountCop = Math.max(
    0,
    totalPendingCop - potentialDiscountSavingsCop
  );
  const fotomultasCount = activeItems.filter((f) => f.kind === 'fotomulta').length;
  const comparendosCount = activeItems.filter((f) => f.kind === 'comparendo').length;
  const impugnacionCount = activeItems.filter((f) => f.status === 'en_impugnacion').length;
  const redItemsCount = activeItems.filter((f) => f.status === 'pendiente').length;

  let overallTone: TrafficLightTone = 'green';
  let overallHeadline = 'Sin multas ni comparendos pendientes';

  if (state.consultationStatus === 'pending' && state.items.length === 0) {
    overallTone = 'yellow';
    overallHeadline = 'Pendiente de consulta oficial en SIMIT';
  } else if (redItemsCount > 0) {
    overallTone = 'red';
    overallHeadline =
      redItemsCount === 1
        ? `1 infracción pendiente por ${formatCop(totalPendingCop)}`
        : `${redItemsCount} infracciones pendientes por ${formatCop(totalPendingCop)}`;
  } else if (activeItems.length > 0) {
    overallTone = 'yellow';
    overallHeadline = `${activeItems.length} ${
      activeItems.length === 1 ? 'obligación' : 'obligaciones'
    } en trámite (${formatCop(totalPendingCop)})`;
  }

  return {
    consultationStatus: state.consultationStatus,
    activeCount: activeItems.length,
    fotomultasCount,
    comparendosCount,
    impugnacionCount,
    historyCount: historyItems.length,
    totalPendingCop,
    potentialDiscountSavingsCop,
    estimatedWithActiveDiscountCop,
    overallTone,
    overallHeadline,
  };
}

export function evaluateFinesAlerts(
  state: VehicleFinesModuleState,
  now: Date = new Date()
): FinesModuleAlert[] {
  if (!state.alertConfig.enabled) return [];

  const alerts: FinesModuleAlert[] = [];

  // 1. Discount deadline & unpaid obligation reminders
  for (const fine of state.items) {
    if (fine.status === 'pagado' || fine.status === 'anulado') continue;
    const disc = evaluateStatutoryDiscounts(fine, now);

    if (disc.eligible && disc.activePercent === 50 && disc.daysTo50Deadline !== null) {
      if (disc.daysTo50Deadline <= state.alertConfig.discountAlertDaysBefore) {
        alerts.push({
          id: `alert-disc50-${fine.id}`,
          tone: disc.daysTo50Deadline <= 2 ? 'red' : 'yellow',
          category: 'descuento',
          title: `Vence pronto descuento del 50% (${fine.comparendoNumber || getInfractionKindLabel(fine.kind)})`,
          message: `Quedan ~${disc.daysTo50Deadline} días para aprovechar el 50% (ahorro est. ${formatCop(disc.estimatedSavingsCop)}) realizando curso pedagógico antes del ${formatShortDisplayDate(disc.discount50Deadline)}.`,
          dueDate: disc.discount50Deadline,
          daysRemaining: disc.daysTo50Deadline,
        });
      }
    } else if (disc.eligible && disc.activePercent === 25 && disc.daysTo25Deadline !== null) {
      if (disc.daysTo25Deadline <= state.alertConfig.discountAlertDaysBefore) {
        alerts.push({
          id: `alert-disc25-${fine.id}`,
          tone: disc.daysTo25Deadline <= 2 ? 'red' : 'yellow',
          category: 'descuento',
          title: `Vence pronto descuento del 25% (${fine.comparendoNumber || getInfractionKindLabel(fine.kind)})`,
          message: `Quedan ~${disc.daysTo25Deadline} días para aplicar el 25% de descuento (ahorro est. ${formatCop(disc.estimatedSavingsCop)}) antes del ${formatShortDisplayDate(disc.discount25Deadline)}.`,
          dueDate: disc.discount25Deadline,
          daysRemaining: disc.daysTo25Deadline,
        });
      }
    }

    if (fine.status === 'pendiente' && !disc.eligible) {
      alerts.push({
        id: `alert-unpaid-${fine.id}`,
        tone: 'red',
        category: 'multa_pendiente',
        title: `Obligación pendiente: ${fine.comparendoNumber || getInfractionKindLabel(fine.kind)}`,
        message: `Saldo pendiente de ${formatCop(fine.pendingAmountCop)}. Verifica opciones de pago o acuerdo oficial en SIMIT para evitar intereses moratorios.`,
        dueDate: fine.paymentDeadline,
        daysRemaining: fine.paymentDeadline ? diffLocalDays(fine.paymentDeadline, now) : null,
      });
    }
  }

  // 2. Scheduled CIA course reminders
  for (const appt of state.courseAppointments) {
    if (appt.status !== 'agendada') continue;
    const days = diffLocalDays(appt.scheduledDate, now);
    if (days !== null && days >= 0 && days <= 7) {
      alerts.push({
        id: `alert-course-${appt.id}`,
        tone: days <= 1 ? 'red' : 'yellow',
        category: 'curso_cia',
        title: `Curso pedagógico agendado (${days === 0 ? 'Hoy' : `en ${days} días`})`,
        message: `${appt.providerName} · ${formatShortDisplayDate(appt.scheduledDate)} ${appt.scheduledTime} (${appt.modality}).`,
        dueDate: appt.scheduledDate,
        daysRemaining: days,
      });
    }
  }

  // 3. Periodic SIMIT verification reminder for new fotomultas / comparendos
  if (state.consultationStatus === 'pending' || !state.lastConsultedAt) {
    alerts.push({
      id: `alert-verify-pending-${state.plate}`,
      tone: 'yellow',
      category: 'verificacion_simit',
      title: 'Consulta oficial SIMIT pendiente',
      message:
        'Aún no registras tu última verificación en SIMIT. Revisa periódicamente para detectar fotomultas a tiempo y no perder el 50% de descuento.',
      dueDate: null,
      daysRemaining: null,
    });
  } else {
    const checkEval = evaluateDocumentStatus(state.lastConsultedAt, now, 1);
    const daysSinceCheck = checkEval.daysRemaining !== null ? -checkEval.daysRemaining : 0;
    if (daysSinceCheck >= state.alertConfig.checkIntervalDays) {
      alerts.push({
        id: `alert-verify-stale-${state.plate}`,
        tone: 'yellow',
        category: 'verificacion_simit',
        title: `Recordatorio de alerta de nuevas multas (${daysSinceCheck} días sin revisar)`,
        message: `Han pasado ${daysSinceCheck} días desde tu última consulta SIMIT (${formatShortDisplayDate(state.lastConsultedAt)}). Verifica si existen nuevas fotomultas.`,
        dueDate: null,
        daysRemaining: 0,
      });
    }
  }

  const toneOrder: Record<TrafficLightTone, number> = { red: 0, yellow: 1, green: 2 };
  return alerts.sort((a, b) => {
    if (toneOrder[a.tone] !== toneOrder[b.tone]) {
      return toneOrder[a.tone] - toneOrder[b.tone];
    }
    if (a.daysRemaining !== null && b.daysRemaining !== null) {
      return a.daysRemaining - b.daysRemaining;
    }
    return a.title.localeCompare(b.title);
  });
}

/**
 * Projects detailed module fines back into GarageVehicleRecord.meta.fines so
 * the Resumen tab, overall vehicle health, deadlines, and top-bar badge stay in sync.
 */
export function toGarageFinesObligation(
  state: VehicleFinesModuleState
): FinesObligation {
  const mappedItems: FineRecord[] = state.items.map((item) => {
    const disc = evaluateStatutoryDiscounts(item);
    const mappedStatus: FineRecord['status'] =
      item.status === 'pagado' || item.status === 'anulado'
        ? 'pagado'
        : item.status === 'acuerdo_pago' ||
            item.status === 'en_impugnacion' ||
            item.status === 'curso_realizado'
          ? 'acuerdo_pago'
          : 'pendiente';

    return {
      id: item.id,
      comparendoNumber: item.comparendoNumber || getInfractionKindLabel(item.kind),
      date: item.infractionDate,
      reason: item.description || `${getInfractionKindLabel(item.kind)}${item.infractionCode ? ` (${item.infractionCode})` : ''}`,
      amountCop: Math.max(0, Math.round(item.pendingAmountCop)),
      discountDeadline:
        disc.activePercent === 50
          ? disc.discount50Deadline
          : disc.activePercent === 25
            ? disc.discount25Deadline
            : item.paymentDeadline,
      status: mappedStatus,
    };
  });

  return {
    consultationStatus: state.consultationStatus,
    lastCheckedAt: state.lastConsultedAt,
    sourceLabel: state.lastConsultedSource || 'SIMIT Oficial',
    items: mappedItems,
  };
}

export function createDefaultVehicleFinesState(plate: string): VehicleFinesModuleState {
  const cleanPlate = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return {
    plate: cleanPlate,
    consultationStatus: 'pending',
    lastConsultedAt: null,
    lastConsultedSource: 'SIMIT (Pendiente de consulta)',
    alertConfig: {
      enabled: true,
      checkIntervalDays: 15,
      discountAlertDaysBefore: 5,
    },
    items: [],
    courseAppointments: [],
  };
}

export function loadFinesStore(): FinesStoreState {
  try {
    const raw = localStorage.getItem(FINES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FinesStoreState>;
      if (parsed && typeof parsed === 'object' && parsed.byPlate && typeof parsed.byPlate === 'object') {
        return { version: 1, byPlate: parsed.byPlate };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return { version: 1, byPlate: {} };
}

export function saveFinesStore(store: FinesStoreState): void {
  try {
    localStorage.setItem(FINES_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota errors
  }
}

export function getVehicleFinesState(
  store: FinesStoreState,
  plate: string,
  garageFines?: FinesObligation,
  defaultCity: ColombianCityCode = 'bogota'
): VehicleFinesModuleState {
  const cleanPlate = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const existing = store.byPlate[cleanPlate];
  if (existing) return existing;

  const base = createDefaultVehicleFinesState(cleanPlate);
  if (garageFines && garageFines.consultationStatus === 'verified') {
    const today = getTodayIsoDate();
    return {
      ...base,
      consultationStatus: 'verified',
      lastConsultedAt: garageFines.lastCheckedAt ?? today,
      lastConsultedSource: garageFines.sourceLabel || 'SIMIT Oficial',
      items: garageFines.items.map((item) => ({
        id: item.id || generateLocalId('fine'),
        kind: 'comparendo',
        comparendoNumber: item.comparendoNumber,
        infractionCode: '',
        infractionDate: item.date || today,
        notificationDate: null,
        cityCode: defaultCity,
        location: '',
        description: item.reason,
        authorityName: garageFines.sourceLabel || 'SIMIT Oficial',
        originalAmountCop: item.amountCop,
        pendingAmountCop: item.amountCop,
        status:
          item.status === 'pagado'
            ? 'pagado'
            : item.status === 'acuerdo_pago'
              ? 'acuerdo_pago'
              : 'pendiente',
        paymentDeadline: item.discountDeadline ?? null,
        officialSourceLabel: garageFines.sourceLabel || 'SIMIT Oficial',
        createdAt: today,
        updatedAt: today,
      })),
    };
  }
  return base;
}

export function updateVehicleFinesState(
  store: FinesStoreState,
  plate: string,
  nextState: VehicleFinesModuleState
): FinesStoreState {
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
