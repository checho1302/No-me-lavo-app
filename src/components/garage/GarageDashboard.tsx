import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Bike,
  CalendarClock,
  Car,
  CheckCircle2,
  ChevronRight,
  CloudRain,
  Droplets,
  Edit3,
  ExternalLink,
  Fuel,
  Gauge,
  Landmark,
  Plus,
  ReceiptText,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  TrafficCone,
  Wrench,
} from 'lucide-react';
import {
  OFFICIAL_VEHICLE_SOURCES,
  addVehicleToGarage,
  appendVehicleLookupHistory,
  evaluateMaintenanceReminderItem,
  evaluateVehicleObligations,
  formatVehicleDisplayHeadline,
  getActiveGarageVehicle,
  getCityOption,
  normalizePlateKey,
  removeGarageVehicle,
  updateGarageVehicle,
  type ColombianCityCode,
  type GarageVehicleRecord,
  type VirtualGarageState,
} from '../../utils/garageLogic';
import {
  evaluateOilChangeStatus,
  formatKm,
  formatShortDisplayDate,
  getTodayIsoDate,
  type VehicleProfileState,
} from '../../utils/vehicleLogic';
import type { FuelGpsTrackingStatus } from '../VehicleExpensesSection';
import { VehicleExpensesSection } from '../VehicleExpensesSection';
import { VehicleProfileSection } from '../VehicleProfileSection';
import { AddVehicleModal } from './AddVehicleModal';
import { ColombianPlateBadge } from './ColombianPlateBadge';
import {
  ObligationEditorModal,
  type ObligationEditorSection,
} from './ObligationEditorModal';
import {
  TRAFFIC_LIGHT_STYLES,
  TrafficLightStatus,
  TrafficLightTriad,
} from './TrafficLightStatus';
import { SoatInsuranceModule } from './SoatInsuranceModule';
import { FinesComparendosModule } from './FinesComparendosModule';
import { PicoYPlacaModule } from './PicoYPlacaModule';
import { IntegralVehicleLookupModule } from './IntegralVehicleLookupModule';
import type { FinesObligation } from '../../utils/garageLogic';
import {
  evaluatePicoYPlacaForDate,
  type VehiclePowertrain,
} from '../../utils/picoYPlacaLogic';
import { useFirebaseAuth } from '../../contexts/FirebaseAuthContext';
import { loadInsuranceStore } from '../../utils/insuranceLogic';
import { loadRtmPeritajeStore } from '../../utils/rtmPeritajeLogic';
import {
  evaluateIsolatedVehicleObligations,
  resolveIsolatedVehicleCommercialValuation,
} from '../../utils/vehicleSwitchIsolationLogic';
import { formatCop } from '../../utils/vehicleLogic';

export type GarageDashboardTab =
  | 'consulta_integral'
  | 'resumen'
  | 'pico_y_placa'
  | 'seguros'
  | 'multas'
  | 'mantenimiento'
  | 'gastos';

interface GarageDashboardProps {
  garage: VirtualGarageState;
  onChangeGarage: (next: VirtualGarageState) => void;
  defaultCity?: ColombianCityCode;
  initialTab?: GarageDashboardTab;
  initialEditorSection?: ObligationEditorSection | null;
  fuelGpsStatus: FuelGpsTrackingStatus;
  fuelGpsError: string | null;
  onToggleFuelTracking: () => void;
  onResetFuelAnchor: () => void;
  onOpenSosForVehicle?: () => void;
  onOpenRainMap?: () => void;
  compactLayout?: boolean;
}

export const GarageDashboard: React.FC<GarageDashboardProps> = ({
  garage,
  onChangeGarage,
  defaultCity = 'bogota',
  initialTab = 'resumen',
  initialEditorSection = null,
  fuelGpsStatus,
  fuelGpsError,
  onToggleFuelTracking,
  onResetFuelAnchor,
  onOpenSosForVehicle,
  onOpenRainMap,
  compactLayout = false,
}) => {
  const [subTab, setSubTab] = useState<GarageDashboardTab>(initialTab);
  const [showEmptyLookup, setShowEmptyLookup] = useState(initialTab === 'consulta_integral');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editorSection, setEditorSection] = useState<ObligationEditorSection | null>(
    initialEditorSection
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialTab);
    setShowEmptyLookup(initialTab === 'consulta_integral');
  }, [initialTab]);

  useEffect(() => {
    if (initialEditorSection) {
      setEditorSection(initialEditorSection);
    }
  }, [initialEditorSection]);

  const { user: firebaseUser, cloudData } = useFirebaseAuth();
  const activeVehicle = useMemo(() => getActiveGarageVehicle(garage), [garage]);

  const activeInsuranceStore = useMemo(
    () =>
      firebaseUser && cloudData?.uid === firebaseUser.uid
        ? cloudData.insuranceStore
        : loadInsuranceStore(),
    [firebaseUser, cloudData]
  );
  const activeRtmStore = useMemo(
    () =>
      firebaseUser && cloudData?.uid === firebaseUser.uid
        ? cloudData.rtmStore
        : loadRtmPeritajeStore(),
    [firebaseUser, cloudData]
  );

  const isolatedObligations = useMemo(
    () =>
      activeVehicle
        ? evaluateIsolatedVehicleObligations({
            vehicle: activeVehicle,
            insuranceStore: activeInsuranceStore,
            rtmStore: activeRtmStore,
          })
        : null,
    [activeVehicle, activeInsuranceStore, activeRtmStore]
  );
  const evaluation = isolatedObligations?.evaluation ?? null;

  const commercialValuation = useMemo(
    () =>
      activeVehicle
        ? resolveIsolatedVehicleCommercialValuation(
            activeVehicle,
            firebaseUser && cloudData?.uid === firebaseUser.uid
              ? cloudData.vehicleHistories
              : null
          )
        : null,
    [activeVehicle, firebaseUser, cloudData]
  );

  const advancedPicoToday = useMemo(
    () =>
      activeVehicle
        ? evaluatePicoYPlacaForDate({
            plate: activeVehicle.plate,
            vehicleType: activeVehicle.profile.vehicle.type,
            powertrain: activeVehicle.meta.powertrain ?? 'combustion',
            cityCode: activeVehicle.meta.city,
          })
        : null,
    [activeVehicle]
  );

  const oilStatus = useMemo(
    () =>
      activeVehicle
        ? evaluateOilChangeStatus(
            activeVehicle.profile.odometer.currentKm,
            activeVehicle.profile.oilReminder
          )
        : null,
    [activeVehicle]
  );

  const handleSelectVehicle = (id: string) => {
    setConfirmDeleteId(null);
    onChangeGarage({
      ...garage,
      activeVehicleId: id,
    });
  };

  const handleCreateVehicle = (vehicle: GarageVehicleRecord) => {
    const res = addVehicleToGarage(garage, vehicle);
    if (!res.duplicate) {
      onChangeGarage(res.next);
      setSubTab('resumen');
    }
  };

  const handleSaveActiveVehicle = (updated: GarageVehicleRecord) => {
    onChangeGarage(
      updateGarageVehicle(garage, updated.id, () => updated)
    );
  };

  const handleSaveDossierToGarage = (record: GarageVehicleRecord, setPrimary: boolean) => {
    const normalizedPlate = normalizePlateKey(record.plate);
    const existing = garage.vehicles.find((v) => normalizePlateKey(v.plate) === normalizedPlate);
    if (existing) {
      const updated = updateGarageVehicle(garage, existing.id, (curr) => {
        let mergedHistory = curr.meta.lookupHistory ?? [];
        for (const item of record.meta.lookupHistory ?? []) {
          mergedHistory = appendVehicleLookupHistory(mergedHistory, item);
        }
        return {
          ...curr,
          profile: {
            ...curr.profile,
            vehicle: {
              ...curr.profile.vehicle,
              type: record.profile.vehicle.type,
              brand: record.profile.vehicle.brand || curr.profile.vehicle.brand,
              model: record.profile.vehicle.model || curr.profile.vehicle.model,
              year: record.profile.vehicle.year || curr.profile.vehicle.year,
              displacementCc:
                record.profile.vehicle.displacementCc || curr.profile.vehicle.displacementCc,
            },
            documents: {
              ...curr.profile.documents,
              soatExpiryDate:
                record.profile.documents.soatExpiryDate ?? curr.profile.documents.soatExpiryDate,
              rtmExpiryDate:
                record.profile.documents.rtmExpiryDate ?? curr.profile.documents.rtmExpiryDate,
            },
          },
          meta: {
            ...curr.meta,
            city: record.meta.city,
            serviceType: record.meta.serviceType,
            powertrain: record.meta.powertrain ?? curr.meta.powertrain,
            line: record.meta.line || curr.meta.line,
            version: record.meta.version || curr.meta.version,
            generation: record.meta.generation || curr.meta.generation,
            color: record.meta.color || curr.meta.color,
            vehicleClassLabel: record.meta.vehicleClassLabel || curr.meta.vehicleClassLabel,
            bodywork: record.meta.bodywork || curr.meta.bodywork,
            fuelType: record.meta.fuelType || curr.meta.fuelType,
            maskedOwnerDoc: record.meta.maskedOwnerDoc || curr.meta.maskedOwnerDoc,
            sideImageStoragePath:
              record.meta.sideImageStoragePath ?? curr.meta.sideImageStoragePath,
            sideImageSource:
              curr.meta.sideImageSource === 'user_photo'
                ? 'user_photo'
                : (record.meta.sideImageSource ?? curr.meta.sideImageSource),
            imageCreatedAt: curr.meta.imageCreatedAt ?? record.meta.imageCreatedAt ?? null,
            imageVerificationStatus:
              curr.meta.imageVerificationStatus ?? record.meta.imageVerificationStatus,
            imageIsRepresentative:
              curr.meta.imageIsRepresentative ?? record.meta.imageIsRepresentative,
            authorizedTechnicalInfo:
              record.meta.authorizedTechnicalInfo ?? curr.meta.authorizedTechnicalInfo,
            lookupHistory: mergedHistory,
            soatInsurer: record.meta.soatInsurer || curr.meta.soatInsurer,
            soatCheckedAt: record.meta.soatCheckedAt ?? curr.meta.soatCheckedAt,
            rtmCdaName: record.meta.rtmCdaName || curr.meta.rtmCdaName,
            rtmCheckedAt: record.meta.rtmCheckedAt ?? curr.meta.rtmCheckedAt,
            fines: record.meta.fines.lastCheckedAt ? record.meta.fines : curr.meta.fines,
            taxes: record.meta.taxes.lastCheckedAt ? record.meta.taxes : curr.meta.taxes,
          },
        };
      });
      onChangeGarage({
        ...updated,
        activeVehicleId: setPrimary ? existing.id : updated.activeVehicleId,
      });
    } else {
      const res = addVehicleToGarage(garage, record);
      if (!res.duplicate) {
        onChangeGarage({
          ...res.next,
          activeVehicleId: setPrimary ? record.id : res.next.activeVehicleId,
        });
      }
    }
    setShowEmptyLookup(false);
  };

  const handleActiveProfileChange = (nextProfile: VehicleProfileState) => {
    if (!activeVehicle) return;
    onChangeGarage(
      updateGarageVehicle(garage, activeVehicle.id, (curr) => ({
        ...curr,
        plate: curr.plate,
        profile: {
          ...nextProfile,
          vehicle: {
            ...nextProfile.vehicle,
            plate: curr.plate,
          },
        },
      }))
    );
  };

  const handleDeleteVehicle = (id: string) => {
    setConfirmDeleteId(null);
    onChangeGarage(removeGarageVehicle(garage, id));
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

  const handleCompleteReminder = (reminderId: string) => {
    if (!activeVehicle) return;
    const today = getTodayIsoDate();
    onChangeGarage(
      updateGarageVehicle(garage, activeVehicle.id, (curr) => ({
        ...curr,
        meta: {
          ...curr.meta,
          maintenanceReminders: curr.meta.maintenanceReminders.map((r) =>
            r.id === reminderId
              ? { ...r, completedAt: r.completedAt ? null : today }
              : r
          ),
        },
      }))
    );
  };

  const handleDeleteReminder = (reminderId: string) => {
    if (!activeVehicle) return;
    onChangeGarage(
      updateGarageVehicle(garage, activeVehicle.id, (curr) => ({
        ...curr,
        meta: {
          ...curr.meta,
          maintenanceReminders: curr.meta.maintenanceReminders.filter(
            (r) => r.id !== reminderId
          ),
        },
      }))
    );
  };

  const existingPlates = useMemo(
    () => garage.vehicles.map((v) => v.plate),
    [garage.vehicles]
  );

  const runtSource = OFFICIAL_VEHICLE_SOURCES.find((s) => s.id === 'runt')!;
  const cdaSource = OFFICIAL_VEHICLE_SOURCES.find((s) => s.id === 'cda')!;

  return (
    <div className="space-y-4">
      {/* 1. Virtual Garage Switcher Strip (Carros y Motocicletas por placa) */}
      <section aria-label="Selector de vehículos del garaje" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 tracking-tight">
              Garaje virtual ({garage.vehicles.length}{' '}
              {garage.vehicles.length === 1 ? 'vehículo' : 'vehículos'})
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="garage-open-integral-lookup-btn"
              onClick={() => {
                if (!activeVehicle) {
                  setShowEmptyLookup((prev) => !prev);
                } else {
                  setSubTab('consulta_integral');
                }
              }}
              className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                subTab === 'consulta_integral' || (!activeVehicle && showEmptyLookup)
                  ? 'liquid-glass-blue text-white'
                  : 'liquid-glass-chip text-slate-800 dark:text-slate-100'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              Consulta integral
            </button>
            <button
              type="button"
              data-testid="garage-open-add-btn"
              onClick={() => setAddModalOpen(true)}
              className="min-h-[38px] px-3.5 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Agregar
            </button>
          </div>
        </div>

        {garage.vehicles.length > 0 && (
          <div
            data-testid="garage-vehicle-switcher"
            className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1"
          >
            {garage.vehicles.map((veh) => {
              const isSelected = activeVehicle?.id === veh.id;
              const vehEval = evaluateVehicleObligations(veh);
              const isCar = veh.profile.vehicle.type === 'carro';
              const subLabel =
                [veh.profile.vehicle.brand, veh.profile.vehicle.model].filter(Boolean).join(' ') ||
                (isCar ? 'Carro · Pendiente RUNT' : 'Moto · Pendiente RUNT');

              return (
                <button
                  key={veh.id}
                  type="button"
                  data-testid={`garage-vehicle-card-${veh.plate}`}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectVehicle(veh.id)}
                  className={`min-w-[192px] max-w-[235px] shrink-0 text-left rounded-2xl p-3 transition-all ${
                    isSelected
                      ? 'liquid-glass-tile-active ring-1 ring-sky-500/40'
                      : 'liquid-glass-panel hover:brightness-105'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <ColombianPlateBadge
                      plate={veh.plate}
                      serviceType={veh.meta.serviceType}
                      size="sm"
                    />
                    <TrafficLightTriad activeTone={vehEval.overall.tone} size="sm" />
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white truncate">
                    {isCar ? (
                      <Car className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    ) : (
                      <Bike className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    )}
                    <span className="truncate">{subLabel}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300/80 truncate mt-0.5">
                    {
                      evaluatePicoYPlacaForDate({
                        plate: veh.plate,
                        vehicleType: veh.profile.vehicle.type,
                        powertrain: veh.meta.powertrain ?? 'combustion',
                        cityCode: veh.meta.city,
                      }).statusLabel
                    }{' '}
                    · {getCityOption(veh.meta.city).label.split(' ')[0]}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Empty Garage Onboarding State (or Direct Integral Lookup) */}
      {!activeVehicle || !evaluation ? (
        showEmptyLookup ? (
          <IntegralVehicleLookupModule
            garage={garage}
            defaultCity={defaultCity}
            onSaveDossierToGarage={handleSaveDossierToGarage}
          />
        ) : (
          <section
            data-testid="garage-empty-state"
            className="rounded-3xl liquid-glass-panel p-6 sm:p-8 text-center space-y-5"
          >
            <div className="flex justify-center">
              <ColombianPlateBadge plate="ABC123" size="lg" />
            </div>
            <div className="max-w-md mx-auto space-y-2">
              <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white font-display">
                Tu garaje virtual de carros y motos
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Consulta automáticamente por placa y documento del propietario (RUNT, SOAT,
                Tecnomecánica, SIMIT, Impuestos y Pico y Placa) o registra tu vehículo en el garaje.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left max-w-2xl mx-auto">
              <div className="rounded-2xl liquid-glass-tile p-3.5 space-y-1">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  1. Consulta por placa y documento
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  Carros, camionetas, motos, eléctricos, híbridos y comerciales bajo Ley 1581.
                </p>
              </div>
              <div className="rounded-2xl liquid-glass-tile p-3.5 space-y-1">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  2. Fuentes oficiales
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  Sin datos inventados: consultamos fuentes autorizadas y guardamos tus vigencias.
                </p>
              </div>
              <div className="rounded-2xl liquid-glass-tile p-3.5 space-y-1">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  3. Semáforo inteligente
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  Indicadores verde, amarillo, rojo y gris con recordatorios 30/15/7/3/1 días.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                data-testid="garage-empty-lookup-btn"
                onClick={() => setShowEmptyLookup(true)}
                className="min-h-[46px] px-6 rounded-full liquid-glass-blue text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Search className="w-4 h-4" />
                Consultar mi vehículo
              </button>
              <button
                type="button"
                data-testid="garage-empty-register-btn"
                onClick={() => setAddModalOpen(true)}
                className="min-h-[46px] px-5 rounded-full liquid-glass-chip text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Registro rápido por placa
              </button>
            </div>
          </section>
        )
      ) : (
        <>
          {/* 3. Active Vehicle Sub-Navigation */}
          <div
            role="tablist"
            aria-label="Vistas del vehículo activo"
            className="flex sm:grid sm:grid-cols-7 gap-1 p-1 rounded-2xl sm:rounded-full liquid-glass-chip overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: 'resumen', label: 'Resumen', icon: ShieldCheck },
                { id: 'consulta_integral', label: 'Consulta', icon: Search },
                { id: 'pico_y_placa', label: 'Pico y Placa', icon: TrafficCone },
                { id: 'seguros', label: 'SOAT', icon: ShieldCheck },
                { id: 'multas', label: 'Multas', icon: Scale },
                { id: 'mantenimiento', label: 'Taller', icon: Wrench },
                { id: 'gastos', label: 'Gastos', icon: Fuel },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const selected = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-testid={`garage-tab-${tab.id}`}
                  aria-selected={selected}
                  onClick={() => setSubTab(tab.id)}
                  className={`min-h-[40px] min-w-[92px] sm:min-w-0 flex-1 px-2.5 rounded-xl sm:rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                    selected
                      ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 0: INTEGRAL VEHICLE CONSULTATION MODULE (R5-INSPIRED) */}
          {subTab === 'consulta_integral' && (
            <IntegralVehicleLookupModule
              garage={garage}
              defaultCity={activeVehicle.meta.city}
              onSaveDossierToGarage={handleSaveDossierToGarage}
              onOpenGarageTab={(tab) => setSubTab(tab)}
            />
          )}

          {/* TAB 1: R5-INSPIRED PERSONALIZED VEHICLE DASHBOARD */}
          {subTab === 'resumen' && (
            <div className="space-y-4">
              {/* Hero: Vehicle Profile + Overall Obligations Traffic-Light Status */}
              <section
                data-testid="garage-vehicle-hero"
                className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <ColombianPlateBadge
                      plate={activeVehicle.plate}
                      serviceType={activeVehicle.meta.serviceType}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                        <span>
                          {activeVehicle.profile.vehicle.type === 'carro'
                            ? 'Automóvil'
                            : 'Motocicleta'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{getCityOption(activeVehicle.meta.city).label}</span>
                      </div>
                      <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white font-display truncate mt-0.5">
                        {formatVehicleDisplayHeadline(activeVehicle)}
                      </h3>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid="garage-edit-specs-btn"
                      onClick={() => setEditorSection('specs')}
                      className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar ficha
                    </button>
                    {confirmDeleteId === activeVehicle.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteVehicle(activeVehicle.id)}
                          className="min-h-[38px] px-3 rounded-full liquid-glass-red text-white text-xs font-semibold whitespace-nowrap"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[38px] px-2.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(activeVehicle.id)}
                        aria-label={`Eliminar vehículo ${activeVehicle.plate}`}
                        className="w-9 h-9 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Overall Obligations Status Banner (Green / Yellow / Red) */}
                <div
                  data-testid="garage-overall-status"
                  className={`rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    TRAFFIC_LIGHT_STYLES[evaluation.overall.tone].surfaceClass
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="pt-0.5 shrink-0">
                      <TrafficLightTriad activeTone={evaluation.overall.tone} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold opacity-80">
                        Estado general de obligaciones vehiculares
                      </p>
                      <p className="text-sm sm:text-base font-extrabold leading-snug">
                        {evaluation.overall.headline}
                      </p>
                      <p className="text-xs opacity-90 mt-0.5">
                        {evaluation.overall.subline}
                      </p>
                    </div>
                  </div>

                  {/* Numeric summary counters */}
                  <div className="flex items-center gap-3 sm:gap-4 shrink-0 text-xs tabular-nums border-t sm:border-t-0 sm:border-l border-current/15 pt-2.5 sm:pt-0 sm:pl-4">
                    <div>
                      <span className="block text-lg font-extrabold leading-none">
                        {evaluation.overall.greenCount}
                      </span>
                      <span className="text-[10px] font-semibold opacity-80">Al día</span>
                    </div>
                    <div>
                      <span className="block text-lg font-extrabold leading-none">
                        {evaluation.overall.yellowCount}
                      </span>
                      <span className="text-[10px] font-semibold opacity-80">Pend./Próx.</span>
                    </div>
                    <div>
                      <span className="block text-lg font-extrabold leading-none">
                        {evaluation.overall.redCount}
                      </span>
                      <span className="text-[10px] font-semibold opacity-80">Urgentes</span>
                    </div>
                  </div>
                </div>

                {/* Ficha técnica: Marca, Modelo, Línea, Año y Color */}
                <div className="pt-1 border-t border-slate-900/8 dark:border-white/10">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Ficha técnica del vehículo
                    </h4>
                    <a
                      href={runtSource.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 hover:underline"
                    >
                      Verificar en RUNT
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <dl
                    data-testid="garage-vehicle-specs"
                    className="grid grid-cols-2 sm:grid-cols-6 gap-x-4 gap-y-2.5 text-xs"
                  >
                    {[
                      { label: 'Marca', value: activeVehicle.profile.vehicle.brand },
                      { label: 'Modelo', value: activeVehicle.profile.vehicle.model },
                      { label: 'Línea', value: activeVehicle.meta.line },
                      { label: 'Año', value: activeVehicle.profile.vehicle.year ?? '' },
                      { label: 'Color', value: activeVehicle.meta.color },
                      {
                        label: 'Avalúo comercial',
                        value:
                          commercialValuation &&
                          commercialValuation.marketValueCop !== null &&
                          commercialValuation.marketValueCop > 0
                            ? formatCop(commercialValuation.marketValueCop)
                            : '',
                      },
                    ].map((spec) => (
                      <div key={spec.label} className="min-w-0">
                        <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                          {spec.label}
                        </dt>
                        <dd
                          className={`font-semibold truncate mt-0.5 ${
                            spec.value
                              ? 'text-slate-900 dark:text-white'
                              : 'text-amber-700 dark:text-amber-300/90 font-medium'
                          }`}
                        >
                          {spec.value || 'Pendiente de consulta'}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </section>

              {/* 4. Obligations Traffic-Light Grid: SOAT, RTM, Multas, Pico y Placa, Impuestos */}
              <section aria-label="Semáforo de obligaciones vehiculares" className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                    Obligaciones del vehículo
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Verde: al día · Amarillo: próximo/pendiente · Rojo: urgente
                  </span>
                </div>

                <div
                  className={`grid grid-cols-1 ${
                    compactLayout ? 'sm:grid-cols-2' : 'md:grid-cols-2 lg:grid-cols-3'
                  } gap-3`}
                >
                  {/* Card A: SOAT */}
                  <article
                    data-testid="obligation-card-soat"
                    className="rounded-2xl liquid-glass-panel p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                            SOAT
                          </h4>
                        </div>
                        <TrafficLightStatus
                          tone={evaluation.soat.tone}
                          label={evaluation.soat.statusLabel}
                          compact
                        />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {evaluation.soat.detail}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                      <a
                        href={evaluation.soat.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 hover:underline"
                      >
                        Consultar RUNT <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        data-testid="edit-soat-btn"
                        onClick={() => setSubTab('seguros')}
                        className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                      >
                        {evaluation.soat.isPendingQuery ? 'Abrir SOAT' : 'Gestionar SOAT'}
                      </button>
                    </div>
                  </article>

                  {/* Card B: Revisión Tecnomecánica */}
                  <article
                    data-testid="obligation-card-rtm"
                    className="rounded-2xl liquid-glass-panel p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Gauge className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                            Tecnomecánica
                          </h4>
                        </div>
                        <TrafficLightStatus
                          tone={evaluation.rtm.tone}
                          label={evaluation.rtm.statusLabel}
                          compact
                        />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {evaluation.rtm.detail}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                      <a
                        href={evaluation.rtm.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 hover:underline"
                      >
                        Consultar RUNT <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        data-testid="edit-rtm-btn"
                        onClick={() => setEditorSection('rtm')}
                        className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                      >
                        {evaluation.rtm.isPendingQuery ? 'Registrar fecha' : 'Actualizar'}
                      </button>
                    </div>
                  </article>

                  {/* Card C: Multas y Comparendos */}
                  <article
                    data-testid="obligation-card-fines"
                    className="rounded-2xl liquid-glass-panel p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Scale className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                            Multas y comparendos
                          </h4>
                        </div>
                        <TrafficLightStatus
                          tone={evaluation.fines.tone}
                          label={evaluation.fines.statusLabel}
                          compact
                        />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {evaluation.fines.detail}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                      <a
                        href={evaluation.fines.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 hover:underline"
                      >
                        Consultar SIMIT <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        data-testid="edit-fines-btn"
                        onClick={() => setSubTab('multas')}
                        className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                      >
                        {evaluation.fines.isPendingQuery ? 'Abrir multas' : 'Gestionar multas'}
                      </button>
                    </div>
                  </article>

                  {/* Card D: Pico y Placa del Día (City-specific official rule + traceability) */}
                  <article
                    data-testid="obligation-card-pico"
                    className="rounded-2xl liquid-glass-panel p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <TrafficCone className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                            Pico y placa hoy
                          </h4>
                        </div>
                        <TrafficLightStatus
                          tone={advancedPicoToday?.tone ?? evaluation.picoYPlaca.tone}
                          label={advancedPicoToday?.statusLabel ?? evaluation.picoYPlaca.statusLabel}
                          compact
                        />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {advancedPicoToday?.detail ?? evaluation.picoYPlaca.detail}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                        Horario: {advancedPicoToday?.scheduleLabel ?? evaluation.picoYPlaca.schedule} ·{' '}
                        {advancedPicoToday?.digitPositionLabel ?? 'Dígito'}{' '}
                        {advancedPicoToday?.relevantDigit ?? evaluation.picoYPlaca.lastDigit ?? '—'}
                      </p>
                      {advancedPicoToday && (
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                          Fuente: {advancedPicoToday.sourceName} · Act. {advancedPicoToday.lastUpdated}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                      <a
                        href={advancedPicoToday?.sourceUrl ?? evaluation.picoYPlaca.authorityUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 hover:underline"
                      >
                        Ver decreto local <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        data-testid="open-pico-module-btn"
                        onClick={() => setSubTab('pico_y_placa')}
                        className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                      >
                        Ver calendario
                      </button>
                    </div>
                  </article>

                  {/* Card E: Impuestos Vehiculares */}
                  <article
                    data-testid="obligation-card-taxes"
                    className="rounded-2xl liquid-glass-panel p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Landmark className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                            Impuestos vehiculares
                          </h4>
                        </div>
                        <TrafficLightStatus
                          tone={evaluation.taxes.tone}
                          label={evaluation.taxes.statusLabel}
                          compact
                        />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {evaluation.taxes.detail}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                      <a
                        href={evaluation.taxes.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 hover:underline"
                      >
                        Portal Hacienda <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        data-testid="edit-taxes-btn"
                        onClick={() => setEditorSection('taxes')}
                        className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                      >
                        {evaluation.taxes.isPendingQuery ? 'Registrar estado' : 'Actualizar'}
                      </button>
                    </div>
                  </article>
                </div>
              </section>

              {/* 5. Two-Column Split: Próximos Vencimientos + Recordatorios de Mantenimiento */}
              <div className={`grid grid-cols-1 ${compactLayout ? '' : 'lg:grid-cols-2'} gap-4`}>
                {/* Próximos vencimientos */}
                <section
                  data-testid="garage-upcoming-deadlines"
                  className="rounded-2xl liquid-glass-panel p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                        Próximos vencimientos
                      </h3>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {evaluation.upcomingDeadlines.length}{' '}
                      {evaluation.upcomingDeadlines.length === 1 ? 'registro' : 'registros'}
                    </span>
                  </div>

                  {evaluation.upcomingDeadlines.length === 0 ? (
                    <div className="rounded-xl liquid-glass-tile p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Aún no hay fechas registradas. Consulta tu SOAT, Tecnomecánica o impuestos en
                      los portales oficiales y regístralos aquí para ordenarlos por urgencia.
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-900/8 dark:divide-white/10">
                      {evaluation.upcomingDeadlines.slice(0, 6).map((item) => (
                        <li
                          key={item.id}
                          className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              {item.category}
                              {item.dueDate ? ` · ${formatShortDisplayDate(item.dueDate)}` : ''}
                              {item.dueKm ? ` · Meta ${formatKm(item.dueKm)}` : ''}
                            </p>
                          </div>
                          <TrafficLightStatus
                            tone={item.tone}
                            label={item.summary}
                            compact
                            className="shrink-0"
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Recordatorios de mantenimiento */}
                <section
                  data-testid="garage-maintenance-reminders"
                  className="rounded-2xl liquid-glass-panel p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BellRing className="w-4 h-4 text-amber-500 shrink-0" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                        Recordatorios de mantenimiento
                      </h3>
                    </div>
                    <button
                      type="button"
                      data-testid="garage-add-reminder-btn"
                      onClick={() => setEditorSection('reminder')}
                      className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Recordatorio
                    </button>
                  </div>

                  {/* Oil Change Status Bar */}
                  {oilStatus && (
                    <div className="rounded-xl liquid-glass-tile p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                          <Droplets className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          Cambio de aceite
                        </span>
                        <TrafficLightStatus
                          tone={
                            activeVehicle.profile.odometer.currentKm === 0
                              ? 'yellow'
                              : oilStatus.status === 'overdue'
                                ? 'red'
                                : oilStatus.status === 'due_soon'
                                  ? 'yellow'
                                  : 'green'
                          }
                          label={
                            activeVehicle.profile.odometer.currentKm === 0
                              ? 'Registra odómetro'
                              : oilStatus.label
                          }
                          compact
                        />
                      </div>
                      {activeVehicle.profile.odometer.currentKm > 0 && (
                        <>
                          <div className="h-1.5 rounded-full bg-slate-900/10 dark:bg-white/12 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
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
                            <span>Actual: {formatKm(activeVehicle.profile.odometer.currentKm)}</span>
                            <span>Próximo: {formatKm(oilStatus.nextDueKm)}</span>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Custom Maintenance Reminders List */}
                  {activeVehicle.meta.maintenanceReminders.length === 0 ? (
                    <p className="text-xs text-slate-600 dark:text-slate-300/85">
                      Agrega alertas de frenos, llantas, batería, kit de arrastre o filtros por fecha o kilometraje.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {activeVehicle.meta.maintenanceReminders.map((rem) => {
                        const remEval = evaluateMaintenanceReminderItem(
                          rem,
                          activeVehicle.profile.odometer.currentKm
                        );
                        return (
                          <li
                            key={rem.id}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-xl liquid-glass-tile"
                          >
                            <button
                              type="button"
                              onClick={() => handleCompleteReminder(rem.id)}
                              aria-label={
                                rem.completedAt
                                  ? `Marcar ${rem.title} como pendiente`
                                  : `Marcar ${rem.title} como realizado`
                              }
                              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                                rem.completedAt
                                  ? 'bg-emerald-500 text-white'
                                  : 'liquid-glass-chip text-slate-500 dark:text-slate-300'
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-xs font-bold truncate ${
                                  rem.completedAt
                                    ? 'line-through text-slate-500 dark:text-slate-400'
                                    : 'text-slate-900 dark:text-white'
                                }`}
                              >
                                {rem.title}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                <TrafficLightStatus
                                  tone={remEval.tone}
                                  label={remEval.statusLabel}
                                  compact
                                />
                                {rem.dueDate && (
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    · {formatShortDisplayDate(rem.dueDate)}
                                  </span>
                                )}
                                {rem.dueKm && (
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    · {formatKm(rem.dueKm)}
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteReminder(rem.id)}
                              aria-label={`Eliminar recordatorio ${rem.title}`}
                              className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 hover:text-rose-500 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <button
                    type="button"
                    onClick={() => setSubTab('mantenimiento')}
                    className="w-full min-h-[38px] px-3 rounded-xl liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-between"
                  >
                    <span>Gestionar odómetro e historial de taller</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </section>
              </div>

              {/* 6. Accesos Rápidos a Servicios Automotrices */}
              <section
                aria-label="Accesos rápidos a servicios automotrices"
                data-testid="garage-quick-services"
                className="rounded-2xl liquid-glass-panel p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                    Accesos rápidos a servicios automotrices
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Portales oficiales y herramientas
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    data-testid="quick-service-pico"
                    onClick={() => setSubTab('pico_y_placa')}
                    className="min-h-[76px] p-3 rounded-2xl liquid-glass-tile text-left flex flex-col justify-between gap-2 hover:brightness-105"
                  >
                    <TrafficCone className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                        Pico y Placa CO
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Calendario, Regional y alertas
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    data-testid="quick-service-soat"
                    onClick={() => setSubTab('seguros')}
                    className="min-h-[76px] p-3 rounded-2xl liquid-glass-tile text-left flex flex-col justify-between gap-2 hover:brightness-105"
                  >
                    <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                        SOAT y Seguros
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Vigencia, cotizar y bóveda
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    data-testid="quick-service-fines"
                    onClick={() => setSubTab('multas')}
                    className="min-h-[76px] p-3 rounded-2xl liquid-glass-tile text-left flex flex-col justify-between gap-2 hover:brightness-105"
                  >
                    <Scale className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                        Multas y SIMIT
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Descuentos, cursos y pagos
                      </p>
                    </div>
                  </button>

                  <a
                    href={getCityOption(activeVehicle.meta.city).taxUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[76px] p-3 rounded-2xl liquid-glass-tile flex flex-col justify-between gap-2 hover:brightness-105"
                  >
                    <div className="flex items-center justify-between">
                      <ReceiptText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <ExternalLink className="w-3 h-3 text-slate-400" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                        Impuestos
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Liquidación oficial
                      </p>
                    </div>
                  </a>

                  <a
                    href={cdaSource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[76px] p-3 rounded-2xl liquid-glass-tile flex flex-col justify-between gap-2 hover:brightness-105"
                  >
                    <div className="flex items-center justify-between">
                      <Gauge className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <ExternalLink className="w-3 h-3 text-slate-400" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                        Centros CDA
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Habilitados RUNT
                      </p>
                    </div>
                  </a>

                  <button
                    type="button"
                    data-testid="quick-service-expenses"
                    onClick={() => setSubTab('gastos')}
                    className="min-h-[76px] p-3 rounded-2xl liquid-glass-tile text-left flex flex-col justify-between gap-2 hover:brightness-105"
                  >
                    <Fuel className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                        Gasolina y gastos
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Rendimiento GPS
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    data-testid="quick-service-maintenance"
                    onClick={() => setSubTab('mantenimiento')}
                    className="min-h-[76px] p-3 rounded-2xl liquid-glass-tile text-left flex flex-col justify-between gap-2 hover:brightness-105"
                  >
                    <Wrench className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                        Hoja de vida
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Taller y aceite
                      </p>
                    </div>
                  </button>

                  {onOpenSosForVehicle && (
                    <button
                      type="button"
                      data-testid="quick-service-sos"
                      onClick={onOpenSosForVehicle}
                      className="min-h-[76px] p-3 rounded-2xl liquid-glass-tile text-left flex flex-col justify-between gap-2 hover:brightness-105"
                    >
                      <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                          Asistencia SOS
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Varada, robo y 123
                        </p>
                      </div>
                    </button>
                  )}

                  {onOpenRainMap && (
                    <button
                      type="button"
                      data-testid="quick-service-map"
                      onClick={onOpenRainMap}
                      className="min-h-[76px] p-3 rounded-2xl liquid-glass-tile text-left flex flex-col justify-between gap-2 hover:brightness-105"
                    >
                      <CloudRain className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                          Ruta sin lluvia
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Mapa y radar vivo
                        </p>
                      </div>
                    </button>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* TAB 1B: ADVANCED COLOMBIA PICO Y PLACA SYSTEM */}
          {subTab === 'pico_y_placa' && (
            <PicoYPlacaModule
              key={activeVehicle.id}
              activeVehicle={activeVehicle}
              allVehicles={garage.vehicles}
              onSelectVehicle={handleSelectVehicle}
              onUpdateVehiclePicoPrefs={handleUpdateVehiclePicoPrefs}
            />
          )}

          {/* TAB 2: SOAT & VEHICLE INSURANCE MODULE */}
          {subTab === 'seguros' && (
            <SoatInsuranceModule
              key={activeVehicle.id}
              vehicle={activeVehicle}
              onSyncVehicleSoat={handleSyncVehicleSoat}
            />
          )}

          {/* TAB 3: FINES, COMPARENDOS & FOTOMULTAS MODULE */}
          {subTab === 'multas' && (
            <FinesComparendosModule
              key={activeVehicle.id}
              vehicle={activeVehicle}
              onSyncVehicleFines={handleSyncVehicleFines}
            />
          )}

          {/* TAB 4: FULL ODOMETER, OIL CHANGE & MAINTENANCE LOG */}
          {subTab === 'mantenimiento' && (
            <VehicleProfileSection
              key={activeVehicle.id}
              state={activeVehicle.profile}
              onChange={handleActiveProfileChange}
            />
          )}

          {/* TAB 5: GPS FUEL TRACKER & MONTHLY EXPENSES */}
          {subTab === 'gastos' && (
            <VehicleExpensesSection
              key={activeVehicle.id}
              state={activeVehicle.profile}
              onChange={handleActiveProfileChange}
              fuelGpsStatus={fuelGpsStatus}
              fuelGpsError={fuelGpsError}
              onToggleFuelTracking={onToggleFuelTracking}
              onResetFuelAnchor={onResetFuelAnchor}
            />
          )}
        </>
      )}

      {/* Modals */}
      <AddVehicleModal
        open={addModalOpen}
        existingPlates={existingPlates}
        defaultCity={defaultCity}
        onClose={() => setAddModalOpen(false)}
        onCreateVehicle={handleCreateVehicle}
      />

      <ObligationEditorModal
        open={editorSection !== null}
        section={editorSection}
        vehicle={activeVehicle}
        onClose={() => setEditorSection(null)}
        onSaveVehicle={handleSaveActiveVehicle}
      />
    </div>
  );
};
