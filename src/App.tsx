import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bike, Car, CarFront, CheckCircle2, Route, User, X } from 'lucide-react';
import { COLOMBIA_LOCALITIES } from './data/colombiaCatalog';
import { AutomotiveHubHome } from './components/AutomotiveHubHome';
import type { AutomotiveServicesTab } from './components/AutomotiveServicesSheet';
import type { SosQuickPreset } from './components/FunctionWheel';
import { MapWeatherCircleButton } from './components/MapWeatherCircleButton';
import { TroppaBottomNavBar } from './components/TroppaBottomNavBar';
import { TroppaSplashScreen } from './components/TroppaSplashScreen';
import { OfflineBanner } from './components/PWAInstallButton';
import type { ProfileTab } from './components/ProfileSheet';
import type { RodadaGpsStatus } from './components/PassportPlacesSection';
import type { FuelGpsTrackingStatus } from './components/VehicleExpensesSection';
import type { GarageDashboardTab } from './components/garage/GarageDashboard';
import type { FocusedApartadoId } from './components/garage/FocusedSectionSheet';
import type { ObligationEditorSection } from './components/garage/ObligationEditorModal';
import { WazeGoogleMap } from './components/WazeGoogleMap';
import { useFirebaseAuth } from './contexts/FirebaseAuthContext';
import {
  extractGreetingFirstName,
  loadDriverExtraDocs,
  saveDriverExtraDocs,
} from './utils/troppiAssistantLogic';
import type { PlacApiFullBundle } from './utils/placapiFullTypes';
import {
  buildGarageVehiclePatchFromPlacApiBundle,
  mergePlacApiBundleIntoFinesStore,
  mergePlacApiBundleIntoInsuranceStore,
  mergePlacApiBundleIntoRtmStore,
} from './utils/placapiSyncLogic';
import { loadFinesStore, saveFinesStore } from './utils/finesLogic';
import { loadInsuranceStore, saveInsuranceStore } from './utils/insuranceLogic';
import {
  loadRtmPeritajeStore,
  saveRtmPeritajeStore,
  type TrackedServiceKind,
} from './utils/rtmPeritajeLogic';
import type { SpecificAutomotiveCategoryId } from './utils/automotiveServicesLogic';

const AutomotiveServicesSheet = lazy(() =>
  import('./components/AutomotiveServicesSheet').then((m) => ({
    default: m.AutomotiveServicesSheet,
  }))
);

const AlertsSheet = lazy(() =>
  import('./components/AlertsSheet').then((m) => ({ default: m.AlertsSheet }))
);
const FocusedSectionSheet = lazy(() =>
  import('./components/garage/FocusedSectionSheet').then((m) => ({
    default: m.FocusedSectionSheet,
  }))
);
const ForecastSheet = lazy(() =>
  import('./components/ForecastSheet').then((m) => ({ default: m.ForecastSheet }))
);
const FullScreenWeatherMap = lazy(() =>
  import('./components/FullScreenWeatherMap').then((m) => ({ default: m.FullScreenWeatherMap }))
);
const PremiumVehicleHistorySheet = lazy(() =>
  import('./components/garage/PremiumVehicleHistorySheet').then((m) => ({
    default: m.PremiumVehicleHistorySheet,
  }))
);
const GarageSuperappSheet = lazy(() =>
  import('./components/garage/GarageSuperappSheet').then((m) => ({
    default: m.GarageSuperappSheet,
  }))
);
const TroppaAddVehicleSheet = lazy(() =>
  import('./components/garage/TroppaAddVehicleSheet').then((m) => ({
    default: m.TroppaAddVehicleSheet,
  }))
);
const LocationSheet = lazy(() =>
  import('./components/LocationSheet').then((m) => ({ default: m.LocationSheet }))
);
const ProfileSheet = lazy(() =>
  import('./components/ProfileSheet').then((m) => ({ default: m.ProfileSheet }))
);
const ReportSheet = lazy(() =>
  import('./components/ReportSheet').then((m) => ({ default: m.ReportSheet }))
);
const SosSheet = lazy(() =>
  import('./components/SosSheet').then((m) => ({ default: m.SosSheet }))
);
const StationDetailSheet = lazy(() =>
  import('./components/StationDetailSheet').then((m) => ({ default: m.StationDetailSheet }))
);
const StationsListSheet = lazy(() =>
  import('./components/StationsListSheet').then((m) => ({ default: m.StationsListSheet }))
);
import type {
  CitizenReport,
  CustomAlertRule,
  FavoriteLocation,
  ForecastResponse,
  NearbyWeatherResponse,
  RadarProductsResponse,
  UserPreferences,
  WeatherAlert,
  WeatherStation,
} from './types/weather';
import {
  addLocalReport,
  addLocalRule,
  confirmLocalReport,
  deleteLocalFavorite,
  deleteLocalReport,
  deleteLocalRule,
  fetchFallbackBogotaGeoJson,
  fetchFallbackCoreWeather,
  fetchFallbackForecast,
  fetchFallbackRadar,
  fetchJsonOrNull,
  getLocalFavorites,
  getLocalReports,
  saveLocalFavorite,
  toggleLocalRule,
} from './utils/clientFallbackApi';
import { getReportTypeLabel } from './utils/reportCatalog';
import {
  addLocalSosAlert,
  deleteLocalSosAlert,
  loadLocalSosAlerts,
  type SosAlert,
  type SosAlertType,
} from './utils/sosLogic';
import {
  computeGpsSpeedKmh,
  resolveLocalityLabelForGps,
  shouldRecalculateRouteOrigin,
  type TimedGpsFix,
} from './utils/routeWeatherLogic';
import {
  calculateGpsSegmentKm,
  createDefaultVehicleProfile,
  formatDecimalEs,
  formatVehicleSummaryTitle,
  getTodayIsoDate,
  isVehicleRegistered,
  saveVehicleProfileState,
  type VehicleProfileState,
} from './utils/vehicleLogic';
import {
  addVehicleToGarage,
  createEmptyVirtualGarage,
  createVehicleByPlate,
  deduplicateGarageVehiclesByPlate,
  evaluateVehicleObligations,
  formatPlateDisplay,
  getActiveGarageVehicle,
  loadVirtualGarageState,
  normalizePlateKey,
  saveVirtualGarageState,
  updateGarageVehicle,
  type ColombianCityCode,
  type VirtualGarageState,
} from './utils/garageLogic';
import {
  reconcileGarageWithCloud,
  reconcileNotifications,
} from './utils/crossDeviceSyncLogic';
import {
  applyGpsFixToRodada,
  evaluateGpsCheckIns,
  finishRodadaSession,
  formatDistanceMetersEs,
  haversineDistanceMeters,
  loadMotoPassportState,
  saveMotoPassportState,
  startRodadaSession,
  type MotoPassportState,
  type PassportPlace,
  type RodadaGpsFix,
} from './utils/passportLogic';
import { areUserPreferencesEqual } from './utils/userAccountLogic';
import {
  buildPreferencesWithSelectedVehicle,
  isOnlyActiveVehicleSelectionChange,
  resolveInitialActiveVehicleId,
} from './utils/vehicleSwitchIsolationLogic';
import {
  evaluateConfigurableVehicleExpirationAlerts,
  loadLocalReminderPreferences,
  sanitizeExpirationLeadDays,
  sanitizeReminderCategories,
  saveLocalReminderPreferences,
  type ExpirationReminderModuleId,
  type ReminderNotificationPreferences,
} from './utils/dashboardLiveConnectionLogic';

const PREFS_STORAGE_KEY = 'nomelavo_prefs_v2';

const DEFAULT_PREFS: UserPreferences = {
  tempUnit: 'C',
  windUnit: 'km/h',
  defaultRadiusKm: 10,
  gpsEnabled: false,
  pushEnabled: false,
  theme: 'light',
};

function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<UserPreferences>) };
    }
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_PREFS;
}

export default function App() {
  const {
    user: firebaseUser,
    userProfile: firebaseUserProfile,
    authReady,
    cloudData,
    cloudDataLoading,
    cloudSyncRevision,
    syncUserPreferences,
    syncReminderPreferences,
    selectActiveVehicleInCloud,
    syncGarageToCloud,
    syncDriverDocs,
    syncFinesStore,
    syncInsuranceStore,
    syncRtmStore,
    syncNotifications,
    recordAuthorizedApiBundle,
  } = useFirebaseAuth();
  const [preferences, setPreferences] = useState<UserPreferences>(loadPreferences);
  const [reminderPrefs, setReminderPrefs] = useState<ReminderNotificationPreferences>(
    loadLocalReminderPreferences
  );
  const [localReadAlertIds, setLocalReadAlertIds] = useState<string[]>([]);
  const lastSyncedNotifSigRef = useRef<string>('');
  const hydratedProfileUidRef = useRef<string | null>(null);
  const hydratedCloudGarageUidRef = useRef<string | null>(null);
  const lastAppliedGarageSyncRevRef = useRef<number>(0);
  const lastAppliedProfileUpdatedAtRef = useRef<string | null>(null);

  const [selectedLoc, setSelectedLoc] = useState<{
    label: string;
    locality: string;
    city: string;
    latitude: number;
    longitude: number;
    isGps: boolean;
  }>({
    label: COLOMBIA_LOCALITIES[0].name,
    locality: COLOMBIA_LOCALITIES[0].name,
    city: COLOMBIA_LOCALITIES[0].city,
    latitude: COLOMBIA_LOCALITIES[0].latitude,
    longitude: COLOMBIA_LOCALITIES[0].longitude,
    isGps: false,
  });

  const [weather, setWeather] = useState<NearbyWeatherResponse | null>(null);
  const [stations, setStations] = useState<WeatherStation[]>([]);
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [forecastLoading, setForecastLoading] = useState(false);

  const [radar, setRadar] = useState<RadarProductsResponse | null>(null);
  const [bogotaGeoJson, setBogotaGeoJson] = useState<unknown | null>(null);

  const [officialAlerts, setOfficialAlerts] = useState<WeatherAlert[]>([]);
  const [userRuleAlerts, setUserRuleAlerts] = useState<WeatherAlert[]>([]);
  const [rules, setRules] = useState<CustomAlertRule[]>([]);
  const [reports, setReports] = useState<CitizenReport[]>([]);
  const [sosAlerts, setSosAlerts] = useState<SosAlert[]>([]);
  const [favorites, setFavorites] = useState<FavoriteLocation[]>([]);

  // Minimal floating HUD & modal states
  const [mapsApiKey, setMapsApiKey] = useState<string>(() => {
    const raw = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? '';
    return raw && raw !== 'MY_GOOGLE_MAPS_API_KEY' ? raw : '';
  });
  const [mapsConfigResolved, setMapsConfigResolved] = useState<boolean>(() => {
    const raw = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? '';
    return Boolean(raw && raw !== 'MY_GOOGLE_MAPS_API_KEY');
  });
  const [quotaExceeded, setQuotaExceeded] = useState<boolean>(() =>
    Boolean((window as unknown as { __gmpQuotaExceeded?: boolean }).__gmpQuotaExceeded)
  );
  const [quotaBannerDismissed, setQuotaBannerDismissed] = useState(false);
  const [activeView, setActiveView] = useState<'home' | 'map'>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('view') === 'map' || params.get('autostart') === 'map' ? 'map' : 'home';
    } catch {
      return 'home';
    }
  });
  const [routeActive, setRouteActive] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [radarBarOpen, setRadarBarOpen] = useState(false);
  const [garageSheetOpen, setGarageSheetOpen] = useState(false);
  const [garageInitialTab, setGarageInitialTab] = useState<GarageDashboardTab>('resumen');
  const [garageInitialEditor, setGarageInitialEditor] = useState<ObligationEditorSection | null>(null);
  const [focusedSection, setFocusedSection] = useState<FocusedApartadoId | null>(null);
  const [fullVerifySheetOpen, setFullVerifySheetOpen] = useState(false);
  const [addVehicleSheetOpen, setAddVehicleSheetOpen] = useState(false);
  const [servicesSheetOpen, setServicesSheetOpen] = useState(false);
  const [servicesInitialTab, setServicesInitialTab] = useState<AutomotiveServicesTab>('talleres');
  const [servicesInitialCategory, setServicesInitialCategory] =
    useState<SpecificAutomotiveCategoryId>('taller_mecanico');
  const [servicesInitialApptKind, setServicesInitialApptKind] =
    useState<TrackedServiceKind>('rtm_cda');
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [profileInitialTab, setProfileInitialTab] = useState<ProfileTab>('pasaporte');
  const [locationSheetOpen, setLocationSheetOpen] = useState(false);
  const [stationsSheetOpen, setStationsSheetOpen] = useState(false);
  const [forecastSheetOpen, setForecastSheetOpen] = useState(false);
  const [sosMenuOpen, setSosMenuOpen] = useState(false);
  const [sosSheetOpen, setSosSheetOpen] = useState(false);
  const [sosPreset, setSosPreset] = useState<SosQuickPreset>('accidente');
  const [alertsSheetOpen, setAlertsSheetOpen] = useState(false);
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  const [reportToast, setReportToast] = useState<string | null>(null);
  const [selectedStation, setSelectedStation] = useState<WeatherStation | null>(null);

  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'locating' | 'active' | 'denied' | 'manual'>('locating');
  const [liveGps, setLiveGps] = useState<{
    lat: number;
    lng: number;
    heading: number | null;
    accuracyM: number | null;
    speedKmh: number;
    timestampMs: number;
  } | null>(null);
  const manualOverrideRef = React.useRef(false);
  const lastWeatherGpsRef = React.useRef<{ lat: number; lng: number } | null>(null);
  const lastTimedGpsRef = React.useRef<(TimedGpsFix & { speedKmh: number }) | null>(null);

  // Lifted Multi-Vehicle Virtual Garage & active vehicle GPS gasoline trip tracker state
  const [garageState, setGarageState] = useState<VirtualGarageState>(() => {
    const loaded = loadVirtualGarageState();
    const initialPrefs = loadPreferences();
    const resolvedActiveId = resolveInitialActiveVehicleId({
      vehicles: loaded.vehicles,
      preferences: initialPrefs,
      currentActiveVehicleId: loaded.activeVehicleId,
    });
    return resolvedActiveId === loaded.activeVehicleId
      ? loaded
      : { ...loaded, activeVehicleId: resolvedActiveId };
  });
  const activeGarageVehicle = useMemo(
    () => getActiveGarageVehicle(garageState),
    [garageState]
  );
  const fallbackVehicleProfile = useMemo(() => createDefaultVehicleProfile(), []);
  const vehicleState = activeGarageVehicle?.profile ?? fallbackVehicleProfile;

  const [fuelGpsStatus, setFuelGpsStatus] = useState<FuelGpsTrackingStatus>('idle');
  const [fuelGpsError, setFuelGpsError] = useState<string | null>(null);
  const lastFuelGpsRef = React.useRef<{ lat: number; lng: number; ts: number } | null>(null);

  // Never let a GPS trip delta bleed from one vehicle onto another when switching vehicles
  useEffect(() => {
    lastFuelGpsRef.current = null;
  }, [activeGarageVehicle?.id]);

  /**
   * Switches the active vehicle across the entire app without triggering external API calls
   * or rewriting vehicle documents. Persists `preferences.lastSelectedVehicleId` locally (guest)
   * or in `/users/{uid}` (authenticated) so the selected vehicle restores automatically on login.
   */
  const handleSelectActiveVehicle = useCallback(
    (vehicleId: string) => {
      if (!vehicleId) return;
      lastFuelGpsRef.current = null;

      setGarageState((prev) => {
        const target = prev.vehicles.find((v) => v.id === vehicleId);
        if (!target || prev.activeVehicleId === vehicleId) return prev;
        const next: VirtualGarageState = {
          ...prev,
          activeVehicleId: vehicleId,
        };
        if (!firebaseUser) {
          saveVirtualGarageState(next);
          saveVehicleProfileState(target.profile);
        }
        return next;
      });

      setPreferences((prevPrefs) => {
        const nextPrefs = buildPreferencesWithSelectedVehicle(prevPrefs, vehicleId);
        if (firebaseUser) {
          selectActiveVehicleInCloud(vehicleId, nextPrefs);
        }
        return nextPrefs;
      });
    },
    [firebaseUser, selectActiveVehicleInCloud]
  );

  const handleGarageStateChange = useCallback(
    (next: VirtualGarageState, options?: { immediate?: boolean }) => {
      const dedupedVehicles = deduplicateGarageVehiclesByPlate(next.vehicles);
      const safeNext: VirtualGarageState = {
        ...next,
        vehicles: dedupedVehicles,
        activeVehicleId:
          next.activeVehicleId && dedupedVehicles.some((v) => v.id === next.activeVehicleId)
            ? next.activeVehicleId
            : (dedupedVehicles[0]?.id ?? null),
      };

      // If ONLY activeVehicleId changed (no edits/additions/deletions), use lightweight preference persistence
      if (
        safeNext.activeVehicleId &&
        isOnlyActiveVehicleSelectionChange(garageState, safeNext)
      ) {
        handleSelectActiveVehicle(safeNext.activeVehicleId);
        return;
      }

      setGarageState(safeNext);
      if (safeNext.activeVehicleId !== garageState.activeVehicleId) {
        setPreferences((prevPrefs) =>
          buildPreferencesWithSelectedVehicle(prevPrefs, safeNext.activeVehicleId)
        );
      }
      if (firebaseUser) {
        syncGarageToCloud(safeNext, options);
      } else {
        saveVirtualGarageState(safeNext);
        const active = getActiveGarageVehicle(safeNext);
        if (active) {
          saveVehicleProfileState(active.profile);
        }
      }
    },
    [firebaseUser, garageState, handleSelectActiveVehicle, syncGarageToCloud]
  );

  const handleVehicleStateChange = useCallback(
    (next: VehicleProfileState) => {
      if (!firebaseUser) {
        saveVehicleProfileState(next);
      }
      setGarageState((prev) => {
        const active = getActiveGarageVehicle(prev);
        if (!active) return prev;
        const updated = updateGarageVehicle(prev, active.id, (curr) => ({
          ...curr,
          plate: curr.plate,
          profile: {
            ...next,
            vehicle: {
              ...next.vehicle,
              plate: curr.plate,
            },
          },
        }));
        if (firebaseUser) {
          syncGarageToCloud(updated);
        } else {
          saveVirtualGarageState(updated);
        }
        return updated;
      });
    },
    [firebaseUser, syncGarageToCloud]
  );

  // Hydrate garageState & last selected vehicle from Cloud Firestore automatically on Google sign-in
  // and propagate live cross-device updates across Android, iOS, and Web without re-prompting registration.
  useEffect(() => {
    if (!firebaseUser) {
      if (hydratedCloudGarageUidRef.current !== null) {
        hydratedCloudGarageUidRef.current = null;
        lastAppliedGarageSyncRevRef.current = 0;
        // Erase private in-memory state cleanly on sign-out (cloud records remain intact)
        setGarageState(createEmptyVirtualGarage());
        setPassportState(loadMotoPassportState());
        setRules([]);
        setReports([]);
        setSosAlerts([]);
        setFavorites([]);
        setGarageSheetOpen(false);
        setFullVerifySheetOpen(false);
        setAddVehicleSheetOpen(false);
        setFocusedSection(null);
      }
      return;
    }

    if (!cloudData || cloudData.uid !== firebaseUser.uid) {
      return;
    }

    const isInitialHydration = hydratedCloudGarageUidRef.current !== cloudData.uid;
    const isRemoteRevisionUpdate =
      !isInitialHydration &&
      cloudSyncRevision > 0 &&
      lastAppliedGarageSyncRevRef.current !== cloudSyncRevision;

    if (!isInitialHydration && !isRemoteRevisionUpdate) {
      return;
    }

    hydratedCloudGarageUidRef.current = cloudData.uid;
    lastAppliedGarageSyncRevRef.current = cloudSyncRevision;

    if (cloudData.garageState.vehicles.length > 0) {
      // Never ask the user to re-register vehicles that already exist in their Google account
      setAddVehicleSheetOpen(false);
    }

    if (isInitialHydration) {
      setGarageState((currentLocal) => {
        const cloudGarage = cloudData.garageState;
        if (cloudGarage.vehicles.length > 0) {
          const reconciled = reconcileGarageWithCloud({
            cloud: cloudGarage,
            local: currentLocal,
            preferCloudActiveSelection: true,
          });
          if (reconciled.hasLocalChangesToPush) {
            syncGarageToCloud(reconciled.merged, { immediate: true });
          }
          return reconciled.merged;
        }
        if (currentLocal.vehicles.length > 0) {
          const cleanLocal: VirtualGarageState = {
            ...currentLocal,
            vehicles: deduplicateGarageVehiclesByPlate(currentLocal.vehicles),
          };
          syncGarageToCloud(cleanLocal, { immediate: true });
          return cleanLocal;
        }
        return cloudGarage;
      });
    } else {
      // Live cross-device update from another device or reconnection reconciliation
      setGarageState(cloudData.garageState);
    }
  }, [firebaseUser, cloudData, cloudSyncRevision, syncGarageToCloud]);

  // Lifted Pasaporte Motero & active GPS rodada state (auto-checks off visited places in background)
  const [passportState, setPassportState] = useState<MotoPassportState>(() =>
    loadMotoPassportState()
  );
  const [rodadaGpsStatus, setRodadaGpsStatus] = useState<RodadaGpsStatus>('idle');
  const [rodadaGpsError, setRodadaGpsError] = useState<string | null>(null);
  const [stampToastPlace, setStampToastPlace] = useState<string | null>(null);
  const lastRodadaGpsRef = React.useRef<RodadaGpsFix | null>(null);

  const handlePassportStateChange = useCallback((next: MotoPassportState) => {
    setPassportState(next);
    saveMotoPassportState(next);
  }, []);

  const showStampToast = useCallback((placeName: string) => {
    setStampToastPlace(placeName);
  }, []);

  useEffect(() => {
    if (!stampToastPlace) return;
    const timer = window.setTimeout(() => setStampToastPlace(null), 5500);
    return () => window.clearTimeout(timer);
  }, [stampToastPlace]);

  const handleStartRodada = useCallback(
    (options?: { title?: string; targetPlaceId?: string | null }) => {
      setRodadaGpsError(null);
      lastRodadaGpsRef.current = null;
      setPassportState((prev) => {
        const started = startRodadaSession(prev, options);
        saveMotoPassportState(started);
        return started;
      });
    },
    []
  );

  const handleFinishRodada = useCallback(
    (saveToHistory = true) => {
      lastRodadaGpsRef.current = null;
      setRodadaGpsStatus('idle');
      setRodadaGpsError(null);
      const vehicleLabel = isVehicleRegistered(vehicleState.vehicle)
        ? formatVehicleSummaryTitle(vehicleState.vehicle)
        : undefined;
      setPassportState((prev) => {
        const { nextState } = finishRodadaSession(prev, {
          vehicleLabel,
          saveToHistory,
        });
        saveMotoPassportState(nextState);
        return nextState;
      });
    },
    [vehicleState.vehicle]
  );

  const handleDeleteRodada = useCallback((id: string) => {
    setPassportState((prev) => {
      const next: MotoPassportState = {
        ...prev,
        rodadasHistory: prev.rodadasHistory.filter((r) => r.id !== id),
      };
      saveMotoPassportState(next);
      return next;
    });
  }, []);

  const handleVerifyPlaceGps = useCallback(
    (place: PassportPlace): { checkedIn: boolean; message: string } => {
      if (gpsStatus !== 'active' || !liveGps) {
        return {
          checkedIn: false,
          message: 'Activa tu GPS para verificar la llegada a este destino.',
        };
      }
      const distM = haversineDistanceMeters(
        liveGps.lat,
        liveGps.lng,
        place.latitude,
        place.longitude
      );
      if (distM <= place.checkInRadiusM) {
        const nowIso = new Date().toISOString();
        setPassportState((prev) => {
          const check = evaluateGpsCheckIns(
            prev.places,
            liveGps.lat,
            liveGps.lng,
            liveGps.accuracyM,
            nowIso,
            prev.activeRodada?.checkedInPlaceIds ?? []
          );
          const next: MotoPassportState = {
            ...prev,
            places: check.updatedPlaces,
            activeRodada: prev.activeRodada
              ? {
                  ...prev.activeRodada,
                  checkedInPlaceIds: Array.from(
                    new Set([
                      ...prev.activeRodada.checkedInPlaceIds,
                      ...check.newlyVisitedIds,
                    ])
                  ),
                }
              : null,
          };
          saveMotoPassportState(next);
          return next;
        });
        showStampToast(place.name);
        return {
          checkedIn: true,
          message: `¡Sello chuleado por GPS en ${place.name}!`,
        };
      }
      return {
        checkedIn: false,
        message: `Estás a ${formatDistanceMetersEs(distM)} de ${place.name}. Activa "Rodar hacia acá" y al llegar se chulea solo.`,
      };
    },
    [gpsStatus, liveGps, showStampToast]
  );

  const handleResetFuelAnchor = useCallback(() => {
    lastFuelGpsRef.current = null;
  }, []);

  const handleToggleFuelTracking = useCallback(() => {
    setFuelGpsError(null);
    setGarageState((prev) => {
      const active = getActiveGarageVehicle(prev);
      if (!active) return prev;
      const nextActive = !active.profile.fuelTracker.trackingActive;
      if (!nextActive) {
        lastFuelGpsRef.current = null;
      }
      const nextProfile: VehicleProfileState = {
        ...active.profile,
        fuelTracker: {
          ...active.profile.fuelTracker,
          trackingActive: nextActive,
        },
      };
      const updated = updateGarageVehicle(prev, active.id, (curr) => ({
        ...curr,
        profile: nextProfile,
      }));
      if (firebaseUser) {
        syncGarageToCloud(updated);
      } else {
        saveVirtualGarageState(updated);
        saveVehicleProfileState(nextProfile);
      }
      return updated;
    });
  }, [firebaseUser, syncGarageToCloud]);

  // Continuous background GPS trip distance measurement for gasoline consumption & yield
  useEffect(() => {
    if (!vehicleState.fuelTracker.trackingActive) {
      setFuelGpsStatus('idle');
      return;
    }
    if (!navigator.geolocation) {
      setFuelGpsStatus('error');
      setFuelGpsError('Tu navegador no soporta medición por GPS.');
      return;
    }

    setFuelGpsStatus('locating');
    setFuelGpsError(null);

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
        const ts = typeof pos.timestamp === 'number' && pos.timestamp > 0 ? pos.timestamp : Date.now();

        setFuelGpsStatus('tracking');
        setFuelGpsError(null);

        const prevFix = lastFuelGpsRef.current;
        if (!prevFix) {
          lastFuelGpsRef.current = { lat, lng, ts };
          return;
        }

        const elapsedMs = Math.max(0, ts - prevFix.ts);
        const deltaKm = calculateGpsSegmentKm(prevFix.lat, prevFix.lng, lat, lng, acc, elapsedMs);
        if (deltaKm > 0) {
          lastFuelGpsRef.current = { lat, lng, ts };
          setGarageState((prev) => {
            const active = getActiveGarageVehicle(prev);
            if (!active || !active.profile.fuelTracker.trackingActive) return prev;
            const nextTripKm =
              Math.round((active.profile.fuelTracker.currentTripKm + deltaKm) * 100) / 100;
            const nextProfile: VehicleProfileState = {
              ...active.profile,
              fuelTracker: {
                ...active.profile.fuelTracker,
                currentTripKm: nextTripKm,
              },
            };
            const updated = updateGarageVehicle(prev, active.id, (curr) => ({
              ...curr,
              profile: nextProfile,
            }));
            if (firebaseUser) {
              syncGarageToCloud(updated);
            } else {
              saveVirtualGarageState(updated);
              saveVehicleProfileState(nextProfile);
            }
            return updated;
          });
        }
      },
      (err) => {
        setFuelGpsStatus('error');
        if (err.code === err.PERMISSION_DENIED) {
          setFuelGpsError('Permiso de ubicación denegado. Activa el GPS para medir el recorrido.');
        } else {
          setFuelGpsError('No se pudo obtener señal GPS estable en este momento.');
        }
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [vehicleState.fuelTracker.trackingActive]);

  // Continuous background GPS tracker for active Rodada + automatic Pasaporte Motero place check-in
  const isRodadaActive = Boolean(passportState.activeRodada?.active);
  useEffect(() => {
    if (!isRodadaActive) {
      setRodadaGpsStatus('idle');
      return;
    }
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setRodadaGpsStatus('error');
      setRodadaGpsError('Tu navegador no soporta GPS para el auto-chulito de rodada.');
      return;
    }

    setRodadaGpsStatus('locating');
    setRodadaGpsError(null);

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracyM = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
        const speedKmh =
          typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0
            ? pos.coords.speed * 3.6
            : null;
        const timestampMs =
          typeof pos.timestamp === 'number' && pos.timestamp > 0 ? pos.timestamp : Date.now();

        setRodadaGpsStatus('tracking');
        setRodadaGpsError(null);

        const nextFix: RodadaGpsFix = { lat, lng, accuracyM, speedKmh, timestampMs };
        const prevFix = lastRodadaGpsRef.current;

        let unlockedName: string | null = null;
        setPassportState((prev) => {
          if (!prev.activeRodada?.active) return prev;
          const result = applyGpsFixToRodada(prev, prevFix, nextFix);
          if (result.deltaKm > 0 || !prevFix) {
            lastRodadaGpsRef.current = nextFix;
          }
          if (result.newlyCheckedInPlaces.length > 0) {
            unlockedName = result.newlyCheckedInPlaces[0].name;
          }
          if (result.deltaKm > 0 || result.newlyCheckedInPlaces.length > 0) {
            saveMotoPassportState(result.nextState);
            return result.nextState;
          }
          return prev;
        });

        if (unlockedName) {
          showStampToast(unlockedName);
        }
      },
      (err) => {
        setRodadaGpsStatus('error');
        if (err.code === err.PERMISSION_DENIED) {
          setRodadaGpsError('Permiso de ubicación denegado. Activa el GPS para chulear destinos automáticamente.');
        } else {
          setRodadaGpsError('Buscando señal GPS para tu rodada...');
        }
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isRodadaActive, showStampToast]);

  // Sync Tailwind .dark class on <html> synchronously before paint
  useLayoutEffect(() => {
    const root = document.documentElement;
    const isDark = preferences.theme === 'dark';
    root.classList.toggle('dark', isDark);
    root.dataset.theme = isDark ? 'dark' : 'light';
    if (!firebaseUser) {
      try {
        localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
      } catch {
        // Ignore storage errors
      }
    }
  }, [preferences, firebaseUser]);

  // Hydrate & live-sync cross-device preferences & reminder schedules from Firestore when authenticated
  useEffect(() => {
    if (!firebaseUser) {
      if (hydratedProfileUidRef.current !== null) {
        hydratedProfileUidRef.current = null;
        lastAppliedProfileUpdatedAtRef.current = null;
        lastSyncedNotifSigRef.current = '';
        setPreferences(DEFAULT_PREFS);
        setReminderPrefs(loadLocalReminderPreferences());
        setLocalReadAlertIds([]);
      }
      return;
    }
    if (firebaseUserProfile && firebaseUserProfile.uid === firebaseUser.uid) {
      const isInitial = hydratedProfileUidRef.current !== firebaseUserProfile.uid;
      const isRemoteUpdate =
        !isInitial &&
        firebaseUserProfile.updatedAt !== null &&
        lastAppliedProfileUpdatedAtRef.current !== firebaseUserProfile.updatedAt;

      if (isInitial || isRemoteUpdate) {
        hydratedProfileUidRef.current = firebaseUserProfile.uid;
        lastAppliedProfileUpdatedAtRef.current = firebaseUserProfile.updatedAt;
        setPreferences((prev) =>
          areUserPreferencesEqual(prev, firebaseUserProfile.preferences)
            ? prev
            : firebaseUserProfile.preferences
        );
        const syncedReminders: ReminderNotificationPreferences = {
          reminderLeadDays: sanitizeExpirationLeadDays(firebaseUserProfile.reminderLeadDays),
          reminderCategories: sanitizeReminderCategories(firebaseUserProfile.reminderCategories),
          pushEnabled: Boolean(firebaseUserProfile.pushEnabled),
        };
        setReminderPrefs(syncedReminders);
        saveLocalReminderPreferences(syncedReminders);
      }
    }
  }, [firebaseUser, firebaseUserProfile]);

  // Persist user preference updates back to Firestore when signed in (debounced & no-op guarded)
  useEffect(() => {
    if (
      firebaseUser &&
      firebaseUserProfile &&
      hydratedProfileUidRef.current === firebaseUser.uid
    ) {
      void syncUserPreferences(preferences);
    }
  }, [firebaseUser, firebaseUserProfile, preferences, syncUserPreferences]);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateReminderPrefs = useCallback(
    (next: ReminderNotificationPreferences) => {
      const sanitized: ReminderNotificationPreferences = {
        reminderLeadDays: sanitizeExpirationLeadDays(next.reminderLeadDays),
        reminderCategories: sanitizeReminderCategories(next.reminderCategories),
        pushEnabled: Boolean(next.pushEnabled),
      };
      setReminderPrefs(sanitized);
      saveLocalReminderPreferences(sanitized);
      if (firebaseUser) {
        void syncReminderPreferences(sanitized);
      }
    },
    [firebaseUser, syncReminderPreferences]
  );

  // Evaluate configurable 30, 15, 7, 3, and 1-day expiration alerts across all user vehicles (0 API calls)
  const expirationAlertsResult = useMemo(() => {
    const isCloudReady = Boolean(firebaseUser && cloudData && cloudData.uid === firebaseUser.uid);
    const baseExisting = isCloudReady && cloudData ? cloudData.notifications : [];
    const readSet = new Set(localReadAlertIds);
    const mergedExisting =
      readSet.size > 0
        ? [
            ...baseExisting.map((n) => (readSet.has(n.id) ? { ...n, read: true } : n)),
            ...Array.from(readSet)
              .filter((id) => !baseExisting.some((n) => n.id === id))
              .map((id) => ({
                id,
                ownerId: firebaseUser?.uid ?? 'guest',
                vehicleId: garageState.activeVehicleId ?? 'veh_local',
                category: 'document_change' as const,
                dedupeKey: id,
                title: 'Alerta leída',
                body: 'Alerta marcada como leída.',
                severity: 'gray' as const,
                read: true,
                createdAt: new Date().toISOString(),
              })),
          ]
        : baseExisting;

    return evaluateConfigurableVehicleExpirationAlerts({
      ownerId: firebaseUser?.uid ?? 'guest',
      vehicles: garageState.vehicles,
      activeVehicleId: garageState.activeVehicleId,
      driverDocs: isCloudReady && cloudData ? cloudData.driverDocs : loadDriverExtraDocs(),
      preferences: reminderPrefs,
      insuranceStore: isCloudReady && cloudData ? cloudData.insuranceStore : loadInsuranceStore(),
      rtmStore: isCloudReady && cloudData ? cloudData.rtmStore : loadRtmPeritajeStore(),
      finesStore: isCloudReady && cloudData ? cloudData.finesStore : loadFinesStore(),
      vehicleHistories: isCloudReady && cloudData ? cloudData.vehicleHistories : null,
      vehicleIntelligence: isCloudReady && cloudData ? cloudData.vehicleIntelligence : null,
      premiumHistories: isCloudReady && cloudData ? cloudData.premiumHistories : null,
      existingNotifications: mergedExisting,
    });
  }, [firebaseUser, cloudData, garageState, reminderPrefs, localReadAlertIds]);

  // Persist genuinely new triggered vehicle expiration notifications to Firestore (linked to UID + vehicleId)
  useEffect(() => {
    if (!firebaseUser || !cloudData || cloudData.uid !== firebaseUser.uid) return;
    if (expirationAlertsResult.persistedPayloads.length === 0) return;

    const cloudVehicleIdSet = new Set(cloudData.garageState.vehicles.map((v) => v.id));
    const existingIdSet = new Set(cloudData.notifications.map((n) => n.id));
    const newPayloads = expirationAlertsResult.persistedPayloads.filter(
      (p) => cloudVehicleIdSet.has(p.vehicleId) && !existingIdSet.has(p.id)
    );
    if (newPayloads.length === 0) return;

    const sig = newPayloads
      .map((p) => p.id)
      .sort()
      .join('|');
    if (sig === lastSyncedNotifSigRef.current) return;
    lastSyncedNotifSigRef.current = sig;

    const merged = reconcileNotifications(cloudData.notifications, newPayloads);
    syncNotifications(merged);
  }, [firebaseUser, cloudData, expirationAlertsResult.persistedPayloads, syncNotifications]);

  const handleMarkVehicleAlertRead = useCallback(
    (alertId: string) => {
      setLocalReadAlertIds((prev) => (prev.includes(alertId) ? prev : [...prev, alertId]));
      if (firebaseUser && cloudData && cloudData.uid === firebaseUser.uid) {
        const target = expirationAlertsResult.persistedPayloads.find((p) => p.id === alertId);
        const existing = cloudData.notifications;
        const updatedList = existing.some((n) => n.id === alertId)
          ? existing.map((n) => (n.id === alertId ? { ...n, read: true } : n))
          : target
            ? [...existing, { ...target, read: true }]
            : existing;
        syncNotifications(updatedList);
      }
    },
    [firebaseUser, cloudData, expirationAlertsResult.persistedPayloads, syncNotifications]
  );

  const fetchCoreWeather = useCallback(async () => {
    const { latitude, longitude, locality, city } = selectedLoc;
    const radiusM = preferences.defaultRadiusKm * 1000;

    try {
      const [nearbyJson, stationsJson, alertsJson] = await Promise.all([
        fetchJsonOrNull<NearbyWeatherResponse>(
          `/api/v1/weather/nearby?latitude=${latitude}&longitude=${longitude}&radius=${radiusM}`
        ),
        fetchJsonOrNull<{ stations: WeatherStation[] }>(
          `/api/v1/stations?latitude=${latitude}&longitude=${longitude}`
        ),
        fetchJsonOrNull<{
          officialAlerts: WeatherAlert[];
          userRuleAlerts: WeatherAlert[];
          rules: CustomAlertRule[];
        }>(`/api/v1/alerts/nearby?latitude=${latitude}&longitude=${longitude}&radius=${radiusM}`),
      ]);

      if (nearbyJson && stationsJson) {
        setWeather(nearbyJson);
        setStations(stationsJson.stations ?? []);
        if (alertsJson) {
          setOfficialAlerts(alertsJson.officialAlerts ?? []);
          setUserRuleAlerts(alertsJson.userRuleAlerts ?? []);
          setRules(alertsJson.rules ?? []);
        }
        return;
      }

      // Static hosting fallback (GitHub Pages / Vercel / Netlify without Express backend)
      const fallback = await fetchFallbackCoreWeather({ latitude, longitude, locality, city });
      setWeather(fallback.weather);
      setStations(fallback.stations);
      setOfficialAlerts(fallback.officialAlerts);
      setUserRuleAlerts(fallback.userRuleAlerts);
      setRules(fallback.rules);
    } catch {
      // Keep last known data cleanly
    }
  }, [selectedLoc.latitude, selectedLoc.longitude, selectedLoc.locality, selectedLoc.city, preferences.defaultRadiusKm]);

  const fetchForecast = useCallback(async () => {
    setForecastLoading(true);
    try {
      const data = await fetchJsonOrNull<ForecastResponse>(
        `/api/v1/forecasts?latitude=${selectedLoc.latitude}&longitude=${selectedLoc.longitude}`
      );
      if (data) {
        setForecast(data);
        return;
      }
      const fallback = await fetchFallbackForecast({
        latitude: selectedLoc.latitude,
        longitude: selectedLoc.longitude,
        locality: selectedLoc.locality,
        city: selectedLoc.city,
      });
      if (fallback) setForecast(fallback);
    } finally {
      setForecastLoading(false);
    }
  }, [selectedLoc.latitude, selectedLoc.longitude, selectedLoc.locality, selectedLoc.city]);

  const fetchRadar = useCallback(async () => {
    try {
      const data = await fetchJsonOrNull<RadarProductsResponse>('/api/v1/radar/products');
      if (data) {
        setRadar(data);
        return;
      }
      setRadar(await fetchFallbackRadar());
    } catch {
      // Keep previous radar state
    }
  }, []);

  const fetchUserCollections = useCallback(async () => {
    try {
      const [reportsData, favsData, sosData] = await Promise.all([
        fetchJsonOrNull<{ reports: CitizenReport[] }>('/api/v1/reports'),
        fetchJsonOrNull<{ favorites: FavoriteLocation[] }>('/api/v1/locations/favorites'),
        fetchJsonOrNull<{ alerts: SosAlert[] }>('/api/v1/sos'),
      ]);
      if (reportsData) {
        setReports(reportsData.reports ?? []);
      } else {
        setReports(getLocalReports());
      }
      if (favsData) {
        setFavorites(favsData.favorites ?? []);
      } else {
        setFavorites(getLocalFavorites());
      }
      if (sosData) {
        setSosAlerts(sosData.alerts ?? []);
      } else {
        setSosAlerts(loadLocalSosAlerts());
      }
    } catch {
      // Keep existing state
    }
  }, []);

  useEffect(() => {
    fetchCoreWeather();
    fetchForecast();
  }, [fetchCoreWeather, fetchForecast]);

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    if (mapsApiKey) {
      setMapsConfigResolved(true);
      return;
    }
    fetchJsonOrNull<{ apiKey?: string }>('/api/v1/maps-config')
      .then((data) => {
        const key = data?.apiKey?.trim() ?? '';
        if (key && key !== 'MY_GOOGLE_MAPS_API_KEY') {
          setMapsApiKey(key);
        }
      })
      .finally(() => setMapsConfigResolved(true));
  }, [mapsApiKey]);

  useEffect(() => {
    fetchRadar();
    fetchUserCollections();
    const geoTimer = window.setTimeout(() => {
      fetchJsonOrNull<{ type?: string }>('/api/v1/bogota/localities-geojson')
        .then(async (data) => {
          if (data && data.type === 'FeatureCollection') {
            setBogotaGeoJson(data);
            return;
          }
          const direct = (await fetchFallbackBogotaGeoJson()) as { type?: string } | null;
          if (direct && direct.type === 'FeatureCollection') {
            setBogotaGeoJson(direct);
          }
        })
        .catch(() => {
          // Ignore non-critical boundary overlay failure
        });
    }, 700);
    return () => window.clearTimeout(geoTimer);
  }, [fetchRadar, fetchUserCollections]);

  const applyGpsCoordinates = useCallback(
    (pos: GeolocationPosition, forceUpdateLocation = false) => {
      const lat = Number(pos.coords.latitude.toFixed(5));
      const lng = Number(pos.coords.longitude.toFixed(5));
      const heading =
        typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
          ? pos.coords.heading
          : null;
      const accuracyM =
        typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy)
          : null;
      const timestampMs =
        typeof pos.timestamp === 'number' && Number.isFinite(pos.timestamp) && pos.timestamp > 0
          ? pos.timestamp
          : Date.now();
      const prevFix = lastTimedGpsRef.current;
      const speedKmh = computeGpsSpeedKmh(
        pos.coords.speed,
        prevFix,
        { lat, lng, timestampMs },
        prevFix?.speedKmh ?? null
      );
      lastTimedGpsRef.current = { lat, lng, timestampMs, speedKmh };

      setLiveGps({ lat, lng, heading, accuracyM, speedKmh, timestampMs });
      setGpsStatus('active');
      setGpsLoading(false);
      setGpsError(null);
      updatePreferences({ gpsEnabled: true });

      if (manualOverrideRef.current && !forceUpdateLocation) return;

      // Sync weather/locality query only on first fix, manual request, or real movement (>250m)
      if (
        forceUpdateLocation ||
        shouldRecalculateRouteOrigin(lastWeatherGpsRef.current, { lat, lng }, 250)
      ) {
        lastWeatherGpsRef.current = { lat, lng };
        const resolved = resolveLocalityLabelForGps(lat, lng, COLOMBIA_LOCALITIES);
        setSelectedLoc({
          label: 'Mi ubicación',
          locality: resolved.locality,
          city: resolved.city,
          latitude: lat,
          longitude: lng,
          isGps: true,
        });
      }
    },
    [updatePreferences]
  );

  // Automatically request & track each user's mobile device GPS on app startup
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('denied');
      return;
    }

    setGpsStatus('locating');
    let watchId: number | null = null;

    navigator.geolocation.getCurrentPosition(
      (pos) => applyGpsCoordinates(pos, false),
      () => {
        setGpsStatus((prev) => (prev === 'active' ? prev : 'denied'));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );

    watchId = navigator.geolocation.watchPosition(
      (pos) => applyGpsCoordinates(pos, false),
      () => {
        setGpsStatus((prev) => (prev === 'active' ? prev : 'denied'));
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
    );

    return () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, [applyGpsCoordinates]);

  const handleRequestGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('denied');
      setGpsError('Tu navegador no admite geolocalización GPS. Selecciona una localidad manualmente.');
      return;
    }
    manualOverrideRef.current = false;
    setGpsLoading(true);
    setGpsStatus('locating');
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyGpsCoordinates(pos, true);
        setLocationSheetOpen(false);
      },
      () => {
        setGpsLoading(false);
        setGpsStatus('denied');
        setGpsError('Activa el permiso de ubicación en tu navegador/teléfono para iniciar la ruta desde donde estás.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, [applyGpsCoordinates]);

  const handleRevokeGps = () => {
    manualOverrideRef.current = true;
    setLiveGps(null);
    setGpsStatus('manual');
    updatePreferences({ gpsEnabled: false });
    setSelectedLoc({
      label: COLOMBIA_LOCALITIES[0].name,
      locality: COLOMBIA_LOCALITIES[0].name,
      city: COLOMBIA_LOCALITIES[0].city,
      latitude: COLOMBIA_LOCALITIES[0].latitude,
      longitude: COLOMBIA_LOCALITIES[0].longitude,
      isGps: false,
    });
  };

  const handleCreateRule = async (input: {
    name: string;
    locality: string;
    latitude: number;
    longitude: number;
    radiusKm: number;
    thresholdMmH: number;
  }) => {
    const saved = await fetchJsonOrNull('/api/v1/alerts/rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!saved) {
      setRules(addLocalRule(input));
    }
    await fetchCoreWeather();
  };

  const handleToggleRule = async (id: string, enabled: boolean) => {
    const saved = await fetchJsonOrNull(`/api/v1/alerts/rules/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (!saved) {
      setRules(toggleLocalRule(id, enabled));
    }
    await fetchCoreWeather();
  };

  const handleDeleteRule = async (id: string) => {
    const saved = await fetchJsonOrNull(`/api/v1/alerts/rules/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!saved) {
      setRules(deleteLocalRule(id));
    }
    await fetchCoreWeather();
  };

  const handleSubmitReport = async (payload: {
    type: CitizenReport['type'];
    subtype?: string | null;
    description: string;
    locality: string;
    latitude: number;
    longitude: number;
    protectLocation: boolean;
    photoDataUrl: string | null;
  }) => {
    const saved = await fetchJsonOrNull('/api/v1/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!saved) {
      setReports(addLocalReport(payload));
    } else {
      await fetchUserCollections();
    }
    const label = getReportTypeLabel(payload.type, payload.subtype);
    setReportToast(`¡Reporte enviado! · ${label} en ${payload.locality}`);
    window.setTimeout(() => {
      setReportToast((prev) =>
        prev === `¡Reporte enviado! · ${label} en ${payload.locality}` ? null : prev
      );
    }, 4500);
  };

  const handleConfirmReport = async (id: string) => {
    const saved = await fetchJsonOrNull(`/api/v1/reports/${encodeURIComponent(id)}/confirm`, {
      method: 'POST',
    });
    if (!saved) {
      setReports(confirmLocalReport(id));
      return;
    }
    await fetchUserCollections();
  };

  const handleDeleteReport = async (id: string) => {
    const saved = await fetchJsonOrNull(`/api/v1/reports/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!saved) {
      setReports(deleteLocalReport(id));
      return;
    }
    await fetchUserCollections();
  };

  const handleSaveCurrentFavorite = async () => {
    const favPayload = {
      label: weather?.location.locality ?? selectedLoc.locality,
      locality: weather?.location.locality ?? selectedLoc.locality,
      city: weather?.location.city ?? selectedLoc.city,
      latitude: selectedLoc.latitude,
      longitude: selectedLoc.longitude,
    };
    const saved = await fetchJsonOrNull('/api/v1/locations/favorites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(favPayload),
    });
    if (!saved) {
      setFavorites(saveLocalFavorite(favPayload));
      return;
    }
    await fetchUserCollections();
  };

  const handleDeleteFavorite = async (id: string) => {
    const saved = await fetchJsonOrNull(`/api/v1/locations/favorites/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!saved) {
      setFavorites(deleteLocalFavorite(id));
      return;
    }
    await fetchUserCollections();
  };

  const handleCreateSos = async (payload: {
    type: SosAlertType;
    locality: string;
    latitude: number;
    longitude: number;
    description: string;
    motorcycleModel: string | null;
    plate: string | null;
    contactPhone: string | null;
  }) => {
    const saved = await fetchJsonOrNull<{ alert: SosAlert; alerts: SosAlert[] }>('/api/v1/sos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!saved) {
      setSosAlerts(addLocalSosAlert(payload));
    } else {
      setSosAlerts(saved.alerts ?? []);
    }
    const toastMsg =
      payload.type === 'moto_robada' && payload.plate
        ? `Reporte de moto robada enviado · Placa ${payload.plate}`
        : payload.type === 'varada'
          ? `Reporte de varada enviado en ${payload.locality}`
          : payload.type === 'accidente'
            ? `Reporte de accidente enviado en ${payload.locality}`
            : `Alerta SOS enviada en ${payload.locality}`;
    setReportToast(toastMsg);
    window.setTimeout(() => {
      setReportToast((prev) => (prev === toastMsg ? null : prev));
    }, 5000);
  };

  const handleDeleteSos = async (id: string) => {
    const saved = await fetchJsonOrNull<{ deleted: boolean; alerts: SosAlert[] }>(
      `/api/v1/sos/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    if (!saved) {
      setSosAlerts(deleteLocalSosAlert(id));
      return;
    }
    setSosAlerts(saved.alerts ?? []);
  };

  const handleSelectSosQuickAction = (preset: SosQuickPreset) => {
    setSosMenuOpen(false);
    setSosPreset(preset);
    setSosSheetOpen(true);
  };

  const handleCall123 = () => {
    const msg = 'Redirigiendo llamada al 123 · Línea de emergencias';
    setReportToast(msg);
    window.setTimeout(() => {
      setReportToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const activeLocalityObj = useMemo(() => {
    const found = COLOMBIA_LOCALITIES.find(
      (l) => l.name === (weather?.location.locality ?? selectedLoc.locality)
    );
    return found ?? COLOMBIA_LOCALITIES[0];
  }, [weather?.location.locality, selectedLoc.locality]);

  const combinedAlerts = useMemo(
    () => [...officialAlerts, ...userRuleAlerts],
    [officialAlerts, userRuleAlerts]
  );

  const rainingStationsCount = useMemo(
    () =>
      stations.filter(
        (s) => (s.latestReading.accDayMm ?? 0) > 0 || Boolean(s.latestReading.isRainingNow)
      ).length,
    [stations]
  );

  const activeLocalityName = weather?.location.locality ?? selectedLoc.locality;
  const activeCityName = weather?.location.city ?? selectedLoc.city;
  const currentRainProbPct = useMemo(() => {
    const directProb = weather?.rainfall.probabilityPct;
    if (typeof directProb === 'number' && Number.isFinite(directProb)) {
      return Math.round(directProb);
    }
    const hourlyProb = forecast?.hourly?.[0]?.precipitationProbPct;
    if (typeof hourlyProb === 'number' && Number.isFinite(hourlyProb)) {
      return Math.round(hourlyProb);
    }
    return null;
  }, [weather?.rainfall.probabilityPct, forecast]);

  const weatherSummaryLine = useMemo(() => {
    const cond = weather?.current.conditionLabel || weather?.rainfall.levelLabel || 'En vivo';
    return currentRainProbPct !== null ? `${cond} · ${currentRainProbPct}% prob.` : cond;
  }, [weather?.current.conditionLabel, weather?.rainfall.levelLabel, currentRainProbPct]);

  const activeGarageCityCode = useMemo<ColombianCityCode>(() => {
    const cityNorm = activeCityName.toLowerCase();
    if (cityNorm.includes('bogot')) return 'bogota';
    if (cityNorm.includes('medell')) return 'medellin';
    if (cityNorm.includes('cali')) return 'cali';
    if (cityNorm.includes('barranquilla')) return 'barranquilla';
    if (cityNorm.includes('bucaramanga')) return 'bucaramanga';
    if (cityNorm.includes('cartagena')) return 'cartagena';
    return 'bogota';
  }, [activeCityName]);

  const activeVehicleHealth = useMemo(
    () => (activeGarageVehicle ? evaluateVehicleObligations(activeGarageVehicle).overall : null),
    [activeGarageVehicle]
  );

  const handleOpenGarageAt = useCallback(
    (tab: GarageDashboardTab = 'resumen', editor: ObligationEditorSection | null = null) => {
      setWheelOpen(false);
      setSosMenuOpen(false);
      setFocusedSection(null);
      setGarageInitialTab(tab);
      setGarageInitialEditor(editor);
      setGarageSheetOpen(true);
    },
    []
  );

  const handleOpenFocusedSection = useCallback((section: FocusedApartadoId) => {
    setWheelOpen(false);
    setSosMenuOpen(false);
    setGarageSheetOpen(false);
    setFullVerifySheetOpen(false);
    setFocusedSection(section);
  }, []);

  const handleOpenVehicleModuleFromAlert = useCallback(
    (moduleId: ExpirationReminderModuleId, vehicleId?: string) => {
      setAlertsSheetOpen(false);
      if (vehicleId && vehicleId !== garageState.activeVehicleId) {
        handleSelectActiveVehicle(vehicleId);
      }
      switch (moduleId) {
        case 'soat':
          handleOpenFocusedSection('soat');
          break;
        case 'tecnomecanica':
          handleOpenFocusedSection('tecnomecanica');
          break;
        case 'pico_y_placa':
          handleOpenFocusedSection('pico_y_placa');
          break;
        case 'multas':
          handleOpenFocusedSection('multas');
          break;
        case 'impuestos':
          handleOpenFocusedSection('impuestos');
          break;
        case 'mantenimiento':
          handleOpenFocusedSection('revision_aceite');
          break;
        case 'todo_riesgo':
          handleOpenGarageAt('seguros');
          break;
        case 'licencia':
          handleOpenGarageAt('resumen');
          break;
      }
    },
    [
      garageState.activeVehicleId,
      handleSelectActiveVehicle,
      handleOpenFocusedSection,
      handleOpenGarageAt,
    ]
  );

  const handleOpenFullVerification = useCallback(() => {
    setWheelOpen(false);
    setSosMenuOpen(false);
    setGarageSheetOpen(false);
    setFocusedSection(null);
    setFullVerifySheetOpen(true);
  }, []);

  const persistPlacApiDomainStores = useCallback(
    (bundle: PlacApiFullBundle, vehicleId?: string) => {
      if (firebaseUser) {
        void recordAuthorizedApiBundle({
          bundle,
          vehicleId,
        });
      }

      // Persist real SIMIT fines into fines store + Firestore (/users/{uid}/fines)
      const currentFines = cloudData?.finesStore ?? loadFinesStore();
      const nextFines = mergePlacApiBundleIntoFinesStore({
        current: currentFines,
        bundle,
        fallbackCity: activeGarageCityCode,
      });
      if (nextFines) {
        saveFinesStore(nextFines);
        if (firebaseUser) {
          syncFinesStore(nextFines);
        }
      }

      // Persist real SOAT current + historical policies into insurance store + Firestore
      const currentInsurance = cloudData?.insuranceStore ?? loadInsuranceStore();
      const nextInsurance = mergePlacApiBundleIntoInsuranceStore({
        current: currentInsurance,
        bundle,
      });
      if (nextInsurance) {
        saveInsuranceStore(nextInsurance);
        if (firebaseUser) {
          syncInsuranceStore(nextInsurance);
        }
      }

      // Persist real RTM current + historical inspections into RTM store + Firestore
      const currentRtm = cloudData?.rtmStore ?? loadRtmPeritajeStore();
      const nextRtm = mergePlacApiBundleIntoRtmStore({
        current: currentRtm,
        bundle,
      });
      if (nextRtm) {
        saveRtmPeritajeStore(nextRtm);
        if (firebaseUser) {
          syncRtmStore(nextRtm);
        }
      }

      // Persist real driver license expiry date into driverDocs + Firestore
      if (bundle.licencia.encontrada && bundle.licencia.fechaVencimiento) {
        const currentDocs = cloudData?.driverDocs ?? loadDriverExtraDocs();
        const nextDocs = {
          ...currentDocs,
          driverLicenseExpiryDate: bundle.licencia.fechaVencimiento,
        };
        if (firebaseUser) {
          syncDriverDocs(nextDocs);
        } else {
          saveDriverExtraDocs(nextDocs);
        }
      }
    },
    [
      activeGarageCityCode,
      cloudData?.driverDocs,
      cloudData?.finesStore,
      cloudData?.insuranceStore,
      cloudData?.rtmStore,
      firebaseUser,
      recordAuthorizedApiBundle,
      syncDriverDocs,
      syncFinesStore,
      syncInsuranceStore,
      syncRtmStore,
    ]
  );

  const handleSaveReportPdfToMyDocuments = useCallback(
    (docInput: {
      id: string;
      plate: string;
      fileName: string;
      sizeBytes: number;
      sha256Hex: string;
      label: string;
      uploadedAt: string;
    }) => {
      const normalizedPlate = normalizePlateKey(docInput.plate);
      if (!normalizedPlate) return;
      const currentInsurance = cloudData?.insuranceStore ?? loadInsuranceStore();
      const existingVehicleIns = currentInsurance.byPlate[normalizedPlate] ?? {
        plate: normalizedPlate,
        soat: {
          status: 'pending_query' as const,
          policyNumber: '',
          insurer: '',
          issueDate: null,
          expiryDate: null,
          lastConsultedAt: null,
          sourceLabel: 'RUNT Oficial',
          documentId: null,
        },
        alertConfig: { enabled: true, daysBefore: [30, 15, 7, 1] },
        todoRiesgoPolicies: [],
        history: [],
        orders: [],
        documentsMeta: [],
      };

      const alreadySaved = existingVehicleIns.documentsMeta.some(
        (d) => d.id === docInput.id || (docInput.sha256Hex && d.sha256Hex === docInput.sha256Hex)
      );
      if (alreadySaved) return;

      const nextStore = {
        ...currentInsurance,
        byPlate: {
          ...currentInsurance.byPlate,
          [normalizedPlate]: {
            ...existingVehicleIns,
            documentsMeta: [
              {
                id: docInput.id,
                plate: normalizedPlate,
                kind: 'otro' as const,
                fileName: docInput.fileName,
                mimeType: 'application/pdf' as const,
                sizeBytes: Math.max(1, docInput.sizeBytes),
                sha256Hex: docInput.sha256Hex || 'verified_pdf',
                uploadedAt: docInput.uploadedAt,
                label: docInput.label,
              },
              ...existingVehicleIns.documentsMeta,
            ].slice(0, 30),
          },
        },
      };

      saveInsuranceStore(nextStore);
      if (firebaseUser) {
        syncInsuranceStore(nextStore);
      }
    },
    [cloudData?.insuranceStore, firebaseUser, syncInsuranceStore]
  );

  const handlePlacApiBundleReceived = useCallback(
    (bundle: PlacApiFullBundle) => {
      const normalizedPlate = normalizePlateKey(bundle.plate);
      const existing = garageState.vehicles.find((v) => normalizePlateKey(v.plate) === normalizedPlate);

      if (existing) {
        const today = getTodayIsoDate();
        const updated = updateGarageVehicle(garageState, existing.id, (curr) =>
          buildGarageVehiclePatchFromPlacApiBundle({
            current: curr,
            bundle,
            todayIso: today,
          })
        );
        handleGarageStateChange(updated, { immediate: true });
      }

      persistPlacApiDomainStores(bundle, existing?.id);
    },
    [garageState, handleGarageStateChange, persistPlacApiDomainStores]
  );

  const handleSyncFullBundleToGarage = useCallback(
    (bundle: PlacApiFullBundle) => {
      const today = getTodayIsoDate();
      const normalizedPlate = normalizePlateKey(bundle.plate);
      const existing = garageState.vehicles.find((v) => normalizePlateKey(v.plate) === normalizedPlate);
      const vehicleType: 'moto' | 'carro' =
        bundle.vehicle.tipoVehiculoDetectado === 'moto' ? 'moto' : 'carro';

      const applyPatch = (curr: (typeof garageState.vehicles)[number]) =>
        buildGarageVehiclePatchFromPlacApiBundle({
          current: curr,
          bundle,
          todayIso: today,
        });

      let syncedVehicleId: string | undefined;
      if (existing) {
        syncedVehicleId = existing.id;
        const updated = updateGarageVehicle(garageState, existing.id, applyPatch);
        handleGarageStateChange(
          {
            ...updated,
            activeVehicleId: existing.id,
          },
          { immediate: true }
        );
      } else {
        const created = applyPatch(
          createVehicleByPlate({
            plate: normalizedPlate,
            type: vehicleType,
            city: activeGarageCityCode,
          })
        );
        syncedVehicleId = created.id;
        const added = addVehicleToGarage(garageState, created);
        handleGarageStateChange(
          {
            ...added.next,
            activeVehicleId: created.id,
          },
          { immediate: true }
        );
      }

      persistPlacApiDomainStores(bundle, syncedVehicleId);
      setReportToast(`Datos de ${normalizedPlate} sincronizados correctamente.`);
    },
    [
      garageState,
      activeGarageCityCode,
      handleGarageStateChange,
      persistPlacApiDomainStores,
    ]
  );

  const handleOpenServicesAt = useCallback(
    (
      tab: AutomotiveServicesTab,
      options?: {
        category?: SpecificAutomotiveCategoryId;
        appointmentKind?: TrackedServiceKind;
      }
    ) => {
      setWheelOpen(false);
      setSosMenuOpen(false);
      setServicesInitialTab(tab);
      if (options?.category) {
        setServicesInitialCategory(options.category);
      }
      if (options?.appointmentKind) {
        setServicesInitialApptKind(options.appointmentKind);
      }
      setServicesSheetOpen(true);
    },
    []
  );

  const handleOpenAddVehicle = useCallback(() => {
    setWheelOpen(false);
    setSosMenuOpen(false);
    setGarageSheetOpen(false);
    setFocusedSection(null);
    setFullVerifySheetOpen(false);
    setAddVehicleSheetOpen(true);
  }, []);

  const showQuotaBanner = quotaExceeded && !quotaBannerDismissed;
  const isMapView = activeView === 'map';

  return (
    <div
      className={
        isMapView
          ? 'relative h-[100dvh] w-screen overflow-hidden select-none bg-[#f3f3f1] dark:bg-[#0a0c10]'
          : 'relative min-h-[100dvh] w-full overflow-x-hidden bg-[#F2F3F4] dark:bg-[#14161A]'
      }
    >
      {/* Animated Troppa Brand Launch Splash Screen */}
      <TroppaSplashScreen appReady={authReady && !cloudDataLoading} />

      {/* Compact Dismissible Google Maps Platform Quota Notice (only visible on map if quota is exceeded) */}
      {isMapView && showQuotaBanner && (
        <div className="bg-amber-50/95 dark:bg-amber-950/90 backdrop-blur-md border-b border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-100 px-3 py-2 text-xs text-center fixed top-0 left-0 right-0 z-50 shadow-sm flex items-center justify-center gap-2">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 dark:text-white hover:opacity-80"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setQuotaBannerDismissed(true)}
            aria-label="Cerrar aviso de cuota"
            className="w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-amber-900/10 dark:hover:bg-white/15 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* A. PRIMARY AUTOMOTIVE HOME HUB VIEW (Troppa Interface) */}
      {!isMapView && (
        <AutomotiveHubHome
          garage={garageState}
          userFirstName={extractGreetingFirstName(firebaseUser?.displayName, firebaseUser?.email)}
          onSelectVehicle={handleSelectActiveVehicle}
          onOpenAddVehicle={handleOpenAddVehicle}
          weatherTempC={weather?.current.temperatureC ?? null}
          tempUnit={preferences.tempUnit}
          locationLabel={`${activeLocalityName}, ${activeCityName}`}
          weatherSummaryLine={weatherSummaryLine}
          urgentAlertsCount={expirationAlertsResult.unreadCount + combinedAlerts.length}
          onOpenMap={() => setActiveView('map')}
          onOpenNotifications={() => setAlertsSheetOpen(true)}
          onOpenGarage={handleOpenGarageAt}
          onOpenFocusedSection={handleOpenFocusedSection}
          onOpenFullVerification={handleOpenFullVerification}
          onOpenServicesSheet={handleOpenServicesAt}
          onOpenSos={() => {
            setSosPreset('accidente');
            setSosSheetOpen(true);
          }}
          onOpenProfile={() => {
            setProfileInitialTab('pasaporte');
            setProfileSheetOpen(true);
          }}
        />
      )}

      {/* B. FULL-SCREEN LIVE MAP & ALL ITS FUNCTIONS (launched via Primary Button or Mapa tab) */}
      {isMapView && (
        <>
          {/* 1. Full-Screen Live Traffic, Rain-Avoidance & SAB Bogotá Map */}
          {mapsApiKey && !quotaExceeded ? (
            <WazeGoogleMap
              apiKey={mapsApiKey}
              center={{
                latitude: selectedLoc.latitude,
                longitude: selectedLoc.longitude,
                locality: activeLocalityName,
                city: activeCityName,
                isGps: selectedLoc.isGps,
              }}
              liveGps={liveGps}
              gpsStatus={gpsStatus}
              onRequestGps={handleRequestGps}
              stations={stations}
              radar={radar}
              bogotaGeoJson={bogotaGeoJson}
              reports={reports}
              favorites={favorites}
              theme={preferences.theme}
              radarBarOpen={radarBarOpen}
              forecastOpen={forecastSheetOpen}
              reportOpen={reportSheetOpen}
              onToggleRadarBar={() => setRadarBarOpen((prev) => !prev)}
              onCloseRadarBar={() => setRadarBarOpen(false)}
              onOpenForecast={() => {
                setSosMenuOpen(false);
                setRadarBarOpen(false);
                setForecastSheetOpen(true);
              }}
              onOpenReport={() => {
                setSosMenuOpen(false);
                setRadarBarOpen(false);
                setReportSheetOpen(true);
              }}
              onRefreshRadar={fetchRadar}
              onSelectStation={(st) => setSelectedStation(st)}
              onRouteActiveChange={setRouteActive}
              onNavigatingChange={setIsNavigating}
              searchRightSlot={
                <MapWeatherCircleButton
                  weather={weather}
                  tempUnit={preferences.tempUnit}
                  windUnit={preferences.windUnit}
                  localityName={activeLocalityName}
                  cityName={activeCityName}
                  weatherSummaryLine={weatherSummaryLine}
                  rainProbPct={currentRainProbPct}
                  onOpenLocation={() => setLocationSheetOpen(true)}
                  onOpenForecast={() => {
                    setSosMenuOpen(false);
                    setRadarBarOpen(false);
                    setForecastSheetOpen(true);
                  }}
                />
              }
            />
          ) : mapsConfigResolved || quotaExceeded ? (
            <Suspense fallback={null}>
              <FullScreenWeatherMap
                center={{
                  latitude: selectedLoc.latitude,
                  longitude: selectedLoc.longitude,
                  locality: activeLocalityName,
                  city: activeCityName,
                  isGps: selectedLoc.isGps,
                }}
                stations={stations}
                radar={radar}
                bogotaGeoJson={bogotaGeoJson}
                favorites={favorites}
                theme={preferences.theme}
                radarBarOpen={radarBarOpen}
                forecastOpen={forecastSheetOpen}
                reportOpen={reportSheetOpen}
                topOffsetForBanner={showQuotaBanner}
                onToggleRadarBar={() => setRadarBarOpen((prev) => !prev)}
                onCloseRadarBar={() => setRadarBarOpen(false)}
                onOpenForecast={() => {
                  setSosMenuOpen(false);
                  setRadarBarOpen(false);
                  setForecastSheetOpen(true);
                }}
                onOpenReport={() => {
                  setSosMenuOpen(false);
                  setRadarBarOpen(false);
                  setReportSheetOpen(true);
                }}
                onRefreshRadar={fetchRadar}
                onSelectStation={(st) => setSelectedStation(st)}
                onRouteActiveChange={setRouteActive}
                searchRightSlot={
                  <MapWeatherCircleButton
                    weather={weather}
                    tempUnit={preferences.tempUnit}
                    windUnit={preferences.windUnit}
                    localityName={activeLocalityName}
                    cityName={activeCityName}
                    weatherSummaryLine={weatherSummaryLine}
                    rainProbPct={currentRainProbPct}
                    onOpenLocation={() => setLocationSheetOpen(true)}
                    onOpenForecast={() => {
                      setSosMenuOpen(false);
                      setRadarBarOpen(false);
                      setForecastSheetOpen(true);
                    }}
                  />
                }
              />
            </Suspense>
          ) : null}

      {/* Active GPS Rodada Floating Pill (only visible while riding & sheet is closed) */}
      {isRodadaActive && !profileSheetOpen && !isNavigating && passportState.activeRodada && (
        <div
          className={`fixed ${
            showQuotaBanner ? 'top-[106px]' : 'top-[66px]'
          } left-3.5 sm:left-4 z-20 pointer-events-none pt-safe`}
        >
          <button
            type="button"
            onClick={() => {
              setProfileInitialTab('rodadas');
              setProfileSheetOpen(true);
            }}
            aria-label="Ver rodada GPS activa"
            className="pointer-events-auto h-9 px-3.5 rounded-full liquid-glass liquid-glass-interactive inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <Route className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="tabular-nums">
              {formatDecimalEs(passportState.activeRodada.distanceKm, 1)} km
            </span>
            {passportState.activeRodada.checkedInPlaceIds.length > 0 && (
              <span className="text-emerald-700 dark:text-emerald-300 tabular-nums">
                · {passportState.activeRodada.checkedInPlaceIds.length} sellos
              </span>
            )}
          </button>
        </div>
      )}

      {/* Celebratory GPS Stamp Check-in Toast */}
      {stampToastPlace && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] max-w-[calc(100vw-28px)] px-4 py-2.5 rounded-full liquid-glass-emerald text-white text-xs font-bold inline-flex items-center gap-2 shadow-xl"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="truncate">¡Sello chuleado por GPS! · {stampToastPlace}</span>
          <button
            type="button"
            onClick={() => setStampToastPlace(null)}
            aria-label="Cerrar notificación de sello"
            className="w-6 h-6 rounded-full bg-white/15 flex items-center justify-center shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Quick Report Confirmation Toast */}
      {reportToast && !stampToastPlace && (
        <div
          role="status"
          aria-live="polite"
          data-testid="report-sent-toast"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] max-w-[calc(100vw-28px)] px-4 py-2.5 rounded-full liquid-glass-blue text-white text-xs font-bold inline-flex items-center gap-2 shadow-xl"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-white" />
          <span className="truncate">{reportToast}</span>
          <button
            type="button"
            onClick={() => setReportToast(null)}
            aria-label="Cerrar notificación de reporte"
            className="w-6 h-6 rounded-full bg-white/15 flex items-center justify-center shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

          {/* 3. Shared Floating Frosted Pill Navigation Bar (Inicio · Garage · SOS · Servicios · Mapa) */}
          {!routeActive && (
            <TroppaBottomNavBar
              activeTab="map"
              onSelectHome={() => {
                setWheelOpen(false);
                setSosMenuOpen(false);
                setRadarBarOpen(false);
                setActiveView('home');
              }}
              onSelectGarage={() => {
                setRadarBarOpen(false);
                handleOpenGarageAt('resumen');
              }}
              onSelectSos={() => {
                setRadarBarOpen(false);
                setSosMenuOpen((prev) => !prev);
              }}
              onSelectServices={() => {
                setRadarBarOpen(false);
                handleOpenServicesAt('talleres');
              }}
              onSelectMap={() => {
                setSosMenuOpen(false);
                setRadarBarOpen(false);
              }}
              sosMenuOpen={sosMenuOpen}
              sosCount={sosAlerts.length}
              onCloseSosMenu={() => setSosMenuOpen(false)}
              onSelectSosQuickAction={handleSelectSosQuickAction}
              onCall123={handleCall123}
            />
          )}
        </>
      )}

      {/* 4. Lazy On-Demand Modals / Bottom Sheets (only downloaded & mounted when opened) */}
      <Suspense fallback={null}>
        {focusedSection && (
          <FocusedSectionSheet
            open={focusedSection !== null}
            section={focusedSection}
            onClose={() => setFocusedSection(null)}
            garage={garageState}
            onChangeGarage={(next) => handleGarageStateChange(next, { immediate: true })}
            defaultCity={activeGarageCityCode}
            onOpenCdaAppointments={() => handleOpenServicesAt('citas')}
          />
        )}

        {fullVerifySheetOpen && (
          <PremiumVehicleHistorySheet
            open={fullVerifySheetOpen}
            onClose={() => setFullVerifySheetOpen(false)}
            activeVehicle={activeGarageVehicle}
            vehicles={garageState.vehicles}
            defaultCity={activeGarageCityCode}
            liveCoords={liveGps ? { lat: liveGps.lat, lng: liveGps.lng } : null}
            onBundleReceived={handlePlacApiBundleReceived}
            onSyncBundleToGarage={handleSyncFullBundleToGarage}
            onSavePdfToMyDocuments={handleSaveReportPdfToMyDocuments}
          />
        )}

        {garageSheetOpen && (
          <GarageSuperappSheet
            open={garageSheetOpen}
            onClose={() => {
              setGarageSheetOpen(false);
              setGarageInitialEditor(null);
            }}
            garage={garageState}
            onChangeGarage={(next) => handleGarageStateChange(next, { immediate: true })}
            defaultCity={activeGarageCityCode}
            initialTab={garageInitialTab}
            initialEditorSection={garageInitialEditor}
            fuelGpsStatus={fuelGpsStatus}
            fuelGpsError={fuelGpsError}
            onToggleFuelTracking={handleToggleFuelTracking}
            onResetFuelAnchor={handleResetFuelAnchor}
            onOpenSosForVehicle={() => {
              setSosPreset('varada');
              setSosSheetOpen(true);
            }}
            onOpenMap={() => setActiveView('map')}
          />
        )}

        {addVehicleSheetOpen && (
          <TroppaAddVehicleSheet
            open={addVehicleSheetOpen}
            existingPlates={garageState.vehicles.map((v) => v.plate)}
            defaultCity={activeGarageCityCode}
            onClose={() => setAddVehicleSheetOpen(false)}
            onCreateVehicle={(newVehicle) => {
              const added = addVehicleToGarage(garageState, newVehicle);
              if (added.duplicate) {
                setReportToast(`La placa ${newVehicle.plate} ya está registrada en tu cuenta.`);
                return;
              }
              handleGarageStateChange(
                {
                  ...added.next,
                  activeVehicleId: newVehicle.id,
                },
                { immediate: true }
              );
              setReportToast(`Vehículo ${newVehicle.plate} agregado a Mis vehículos.`);
            }}
          />
        )}

        {servicesSheetOpen && (
          <AutomotiveServicesSheet
            open={servicesSheetOpen}
            initialTab={servicesInitialTab}
            initialCategory={servicesInitialCategory}
            initialAppointmentKind={servicesInitialApptKind}
            onClose={() => setServicesSheetOpen(false)}
            activePlate={activeGarageVehicle?.plate ?? null}
            activeVehicleType={activeGarageVehicle?.profile.vehicle.type ?? 'carro'}
            cityCode={activeGarageCityCode}
            cityName={activeCityName}
            coords={{ latitude: selectedLoc.latitude, longitude: selectedLoc.longitude }}
            onOpenMap={() => setActiveView('map')}
            onOpenSos={() => {
              setSosPreset('varada');
              setSosSheetOpen(true);
            }}
          />
        )}

        {profileSheetOpen && (
          <ProfileSheet
            open={profileSheetOpen}
            initialTab={profileInitialTab}
            onClose={() => setProfileSheetOpen(false)}
            preferences={preferences}
            activeLocation={{
              label: activeLocalityName,
              locality: activeLocalityName,
              city: activeCityName,
              latitude: selectedLoc.latitude,
              longitude: selectedLoc.longitude,
            }}
            liveCoords={liveGps ? { lat: liveGps.lat, lng: liveGps.lng } : null}
            liveSpeedKmh={liveGps?.speedKmh ?? 0}
            favorites={favorites}
            gpsEnabled={preferences.gpsEnabled}
            garageState={garageState}
            onChangeGarageState={handleGarageStateChange}
            defaultGarageCity={activeGarageCityCode}
            vehicleState={vehicleState}
            onChangeVehicleState={handleVehicleStateChange}
            onOpenSosForVehicle={() => {
              setProfileSheetOpen(false);
              setSosPreset('varada');
              setSosSheetOpen(true);
            }}
            fuelGpsStatus={fuelGpsStatus}
            fuelGpsError={fuelGpsError}
            onToggleFuelTracking={handleToggleFuelTracking}
            onResetFuelAnchor={handleResetFuelAnchor}
            passportState={passportState}
            onChangePassportState={handlePassportStateChange}
            rodadaGpsStatus={rodadaGpsStatus}
            rodadaGpsError={rodadaGpsError}
            onStartRodada={handleStartRodada}
            onFinishRodada={handleFinishRodada}
            onDeleteRodada={handleDeleteRodada}
            onVerifyPlaceGps={handleVerifyPlaceGps}
            onUpdatePreferences={updatePreferences}
            onRequestGps={handleRequestGps}
            onRevokeGps={handleRevokeGps}
            onSaveCurrentFavorite={handleSaveCurrentFavorite}
            onSelectFavorite={(fav) => {
              manualOverrideRef.current = true;
              setGpsStatus('manual');
              setSelectedLoc({
                label: fav.label,
                locality: fav.locality,
                city: fav.city,
                latitude: fav.latitude,
                longitude: fav.longitude,
                isGps: false,
              });
            }}
            onDeleteFavorite={handleDeleteFavorite}
            onOpenLocations={() => setLocationSheetOpen(true)}
          />
        )}

        {locationSheetOpen && (
          <LocationSheet
            open={locationSheetOpen}
            onClose={() => setLocationSheetOpen(false)}
            localities={COLOMBIA_LOCALITIES}
            favorites={favorites}
            activeLocalityName={activeLocalityName}
            gpsEnabled={preferences.gpsEnabled}
            gpsLoading={gpsLoading}
            gpsError={gpsError}
            onSelectLocality={(loc) => {
              manualOverrideRef.current = !loc.isGps;
              setGpsStatus(loc.isGps ? 'active' : 'manual');
              setSelectedLoc({
                ...loc,
                isGps: Boolean(loc.isGps),
              });
            }}
            onRequestGps={handleRequestGps}
            onRevokeGps={handleRevokeGps}
          />
        )}

        {stationsSheetOpen && (
          <StationsListSheet
            open={stationsSheetOpen}
            onClose={() => setStationsSheetOpen(false)}
            stations={stations}
            onSelectStation={(st) => setSelectedStation(st)}
          />
        )}

        {forecastSheetOpen && (
          <ForecastSheet
            open={forecastSheetOpen}
            onClose={() => setForecastSheetOpen(false)}
            forecast={forecast}
            radar={radar}
            loading={forecastLoading}
            preferences={preferences}
            locationLabel={`${activeLocalityName}, ${activeCityName}`}
            center={{ latitude: selectedLoc.latitude, longitude: selectedLoc.longitude }}
            onRefreshRadar={fetchRadar}
          />
        )}

        {selectedStation && (
          <StationDetailSheet
            station={selectedStation}
            preferences={preferences}
            onClose={() => setSelectedStation(null)}
          />
        )}

        {alertsSheetOpen && (
          <AlertsSheet
            open={alertsSheetOpen}
            onClose={() => setAlertsSheetOpen(false)}
            officialAlerts={officialAlerts}
            userRuleAlerts={userRuleAlerts}
            rules={rules}
            localities={COLOMBIA_LOCALITIES}
            defaultLocality={activeLocalityObj}
            onCreateRule={handleCreateRule}
            onToggleRule={handleToggleRule}
            onDeleteRule={handleDeleteRule}
            vehicleAlerts={expirationAlertsResult.activeAlerts}
            upcomingMilestones={expirationAlertsResult.upcomingMilestones}
            reminderPrefs={reminderPrefs}
            isSignedIn={Boolean(firebaseUser)}
            onUpdateReminderPrefs={handleUpdateReminderPrefs}
            onMarkVehicleAlertRead={handleMarkVehicleAlertRead}
            onOpenVehicleModule={handleOpenVehicleModuleFromAlert}
          />
        )}

        {reportSheetOpen && (
          <ReportSheet
            open={reportSheetOpen}
            onClose={() => setReportSheetOpen(false)}
            reports={reports}
            localities={COLOMBIA_LOCALITIES}
            activeLocality={activeLocalityObj}
            liveCoords={liveGps ? { lat: liveGps.lat, lng: liveGps.lng } : null}
            onSubmitReport={handleSubmitReport}
            onConfirmReport={handleConfirmReport}
            onDeleteReport={handleDeleteReport}
          />
        )}

        {sosSheetOpen && (
          <SosSheet
            open={sosSheetOpen}
            section={sosPreset}
            onClose={() => setSosSheetOpen(false)}
            alerts={sosAlerts}
            localities={COLOMBIA_LOCALITIES}
            activeLocality={activeLocalityObj}
            liveCoords={liveGps ? { lat: liveGps.lat, lng: liveGps.lng } : null}
            defaultMotorcycle={
              isVehicleRegistered(vehicleState.vehicle)
                ? formatVehicleSummaryTitle(vehicleState.vehicle)
                : ''
            }
            defaultPlate={vehicleState.vehicle.plate ?? ''}
            onCreateSos={handleCreateSos}
            onDeleteSos={handleDeleteSos}
          />
        )}
      </Suspense>

      <OfflineBanner />
    </div>
  );
}
