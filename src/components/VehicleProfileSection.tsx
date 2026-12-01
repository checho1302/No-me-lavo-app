import React, { useState } from 'react';
import {
  AlertTriangle,
  Bike,
  CalendarClock,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  Edit3,
  Gauge,
  History,
  Plus,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  evaluateDocumentStatus,
  evaluateOilChangeStatus,
  formatCop,
  formatKm,
  formatShortDisplayDate,
  formatVehicleSummaryTitle,
  generateLocalId,
  getTodayIsoDate,
  isVehicleRegistered,
  MAINTENANCE_PRESET_TYPES,
  type DocumentStatusResult,
  type MaintenanceRecord,
  type VehicleExpense,
  type VehicleProfileState,
  type VehicleType,
} from '../utils/vehicleLogic';

interface VehicleProfileSectionProps {
  state: VehicleProfileState;
  onChange: (next: VehicleProfileState) => void;
}

function getDocumentBadgeClasses(status: DocumentStatusResult['status']): string {
  switch (status) {
    case 'valid':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25';
    case 'expiring_soon':
      return 'bg-amber-500/18 text-amber-800 dark:text-amber-200 border border-amber-500/30';
    case 'expired':
      return 'bg-rose-500/18 text-rose-700 dark:text-rose-300 border border-rose-500/30';
    default:
      return 'bg-slate-500/12 text-slate-600 dark:text-slate-300 border border-slate-500/15';
  }
}

export const VehicleProfileSection: React.FC<VehicleProfileSectionProps> = ({
  state,
  onChange,
}) => {
  const registered = isVehicleRegistered(state.vehicle);
  const [editingVehicle, setEditingVehicle] = useState(!registered);
  const [vehicleType, setVehicleType] = useState<VehicleType>(state.vehicle.type);
  const [brand, setBrand] = useState(state.vehicle.brand);
  const [model, setModel] = useState(state.vehicle.model);
  const [displacementCc, setDisplacementCc] = useState(state.vehicle.displacementCc);
  const [plate, setPlate] = useState(state.vehicle.plate ?? '');
  const [vehicleError, setVehicleError] = useState<string | null>(null);

  // Odometer local state
  const [kmInput, setKmInput] = useState(
    state.odometer.currentKm > 0 ? String(state.odometer.currentKm) : ''
  );
  const [kmError, setKmError] = useState<string | null>(null);
  const [showKmHistory, setShowKmHistory] = useState(false);

  // Oil change config disclosure
  const [editingOil, setEditingOil] = useState(false);
  const [oilIntervalInput, setOilIntervalInput] = useState(String(state.oilReminder.intervalKm));
  const [oilLastKmInput, setOilLastKmInput] = useState(String(state.oilReminder.lastChangeKm));
  const [oilError, setOilError] = useState<string | null>(null);

  // Maintenance form state
  const [showMaintForm, setShowMaintForm] = useState(false);
  const [maintType, setMaintType] = useState<string>(MAINTENANCE_PRESET_TYPES[0]);
  const [maintDate, setMaintDate] = useState(getTodayIsoDate());
  const [maintKm, setMaintKm] = useState(
    state.odometer.currentKm > 0 ? String(state.odometer.currentKm) : ''
  );
  const [maintCost, setMaintCost] = useState('');
  const [maintNotes, setMaintNotes] = useState('');
  const [syncToExpenses, setSyncToExpenses] = useState(true);
  const [maintError, setMaintError] = useState<string | null>(null);

  const oilStatus = evaluateOilChangeStatus(state.odometer.currentKm, state.oilReminder);
  const soatStatus = evaluateDocumentStatus(state.documents.soatExpiryDate);
  const rtmStatus = evaluateDocumentStatus(state.documents.rtmExpiryDate);

  const handleSaveVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedBrand = brand.trim();
    const trimmedModel = model.trim();
    const trimmedCc = displacementCc.trim().replace(/[^0-9]/g, '');

    if (!trimmedBrand || !trimmedModel) {
      setVehicleError('Ingresa al menos la marca y el modelo.');
      return;
    }
    if (!trimmedCc || Number(trimmedCc) <= 0) {
      setVehicleError('Ingresa un cilindraje válido en cc (ej. 150, 321, 1600).');
      return;
    }

    const recommendedInterval =
      state.oilReminder.lastChangeDate === null && state.oilReminder.lastChangeKm === 0
        ? vehicleType === 'carro'
          ? 5000
          : 3000
        : state.oilReminder.intervalKm;

    setVehicleError(null);
    setOilIntervalInput(String(recommendedInterval));
    onChange({
      ...state,
      vehicle: {
        ...state.vehicle,
        type: vehicleType,
        brand: trimmedBrand,
        model: trimmedModel,
        displacementCc: trimmedCc,
        plate: plate.trim().toUpperCase(),
      },
      oilReminder: {
        ...state.oilReminder,
        intervalKm: recommendedInterval,
      },
    });
    setEditingVehicle(false);
  };

  const applyNewOdometer = (nextKm: number, note?: string) => {
    const today = getTodayIsoDate();
    const entry = {
      id: generateLocalId('km'),
      date: today,
      km: nextKm,
      note,
    };
    setKmInput(String(nextKm));
    setMaintKm(String(nextKm));
    setKmError(null);
    onChange({
      ...state,
      odometer: {
        currentKm: nextKm,
        updatedAt: today,
        history: [entry, ...state.odometer.history].slice(0, 30),
      },
    });
  };

  const handleUpdateOdometer = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(kmInput.replace(/[^0-9]/g, ''));
    if (!kmInput.trim() || !Number.isFinite(parsed) || parsed < 0) {
      setKmError('Ingresa un kilometraje válido.');
      return;
    }
    applyNewOdometer(Math.round(parsed), 'Actualización manual');
  };

  const handleQuickAddKm = (delta: number) => {
    applyNewOdometer(state.odometer.currentKm + delta, `Sumados +${delta} km`);
  };

  const handleSaveOilConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const interval = Number(oilIntervalInput.replace(/[^0-9]/g, ''));
    const lastKm = Number(oilLastKmInput.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(interval) || interval < 500) {
      setOilError('El intervalo mínimo es de 500 km.');
      return;
    }
    if (!Number.isFinite(lastKm) || lastKm < 0) {
      setOilError('Ingresa un kilometraje de último cambio válido.');
      return;
    }
    setOilError(null);
    onChange({
      ...state,
      oilReminder: {
        ...state.oilReminder,
        intervalKm: Math.round(interval),
        lastChangeKm: Math.round(lastKm),
      },
    });
    setEditingOil(false);
  };

  const handleQuickLogOilChange = () => {
    const today = getTodayIsoDate();
    const km = state.odometer.currentKm;
    const record: MaintenanceRecord = {
      id: generateLocalId('mnt'),
      date: today,
      type: 'Cambio de aceite',
      km,
      costCop: 0,
      notes: 'Registrado desde recordatorio de aceite',
    };
    setOilLastKmInput(String(km));
    onChange({
      ...state,
      oilReminder: {
        ...state.oilReminder,
        lastChangeKm: km,
        lastChangeDate: today,
      },
      maintenanceHistory: [record, ...state.maintenanceHistory],
    });
  };

  const handleUpdateDocumentDate = (field: 'soatExpiryDate' | 'rtmExpiryDate', value: string) => {
    onChange({
      ...state,
      documents: {
        ...state.documents,
        [field]: value || null,
      },
    });
  };

  const handleAddMaintenance = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanType = maintType.trim();
    if (!cleanType) {
      setMaintError('Describe el mantenimiento realizado.');
      return;
    }
    const parsedKm = maintKm.trim()
      ? Math.max(0, Math.round(Number(maintKm.replace(/[^0-9]/g, '')) || 0))
      : state.odometer.currentKm;
    const parsedCost = maintCost.trim()
      ? Math.max(0, Math.round(Number(maintCost.replace(/[^0-9]/g, '')) || 0))
      : 0;
    const safeDate = maintDate || getTodayIsoDate();

    const recordId = generateLocalId('mnt');
    const newRecord: MaintenanceRecord = {
      id: recordId,
      date: safeDate,
      type: cleanType,
      km: parsedKm,
      costCop: parsedCost,
      notes: maintNotes.trim() || undefined,
    };

    const nextOdometer =
      parsedKm > state.odometer.currentKm
        ? {
            currentKm: parsedKm,
            updatedAt: safeDate,
            history: [
              { id: generateLocalId('km'), date: safeDate, km: parsedKm, note: cleanType },
              ...state.odometer.history,
            ].slice(0, 30),
          }
        : state.odometer;

    const isOilService = cleanType.toLowerCase().includes('aceite');
    const nextOilReminder =
      isOilService && parsedKm >= state.oilReminder.lastChangeKm
        ? {
            ...state.oilReminder,
            lastChangeKm: parsedKm,
            lastChangeDate: safeDate,
          }
        : state.oilReminder;

    let nextExpenses: VehicleExpense[] = state.expenses;
    if (syncToExpenses && parsedCost > 0) {
      nextExpenses = [
        {
          id: generateLocalId('exp'),
          date: safeDate,
          category: 'mantenimiento',
          description: cleanType,
          amountCop: parsedCost,
          linkedMaintenanceId: recordId,
        },
        ...state.expenses,
      ];
    }

    if (parsedKm > state.odometer.currentKm) {
      setKmInput(String(parsedKm));
    }
    if (isOilService) {
      setOilLastKmInput(String(parsedKm));
    }

    setMaintError(null);
    setMaintCost('');
    setMaintNotes('');
    setShowMaintForm(false);

    onChange({
      ...state,
      odometer: nextOdometer,
      oilReminder: nextOilReminder,
      maintenanceHistory: [newRecord, ...state.maintenanceHistory].sort((a, b) =>
        b.date.localeCompare(a.date)
      ),
      expenses: nextExpenses,
    });
  };

  const handleDeleteMaintenance = (id: string) => {
    onChange({
      ...state,
      maintenanceHistory: state.maintenanceHistory.filter((item) => item.id !== id),
      expenses: state.expenses.filter((exp) => exp.linkedMaintenanceId !== id),
    });
  };

  const sortedMaintenance = [...state.maintenanceHistory].sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  return (
    <div className="space-y-4">
      {/* 1. Datos del vehículo (Marca, Modelo, Cilindraje) */}
      <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full liquid-glass-blue text-white flex items-center justify-center shrink-0">
              {state.vehicle.type === 'carro' ? (
                <Car className="w-4 h-4" />
              ) : (
                <Bike className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display truncate">
                {registered ? formatVehicleSummaryTitle(state.vehicle) : 'Registra tu vehículo'}
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300/80 truncate">
                {registered
                  ? `${state.vehicle.type === 'moto' ? 'Motocicleta' : 'Automóvil'}${
                      state.vehicle.plate ? ` · Placa ${state.vehicle.plate}` : ''
                    }`
                  : 'Marca, modelo y cilindraje para llevar el control'}
              </p>
            </div>
          </div>

          {registered && (
            <button
              type="button"
              onClick={() => {
                setVehicleType(state.vehicle.type);
                setBrand(state.vehicle.brand);
                setModel(state.vehicle.model);
                setDisplacementCc(state.vehicle.displacementCc);
                setPlate(state.vehicle.plate ?? '');
                setVehicleError(null);
                setEditingVehicle((prev) => !prev);
              }}
              className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {editingVehicle ? 'Cancelar' : 'Editar'}
            </button>
          )}
        </div>

        {editingVehicle && (
          <form onSubmit={handleSaveVehicle} className="space-y-3 pt-1">
            {/* Tipo: Moto / Carro */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full liquid-glass-chip">
              <button
                type="button"
                onClick={() => setVehicleType('moto')}
                className={`min-h-[34px] rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all ${
                  vehicleType === 'moto'
                    ? 'liquid-glass-blue text-white'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <Bike className="w-3.5 h-3.5" /> Moto
              </button>
              <button
                type="button"
                onClick={() => setVehicleType('carro')}
                className={`min-h-[34px] rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all ${
                  vehicleType === 'carro'
                    ? 'liquid-glass-blue text-white'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <Car className="w-3.5 h-3.5" /> Carro
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="vehicle-brand"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Marca
                </label>
                <input
                  id="vehicle-brand"
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder={vehicleType === 'moto' ? 'Ej. Yamaha, Bajaj, AKT' : 'Ej. Mazda, Chevrolet'}
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="vehicle-model"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Modelo
                </label>
                <input
                  id="vehicle-model"
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={vehicleType === 'moto' ? 'Ej. MT-03, Pulsar NS200' : 'Ej. Mazda 3, Onix'}
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="vehicle-cc"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Cilindraje (cc)
                </label>
                <input
                  id="vehicle-cc"
                  type="number"
                  inputMode="numeric"
                  min={50}
                  max={8000}
                  value={displacementCc}
                  onChange={(e) => setDisplacementCc(e.target.value)}
                  placeholder={vehicleType === 'moto' ? 'Ej. 200' : 'Ej. 1600'}
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="vehicle-plate"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Placa (opcional)
                </label>
                <input
                  id="vehicle-plate"
                  type="text"
                  maxLength={8}
                  value={plate}
                  onChange={(e) => setPlate(e.target.value.toUpperCase())}
                  placeholder={vehicleType === 'moto' ? 'Ej. ABC12D' : 'Ej. ABC123'}
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm uppercase text-slate-900 dark:text-white placeholder:text-slate-400 outline-none font-mono"
                />
              </div>
            </div>

            {vehicleError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {vehicleError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[40px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              Guardar vehículo
            </button>
          </form>
        )}
      </section>

      {/* 2. Control de kilometraje */}
      <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
              Control de kilometraje
            </h3>
          </div>
          {state.odometer.updatedAt && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Act. {formatShortDisplayDate(state.odometer.updatedAt)}
            </span>
          )}
        </div>

        <div className="flex items-baseline justify-between gap-3">
          <p
            data-testid="current-odometer-value"
            className="text-2xl font-extrabold text-slate-900 dark:text-white font-display tabular-nums tracking-tight"
          >
            {formatKm(state.odometer.currentKm)}
          </p>
          <div className="flex items-center gap-1.5">
            {[50, 100, 500].map((delta) => (
              <button
                key={delta}
                type="button"
                onClick={() => handleQuickAddKm(delta)}
                aria-label={`Sumar ${delta} kilómetros`}
                className="min-h-[30px] px-2.5 rounded-full liquid-glass-chip text-[11px] font-semibold text-sky-700 dark:text-sky-300 tabular-nums"
              >
                +{delta}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleUpdateOdometer} className="flex items-center gap-2">
          <label htmlFor="odometer-km-input" className="sr-only">
            Kilometraje actual
          </label>
          <input
            id="odometer-km-input"
            type="number"
            inputMode="numeric"
            min={0}
            value={kmInput}
            onChange={(e) => setKmInput(e.target.value)}
            placeholder="Ingresa kilometraje actual"
            className="flex-1 h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none tabular-nums"
          />
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold shrink-0"
          >
            Actualizar
          </button>
        </form>

        {kmError && (
          <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {kmError}
          </p>
        )}

        {state.odometer.history.length > 0 && (
          <div>
            <button
              type="button"
              aria-expanded={showKmHistory}
              onClick={() => setShowKmHistory((prev) => !prev)}
              className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
            >
              <History className="w-3.5 h-3.5" />
              Registros recientes ({state.odometer.history.length})
              {showKmHistory ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
            {showKmHistory && (
              <ul className="mt-2 space-y-1.5 max-h-32 overflow-y-auto pr-1">
                {state.odometer.history.slice(0, 8).map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between text-xs px-3 py-1.5 rounded-xl liquid-glass-tile"
                  >
                    <span className="text-slate-600 dark:text-slate-300 truncate">
                      {formatShortDisplayDate(entry.date)}
                      {entry.note ? ` · ${entry.note}` : ''}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white tabular-nums shrink-0 ml-2">
                      {formatKm(entry.km)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* 3. Recordatorio de cambio de aceite */}
      <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Droplets className="w-4 h-4 text-amber-500 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
              Cambio de aceite
            </h3>
          </div>
          <span
            data-testid="oil-status-badge"
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
              oilStatus.status === 'overdue'
                ? 'bg-rose-500/18 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                : oilStatus.status === 'due_soon'
                  ? 'bg-amber-500/18 text-amber-800 dark:text-amber-200 border border-amber-500/30'
                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
            }`}
          >
            {oilStatus.status === 'overdue'
              ? 'Vencido'
              : oilStatus.status === 'due_soon'
                ? 'Próximo'
                : 'Al día'}
          </span>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              {oilStatus.label}
            </span>
            <span className="text-slate-600 dark:text-slate-300 tabular-nums">
              Próx. a los {formatKm(oilStatus.nextDueKm)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-900/10 dark:bg-white/12 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                oilStatus.status === 'overdue'
                  ? 'bg-rose-500'
                  : oilStatus.status === 'due_soon'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
              }`}
              style={{ width: `${oilStatus.progressPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span>Último cambio: {formatKm(state.oilReminder.lastChangeKm)}</span>
            <span>Cada {formatKm(state.oilReminder.intervalKm)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={handleQuickLogOilChange}
            className="flex-1 min-h-[36px] px-3 rounded-full liquid-glass-emerald text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Ya cambié el aceite
          </button>
          <button
            type="button"
            aria-expanded={editingOil}
            onClick={() => {
              setOilIntervalInput(String(state.oilReminder.intervalKm));
              setOilLastKmInput(String(state.oilReminder.lastChangeKm));
              setOilError(null);
              setEditingOil((prev) => !prev);
            }}
            className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            {editingOil ? 'Cerrar' : 'Configurar'}
          </button>
        </div>

        {editingOil && (
          <form onSubmit={handleSaveOilConfig} className="pt-2 border-t border-slate-900/10 dark:border-white/10 space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="oil-interval-km"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Intervalo (km)
                </label>
                <input
                  id="oil-interval-km"
                  type="number"
                  inputMode="numeric"
                  min={500}
                  step={500}
                  value={oilIntervalInput}
                  onChange={(e) => setOilIntervalInput(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="oil-last-km"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Último cambio (km)
                </label>
                <input
                  id="oil-last-km"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={oilLastKmInput}
                  onChange={(e) => setOilLastKmInput(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none tabular-nums"
                />
              </div>
            </div>
            {oilError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {oilError}
              </p>
            )}
            <button
              type="submit"
              className="w-full min-h-[36px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold"
            >
              Guardar recordatorio
            </button>
          </form>
        )}
      </section>

      {/* 4. Vencimiento de SOAT y Revisión técnico-mecánica */}
      <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
            Documentos obligatorios
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* SOAT */}
          <div className="rounded-xl liquid-glass-tile p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="soat-expiry-date"
                className="text-xs font-bold text-slate-900 dark:text-white"
              >
                Vencimiento SOAT
              </label>
              {soatStatus.status === 'expired' || soatStatus.status === 'expiring_soon' ? (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              ) : (
                <CalendarClock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
            </div>
            <input
              id="soat-expiry-date"
              type="date"
              value={state.documents.soatExpiryDate ?? ''}
              onChange={(e) => handleUpdateDocumentDate('soatExpiryDate', e.target.value)}
              className="w-full h-9 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
            />
            <span
              data-testid="soat-status-badge"
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${getDocumentBadgeClasses(
                soatStatus.status
              )}`}
            >
              {soatStatus.label}
            </span>
          </div>

          {/* Revisión técnico-mecánica */}
          <div className="rounded-xl liquid-glass-tile p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="rtm-expiry-date"
                className="text-xs font-bold text-slate-900 dark:text-white"
              >
                Revisión técnico-mecánica
              </label>
              {rtmStatus.status === 'expired' || rtmStatus.status === 'expiring_soon' ? (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              ) : (
                <CalendarClock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
            </div>
            <input
              id="rtm-expiry-date"
              type="date"
              value={state.documents.rtmExpiryDate ?? ''}
              onChange={(e) => handleUpdateDocumentDate('rtmExpiryDate', e.target.value)}
              className="w-full h-9 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
            />
            <span
              data-testid="rtm-status-badge"
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${getDocumentBadgeClasses(
                rtmStatus.status
              )}`}
            >
              {rtmStatus.label}
            </span>
          </div>
        </div>
      </section>

      {/* 5. Historial de mantenimiento */}
      <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
              Historial de mantenimiento
            </h3>
          </div>
          <button
            type="button"
            aria-expanded={showMaintForm}
            onClick={() => {
              setMaintKm(state.odometer.currentKm > 0 ? String(state.odometer.currentKm) : '');
              setMaintDate(getTodayIsoDate());
              setMaintError(null);
              setShowMaintForm((prev) => !prev);
            }}
            className="min-h-[34px] px-3 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            {showMaintForm ? 'Cerrar' : 'Agregar'}
          </button>
        </div>

        {showMaintForm && (
          <form
            onSubmit={handleAddMaintenance}
            className="rounded-xl liquid-glass-tile p-3 space-y-3"
          >
            <div className="flex flex-wrap gap-1.5">
              {MAINTENANCE_PRESET_TYPES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setMaintType(preset)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all ${
                    maintType === preset
                      ? 'liquid-glass-blue text-white'
                      : 'liquid-glass-chip text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="sm:col-span-2">
                <label
                  htmlFor="maint-type"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Servicio realizado
                </label>
                <input
                  id="maint-type"
                  type="text"
                  value={maintType}
                  onChange={(e) => setMaintType(e.target.value)}
                  placeholder="Ej. Cambio de pastillas delanteras"
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="maint-date"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Fecha
                </label>
                <input
                  id="maint-date"
                  type="date"
                  value={maintDate}
                  onChange={(e) => setMaintDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="maint-km"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Kilometraje
                </label>
                <input
                  id="maint-km"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={maintKm}
                  onChange={(e) => setMaintKm(e.target.value)}
                  placeholder="Ej. 14500"
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="maint-cost"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Costo (COP)
                </label>
                <input
                  id="maint-cost"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={maintCost}
                  onChange={(e) => setMaintCost(e.target.value)}
                  placeholder="Ej. 120000"
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="maint-notes"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Taller o notas (opcional)
                </label>
                <input
                  id="maint-notes"
                  type="text"
                  value={maintNotes}
                  onChange={(e) => setMaintNotes(e.target.value)}
                  placeholder="Ej. Aceite Motul 10W-40"
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={syncToExpenses}
                onChange={(e) => setSyncToExpenses(e.target.checked)}
                className="w-4 h-4 rounded accent-sky-500"
              />
              <span>Sumar automáticamente a gastos mensuales</span>
            </label>

            {maintError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {maintError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[38px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold"
            >
              Guardar mantenimiento
            </button>
          </form>
        )}

        {sortedMaintenance.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-300/80 py-1">
            Aún no hay registros. Anota cambios de aceite, frenos, llantas o revisiones para llevar la hoja de vida.
          </p>
        ) : (
          <ul className="space-y-2">
            {sortedMaintenance.map((rec) => (
              <li
                key={rec.id}
                className="flex items-start justify-between gap-2.5 p-3 rounded-xl liquid-glass-tile"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {rec.type}
                    </p>
                    {rec.costCop > 0 && (
                      <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                        {formatCop(rec.costCop)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300/85 tabular-nums mt-0.5">
                    {formatShortDisplayDate(rec.date)} · {formatKm(rec.km)}
                  </p>
                  {rec.notes && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                      {rec.notes}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteMaintenance(rec.id)}
                  aria-label={`Eliminar mantenimiento ${rec.type}`}
                  className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
