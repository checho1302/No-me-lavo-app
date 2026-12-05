import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Bike, Car, CarFront, CheckCircle2, ChevronDown, CloudRain, Route, User, X } from 'lucide-react';
import { COLOMBIA_LOCALITIES } from './data/colombiaCatalog';
import {
  FunctionWheel,
  type SosQuickPreset,
  type WheelActionId,
} from './components/FunctionWheel';
import { OfflineBanner } from './components/PWAInstallButton';
import type { ProfileTab } from './components/ProfileSheet';
import type { RodadaGpsStatus } from './components/PassportPlacesSection';
import type { FuelGpsTrackingStatus } from './components/VehicleExpensesSection';
import { WazeGoogleMap } from './components/WazeGoogleMap';

const AlertsSheet = lazy(() =>
  import('./components/AlertsSheet').then((m) => ({ default: m.AlertsSheet }))
);
const ForecastSheet = lazy(() =>
  import('./components/ForecastSheet').then((m) => ({ default: m.ForecastSheet }))
);
const FullScreenWeatherMap = lazy(() =>
  import('./components/FullScreenWeatherMap').then((m) => ({ default: m.FullScreenWeatherMap }))
);
const GarageSuperappSheet = lazy(() =>
  import('./components/garage/GarageSuperappSheet').then((m) => ({
    default: m.GarageSuperappSheet,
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
import { formatTemperature } from './utils/weatherLogic';
import {
  calculateGpsSegmentKm,
  createDefaultVehicleProfile,
  formatDecimalEs,
  formatVehicleSummaryTitle,
  isVehicleRegistered,
  saveVehicleProfileState,
  type VehicleProfileState,
} from './utils/vehicleLogic';
import {
  countGarageAttentionBadges,
  evaluateVehicleObligations,
  formatPlateDisplay,
  getActiveGarageVehicle,
  loadVirtualGarageState,
  saveVirtualGarageState,
  updateGarageVehicle,
  type ColombianCityCode,
  type VirtualGarageState,
} from './utils/garageLogic';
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

const PREFS_STORAGE_KEY = 'nomelavo_prefs_v2';

const DEFAULT_PREFS: UserPreferences = {
  tempUnit: 'C',
  windUnit: 'km/h',
  defaultRadiusKm: 10,
  gpsEnabled: false,
  pushEnabled: false,
  theme: 'dark',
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
  const [preferences, setPreferences] = useState<UserPreferences>(loadPreferences);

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
  const [routeActive, setRouteActive] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [radarBarOpen, setRadarBarOpen] = useState(false);
  const [garageSheetOpen, setGarageSheetOpen] = useState(false);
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
  const [garageState, setGarageState] = useState<VirtualGarageState>(() =>
    loadVirtualGarageState()
  );
  const activeGarageVehicle = useMemo(
    () => getActiveGarageVehicle(garageState),
    [garageState]
  );
  const fallbackVehicleProfile = useMemo(() => createDefaultVehicleProfile(), []);
  const vehicleState = activeGarageVehicle?.profile ?? fallbackVehicleProfile;

  const [fuelGpsStatus, setFuelGpsStatus] = useState<FuelGpsTrackingStatus>('idle');
  const [fuelGpsError, setFuelGpsError] = useState<string | null>(null);
  const lastFuelGpsRef = React.useRef<{ lat: number; lng: number; ts: number } | null>(null);

  const handleGarageStateChange = useCallback((next: VirtualGarageState) => {
    setGarageState(next);
    saveVirtualGarageState(next);
    const active = getActiveGarageVehicle(next);
    if (active) {
      saveVehicleProfileState(active.profile);
    }
  }, []);

  const handleVehicleStateChange = useCallback((next: VehicleProfileState) => {
    saveVehicleProfileState(next);
    setGarageState((prev) => {
      const active = getActiveGarageVehicle(prev);
      if (!active) return prev;
      const updated = updateGarageVehicle(prev, active.id, (curr) => ({
        ...curr,
        plate:
          next.vehicle.plate?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || curr.plate,
        profile: next,
      }));
      saveVirtualGarageState(updated);
      return updated;
    });
  }, []);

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
      saveVirtualGarageState(updated);
      saveVehicleProfileState(nextProfile);
      return updated;
    });
  }, []);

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
            saveVirtualGarageState(updated);
            saveVehicleProfileState(nextProfile);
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

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage errors
    }
  }, [preferences]);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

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

  const handleWheelAction = (action: WheelActionId) => {
    if (action === 'sos') {
      setSosMenuOpen((prev) => !prev);
      return;
    }
    setSosMenuOpen(false);
    if (action === 'radar') {
      setRadarBarOpen((prev) => !prev);
      return;
    }
    if (action === 'pronostico') {
      setForecastSheetOpen(true);
      return;
    }
    if (action === 'alertas') {
      setAlertsSheetOpen(true);
      return;
    }
    if (action === 'reportar') {
      setReportSheetOpen(true);
    }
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

  const garageBadgeCounts = useMemo(
    () => countGarageAttentionBadges(garageState),
    [garageState]
  );

  const showQuotaBanner = quotaExceeded && !quotaBannerDismissed;

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden select-none bg-[#f3f3f1] dark:bg-[#0a0c10]">
      {/* Compact Dismissible Google Maps Platform Quota Notice (only visible if quota is exceeded) */}
      {showQuotaBanner && (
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

      {/* 1. Full-Screen Live Traffic, Rain-Avoidance & SAB Bogotá Map (automatic clean fallback if Google Maps quota is reached) */}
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
          onCloseRadarBar={() => setRadarBarOpen(false)}
          onRefreshRadar={fetchRadar}
          onSelectStation={(st) => setSelectedStation(st)}
          onRouteActiveChange={setRouteActive}
          onNavigatingChange={setIsNavigating}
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
            topOffsetForBanner={showQuotaBanner}
            onCloseRadarBar={() => setRadarBarOpen(false)}
            onRefreshRadar={fetchRadar}
            onSelectStation={(st) => setSelectedStation(st)}
            onRouteActiveChange={setRouteActive}
          />
        </Suspense>
      ) : null}

      {/* 2. Top Floating Minimal Header: Liquid Glass Weather Pill (Left) & Mi Garaje + Profile (Right) */}
      {!isNavigating && (
        <header
          className={`fixed ${
            showQuotaBanner ? 'top-10' : 'top-0'
          } left-0 right-0 z-20 safe-header-top sm:px-4 flex items-start justify-between gap-2 sm:gap-3 pointer-events-none transition-all`}
        >
          {/* Compact Liquid Glass Live Weather & Locality Pill */}
          <button
            type="button"
            onClick={() => setLocationSheetOpen(true)}
            aria-label={`Cambiar ubicación: ${activeLocalityName}, ${activeCityName}`}
            className="pointer-events-auto h-11 min-w-0 max-w-[calc(100vw-184px)] sm:max-w-[260px] pl-1.5 pr-3 rounded-full liquid-glass liquid-glass-interactive flex items-center gap-2 text-left"
          >
            <div className="w-8 h-8 rounded-full bg-sky-500/18 dark:bg-sky-400/20 border border-sky-400/30 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0 shadow-[inset_0_1px_0.5px_rgba(255,255,255,0.45)]">
              <CloudRain className="w-4 h-4" />
            </div>
            {weather?.current.temperatureC !== null && weather?.current.temperatureC !== undefined && (
              <span className="text-[19px] sm:text-[20px] font-bold font-display tracking-tight tabular-nums text-slate-900 dark:text-white leading-none shrink-0">
                {formatTemperature(weather.current.temperatureC, preferences.tempUnit).replace(/[CF]$/, '')}
              </span>
            )}
            <div className="min-w-0 flex flex-col justify-center">
              <div className="flex items-center gap-0.5 text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                <span className="truncate">{activeLocalityName}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300 shrink-0" />
              </div>
              <p className="text-[10px] font-medium text-slate-600 dark:text-slate-300/85 leading-tight truncate">
                {weatherSummaryLine}
              </p>
            </div>
          </button>

          {/* Top-Right Cluster: Mi Garaje Virtual Pill + Profile Circle */}
          <div className="pointer-events-auto flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="open-garage-superapp-btn"
              onClick={() => {
                setWheelOpen(false);
                setSosMenuOpen(false);
                setGarageSheetOpen(true);
              }}
              aria-label={
                activeGarageVehicle
                  ? `Abrir Mi Garaje · Placa ${activeGarageVehicle.plate}`
                  : 'Abrir Mi Garaje Virtual'
              }
              title="Mi Garaje · Gestión vehicular"
              className="relative h-11 pl-2.5 pr-3 rounded-full liquid-glass liquid-glass-interactive inline-flex items-center gap-2 text-slate-900 dark:text-white whitespace-nowrap shrink-0"
            >
              <span className="w-7 h-7 rounded-full liquid-glass-blue text-white flex items-center justify-center shrink-0">
                {activeGarageVehicle ? (
                  activeGarageVehicle.profile.vehicle.type === 'carro' ? (
                    <Car className="w-3.5 h-3.5" />
                  ) : (
                    <Bike className="w-3.5 h-3.5" />
                  )
                ) : (
                  <CarFront className="w-3.5 h-3.5" />
                )}
              </span>

              {activeGarageVehicle ? (
                <span className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-extrabold tracking-wide tabular-nums">
                    {formatPlateDisplay(activeGarageVehicle.plate)}
                  </span>
                  {activeVehicleHealth && (
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        activeVehicleHealth.tone === 'red'
                          ? 'bg-rose-500'
                          : activeVehicleHealth.tone === 'yellow'
                            ? 'bg-amber-400'
                            : 'bg-emerald-500'
                      }`}
                    />
                  )}
                </span>
              ) : (
                <span className="text-xs font-bold tracking-tight">Garaje</span>
              )}

              {garageBadgeCounts.urgentTotal > 0 && (
                <span
                  aria-label={`${garageBadgeCounts.urgentTotal} alertas vehiculares`}
                  className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-extrabold font-mono tabular-nums leading-none flex items-center justify-center text-white shadow-sm ${
                    garageBadgeCounts.redTotal > 0 ? 'bg-rose-500' : 'bg-amber-500'
                  }`}
                >
                  {garageBadgeCounts.urgentTotal > 9 ? '9+' : garageBadgeCounts.urgentTotal}
                </span>
              )}
            </button>

            {/* Top-Right Minimal Liquid Glass Profile Circle */}
            <button
              type="button"
              onClick={() => {
                setWheelOpen(false);
                setSosMenuOpen(false);
                setProfileInitialTab('pasaporte');
                setProfileSheetOpen(true);
              }}
              aria-label="Abrir perfil"
              title="Pasaporte Motero y Perfil"
              className="relative w-11 h-11 rounded-full liquid-glass liquid-glass-interactive flex items-center justify-center text-slate-800 dark:text-slate-100 shrink-0"
            >
              <User className="w-[18px] h-[18px] stroke-[1.9]" />
              {isRodadaActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-2 right-2 w-2 h-2 rounded-full border border-white/90 dark:border-slate-900/90 bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.95)]"
                />
              )}
            </button>
          </div>
        </header>
      )}

      {/* Active GPS Rodada Floating Pill (only visible while riding & sheet is closed) */}
      {isRodadaActive && !profileSheetOpen && !isNavigating && passportState.activeRodada && (
        <div
          className={`fixed ${
            showQuotaBanner ? 'top-[152px] sm:top-[106px]' : 'top-[114px] sm:top-[66px]'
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

      {/* 3. Bottom-Center Liquid Glass Dock */}
      {!routeActive && (
        <FunctionWheel
          open={wheelOpen}
          radarBarOpen={radarBarOpen}
          sosMenuOpen={sosMenuOpen}
          activeTab={
            sosSheetOpen
              ? 'sos'
              : forecastSheetOpen
                ? 'pronostico'
                : alertsSheetOpen
                  ? 'alertas'
                  : reportSheetOpen
                    ? 'reportar'
                    : radarBarOpen
                      ? 'radar'
                      : null
          }
          alertCount={combinedAlerts.length}
          sosCount={sosAlerts.length}
          onToggleOpen={() => setWheelOpen((o) => !o)}
          onClose={() => setWheelOpen(false)}
          onCloseSosMenu={() => setSosMenuOpen(false)}
          onSelectAction={handleWheelAction}
          onSelectSosQuickAction={handleSelectSosQuickAction}
          onCall123={handleCall123}
        />
      )}

      {/* 4. Lazy On-Demand Modals / Bottom Sheets (only downloaded & mounted when opened) */}
      <Suspense fallback={null}>
        {garageSheetOpen && (
          <GarageSuperappSheet
            open={garageSheetOpen}
            onClose={() => setGarageSheetOpen(false)}
            garage={garageState}
            onChangeGarage={handleGarageStateChange}
            defaultCity={activeGarageCityCode}
            fuelGpsStatus={fuelGpsStatus}
            fuelGpsError={fuelGpsError}
            onToggleFuelTracking={handleToggleFuelTracking}
            onResetFuelAnchor={handleResetFuelAnchor}
            onOpenSosForVehicle={() => {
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
