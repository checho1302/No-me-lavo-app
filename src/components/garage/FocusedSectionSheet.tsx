import React, { useEffect, useMemo, useState } from 'react';
import {
  Bike,
  Calendar,
  Car,
  CheckCircle2,
  CircleDot,
  Droplets,
  ExternalLink,
  FileText,
  Gauge,
  Plus,
  Scale,
  Search,
  ShieldCheck,
  TrafficCone,
  Wrench,
} from 'lucide-react';
import { TroppaSheetShell } from './TroppaSheetShell';
import {
  COLOMBIAN_CITIES,
  OFFICIAL_VEHICLE_SOURCES,
  addVehicleToGarage,
  createVehicleByPlate,
  evaluateVehicleObligations,
  formatPlateDisplay,
  getActiveGarageVehicle,
  getCityOption,
  updateGarageVehicle,
  validateColombianPlate,
  type ColombianCityCode,
  type FinesObligation,
  type GarageVehicleRecord,
  type VirtualGarageState,
} from '../../utils/garageLogic';
import {
  evaluatePicoYPlacaForDate,
  formatFullDateEs,
  getTomorrowDate,
  type VehiclePowertrain,
} from '../../utils/picoYPlacaLogic';
import {
  evaluateOilChangeStatus,
  formatKm,
  formatShortDisplayDate,
  generateLocalId,
  getTodayIsoDate,
  type VehicleType,
} from '../../utils/vehicleLogic';
import type { TaxPaymentStatus } from '../../utils/garageLogic';
import { ColombianPlateBadge } from './ColombianPlateBadge';
import { FinesComparendosModule } from './FinesComparendosModule';
import { PicoYPlacaModule } from './PicoYPlacaModule';
import { SoatInsuranceModule } from './SoatInsuranceModule';
import { TRAFFIC_LIGHT_STYLES, TrafficLightStatus } from './TrafficLightStatus';

export type FocusedApartadoId =
  | 'pico_y_placa'
  | 'tecnomecanica'
  | 'soat'
  | 'multas'
  | 'revision_aceite'
  | 'llantas'
  | 'impuestos';

export interface FocusedSectionSheetProps {
  open: boolean;
  section: FocusedApartadoId | null;
  onClose: () => void;
  garage: VirtualGarageState;
  onChangeGarage: (next: VirtualGarageState) => void;
  defaultCity?: ColombianCityCode;
  onOpenCdaAppointments?: () => void;
}

const SECTION_META: Record<
  FocusedApartadoId,
  {
    title: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
    accentClass: string;
  }
> = {
  pico_y_placa: {
    title: 'Pico y Placa',
    subtitle: 'Restricción de hoy, calendario mensual y normativa local',
    icon: TrafficCone,
    accentClass: 'bg-[#B5ED33] text-[#1D2215]',
  },
  tecnomecanica: {
    title: 'Revisión Tecnomecánica',
    subtitle: 'Vigencia RTM, centro CDA y verificación en RUNT',
    icon: Wrench,
    accentClass: 'bg-[#2B2B2B] text-[#B5ED33]',
  },
  soat: {
    title: 'SOAT',
    subtitle: 'Vigencia obligatoria, consulta por placa y póliza digital',
    icon: ShieldCheck,
    accentClass: 'bg-[#2B2B2B] text-[#B5ED33]',
  },
  multas: {
    title: 'Multas y comparendos',
    subtitle: 'Consulta SIMIT, descuentos de ley y cursos pedagógicos',
    icon: Scale,
    accentClass: 'bg-[#2B2B2B] text-white',
  },
  revision_aceite: {
    title: 'Revisión y aceite',
    subtitle: 'Kilometraje actual, último cambio de aceite y próximo servicio',
    icon: Droplets,
    accentClass: 'bg-[#B5ED33] text-[#1D2215]',
  },
  llantas: {
    title: 'Llantas',
    subtitle: 'Vigencia de llantas, fecha de revisión y kilometraje estimado',
    icon: CircleDot,
    accentClass: 'bg-[#2B2B2B] text-[#B5ED33]',
  },
  impuestos: {
    title: 'Impuestos',
    subtitle: 'Estado del impuesto vehicular, fecha límite y portal Hacienda',
    icon: FileText,
    accentClass: 'bg-[#2B2B2B] text-[#B5ED33]',
  },
};

export const FocusedSectionSheet: React.FC<FocusedSectionSheetProps> = ({
  open,
  section,
  onClose,
  garage,
  onChangeGarage,
  defaultCity = 'bogota',
  onOpenCdaAppointments,
}) => {
  const activeVehicle = useMemo(() => getActiveGarageVehicle(garage), [garage]);

  // Quick-onboarding state when garage is empty (tailored ONLY to the opened apartado)
  const [quickPlate, setQuickPlate] = useState('');
  const [quickType, setQuickType] = useState<VehicleType>('moto');
  const [quickCity, setQuickCity] = useState<ColombianCityCode>(defaultCity);
  const [quickPowertrain, setQuickPowertrain] = useState<VehiclePowertrain>('combustion');
  const [quickError, setQuickError] = useState<string | null>(null);

  // Dedicated Tecnomecánica (RTM) editor state
  const [rtmExpiryDate, setRtmExpiryDate] = useState('');
  const [rtmCdaName, setRtmCdaName] = useState('');
  const [rtmSavedBanner, setRtmSavedBanner] = useState(false);

  // Quick SOAT date & insurer when garage is empty
  const [quickSoatExpiry, setQuickSoatExpiry] = useState('');
  const [quickSoatInsurer, setQuickSoatInsurer] = useState('');

  // Dedicated Revisión y aceite editor state
  const [oilCurrentKm, setOilCurrentKm] = useState('');
  const [oilLastKm, setOilLastKm] = useState('');
  const [oilIntervalKm, setOilIntervalKm] = useState('3000');
  const [oilLastDate, setOilLastDate] = useState('');
  const [oilSavedBanner, setOilSavedBanner] = useState(false);

  // Dedicated Llantas editor state
  const [tiresDueDate, setTiresDueDate] = useState('');
  const [tiresDueKm, setTiresDueKm] = useState('');
  const [tiresNotes, setTiresNotes] = useState('');
  const [tiresSavedBanner, setTiresSavedBanner] = useState(false);

  // Dedicated Impuestos editor state
  const [taxStatus, setTaxStatus] = useState<TaxPaymentStatus>('pending_query');
  const [taxYear, setTaxYear] = useState(String(new Date().getFullYear()));
  const [taxDueDate, setTaxDueDate] = useState('');
  const [taxAmountCop, setTaxAmountCop] = useState('');
  const [taxSavedBanner, setTaxSavedBanner] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuickError(null);
    setRtmSavedBanner(false);
    setOilSavedBanner(false);
    setTiresSavedBanner(false);
    setTaxSavedBanner(false);
    setQuickCity(activeVehicle?.meta.city ?? defaultCity);
    setRtmExpiryDate(activeVehicle?.profile.documents.rtmExpiryDate ?? '');
    setRtmCdaName(activeVehicle?.meta.rtmCdaName ?? '');

    setOilCurrentKm(
      activeVehicle && activeVehicle.profile.odometer.currentKm > 0
        ? String(activeVehicle.profile.odometer.currentKm)
        : ''
    );
    setOilLastKm(
      activeVehicle && activeVehicle.profile.oilReminder.lastChangeKm > 0
        ? String(activeVehicle.profile.oilReminder.lastChangeKm)
        : ''
    );
    setOilIntervalKm(
      String(
        activeVehicle?.profile.oilReminder.intervalKm ||
          (activeVehicle?.profile.vehicle.type === 'carro' ? 5000 : 3000)
      )
    );
    setOilLastDate(activeVehicle?.profile.oilReminder.lastChangeDate ?? '');

    const existingTire = activeVehicle?.meta.maintenanceReminders.find(
      (r) => r.category === 'llantas' && !r.completedAt
    );
    setTiresDueDate(existingTire?.dueDate ?? '');
    setTiresDueKm(existingTire?.dueKm ? String(existingTire.dueKm) : '');
    setTiresNotes(existingTire?.notes ?? '');

    setTaxStatus(activeVehicle?.meta.taxes.status ?? 'pending_query');
    setTaxYear(String(activeVehicle?.meta.taxes.year ?? new Date().getFullYear()));
    setTaxDueDate(activeVehicle?.meta.taxes.dueDate ?? '');
    setTaxAmountCop(
      activeVehicle?.meta.taxes.amountCop ? String(activeVehicle.meta.taxes.amountCop) : ''
    );
  }, [open, section, activeVehicle, defaultCity]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const activeEvaluation = useMemo(
    () => (activeVehicle ? evaluateVehicleObligations(activeVehicle) : null),
    [activeVehicle]
  );

  // Live Pico y Placa preview when user has no registered vehicle yet
  const quickPicoEvaluation = useMemo(() => {
    if (section !== 'pico_y_placa' || activeVehicle) return null;
    const cleaned = quickPlate.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length < 5) return null;
    const now = new Date();
    return {
      today: evaluatePicoYPlacaForDate({
        plate: cleaned,
        vehicleType: quickType,
        powertrain: quickPowertrain,
        cityCode: quickCity,
        date: now,
      }),
      tomorrow: evaluatePicoYPlacaForDate({
        plate: cleaned,
        vehicleType: quickType,
        powertrain: quickPowertrain,
        cityCode: quickCity,
        date: getTomorrowDate(now),
      }),
    };
  }, [section, activeVehicle, quickPlate, quickType, quickPowertrain, quickCity]);

  if (!open || !section) return null;

  const meta = SECTION_META[section];
  const HeaderIcon = meta.icon;
  const runtSource = OFFICIAL_VEHICLE_SOURCES.find((s) => s.id === 'runt')!;
  const simitSource = OFFICIAL_VEHICLE_SOURCES.find((s) => s.id === 'simit')!;
  const cdaSource = OFFICIAL_VEHICLE_SOURCES.find((s) => s.id === 'cda')!;

  const handleSelectVehicle = (vehicleId: string) => {
    onChangeGarage({
      ...garage,
      activeVehicleId: vehicleId,
    });
  };

  const handleUpdateVehiclePicoPrefs = (update: {
    city?: ColombianCityCode;
    powertrain?: VehiclePowertrain;
  }) => {
    if (!activeVehicle) return;
    onChangeGarage(
      updateGarageVehicle(garage, activeVehicle.id, (curr) => ({
        ...curr,
        meta: {
          ...curr.meta,
          ...(update.city ? { city: update.city } : {}),
          ...(update.powertrain ? { powertrain: update.powertrain } : {}),
        },
      }))
    );
  };

  const handleSyncVehicleSoat = (update: { expiryDate: string | null; insurer: string }) => {
    if (!activeVehicle) return;
    const today = getTodayIsoDate();
    onChangeGarage(
      updateGarageVehicle(garage, activeVehicle.id, (curr) => ({
        ...curr,
        profile: {
          ...curr.profile,
          documents: {
            ...curr.profile.documents,
            soatExpiryDate: update.expiryDate,
          },
        },
        meta: {
          ...curr.meta,
          soatInsurer: update.insurer,
          soatCheckedAt: today,
        },
      }))
    );
  };

  const handleSyncVehicleFines = (fines: FinesObligation) => {
    if (!activeVehicle) return;
    onChangeGarage(
      updateGarageVehicle(garage, activeVehicle.id, (curr) => ({
        ...curr,
        meta: {
          ...curr.meta,
          fines,
        },
      }))
    );
  };

  const createAndActivateQuickVehicle = (
    patchFn?: (record: GarageVehicleRecord) => GarageVehicleRecord
  ): boolean => {
    const validation = validateColombianPlate(quickPlate, quickType);
    if (!validation.valid) {
      setQuickError(validation.error || 'Ingresa una placa colombiana válida (ej. ABC123 o ABC12D).');
      return false;
    }
    setQuickError(null);
    let record = createVehicleByPlate({
      plate: validation.normalized,
      type: quickType,
      city: quickCity,
      powertrain: quickPowertrain,
    });
    if (patchFn) {
      record = patchFn(record);
    }
    const added = addVehicleToGarage(garage, record);
    if (added.duplicate) {
      const existing = garage.vehicles.find((v) => v.plate === record.plate);
      if (existing) {
        onChangeGarage({ ...garage, activeVehicleId: existing.id });
      }
      return true;
    }
    onChangeGarage({
      ...added.next,
      activeVehicleId: record.id,
    });
    return true;
  };

  const handleSaveRtm = (e: React.FormEvent) => {
    e.preventDefault();
    const today = getTodayIsoDate();
    if (activeVehicle) {
      onChangeGarage(
        updateGarageVehicle(garage, activeVehicle.id, (curr) => ({
          ...curr,
          profile: {
            ...curr.profile,
            documents: {
              ...curr.profile.documents,
              rtmExpiryDate: rtmExpiryDate.trim() || null,
            },
          },
          meta: {
            ...curr.meta,
            rtmCdaName: rtmCdaName.trim(),
            rtmCheckedAt: rtmExpiryDate.trim() ? today : curr.meta.rtmCheckedAt,
          },
        }))
      );
      setRtmSavedBanner(true);
      return;
    }

    const ok = createAndActivateQuickVehicle((rec) => ({
      ...rec,
      profile: {
        ...rec.profile,
        documents: {
          ...rec.profile.documents,
          rtmExpiryDate: rtmExpiryDate.trim() || null,
        },
      },
      meta: {
        ...rec.meta,
        rtmCdaName: rtmCdaName.trim(),
        rtmCheckedAt: rtmExpiryDate.trim() ? today : null,
      },
    }));
    if (ok) {
      setRtmSavedBanner(true);
    }
  };

  const handleQuickSoatRegister = (e: React.FormEvent) => {
    e.preventDefault();
    const today = getTodayIsoDate();
    createAndActivateQuickVehicle((rec) => ({
      ...rec,
      profile: {
        ...rec.profile,
        documents: {
          ...rec.profile.documents,
          soatExpiryDate: quickSoatExpiry.trim() || null,
        },
      },
      meta: {
        ...rec.meta,
        soatInsurer: quickSoatInsurer.trim(),
        soatCheckedAt: quickSoatExpiry.trim() ? today : null,
      },
    }));
  };

  const handleQuickPlateOnlyRegister = (e: React.FormEvent) => {
    e.preventDefault();
    createAndActivateQuickVehicle();
  };

  const handleSaveOil = (e: React.FormEvent) => {
    e.preventDefault();
    const today = getTodayIsoDate();
    const parsedCurrentKm = Math.max(0, Number(oilCurrentKm) || 0);
    const parsedLastKm = Math.max(0, Number(oilLastKm) || 0);
    const parsedInterval = Math.max(500, Number(oilIntervalKm) || 3000);
    const applyOil = (curr: GarageVehicleRecord): GarageVehicleRecord => ({
      ...curr,
      profile: {
        ...curr.profile,
        odometer: {
          ...curr.profile.odometer,
          currentKm: parsedCurrentKm,
          updatedAt: today,
        },
        oilReminder: {
          intervalKm: parsedInterval,
          lastChangeKm: parsedLastKm,
          lastChangeDate: oilLastDate.trim() || today,
        },
      },
    });
    if (activeVehicle) {
      onChangeGarage(updateGarageVehicle(garage, activeVehicle.id, applyOil));
      setOilSavedBanner(true);
      return;
    }
    if (createAndActivateQuickVehicle(applyOil)) {
      setOilSavedBanner(true);
    }
  };

  const handleSaveTires = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDueKm = tiresDueKm.trim() ? Math.max(0, Number(tiresDueKm) || 0) : null;
    const applyTires = (curr: GarageVehicleRecord): GarageVehicleRecord => {
      const others = curr.meta.maintenanceReminders.filter((r) => r.category !== 'llantas');
      const existing = curr.meta.maintenanceReminders.find((r) => r.category === 'llantas');
      return {
        ...curr,
        meta: {
          ...curr.meta,
          maintenanceReminders: [
            ...others,
            {
              id: existing?.id ?? generateLocalId('tire'),
              title: 'Revisión y cambio de llantas',
              category: 'llantas',
              dueDate: tiresDueDate.trim() || null,
              dueKm: parsedDueKm,
              notes: tiresNotes.trim() || undefined,
              completedAt: null,
            },
          ],
        },
      };
    };
    if (activeVehicle) {
      onChangeGarage(updateGarageVehicle(garage, activeVehicle.id, applyTires));
      setTiresSavedBanner(true);
      return;
    }
    if (createAndActivateQuickVehicle(applyTires)) {
      setTiresSavedBanner(true);
    }
  };

  const handleSaveTaxes = (e: React.FormEvent) => {
    e.preventDefault();
    const today = getTodayIsoDate();
    const parsedYear = Number(taxYear) || new Date().getFullYear();
    const parsedAmount = taxAmountCop.trim() ? Math.max(0, Number(taxAmountCop) || 0) : null;
    const applyTaxes = (curr: GarageVehicleRecord): GarageVehicleRecord => ({
      ...curr,
      meta: {
        ...curr.meta,
        taxes: {
          ...curr.meta.taxes,
          consultationStatus: taxStatus === 'pending_query' ? 'pending' : 'verified',
          year: parsedYear,
          status: taxStatus,
          dueDate: taxDueDate.trim() || null,
          amountCop: parsedAmount,
          lastCheckedAt: today,
          sourceLabel: getCityOption(curr.meta.city).taxAuthority,
        },
      },
    });
    if (activeVehicle) {
      onChangeGarage(updateGarageVehicle(garage, activeVehicle.id, applyTaxes));
      setTaxSavedBanner(true);
      return;
    }
    if (createAndActivateQuickVehicle(applyTaxes)) {
      setTaxSavedBanner(true);
    }
  };

  const vehicleSwitcherTopBar =
    garage.vehicles.length > 1 ? (
      <div
        role="tablist"
        aria-label="Seleccionar vehículo"
        className="flex items-center gap-1 p-1 rounded-full bg-[#F3F4F6] dark:bg-[#15181E] border border-transparent dark:border-white/[0.06] overflow-x-auto no-scrollbar"
      >
        {garage.vehicles.map((veh) => {
          const selected = veh.id === activeVehicle?.id;
          return (
            <button
              key={veh.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => handleSelectVehicle(veh.id)}
              className={`min-h-[36px] px-3.5 rounded-full text-[12.5px] font-mono tracking-wider inline-flex items-center justify-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                selected
                  ? 'bg-white dark:bg-[#2E323D] text-[#222222] dark:text-white font-semibold shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
                  : 'text-[#9A9FA6] dark:text-[#9CA3AF] hover:text-[#4B5563] dark:hover:text-white font-medium'
              }`}
            >
              {veh.profile.vehicle.type === 'carro' ? (
                <Car className="w-3.5 h-3.5" />
              ) : (
                <Bike className="w-3.5 h-3.5" />
              )}
              {formatPlateDisplay(veh.plate)}
            </button>
          );
        })}
      </div>
    ) : undefined;

  return (
    <TroppaSheetShell
      open={open}
      onClose={onClose}
      title={meta.title}
      titleId="focused-section-title"
      closeLabel={`Cerrar ${meta.title}`}
      testId={`focused-section-${section}`}
      maxWidth="lg"
      topBar={vehicleSwitcherTopBar}
    >
      {/* Scrollable Focused Section Body */}
      <div className="flex-1 min-h-0 overflow-y-auto safe-scroll-y px-3.5 sm:px-4 py-3.5 sm:py-4 space-y-3.5">
          {/* ============================================================== */}
          {/* 1. PICO Y PLACA (FOCUSED)                                      */}
          {/* ============================================================== */}
          {section === 'pico_y_placa' &&
            (activeVehicle ? (
              <PicoYPlacaModule
                key={activeVehicle.id}
                activeVehicle={activeVehicle}
                allVehicles={garage.vehicles}
                onSelectVehicle={handleSelectVehicle}
                onUpdateVehiclePicoPrefs={handleUpdateVehiclePicoPrefs}
              />
            ) : (
              <div className="space-y-4">
                <form
                  onSubmit={handleQuickPlateOnlyRegister}
                  className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4"
                >
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-display">
                      Consulta tu Pico y Placa hoy
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Escribe tu placa y ciudad para ver al instante si puedes circular hoy y mañana.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl liquid-glass-chip">
                    <button
                      type="button"
                      onClick={() => setQuickType('moto')}
                      className={`min-h-[38px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        quickType === 'moto'
                          ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Bike className="w-4 h-4" />
                      Motocicleta
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickType('carro')}
                      className={`min-h-[38px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        quickType === 'carro'
                          ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Car className="w-4 h-4" />
                      Carro
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Placa del vehículo
                      </span>
                      <input
                        type="text"
                        data-testid="focused-pico-plate-input"
                        value={quickPlate}
                        onChange={(e) => {
                          setQuickPlate(
                            e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                          );
                          setQuickError(null);
                        }}
                        placeholder={quickType === 'moto' ? 'Ej. BDQ25I' : 'Ej. ABC123'}
                        className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm font-mono font-bold tracking-wider uppercase text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Ciudad
                      </span>
                      <select
                        value={quickCity}
                        onChange={(e) => setQuickCity(e.target.value as ColombianCityCode)}
                        className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm font-semibold text-slate-900 dark:text-white"
                      >
                        {COLOMBIAN_CITIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Tecnología (exenciones)
                    </span>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl liquid-glass-chip">
                      {(
                        [
                          { id: 'combustion', label: 'Combustión' },
                          { id: 'hibrido', label: 'Híbrido' },
                          { id: 'electrico', label: 'Eléctrico' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setQuickPowertrain(opt.id)}
                          className={`min-h-[34px] rounded-lg text-xs font-semibold cursor-pointer ${
                            quickPowertrain === opt.id
                              ? 'liquid-glass-blue text-white'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {quickError && (
                    <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                      {quickError}
                    </p>
                  )}

                  {quickPicoEvaluation && (
                    <div
                      data-testid="focused-pico-quick-result"
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1"
                    >
                      <div
                        className={`rounded-2xl p-3.5 space-y-1.5 ${
                          TRAFFIC_LIGHT_STYLES[quickPicoEvaluation.today.tone].surfaceClass
                        }`}
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                          Hoy · {formatFullDateEs(quickPicoEvaluation.today.dateIso)}
                        </p>
                        <p className="text-sm font-extrabold">
                          {quickPicoEvaluation.today.headline}
                        </p>
                        <p className="text-xs opacity-90 leading-snug">
                          {quickPicoEvaluation.today.detail}
                        </p>
                        <p className="text-[11px] font-semibold pt-1">
                          Horario: {quickPicoEvaluation.today.scheduleLabel}
                        </p>
                      </div>

                      <div className="rounded-2xl liquid-glass-tile p-3.5 space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Mañana · {formatFullDateEs(quickPicoEvaluation.tomorrow.dateIso)}
                        </p>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {quickPicoEvaluation.tomorrow.headline}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                          {quickPicoEvaluation.tomorrow.detail}
                        </p>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    data-testid="focused-pico-save-plate-btn"
                    className="w-full min-h-[44px] rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2215] text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Guardar placa y ver calendario completo
                  </button>
                </form>
              </div>
            ))}

          {/* ============================================================== */}
          {/* 2. REVISIÓN TECNOMECÁNICA (FOCUSED)                            */}
          {/* ============================================================== */}
          {section === 'tecnomecanica' && (
            <div className="space-y-4">
              {/* Current RTM Status Card */}
              <section
                data-testid="focused-rtm-status-card"
                className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {activeVehicle ? (
                      <ColombianPlateBadge
                        plate={activeVehicle.plate}
                        serviceType={activeVehicle.meta.serviceType}
                        size="md"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-2xl bg-[#ECF9CC] text-[#1D2215] flex items-center justify-center shrink-0">
                        <Gauge className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Revisión Técnico-Mecánica y de Gases (RTM)
                      </p>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-display truncate">
                        {activeVehicle?.meta.rtmCdaName || 'Centro CDA sin registrar'}
                      </h3>
                    </div>
                  </div>

                  {activeEvaluation ? (
                    <TrafficLightStatus
                      tone={activeEvaluation.rtm.tone}
                      label={activeEvaluation.rtm.statusLabel}
                    />
                  ) : (
                    <TrafficLightStatus tone="yellow" label="Sin registrar" />
                  )}
                </div>

                {activeEvaluation && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {activeEvaluation.rtm.detail}
                  </p>
                )}

                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-2xl liquid-glass-tile p-3">
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                      Vencimiento RTM
                    </dt>
                    <dd className="font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                      {activeVehicle?.profile.documents.rtmExpiryDate
                        ? formatShortDisplayDate(activeVehicle.profile.documents.rtmExpiryDate)
                        : 'Pendiente'}
                    </dd>
                  </div>
                  <div className="rounded-2xl liquid-glass-tile p-3">
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                      Días restantes
                    </dt>
                    <dd className="font-extrabold text-sm text-slate-900 dark:text-white mt-0.5 tabular-nums">
                      {activeEvaluation?.rtm.daysRemaining === null ||
                      activeEvaluation?.rtm.daysRemaining === undefined
                        ? '—'
                        : activeEvaluation.rtm.daysRemaining < 0
                          ? `Vencida (${Math.abs(activeEvaluation.rtm.daysRemaining)} d.)`
                          : `${activeEvaluation.rtm.daysRemaining} días`}
                    </dd>
                  </div>
                  <div className="rounded-2xl liquid-glass-tile p-3 col-span-2 sm:col-span-1">
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                      Última verificación
                    </dt>
                    <dd className="font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                      {activeVehicle?.meta.rtmCheckedAt
                        ? formatShortDisplayDate(activeVehicle.meta.rtmCheckedAt)
                        : 'Sin verificar'}
                    </dd>
                  </div>
                </dl>

                {/* Inline RTM Update Form */}
                <form
                  onSubmit={handleSaveRtm}
                  data-testid="focused-rtm-form"
                  className="rounded-2xl bg-[#F2F3F4] dark:bg-white/[0.04] p-4 space-y-3"
                >
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {activeVehicle
                      ? 'Actualizar vigencia de Tecnomecánica'
                      : 'Registra tu placa y fecha de Tecnomecánica'}
                  </p>

                  {!activeVehicle && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Placa *
                        </span>
                        <input
                          type="text"
                          value={quickPlate}
                          onChange={(e) => {
                            setQuickPlate(
                              e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                            );
                            setQuickError(null);
                          }}
                          placeholder="Ej. BDQ25I o ABC123"
                          className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm font-mono font-bold uppercase text-slate-900 dark:text-white"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Tipo de vehículo
                        </span>
                        <select
                          value={quickType}
                          onChange={(e) => setQuickType(e.target.value as VehicleType)}
                          className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                        >
                          <option value="moto">Motocicleta</option>
                          <option value="carro">Carro</option>
                        </select>
                      </label>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Fecha de vencimiento RTM
                      </span>
                      <input
                        type="date"
                        data-testid="focused-rtm-date-input"
                        value={rtmExpiryDate}
                        onChange={(e) => {
                          setRtmExpiryDate(e.target.value);
                          setRtmSavedBanner(false);
                        }}
                        className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Centro CDA (opcional)
                      </span>
                      <input
                        type="text"
                        data-testid="focused-rtm-cda-input"
                        value={rtmCdaName}
                        onChange={(e) => {
                          setRtmCdaName(e.target.value.slice(0, 60));
                          setRtmSavedBanner(false);
                        }}
                        placeholder="Ej. CDA Automas Calle 80"
                        className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                      />
                    </label>
                  </div>

                  {quickError && (
                    <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                      {quickError}
                    </p>
                  )}

                  {rtmSavedBanner && (
                    <p className="text-xs font-bold text-[#4D8B11] dark:text-[#B5ED33] inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Vigencia de Tecnomecánica guardada.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="submit"
                      data-testid="focused-rtm-save-btn"
                      className="min-h-[42px] px-5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2215] text-xs font-extrabold cursor-pointer"
                    >
                      Guardar Tecnomecánica
                    </button>

                    {onOpenCdaAppointments && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenCdaAppointments();
                        }}
                        className="min-h-[42px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        Agendar cita CDA
                      </button>
                    )}
                  </div>
                </form>

                {/* Official Verification Links — ONLY RTM / CDA */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={runtSource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5"
                  >
                    Verificar en RUNT
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={cdaSource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5"
                  >
                    Directorio de CDA habilitados
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </section>
            </div>
          )}

          {/* ============================================================== */}
          {/* 3. SOAT (FOCUSED — ONLY SOAT, NO TODO RIESGO OR OTHER TABS)    */}
          {/* ============================================================== */}
          {section === 'soat' &&
            (activeVehicle ? (
              <SoatInsuranceModule
                key={activeVehicle.id}
                vehicle={activeVehicle}
                onSyncVehicleSoat={handleSyncVehicleSoat}
                soatOnly
              />
            ) : (
              <form
                onSubmit={handleQuickSoatRegister}
                className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-display">
                      Control y consulta de tu SOAT
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Ingresa tu placa para consultar tu SOAT en RUNT, cotizar renovación y recibir
                      alertas antes del vencimiento.
                    </p>
                  </div>
                  <a
                    href={runtSource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 shrink-0"
                  >
                    RUNT <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Placa del vehículo *
                    </span>
                    <input
                      type="text"
                      data-testid="focused-soat-plate-input"
                      value={quickPlate}
                      onChange={(e) => {
                        setQuickPlate(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                        );
                        setQuickError(null);
                      }}
                      placeholder="Ej. BDQ25I o ABC123"
                      className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm font-mono font-bold uppercase text-slate-900 dark:text-white"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Tipo de vehículo
                    </span>
                    <select
                      value={quickType}
                      onChange={(e) => setQuickType(e.target.value as VehicleType)}
                      className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                    >
                      <option value="moto">Motocicleta</option>
                      <option value="carro">Carro</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Vencimiento del SOAT (opcional)
                    </span>
                    <input
                      type="date"
                      value={quickSoatExpiry}
                      onChange={(e) => setQuickSoatExpiry(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Aseguradora (opcional)
                    </span>
                    <input
                      type="text"
                      value={quickSoatInsurer}
                      onChange={(e) => setQuickSoatInsurer(e.target.value.slice(0, 50))}
                      placeholder="Ej. SURA, Bolívar, Mundial"
                      className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                    />
                  </label>
                </div>

                {quickError && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {quickError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2215] text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Continuar con mi SOAT
                </button>
              </form>
            ))}

          {/* ============================================================== */}
          {/* 4. MULTAS Y COMPARENDOS (FOCUSED — ONLY MULTAS / SIMIT)        */}
          {/* ============================================================== */}
          {section === 'multas' &&
            (activeVehicle ? (
              <FinesComparendosModule
                key={activeVehicle.id}
                vehicle={activeVehicle}
                onSyncVehicleFines={handleSyncVehicleFines}
              />
            ) : (
              <form
                onSubmit={handleQuickPlateOnlyRegister}
                className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-display">
                      Consulta tus multas y comparendos
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Registra tu placa para gestionar comparendos SIMIT, descuentos del 50%/25% y
                      cursos pedagógicos.
                    </p>
                  </div>
                  <a
                    href={simitSource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 shrink-0"
                  >
                    SIMIT <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Placa *
                    </span>
                    <input
                      type="text"
                      data-testid="focused-multas-plate-input"
                      value={quickPlate}
                      onChange={(e) => {
                        setQuickPlate(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                        );
                        setQuickError(null);
                      }}
                      placeholder="Ej. BDQ25I"
                      className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm font-mono font-bold uppercase text-slate-900 dark:text-white"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Tipo
                    </span>
                    <select
                      value={quickType}
                      onChange={(e) => setQuickType(e.target.value as VehicleType)}
                      className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                    >
                      <option value="moto">Motocicleta</option>
                      <option value="carro">Carro</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Ciudad
                    </span>
                    <select
                      value={quickCity}
                      onChange={(e) => setQuickCity(e.target.value as ColombianCityCode)}
                      className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                    >
                      {COLOMBIAN_CITIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {quickError && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {quickError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    className="flex-1 min-h-[44px] px-5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2215] text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Search className="w-4 h-4" />
                    Abrir consulta de multas
                  </button>
                  <a
                    href={getCityOption(quickCity).mobilityUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5"
                  >
                    Movilidad local <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </form>
            ))}

          {/* ============================================================== */}
          {/* 5. REVISIÓN Y ACEITE (FOCUSED)                                 */}
          {/* ============================================================== */}
          {section === 'revision_aceite' && (
            <form
              onSubmit={handleSaveOil}
              data-testid="focused-oil-form"
              className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-display">
                    Control de revisión y cambio de aceite
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Registra tu kilometraje actual e intervalo para calcular exactamente cuántos km
                    te faltan para el próximo cambio.
                  </p>
                </div>
                {activeVehicle && (
                  <ColombianPlateBadge
                    plate={activeVehicle.plate}
                    serviceType={activeVehicle.meta.serviceType}
                    size="sm"
                  />
                )}
              </div>

              {activeVehicle &&
                (activeVehicle.profile.odometer.currentKm > 0 ||
                  activeVehicle.profile.oilReminder.lastChangeDate) && (
                  <div className="rounded-2xl liquid-glass-tile p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Próximo cambio estimado
                      </p>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                        {formatKm(
                          evaluateOilChangeStatus(
                            activeVehicle.profile.odometer.currentKm,
                            activeVehicle.profile.oilReminder
                          ).nextDueKm
                        )}
                      </p>
                    </div>
                    <p className="text-xs font-bold text-[#4D8B11] dark:text-[#B5ED33] tabular-nums">
                      {
                        evaluateOilChangeStatus(
                          activeVehicle.profile.odometer.currentKm,
                          activeVehicle.profile.oilReminder
                        ).label
                      }
                    </p>
                  </div>
                )}

              {!activeVehicle && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Placa *
                    </span>
                    <input
                      type="text"
                      value={quickPlate}
                      onChange={(e) => {
                        setQuickPlate(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                        );
                        setQuickError(null);
                      }}
                      placeholder="Ej. BDQ25I"
                      className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm font-mono font-bold uppercase text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Tipo
                    </span>
                    <select
                      value={quickType}
                      onChange={(e) => setQuickType(e.target.value as VehicleType)}
                      className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                    >
                      <option value="moto">Motocicleta</option>
                      <option value="carro">Carro</option>
                    </select>
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Kilometraje actual (km)
                  </span>
                  <input
                    type="number"
                    min={0}
                    data-testid="focused-oil-current-km"
                    value={oilCurrentKm}
                    onChange={(e) => {
                      setOilCurrentKm(e.target.value);
                      setOilSavedBanner(false);
                    }}
                    placeholder="Ej. 12400"
                    className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm tabular-nums text-slate-900 dark:text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Km del último cambio
                  </span>
                  <input
                    type="number"
                    min={0}
                    data-testid="focused-oil-last-km"
                    value={oilLastKm}
                    onChange={(e) => {
                      setOilLastKm(e.target.value);
                      setOilSavedBanner(false);
                    }}
                    placeholder="Ej. 12000"
                    className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm tabular-nums text-slate-900 dark:text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Intervalo recomendado (km)
                  </span>
                  <input
                    type="number"
                    min={500}
                    step={500}
                    value={oilIntervalKm}
                    onChange={(e) => {
                      setOilIntervalKm(e.target.value);
                      setOilSavedBanner(false);
                    }}
                    className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm tabular-nums text-slate-900 dark:text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Fecha del último cambio
                  </span>
                  <input
                    type="date"
                    value={oilLastDate}
                    onChange={(e) => {
                      setOilLastDate(e.target.value);
                      setOilSavedBanner(false);
                    }}
                    className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                  />
                </label>
              </div>

              {quickError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {quickError}
                </p>
              )}

              {oilSavedBanner && (
                <p className="text-xs font-bold text-[#4D8B11] dark:text-[#B5ED33] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Control de revisión y aceite actualizado.
                </p>
              )}

              <button
                type="submit"
                data-testid="focused-oil-save-btn"
                className="w-full min-h-[44px] rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2215] text-sm font-extrabold cursor-pointer"
              >
                Guardar revisión y aceite
              </button>
            </form>
          )}

          {/* ============================================================== */}
          {/* 6. LLANTAS (FOCUSED)                                           */}
          {/* ============================================================== */}
          {section === 'llantas' && (
            <form
              onSubmit={handleSaveTires}
              data-testid="focused-tires-form"
              className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-display">
                    Estado y vigencia de llantas
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Define la próxima fecha o kilometraje de revisión/cambio para ver los días
                    restantes directamente en Inicio.
                  </p>
                </div>
                {activeVehicle && (
                  <ColombianPlateBadge
                    plate={activeVehicle.plate}
                    serviceType={activeVehicle.meta.serviceType}
                    size="sm"
                  />
                )}
              </div>

              {!activeVehicle && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Placa *
                    </span>
                    <input
                      type="text"
                      value={quickPlate}
                      onChange={(e) => {
                        setQuickPlate(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                        );
                        setQuickError(null);
                      }}
                      placeholder="Ej. BDQ25I"
                      className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm font-mono font-bold uppercase text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Tipo
                    </span>
                    <select
                      value={quickType}
                      onChange={(e) => setQuickType(e.target.value as VehicleType)}
                      className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                    >
                      <option value="moto">Motocicleta</option>
                      <option value="carro">Carro</option>
                    </select>
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Próxima revisión / cambio (fecha)
                  </span>
                  <input
                    type="date"
                    data-testid="focused-tires-date-input"
                    value={tiresDueDate}
                    onChange={(e) => {
                      setTiresDueDate(e.target.value);
                      setTiresSavedBanner(false);
                    }}
                    className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Kilometraje objetivo (opcional)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={tiresDueKm}
                    onChange={(e) => {
                      setTiresDueKm(e.target.value);
                      setTiresSavedBanner(false);
                    }}
                    placeholder="Ej. 25000"
                    className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm tabular-nums text-slate-900 dark:text-white"
                  />
                </label>

                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Referencia / presión recomendada (opcional)
                  </span>
                  <input
                    type="text"
                    value={tiresNotes}
                    onChange={(e) => {
                      setTiresNotes(e.target.value.slice(0, 80));
                      setTiresSavedBanner(false);
                    }}
                    placeholder="Ej. Pirelli Diablo Rosso · 32 PSI adelante / 36 PSI atrás"
                    className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                  />
                </label>
              </div>

              {quickError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {quickError}
                </p>
              )}

              {tiresSavedBanner && (
                <p className="text-xs font-bold text-[#4D8B11] dark:text-[#B5ED33] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Vigencia de llantas guardada.
                </p>
              )}

              <button
                type="submit"
                data-testid="focused-tires-save-btn"
                className="w-full min-h-[44px] rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2215] text-sm font-extrabold cursor-pointer"
              >
                Guardar estado de llantas
              </button>
            </form>
          )}

          {/* ============================================================== */}
          {/* 7. IMPUESTOS (FOCUSED)                                         */}
          {/* ============================================================== */}
          {section === 'impuestos' && (
            <form
              onSubmit={handleSaveTaxes}
              data-testid="focused-taxes-form"
              className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-display">
                    Impuesto vehicular
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Lleva el control de tu vigencia anual y accede al portal oficial de Hacienda de
                    tu ciudad.
                  </p>
                </div>
                <a
                  href={getCityOption(activeVehicle?.meta.city ?? quickCity).taxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 shrink-0"
                >
                  Hacienda <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {!activeVehicle && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Placa *
                    </span>
                    <input
                      type="text"
                      value={quickPlate}
                      onChange={(e) => {
                        setQuickPlate(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                        );
                        setQuickError(null);
                      }}
                      placeholder="Ej. BDQ25I"
                      className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm font-mono font-bold uppercase text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Tipo
                    </span>
                    <select
                      value={quickType}
                      onChange={(e) => setQuickType(e.target.value as VehicleType)}
                      className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                    >
                      <option value="moto">Motocicleta</option>
                      <option value="carro">Carro</option>
                    </select>
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Estado del impuesto
                  </span>
                  <select
                    data-testid="focused-taxes-status-select"
                    value={taxStatus}
                    onChange={(e) => {
                      setTaxStatus(e.target.value as TaxPaymentStatus);
                      setTaxSavedBanner(false);
                    }}
                    className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                  >
                    <option value="pending_query">Sin verificar</option>
                    <option value="paid">Pagado / Al día</option>
                    <option value="due_soon">Próximo a vencer</option>
                    <option value="overdue">Vencido</option>
                    <option value="exempt">Exento (ej. moto ≤125 cc)</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Año fiscal
                  </span>
                  <input
                    type="number"
                    min={2020}
                    max={2030}
                    value={taxYear}
                    onChange={(e) => {
                      setTaxYear(e.target.value);
                      setTaxSavedBanner(false);
                    }}
                    className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm tabular-nums text-slate-900 dark:text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Fecha límite de pago (opcional)
                  </span>
                  <input
                    type="date"
                    value={taxDueDate}
                    onChange={(e) => {
                      setTaxDueDate(e.target.value);
                      setTaxSavedBanner(false);
                    }}
                    className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Valor estimado COP (opcional)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={taxAmountCop}
                    onChange={(e) => {
                      setTaxAmountCop(e.target.value);
                      setTaxSavedBanner(false);
                    }}
                    placeholder="Ej. 480000"
                    className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-sm tabular-nums text-slate-900 dark:text-white"
                  />
                </label>
              </div>

              {quickError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {quickError}
                </p>
              )}

              {taxSavedBanner && (
                <p className="text-xs font-bold text-[#4D8B11] dark:text-[#B5ED33] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Estado de impuestos guardado.
                </p>
              )}

              <button
                type="submit"
                data-testid="focused-taxes-save-btn"
                className="w-full min-h-[44px] rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2215] text-sm font-extrabold cursor-pointer"
              >
                Guardar impuestos
              </button>
            </form>
          )}
        </div>
    </TroppaSheetShell>
  );
};
