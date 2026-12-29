import {
  evaluateDocumentStatus,
  formatShortDisplayDate,
  generateLocalId,
  getTodayIsoDate,
  parseLocalDateOnly,
} from './vehicleLogic.ts';
import type { ColombianCityCode, TrafficLightTone } from './garageLogic.ts';
import type { StoredDocumentMeta } from './insuranceLogic.ts';

export type PeritajeVehicleClass = 'carro' | 'camioneta' | 'moto';
export type PeritajePlanTier = 'basico' | 'completo' | 'premium';

export interface CdaDirectoryItem {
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
  integrationStatus: 'configured' | 'pending_credentials';
}

export interface RtmCertificateRecord {
  status: 'pending_query' | 'verified';
  certificateNumber: string;
  cdaName: string;
  issueDate: string | null; // YYYY-MM-DD
  expiryDate: string | null; // YYYY-MM-DD
  lastConsultedAt: string | null;
  sourceLabel: string;
  documentId: string | null; // IndexedDB vault document ID
}

export type TrackedServiceKind = 'rtm_cda' | 'peritaje';

export type TrackedServiceStatus =
  | 'por_confirmar_en_centro'
  | 'confirmada'
  | 'reprogramada'
  | 'en_proceso'
  | 'completada'
  | 'cancelada';

export interface TrackedAppointmentOrService {
  id: string;
  kind: TrackedServiceKind;
  plate: string;
  providerId: string;
  providerName: string;
  cityCode: ColombianCityCode;
  vehicleClass: PeritajeVehicleClass;
  planTier?: PeritajePlanTier;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  previousDate?: string | null;
  previousTime?: string | null;
  status: TrackedServiceStatus;
  confirmationCode: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancelReason?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface RtmInspectionHistoryEntry {
  id: string;
  inspectionDate: string; // YYYY-MM-DD
  expiryDate: string | null; // YYYY-MM-DD
  cdaName: string;
  certificateNumber: string;
  result: 'aprobada' | 'rechazada' | 'condicionada';
  documentId: string | null;
  notes?: string;
}

export interface RtmAlertConfig {
  enabled: boolean;
  daysBefore: number[]; // e.g., [30, 15, 7, 1]
}

export interface VehicleRtmPeritajeState {
  plate: string;
  rtm: RtmCertificateRecord;
  alertConfig: RtmAlertConfig;
  appointments: TrackedAppointmentOrService[];
  inspectionHistory: RtmInspectionHistoryEntry[];
  certificatesMeta: StoredDocumentMeta[];
}

export interface RtmPeritajeStoreState {
  version: 1;
  byPlate: Record<string, VehicleRtmPeritajeState>;
}

export interface RtmValiditySummary {
  tone: TrafficLightTone;
  statusLabel: string;
  daysRemaining: number | null;
  validityProgressPct: number | null;
  issueDateFormatted: string;
  expiryDateFormatted: string;
  isPendingQuery: boolean;
}

export interface RtmModuleAlert {
  id: string;
  tone: TrafficLightTone;
  category: 'rtm_vencimiento' | 'cita_proxima';
  title: string;
  message: string;
  daysRemaining: number | null;
}

export interface PeritajePlanSpec {
  tier: PeritajePlanTier;
  name: string;
  tagline: string;
  recommendedFor: string;
  estimatedDuration: string;
  checksByClass: Record<PeritajeVehicleClass, string[]>;
  includesObdScanner: boolean;
  includesPaintMicrometer: boolean;
  includesLegalHistoryGuide: boolean;
  includesRoadTest: boolean;
  livePriceStatus: 'Cotización oficial pendiente de proveedor';
}

export const RTM_PERITAJE_STORAGE_KEY = 'nomelavo_rtm_peritaje_v1';

export const RTM_LEGAL_RULES_INFO = [
  {
    vehicleClass: 'Carros y camionetas particulares nuevos',
    rule: 'Primera revisión tecnomecánica a los 5 años desde la fecha de matrícula (Ley 2294 de 2023) y luego cada año.',
  },
  {
    vehicleClass: 'Motocicletas nuevas',
    rule: 'Primera revisión tecnomecánica a los 2 años desde la fecha de matrícula y luego anualmente.',
  },
  {
    vehicleClass: 'Vehículos de servicio público',
    rule: 'Primera revisión a los 2 años desde la matrícula y posteriormente cada año.',
  },
];

export const PERITAJE_PLANS_CATALOG: PeritajePlanSpec[] = [
  {
    tier: 'basico',
    name: 'Plan Básico · Estructura y Seguridad',
    tagline: 'Verificación esencial de chasis, carrocería y sistemas críticos de seguridad.',
    recommendedFor: 'Validación rápida previa a negociación o revisión general.',
    estimatedDuration: '45 – 60 min (según proveedor)',
    includesObdScanner: false,
    includesPaintMicrometer: true,
    includesLegalHistoryGuide: false,
    includesRoadTest: false,
    livePriceStatus: 'Cotización oficial pendiente de proveedor',
    checksByClass: {
      carro: [
        'Inspección estructural de chasis, puntas, parales y pisos',
        'Medición de espesor de pintura y latonería (detección de repintados)',
        'Estado visual de frenos, llantas, suspensión y fugas de motor',
        'Validación de seriales de motor, VIN y chasis contra tarjeta de propiedad',
      ],
      camioneta: [
        'Inspección de chasis reforzado / bastidor, travesaños y bajos',
        'Medición de latonería, pintura y golpes en estribos o platón',
        'Revisión de suspensión, dirección, rótulas y desgaste de llantas',
        'Validación de improntas / seriales VIN y chasis',
      ],
      moto: [
        'Alineación e inspección estructural de chasis, cuna y tijera trasera',
        'Revisión de barras telescópicas, retenedores y dirección',
        'Desgaste de kit de arrastre, pastillas/discos y llantas',
        'Validación de número de motor y chasis',
      ],
    },
  },
  {
    tier: 'completo',
    name: 'Plan Completo · Compra-Venta',
    tagline: 'Diagnóstico integral mecánico, estructural, eléctrico y escáner electrónico.',
    recommendedFor: 'Compra o venta de vehículo usado con respaldo técnico detallado.',
    estimatedDuration: '90 – 120 min (según proveedor)',
    includesObdScanner: true,
    includesPaintMicrometer: true,
    includesLegalHistoryGuide: true,
    includesRoadTest: false,
    livePriceStatus: 'Cotización oficial pendiente de proveedor',
    checksByClass: {
      carro: [
        'Todo lo incluido en el Plan Básico (chasis, latonería y seriales)',
        'Escáner electrónico OBD2 (motor, ABS, airbags, transmisión)',
        'Prueba de compresión / fugas y diagnóstico de sistema de refrigeración',
        'Revisión completa de luces, batería, alternador, aire acondicionado e interior',
        'Checklist documental de antecedentes RUNT, SIMIT y reclamaciones',
      ],
      camioneta: [
        'Todo lo incluido en el Plan Básico para chasis/bastidor y carrocería',
        'Escáner electrónico OBD2 (motor diésel/gasolina, 4x4/AWD, ABS, airbags)',
        'Revisión de diferenciales, caja de transferencia, cardán y suspensión pesada',
        'Evaluación de sistema de frenos, dirección asistida y habitáculo',
        'Checklist documental de antecedentes RUNT y SIMIT',
      ],
      moto: [
        'Todo lo incluido en el Plan Básico de estructura, barras y arrastre',
        'Diagnóstico eléctrico (batería, estator, regulador, comandos y luces)',
        'Escáner de inyección electrónica FI / ABS (cuando el modelo disponga de puerto)',
        'Evaluación de compresión, embrague, fugas y sistema de refrigeración',
        'Checklist documental de antecedentes RUNT y SIMIT',
      ],
    },
  },
  {
    tier: 'premium',
    name: 'Plan Premium · Integral + Prueba Dinámica',
    tagline: 'Evaluación exhaustiva con prueba de ruta / banco y reporte fotográfico completo.',
    recommendedFor: 'Vehículos de gama media-alta, camionetas 4x4 y motos de alto cilindraje.',
    estimatedDuration: '120 – 150 min (según proveedor)',
    includesObdScanner: true,
    includesPaintMicrometer: true,
    includesLegalHistoryGuide: true,
    includesRoadTest: true,
    livePriceStatus: 'Cotización oficial pendiente de proveedor',
    checksByClass: {
      carro: [
        'Todo lo incluido en el Plan Completo + reporte fotográfico detallado',
        'Prueba dinámica de ruta o banco (caja automática/mecánica, frenado y ruidos)',
        'Medición de desgaste de embrague / respuesta de turbo y sensores en vivo',
        'Valoración de estado comercial general según hallazgos técnicos',
      ],
      camioneta: [
        'Todo lo incluido en el Plan Completo para SUV / Pick-up 4x2 o 4x4',
        'Prueba dinámica de tracción (4H/4L), transmisión y estabilidad de suspensión',
        'Inspección detallada de turbo, inyectores, sistema DPF/EGR (si aplica)',
        'Reporte fotográfico completo de bajos, carrocería y cabina',
      ],
      moto: [
        'Todo lo incluido en el Plan Completo para motocicletas de bajo a alto cc',
        'Prueba dinámica controlada (cambios, frenado ABS, estabilidad de chasis)',
        'Inspección de telemetría de sensores, frenos radiales y suspensión invertida',
        'Reporte fotográfico completo y listado priorizado de mantenimientos',
      ],
    },
  },
];

export function createDefaultVehicleRtmState(plate: string): VehicleRtmPeritajeState {
  const cleanPlate = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return {
    plate: cleanPlate,
    rtm: {
      status: 'pending_query',
      certificateNumber: '',
      cdaName: '',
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
    appointments: [],
    inspectionHistory: [],
    certificatesMeta: [],
  };
}

export function evaluateRtmValidity(
  rtm: RtmCertificateRecord,
  alertConfig: RtmAlertConfig,
  now: Date = new Date()
): RtmValiditySummary {
  const issueDateFormatted = rtm.issueDate
    ? formatShortDisplayDate(rtm.issueDate)
    : 'Pendiente de consulta';
  const expiryDateFormatted = rtm.expiryDate
    ? formatShortDisplayDate(rtm.expiryDate)
    : 'Pendiente de consulta';

  if (!rtm.expiryDate) {
    return {
      tone: 'yellow',
      statusLabel: 'Pendiente de consulta',
      daysRemaining: null,
      validityProgressPct: null,
      issueDateFormatted,
      expiryDateFormatted,
      isPendingQuery: true,
    };
  }

  const maxWindow =
    alertConfig.enabled && alertConfig.daysBefore.length > 0
      ? Math.max(...alertConfig.daysBefore)
      : 30;
  const docEval = evaluateDocumentStatus(rtm.expiryDate, now, maxWindow);

  let validityProgressPct: number | null = null;
  if (rtm.issueDate && rtm.expiryDate) {
    const start = parseLocalDateOnly(rtm.issueDate);
    const end = parseLocalDateOnly(rtm.expiryDate);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (start && end && end.getTime() > start.getTime()) {
      const elapsed = Math.max(0, today.getTime() - start.getTime());
      const total = end.getTime() - start.getTime();
      validityProgressPct = Math.max(0, Math.min(100, Math.round((elapsed / total) * 100)));
    }
  }

  const tone: TrafficLightTone =
    docEval.status === 'valid'
      ? 'green'
      : docEval.status === 'expired'
        ? 'red'
        : 'yellow';

  return {
    tone,
    statusLabel: docEval.label,
    daysRemaining: docEval.daysRemaining,
    validityProgressPct,
    issueDateFormatted,
    expiryDateFormatted,
    isPendingQuery: false,
  };
}

export function evaluateAllRtmAlerts(
  state: VehicleRtmPeritajeState,
  now: Date = new Date()
): RtmModuleAlert[] {
  const alerts: RtmModuleAlert[] = [];

  if (state.alertConfig.enabled && state.rtm.expiryDate) {
    const maxWindow =
      state.alertConfig.daysBefore.length > 0 ? Math.max(...state.alertConfig.daysBefore) : 30;
    const summary = evaluateRtmValidity(state.rtm, state.alertConfig, now);
    if (summary.daysRemaining !== null) {
      if (summary.daysRemaining < 0) {
        alerts.push({
          id: `alert-rtm-exp-${state.plate}`,
          tone: 'red',
          category: 'rtm_vencimiento',
          title: 'Revisión Tecnomecánica vencida',
          message: `Tu RTM venció hace ${Math.abs(summary.daysRemaining)} ${
            Math.abs(summary.daysRemaining) === 1 ? 'día' : 'días'
          }. Agenda tu revisión en un CDA habilitado por el RUNT para evitar comparendo e inmovilización.`,
          daysRemaining: summary.daysRemaining,
        });
      } else if (summary.daysRemaining <= maxWindow) {
        alerts.push({
          id: `alert-rtm-soon-${state.plate}`,
          tone: summary.daysRemaining <= 7 ? 'red' : 'yellow',
          category: 'rtm_vencimiento',
          title:
            summary.daysRemaining === 0
              ? 'Tu Revisión Tecnomecánica vence hoy'
              : `Tu Tecnomecánica vence en ${summary.daysRemaining} ${
                  summary.daysRemaining === 1 ? 'día' : 'días'
                }`,
          message: `Fecha de vencimiento: ${summary.expiryDateFormatted}. Busca un CDA habilitado y programa tu cita con tiempo.`,
          daysRemaining: summary.daysRemaining,
        });
      }
    }
  }

  // Active appointment reminders (next 5 days)
  for (const appt of state.appointments) {
    if (appt.status === 'cancelada' || appt.status === 'completada') continue;
    const apptEval = evaluateDocumentStatus(appt.scheduledDate, now, 5);
    if (apptEval.daysRemaining !== null && apptEval.daysRemaining >= 0 && apptEval.daysRemaining <= 5) {
      const label = appt.kind === 'rtm_cda' ? 'Cita RTM en CDA' : 'Cita de Peritaje';
      alerts.push({
        id: `alert-appt-${appt.id}`,
        tone: apptEval.daysRemaining <= 1 ? 'red' : 'yellow',
        category: 'cita_proxima',
        title: `${label} ${
          apptEval.daysRemaining === 0
            ? 'es hoy'
            : apptEval.daysRemaining === 1
              ? 'es mañana'
              : `en ${apptEval.daysRemaining} días`
        }`,
        message: `${appt.providerName} · ${formatShortDisplayDate(appt.scheduledDate)} ${appt.scheduledTime} (${getTrackedServiceStatusMeta(appt.status).label}).`,
        daysRemaining: apptEval.daysRemaining,
      });
    }
  }

  return alerts.sort((a, b) => (a.daysRemaining ?? 999) - (b.daysRemaining ?? 999));
}

export function filterCdaCenters(
  centers: CdaDirectoryItem[],
  filters: {
    cityCode: ColombianCityCode | 'all';
    vehicleClass: PeritajeVehicleClass | 'all';
    query: string;
  }
): CdaDirectoryItem[] {
  const stripAccents = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const q = stripAccents(filters.query.trim());
  return centers.filter((c) => {
    if (filters.cityCode !== 'all' && c.cityCode !== filters.cityCode) return false;
    if (filters.vehicleClass !== 'all' && !c.vehicleClasses.includes(filters.vehicleClass)) {
      return false;
    }
    if (q) {
      const haystack = stripAccents(`${c.name} ${c.network} ${c.zone} ${c.address} ${c.cityLabel}`);
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function createTrackedAppointment(input: {
  kind: TrackedServiceKind;
  plate: string;
  providerId: string;
  providerName: string;
  cityCode: ColombianCityCode;
  vehicleClass: PeritajeVehicleClass;
  planTier?: PeritajePlanTier;
  scheduledDate: string;
  scheduledTime: string;
  confirmationCode?: string;
  notes?: string;
}): TrackedAppointmentOrService {
  const today = getTodayIsoDate();
  const cleanCode = (input.confirmationCode ?? '').trim().slice(0, 40);
  const confirmed = cleanCode.length > 0;
  return {
    id: generateLocalId(input.kind === 'rtm_cda' ? 'rtm_cita' : 'peritaje'),
    kind: input.kind,
    plate: input.plate.toUpperCase().replace(/[^A-Z0-9]/g, ''),
    providerId: input.providerId,
    providerName: input.providerName.trim(),
    cityCode: input.cityCode,
    vehicleClass: input.vehicleClass,
    planTier: input.planTier,
    scheduledDate: input.scheduledDate,
    scheduledTime: input.scheduledTime || '09:00',
    previousDate: null,
    previousTime: null,
    status: confirmed ? 'confirmada' : 'por_confirmar_en_centro',
    confirmationCode: cleanCode,
    confirmedAt: confirmed ? today : null,
    cancelledAt: null,
    notes: (input.notes ?? '').trim().slice(0, 200),
    createdAt: today,
    updatedAt: today,
  };
}

export function confirmTrackedAppointment(
  appt: TrackedAppointmentOrService,
  confirmationCode: string
): TrackedAppointmentOrService {
  const today = getTodayIsoDate();
  return {
    ...appt,
    status: 'confirmada',
    confirmationCode: confirmationCode.trim().slice(0, 40) || appt.confirmationCode,
    confirmedAt: today,
    updatedAt: today,
  };
}

export function rescheduleTrackedAppointment(
  appt: TrackedAppointmentOrService,
  newDate: string,
  newTime: string
): TrackedAppointmentOrService {
  const today = getTodayIsoDate();
  return {
    ...appt,
    previousDate: appt.scheduledDate,
    previousTime: appt.scheduledTime,
    scheduledDate: newDate,
    scheduledTime: newTime || appt.scheduledTime,
    status: 'reprogramada',
    updatedAt: today,
  };
}

export function cancelTrackedAppointment(
  appt: TrackedAppointmentOrService,
  reason = ''
): TrackedAppointmentOrService {
  const today = getTodayIsoDate();
  return {
    ...appt,
    status: 'cancelada',
    cancelledAt: today,
    cancelReason: reason.trim().slice(0, 120) || undefined,
    updatedAt: today,
  };
}

export function getTrackedServiceStatusMeta(status: TrackedServiceStatus): {
  label: string;
  tone: TrafficLightTone;
} {
  switch (status) {
    case 'confirmada':
      return { label: 'Cita confirmada', tone: 'green' };
    case 'completada':
      return { label: 'Servicio completado', tone: 'green' };
    case 'reprogramada':
      return { label: 'Reprogramada', tone: 'yellow' };
    case 'en_proceso':
      return { label: 'En inspección', tone: 'yellow' };
    case 'cancelada':
      return { label: 'Cancelada', tone: 'red' };
    default:
      return { label: 'Pendiente confirmar en portal', tone: 'yellow' };
  }
}

export function loadRtmPeritajeStore(): RtmPeritajeStoreState {
  try {
    const raw = localStorage.getItem(RTM_PERITAJE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RtmPeritajeStoreState>;
      if (parsed && typeof parsed === 'object' && parsed.byPlate && typeof parsed.byPlate === 'object') {
        return { version: 1, byPlate: parsed.byPlate };
      }
    }
  } catch {
    // Ignore storage read error
  }
  return { version: 1, byPlate: {} };
}

export function saveRtmPeritajeStore(store: RtmPeritajeStoreState): void {
  try {
    localStorage.setItem(RTM_PERITAJE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota error
  }
}

export function getVehicleRtmState(
  store: RtmPeritajeStoreState,
  plate: string,
  syncGarageRtm?: { expiryDate: string | null; cdaName: string }
): VehicleRtmPeritajeState {
  const cleanPlate = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const existing = store.byPlate[cleanPlate];
  const base = existing ?? createDefaultVehicleRtmState(cleanPlate);

  if (syncGarageRtm && !base.rtm.expiryDate && syncGarageRtm.expiryDate) {
    return {
      ...base,
      rtm: {
        ...base.rtm,
        status: 'verified',
        expiryDate: syncGarageRtm.expiryDate,
        cdaName: base.rtm.cdaName || syncGarageRtm.cdaName,
        sourceLabel: 'Sincronizado desde Mi Garaje',
      },
    };
  }
  return base;
}

export function updateVehicleRtmState(
  store: RtmPeritajeStoreState,
  plate: string,
  nextState: VehicleRtmPeritajeState
): RtmPeritajeStoreState {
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
