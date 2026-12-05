import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  Bike,
  Bookmark,
  Check,
  Compass,
  LocateFixed,
  MapPin,
  Moon,
  Route,
  Sun,
  Trash2,
  User,
  Users,
  Vote,
  Wallet,
} from 'lucide-react';
import { POLITICAL_NEWS } from '../../data/colombiaPoliticalData';
import type { CitizenProfileState, SavedPollingStation } from '../../types/political';
import type { FavoriteLocation, UserPreferences } from '../../types/weather';
import type { MotoPassportState, PassportPlace } from '../../utils/passportLogic';
import { countUrgentVehicleAlerts, type VehicleProfileState } from '../../utils/vehicleLogic';
import { CommunitySection } from '../CommunitySection';
import { PassportPlacesSection, type RodadaGpsStatus } from '../PassportPlacesSection';
import { PWAInstallButton } from '../PWAInstallButton';
import { RodadasSection } from '../RodadasSection';
import {
  VehicleExpensesSection,
  type FuelGpsTrackingStatus,
} from '../VehicleExpensesSection';
import { VehicleProfileSection } from '../VehicleProfileSection';

export type UnifiedProfileTab = 'ciudadano' | 'pasaporte' | 'rodadas' | 'garage' | 'comunidad';

interface CitizenProfileViewProps {
  initialTab?: UnifiedProfileTab;
  citizenProfile: CitizenProfileState;
  onUpdateCitizenProfile: (patch: Partial<CitizenProfileState>) => void;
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
  vehicleState: VehicleProfileState;
  onChangeVehicleState: (next: VehicleProfileState) => void;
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
  onVerifyPlaceGps: (place: PassportPlace) => { checkedIn: boolean; message: string };
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onRequestGps: () => void;
  onRevokeGps: () => void;
  onSaveCurrentFavorite: () => Promise<void>;
  onSelectFavorite: (fav: FavoriteLocation) => void;
  onDeleteFavorite: (id: string) => Promise<void>;
  onOpenLocations: () => void;
  onOpenPollingLookup: () => void;
  onOpenPollingStationOnMap: (station: SavedPollingStation) => void;
}

export const CitizenProfileView: React.FC<CitizenProfileViewProps> = ({
  initialTab = 'ciudadano',
  citizenProfile,
  onUpdateCitizenProfile,
  preferences,
  activeLocation,
  liveCoords,
  liveSpeedKmh,
  favorites,
  gpsEnabled,
  vehicleState,
  onChangeVehicleState,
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
  onOpenPollingLookup,
  onOpenPollingStationOnMap,
}) => {
  const [activeTab, setActiveTab] = useState<UnifiedProfileTab>(initialTab);
  const [garageSubTab, setGarageSubTab] = useState<'vehiculo' | 'gastos'>('vehiculo');
  const [nameDraft, setNameDraft] = useState(citizenProfile.displayName);
  const [savedNotice, setSavedNotice] = useState(false);

  const urgentVehicleAlerts = useMemo(
    () => countUrgentVehicleAlerts(vehicleState),
    [vehicleState]
  );

  const bookmarkedNews = useMemo(
    () => POLITICAL_NEWS.filter((n) => citizenProfile.bookmarkedNewsIds.includes(n.id)),
    [citizenProfile.bookmarkedNewsIds]
  );

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameDraft.trim();
    if (clean.length < 2) return;
    onUpdateCitizenProfile({ displayName: clean });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const tabs: Array<{
    id: UnifiedProfileTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'ciudadano', label: 'Ciudadano', icon: User },
    { id: 'pasaporte', label: 'Pasaporte', icon: Compass },
    { id: 'rodadas', label: 'Rodadas', icon: Route },
    { id: 'garage', label: 'Mi vehículo', icon: Bike },
    { id: 'comunidad', label: 'Comunidad', icon: Users },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6">
      {/* Header Identity Banner */}
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-[#0B66FF] text-white font-display font-bold text-xl flex items-center justify-center shrink-0">
            {citizenProfile.displayName.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white truncate">
              {citizenProfile.displayName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {activeLocation.locality}, {activeLocation.city} · {citizenProfile.reminderEventIds.length}{' '}
              recordatorios · {favorites.length} lugares guardados
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenLocations}
          className="self-start sm:self-auto min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-2 whitespace-nowrap transition-colors"
        >
          <MapPin className="w-4 h-4 text-[#0B66FF] dark:text-[#60A5FA]" />
          <span>Cambiar territorio</span>
        </button>
      </div>

      {/* Section Sub-Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Apartados del perfil"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`profile-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.id === 'garage' && urgentVehicleAlerts > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-bold text-amber-500">
                  ({urgentVehicleAlerts})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'ciudadano' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Citizen Details & Polling Station */}
          <div className="lg:col-span-7 space-y-5">
            {/* Personalization Form */}
            <section className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Datos de personalización
              </h2>
              <form onSubmit={handleSaveName} className="space-y-3">
                <label
                  htmlFor="citizen-name-input"
                  className="block text-xs font-semibold text-slate-600 dark:text-slate-400"
                >
                  Nombre visible en el dashboard
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="citizen-name-input"
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    maxLength={40}
                    className="flex-1 h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="h-11 px-4 rounded-xl bg-[#0B66FF] hover:bg-[#0955D9] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <Check className="w-4 h-4" />
                    <span>{savedNotice ? 'Guardado' : 'Guardar nombre'}</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Saved Polling Station */}
            <section className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                  Mi puesto de votación
                </h2>
                <button
                  type="button"
                  onClick={onOpenPollingLookup}
                  className="text-xs font-semibold text-[#0B66FF] dark:text-[#60A5FA] hover:underline"
                >
                  {citizenProfile.savedPollingStation ? 'Actualizar consulta' : 'Consultar ahora'}
                </button>
              </div>

              {citizenProfile.savedPollingStation ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 space-y-2.5">
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                    Puesto guardado · Mesa {citizenProfile.savedPollingStation.tableNumber}
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {citizenProfile.savedPollingStation.stationName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {citizenProfile.savedPollingStation.address} ·{' '}
                    {citizenProfile.savedPollingStation.municipality}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPollingStationOnMap(citizenProfile.savedPollingStation!)
                    }
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#0B66FF] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Ubicar en el mapa</span>
                  </button>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Vote className="w-5 h-5 text-[#0B66FF] shrink-0" />
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      Aún no has guardado tu puesto de votación para acceso rápido.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenPollingLookup}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#0B66FF] text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto"
                  >
                    Consultar puesto
                  </button>
                </div>
              )}
            </section>

            {/* Saved Locations */}
            <section className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                  Territorios favoritos ({favorites.length})
                </h2>
                <button
                  type="button"
                  onClick={onSaveCurrentFavorite}
                  className="text-xs font-semibold text-[#0B66FF] dark:text-[#60A5FA] hover:underline whitespace-nowrap"
                >
                  Guardar {activeLocation.locality}
                </button>
              </div>

              {favorites.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Guarda tus localidades frecuentes para cambiar de territorio en un clic.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {favorites.map((fav) => (
                    <div
                      key={fav.id}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectFavorite(fav)}
                        className="text-left flex-1 min-w-0 hover:text-[#0B66FF] transition-colors"
                      >
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {fav.label}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {fav.locality}, {fav.city}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteFavorite(fav.id)}
                        aria-label={`Eliminar favorito ${fav.label}`}
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Appearance, Accessibility, GPS & Bookmarks */}
          <div className="lg:col-span-5 space-y-5">
            <section className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Apariencia y accesibilidad
              </h2>

              {/* Theme Toggle */}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-slate-700 dark:text-slate-300">Tema visual</span>
                <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => onUpdatePreferences({ theme: 'light' })}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      preferences.theme === 'light'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>Claro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdatePreferences({ theme: 'dark' })}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      preferences.theme === 'dark'
                        ? 'bg-slate-800 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>Oscuro</span>
                  </button>
                </div>
              </div>

              {/* Reduced Motion Accessibility */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <Accessibility className="w-4 h-4 text-[#0B66FF] dark:text-[#60A5FA] shrink-0" />
                  <div>
                    <p className="text-sm text-slate-800 dark:text-slate-200 font-medium">
                      Reducir animaciones
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Accesibilidad WCAG 2.2 AA
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={citizenProfile.reducedMotion}
                  onClick={() =>
                    onUpdateCitizenProfile({ reducedMotion: !citizenProfile.reducedMotion })
                  }
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition-colors ${
                    citizenProfile.reducedMotion
                      ? 'bg-[#0B66FF] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {citizenProfile.reducedMotion ? 'Activo' : 'Normal'}
                </button>
              </div>

              {/* Temperature & Wind Units */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="text-sm text-slate-700 dark:text-slate-300">Temperatura</span>
                <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
                  {(['C', 'F'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => onUpdatePreferences({ tempUnit: unit })}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold ${
                        preferences.tempUnit === unit
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      °{unit}
                    </button>
                  ))}
                </div>
              </div>

              {/* GPS Toggle */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <LocateFixed className="w-4 h-4 text-[#0B66FF] dark:text-[#60A5FA] shrink-0" />
                  <span className="text-sm text-slate-700 dark:text-slate-300">
                    Ubicación GPS automática
                  </span>
                </div>
                <button
                  type="button"
                  onClick={gpsEnabled ? onRevokeGps : onRequestGps}
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold ${
                    gpsEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {gpsEnabled ? 'Activado' : 'Activar'}
                </button>
              </div>

              <div className="pt-2">
                <PWAInstallButton />
              </div>
            </section>

            {/* Bookmarked Political News */}
            <section className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-[#0B66FF] dark:text-[#60A5FA]" />
                <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                  Novedades guardadas ({bookmarkedNews.length})
                </h2>
              </div>
              {bookmarkedNews.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Marca noticias desde Inicio para consultarlas aquí más tarde.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {bookmarkedNews.map((item) => (
                    <li
                      key={item.id}
                      className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 border-b last:border-b-0 border-slate-100 dark:border-slate-800 pb-2 last:pb-0"
                    >
                      <p className="font-semibold">{item.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.categoryLabel} · {item.source}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {activeTab === 'pasaporte' && (
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6">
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
        </div>
      )}

      {activeTab === 'rodadas' && (
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6">
          <RodadasSection
            passportState={passportState}
            rodadaGpsStatus={rodadaGpsStatus}
            rodadaGpsError={rodadaGpsError}
            liveSpeedKmh={liveSpeedKmh}
            onStartRodada={onStartRodada}
            onFinishRodada={onFinishRodada}
            onDeleteRodada={onDeleteRodada}
          />
        </div>
      )}

      {activeTab === 'garage' && (
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 space-y-5">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setGarageSubTab('vehiculo')}
              className={`min-h-[38px] px-4 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                garageSubTab === 'vehiculo'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Bike className="w-4 h-4" />
              <span>Vehículo y SOAT</span>
            </button>
            <button
              type="button"
              onClick={() => setGarageSubTab('gastos')}
              className={`min-h-[38px] px-4 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                garageSubTab === 'gastos'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Wallet className="w-4 h-4" />
              <span>Gastos y gasolina</span>
            </button>
          </div>

          {garageSubTab === 'vehiculo' ? (
            <VehicleProfileSection state={vehicleState} onChange={onChangeVehicleState} />
          ) : (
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
      )}

      {activeTab === 'comunidad' && (
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-6">
          <CommunitySection
            passportState={passportState}
            vehicleState={vehicleState}
            onChangePassport={onChangePassportState}
          />
        </div>
      )}
    </div>
  );
};
