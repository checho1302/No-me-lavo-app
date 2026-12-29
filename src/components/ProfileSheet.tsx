import React, { useEffect, useMemo, useState } from 'react';
import {
  Bike,
  Bookmark,
  Cloud,
  Compass,
  LocateFixed,
  LogOut,
  MapPin,
  Moon,
  Route,
  SlidersHorizontal,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';
import { TroppaAccountIcon } from './TroppaAccountIcon';
import { useFirebaseAuth } from '../contexts/FirebaseAuthContext';
import { getAuthProviderDisplayLabel } from '../utils/authErrorMessages';
import { SocialAuthButtons } from './auth/SocialAuthButtons';
import type { FavoriteLocation, UserPreferences } from '../types/weather';
import { PWAInstallButton } from './PWAInstallButton';
import type { FuelGpsTrackingStatus } from './VehicleExpensesSection';
import { GarageDashboard } from './garage/GarageDashboard';
import { TroppaSheetShell } from './garage/TroppaSheetShell';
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
  const {
    user,
    signingInProvider,
    authError,
    signInWithGoogle,
    signInWithApple,
    signOutUser,
  } = useFirebaseAuth();
  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab ?? 'pasaporte');
  const activeProviderLabel = useMemo(
    () => getAuthProviderDisplayLabel(user?.providerData),
    [user]
  );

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

  const profileTopBar = (
    <div className="space-y-3">
      {/* Compact User Summary + Ajustes Toggle */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-full bg-[#2B2B2B] dark:bg-[#15181E] text-[#B5ED33] border border-transparent dark:border-white/10 flex items-center justify-center shrink-0">
            <TroppaAccountIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[14.5px] font-semibold text-[#242424] dark:text-white font-display truncate leading-tight">
              {user
                ? user.displayName || user.email?.split('@')[0] || 'Mi Cuenta Troppa'
                : 'Mi Cuenta Troppa'}
            </p>
            <p className="text-[11.5px] font-light text-[#787D85] dark:text-[#9CA3AF] truncate mt-0.5">
              {user
                ? `${user.email || 'Sesión activa'} · ${activeProviderLabel}`
                : `${activeLocation.locality}, ${activeLocation.city}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          data-testid="profile-ajustes-btn"
          onClick={() =>
            setActiveTab((prev) => (prev === 'ajustes' ? 'pasaporte' : 'ajustes'))
          }
          aria-label="Ajustes de la aplicación"
          aria-pressed={activeTab === 'ajustes'}
          title="Ajustes"
          className={`w-10 h-10 flex items-center justify-center rounded-full shrink-0 transition-all cursor-pointer ${
            activeTab === 'ajustes'
              ? 'bg-[#2B2B2B] dark:bg-[#B5ED33] text-[#B5ED33] dark:text-[#1D2215]'
              : 'bg-[#F1F2F3] dark:bg-[#2C303A] text-[#3A3E45] dark:text-[#E5E7EB] hover:bg-[#E5E7EB] dark:hover:bg-[#373C48]'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* Crisp 4-Column Troppa Pill Segmented Tabs */}
      <div
        role="tablist"
        aria-label="Secciones del perfil"
        className="grid grid-cols-4 gap-1 p-1 rounded-full bg-[#F5F6F7] dark:bg-[#15181E] border border-black/[0.04] dark:border-white/[0.06]"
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
              className={`min-h-[36px] px-1.5 sm:px-2.5 rounded-full text-[11px] sm:text-[12px] transition-all inline-flex items-center justify-center gap-1 whitespace-nowrap min-w-0 cursor-pointer ${
                selected
                  ? 'bg-white dark:bg-[#2E323D] text-[#222222] dark:text-white font-medium shadow-[0_2px_8px_rgba(0,0,0,0.08)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.35)]'
                  : 'text-[#8E9299] dark:text-[#9CA3AF] hover:text-[#2B2B2B] dark:hover:text-white font-light'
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
                  className="min-w-[16px] h-[16px] px-1 rounded-full bg-[#B5ED33] text-[#1D2215] text-[9px] font-bold inline-flex items-center justify-center tabular-nums shrink-0"
                >
                  {urgentVehicleAlerts}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <TroppaSheetShell
      open={open}
      onClose={onClose}
      title="MI CUENTA TROPPA"
      titleId="profile-sheet-title"
      closeLabel="Cerrar perfil"
      testId="profile-sheet"
      maxWidth="md"
      topBar={profileTopBar}
    >
      <div className="flex-1 min-h-0 overflow-y-auto safe-scroll-y px-4 sm:px-5 pb-5 pt-3.5 space-y-4">
        {/* Quick Google & Apple Sign-In Card (immediately visible when signed out outside Ajustes) */}
          {activeTab !== 'ajustes' && (
            <div
              data-testid="profile-quick-auth-card"
              className="rounded-2xl liquid-glass-panel p-4 space-y-3"
            >
              {user ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Cloud className="w-3.5 h-3.5 text-[#84BD11] shrink-0" />
                      <span>Sesión activa con {activeProviderLabel}</span>
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300/80 truncate mt-0.5">
                      {user.displayName || user.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="profile-signout-btn"
                    onClick={() => void signOutUser()}
                    className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Salir
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Cloud className="w-4 h-4 text-[#84BD11] shrink-0" />
                      <span>Inicia sesión en Troppa</span>
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300/80 mt-0.5">
                      Sincroniza tus vehículos, vencimientos y consultas de forma segura.
                    </p>
                  </div>
                  <SocialAuthButtons
                    signingInProvider={signingInProvider}
                    onSignInGoogle={() => void signInWithGoogle()}
                    onSignInApple={() => void signInWithApple()}
                    authError={authError}
                    testIdPrefix="profile-quick-auth"
                  />
                </>
              )}
            </div>
          )}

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
              <div
                data-testid="profile-ajustes-auth-card"
                className="rounded-2xl liquid-glass-panel p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Cloud className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                      Cuenta y respaldo seguro
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300/80 truncate mt-0.5">
                      {user
                        ? `${user.displayName || user.email} · Conectado con ${activeProviderLabel}`
                        : 'Inicia sesión con Google o Apple para proteger tus consultas vehiculares'}
                    </p>
                  </div>
                  {user && (
                    <button
                      type="button"
                      onClick={() => void signOutUser()}
                      className="min-h-[40px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Salir
                    </button>
                  )}
                </div>

                {!user && (
                  <SocialAuthButtons
                    signingInProvider={signingInProvider}
                    onSignInGoogle={() => void signInWithGoogle()}
                    onSignInApple={() => void signInWithApple()}
                    authError={authError}
                    testIdPrefix="profile-ajustes-auth"
                  />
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
                      data-testid="theme-light-btn"
                      aria-pressed={preferences.theme === 'light'}
                      onClick={() => onUpdatePreferences({ theme: 'light' })}
                      className={`min-h-[34px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                        preferences.theme === 'light'
                          ? 'bg-[#2B2B2B] text-white shadow-sm'
                          : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" /> Claro
                    </button>
                    <button
                      type="button"
                      data-testid="theme-dark-btn"
                      aria-pressed={preferences.theme === 'dark'}
                      onClick={() => onUpdatePreferences({ theme: 'dark' })}
                      className={`min-h-[34px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                        preferences.theme === 'dark'
                          ? 'bg-[#B5ED33] text-[#1D2215] shadow-sm'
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
                        aria-pressed={preferences.tempUnit === unit}
                        onClick={() => onUpdatePreferences({ tempUnit: unit })}
                        className={`min-h-[34px] px-3.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                          preferences.tempUnit === unit
                            ? 'bg-[#2B2B2B] text-white dark:bg-[#B5ED33] dark:text-[#1D2215] shadow-sm'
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
    </TroppaSheetShell>
  );
};
