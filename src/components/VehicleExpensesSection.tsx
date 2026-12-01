import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Fuel,
  Gauge,
  Navigation,
  Pause,
  Play,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  evaluateFuelEfficiency,
  EXPENSE_CATEGORY_META,
  formatCop,
  formatDecimalEs,
  formatShortDisplayDate,
  formatVehicleSummaryTitle,
  formatYearMonthLabel,
  FUEL_TYPE_LABELS,
  generateLocalId,
  getCurrentYearMonth,
  getTodayIsoDate,
  isVehicleRegistered,
  recordRefuelAndReset,
  resetFuelTripOnly,
  shiftYearMonth,
  summarizeMonthlyExpenses,
  type ExpenseCategory,
  type FuelType,
  type VehicleExpense,
  type VehicleProfileState,
} from '../utils/vehicleLogic';

export type FuelGpsTrackingStatus = 'idle' | 'locating' | 'tracking' | 'error';

interface VehicleExpensesSectionProps {
  state: VehicleProfileState;
  onChange: (next: VehicleProfileState) => void;
  fuelGpsStatus: FuelGpsTrackingStatus;
  fuelGpsError: string | null;
  onToggleFuelTracking: () => void;
  onResetFuelAnchor: () => void;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'combustible',
  'mantenimiento',
  'parqueadero_peajes',
  'soat_rtm',
  'repuestos',
  'lavado',
  'otros',
];

const FUEL_TYPES: FuelType[] = ['corriente', 'extra', 'acpm'];

export const VehicleExpensesSection: React.FC<VehicleExpensesSectionProps> = ({
  state,
  onChange,
  fuelGpsStatus,
  fuelGpsError,
  onToggleFuelTracking,
  onResetFuelAnchor,
}) => {
  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentYearMonth());
  const [category, setCategory] = useState<ExpenseCategory>('combustible');
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [dateInput, setDateInput] = useState(() => getTodayIsoDate());
  const [formError, setFormError] = useState<string | null>(null);

  // Gasoline refuel & reset inline form state
  const [showRefuelForm, setShowRefuelForm] = useState(false);
  const [refuelCostInput, setRefuelCostInput] = useState('');
  const [refuelGallonsInput, setRefuelGallonsInput] = useState('');
  const [refuelType, setRefuelType] = useState<FuelType>(state.fuelTracker.fuelType);
  const [refuelDate, setRefuelDate] = useState(() => getTodayIsoDate());
  const [addRefuelToExpenses, setAddRefuelToExpenses] = useState(true);
  const [syncRefuelOdometer, setSyncRefuelOdometer] = useState(true);
  const [refuelError, setRefuelError] = useState<string | null>(null);

  const summary = useMemo(
    () => summarizeMonthlyExpenses(state.expenses, selectedMonth),
    [state.expenses, selectedMonth]
  );

  const fuelMetrics = useMemo(
    () => evaluateFuelEfficiency(state.fuelTracker),
    [state.fuelTracker]
  );

  const monthExpenses = useMemo(
    () =>
      state.expenses
        .filter((e) => e.date.startsWith(`${selectedMonth}-`))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.expenses, selectedMonth]
  );

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = Math.round(Number(amountInput.replace(/[^0-9]/g, '')));
    if (!amountInput.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Ingresa un valor mayor a $0 COP.');
      return;
    }

    const safeDate = dateInput || getTodayIsoDate();
    const cleanDesc = description.trim() || EXPENSE_CATEGORY_META[category].label;

    const newExpense: VehicleExpense = {
      id: generateLocalId('exp'),
      date: safeDate,
      category,
      description: cleanDesc,
      amountCop: parsedAmount,
    };

    const expMonth = safeDate.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(expMonth)) {
      setSelectedMonth(expMonth);
    }

    setFormError(null);
    setAmountInput('');
    setDescription('');
    onChange({
      ...state,
      expenses: [newExpense, ...state.expenses],
    });
  };

  const handleDeleteExpense = (id: string) => {
    onChange({
      ...state,
      expenses: state.expenses.filter((item) => item.id !== id),
    });
  };

  const handleSubmitRefuel = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedCost = Math.round(Number(refuelCostInput.replace(/[^0-9]/g, '')));
    const parsedGallons = Number(refuelGallonsInput.replace(',', '.'));

    if (!refuelCostInput.trim() || !Number.isFinite(parsedCost) || parsedCost <= 0) {
      setRefuelError('Ingresa el valor de la tanqueada en COP.');
      return;
    }
    if (!refuelGallonsInput.trim() || !Number.isFinite(parsedGallons) || parsedGallons <= 0) {
      setRefuelError('Ingresa los galones tanqueados (ej. 2.5).');
      return;
    }

    const safeDate = refuelDate || getTodayIsoDate();
    const nextState = recordRefuelAndReset(state, {
      date: safeDate,
      costCop: parsedCost,
      gallons: parsedGallons,
      fuelType: refuelType,
      addToExpenses: addRefuelToExpenses,
      syncOdometer: syncRefuelOdometer,
    });

    const expMonth = safeDate.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(expMonth)) {
      setSelectedMonth(expMonth);
    }

    setRefuelError(null);
    setRefuelCostInput('');
    setRefuelGallonsInput('');
    setShowRefuelForm(false);
    onResetFuelAnchor();
    onChange(nextState);
  };

  const handleQuickResetTrip = () => {
    onResetFuelAnchor();
    onChange(resetFuelTripOnly(state));
  };

  const handleDeleteRefuel = (id: string) => {
    onChange({
      ...state,
      expenses: state.expenses.filter((exp) => exp.linkedRefuelId !== id),
      fuelTracker: {
        ...state.fuelTracker,
        refuelHistory: state.fuelTracker.refuelHistory.filter((rec) => rec.id !== id),
      },
    });
  };

  const vehicleSubtitle = isVehicleRegistered(state.vehicle)
    ? formatVehicleSummaryTitle(state.vehicle)
    : state.vehicle.type === 'carro'
      ? 'Tu carro'
      : 'Tu moto';

  const displayedYieldKmGal = fuelMetrics.avgKmPerGallon ?? fuelMetrics.liveTankKmPerGallon;
  const displayedCostPerKm = fuelMetrics.avgCostPerKm ?? fuelMetrics.liveTankCostPerKm;
  const displayedTripCost =
    fuelMetrics.estimatedTripCostCop ??
    (fuelMetrics.currentTripKm > 0 && state.fuelTracker.lastFillCostCop > 0
      ? state.fuelTracker.lastFillCostCop
      : null);

  return (
    <div className="space-y-4">
      {/* 1. Dedicated Gasoline & GPS Fuel Efficiency Section */}
      <section className="rounded-2xl liquid-glass-panel p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-full liquid-glass-blue text-white flex items-center justify-center shrink-0">
              <Fuel className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display truncate">
                Gasolina y rendimiento (GPS)
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300/80 truncate">
                Mide km recorridos desde tu última tanqueada
              </p>
            </div>
          </div>

          <span
            data-testid="fuel-gps-status-pill"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold shrink-0 ${
              state.fuelTracker.trackingActive && fuelGpsStatus !== 'error'
                ? 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : fuelGpsStatus === 'error'
                  ? 'bg-rose-500/18 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                  : 'bg-slate-500/12 text-slate-600 dark:text-slate-300 border border-slate-500/20'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                state.fuelTracker.trackingActive && fuelGpsStatus !== 'error'
                  ? 'bg-emerald-500 animate-pulse'
                  : fuelGpsStatus === 'error'
                    ? 'bg-rose-500'
                    : 'bg-slate-400'
              }`}
            />
            {state.fuelTracker.trackingActive
              ? fuelGpsStatus === 'locating'
                ? 'Buscando GPS'
                : fuelGpsStatus === 'error'
                  ? 'Sin señal GPS'
                  : 'GPS midiendo'
              : 'En pausa'}
          </span>
        </div>

        {/* Live GPS Trip Distance + Toggle */}
        <div className="flex items-center justify-between gap-3 rounded-xl liquid-glass-tile p-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Recorrido desde última tanqueada
            </p>
            <p
              data-testid="fuel-trip-km"
              className="text-2xl font-extrabold text-slate-900 dark:text-white font-display tabular-nums tracking-tight mt-0.5"
            >
              {formatDecimalEs(fuelMetrics.currentTripKm, 1)} km
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleFuelTracking}
            className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 ${
              state.fuelTracker.trackingActive
                ? 'liquid-glass-chip text-slate-800 dark:text-white'
                : 'liquid-glass-blue text-white'
            }`}
          >
            {state.fuelTracker.trackingActive ? (
              <>
                <Pause className="w-3.5 h-3.5" /> Pausar GPS
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" /> Medir con GPS
              </>
            )}
          </button>
        </div>

        {fuelGpsError && (
          <p role="alert" className="text-xs font-medium text-amber-700 dark:text-amber-300">
            {fuelGpsError}
          </p>
        )}

        {/* 3-Column Efficiency & Spend Metrics */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl liquid-glass-tile p-2.5 text-center">
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
              Rendimiento
            </p>
            <p
              data-testid="fuel-yield-metric"
              className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5"
            >
              {displayedYieldKmGal !== null ? `${formatDecimalEs(displayedYieldKmGal, 1)}` : '—'}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">km / gal</p>
          </div>

          <div className="rounded-xl liquid-glass-tile p-2.5 text-center">
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
              Costo por km
            </p>
            <p
              data-testid="fuel-cost-per-km"
              className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5"
            >
              {displayedCostPerKm !== null ? formatCop(displayedCostPerKm) : '—'}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">COP / km</p>
          </div>

          <div className="rounded-xl liquid-glass-tile p-2.5 text-center">
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
              Gasto viaje
            </p>
            <p
              data-testid="fuel-trip-cost"
              className="text-sm font-extrabold text-sky-700 dark:text-sky-300 tabular-nums mt-0.5"
            >
              {displayedTripCost !== null ? formatCop(displayedTripCost) : '—'}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">estimado</p>
          </div>
        </div>

        {/* Action buttons: Tanquear y reiniciar + Quick reset */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-expanded={showRefuelForm}
            onClick={() => {
              setRefuelDate(getTodayIsoDate());
              setRefuelError(null);
              setShowRefuelForm((prev) => !prev);
            }}
            className="flex-1 min-h-[38px] px-3.5 rounded-full liquid-glass-emerald text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Fuel className="w-3.5 h-3.5" />
            {showRefuelForm ? 'Cerrar tanqueada' : 'Tanquear y reiniciar'}
          </button>

          <button
            type="button"
            onClick={handleQuickResetTrip}
            disabled={fuelMetrics.currentTripKm === 0}
            aria-label="Reiniciar recorrido GPS a cero"
            className="min-h-[38px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 disabled:opacity-45 shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reiniciar
          </button>
        </div>

        {/* Refuel & Reset Form */}
        {showRefuelForm && (
          <form
            onSubmit={handleSubmitRefuel}
            className="rounded-xl liquid-glass-tile p-3 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-emerald-500" />
                Cerrar tanque ({formatDecimalEs(fuelMetrics.currentTripKm, 1)} km)
              </span>
              <div className="inline-flex rounded-full liquid-glass-chip p-0.5 gap-0.5">
                {FUEL_TYPES.map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    onClick={() => setRefuelType(ft)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition-all ${
                      refuelType === ft
                        ? 'liquid-glass-blue text-white'
                        : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {FUEL_TYPE_LABELS[ft]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label
                  htmlFor="refuel-cost-input"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Valor (COP)
                </label>
                <input
                  id="refuel-cost-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={refuelCostInput}
                  onChange={(e) => setRefuelCostInput(e.target.value)}
                  placeholder="Ej. 48000"
                  className="w-full h-9 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="refuel-gallons-input"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Galones
                </label>
                <input
                  id="refuel-gallons-input"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.1"
                  value={refuelGallonsInput}
                  onChange={(e) => setRefuelGallonsInput(e.target.value)}
                  placeholder="Ej. 2.8"
                  className="w-full h-9 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="refuel-date-input"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Fecha
                </label>
                <input
                  id="refuel-date-input"
                  type="date"
                  value={refuelDate}
                  onChange={(e) => setRefuelDate(e.target.value)}
                  className="w-full h-9 px-2 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addRefuelToExpenses}
                  onChange={(e) => setAddRefuelToExpenses(e.target.checked)}
                  className="w-4 h-4 rounded accent-sky-500"
                />
                <span>Registrar en gastos mensuales</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncRefuelOdometer}
                  onChange={(e) => setSyncRefuelOdometer(e.target.checked)}
                  className="w-4 h-4 rounded accent-sky-500"
                />
                <span>Sumar km recorridos al odómetro del vehículo</span>
              </label>
            </div>

            {refuelError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {refuelError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[38px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold"
            >
              Guardar tanqueada y reiniciar a 0 km
            </button>
          </form>
        )}

        {/* Recent Refuels History */}
        {state.fuelTracker.refuelHistory.length > 0 && (
          <div className="pt-2 border-t border-slate-900/10 dark:border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-sky-500" />
                Historial de tanqueadas ({state.fuelTracker.refuelHistory.length})
              </span>
            </div>

            <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
              {state.fuelTracker.refuelHistory.slice(0, 6).map((rec) => (
                <li
                  key={rec.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl liquid-glass-tile"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap text-xs">
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatCop(rec.costCop)}
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                        · {formatDecimalEs(rec.gallons, 2)} gal · {FUEL_TYPE_LABELS[rec.fuelType]}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {formatShortDisplayDate(rec.date)}
                      {rec.kmDriven > 0 ? ` · ${formatDecimalEs(rec.kmDriven, 1)} km` : ''}
                      {rec.kmPerGallon !== null
                        ? ` · ${formatDecimalEs(rec.kmPerGallon, 1)} km/gal`
                        : ''}
                      {rec.costPerKm !== null ? ` · ${formatCop(rec.costPerKm)}/km` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteRefuel(rec.id)}
                    aria-label={`Eliminar tanqueada ${formatShortDisplayDate(rec.date)}`}
                    className="w-7 h-7 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 2. Monthly Hero Summary */}
      <section className="rounded-2xl liquid-glass-panel p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Wallet className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display truncate">
                Gastos mensuales
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300/80 truncate">
                {vehicleSubtitle}
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1 rounded-full liquid-glass-chip p-1 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftYearMonth(m, -1))}
              aria-label="Mes anterior"
              className="w-7 h-7 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap">
              {formatYearMonthLabel(selectedMonth)}
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonth((m) => shiftYearMonth(m, 1))}
              aria-label="Mes siguiente"
              className="w-7 h-7 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <p
            data-testid="monthly-expense-total"
            className="text-3xl font-extrabold text-slate-900 dark:text-white font-display tabular-nums tracking-tight"
          >
            {formatCop(summary.monthTotalCop)}
          </p>
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
            {summary.count} {summary.count === 1 ? 'gasto' : 'gastos'}
          </span>
        </div>

        {/* Category breakdown bars */}
        {summary.byCategory.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-900/10 dark:border-white/10">
            {summary.byCategory.map((cat) => {
              const meta = EXPENSE_CATEGORY_META[cat.category];
              return (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-100">
                      {cat.label}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatCop(cat.totalCop)}{' '}
                      <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        ({cat.pct}%)
                      </span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${meta.barClass}`}
                      style={{ width: `${Math.max(4, cat.pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Add other expense form */}
      <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Plus className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
            Registrar otro gasto
          </h3>
        </div>

        <form onSubmit={handleAddExpense} className="space-y-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categoría del gasto">
            {EXPENSE_CATEGORIES.map((catKey) => {
              const meta = EXPENSE_CATEGORY_META[catKey];
              const active = category === catKey;
              return (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setCategory(catKey)}
                  className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold transition-all ${
                    active
                      ? 'liquid-glass-blue text-white'
                      : 'liquid-glass-chip text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="expense-amount"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Valor (COP)
              </label>
              <input
                id="expense-amount"
                type="number"
                inputMode="numeric"
                min={1}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="Ej. 45000"
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="expense-date"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Fecha
              </label>
              <input
                id="expense-date"
                type="date"
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                className="w-full h-10 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="expense-description"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Descripción (opcional)
              </label>
              <input
                id="expense-description"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Tanqueada corriente, parqueadero centro, peaje..."
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
              />
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {formError}
            </p>
          )}

          <button
            type="submit"
            className="w-full min-h-[40px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Agregar gasto
          </button>
        </form>
      </section>

      {/* 4. Monthly expense items */}
      <section className="rounded-2xl liquid-glass-panel p-4 space-y-2.5">
        <div className="flex items-center gap-2">
          <Receipt className="w-4 h-4 text-slate-600 dark:text-slate-300" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
            Movimientos de {formatYearMonthLabel(selectedMonth)}
          </h3>
        </div>

        {monthExpenses.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-300/80 py-1">
            No hay gastos registrados en este mes. Registra gasolina, lavados, peajes o mantenimientos.
          </p>
        ) : (
          <ul className="space-y-2">
            {monthExpenses.map((exp) => {
              const meta = EXPENSE_CATEGORY_META[exp.category];
              return (
                <li
                  key={exp.id}
                  className="flex items-center justify-between gap-2.5 p-3 rounded-xl liquid-glass-tile"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${meta.badgeClass}`}
                      >
                        {meta.shortLabel}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatShortDisplayDate(exp.date)}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-1">
                      {exp.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCop(exp.amountCop)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteExpense(exp.id)}
                      aria-label={`Eliminar gasto ${exp.description}`}
                      className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
