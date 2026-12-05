import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Bike,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  ExternalLink,
  Info,
  Leaf,
  MapPin,
  Megaphone,
  RefreshCw,
  Route,
  Search,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  type ColombianCityCode,
  type GarageVehicleRecord,
} from '../../utils/garageLogic';
import {
  COLOMBIA_PICO_CITIES,
  POWERTRAIN_LABELS,
  buildMonthlyPicoCalendar,
  evaluateMultiVehicleGaragePico,
  evaluatePicoYPlacaForDate,
  evaluatePreRestrictionAlert,
  formatFullDateEs,
  getAllOfficialNotices,
  getPicoCityConfig,
  getTomorrowDate,
  getUpcomingColombianHolidays,
  loadPicoAlertSettings,
  matchCoordinatesToColombianCity,
  quickValidateAndEvaluatePlate,
  savePicoAlertSettings,
  type AlertLeadMinutes,
  type DetailedPicoEvaluation,
  type OfficialPicoNotice,
  type PicoYPlacaAlertSettings,
  type VehiclePowertrain,
} from '../../utils/picoYPlacaLogic';
import {
  formatShortDisplayDate,
  parseLocalDateOnly,
  type VehicleType,
} from '../../utils/vehicleLogic';
import { ColombianPlateBadge } from './ColombianPlateBadge';
import { TRAFFIC_LIGHT_STYLES, TrafficLightStatus } from './TrafficLightStatus';

type PicoSubTab =
  | 'hoy_calendario'
  | 'regional_festivos'
  | 'excepciones_solidario'
  | 'multi_alertas';

interface PicoYPlacaModuleProps {
  activeVehicle: GarageVehicleRecord;
  allVehicles: GarageVehicleRecord[];
  onSelectVehicle: (vehicleId: string) => void;
  onUpdateVehiclePicoPrefs: (update: {
    city?: ColombianCityCode;
    powertrain?: VehiclePowertrain;
  }) => void;
}

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const WEEKDAY_NAMES_MAP: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
};

const LEAD_TIME_OPTIONS: { value: AlertLeadMinutes; label: string }[] = [
  { value: 15, label: '15 min antes' },
  { value: 30, label: '30 min antes' },
  { value: 60, label: '1 hora antes' },
  { value: 120, label: '2 horas antes' },
];

export const PicoYPlacaModule: React.FC<PicoYPlacaModuleProps> = ({
  activeVehicle,
  allVehicles,
  onSelectVehicle,
  onUpdateVehiclePicoPrefs,
}) => {
  const [subTab, setSubTab] = useState<PicoSubTab>('hoy_calendario');
  const [selectedCity, setSelectedCity] = useState<ColombianCityCode>(
    activeVehicle.meta.city
  );
  const [powertrain, setPowertrain] = useState<VehiclePowertrain>(
    activeVehicle.meta.powertrain ?? 'combustion'
  );

  // Calendar navigation state
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const [calendarYear, setCalendarYear] = useState<number>(() => new Date().getFullYear());
  const [calendarMonth, setCalendarMonth] = useState<number>(() => new Date().getMonth());
  const [selectedDateIso, setSelectedDateIso] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  });

  // Optional Geolocation state
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoFeedback, setGeoFeedback] = useState<{
    tone: 'green' | 'yellow' | 'red';
    message: string;
  } | null>(null);

  // Server directory / official notices state
  const [officialNotices, setOfficialNotices] = useState<OfficialPicoNotice[]>(() =>
    getAllOfficialNotices()
  );
  const [noticesLoading, setNoticesLoading] = useState(false);
  const [noticesLastSyncIso, setNoticesLastSyncIso] = useState<string | null>(null);
  const [noticesFilterCityOnly, setNoticesFilterCityOnly] = useState(true);

  // Alert preferences (persisted)
  const [alertSettings, setAlertSettings] = useState<PicoYPlacaAlertSettings>(() =>
    loadPicoAlertSettings()
  );
  const [browserNotifNote, setBrowserNotifNote] = useState<string | null>(null);

  // Multi-vehicle matrix mode
  const [multiUseSelectedCity, setMultiUseSelectedCity] = useState(false);

  // Quick one-off plate lookup (without saving to garage)
  const [quickPlateInput, setQuickPlateInput] = useState('');
  const [quickVehicleType, setQuickVehicleType] = useState<VehicleType>('carro');
  const [quickPowertrain, setQuickPowertrain] = useState<VehiclePowertrain>('combustion');
  const [quickResult, setQuickResult] = useState<DetailedPicoEvaluation | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);

  // Sync local city/powertrain when user switches active vehicle in Garage switcher
  useEffect(() => {
    setSelectedCity(activeVehicle.meta.city);
    setPowertrain(activeVehicle.meta.powertrain ?? 'combustion');
  }, [activeVehicle.id, activeVehicle.meta.city, activeVehicle.meta.powertrain]);

  // Refresh minute clock every 60s for live countdown alerts
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Load official notices and directory metadata from backend on mount
  const fetchOfficialDirectory = async () => {
    setNoticesLoading(true);
    try {
      const resp = await fetch('/api/v1/pico-y-placa/cities', {
        headers: { Accept: 'application/json' },
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          notices?: OfficialPicoNotice[];
          serverTimeIso?: string;
        };
        if (Array.isArray(data.notices) && data.notices.length > 0) {
          setOfficialNotices(data.notices);
        }
        if (typeof data.serverTimeIso === 'string') {
          setNoticesLastSyncIso(data.serverTimeIso);
        }
      }
    } catch {
      // Fallback safely to embedded official decree catalog without breaking UI
    } finally {
      setNoticesLoading(false);
    }
  };

  useEffect(() => {
    void fetchOfficialDirectory();
  }, []);

  const updateAlertSettings = (
    updater: (prev: PicoYPlacaAlertSettings) => PicoYPlacaAlertSettings
  ) => {
    setAlertSettings((prev) => {
      const next = updater(prev);
      savePicoAlertSettings(next);
      return next;
    });
  };

  const cityConfig = useMemo(() => getPicoCityConfig(selectedCity), [selectedCity]);

  const todayEval = useMemo(
    () =>
      evaluatePicoYPlacaForDate({
        plate: activeVehicle.plate,
        vehicleType: activeVehicle.profile.vehicle.type,
        powertrain,
        cityCode: selectedCity,
        date: nowTick,
      }),
    [activeVehicle.plate, activeVehicle.profile.vehicle.type, powertrain, selectedCity, nowTick]
  );

  const tomorrowDate = useMemo(() => getTomorrowDate(nowTick), [nowTick]);

  const tomorrowEval = useMemo(
    () =>
      evaluatePicoYPlacaForDate({
        plate: activeVehicle.plate,
        vehicleType: activeVehicle.profile.vehicle.type,
        powertrain,
        cityCode: selectedCity,
        date: tomorrowDate,
      }),
    [activeVehicle.plate, activeVehicle.profile.vehicle.type, powertrain, selectedCity, tomorrowDate]
  );

  const preAlert = useMemo(
    () => evaluatePreRestrictionAlert(todayEval, tomorrowEval, alertSettings, nowTick),
    [todayEval, tomorrowEval, alertSettings, nowTick]
  );

  const monthlyCalendar = useMemo(
    () =>
      buildMonthlyPicoCalendar({
        plate: activeVehicle.plate,
        vehicleType: activeVehicle.profile.vehicle.type,
        powertrain,
        cityCode: selectedCity,
        year: calendarYear,
        monthIndex: calendarMonth,
        today: nowTick,
      }),
    [
      activeVehicle.plate,
      activeVehicle.profile.vehicle.type,
      powertrain,
      selectedCity,
      calendarYear,
      calendarMonth,
      nowTick,
    ]
  );

  const selectedDayEval = useMemo(() => {
    const parsed = parseLocalDateOnly(selectedDateIso) ?? nowTick;
    return evaluatePicoYPlacaForDate({
      plate: activeVehicle.plate,
      vehicleType: activeVehicle.profile.vehicle.type,
      powertrain,
      cityCode: selectedCity,
      date: parsed,
    });
  }, [
    selectedDateIso,
    nowTick,
    activeVehicle.plate,
    activeVehicle.profile.vehicle.type,
    powertrain,
    selectedCity,
  ]);

  const upcomingHolidays = useMemo(
    () => getUpcomingColombianHolidays(nowTick, 8),
    [nowTick]
  );

  const multiVehicleRows = useMemo(
    () =>
      evaluateMultiVehicleGaragePico(
        allVehicles,
        nowTick,
        multiUseSelectedCity ? selectedCity : null
      ),
    [allVehicles, nowTick, multiUseSelectedCity, selectedCity]
  );

  const filteredNotices = useMemo(() => {
    if (!noticesFilterCityOnly) return officialNotices;
    return officialNotices.filter((n) => n.cityCode === selectedCity);
  }, [officialNotices, noticesFilterCityOnly, selectedCity]);

  const unreadNoticesCount = useMemo(
    () =>
      officialNotices.filter(
        (n) => !alertSettings.acknowledgedNoticeIds.includes(n.id)
      ).length,
    [officialNotices, alertSettings.acknowledgedNoticeIds]
  );

  const handlePowertrainChange = (next: VehiclePowertrain) => {
    setPowertrain(next);
    onUpdateVehiclePicoPrefs({ powertrain: next });
  };

  const handleSaveCityToVehicle = () => {
    onUpdateVehiclePicoPrefs({ city: selectedCity });
  };

  const handleDetectCityByGps = () => {
    if (!('geolocation' in navigator)) {
      setGeoFeedback({
        tone: 'yellow',
        message: 'Tu navegador no soporta geolocalización. Selecciona tu ciudad manualmente.',
      });
      return;
    }
    setGeoLoading(true);
    setGeoFeedback(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        try {
          const resp = await fetch(
            `/api/v1/pico-y-placa/locate?lat=${encodeURIComponent(
              String(lat)
            )}&lng=${encodeURIComponent(String(lng))}`
          );
          const match = resp.ok
            ? await resp.json()
            : matchCoordinatesToColombianCity(lat, lng);
          if (match.matched && match.cityCode) {
            setSelectedCity(match.cityCode);
            setGeoFeedback({
              tone: 'green',
              message: match.message,
            });
          } else {
            setGeoFeedback({
              tone: 'yellow',
              message: match.message,
            });
          }
        } catch {
          const fallback = matchCoordinatesToColombianCity(lat, lng);
          if (fallback.matched && fallback.cityCode) {
            setSelectedCity(fallback.cityCode);
          }
          setGeoFeedback({
            tone: fallback.matched ? 'green' : 'yellow',
            message: fallback.message,
          });
        } finally {
          setGeoLoading(false);
        }
      },
      (err) => {
        setGeoLoading(false);
        setGeoFeedback({
          tone: 'yellow',
          message:
            err.code === err.PERMISSION_DENIED
              ? 'Permiso de ubicación denegado. La geolocalización es opcional: elige tu ciudad en el selector.'
              : 'No fue posible obtener señal GPS en este momento. Selecciona tu ciudad manualmente.',
        });
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 }
    );
  };

  const handleShiftMonth = (delta: number) => {
    const shifted = new Date(calendarYear, calendarMonth + delta, 1);
    setCalendarYear(shifted.getFullYear());
    setCalendarMonth(shifted.getMonth());
  };

  const handleJumpToToday = () => {
    const t = new Date();
    setCalendarYear(t.getFullYear());
    setCalendarMonth(t.getMonth());
    setSelectedDateIso(
      `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(
        t.getDate()
      ).padStart(2, '0')}`
    );
  };

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserNotifNote('Este navegador no admite notificaciones del sistema.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        updateAlertSettings((prev) => ({ ...prev, browserNotificationsEnabled: true }));
        setBrowserNotifNote('Notificaciones del navegador activadas para alertas previas.');
      } else {
        updateAlertSettings((prev) => ({ ...prev, browserNotificationsEnabled: false }));
        setBrowserNotifNote('Permiso no concedido; las alertas seguirán visibles dentro de No Me Lavo.');
      }
    } catch {
      setBrowserNotifNote('No se pudo solicitar permiso en este entorno; usa las alertas integradas.');
    }
  };

  const handleQuickPlateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = quickValidateAndEvaluatePlate({
      rawPlate: quickPlateInput,
      vehicleType: quickVehicleType,
      powertrain: quickPowertrain,
      cityCode: selectedCity,
      date: nowTick,
    });
    if (!res.ok) {
      setQuickError(res.error);
      setQuickResult(null);
      return;
    }
    setQuickError(null);
    setQuickResult(res.evaluation);
  };

  const handleAcknowledgeNotice = (noticeId: string) => {
    updateAlertSettings((prev) => ({
      ...prev,
      acknowledgedNoticeIds: prev.acknowledgedNoticeIds.includes(noticeId)
        ? prev.acknowledgedNoticeIds
        : [...prev.acknowledgedNoticeIds, noticeId],
    }));
  };

  const activePlateDigit = todayEval.relevantDigit;
  const activePlateIsEven =
    activePlateDigit !== null ? activePlateDigit % 2 === 0 : null;

  return (
    <div data-testid="pico-y-placa-module" className="space-y-4">
      {/* 1. Top Control Strip: Auto-Plate, City Selector, Optional GPS, Powertrain */}
      <section className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ColombianPlateBadge
              plate={activeVehicle.plate}
              serviceType={activeVehicle.meta.serviceType}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {activeVehicle.profile.vehicle.type === 'carro' ? (
                  <Car className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                ) : (
                  <Bike className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                )}
                <span>
                  {activeVehicle.profile.vehicle.type === 'carro'
                    ? 'Vehículo particular'
                    : 'Motocicleta'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">
                  {todayEval.digitPositionLabel}:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {todayEval.relevantDigit ?? '—'}
                  </strong>
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-display truncate">
                Pico y Placa · {cityConfig.name}
              </h3>
            </div>
          </div>

          <button
            type="button"
            data-testid="pico-gps-detect-btn"
            onClick={handleDetectCityByGps}
            disabled={geoLoading}
            className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
          >
            <Compass className={`w-3.5 h-3.5 text-sky-600 dark:text-sky-400 ${geoLoading ? 'animate-spin' : ''}`} />
            {geoLoading ? 'Detectando...' : 'Detectar ciudad (GPS)'}
          </button>
        </div>

        {/* City Selector + Powertrain Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="pico-city-select"
              className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Ciudad de consulta (normativa local verificada)
            </label>
            <div className="flex items-center gap-2">
              <select
                id="pico-city-select"
                data-testid="pico-city-select"
                value={selectedCity}
                onChange={(e) => {
                  setSelectedCity(e.target.value as ColombianCityCode);
                  setGeoFeedback(null);
                }}
                className="flex-1 min-w-0 h-10 px-3 rounded-xl liquid-glass-input text-xs sm:text-sm font-semibold text-slate-900 dark:text-white outline-none"
              >
                {COLOMBIA_PICO_CITIES.map((city) => (
                  <option key={city.code} value={city.code}>
                    {city.name} ({city.department})
                  </option>
                ))}
              </select>
              {selectedCity !== activeVehicle.meta.city && (
                <button
                  type="button"
                  data-testid="pico-save-city-btn"
                  onClick={handleSaveCityToVehicle}
                  className="h-10 px-3 rounded-xl liquid-glass-blue text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Guardar
                </button>
              )}
            </div>
          </div>

          <div>
            <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Tecnología del vehículo (exenciones locales)
            </span>
            <div
              role="group"
              aria-label="Tecnología del vehículo"
              className="grid grid-cols-3 gap-1 p-1 rounded-xl liquid-glass-chip"
            >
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
                  data-testid={`pico-powertrain-${opt.id}`}
                  aria-pressed={powertrain === opt.id}
                  onClick={() => handlePowertrainChange(opt.id)}
                  className={`min-h-[32px] px-2 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap ${
                    powertrain === opt.id
                      ? 'liquid-glass-blue text-white'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {geoFeedback && (
          <div
            role="status"
            data-testid="pico-gps-feedback"
            className={`rounded-xl px-3 py-2 text-xs font-medium flex items-center gap-2 ${
              TRAFFIC_LIGHT_STYLES[geoFeedback.tone].surfaceClass
            }`}
          >
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>{geoFeedback.message}</span>
          </div>
        )}

        {/* Live Pre-Restriction Alert Strip */}
        <div
          data-testid="pico-pre-alert-banner"
          className={`rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
            TRAFFIC_LIGHT_STYLES[preAlert.tone].surfaceClass
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <BellRing className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold leading-snug">{preAlert.headline}</p>
              <p className="text-[11px] opacity-90 leading-snug">{preAlert.detail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('multi_alertas')}
            className="min-h-[32px] px-3 rounded-full bg-white/25 dark:bg-black/25 text-[11px] font-bold whitespace-nowrap shrink-0"
          >
            Alerta: {alertSettings.leadMinutes} min
          </button>
        </div>
      </section>

      {/* 2. Sub-Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Secciones de Pico y Placa"
        className="flex sm:grid sm:grid-cols-4 gap-1 p-1 rounded-2xl sm:rounded-full liquid-glass-chip overflow-x-auto no-scrollbar"
      >
        {(
          [
            { id: 'hoy_calendario', label: 'Hoy y Calendario', icon: Calendar },
            { id: 'regional_festivos', label: 'Regional y Festivos', icon: Route },
            { id: 'excepciones_solidario', label: 'Eléctricos y Solidario', icon: Zap },
            {
              id: 'multi_alertas',
              label: unreadNoticesCount > 0 ? `Flota y Alertas (${unreadNoticesCount})` : 'Flota y Alertas',
              icon: Bell,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              data-testid={`pico-subtab-${tab.id}`}
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[38px] min-w-[132px] sm:min-w-0 flex-1 px-3 rounded-xl sm:rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
                active
                  ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* SUB-TAB 1: HOY, MAÑANA, REGLAS LOCALES Y CALENDARIO MENSUAL           */}
      {/* ===================================================================== */}
      {subTab === 'hoy_calendario' && (
        <div className="space-y-4">
          {/* Today & Tomorrow Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* TODAY CARD */}
            <article
              data-testid="pico-today-card"
              className="rounded-3xl liquid-glass-panel p-4 sm:p-5 flex flex-col justify-between gap-3.5"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                      Hoy · {formatFullDateEs(todayEval.dateIso)}
                    </p>
                    <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-display mt-0.5">
                      {todayEval.headline}
                    </h4>
                  </div>
                  <TrafficLightStatus
                    tone={todayEval.tone}
                    label={todayEval.statusLabel}
                  />
                </div>

                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  {todayEval.detail}
                </p>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Horario hoy
                    </span>
                    <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {todayEval.scheduleLabel}
                    </p>
                  </div>
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      Dígitos con restricción hoy
                    </span>
                    <p className="font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                      {todayEval.restrictedDigitsToday
                        ? todayEval.restrictedDigitsToday.join(' · ')
                        : 'Ninguno'}
                    </p>
                  </div>
                </div>

                {todayEval.specialAlerts.length > 0 && (
                  <ul className="space-y-1">
                    {todayEval.specialAlerts.map((note, idx) => (
                      <li
                        key={idx}
                        className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/20 rounded-xl px-2.5 py-1.5 flex items-start gap-1.5"
                      >
                        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Mandatory Source, Validity, Update Date Footer */}
              <div
                data-testid="pico-today-traceability"
                className="pt-2.5 border-t border-slate-900/10 dark:border-white/10 space-y-1 text-[11px] text-slate-600 dark:text-slate-300"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-semibold">
                    Fuente:{' '}
                    <a
                      href={todayEval.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-700 dark:text-sky-300 hover:underline inline-flex items-center gap-1"
                    >
                      {todayEval.sourceName}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </span>
                </div>
                <p>
                  <strong>Vigencia:</strong> {todayEval.decreeValidity}
                </p>
                <p className="tabular-nums">
                  <strong>Actualizado:</strong> {formatShortDisplayDate(todayEval.lastUpdated)} (
                  {todayEval.lastUpdated})
                </p>
              </div>
            </article>

            {/* TOMORROW CARD */}
            <article
              data-testid="pico-tomorrow-card"
              className="rounded-3xl liquid-glass-panel p-4 sm:p-5 flex flex-col justify-between gap-3.5"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                      Mañana · {formatFullDateEs(tomorrowEval.dateIso)}
                    </p>
                    <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-display mt-0.5">
                      {tomorrowEval.headline}
                    </h4>
                  </div>
                  <TrafficLightStatus
                    tone={tomorrowEval.tone}
                    label={tomorrowEval.statusLabel}
                  />
                </div>

                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  {tomorrowEval.detail}
                </p>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Horario mañana
                    </span>
                    <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {tomorrowEval.scheduleLabel}
                    </p>
                  </div>
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      Dígitos mañana
                    </span>
                    <p className="font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                      {tomorrowEval.restrictedDigitsToday
                        ? tomorrowEval.restrictedDigitsToday.join(' · ')
                        : 'Ninguno'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-2.5 border-t border-slate-900/10 dark:border-white/10 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                <p>
                  <strong>Fuente:</strong>{' '}
                  <a
                    href={tomorrowEval.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-700 dark:text-sky-300 hover:underline inline-flex items-center gap-1"
                  >
                    {tomorrowEval.sourceName}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </p>
                <p>
                  <strong>Vigencia:</strong> {tomorrowEval.decreeValidity}
                </p>
                <p className="tabular-nums">
                  <strong>Actualizado:</strong> {formatShortDisplayDate(tomorrowEval.lastUpdated)}
                </p>
              </div>
            </article>
          </div>

          {/* City-Specific Car vs Motorcycle Rules & Schedules */}
          <section
            data-testid="pico-city-rules-card"
            className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Horarios y normativa específica de {cityConfig.name}
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {cityConfig.decreeReference} · Vigencia: {cityConfig.decreeValidity}
                </p>
              </div>
              <a
                href={cityConfig.authorityUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1"
              >
                Decreto oficial <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Carros particulares */}
              <div className="rounded-2xl liquid-glass-tile p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Car className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    Vehículos particulares (carros)
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900/8 dark:bg-white/12 text-slate-700 dark:text-slate-200">
                    {cityConfig.carsRule.applies ? 'Aplica' : 'Sin restricción general'}
                  </span>
                </div>
                <p className="text-[11px] font-bold text-sky-700 dark:text-sky-300">
                  {cityConfig.carsRule.scheduleSummary}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {cityConfig.carsRule.summary}
                </p>
              </div>

              {/* Motocicletas */}
              <div className="rounded-2xl liquid-glass-tile p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Bike className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    Motocicletas
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900/8 dark:bg-white/12 text-slate-700 dark:text-slate-200">
                    {cityConfig.motosRule.mode === 'exempt'
                      ? 'Exentas'
                      : cityConfig.motosRule.digitPosition === 'first'
                        ? 'Primer dígito'
                        : cityConfig.motosRule.applies
                          ? 'Aplica'
                          : 'Zonal / nocturna'}
                  </span>
                </div>
                <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                  {cityConfig.motosRule.scheduleSummary}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {cityConfig.motosRule.summary}
                </p>
              </div>
            </div>

            {/* Weekly Digit Rotation Table for weekday-mapped cities */}
            {cityConfig.carsRule.weekdayDigits && (
              <div className="pt-1">
                <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-2">
                  Tabla de rotación vigente en {cityConfig.shortName} (
                  {cityConfig.decreeValidity}):
                </p>
                <div className="grid grid-cols-5 gap-1.5 text-center">
                  {([1, 2, 3, 4, 5] as const).map((dow) => {
                    const digits = cityConfig.carsRule.weekdayDigits?.[dow] ?? [];
                    const matchesPlate =
                      activePlateDigit !== null && digits.includes(activePlateDigit);
                    return (
                      <div
                        key={dow}
                        className={`rounded-xl p-2 border text-xs ${
                          matchesPlate
                            ? 'bg-rose-500/15 border-rose-500/35 text-rose-900 dark:text-rose-100'
                            : 'liquid-glass-tile border-transparent text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        <span className="block text-[10px] font-semibold opacity-75">
                          {WEEKDAY_NAMES_MAP[dow].slice(0, 3)}
                        </span>
                        <span className="block font-extrabold tabular-nums mt-0.5">
                          {digits.join(' - ')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Interactive Monthly Calendar */}
          <section
            data-testid="pico-monthly-calendar"
            className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Calendario mensual · {monthlyCalendar.monthLabel}
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Toca cualquier día para consultar horario, festivos, fuente y vigencia
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="pico-cal-prev"
                  onClick={() => handleShiftMonth(-1)}
                  aria-label="Mes anterior"
                  className="w-9 h-9 rounded-full liquid-glass-chip flex items-center justify-center text-slate-800 dark:text-white"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleJumpToToday}
                  className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-white"
                >
                  Hoy
                </button>
                <button
                  type="button"
                  data-testid="pico-cal-next"
                  onClick={() => handleShiftMonth(1)}
                  aria-label="Mes siguiente"
                  className="w-9 h-9 rounded-full liquid-glass-chip flex items-center justify-center text-slate-800 dark:text-white"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Monthly counters */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
              <div className="rounded-xl bg-rose-500/12 border border-rose-500/25 px-3 py-2">
                <span className="block text-[10px] font-semibold text-rose-800 dark:text-rose-200">
                  Con Pico y Placa
                </span>
                <strong className="text-base font-extrabold text-rose-900 dark:text-rose-100">
                  {monthlyCalendar.restrictedDaysCount} días
                </strong>
              </div>
              <div className="rounded-xl bg-amber-500/12 border border-amber-500/25 px-3 py-2">
                <span className="block text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                  Pico y Placa Regional
                </span>
                <strong className="text-base font-extrabold text-amber-900 dark:text-amber-100">
                  {monthlyCalendar.regionalDaysCount} días
                </strong>
              </div>
              <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/25 px-3 py-2">
                <span className="block text-[10px] font-semibold text-emerald-800 dark:text-emerald-200">
                  Circulas libre
                </span>
                <strong className="text-base font-extrabold text-emerald-900 dark:text-emerald-100">
                  {monthlyCalendar.freeDaysCount} días
                </strong>
              </div>
              <div className="rounded-xl liquid-glass-tile px-3 py-2">
                <span className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                  Festivos del mes
                </span>
                <strong className="text-base font-extrabold text-slate-900 dark:text-white">
                  {monthlyCalendar.holidayDaysCount}
                </strong>
              </div>
            </div>

            {/* 7-column Mon–Sun Calendar Grid */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAY_HEADERS.map((h) => (
                  <div
                    key={h}
                    className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 py-1"
                  >
                    {h}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthlyCalendar.cells.map((cell) => {
                  const isSelected = cell.dateIso === selectedDateIso;
                  const ev = cell.evaluation;
                  const cellToneClass =
                    ev.tone === 'red'
                      ? 'bg-rose-500/18 border-rose-500/35 text-rose-950 dark:text-rose-100'
                      : ev.tone === 'yellow'
                        ? 'bg-amber-500/18 border-amber-500/35 text-amber-950 dark:text-amber-100'
                        : 'bg-emerald-500/14 border-emerald-500/25 text-emerald-950 dark:text-emerald-100';

                  return (
                    <button
                      key={cell.dateIso}
                      type="button"
                      data-testid={`pico-cal-day-${cell.dateIso}`}
                      onClick={() => setSelectedDateIso(cell.dateIso)}
                      aria-label={`${formatFullDateEs(cell.dateIso)}: ${ev.statusLabel}`}
                      aria-pressed={isSelected}
                      className={`min-h-[44px] sm:min-h-[50px] rounded-xl border p-1 flex flex-col items-center justify-center transition-all relative ${cellToneClass} ${
                        !cell.isCurrentMonth ? 'opacity-40' : ''
                      } ${
                        isSelected
                          ? 'ring-2 ring-sky-500 dark:ring-sky-400 scale-[1.02] z-10'
                          : 'hover:brightness-105'
                      }`}
                    >
                      <span
                        className={`text-xs font-extrabold tabular-nums leading-none ${
                          cell.isToday ? 'underline decoration-2 underline-offset-2' : ''
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                      <span className="text-[9px] font-bold leading-tight mt-0.5 truncate max-w-full">
                        {ev.isRegionalDay && ev.isRestrictedDay
                          ? 'Reg.'
                          : ev.holiday
                            ? 'Fest.'
                            : ev.isRestrictedDay
                              ? 'P&P'
                              : 'Libre'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Calendar Date Detail Box */}
            <div
              data-testid="pico-cal-selected-detail"
              className="rounded-2xl liquid-glass-tile p-3.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {formatFullDateEs(selectedDayEval.dateIso)}
                    {selectedDayEval.holiday ? ` · ${selectedDayEval.holiday.name}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Horario: <strong>{selectedDayEval.scheduleLabel}</strong>
                  </p>
                </div>
                <TrafficLightStatus
                  tone={selectedDayEval.tone}
                  label={selectedDayEval.statusLabel}
                  compact
                />
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                {selectedDayEval.detail}
              </p>
              <div className="pt-2 border-t border-slate-900/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                <span>
                  Fuente:{' '}
                  <a
                    href={selectedDayEval.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-700 dark:text-sky-300 font-semibold hover:underline"
                  >
                    {selectedDayEval.sourceName}
                  </a>
                </span>
                <span>
                  Vigencia: {selectedDayEval.decreeValidity} · Act. {selectedDayEval.lastUpdated}
                </span>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 2: PICO Y PLACA REGIONAL Y RESTRICCIONES EN FESTIVOS          */}
      {/* ===================================================================== */}
      {subTab === 'regional_festivos' && (
        <div className="space-y-4">
          {/* Regional Card */}
          <section
            data-testid="pico-regional-section"
            className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  Pico y Placa Regional · Puentes festivos
                </p>
                <h4 className="text-base font-extrabold text-slate-900 dark:text-white font-display mt-0.5">
                  {cityConfig.regionalRule.title}
                </h4>
              </div>
              <TrafficLightStatus
                tone={cityConfig.regionalRule.applies ? 'yellow' : 'green'}
                label={
                  cityConfig.regionalRule.applies
                    ? 'Obligatorio en puentes'
                    : 'Sin Regional de ingreso'
                }
                compact
              />
            </div>

            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {cityConfig.regionalRule.summary}
            </p>

            {/* Personalized parity windows when Regional applies (Bogotá) */}
            {cityConfig.regionalRule.applies &&
              cityConfig.regionalRule.evenWindow &&
              cityConfig.regionalRule.oddWindow && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div
                      className={`rounded-2xl p-3.5 border ${
                        activeVehicle.profile.vehicle.type === 'carro' &&
                        activePlateIsEven === true
                          ? 'bg-emerald-500/15 border-emerald-500/35'
                          : 'liquid-glass-tile border-transparent'
                      }`}
                    >
                      <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Franja 1 · Placas PARES (0, 2, 4, 6, 8)
                      </p>
                      <p className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                        {cityConfig.regionalRule.evenWindow.label}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                        {activeVehicle.profile.vehicle.type === 'moto'
                          ? 'Tu motocicleta está exenta en esta franja.'
                          : activePlateIsEven
                            ? `Tu placa (${activeVehicle.plate}) INGRESA en esta franja.`
                            : `Tu placa (${activeVehicle.plate}) tiene RESTRICCIÓN de ingreso aquí.`}
                      </p>
                    </div>

                    <div
                      className={`rounded-2xl p-3.5 border ${
                        activeVehicle.profile.vehicle.type === 'carro' &&
                        activePlateIsEven === false
                          ? 'bg-emerald-500/15 border-emerald-500/35'
                          : 'liquid-glass-tile border-transparent'
                      }`}
                    >
                      <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Franja 2 · Placas IMPARES (1, 3, 5, 7, 9)
                      </p>
                      <p className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                        {cityConfig.regionalRule.oddWindow.label}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                        {activeVehicle.profile.vehicle.type === 'moto'
                          ? 'Tu motocicleta está exenta en esta franja.'
                          : activePlateIsEven === false
                            ? `Tu placa (${activeVehicle.plate}) INGRESA en esta franja.`
                            : `Tu placa (${activeVehicle.plate}) tiene RESTRICCIÓN de ingreso aquí.`}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-amber-500/12 border border-amber-500/25 px-3 py-2 text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      <strong>Atención:</strong> el Pico y Placa Solidario{' '}
                      <strong>NO aplica</strong> como excepción para el Pico y Placa Regional.
                      Motocicletas están exentas.
                    </span>
                  </div>
                </div>
              )}

            {/* Corridors list */}
            {cityConfig.regionalRule.corridors.length > 0 && (
              <div className="space-y-2">
                <h5 className="text-xs font-bold text-slate-900 dark:text-white">
                  Corredores monitoreados ({cityConfig.regionalRule.corridors.length})
                </h5>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {cityConfig.regionalRule.corridors.map((corridor) => (
                    <li
                      key={corridor}
                      className="rounded-xl liquid-glass-tile px-3 py-2 text-xs text-slate-800 dark:text-slate-100 flex items-start gap-2"
                    >
                      <Route className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                      <span>{corridor}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="pt-2.5 border-t border-slate-900/10 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
              <p>
                <strong>Fuente:</strong>{' '}
                <a
                  href={cityConfig.regionalRule.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-700 dark:text-sky-300 hover:underline inline-flex items-center gap-1"
                >
                  {cityConfig.regionalRule.sourceName}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </p>
              <p>
                <strong>Vigencia:</strong> {cityConfig.regionalRule.validity} ·{' '}
                <strong>Actualizado:</strong> {cityConfig.regionalRule.lastUpdated}
              </p>
            </div>
          </section>

          {/* Special Holiday Restrictions & Upcoming Colombian Holidays */}
          <section
            data-testid="pico-holidays-section"
            className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3.5"
          >
            <div>
              <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-display">
                Restricciones especiales durante festivos en {cityConfig.name}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                {cityConfig.holidayPolicy.summary}
              </p>
            </div>

            {cityConfig.holidayPolicy.specialMeasures.length > 0 && (
              <ul className="space-y-1.5">
                {cityConfig.holidayPolicy.specialMeasures.map((measure, idx) => (
                  <li
                    key={idx}
                    className="rounded-xl liquid-glass-tile px-3 py-2 text-xs text-slate-800 dark:text-slate-100 flex items-start gap-2"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                    <span>{measure}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-2 pt-1">
              <h5 className="text-xs font-bold text-slate-900 dark:text-white">
                Próximos festivos oficiales en Colombia (Ley 51 de 1983 · Ley Emiliani)
              </h5>
              <ul className="divide-y divide-slate-900/8 dark:divide-white/10">
                {upcomingHolidays.map((hol) => {
                  const parsed = parseLocalDateOnly(hol.dateIso);
                  const holEval = parsed
                    ? evaluatePicoYPlacaForDate({
                        plate: activeVehicle.plate,
                        vehicleType: activeVehicle.profile.vehicle.type,
                        powertrain,
                        cityCode: selectedCity,
                        date: parsed,
                      })
                    : null;

                  return (
                    <li
                      key={hol.dateIso}
                      className="py-2.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {hol.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatFullDateEs(hol.dateIso)}
                          {hol.isPuenteMonday ? ' · Lunes de puente festivo' : ''}
                        </p>
                        {holEval?.regionalWindowLabel && (
                          <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 mt-0.5">
                            {holEval.regionalWindowLabel}
                          </p>
                        )}
                      </div>
                      {holEval && (
                        <TrafficLightStatus
                          tone={holEval.tone}
                          label={holEval.statusLabel}
                          compact
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 3: ELÉCTRICOS, HÍBRIDOS Y PICO Y PLACA SOLIDARIO              */}
      {/* ===================================================================== */}
      {subTab === 'excepciones_solidario' && (
        <div className="space-y-4">
          {/* EV & Hybrid Local Exemptions */}
          <section
            data-testid="pico-ev-hybrid-section"
            className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Movilidad limpia · Normativa local en {cityConfig.name}
                </p>
                <h4 className="text-base font-extrabold text-slate-900 dark:text-white font-display mt-0.5">
                  Excepciones para vehículos eléctricos e híbridos
                </h4>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full liquid-glass-chip text-slate-800 dark:text-slate-100">
                Actual: {POWERTRAIN_LABELS[powertrain]}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Electric */}
              <div className="rounded-2xl liquid-glass-tile p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    100% Eléctricos
                  </span>
                  <TrafficLightStatus
                    tone={cityConfig.evHybridExceptions.electricExempt ? 'green' : 'yellow'}
                    label={
                      cityConfig.evHybridExceptions.electricExempt ? 'Exento' : 'Verificar'
                    }
                    compact
                  />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {cityConfig.evHybridExceptions.electricDetail}
                </p>
                {cityConfig.evHybridExceptions.electricRequiresRegistration && (
                  <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                    Requiere verificar inscripción en el registro local de exceptuados.
                  </p>
                )}
              </div>

              {/* Hybrid */}
              <div className="rounded-2xl liquid-glass-tile p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <Leaf className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    Híbridos (HEV / PHEV)
                  </span>
                  <TrafficLightStatus
                    tone={
                      cityConfig.evHybridExceptions.hybridStatus === 'exempt_registered'
                        ? 'green'
                        : cityConfig.evHybridExceptions.hybridStatus === 'verify_local_decree'
                          ? 'yellow'
                          : 'red'
                    }
                    label={
                      cityConfig.evHybridExceptions.hybridStatus === 'exempt_registered'
                        ? 'Exento inscrito'
                        : cityConfig.evHybridExceptions.hybridStatus === 'verify_local_decree'
                          ? 'Verificar decreto'
                          : 'No exento'
                    }
                    compact
                  />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {cityConfig.evHybridExceptions.hybridDetail}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-900/10 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300">
              <div>
                <p>
                  <strong>Base normativa:</strong> {cityConfig.evHybridExceptions.legalBasis}
                </p>
                <p>
                  <strong>Vigencia:</strong> {cityConfig.decreeValidity} ·{' '}
                  <strong>Actualizado:</strong> {cityConfig.lastUpdated}
                </p>
              </div>
              <a
                href={cityConfig.evHybridExceptions.registrationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3.5 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                Registro de exceptuados <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </section>

          {/* Pico y Placa Solidario / Tasa por Congestión */}
          <section
            data-testid="pico-solidario-section"
            className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Permiso de circulación voluntaria
                </p>
                <h4 className="text-base font-extrabold text-slate-900 dark:text-white font-display mt-0.5">
                  {cityConfig.solidario.programName}
                </h4>
              </div>
              <TrafficLightStatus
                tone={cityConfig.solidario.available ? 'green' : 'yellow'}
                label={cityConfig.solidario.available ? 'Disponible' : 'No disponible'}
                compact
              />
            </div>

            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {cityConfig.solidario.summary}
            </p>

            {cityConfig.solidario.modalities.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {cityConfig.solidario.modalities.map((mod) => (
                  <div
                    key={mod}
                    className="rounded-xl liquid-glass-tile px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    <span>{mod}</span>
                  </div>
                ))}
              </div>
            )}

            {cityConfig.solidario.requirements.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Requisitos oficiales
                </p>
                <ul className="space-y-1">
                  {cityConfig.solidario.requirements.map((req, idx) => (
                    <li
                      key={idx}
                      className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{req}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {cityConfig.solidario.regionalExcludedNote && (
              <div className="rounded-xl bg-amber-500/12 border border-amber-500/25 px-3 py-2 text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{cityConfig.solidario.regionalExcludedNote}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-900/10 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300">
              <span>
                Fuente: <strong>{cityConfig.authorityName}</strong> · Actualizado:{' '}
                {cityConfig.lastUpdated}
              </span>
              <a
                href={cityConfig.solidario.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3.5 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                Portal oficial {cityConfig.solidario.available ? 'de trámite' : 'de movilidad'}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 4: MULTI-VEHÍCULO, CONSULTA RÁPIDA, ALERTAS Y AVISOS OFICIALES */}
      {/* ===================================================================== */}
      {subTab === 'multi_alertas' && (
        <div className="space-y-4">
          {/* Multi-vehicle Garage Comparison */}
          <section
            data-testid="pico-multi-vehicle-list"
            className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-display">
                  Consulta múltiple · Todos tus vehículos ({allVehicles.length})
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Compara hoy, mañana y el próximo puente festivo para todo tu garaje
                </p>
              </div>
              <button
                type="button"
                data-testid="pico-multi-city-toggle"
                onClick={() => setMultiUseSelectedCity((prev) => !prev)}
                className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100"
              >
                {multiUseSelectedCity
                  ? `Mostrando todos en ${cityConfig.shortName}`
                  : `Evaluar todos en ${cityConfig.shortName}`}
              </button>
            </div>

            <div className="space-y-2.5">
              {multiVehicleRows.map((row) => {
                const isActive = row.vehicleId === activeVehicle.id;
                return (
                  <article
                    key={row.vehicleId}
                    data-testid={`pico-multi-row-${row.plate}`}
                    className={`rounded-2xl p-3.5 space-y-2.5 ${
                      isActive
                        ? 'liquid-glass-tile-active ring-1 ring-sky-500/35'
                        : 'liquid-glass-tile'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ColombianPlateBadge plate={row.plate} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {row.headline}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                            {row.today.cityName} · {POWERTRAIN_LABELS[row.powertrain]} ·{' '}
                            {row.today.digitPositionLabel}: {row.today.relevantDigit ?? '—'}
                          </p>
                        </div>
                      </div>
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onSelectVehicle(row.vehicleId)}
                          className="min-h-[32px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-sky-700 dark:text-sky-300"
                        >
                          Ver detalle
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <div className="rounded-xl bg-white/40 dark:bg-white/5 p-2.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Hoy
                        </span>
                        <TrafficLightStatus
                          tone={row.today.tone}
                          label={row.today.statusLabel}
                          compact
                        />
                      </div>
                      <div className="rounded-xl bg-white/40 dark:bg-white/5 p-2.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Mañana
                        </span>
                        <TrafficLightStatus
                          tone={row.tomorrow.tone}
                          label={row.tomorrow.statusLabel}
                          compact
                        />
                      </div>
                      {row.nextRegionalHoliday && (
                        <div className="rounded-xl bg-white/40 dark:bg-white/5 p-2.5 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                            Próx. puente
                          </span>
                          <TrafficLightStatus
                            tone={row.nextRegionalHoliday.tone}
                            label={row.nextRegionalHoliday.statusLabel}
                            compact
                          />
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Quick One-Off Plate Lookup */}
          <section
            data-testid="pico-quick-plate-form"
            className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3"
          >
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                Consulta rápida de otra placa en {cityConfig.shortName}
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Verifica cualquier carro o moto sin guardarlo en tu garaje
              </p>
            </div>

            <form onSubmit={handleQuickPlateSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                data-testid="pico-quick-plate-input"
                maxLength={7}
                value={quickPlateInput}
                onChange={(e) => {
                  setQuickPlateInput(
                    e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                  );
                  setQuickError(null);
                }}
                placeholder="Placa (ej. ABC123)"
                aria-label="Placa para consulta rápida"
                className="h-10 px-3 rounded-xl liquid-glass-input text-sm font-mono font-bold uppercase text-slate-900 dark:text-white outline-none"
              />
              <select
                value={quickVehicleType}
                onChange={(e) =>
                  setQuickVehicleType(e.target.value === 'moto' ? 'moto' : 'carro')
                }
                aria-label="Tipo de vehículo para consulta rápida"
                className="h-10 px-2.5 rounded-xl liquid-glass-input text-xs font-semibold text-slate-900 dark:text-white outline-none"
              >
                <option value="carro">Carro particular</option>
                <option value="moto">Motocicleta</option>
              </select>
              <select
                value={quickPowertrain}
                onChange={(e) => setQuickPowertrain(e.target.value as VehiclePowertrain)}
                aria-label="Tecnología para consulta rápida"
                className="h-10 px-2.5 rounded-xl liquid-glass-input text-xs font-semibold text-slate-900 dark:text-white outline-none"
              >
                <option value="combustion">Combustión</option>
                <option value="hibrido">Híbrido</option>
                <option value="electrico">Eléctrico</option>
              </select>
              <button
                type="submit"
                data-testid="pico-quick-plate-submit"
                className="h-10 px-4 rounded-xl liquid-glass-blue text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" /> Consultar
              </button>
            </form>

            {quickError && (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {quickError}
              </p>
            )}

            {quickResult && (
              <div
                data-testid="pico-quick-plate-result"
                className="rounded-2xl liquid-glass-tile p-3.5 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ColombianPlateBadge plate={quickResult.plate} size="xs" />
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      {quickResult.headline}
                    </span>
                  </div>
                  <TrafficLightStatus
                    tone={quickResult.tone}
                    label={quickResult.statusLabel}
                    compact
                  />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {quickResult.detail}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Fuente: {quickResult.sourceName} · Vigencia: {quickResult.decreeValidity} · Act.{' '}
                  {quickResult.lastUpdated}
                </p>
              </div>
            )}
          </section>

          {/* Pre-Restriction Alert Settings */}
          <section
            data-testid="pico-alert-settings"
            className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                    Alertas antes de iniciar una restricción
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Recibe avisos previos para evitar comparendos por horario
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={alertSettings.enabled}
                data-testid="pico-alert-toggle"
                onClick={() =>
                  updateAlertSettings((prev) => ({ ...prev, enabled: !prev.enabled }))
                }
                className={`min-h-[34px] px-3.5 rounded-full text-xs font-bold transition-all ${
                  alertSettings.enabled
                    ? 'liquid-glass-blue text-white'
                    : 'liquid-glass-chip text-slate-700 dark:text-slate-300'
                }`}
              >
                {alertSettings.enabled ? 'Activas' : 'Pausadas'}
              </button>
            </div>

            <div className="space-y-2">
              <span className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Anticipación de alerta previa
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {LEAD_TIME_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`pico-lead-${opt.value}`}
                    aria-pressed={alertSettings.leadMinutes === opt.value}
                    onClick={() =>
                      updateAlertSettings((prev) => ({ ...prev, leadMinutes: opt.value }))
                    }
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-all ${
                      alertSettings.leadMinutes === opt.value
                        ? 'liquid-glass-blue text-white'
                        : 'liquid-glass-tile text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                role="switch"
                aria-checked={alertSettings.notifyNightBefore}
                onClick={() =>
                  updateAlertSettings((prev) => ({
                    ...prev,
                    notifyNightBefore: !prev.notifyNightBefore,
                  }))
                }
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 ${
                  alertSettings.notifyNightBefore
                    ? 'liquid-glass-tile-active text-slate-900 dark:text-white'
                    : 'liquid-glass-chip text-slate-600 dark:text-slate-300'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                Aviso noche anterior (7:00 p.m.)
              </button>

              <button
                type="button"
                onClick={handleRequestBrowserNotifications}
                className="min-h-[36px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5"
              >
                <Bell className="w-3.5 h-3.5" />
                {alertSettings.browserNotificationsEnabled
                  ? 'Notificaciones del navegador activas'
                  : 'Activar notificaciones del navegador'}
              </button>
            </div>

            {browserNotifNote && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300">{browserNotifNote}</p>
            )}
          </section>

          {/* Official Regulatory Changes & Notices */}
          <section
            data-testid="pico-official-notices"
            className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-amber-500 shrink-0" />
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                    Notificaciones sobre cambios oficiales
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Decretos vigentes y avisos de rotación de Secretarías de Movilidad
                    {noticesLastSyncIso
                      ? ` · Sincronizado ${new Date(noticesLastSyncIso).toLocaleTimeString('es-CO', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setNoticesFilterCityOnly((prev) => !prev)}
                  className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                >
                  {noticesFilterCityOnly ? `Solo ${cityConfig.shortName}` : 'Todas las ciudades'}
                </button>
                <button
                  type="button"
                  onClick={() => void fetchOfficialDirectory()}
                  disabled={noticesLoading}
                  aria-label="Actualizar avisos oficiales"
                  className="w-9 h-9 rounded-full liquid-glass-chip flex items-center justify-center text-slate-800 dark:text-white disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${noticesLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {filteredNotices.length === 0 ? (
              <div className="rounded-2xl liquid-glass-tile p-3.5 text-xs text-slate-600 dark:text-slate-300">
                No hay cambios extraordinarios cargados para {cityConfig.name}. Consulta directamente{' '}
                <a
                  href={cityConfig.officialNewsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-700 dark:text-sky-300 font-semibold hover:underline"
                >
                  el portal oficial de {cityConfig.authorityName}
                </a>
                .
              </div>
            ) : (
              <ul className="space-y-2.5">
                {filteredNotices.map((notice) => {
                  const isRead = alertSettings.acknowledgedNoticeIds.includes(notice.id);
                  return (
                    <li
                      key={notice.id}
                      className="rounded-2xl liquid-glass-tile p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {!isRead && (
                              <span
                                aria-label="Aviso nuevo"
                                className="w-2 h-2 rounded-full bg-sky-500 shrink-0"
                              />
                            )}
                            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                              {getPicoCityConfig(notice.cityCode).shortName} · {notice.decreeRef}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white mt-0.5">
                            {notice.title}
                          </p>
                        </div>
                        {!isRead && (
                          <button
                            type="button"
                            onClick={() => handleAcknowledgeNotice(notice.id)}
                            className="min-h-[30px] px-2.5 rounded-full liquid-glass-chip text-[10px] font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
                          >
                            Marcar leído
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {notice.summary}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-900/8 dark:border-white/10">
                        <span>
                          Vigencia: {notice.effectiveFrom} · Actualizado: {notice.publishedDate}
                        </span>
                        <a
                          href={notice.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-700 dark:text-sky-300 font-semibold inline-flex items-center gap-1 hover:underline"
                        >
                          {notice.sourceName} <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
