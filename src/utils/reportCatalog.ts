import type { CitizenReportType } from '../types/weather';

export interface ReportSubtypeOption {
  id: string;
  label: string;
  detailHint?: string;
  /** Optional legacy weather type override when reporting weather events */
  mappedType?: CitizenReportType;
}

export interface ReportCategoryConfig {
  id: CitizenReportType;
  label: string;
  shortLabel: string;
  accentColor: string;
  notePlaceholder: string;
  subtypes: ReportSubtypeOption[];
}

export const QUICK_REPORT_CATEGORIES: ReportCategoryConfig[] = [
  {
    id: 'trafico',
    label: 'Tráfico',
    shortLabel: 'Tráfico',
    accentColor: '#EF4444',
    notePlaceholder: 'Ej. Trancón fuerte bajando por la Calle 80...',
    subtypes: [
      { id: 'moderado', label: 'Moderado', detailHint: 'Flujo lento' },
      { id: 'pesado', label: 'Pesado', detailHint: 'Demora alta' },
      { id: 'detenido', label: 'Detenido', detailHint: 'Sin avance' },
    ],
  },
  {
    id: 'policia',
    label: 'Policía',
    shortLabel: 'Policía',
    accentColor: '#2563EB',
    notePlaceholder: 'Ej. Control de tránsito o retén en el carril derecho...',
    subtypes: [
      { id: 'visible', label: 'Visible', detailHint: 'En vía' },
      { id: 'oculta', label: 'Oculta', detailHint: 'Cámara o radar' },
      { id: 'reten', label: 'Retén', detailHint: 'Control vial' },
      { id: 'otro_sentido', label: 'Otro sentido', detailHint: 'Calzada opuesta' },
    ],
  },
  {
    id: 'accidente',
    label: 'Accidente',
    shortLabel: 'Accidente',
    accentColor: '#DC2626',
    notePlaceholder: 'Ej. Choque entre moto y carro, carril derecho lento...',
    subtypes: [
      { id: 'leve', label: 'Leve', detailHint: 'Solo latas' },
      { id: 'grave', label: 'Grave', detailHint: 'Precaución máxima' },
      { id: 'moto', label: 'Moto involucrada', detailHint: 'Apoyo vial' },
      { id: 'otro_sentido', label: 'Otro sentido', detailHint: 'Calzada opuesta' },
    ],
  },
  {
    id: 'alerta_seguridad',
    label: 'Alerta de seguridad',
    shortLabel: 'Seguridad',
    accentColor: '#475569',
    notePlaceholder: 'Ej. Zona poco iluminada o situación sospechosa...',
    subtypes: [
      { id: 'zona_riesgo', label: 'Zona de riesgo', detailHint: 'Precaución' },
      { id: 'robo', label: 'Intento de hurto', detailHint: 'Alerta moteros' },
      { id: 'sin_luz', label: 'Sin alumbrado', detailHint: 'Tramo oscuro' },
    ],
  },
  {
    id: 'peligro',
    label: 'Peligro',
    shortLabel: 'Peligro',
    accentColor: '#F59E0B',
    notePlaceholder: 'Ej. Hueco profundo o mancha de aceite en curva...',
    subtypes: [
      { id: 'hueco', label: 'Hueco en la vía', detailHint: 'Cuidado llantas' },
      { id: 'aceite', label: 'Aceite / gravilla', detailHint: 'Piso resbaloso' },
      { id: 'objeto', label: 'Objeto en la vía', detailHint: 'Obstáculo' },
      { id: 'vehiculo_varado', label: 'Vehículo varado', detailHint: 'En berma o vía' },
    ],
  },
  {
    id: 'carril_bloqueado',
    label: 'Carril bloqueado',
    shortLabel: 'Carril',
    accentColor: '#F97316',
    notePlaceholder: 'Ej. Conos por obra en el carril izquierdo...',
    subtypes: [
      { id: 'derecho', label: 'Carril derecho', detailHint: 'Paso reducido' },
      { id: 'izquierdo', label: 'Carril izquierdo', detailHint: 'Paso reducido' },
      { id: 'central', label: 'Carril central', detailHint: 'Desvío parcial' },
    ],
  },
  {
    id: 'cierre',
    label: 'Cierre',
    shortLabel: 'Cierre',
    accentColor: '#E11D48',
    notePlaceholder: 'Ej. Vía cerrada por obra vial o marcha...',
    subtypes: [
      { id: 'obra', label: 'Obra vial', detailHint: 'Paso cerrado' },
      { id: 'manifestacion', label: 'Manifestación', detailHint: 'Buscar desvío' },
      { id: 'evento', label: 'Evento / ciclovía', detailHint: 'Cierre temporal' },
    ],
  },
  {
    id: 'error_mapa',
    label: 'Error en el mapa',
    shortLabel: 'Mapa',
    accentColor: '#EF4444',
    notePlaceholder: 'Ej. Sentido vial cambiado o giro prohibido...',
    subtypes: [
      { id: 'sentido', label: 'Sentido incorrecto', detailHint: 'Contravía' },
      { id: 'giro', label: 'Giro no permitido', detailHint: 'Restricción' },
      { id: 'calle_faltante', label: 'Vía faltante', detailHint: 'Actualizar mapa' },
    ],
  },
  {
    id: 'animal',
    label: 'Animal',
    shortLabel: 'Animal',
    accentColor: '#D97706',
    notePlaceholder: 'Ej. Perro o ganado cruzando cerca a la vía...',
    subtypes: [
      { id: 'en_via', label: 'En la vía', detailHint: 'Bajar velocidad' },
      { id: 'al_costado', label: 'Al costado', detailHint: 'Cerca de berma' },
    ],
  },
  {
    id: 'mal_tiempo',
    label: 'Mal tiempo',
    shortLabel: 'Mal tiempo',
    accentColor: '#0284C7',
    notePlaceholder: 'Ej. Aguacero fuerte con baja visibilidad en la zona...',
    subtypes: [
      { id: 'lluvia_fuerte', label: 'Lluvia fuerte', detailHint: 'Baja visibilidad', mappedType: 'lluvia_fuerte' },
      { id: 'granizo', label: 'Granizo', detailHint: 'Piso peligroso', mappedType: 'granizo' },
      { id: 'encharcamiento', label: 'Encharcamiento', detailHint: 'Agua acumulada', mappedType: 'encharcamiento' },
      { id: 'tormenta', label: 'Tormenta', detailHint: 'Rayos / viento', mappedType: 'tormenta' },
    ],
  },
  {
    id: 'combustible',
    label: 'Precios de combustible',
    shortLabel: 'Gasolina',
    accentColor: '#16A34A',
    notePlaceholder: 'Ej. EDS Terpel · Corriente $15.850 / Extra $21.200...',
    subtypes: [
      { id: 'corriente', label: 'Corriente económica', detailHint: 'Buen precio' },
      { id: 'extra', label: 'Extra disponible', detailHint: 'Precio actualizado' },
      { id: 'fila', label: 'Sin fila / rápida', detailHint: 'Atención ágil' },
    ],
  },
  {
    id: 'asistencia_ruta',
    label: 'Asistencia en la ruta',
    shortLabel: 'Asistencia',
    accentColor: '#EF4444',
    notePlaceholder: 'Ej. Moto pinchada frente al puente, necesito apoyo...',
    subtypes: [
      { id: 'pinchazo', label: 'Pinchazo', detailHint: 'Llanta baja' },
      { id: 'sin_gasolina', label: 'Sin gasolina', detailHint: 'Varado en ruta' },
      { id: 'falla', label: 'Falla mecánica', detailHint: 'Ayuda motera' },
      { id: 'grua', label: 'Necesito grúa', detailHint: 'Asistencia vial' },
    ],
  },
  {
    id: 'lugar',
    label: 'Lugar',
    shortLabel: 'Lugar',
    accentColor: '#7C3AED',
    notePlaceholder: 'Ej. Montallantas 24h, mirador o parqueadero motero...',
    subtypes: [
      { id: 'parqueadero', label: 'Parqueadero motos', detailHint: 'Seguro' },
      { id: 'taller', label: 'Taller / montallantas', detailHint: 'Servicio vial' },
      { id: 'parada', label: 'Parada recomendada', detailHint: 'Café / descanso' },
    ],
  },
  {
    id: 'depuracion',
    label: 'Depuración',
    shortLabel: 'Depuración',
    accentColor: '#F59E0B',
    notePlaceholder: 'Ej. Falla en radar, alerta o GPS en este sector...',
    subtypes: [
      { id: 'gps', label: 'GPS impreciso', detailHint: 'Ubicación' },
      { id: 'radar', label: 'Radar desfasado', detailHint: 'Clima' },
      { id: 'app', label: 'Error de la app', detailHint: 'Reporte técnico' },
    ],
  },
];

export const ALL_ALLOWED_REPORT_TYPES: CitizenReportType[] = [
  'trafico',
  'policia',
  'accidente',
  'alerta_seguridad',
  'peligro',
  'carril_bloqueado',
  'cierre',
  'error_mapa',
  'animal',
  'mal_tiempo',
  'combustible',
  'asistencia_ruta',
  'lugar',
  'depuracion',
  'lluvia_ligera',
  'lluvia_fuerte',
  'granizo',
  'encharcamiento',
  'tormenta',
];

const LEGACY_WEATHER_LABELS: Partial<Record<CitizenReportType, string>> = {
  lluvia_ligera: 'Lluvia ligera',
  lluvia_fuerte: 'Lluvia fuerte',
  granizo: 'Granizo',
  encharcamiento: 'Encharcamiento',
  tormenta: 'Tormenta eléctrica',
};

/**
 * Resolves the visual icon category for any report type (maps legacy weather types to `mal_tiempo`).
 */
export function resolveReportVisualCategory(type: CitizenReportType): CitizenReportType {
  if (
    type === 'lluvia_ligera' ||
    type === 'lluvia_fuerte' ||
    type === 'granizo' ||
    type === 'encharcamiento' ||
    type === 'tormenta'
  ) {
    return 'mal_tiempo';
  }
  return type;
}

export function getReportCategoryConfig(type: CitizenReportType): ReportCategoryConfig {
  const visualType = resolveReportVisualCategory(type);
  return (
    QUICK_REPORT_CATEGORIES.find((cat) => cat.id === visualType) ??
    QUICK_REPORT_CATEGORIES[9]
  );
}

export function getReportTypeLabel(type: CitizenReportType, subtype?: string | null): string {
  if (subtype && subtype.trim().length > 0) {
    const legacyLabel = LEGACY_WEATHER_LABELS[type];
    if (legacyLabel && legacyLabel.toLowerCase() === subtype.trim().toLowerCase()) {
      return legacyLabel;
    }
    const cat = getReportCategoryConfig(type);
    return `${cat.shortLabel} · ${subtype.trim()}`;
  }
  if (LEGACY_WEATHER_LABELS[type]) {
    return LEGACY_WEATHER_LABELS[type]!;
  }
  return getReportCategoryConfig(type).label;
}

/**
 * Generates an automatic, clear Spanish description so users can submit reports in 1-2 taps
 * without having to type on a keyboard while commuting.
 */
export function buildQuickReportDescription(params: {
  categoryId: CitizenReportType;
  subtypeLabel?: string | null;
  locality: string;
  customNote?: string;
}): string {
  const note = (params.customNote ?? '').trim();
  if (note.length >= 6) {
    return note.slice(0, 280);
  }
  const cat = getReportCategoryConfig(params.categoryId);
  const loc = params.locality.trim() || 'tu zona';
  const sub = (params.subtypeLabel ?? '').trim();
  if (note.length > 0) {
    return `${cat.label}${sub ? ` (${sub})` : ''} en ${loc}: ${note}`.slice(0, 280);
  }
  if (sub) {
    return `${cat.label}: ${sub} reportado en ${loc}.`.slice(0, 280);
  }
  return `${cat.label} reportado en ${loc}.`.slice(0, 280);
}

export function formatRelativeTimeEs(isoDate: string, nowMs: number = Date.now()): string {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return 'Reciente';
  const diffMin = Math.max(0, Math.round((nowMs - ts) / 60_000));
  if (diffMin < 1) return 'Ahora';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHrs = Math.round(diffMin / 60);
  if (diffHrs < 24) return `Hace ${diffHrs} h`;
  const diffDays = Math.round(diffHrs / 24);
  return `Hace ${diffDays} d`;
}
