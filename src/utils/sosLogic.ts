export type SosAlertType = 'accidente' | 'varada' | 'emergencia_medica' | 'moto_robada';

export interface SosAlert {
  id: string;
  type: SosAlertType;
  locality: string;
  latitude: number;
  longitude: number;
  description: string;
  motorcycleModel: string | null;
  plate: string | null;
  contactPhone: string | null;
  createdAt: string;
}

export interface SosValidationResult {
  valid: boolean;
  error?: string;
}

const ALLOWED_SOS_TYPES: ReadonlySet<string> = new Set([
  'accidente',
  'varada',
  'emergencia_medica',
  'moto_robada',
]);

const LOCAL_SOS_KEY = 'nomelavo_sos_alerts_v1';

export function normalizePlate(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function validateSosAlertInput(input: {
  type?: unknown;
  locality?: unknown;
  description?: unknown;
  motorcycleModel?: unknown;
  plate?: unknown;
  contactPhone?: unknown;
}): SosValidationResult {
  if (typeof input.type !== 'string' || !ALLOWED_SOS_TYPES.has(input.type)) {
    return { valid: false, error: 'Selecciona un tipo de emergencia válido.' };
  }

  if (typeof input.locality !== 'string') {
    return { valid: false, error: 'Indica la localidad o zona aproximada.' };
  }
  const locality = input.locality.trim();
  if (locality.length < 2 || locality.length > 80) {
    return { valid: false, error: 'Indica una localidad válida (entre 2 y 80 caracteres).' };
  }

  if (typeof input.description !== 'string') {
    return { valid: false, error: 'Agrega detalles breves de lo ocurrido (mínimo 6 caracteres).' };
  }
  const desc = input.description.trim();
  if (desc.length < 6) {
    return { valid: false, error: 'Agrega detalles breves de lo ocurrido (mínimo 6 caracteres).' };
  }
  if (desc.length > 300) {
    return { valid: false, error: 'La descripción no puede superar 300 caracteres.' };
  }

  if (input.type === 'moto_robada') {
    const cleanPlate = normalizePlate(input.plate);
    if (cleanPlate.length < 5 || cleanPlate.length > 8) {
      return { valid: false, error: 'Ingresa una placa válida (ej. ABC12D).' };
    }
    const model = typeof input.motorcycleModel === 'string' ? input.motorcycleModel.trim() : '';
    if (model.length < 3 || model.length > 80) {
      return { valid: false, error: 'Indica la marca, modelo y color de la moto (ej. Yamaha FZ Negra).' };
    }
  } else if (typeof input.motorcycleModel === 'string' && input.motorcycleModel.trim().length > 80) {
    return { valid: false, error: 'El nombre de la moto no puede superar 80 caracteres.' };
  }

  if (typeof input.contactPhone === 'string' && input.contactPhone.trim().length > 24) {
    return { valid: false, error: 'El número de contacto es demasiado largo.' };
  }

  return { valid: true };
}

export function getSosCategoryMeta(type: SosAlertType): {
  label: string;
  shortLabel: string;
  badgeTone: string;
} {
  switch (type) {
    case 'accidente':
      return {
        label: 'Accidente · Ayuda urgente',
        shortLabel: 'Accidente',
        badgeTone: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/25',
      };
    case 'emergencia_medica':
      return {
        label: 'Emergencia médica',
        shortLabel: 'Médica',
        badgeTone: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25',
      };
    case 'varada':
      return {
        label: 'Varada · Apoyo mecánico',
        shortLabel: 'Varada',
        badgeTone: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/25',
      };
    case 'moto_robada':
      return {
        label: 'Alerta · Moto robada',
        shortLabel: 'Moto robada',
        badgeTone: 'bg-red-600 text-white border-red-400/40',
      };
  }
}

export function loadLocalSosAlerts(): SosAlert[] {
  try {
    const raw = localStorage.getItem(LOCAL_SOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SosAlert[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalSosAlerts(alerts: SosAlert[]): void {
  try {
    localStorage.setItem(LOCAL_SOS_KEY, JSON.stringify(alerts.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}

export function addLocalSosAlert(payload: Omit<SosAlert, 'id' | 'createdAt'>): SosAlert[] {
  const created: SosAlert = {
    ...payload,
    id: `sos-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    plate: payload.plate ? normalizePlate(payload.plate) : null,
    createdAt: new Date().toISOString(),
  };
  const next = [created, ...loadLocalSosAlerts()].slice(0, 30);
  saveLocalSosAlerts(next);
  return next;
}

export function deleteLocalSosAlert(id: string): SosAlert[] {
  const next = loadLocalSosAlerts().filter((a) => a.id !== id);
  saveLocalSosAlerts(next);
  return next;
}
