import React, { useEffect, useMemo, useState } from 'react';
import {
  Bike,
  Bookmark,
  Cloud,
  Compass,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Moon,
  Route,
  SlidersHorizontal,
  Sun,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { useFirebaseAuth } from '../contexts/FirebaseAuthContext';
import type { FavoriteLocation, UserPreferences } from '../types/weather';
import { PWAInstallButton } from './PWAInstallButton';
import type { FuelGpsTrackingStatus } from './VehicleExpensesSection';
import { GarageDashboard } from './garage/GarageDashboard';
import {
  PassportPlacesSection,
  type RodadaGpsStatus,
} from './PassportPlacesSection';
import { RodadasSection } from './RodadasSection';
import { CommunitySection } from './CommunitySection';
import type { VehicleProfileState } from '../utils/vehicleLogic';
import {
  countGarageAttentionBadges,
  type ColombianCityCode,
  type VirtualGarageState,
} from '../utils/garageLogic';
import type {
  MotoPassportState,
  PassportPlace,
} from '../utils/passportLogic';

export type ProfileTab = 'pasaporte' | 'rodadas' | 'garage' | 'comunidad' | 'ajustes';

interface ProfileSheetProps {
  open: boolean;
  initialTab?: ProfileTab;
  onClose: () => void;
  preferences: UserPreferences;
  activeLocation: {
    label: string;
    locality: string;
    city: string;
    latitude: number;
    longitude: number;
  };
  liveCoords: { lat: number; lng: number } | null;
  liveSpeedKmh: number;
  favorites: FavoriteLocation[];
  gpsEnabled: boolean;
  garageState: VirtualGarageState;
  onChangeGarageState: (next: VirtualGarageState) => void;
  defaultGarageCity?: ColombianCityCode;
  vehicleState: VehicleProfileState;
  onChangeVehicleState: (next: VehicleProfileState) => void;
  onOpenSosForVehicle?: () => void;
  fuelGpsStatus: FuelGpsTrackingStatus;
  fuelGpsError: string | null;
  onToggleFuelTracking: () => void;
  onResetFuelAnchor: () => void;
  passportState: MotoPassportState;
  onChangePassportState: (next: MotoPassportState) => void;
  rodadaGpsStatus: RodadaGpsStatus;
  rodadaGpsError: string | null;
  onStartRodada: (options?: { title?: string; targetPlaceId?: string | null }) => void;
  onFinishRodada: (saveToHistory?: boolean) => void;
  onDeleteRodada: (id: string) => void;
  onVerifyPlaceGps: (place: PassportPlace) => {
    checkedIn: boolean;
    message: string;
  };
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
  initialTab,
  onClose,
  preferences,
  activeLocation,
  liveCoords,
  liveSpeedKmh,
  favorites,
  gpsEnabled,
  garageState,
  onChangeGarageState,
  defaultGarageCity = 'bogota',
  vehicleState,
  onOpenSosForVehicle,
  fuelGpsStatus,
  fuelGpsError,
  onToggleFuelTracking,
  onResetFuelAnchor,
  passportState,
  onChangePassportState,
  rodadaGpsStatus,
  rodadaGpsError,
  onStartRodada,
  onFinishRodada,
  onDeleteRodada,
  onVerifyPlaceGps,
  onUpdatePreferences,
  onRequestGps,
  onRevokeGps,
  onSaveCurrentFavorite,
  onSelectFavorite,
  onDeleteFavorite,
  onOpenLocations,
}) => {
  const { user, signingIn, signInWithGoogle, signOutUser } = useFirebaseAuth();
  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab ?? 'pasaporte');

  useEffect(() => {
    if (open && initialTab) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  const urgentVehicleAlerts = useMemo(
    () => countGarageAttentionBadges(garageState).urgentTotal,
    [garageState]
  );

  if (!open) return null;

  const isRiding = Boolean(passportState.activeRodada?.active);

  const tabs: Array<{
    id: Exclude<ProfileTab, 'ajustes'>;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'pasaporte', label: 'Pasaporte', icon: Compass },
    { id: 'rodadas', label: 'Rodadas', icon: Route },
    { id: 'garage', label: 'Mi Garage', icon: Bike },
    { id: 'comunidad', label: 'Comunidad', icon: Users },
  ];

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
      <div className="w-full max-w-xl safe-sheet-shell flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 sm:hidden" />

        {/* Header with circular profile badge, Ajustes toggle & Close */}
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
                Pasaporte Motero
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300/80 truncate">
                {activeLocation.locality}, {activeLocation.city}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setActiveTab((prev) => (prev === 'ajustes' ? 'pasaporte' : 'ajustes'))
              }
              aria-label="Ajustes de la aplicación"
              aria-pressed={activeTab === 'ajustes'}
              title="Ajustes"
              className={`w-10 h-10 flex items-center justify-center rounded-full shrink-0 transition-all ${
                activeTab === 'ajustes'
                  ? 'liquid-glass-blue text-white'
                  : 'liquid-glass-chip text-slate-700 dark:text-white/85'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar perfil"
              className="w-10 h-10 flex items-center justify-center rounded-full liquid-glass-chip text-slate-700 dark:text-white/85 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Crisp 4-Column Liquid Glass Segmented Tabs (Zero Clipping on Mobile & Desktop) */}
        <div className="px-4 sm:px-5 pt-3 pb-2 shrink-0">
          <div
            role="tablist"
            aria-label="Secciones del perfil"
            className="grid grid-cols-4 gap-1 p-1 rounded-full liquid-glass-chip"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[36px] px-1.5 sm:px-2.5 rounded-full text-[11px] sm:text-xs font-semibold transition-all inline-flex items-center justify-center gap-1 whitespace-nowrap min-w-0 ${
                    selected
                      ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
                  <span className="truncate">{tab.label}</span>
                  {tab.id === 'rodadas' && isRiding && (
                    <span
                      aria-label="Rodada GPS en curso"
                      className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"
                    />
                  )}
                  {tab.id === 'garage' && urgentVehicleAlerts > 0 && (
                    <span
                      aria-label={`${urgentVehicleAlerts} alertas de vehículo`}
                      className="min-w-[16px] h-[16px] px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold inline-flex items-center justify-center tabular-nums shrink-0"
                    >
                      {urgentVehicleAlerts}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-y-auto px-5 pb-5 pt-2 space-y-5">
          {activeTab === 'pasaporte' && (
            <PassportPlacesSection
              passportState={passportState}
              vehicleState={vehicleState}
              liveCoords={liveCoords}
              fallbackCoords={{
                lat: activeLocation.latitude,
                lng: activeLocation.longitude,
              }}
              gpsActive={gpsEnabled && Boolean(liveCoords)}
              rodadaGpsStatus={rodadaGpsStatus}
              rodadaGpsError={rodadaGpsError}
              onChangePassport={onChangePassportState}
              onStartRodada={onStartRodada}
              onFinishRodada={() => onFinishRodada(true)}
              onVerifyPlaceGps={onVerifyPlaceGps}
              onGoToRodadasTab={() => setActiveTab('rodadas')}
            />
          )}

          {activeTab === 'rodadas' && (
            <RodadasSection
              passportState={passportState}
              rodadaGpsStatus={rodadaGpsStatus}
              rodadaGpsError={rodadaGpsError}
              liveSpeedKmh={liveSpeedKmh}
              onStartRodada={onStartRodada}
              onFinishRodada={onFinishRodada}
              onDeleteRodada={onDeleteRodada}
            />
          )}

          {activeTab === 'garage' && (
            <GarageDashboard
              garage={garageState}
              onChangeGarage={onChangeGarageState}
              defaultCity={defaultGarageCity}
              fuelGpsStatus={fuelGpsStatus}
              fuelGpsError={fuelGpsError}
              onToggleFuelTracking={onToggleFuelTracking}
              onResetFuelAnchor={onResetFuelAnchor}
              onOpenSosForVehicle={onOpenSosForVehicle}
              onOpenRainMap={onClose}
              compactLayout
            />
          )}

          {activeTab === 'comunidad' && (
            <CommunitySection
              passportState={passportState}
              vehicleState={vehicleState}
              onChangePassport={onChangePassportState}
            />
          )}

          {activeTab === 'ajustes' && (
            <>
              {/* Account & Ley 1581 Cloud Sync */}
              <div className="rounded-2xl liquid-glass-panel p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Cloud className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    Cuenta y respaldo seguro
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300/80 truncate mt-0.5">
                    {user
                      ? `${user.displayName || user.email} · Protegido por Firebase Auth`
                      : 'Inicia sesión con Google para proteger tus consultas vehiculares'}
                  </p>
                </div>
                {user ? (
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="min-h-[40px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Salir
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void signInWithGoogle()}
                    className="min-h-[40px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    {signingIn ? 'Conectando...' : 'Google'}
                  </button>
                )}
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
        </div>
      </div>
    </div>
  );
};
