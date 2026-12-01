import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Bookmark,
  Car,
  ChevronRight,
  LocateFixed,
  MapPin,
  Moon,
  Sun,
  Trash2,
  User,
  Wallet,
  X,
} from 'lucide-react';
import type { FavoriteLocation, UserPreferences } from '../types/weather';
import { PWAInstallButton } from './PWAInstallButton';
import { VehicleProfileSection } from './VehicleProfileSection';
import {
  VehicleExpensesSection,
  type FuelGpsTrackingStatus,
} from './VehicleExpensesSection';
import {
  countUrgentVehicleAlerts,
  formatCop,
  formatKm,
  formatVehicleSummaryTitle,
  getCurrentYearMonth,
  isVehicleRegistered,
  summarizeMonthlyExpenses,
  type VehicleProfileState,
} from '../utils/vehicleLogic';

type ProfileTab = 'general' | 'vehiculo' | 'gastos';

interface ProfileSheetProps {
  open: boolean;
  onClose: () => void;
  preferences: UserPreferences;
  activeLocation: {
    label: string;
    locality: string;
    city: string;
    latitude: number;
    longitude: number;
  };
  favorites: FavoriteLocation[];
  gpsEnabled: boolean;
  vehicleState: VehicleProfileState;
  onChangeVehicleState: (next: VehicleProfileState) => void;
  fuelGpsStatus: FuelGpsTrackingStatus;
  fuelGpsError: string | null;
  onToggleFuelTracking: () => void;
  onResetFuelAnchor: () => void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onRequestGps: () => void;
  onRevokeGps: () => void;
  onSaveCurrentFavorite: () => Promise<void>;
  onSelectFavorite: (fav: FavoriteLocation) => void;
  onDeleteFavorite: (id: string) => Promise<void>;
  onOpenLocations: () => void;
}

export const ProfileSheet: React.FC<ProfileSheetProps> = ({
  open,
  onClose,
  preferences,
  activeLocation,
  favorites,
  gpsEnabled,
  vehicleState,
  onChangeVehicleState,
  fuelGpsStatus,
  fuelGpsError,
  onToggleFuelTracking,
  onResetFuelAnchor,
  onUpdatePreferences,
  onRequestGps,
  onRevokeGps,
  onSaveCurrentFavorite,
  onSelectFavorite,
  onDeleteFavorite,
  onOpenLocations,
}) => {
  const [activeTab, setActiveTab] = useState<ProfileTab>('general');

  const urgentVehicleAlerts = useMemo(
    () => countUrgentVehicleAlerts(vehicleState),
    [vehicleState]
  );

  const currentMonthSummary = useMemo(
    () => summarizeMonthlyExpenses(vehicleState.expenses, getCurrentYearMonth()),
    [vehicleState.expenses]
  );

  if (!open) return null;

  const vehicleRegistered = isVehicleRegistered(vehicleState.vehicle);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/15 dark:bg-black/35 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-sheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 sm:hidden" />

        {/* Header with circular profile badge */}
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-slate-900/10 dark:border-white/12">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full liquid-glass-blue text-white flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="profile-sheet-title"
                className="text-base font-bold text-slate-900 dark:text-white font-display truncate"
              >
                Mi perfil · No me lavo app
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300/80 truncate">
                {activeLocation.locality}, {activeLocation.city}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar perfil"
            className="w-10 h-10 flex items-center justify-center rounded-full liquid-glass-chip text-slate-700 dark:text-white/85 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Liquid Glass Segmented Navigation Tabs */}
        <div className="px-5 pt-3 pb-2 shrink-0">
          <div
            role="tablist"
            aria-label="Secciones del perfil"
            className="grid grid-cols-3 gap-1 p-1 rounded-full liquid-glass-chip"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'general'}
              onClick={() => setActiveTab('general')}
              className={`min-h-[36px] px-2.5 rounded-full text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5 ${
                activeTab === 'general'
                  ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              General
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'vehiculo'}
              onClick={() => setActiveTab('vehiculo')}
              className={`min-h-[36px] px-2.5 rounded-full text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5 ${
                activeTab === 'vehiculo'
                  ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <span>Mi vehículo</span>
              {urgentVehicleAlerts > 0 && (
                <span
                  aria-label={`${urgentVehicleAlerts} alertas de vehículo`}
                  className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums"
                >
                  {urgentVehicleAlerts}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'gastos'}
              onClick={() => setActiveTab('gastos')}
              className={`min-h-[36px] px-2.5 rounded-full text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5 ${
                activeTab === 'gastos'
                  ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <span>Gastos</span>
              {vehicleState.fuelTracker.trackingActive && (
                <span
                  aria-label="Medición GPS de gasolina activa"
                  className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"
                />
              )}
            </button>
          </div>
        </div>

        <div className="overflow-y-auto px-5 pb-5 pt-2 space-y-5">
          {activeTab === 'general' && (
            <>
              {/* Quick Vehicle Summary Card */}
              <div className="rounded-2xl liquid-glass-panel p-4 space-y-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('vehiculo')}
                  className="w-full flex items-center justify-between gap-3 text-left group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full liquid-glass-blue text-white flex items-center justify-center shrink-0">
                      {vehicleState.vehicle.type === 'carro' ? (
                        <Car className="w-4 h-4" />
                      ) : (
                        <Bike className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white font-display truncate">
                        {vehicleRegistered
                          ? formatVehicleSummaryTitle(vehicleState.vehicle)
                          : 'Mi moto o carro'}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300/80 truncate tabular-nums">
                        {vehicleRegistered
                          ? `${formatKm(vehicleState.odometer.currentKm)} · Gasto mes: ${formatCop(
                              currentMonthSummary.monthTotalCop
                            )}`
                          : 'Registra marca, cilindraje, SOAT, aceite y gastos'}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('vehiculo')}
                    className="flex-1 min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5"
                  >
                    {urgentVehicleAlerts > 0 ? (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                        {urgentVehicleAlerts} pendiente{urgentVehicleAlerts > 1 ? 's' : ''}
                      </>
                    ) : (
                      'Ver SOAT y aceite'
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('gastos')}
                    className="flex-1 min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center justify-center gap-1.5"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    Gastos del mes
                  </button>
                </div>
              </div>

              {/* Quick Appearance & Units */}
              <div className="rounded-2xl liquid-glass-panel p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    Tema visual
                  </span>
                  <div className="inline-flex rounded-full liquid-glass-chip p-1 gap-1">
                    <button
                      type="button"
                      onClick={() => onUpdatePreferences({ theme: 'light' })}
                      className={`min-h-[34px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                        preferences.theme === 'light'
                          ? 'liquid-glass-blue text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" /> Claro
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePreferences({ theme: 'dark' })}
                      className={`min-h-[34px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                        preferences.theme === 'dark'
                          ? 'liquid-glass-blue text-white'
                          : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" /> Oscuro
                    </button>
                  </div>
                </div>

                <div className="h-px bg-slate-900/8 dark:bg-white/10" />

                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    Temperatura
                  </span>
                  <div className="inline-flex rounded-full liquid-glass-chip p-1 gap-1">
                    {(['C', 'F'] as const).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => onUpdatePreferences({ tempUnit: unit })}
                        className={`min-h-[34px] px-3.5 rounded-full text-xs font-semibold transition-all ${
                          preferences.tempUnit === unit
                            ? 'liquid-glass-blue text-white'
                            : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                        }`}
                      >
                        °{unit}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Location & GPS */}
              <div className="rounded-2xl liquid-glass-panel p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      Ubicación
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300/80">
                      {gpsEnabled ? 'GPS activado' : 'Selección manual'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={gpsEnabled ? onRevokeGps : onRequestGps}
                    className={`min-h-[40px] px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 ${
                      gpsEnabled
                        ? 'liquid-glass-chip text-slate-800 dark:text-white'
                        : 'liquid-glass-blue text-white'
                    }`}
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                    {gpsEnabled ? 'Desactivar GPS' : 'Usar mi GPS'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLocations();
                  }}
                  className="w-full min-h-[42px] px-4 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  Cambiar ciudad o localidad
                </button>
              </div>

              {/* Saved Favorites */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                    Lugares favoritos
                  </h3>
                  <button
                    type="button"
                    onClick={() => void onSaveCurrentFavorite()}
                    className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1.5"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    Guardar actual
                  </button>
                </div>

                {favorites.length === 0 ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300/80 rounded-2xl liquid-glass-panel px-4 py-3">
                    Guarda tu casa o trabajo para ver si llueve con un toque.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {favorites.map((fav) => (
                      <div
                        key={fav.id}
                        className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl liquid-glass-panel"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectFavorite(fav);
                            onClose();
                          }}
                          className="flex-1 min-h-[36px] text-left min-w-0"
                        >
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {fav.label}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300/80 truncate">
                            {fav.city}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteFavorite(fav.id)}
                          aria-label={`Eliminar ${fav.label}`}
                          className="w-9 h-9 rounded-full liquid-glass-chip flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Install PWA */}
              <div className="pt-3 border-t border-slate-900/10 dark:border-white/12">
                <PWAInstallButton />
              </div>
            </>
          )}

          {activeTab === 'vehiculo' && (
            <VehicleProfileSection
              state={vehicleState}
              onChange={onChangeVehicleState}
            />
          )}

          {activeTab === 'gastos' && (
            <VehicleExpensesSection
              state={vehicleState}
              onChange={onChangeVehicleState}
              fuelGpsStatus={fuelGpsStatus}
              fuelGpsError={fuelGpsError}
              onToggleFuelTracking={onToggleFuelTracking}
              onResetFuelAnchor={onResetFuelAnchor}
            />
          )}
        </div>
      </div>
    </div>
  );
};
