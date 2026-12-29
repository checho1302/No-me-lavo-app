import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFirebaseAuth } from '../contexts/FirebaseAuthContext';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Map as MapIcon,
  MapPin,
  Phone,
  Plus,
  ShieldAlert,
  Truck,
  Wrench,
  XCircle,
} from 'lucide-react';
import { TroppaSheetShell } from './garage/TroppaSheetShell';
import {
  AUTOMOTIVE_CATEGORIES,
  INSURER_ROADSIDE_LINES_CO,
  OFFICIAL_EMERGENCY_NUMBERS_CO,
  ROAD_EMERGENCY_GUIDES_CO,
  type SpecificAutomotiveCategoryId,
} from '../utils/automotiveServicesLogic';
import {
  PERITAJE_PLANS_CATALOG,
  cancelTrackedAppointment,
  confirmTrackedAppointment,
  createTrackedAppointment,
  getTrackedServiceStatusMeta,
  getVehicleRtmState,
  loadRtmPeritajeStore,
  saveRtmPeritajeStore,
  updateVehicleRtmState,
  type PeritajePlanTier,
  type PeritajeVehicleClass,
  type RtmPeritajeStoreState,
  type TrackedServiceKind,
} from '../utils/rtmPeritajeLogic';
import { getTodayIsoDate } from '../utils/vehicleLogic';
import type { ColombianCityCode } from '../utils/garageLogic';

export type AutomotiveServicesTab = 'talleres' | 'gruas' | 'citas';

interface AutomotiveServicesSheetProps {
  open: boolean;
  initialTab: AutomotiveServicesTab;
  initialCategory?: SpecificAutomotiveCategoryId;
  initialAppointmentKind?: TrackedServiceKind;
  onClose: () => void;
  activePlate: string | null;
  activeVehicleType: 'carro' | 'moto';
  cityCode: ColombianCityCode;
  cityName: string;
  coords: { latitude: number; longitude: number };
  onOpenMap: () => void;
  onOpenSos: () => void;
}

export const AutomotiveServicesSheet: React.FC<AutomotiveServicesSheetProps> = ({
  open,
  initialTab,
  initialCategory,
  initialAppointmentKind,
  onClose,
  activePlate,
  activeVehicleType,
  cityCode,
  cityName,
  coords,
  onOpenMap,
  onOpenSos,
}) => {
  const { user: firebaseUser, cloudData, cloudSyncRevision, syncRtmStore } = useFirebaseAuth();
  const [tab, setTab] = useState<AutomotiveServicesTab>(initialTab);
  const [selectedCategory, setSelectedCategory] = useState<SpecificAutomotiveCategoryId>(
    initialCategory ?? 'taller_mecanico'
  );
  const [rtmStore, setRtmStore] = useState<RtmPeritajeStoreState>(() =>
    firebaseUser && cloudData?.rtmStore ? cloudData.rtmStore : loadRtmPeritajeStore()
  );
  const hydratedRtmUidRef = useRef<string | null>(
    firebaseUser && cloudData?.uid === firebaseUser.uid ? cloudData.uid : null
  );
  const lastRtmRevRef = useRef<number>(cloudSyncRevision);

  useEffect(() => {
    if (!firebaseUser) {
      if (hydratedRtmUidRef.current !== null) {
        hydratedRtmUidRef.current = null;
        lastRtmRevRef.current = 0;
        setRtmStore(loadRtmPeritajeStore());
      }
      return;
    }
    if (cloudData && cloudData.uid === firebaseUser.uid) {
      const isInitial = hydratedRtmUidRef.current !== cloudData.uid;
      const isRemoteRev = !isInitial && lastRtmRevRef.current !== cloudSyncRevision;
      if (isInitial || isRemoteRev) {
        hydratedRtmUidRef.current = cloudData.uid;
        lastRtmRevRef.current = cloudSyncRevision;
        if (Object.keys(cloudData.rtmStore.byPlate).length > 0 || isRemoteRev) {
          setRtmStore(cloudData.rtmStore);
        }
      }
    }
  }, [firebaseUser, cloudData, cloudSyncRevision]);

  const persistRtmStore = (next: RtmPeritajeStoreState) => {
    setRtmStore(next);
    if (firebaseUser) {
      syncRtmStore(next);
    } else {
      saveRtmPeritajeStore(next);
    }
  };

  // Appointment creation form
  const [apptKind, setApptKind] = useState<TrackedServiceKind>(
    initialAppointmentKind ?? 'rtm_cda'
  );
  const [apptCenterName, setApptCenterName] = useState('');
  const [apptDate, setApptDate] = useState(() => getTodayIsoDate());
  const [apptTime, setApptTime] = useState('09:00');
  const [apptPlan, setApptPlan] = useState<PeritajePlanTier>('completo');
  const [apptNotes, setApptNotes] = useState('');
  const [apptFeedback, setApptFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      if (initialCategory) {
        setSelectedCategory(initialCategory);
      }
      if (initialAppointmentKind) {
        setApptKind(initialAppointmentKind);
      }
      setApptFeedback(null);
    }
  }, [open, initialTab, initialCategory, initialAppointmentKind]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const effectivePlate = activePlate || 'SINPLACA';
  const vehicleRtmState = useMemo(
    () => getVehicleRtmState(rtmStore, effectivePlate),
    [rtmStore, effectivePlate]
  );

  if (!open) return null;

  const activeCategoryMeta =
    AUTOMOTIVE_CATEGORIES.find((c) => c.id === selectedCategory) ?? AUTOMOTIVE_CATEGORIES[0];

  const googleMapsSearchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${activeCategoryMeta.googleTextQueryEs} cerca de ${cityName}`
  )}&query_place_id=&center=${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}`;

  const wazeSearchUrl = `https://waze.com/ul?q=${encodeURIComponent(
    `${activeCategoryMeta.label} ${cityName}`
  )}&ll=${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}`;

  const handleCreateAppointment = (e: React.FormEvent) => {
    e.preventDefault();
    const providerName = apptCenterName.trim();
    if (!providerName || !apptDate) {
      setApptFeedback('Ingresa el nombre del CDA o centro de peritaje y la fecha.');
      return;
    }

    const vehicleClass: PeritajeVehicleClass = activeVehicleType === 'moto' ? 'moto' : 'carro';
    const created = createTrackedAppointment({
      kind: apptKind,
      plate: effectivePlate,
      providerId: `center_${Date.now().toString(36)}`,
      providerName,
      cityCode,
      vehicleClass,
      planTier: apptKind === 'peritaje' ? apptPlan : undefined,
      scheduledDate: apptDate,
      scheduledTime: apptTime || '09:00',
      notes: apptNotes.trim(),
    });

    const next = updateVehicleRtmState(rtmStore, effectivePlate, {
      ...vehicleRtmState,
      appointments: [created, ...vehicleRtmState.appointments],
    });
    persistRtmStore(next);
    setApptCenterName('');
    setApptNotes('');
    setApptFeedback('Cita registrada para seguimiento en tu cuenta.');
  };

  const handleConfirmAppointment = (apptId: string) => {
    const next = updateVehicleRtmState(rtmStore, effectivePlate, {
      ...vehicleRtmState,
      appointments: vehicleRtmState.appointments.map((a) =>
        a.id === apptId ? confirmTrackedAppointment(a, a.confirmationCode || 'CONFIRMADA') : a
      ),
    });
    persistRtmStore(next);
  };

  const handleCancelAppointment = (apptId: string) => {
    const next = updateVehicleRtmState(rtmStore, effectivePlate, {
      ...vehicleRtmState,
      appointments: vehicleRtmState.appointments.map((a) =>
        a.id === apptId ? cancelTrackedAppointment(a, 'Cancelada por el usuario') : a
      ),
    });
    persistRtmStore(next);
  };

  const servicesTopBar = (
    <div
      role="tablist"
      aria-label="Servicios automotrices"
      className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#F3F4F6] dark:bg-[#15181E] border border-transparent dark:border-white/[0.06]"
    >
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'talleres'}
        onClick={() => setTab('talleres')}
        className={`min-h-[38px] px-2.5 rounded-full text-[12.5px] inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
          tab === 'talleres'
            ? 'bg-white dark:bg-[#2E323D] text-[#222222] dark:text-white font-medium shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
            : 'text-[#9A9FA6] dark:text-[#9CA3AF] hover:text-[#4B5563] dark:hover:text-white font-normal'
        }`}
      >
        <Wrench className="w-3.5 h-3.5 shrink-0" />
        Talleres
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'gruas'}
        onClick={() => setTab('gruas')}
        className={`min-h-[38px] px-2.5 rounded-full text-[12.5px] inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
          tab === 'gruas'
            ? 'bg-white dark:bg-[#2E323D] text-[#222222] dark:text-white font-medium shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
            : 'text-[#9A9FA6] dark:text-[#9CA3AF] hover:text-[#4B5563] dark:hover:text-white font-normal'
        }`}
      >
        <Truck className="w-3.5 h-3.5 shrink-0" />
        Grúas y SOS
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'citas'}
        onClick={() => setTab('citas')}
        className={`min-h-[38px] px-2.5 rounded-full text-[12.5px] inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
          tab === 'citas'
            ? 'bg-white dark:bg-[#2E323D] text-[#222222] dark:text-white font-medium shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
            : 'text-[#9A9FA6] dark:text-[#9CA3AF] hover:text-[#4B5563] dark:hover:text-white font-normal'
        }`}
      >
        <Calendar className="w-3.5 h-3.5 shrink-0" />
        Mis citas
      </button>
    </div>
  );

  return (
    <TroppaSheetShell
      open={open}
      onClose={onClose}
      title="SERVICIOS A TU MEDIDA"
      titleId="automotive-services-title"
      closeLabel="Cerrar servicios automotrices"
      testId="automotive-services-sheet"
      maxWidth="lg"
      topBar={servicesTopBar}
    >
      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto safe-scroll-y px-3.5 sm:px-4 py-3.5 sm:py-4 space-y-4">
          {/* TAB 1: TALLERES Y SERVICIOS */}
          {tab === 'talleres' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-slate-50 dark:bg-[#17202E] border border-slate-200 dark:border-white/[0.06] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold">{activeCategoryMeta.label}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {activeCategoryMeta.description}
                    </p>
                  </div>
                  <MapPin className="w-5 h-5 text-emerald-500 shrink-0" />
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  No inventamos establecimientos ni calificaciones. Abre la búsqueda verificada cerca de tu ubicación en {cityName}:
                </p>

                <div className="flex flex-wrap gap-2">
                  <a
                    href={googleMapsSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    Buscar en Google Maps
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={wazeSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-900 dark:text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    Abrir en Waze
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMap();
                    }}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    Ver mapa en vivo
                  </button>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2.5">
                  Categorías de servicios automotrices
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {AUTOMOTIVE_CATEGORIES.map((cat) => {
                    const active = cat.id === selectedCategory;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`min-h-[44px] px-3 py-2.5 rounded-xl text-left text-xs font-semibold border transition-colors ${
                          active
                            ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-700 dark:text-[#34D399]'
                            : 'bg-white dark:bg-[#17202E] border-slate-200 dark:border-white/[0.06] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1D2838]'
                        }`}
                      >
                        <span className="block truncate">{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: GRÚAS Y ASISTENCIA VIAL */}
          {tab === 'gruas' && (
            <div className="space-y-5">
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-bold text-rose-700 dark:text-rose-300">
                      ¿Varada o emergencia en vía ahora?
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Publica una alerta SOS comunitaria con tu ubicación GPS o llama a líneas oficiales.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSos();
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold whitespace-nowrap shrink-0"
                >
                  Activar SOS vial
                </button>
              </div>

              {/* Official Emergency Lines */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">Líneas oficiales en Colombia</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {OFFICIAL_EMERGENCY_NUMBERS_CO.map((item) => (
                    <a
                      key={item.id}
                      href={item.telHref}
                      className="rounded-2xl bg-slate-50 dark:bg-[#17202E] border border-slate-200 dark:border-white/[0.06] p-3.5 flex items-center justify-between gap-3 hover:border-emerald-500/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">{item.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.entity}
                        </p>
                      </div>
                      <span className="min-h-[36px] px-3 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-[#34D399] font-mono text-xs font-extrabold tabular-nums inline-flex items-center gap-1.5 shrink-0">
                        <Phone className="w-3.5 h-3.5" />
                        {item.number}
                      </span>
                    </a>
                  ))}
                </div>
              </div>

              {/* Insurer Roadside Assistance */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">Asistencia y grúa de aseguradoras</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {INSURER_ROADSIDE_LINES_CO.map((line) => (
                    <a
                      key={line.insurer}
                      href={line.telHref}
                      className="rounded-xl bg-slate-50 dark:bg-[#17202E] border border-slate-200 dark:border-white/[0.06] px-3.5 py-3 flex items-center justify-between gap-2 hover:border-emerald-500/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">{line.insurer}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {line.note}
                        </p>
                      </div>
                      <span className="font-mono text-xs font-bold text-emerald-600 dark:text-[#34D399] shrink-0">
                        {line.shortCode}
                      </span>
                    </a>
                  ))}
                </div>
              </div>

              {/* Road Emergency Guides */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">Guías rápidas ante accidentes o averías</h3>
                <div className="space-y-2.5">
                  {ROAD_EMERGENCY_GUIDES_CO.slice(0, 3).map((guide) => (
                    <div
                      key={guide.id}
                      className="rounded-2xl bg-slate-50 dark:bg-[#17202E] border border-slate-200 dark:border-white/[0.06] p-4 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                        <h4 className="text-xs font-bold">{guide.title}</h4>
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {guide.steps.slice(0, 3).map((step, idx) => (
                          <li key={idx}>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {step.title}:
                            </span>{' '}
                            {step.detail}
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: MIS CITAS (CDA / PERITAJE) */}
          {tab === 'citas' && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateAppointment}
                className="rounded-2xl bg-slate-50 dark:bg-[#17202E] border border-slate-200 dark:border-white/[0.06] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">Registrar cita de Tecnomecánica o Peritaje</h3>
                  {activePlate && (
                    <span className="font-mono text-xs font-bold text-amber-600 dark:text-[#FACC15]">
                      {activePlate}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-slate-600 dark:text-slate-300">Tipo de servicio</span>
                    <select
                      value={apptKind}
                      onChange={(e) => setApptKind(e.target.value as TrackedServiceKind)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#111824] border border-slate-200 dark:border-white/10 text-xs"
                    >
                      <option value="rtm_cda">Revisión Tecnomecánica (CDA)</option>
                      <option value="peritaje">Peritaje vehicular</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-slate-600 dark:text-slate-300">Nombre del centro / CDA</span>
                    <input
                      type="text"
                      value={apptCenterName}
                      onChange={(e) => setApptCenterName(e.target.value)}
                      placeholder="Ej. CDA Automas Calle 80"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#111824] border border-slate-200 dark:border-white/10 text-xs"
                    />
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-slate-600 dark:text-slate-300">Fecha</span>
                    <input
                      type="date"
                      value={apptDate}
                      onChange={(e) => setApptDate(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#111824] border border-slate-200 dark:border-white/10 text-xs"
                    />
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-slate-600 dark:text-slate-300">Hora</span>
                    <input
                      type="time"
                      value={apptTime}
                      onChange={(e) => setApptTime(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#111824] border border-slate-200 dark:border-white/10 text-xs"
                    />
                  </label>
                </div>

                {apptKind === 'peritaje' && (
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-slate-600 dark:text-slate-300">Plan de peritaje</span>
                    <select
                      value={apptPlan}
                      onChange={(e) => setApptPlan(e.target.value as PeritajePlanTier)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#111824] border border-slate-200 dark:border-white/10 text-xs"
                    >
                      {PERITAJE_PLANS_CATALOG.map((plan) => (
                        <option key={plan.tier} value={plan.tier}>
                          {plan.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {apptFeedback && (
                  <p className="text-xs font-medium text-emerald-600 dark:text-[#34D399]">
                    {apptFeedback}
                  </p>
                )}

                <button
                  type="submit"
                  className="min-h-[42px] px-4 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Guardar cita
                </button>
              </form>

              {/* Appointments List */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">
                  Citas registradas ({vehicleRtmState.appointments.length})
                </h3>
                {vehicleRtmState.appointments.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                    Aún no tienes citas registradas para seguimiento. Agenda una arriba para recibir recordatorios.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {vehicleRtmState.appointments.map((appt) => {
                      const statusMeta = getTrackedServiceStatusMeta(appt.status);
                      return (
                        <div
                          key={appt.id}
                          className="rounded-2xl bg-slate-50 dark:bg-[#17202E] border border-slate-200 dark:border-white/[0.06] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-bold truncate">{appt.providerName}</span>
                              <span className="text-slate-400">·</span>
                              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {appt.scheduledDate} {appt.scheduledTime}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {appt.kind === 'rtm_cda' ? 'Revisión Tecnomecánica' : 'Peritaje vehicular'} ·{' '}
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {statusMeta.label}
                              </span>
                            </p>
                          </div>

                          {appt.status !== 'cancelada' && appt.status !== 'completada' && (
                            <div className="flex items-center gap-2 shrink-0">
                              {appt.status !== 'confirmada' && (
                                <button
                                  type="button"
                                  onClick={() => handleConfirmAppointment(appt.id)}
                                  className="min-h-[36px] px-3 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-[#34D399] text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Confirmar
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleCancelAppointment(appt.id)}
                                className="min-h-[36px] px-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Cancelar
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
      </div>
    </TroppaSheetShell>
  );
};
