export type VehicleType = 'moto' | 'carro';

export interface VehicleInfo {
  type: VehicleType;
  brand: string;
  model: string;
  displacementCc: string;
  plate?: string;
  year?: string;
}

export interface OdometerEntry {
  id: string;
  date: string; // YYYY-MM-DD
  km: number;
  note?: string;
}

export interface OdometerState {
  currentKm: number;
  updatedAt: string | null; // YYYY-MM-DD
  history: OdometerEntry[];
}

export interface OilChangeReminder {
  intervalKm: number;
  lastChangeKm: number;
  lastChangeDate: string | null; // YYYY-MM-DD
}

export interface VehicleDocuments {
  soatExpiryDate: string | null; // YYYY-MM-DD
  rtmExpiryDate: string | null; // YYYY-MM-DD
}

export interface MaintenanceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  type: string;
  km: number;
  costCop: number;
  notes?: string;
}

export type ExpenseCategory =
  | 'combustible'
  | 'mantenimiento'
  | 'soat_rtm'
  | 'parqueadero_peajes'
  | 'repuestos'
  | 'lavado'
  | 'otros';

export interface VehicleExpense {
  id: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  description: string;
  amountCop: number;
  linkedMaintenanceId?: string;
  linkedRefuelId?: string;
}

export type FuelType = 'corriente' | 'extra' | 'acpm';

export interface FuelRefuelRecord {
  id: string;
  date: string; // YYYY-MM-DD
  kmDriven: number;
  gallons: number;
  costCop: number;
  kmPerGallon: number | null;
  costPerKm: number | null;
  fuelType: FuelType;
}

export interface FuelTrackerState {
  trackingActive: boolean;
  currentTripKm: number;
  lastFillDate: string | null;
  lastFillCostCop: number;
  lastFillGallons: number;
  fuelType: FuelType;
  refuelHistory: FuelRefuelRecord[];
}

export interface FuelEfficiencyMetrics {
  currentTripKm: number;
  avgKmPerGallon: number | null;
  avgCostPerKm: number | null;
  liveTankKmPerGallon: number | null;
  liveTankCostPerKm: number | null;
  estimatedTripCostCop: number | null;
  lastKmPerGallon: number | null;
  totalTrackedKm: number;
  totalGallons: number;
  refuelCount: number;
}

export interface VehicleProfileState {
  vehicle: VehicleInfo;
  odometer: OdometerState;
  oilReminder: OilChangeReminder;
  documents: VehicleDocuments;
  maintenanceHistory: MaintenanceRecord[];
  expenses: VehicleExpense[];
  fuelTracker: FuelTrackerState;
}

export interface DocumentStatusResult {
  status: 'unconfigured' | 'valid' | 'expiring_soon' | 'expired';
  daysRemaining: number | null;
  label: string;
}

export interface OilChangeStatusResult {
  status: 'ok' | 'due_soon' | 'overdue';
  kmSinceChange: number;
  kmRemaining: number;
  nextDueKm: number;
  progressPct: number;
  label: string;
}

export interface ExpenseCategorySummary {
  category: ExpenseCategory;
  label: string;
  totalCop: number;
  pct: number;
  count: number;
}

export interface MonthlyExpenseSummary {
  yearMonth: string; // YYYY-MM
  monthTotalCop: number;
  count: number;
  byCategory: ExpenseCategorySummary[];
}

export const VEHICLE_STORAGE_KEY = 'nomelavo_vehicle_garage_v1';

export const FUEL_TYPE_LABELS: Record<FuelType, string> = {
  corriente: 'Corriente',
  extra: 'Extra',
  acpm: 'Diésel',
};

export const EXPENSE_CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; shortLabel: string; barClass: string; badgeClass: string }
> = {
  combustible: {
    label: 'Combustible',
    shortLabel: 'Gasolina',
    barClass: 'bg-sky-500',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  mantenimiento: {
    label: 'Mantenimiento',
    shortLabel: 'Taller',
    barClass: 'bg-indigo-500',
    badgeClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  },
  soat_rtm: {
    label: 'SOAT y Revisión',
    shortLabel: 'SOAT/RTM',
    barClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  parqueadero_peajes: {
    label: 'Parqueadero y peajes',
    shortLabel: 'Parq/Peaje',
    barClass: 'bg-amber-500',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  repuestos: {
    label: 'Repuestos y llantas',
    shortLabel: 'Repuestos',
    barClass: 'bg-violet-500',
    badgeClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  },
  lavado: {
    label: 'Lavado y estética',
    shortLabel: 'Lavado',
    barClass: 'bg-cyan-500',
    badgeClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
  },
  otros: {
    label: 'Otros gastos',
    shortLabel: 'Otros',
    barClass: 'bg-slate-500',
    badgeClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
  },
};

export const MAINTENANCE_PRESET_TYPES = [
  'Cambio de aceite',
  'Frenos / pastillas',
  'Kit de arrastre / cadena',
  'Llantas',
  'Sincronización / filtros',
  'Revisión general',
  'Batería / eléctrico',
] as const;

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentYearMonth(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) return getCurrentYearMonth();
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const shifted = new Date(year, monthIndex + deltaMonths, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`;
}

export function formatYearMonthLabel(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) return yearMonth;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const months = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ];
  const monthName = months[monthIndex] ?? match[2];
  return `${monthName} ${year}`;
}

export function createDefaultFuelTracker(): FuelTrackerState {
  return {
    trackingActive: false,
    currentTripKm: 0,
    lastFillDate: null,
    lastFillCostCop: 0,
    lastFillGallons: 0,
    fuelType: 'corriente',
    refuelHistory: [],
  };
}

export function createDefaultVehicleProfile(): VehicleProfileState {
  return {
    vehicle: {
      type: 'moto',
      brand: '',
      model: '',
      displacementCc: '',
      plate: '',
      year: '',
    },
    odometer: {
      currentKm: 0,
      updatedAt: null,
      history: [],
    },
    oilReminder: {
      intervalKm: 3000,
      lastChangeKm: 0,
      lastChangeDate: null,
    },
    documents: {
      soatExpiryDate: null,
      rtmExpiryDate: null,
    },
    maintenanceHistory: [],
    expenses: [],
    fuelTracker: createDefaultFuelTracker(),
  };
}

/**
 * Computes filtered GPS movement distance in km using the Haversine formula.
 * Rejects noisy fixes (accuracy > 80m), stationary jitter (< 15m), and GPS teleports (> 220 km/h or > 5 km).
 */
export function calculateGpsSegmentKm(
  prevLat: number,
  prevLng: number,
  nextLat: number,
  nextLng: number,
  accuracyMeters?: number | null,
  elapsedMs?: number | null
): number {
  if (
    !Number.isFinite(prevLat) ||
    !Number.isFinite(prevLng) ||
    !Number.isFinite(nextLat) ||
    !Number.isFinite(nextLng)
  ) {
    return 0;
  }

  if (typeof accuracyMeters === 'number' && Number.isFinite(accuracyMeters) && accuracyMeters > 80) {
    return 0;
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius km
  const dLat = toRad(nextLat - prevLat);
  const dLng = toRad(nextLng - prevLng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(prevLat)) *
      Math.cos(toRad(nextLat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distKm = R * c;

  // Ignore tiny GPS drift under 15 meters
  if (distKm < 0.015) return 0;

  // Guard against sudden single-fix GPS teleport glitches (> 5 km in one jump)
  if (distKm > 5) return 0;

  // Guard against physically impossible speeds (> 220 km/h) when elapsed time is meaningful
  if (typeof elapsedMs === 'number' && Number.isFinite(elapsedMs) && elapsedMs >= 500) {
    const speedKmh = distKm / (elapsedMs / 3_600_000);
    if (speedKmh > 220) return 0;
  }

  return Math.round(distKm * 1000) / 1000;
}

export function evaluateFuelEfficiency(fuel: FuelTrackerState): FuelEfficiencyMetrics {
  const currentTripKm = Math.max(0, Math.round((Number.isFinite(fuel.currentTripKm) ? fuel.currentTripKm : 0) * 100) / 100);

  let totalTrackedKm = 0;
  let totalGallons = 0;
  let totalCostWithKm = 0;
  let totalKmWithCost = 0;

  for (const rec of fuel.refuelHistory) {
    if (rec.kmDriven > 0 && rec.gallons > 0) {
      totalTrackedKm += rec.kmDriven;
      totalGallons += rec.gallons;
    }
    if (rec.kmDriven > 0 && rec.costCop > 0) {
      totalKmWithCost += rec.kmDriven;
      totalCostWithKm += rec.costCop;
    }
  }

  const avgKmPerGallon =
    totalTrackedKm > 0 && totalGallons > 0
      ? Math.round((totalTrackedKm / totalGallons) * 10) / 10
      : null;

  const avgCostPerKm =
    totalKmWithCost > 0 && totalCostWithKm > 0
      ? Math.round(totalCostWithKm / totalKmWithCost)
      : null;

  const liveTankKmPerGallon =
    currentTripKm >= 0.5 && fuel.lastFillGallons > 0
      ? Math.round((currentTripKm / fuel.lastFillGallons) * 10) / 10
      : null;

  const liveTankCostPerKm =
    currentTripKm >= 0.5 && fuel.lastFillCostCop > 0
      ? Math.round(fuel.lastFillCostCop / currentTripKm)
      : null;

  const lastWithYield = fuel.refuelHistory.find((r) => r.kmPerGallon !== null);
  const lastKmPerGallon = lastWithYield?.kmPerGallon ?? null;

  // Estimate money spent on the current GPS trip using historical COP/km average
  const estimatedTripCostCop =
    currentTripKm > 0 && avgCostPerKm !== null
      ? Math.round(currentTripKm * avgCostPerKm)
      : null;

  return {
    currentTripKm,
    avgKmPerGallon,
    avgCostPerKm,
    liveTankKmPerGallon,
    liveTankCostPerKm,
    estimatedTripCostCop,
    lastKmPerGallon,
    totalTrackedKm: Math.round(totalTrackedKm * 10) / 10,
    totalGallons: Math.round(totalGallons * 100) / 100,
    refuelCount: fuel.refuelHistory.length,
  };
}

export interface RecordRefuelInput {
  date: string;
  costCop: number;
  gallons: number;
  fuelType: FuelType;
  addToExpenses: boolean;
  syncOdometer: boolean;
  kmOverride?: number | null;
}

export function recordRefuelAndReset(
  state: VehicleProfileState,
  input: RecordRefuelInput
): VehicleProfileState {
  const safeCost = Math.max(0, Math.round(Number.isFinite(input.costCop) ? input.costCop : 0));
  const safeGallons =
    Number.isFinite(input.gallons) && input.gallons > 0
      ? Math.round(input.gallons * 100) / 100
      : 0;
  const kmDrivenRaw =
    typeof input.kmOverride === 'number' && Number.isFinite(input.kmOverride) && input.kmOverride >= 0
      ? input.kmOverride
      : state.fuelTracker.currentTripKm;
  const kmDriven = Math.round(kmDrivenRaw * 100) / 100;

  const kmPerGallon =
    kmDriven > 0 && safeGallons > 0 ? Math.round((kmDriven / safeGallons) * 10) / 10 : null;
  const costPerKm = kmDriven > 0 && safeCost > 0 ? Math.round(safeCost / kmDriven) : null;

  const refuelId = generateLocalId('fuel');
  const record: FuelRefuelRecord = {
    id: refuelId,
    date: input.date || getTodayIsoDate(),
    kmDriven,
    gallons: safeGallons,
    costCop: safeCost,
    kmPerGallon,
    costPerKm,
    fuelType: input.fuelType,
  };

  let nextExpenses = state.expenses;
  if (input.addToExpenses && safeCost > 0) {
    const labelParts = [
      `Tanqueada ${FUEL_TYPE_LABELS[input.fuelType]}`,
      safeGallons > 0 ? `${formatDecimalEs(safeGallons, 2)} gal` : '',
      kmDriven > 0 ? `${formatDecimalEs(kmDriven, 1)} km` : '',
    ].filter(Boolean);

    nextExpenses = [
      {
        id: generateLocalId('exp'),
        date: record.date,
        category: 'combustible',
        description: labelParts.join(' · '),
        amountCop: safeCost,
        linkedRefuelId: refuelId,
      },
      ...state.expenses,
    ];
  }

  let nextOdometer = state.odometer;
  const wholeKmToAdd = Math.round(kmDriven);
  if (input.syncOdometer && wholeKmToAdd >= 1) {
    const updatedKm = state.odometer.currentKm + wholeKmToAdd;
    nextOdometer = {
      currentKm: updatedKm,
      updatedAt: record.date,
      history: [
        {
          id: generateLocalId('km'),
          date: record.date,
          km: updatedKm,
          note: `Recorrido GPS tanqueada (+${wholeKmToAdd} km)`,
        },
        ...state.odometer.history,
      ].slice(0, 30),
    };
  }

  return {
    ...state,
    odometer: nextOdometer,
    expenses: nextExpenses,
    fuelTracker: {
      ...state.fuelTracker,
      currentTripKm: 0,
      lastFillDate: record.date,
      lastFillCostCop: safeCost,
      lastFillGallons: safeGallons,
      fuelType: input.fuelType,
      refuelHistory: [record, ...state.fuelTracker.refuelHistory].slice(0, 50),
    },
  };
}

export function resetFuelTripOnly(state: VehicleProfileState): VehicleProfileState {
  return {
    ...state,
    fuelTracker: {
      ...state.fuelTracker,
      currentTripKm: 0,
    },
  };
}

/**
 * Parses a YYYY-MM-DD calendar date safely at local midnight without UTC drift.
 */
export function parseLocalDateOnly(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function evaluateDocumentStatus(
  expiryDateIso: string | null | undefined,
  now: Date = new Date(),
  warningWindowDays = 30
): DocumentStatusResult {
  if (!expiryDateIso) {
    return {
      status: 'unconfigured',
      daysRemaining: null,
      label: 'Sin registrar',
    };
  }

  const expiry = parseLocalDateOnly(expiryDateIso);
  if (!expiry) {
    return {
      status: 'unconfigured',
      daysRemaining: null,
      label: 'Fecha inválida',
    };
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const diffMs = expiry.getTime() - today.getTime();
  const daysRemaining = Math.round(diffMs / 86_400_000);

  if (daysRemaining < 0) {
    const overdueDays = Math.abs(daysRemaining);
    return {
      status: 'expired',
      daysRemaining,
      label: overdueDays === 1 ? 'Vencido hace 1 día' : `Vencido hace ${overdueDays} días`,
    };
  }

  if (daysRemaining === 0) {
    return {
      status: 'expiring_soon',
      daysRemaining: 0,
      label: 'Vence hoy',
    };
  }

  if (daysRemaining <= warningWindowDays) {
    return {
      status: 'expiring_soon',
      daysRemaining,
      label: daysRemaining === 1 ? 'Vence mañana' : `Vence en ${daysRemaining} días`,
    };
  }

  return {
    status: 'valid',
    daysRemaining,
    label: `Vigente · ${daysRemaining} días`,
  };
}

export function evaluateOilChangeStatus(
  currentKm: number,
  reminder: OilChangeReminder
): OilChangeStatusResult {
  const safeCurrent = Math.max(0, Math.round(Number.isFinite(currentKm) ? currentKm : 0));
  const safeInterval = Math.max(500, Math.round(Number.isFinite(reminder.intervalKm) ? reminder.intervalKm : 3000));
  const safeLastChange = Math.max(0, Math.round(Number.isFinite(reminder.lastChangeKm) ? reminder.lastChangeKm : 0));

  const nextDueKm = safeLastChange + safeInterval;
  const kmSinceChange = Math.max(0, safeCurrent - safeLastChange);
  const kmRemaining = nextDueKm - safeCurrent;
  const rawProgress = (kmSinceChange / safeInterval) * 100;
  const progressPct = Math.max(0, Math.min(100, Math.round(rawProgress)));

  const soonThreshold = Math.max(300, Math.round(safeInterval * 0.15));

  if (kmRemaining <= 0) {
    const overdueKm = Math.abs(kmRemaining);
    return {
      status: 'overdue',
      kmSinceChange,
      kmRemaining,
      nextDueKm,
      progressPct: 100,
      label:
        overdueKm === 0
          ? 'Cambio de aceite requerido ahora'
          : `Pasado por ${formatKm(overdueKm)}`,
    };
  }

  if (kmRemaining <= soonThreshold) {
    return {
      status: 'due_soon',
      kmSinceChange,
      kmRemaining,
      nextDueKm,
      progressPct,
      label: `Faltan ${formatKm(kmRemaining)}`,
    };
  }

  return {
    status: 'ok',
    kmSinceChange,
    kmRemaining,
    nextDueKm,
    progressPct,
    label: `Al día · faltan ${formatKm(kmRemaining)}`,
  };
}

export function summarizeMonthlyExpenses(
  expenses: VehicleExpense[],
  yearMonth: string
): MonthlyExpenseSummary {
  const matching = expenses.filter((e) => typeof e.date === 'string' && e.date.startsWith(`${yearMonth}-`));
  const totals = new Map<ExpenseCategory, { totalCop: number; count: number }>();

  let monthTotalCop = 0;
  for (const exp of matching) {
    const safeAmount = Math.max(0, Math.round(Number.isFinite(exp.amountCop) ? exp.amountCop : 0));
    monthTotalCop += safeAmount;
    const prev = totals.get(exp.category) ?? { totalCop: 0, count: 0 };
    totals.set(exp.category, {
      totalCop: prev.totalCop + safeAmount,
      count: prev.count + 1,
    });
  }

  const byCategory: ExpenseCategorySummary[] = Array.from(totals.entries())
    .map(([category, agg]) => ({
      category,
      label: EXPENSE_CATEGORY_META[category]?.label ?? category,
      totalCop: agg.totalCop,
      count: agg.count,
      pct: monthTotalCop > 0 ? Math.round((agg.totalCop / monthTotalCop) * 100) : 0,
    }))
    .sort((a, b) => b.totalCop - a.totalCop);

  return {
    yearMonth,
    monthTotalCop,
    count: matching.length,
    byCategory,
  };
}

export function countUrgentVehicleAlerts(
  state: VehicleProfileState,
  now: Date = new Date()
): number {
  let count = 0;
  const soat = evaluateDocumentStatus(state.documents.soatExpiryDate, now);
  const rtm = evaluateDocumentStatus(state.documents.rtmExpiryDate, now);
  const oil = evaluateOilChangeStatus(state.odometer.currentKm, state.oilReminder);

  if (soat.status === 'expired' || soat.status === 'expiring_soon') count += 1;
  if (rtm.status === 'expired' || rtm.status === 'expiring_soon') count += 1;
  if (state.odometer.currentKm > 0 && (oil.status === 'overdue' || oil.status === 'due_soon')) {
    count += 1;
  }
  return count;
}

export function isVehicleRegistered(vehicle: VehicleInfo): boolean {
  return Boolean(vehicle.brand.trim() || vehicle.model.trim() || vehicle.displacementCc.trim());
}

export function formatVehicleSummaryTitle(vehicle: VehicleInfo): string {
  const parts = [vehicle.brand.trim(), vehicle.model.trim()].filter(Boolean);
  const base = parts.join(' ');
  const cc = vehicle.displacementCc.trim();
  if (base && cc) return `${base} · ${cc} cc`;
  if (base) return base;
  if (cc) return `${vehicle.type === 'moto' ? 'Moto' : 'Carro'} ${cc} cc`;
  return 'Sin vehículo registrado';
}

export function formatCop(amount: number): string {
  const safe = Math.round(Number.isFinite(amount) ? amount : 0);
  const sign = safe < 0 ? '-' : '';
  const digits = Math.abs(safe)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}$${digits}`;
}

export function formatKm(km: number): string {
  const safe = Math.round(Number.isFinite(km) ? km : 0);
  const sign = safe < 0 ? '-' : '';
  const digits = Math.abs(safe)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${digits} km`;
}

export function formatDecimalEs(value: number, decimals = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  const fixed = safe.toFixed(decimals);
  const [intPart, fracPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (!fracPart) return formattedInt;
  const trimmedFrac = decimals > 1 ? fracPart.replace(/0+$/, '') : fracPart;
  return trimmedFrac ? `${formattedInt},${trimmedFrac}` : formattedInt;
}

export function formatShortDisplayDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const parsed = parseLocalDateOnly(isoDate);
  if (!parsed) return isoDate;
  const monthsShort = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${parsed.getDate()} ${monthsShort[parsed.getMonth()]} ${parsed.getFullYear()}`;
}

export function parseVehicleProfileState(raw: unknown): VehicleProfileState {
  const defaults = createDefaultVehicleProfile();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<VehicleProfileState>;

  const type: VehicleType = obj.vehicle?.type === 'carro' ? 'carro' : 'moto';
  const vehicle: VehicleInfo = {
    type,
    brand: typeof obj.vehicle?.brand === 'string' ? obj.vehicle.brand : '',
    model: typeof obj.vehicle?.model === 'string' ? obj.vehicle.model : '',
    displacementCc: typeof obj.vehicle?.displacementCc === 'string' ? obj.vehicle.displacementCc : '',
    plate: typeof obj.vehicle?.plate === 'string' ? obj.vehicle.plate : '',
    year: typeof obj.vehicle?.year === 'string' ? obj.vehicle.year : '',
  };

  const currentKm =
    typeof obj.odometer?.currentKm === 'number' && Number.isFinite(obj.odometer.currentKm) && obj.odometer.currentKm >= 0
      ? Math.round(obj.odometer.currentKm)
      : 0;

  const history: OdometerEntry[] = Array.isArray(obj.odometer?.history)
    ? obj.odometer.history
        .filter(
          (entry): entry is OdometerEntry =>
            Boolean(entry) &&
            typeof entry.id === 'string' &&
            typeof entry.date === 'string' &&
            typeof entry.km === 'number' &&
            Number.isFinite(entry.km)
        )
        .slice(0, 50)
    : [];

  const intervalKm =
    typeof obj.oilReminder?.intervalKm === 'number' &&
    Number.isFinite(obj.oilReminder.intervalKm) &&
    obj.oilReminder.intervalKm >= 500
      ? Math.round(obj.oilReminder.intervalKm)
      : type === 'carro'
        ? 5000
        : 3000;

  const lastChangeKm =
    typeof obj.oilReminder?.lastChangeKm === 'number' &&
    Number.isFinite(obj.oilReminder.lastChangeKm) &&
    obj.oilReminder.lastChangeKm >= 0
      ? Math.round(obj.oilReminder.lastChangeKm)
      : 0;

  const maintenanceHistory: MaintenanceRecord[] = Array.isArray(obj.maintenanceHistory)
    ? obj.maintenanceHistory.filter(
        (rec): rec is MaintenanceRecord =>
          Boolean(rec) &&
          typeof rec.id === 'string' &&
          typeof rec.date === 'string' &&
          typeof rec.type === 'string' &&
          typeof rec.km === 'number' &&
          typeof rec.costCop === 'number'
      )
    : [];

  const validCategories = new Set<string>(Object.keys(EXPENSE_CATEGORY_META));
  const expenses: VehicleExpense[] = Array.isArray(obj.expenses)
    ? obj.expenses.filter(
        (exp): exp is VehicleExpense =>
          Boolean(exp) &&
          typeof exp.id === 'string' &&
          typeof exp.date === 'string' &&
          typeof exp.category === 'string' &&
          validCategories.has(exp.category) &&
          typeof exp.description === 'string' &&
          typeof exp.amountCop === 'number'
      )
    : [];

  const validFuelTypes = new Set<string>(['corriente', 'extra', 'acpm']);
  const rawFuel = obj.fuelTracker;
  const refuelHistory: FuelRefuelRecord[] = Array.isArray(rawFuel?.refuelHistory)
    ? rawFuel.refuelHistory
        .filter(
          (rec): rec is FuelRefuelRecord =>
            Boolean(rec) &&
            typeof rec.id === 'string' &&
            typeof rec.date === 'string' &&
            typeof rec.kmDriven === 'number' &&
            typeof rec.gallons === 'number' &&
            typeof rec.costCop === 'number'
        )
        .map((rec) => ({
          ...rec,
          fuelType: validFuelTypes.has(rec.fuelType) ? rec.fuelType : 'corriente',
          kmPerGallon: typeof rec.kmPerGallon === 'number' ? rec.kmPerGallon : null,
          costPerKm: typeof rec.costPerKm === 'number' ? rec.costPerKm : null,
        }))
        .slice(0, 50)
    : [];

  const fuelTracker: FuelTrackerState = {
    trackingActive: Boolean(rawFuel?.trackingActive),
    currentTripKm:
      typeof rawFuel?.currentTripKm === 'number' &&
      Number.isFinite(rawFuel.currentTripKm) &&
      rawFuel.currentTripKm >= 0
        ? Math.round(rawFuel.currentTripKm * 100) / 100
        : 0,
    lastFillDate: typeof rawFuel?.lastFillDate === 'string' ? rawFuel.lastFillDate : null,
    lastFillCostCop:
      typeof rawFuel?.lastFillCostCop === 'number' && Number.isFinite(rawFuel.lastFillCostCop)
        ? Math.max(0, Math.round(rawFuel.lastFillCostCop))
        : 0,
    lastFillGallons:
      typeof rawFuel?.lastFillGallons === 'number' && Number.isFinite(rawFuel.lastFillGallons)
        ? Math.max(0, Math.round(rawFuel.lastFillGallons * 100) / 100)
        : 0,
    fuelType:
      typeof rawFuel?.fuelType === 'string' && validFuelTypes.has(rawFuel.fuelType)
        ? (rawFuel.fuelType as FuelType)
        : 'corriente',
    refuelHistory,
  };

  return {
    vehicle,
    odometer: {
      currentKm,
      updatedAt: typeof obj.odometer?.updatedAt === 'string' ? obj.odometer.updatedAt : null,
      history,
    },
    oilReminder: {
      intervalKm,
      lastChangeKm,
      lastChangeDate:
        typeof obj.oilReminder?.lastChangeDate === 'string' ? obj.oilReminder.lastChangeDate : null,
    },
    documents: {
      soatExpiryDate:
        typeof obj.documents?.soatExpiryDate === 'string' ? obj.documents.soatExpiryDate : null,
      rtmExpiryDate:
        typeof obj.documents?.rtmExpiryDate === 'string' ? obj.documents.rtmExpiryDate : null,
    },
    maintenanceHistory,
    expenses,
    fuelTracker,
  };
}

export function loadVehicleProfileState(): VehicleProfileState {
  try {
    const raw = localStorage.getItem(VEHICLE_STORAGE_KEY);
    if (!raw) return createDefaultVehicleProfile();
    return parseVehicleProfileState(JSON.parse(raw));
  } catch {
    return createDefaultVehicleProfile();
  }
}

export function saveVehicleProfileState(state: VehicleProfileState): void {
  try {
    localStorage.setItem(VEHICLE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function generateLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
