import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFirebaseAuth } from '../../contexts/FirebaseAuthContext';
import {
  AlertTriangle,
  BellRing,
  BookOpen,
  CalendarCheck2,
  Camera,
  CheckCircle2,
  ExternalLink,
  Gavel,
  GraduationCap,
  History,
  Info,
  Landmark,
  MapPin,
  Plus,
  Scale,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  IMPUGNACION_GUIDE,
  OFFICIAL_PAYMENT_PORTALS,
  PEDAGOGICAL_COURSE_GUIDE,
  evaluateFinesAlerts,
  evaluateStatutoryDiscounts,
  getFineStatusMeta,
  getInfractionKindLabel,
  getVehicleFinesState,
  loadFinesStore,
  saveFinesStore,
  summarizeVehicleFines,
  toGarageFinesObligation,
  updateVehicleFinesState,
  type CourseAppointmentStatus,
  type DetailedFineItem,
  type DetailedFineStatus,
  type InfractionKind,
  type PedagogicalCourseAppointment,
  type VehicleFinesModuleState,
} from '../../utils/finesLogic';
import {
  COLOMBIAN_CITIES,
  getCityOption,
  type ColombianCityCode,
  type FinesObligation,
  type GarageVehicleRecord,
} from '../../utils/garageLogic';
import {
  formatCop,
  formatShortDisplayDate,
  generateLocalId,
  getTodayIsoDate,
} from '../../utils/vehicleLogic';
import { ColombianPlateBadge } from './ColombianPlateBadge';
import { TRAFFIC_LIGHT_STYLES, TrafficLightStatus } from './TrafficLightStatus';

type FinesSubTab = 'resumen' | 'cursos' | 'impugnacion' | 'alertas';
type FinesFilter = 'todas' | 'pendientes' | 'fotomultas' | 'comparendos' | 'historial';

interface AuthorityApiItem {
  id: string;
  cityCode: ColombianCityCode | 'nacional';
  name: string;
  shortName: string;
  officialQueryUrl: string;
  officialPaymentUrl: string;
  impugnacionUrl: string;
  coursesInfoUrl: string;
  integrationStatus: 'configured' | 'pending_credentials';
  integrationNote: string;
}

interface CourseProviderApiItem {
  id: string;
  name: string;
  shortName: string;
  authority: string;
  coverage: string;
  modalities: Array<'presencial' | 'virtual'>;
  officialBookingUrl: string;
  integrationStatus: 'configured' | 'pending_credentials';
  integrationNote: string;
}

interface FinesLookupApiResponse {
  ok: boolean;
  status: 'ok' | 'integration_pending' | 'invalid_request' | 'upstream_unavailable';
  simulated: false;
  captchaBypassAttempted: false;
  checkedAt: string;
  queryMode: 'plate' | 'document';
  maskedQueryLabel: string;
  cityAuthority: AuthorityApiItem;
  simitAuthority: AuthorityApiItem;
  message: string;
  fines?: Array<{
    id: string;
    infractionNumber: string;
    date: string;
    authority: string;
    description: string;
    amountCop: number;
    status: 'pendiente' | 'en_acuerdo' | 'pagada';
  }>;
}

interface CourseScheduleApiResponse {
  ok: boolean;
  status: 'integration_pending' | 'invalid_request';
  simulated: false;
  providerName: string | null;
  officialBookingUrl: string | null;
  message: string;
}

interface FinesComparendosModuleProps {
  vehicle: GarageVehicleRecord;
  onSyncVehicleFines: (fines: FinesObligation) => void;
}

const DEFAULT_COURSE_PROVIDERS: CourseProviderApiItem[] = [
  {
    id: 'vus_bogota',
    name: 'Ventanilla Única de Servicios · Secretaría de Movilidad Bogotá',
    shortName: 'VUS Bogotá (Cursos Oficiales)',
    authority: 'Secretaría Distrital de Movilidad de Bogotá',
    coverage: 'Bogotá D.C.',
    modalities: ['presencial'],
    officialBookingUrl:
      'https://www.ventanillamovilidad.com.co/tramites/curso-pedagogico-por-infraccion-a-las-normas-de-transito',
    integrationStatus: 'pending_credentials',
    integrationNote: 'Agendamiento directo en la app pendiente de convenio API.',
  },
  {
    id: 'cia_runt_directory',
    name: 'Red de Centros Integrales de Atención (CIA) Habilitados por RUNT',
    shortName: 'Directorio CIA Habilitados (RUNT)',
    authority: 'Ministerio de Transporte / RUNT',
    coverage: 'Nacional',
    modalities: ['presencial', 'virtual'],
    officialBookingUrl: 'https://www.runt.gov.co/directorio-de-actores',
    integrationStatus: 'pending_credentials',
    integrationNote: 'Agendamiento directo en la app pendiente de convenio API.',
  },
];

export const FinesComparendosModule: React.FC<FinesComparendosModuleProps> = ({
  vehicle,
  onSyncVehicleFines,
}) => {
  const { user: firebaseUser, cloudData, cloudSyncRevision, syncFinesStore, getAuthHeaders } =
    useFirebaseAuth();
  const [subTab, setSubTab] = useState<FinesSubTab>('resumen');
  const [filter, setFilter] = useState<FinesFilter>('todas');
  const [store, setStore] = useState(() =>
    firebaseUser && cloudData?.finesStore ? cloudData.finesStore : loadFinesStore()
  );
  const hydratedFinesUidRef = useRef<string | null>(
    firebaseUser && cloudData?.uid === firebaseUser.uid ? cloudData.uid : null
  );
  const lastFinesRevRef = useRef<number>(cloudSyncRevision);
  const [authorities, setAuthorities] = useState<AuthorityApiItem[]>([]);
  const [courseProviders, setCourseProviders] =
    useState<CourseProviderApiItem[]>(DEFAULT_COURSE_PROVIDERS);

  useEffect(() => {
    if (!firebaseUser) {
      if (hydratedFinesUidRef.current !== null) {
        hydratedFinesUidRef.current = null;
        lastFinesRevRef.current = 0;
        setStore(loadFinesStore());
      }
      return;
    }
    if (cloudData && cloudData.uid === firebaseUser.uid) {
      const isInitial = hydratedFinesUidRef.current !== cloudData.uid;
      const isRemoteRev = !isInitial && lastFinesRevRef.current !== cloudSyncRevision;
      if (isInitial || isRemoteRev) {
        hydratedFinesUidRef.current = cloudData.uid;
        lastFinesRevRef.current = cloudSyncRevision;
        if (Object.keys(cloudData.finesStore.byPlate).length > 0 || isRemoteRev) {
          setStore(cloudData.finesStore);
        }
      }
    }
  }, [firebaseUser, cloudData, cloudSyncRevision]);

  const finesState = useMemo(
    () =>
      getVehicleFinesState(store, vehicle.plate, vehicle.meta.fines, vehicle.meta.city),
    [store, vehicle.plate, vehicle.meta.fines, vehicle.meta.city]
  );

  const persistFinesState = (next: VehicleFinesModuleState) => {
    setStore((prev) => {
      const updated = updateVehicleFinesState(prev, vehicle.plate, next);
      if (firebaseUser) {
        syncFinesStore(updated);
      } else {
        saveFinesStore(updated);
      }
      return updated;
    });
    onSyncVehicleFines(toGarageFinesObligation(next));
  };

  useEffect(() => {
    let active = true;
    fetch('/api/v1/fines/authorities')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (Array.isArray(data.authorities)) setAuthorities(data.authorities);
        if (Array.isArray(data.courseProviders) && data.courseProviders.length > 0) {
          setCourseProviders(data.courseProviders);
        }
      })
      .catch(() => {
        // Fallback silently to default directory
      });
    return () => {
      active = false;
    };
  }, []);

  // --- Official Lookup form ---
  const [queryMode, setQueryMode] = useState<'plate' | 'document'>('plate');
  const [lookupPlate, setLookupPlate] = useState(vehicle.plate);
  const [docType, setDocType] = useState('CC');
  const [docNumber, setDocNumber] = useState('');
  const [lookupCity, setLookupCity] = useState<ColombianCityCode>(vehicle.meta.city);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<FinesLookupApiResponse | null>(null);

  useEffect(() => {
    setLookupPlate(vehicle.plate);
    setLookupCity(vehicle.meta.city);
    setFineCity(vehicle.meta.city);
    setLookupResult(null);
    setScheduleNotice(null);
    setSelectedCourseFineId('');
    setAddFineOpen(false);
    setApptFormOpen(false);
    setFineError(null);
  }, [vehicle.id, vehicle.plate, vehicle.meta.city]);

  // --- Add Verified Fine Form ---
  const [addFineOpen, setAddFineOpen] = useState(false);
  const [fineKind, setFineKind] = useState<InfractionKind>('comparendo');
  const [fineNumber, setFineNumber] = useState('');
  const [fineCode, setFineCode] = useState('');
  const [fineDate, setFineDate] = useState(getTodayIsoDate());
  const [fineNotifDate, setFineNotifDate] = useState('');
  const [fineCity, setFineCity] = useState<ColombianCityCode>(vehicle.meta.city);
  const [fineLocation, setFineLocation] = useState('');
  const [fineDescription, setFineDescription] = useState('');
  const [fineAmount, setFineAmount] = useState('');
  const [fineStatus, setFineStatus] = useState<DetailedFineStatus>('pendiente');
  const [fineError, setFineError] = useState<string | null>(null);

  // --- Course scheduling & manual appointment tracking ---
  const [selectedCourseFineId, setSelectedCourseFineId] = useState<string>('');
  const [scheduleNotice, setScheduleNotice] = useState<{
    providerId: string;
    response: CourseScheduleApiResponse;
  } | null>(null);
  const [apptFormOpen, setApptFormOpen] = useState(false);
  const [apptProviderName, setApptProviderName] = useState('VUS Bogotá (Cursos Oficiales)');
  const [apptModality, setApptModality] = useState<'presencial' | 'virtual'>('presencial');
  const [apptDate, setApptDate] = useState(getTodayIsoDate());
  const [apptTime, setApptTime] = useState('09:00');
  const [apptLocation, setApptLocation] = useState('');
  const [apptRef, setApptRef] = useState('');

  const summary = useMemo(() => summarizeVehicleFines(finesState), [finesState]);
  const alerts = useMemo(() => evaluateFinesAlerts(finesState), [finesState]);

  const activeAuthority = useMemo(() => {
    const cityMatch = authorities.find((a) => a.cityCode === vehicle.meta.city);
    const simit = authorities.find((a) => a.id === 'simit');
    return cityMatch ?? simit ?? null;
  }, [authorities, vehicle.meta.city]);

  const filteredFines = useMemo(() => {
    return finesState.items.filter((item) => {
      if (filter === 'pendientes') return item.status !== 'pagado' && item.status !== 'anulado';
      if (filter === 'fotomultas') return item.kind === 'fotomulta';
      if (filter === 'comparendos') return item.kind === 'comparendo';
      if (filter === 'historial') return item.status === 'pagado' || item.status === 'anulado';
      return true;
    });
  }, [finesState.items, filter]);

  const activeFinesForCourse = useMemo(
    () =>
      finesState.items.filter(
        (f) => f.status !== 'pagado' && f.status !== 'anulado' && f.kind !== 'multa_ejecutoriada'
      ),
    [finesState.items]
  );

  const handleOfficialLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupLoading(true);
    setLookupResult(null);
    try {
      const authHeaders = await getAuthHeaders();
      const resp = await fetch('/api/v1/fines/lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          queryMode,
          plate: lookupPlate,
          documentType: docType,
          documentNumber: queryMode === 'document' ? docNumber : undefined,
          cityCode: lookupCity,
        }),
      });
      const json = (await resp.json()) as FinesLookupApiResponse;
      setLookupResult(json);

      if (json.ok && json.status === 'ok' && Array.isArray(json.fines)) {
        const nowIso = json.checkedAt || new Date().toISOString();
        const mappedItems: DetailedFineItem[] = json.fines.map((item, idx) => ({
          id: item.id || `placapi_fine_${idx}`,
          kind: /foto|camara|electr/i.test(item.description) ? 'fotomulta' : 'comparendo',
          comparendoNumber: item.infractionNumber,
          infractionCode: '',
          infractionDate: item.date || '',
          notificationDate: null,
          cityCode: lookupCity,
          location: '',
          description: item.description,
          authorityName: item.authority || 'SIMIT Nacional',
          originalAmountCop: Math.max(0, Math.round(item.amountCop)),
          pendingAmountCop:
            item.status === 'pagada' ? 0 : Math.max(0, Math.round(item.amountCop)),
          status:
            item.status === 'pagada'
              ? 'pagado'
              : item.status === 'en_acuerdo'
                ? 'acuerdo_pago'
                : 'pendiente',
          paymentDeadline: null,
          officialSourceLabel: 'SIMIT vía PlacAPI',
          createdAt: nowIso,
          updatedAt: nowIso,
        }));
        persistFinesState({
          ...finesState,
          consultationStatus: 'verified',
          lastConsultedAt: nowIso.slice(0, 10),
          lastConsultedSource: 'SIMIT vía PlacAPI',
          items: mappedItems,
        });
      }
    } catch {
      // Keep UI safe on network error
    } finally {
      setLookupLoading(false);
    }
  };

  const handleMarkVerifiedClear = () => {
    const today = getTodayIsoDate();
    persistFinesState({
      ...finesState,
      consultationStatus: 'verified',
      lastConsultedAt: today,
      lastConsultedSource: `SIMIT / ${getCityOption(vehicle.meta.city).mobilityAuthority}`,
    });
  };

  const handleSaveFine = (e: React.FormEvent) => {
    e.preventDefault();
    setFineError(null);
    const parsedAmount = Number(fineAmount);
    if (!fineDescription.trim()) {
      setFineError('Ingresa la descripción oficial de la infracción tomada de SIMIT o Movilidad.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFineError('Ingresa el valor oficial pendiente en pesos colombianos (COP).');
      return;
    }

    const today = getTodayIsoDate();
    const cityInfo = getCityOption(fineCity);
    const newItem: DetailedFineItem = {
      id: generateLocalId('fine'),
      kind: fineKind,
      comparendoNumber: fineNumber.trim() || `COMP-${Date.now().toString().slice(-6)}`,
      infractionCode: fineCode.trim().toUpperCase().slice(0, 10),
      infractionDate: fineDate || today,
      notificationDate: fineKind === 'fotomulta' ? fineNotifDate || fineDate || today : null,
      cityCode: fineCity,
      location: fineLocation.trim() || cityInfo.label,
      description: fineDescription.trim(),
      authorityName: cityInfo.mobilityAuthority,
      originalAmountCop: Math.round(parsedAmount),
      pendingAmountCop:
        fineStatus === 'pagado' || fineStatus === 'anulado' ? 0 : Math.round(parsedAmount),
      status: fineStatus,
      paymentDeadline: null,
      officialSourceLabel: 'SIMIT / Secretaría de Movilidad',
      createdAt: today,
      updatedAt: today,
    };

    persistFinesState({
      ...finesState,
      consultationStatus: 'verified',
      lastConsultedAt: today,
      lastConsultedSource: 'SIMIT / Secretaría de Movilidad',
      items: [newItem, ...finesState.items],
    });

    setFineNumber('');
    setFineCode('');
    setFineLocation('');
    setFineDescription('');
    setFineAmount('');
    setFineNotifDate('');
    setAddFineOpen(false);
  };

  const handleUpdateFineStatus = (id: string, nextStatus: DetailedFineStatus) => {
    const today = getTodayIsoDate();
    persistFinesState({
      ...finesState,
      items: finesState.items.map((item) =>
        item.id === id
          ? {
              ...item,
              status: nextStatus,
              pendingAmountCop:
                nextStatus === 'pagado' || nextStatus === 'anulado'
                  ? 0
                  : item.pendingAmountCop || item.originalAmountCop,
              updatedAt: today,
            }
          : item
      ),
    });
  };

  const handleDeleteFine = (id: string) => {
    persistFinesState({
      ...finesState,
      items: finesState.items.filter((item) => item.id !== id),
    });
  };

  const handleScheduleCourseRequest = async (providerId: string) => {
    const targetFine = finesState.items.find((f) => f.id === selectedCourseFineId);
    try {
      const resp = await fetch('/api/v1/fines/courses/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId,
          plate: vehicle.plate,
          comparendoNumber: targetFine?.comparendoNumber ?? '',
          preferredModality: 'presencial',
        }),
      });
      const json = (await resp.json()) as CourseScheduleApiResponse;
      setScheduleNotice({ providerId, response: json });
      if (json.providerName) setApptProviderName(json.providerName);
    } catch {
      // Safe no-op
    }
  };

  const handleSaveCourseAppointment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!apptProviderName.trim() || !apptDate) return;
    const targetFine = finesState.items.find((f) => f.id === selectedCourseFineId);
    const appt: PedagogicalCourseAppointment = {
      id: generateLocalId('cia'),
      plate: vehicle.plate,
      fineId: targetFine?.id ?? null,
      comparendoNumber: targetFine?.comparendoNumber ?? 'General',
      providerId: scheduleNotice?.providerId ?? 'cia_manual',
      providerName: apptProviderName.trim(),
      modality: apptModality,
      scheduledDate: apptDate,
      scheduledTime: apptTime || '09:00',
      locationOrLink: apptLocation.trim() || 'Sede oficial del CIA / Secretaría de Movilidad',
      status: 'agendada',
      bookingReference: apptRef.trim(),
      createdAt: getTodayIsoDate(),
    };
    persistFinesState({
      ...finesState,
      courseAppointments: [appt, ...finesState.courseAppointments],
    });
    setApptLocation('');
    setApptRef('');
    setApptFormOpen(false);
  };

  const handleUpdateCourseStatus = (id: string, status: CourseAppointmentStatus) => {
    persistFinesState({
      ...finesState,
      courseAppointments: finesState.courseAppointments.map((a) =>
        a.id === id ? { ...a, status } : a
      ),
    });
  };

  const handleDeleteCourse = (id: string) => {
    persistFinesState({
      ...finesState,
      courseAppointments: finesState.courseAppointments.filter((a) => a.id !== id),
    });
  };

  const simitPortal = OFFICIAL_PAYMENT_PORTALS[0];
  const localPortal =
    OFFICIAL_PAYMENT_PORTALS.find((p) => p.cityCode === vehicle.meta.city) ?? simitPortal;

  return (
    <div data-testid="fines-comparendos-module" className="space-y-4">
      {/* Sub-navigation tabs */}
      <div
        role="tablist"
        aria-label="Secciones del módulo de multas y comparendos"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-2xl sm:rounded-full liquid-glass-chip"
      >
        {(
          [
            { id: 'resumen', label: 'Multas y Consulta', icon: Scale },
            { id: 'cursos', label: 'Cursos CIA', icon: GraduationCap },
            { id: 'impugnacion', label: 'Impugnación', icon: Gavel },
            { id: 'alertas', label: 'Alertas y Pagos', icon: BellRing },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              data-testid={`fines-subtab-${tab.id}`}
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[40px] px-2.5 rounded-xl sm:rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                active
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

      {/* R5-Style Clear Debt & Options Hero ("¿Cuánto debes hoy?") */}
      <section
        data-testid="fines-debt-hero"
        className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <ColombianPlateBadge
              plate={vehicle.plate}
              serviceType={vehicle.meta.serviceType}
              size="md"
            />
            <div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Estado de multas, comparendos y fotomultas
              </p>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-display">
                {summary.overallHeadline}
              </h3>
            </div>
          </div>
          <TrafficLightStatus
            tone={summary.overallTone}
            label={
              summary.consultationStatus === 'pending' && finesState.items.length === 0
                ? 'Pendiente de consulta'
                : summary.activeCount > 0
                  ? `${summary.activeCount} ${summary.activeCount === 1 ? 'activa' : 'activas'}`
                  : 'Al día en SIMIT'
            }
          />
        </div>

        {/* 3 Clear Scannable Numbers: Total Pendiente | Ahorro Curso | Total con Descuento */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="rounded-2xl liquid-glass-tile p-3.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Valor pendiente de pago
            </p>
            <p
              data-testid="fines-total-pending"
              className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5"
            >
              {summary.consultationStatus === 'pending' && finesState.items.length === 0
                ? 'Pendiente'
                : formatCop(summary.totalPendingCop)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {summary.comparendosCount} comparendo(s) · {summary.fotomultasCount} fotomulta(s)
            </p>
          </div>

          <div className="rounded-2xl liquid-glass-tile p-3.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Descuento estimado con curso CIA
            </p>
            <p
              data-testid="fines-potential-savings"
              className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5"
            >
              {summary.potentialDiscountSavingsCop > 0
                ? `-${formatCop(summary.potentialDiscountSavingsCop)}`
                : '$0'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Según Ley 1383/2010 y Ley 1843/2017
            </p>
          </div>

          <div className="rounded-2xl liquid-glass-tile p-3.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Total estimado aplicando descuento
            </p>
            <p className="text-xl font-extrabold text-sky-700 dark:text-sky-300 tabular-nums mt-0.5">
              {summary.consultationStatus === 'pending' && finesState.items.length === 0
                ? 'Pendiente'
                : formatCop(summary.estimatedWithActiveDiscountCop)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {finesState.lastConsultedAt
                ? `Última verificación: ${formatShortDisplayDate(finesState.lastConsultedAt)}`
                : 'Sin consulta SIMIT registrada'}
            </p>
          </div>
        </div>

        {/* Direct Options Strip */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-900/8 dark:border-white/10">
          <a
            href={simitPortal.url}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3.5 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            Consultar y pagar en SIMIT <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href={localPortal.url}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5"
          >
            {getCityOption(vehicle.meta.city).mobilityAuthority.split(' ')[0]} ·{' '}
            {getCityOption(vehicle.meta.city).label.split(' ')[0]}{' '}
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            data-testid="fines-open-add-btn"
            onClick={() => {
              setSubTab('resumen');
              setAddFineOpen(true);
            }}
            className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Registrar infracción real
          </button>
          {finesState.items.filter((i) => i.status !== 'pagado' && i.status !== 'anulado').length ===
            0 && (
            <button
              type="button"
              data-testid="fines-mark-clear-btn"
              onClick={handleMarkVerifiedClear}
              className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Confirmar sin multas hoy
            </button>
          )}
        </div>
      </section>

      {/* Active Alerts Preview (Top 2 on resumen) */}
      {subTab === 'resumen' && alerts.length > 0 && (
        <section
          data-testid="fines-alerts-banner"
          aria-label="Alertas de multas y descuentos"
          className="space-y-2"
        >
          {alerts.slice(0, 2).map((alert) => (
            <div
              key={alert.id}
              className={`rounded-2xl p-3 flex items-start gap-2.5 ${
                TRAFFIC_LIGHT_STYLES[alert.tone].surfaceClass
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold">{alert.title}</p>
                <p className="text-xs opacity-90 mt-0.5 leading-snug">{alert.message}</p>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* SUB-TAB 1: MULTAS, COMPARENDOS, FOTOMULTAS Y CONSULTA OFICIAL */}
      {subTab === 'resumen' && (
        <div className="space-y-4">
          {/* Official Consultation Panel (SIMIT + Secretarías de Movilidad) */}
          <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Consulta oficial en SIMIT y Secretarías de Movilidad
                </h3>
              </div>
              <div className="inline-flex p-0.5 rounded-full liquid-glass-chip">
                <button
                  type="button"
                  onClick={() => setQueryMode('plate')}
                  className={`min-h-[30px] px-3 rounded-full text-[11px] font-semibold ${
                    queryMode === 'plate'
                      ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Por placa
                </button>
                <button
                  type="button"
                  onClick={() => setQueryMode('document')}
                  className={`min-h-[30px] px-3 rounded-full text-[11px] font-semibold ${
                    queryMode === 'document'
                      ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Por documento
                </button>
              </div>
            </div>

            <form
              onSubmit={handleOfficialLookup}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
            >
              {queryMode === 'plate' ? (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="fines-lookup-plate"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Placa del vehículo
                  </label>
                  <input
                    id="fines-lookup-plate"
                    data-testid="fines-lookup-plate-input"
                    type="text"
                    value={lookupPlate}
                    onChange={(e) =>
                      setLookupPlate(
                        e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                      )
                    }
                    placeholder="ABC123 o ABC12D"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="fines-doc-type"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Tipo doc.
                    </label>
                    <select
                      id="fines-doc-type"
                      value={docType}
                      onChange={(e) => setDocType(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="CC">Cédula (CC)</option>
                      <option value="CE">Extranjería (CE)</option>
                      <option value="NIT">NIT</option>
                      <option value="PAS">Pasaporte</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="fines-doc-number"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Número (no se almacena)
                    </label>
                    <input
                      id="fines-doc-number"
                      type="text"
                      value={docNumber}
                      onChange={(e) =>
                        setDocNumber(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 15))
                      }
                      placeholder="Ej. 1018..."
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="fines-lookup-city"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Secretaría de Movilidad
                </label>
                <select
                  id="fines-lookup-city"
                  value={lookupCity}
                  onChange={(e) => setLookupCity(e.target.value as ColombianCityCode)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                >
                  {COLOMBIAN_CITIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                data-testid="fines-lookup-submit-btn"
                disabled={lookupLoading}
                className="min-h-[40px] px-4 rounded-xl liquid-glass-blue text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                <Search className="w-3.5 h-3.5" />
                {lookupLoading ? 'Consultando...' : 'Consultar SIMIT'}
              </button>
            </form>

            {lookupResult && (
              <div
                data-testid="fines-lookup-result"
                className="rounded-xl liquid-glass-tile p-3.5 space-y-2 border border-amber-500/25"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Info className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {lookupResult.status === 'integration_pending'
                        ? `Consulta automática pendiente de convenio (${lookupResult.maskedQueryLabel})`
                        : 'No se pudo completar la consulta'}
                    </p>
                  </div>
                  <TrafficLightStatus
                    tone={lookupResult.status === 'invalid_request' ? 'red' : 'yellow'}
                    label="Sin evasión de captcha"
                    compact
                  />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {lookupResult.message}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={lookupResult.simitAuthority.officialQueryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    Abrir SIMIT oficial <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  {lookupResult.cityAuthority.id !== 'simit' && (
                    <a
                      href={lookupResult.cityAuthority.officialQueryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5"
                    >
                      {lookupResult.cityAuthority.shortName} <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setAddFineOpen(true)}
                    className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    Registrar multa consultada
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Add Verified Infraction Form */}
          {addFineOpen && (
            <form
              data-testid="fines-add-form"
              onSubmit={handleSaveFine}
              className="rounded-2xl liquid-glass-panel p-4 space-y-3 border border-sky-500/30"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Registrar comparendo o fotomulta verificada en SIMIT
                </h3>
                <button
                  type="button"
                  onClick={() => setAddFineOpen(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-300"
                >
                  Cerrar
                </button>
              </div>
              {fineError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{fineError}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="fine-kind" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Tipo de infracción *
                  </label>
                  <select
                    id="fine-kind"
                    value={fineKind}
                    onChange={(e) => setFineKind(e.target.value as InfractionKind)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="comparendo">Comparendo presencial (5 días 50%)</option>
                    <option value="fotomulta">Fotomulta electrónica (11 días 50%)</option>
                    <option value="multa_ejecutoriada">Multa ejecutoriada / cobro coactivo</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="fine-number" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Número de comparendo
                  </label>
                  <input
                    id="fine-number"
                    type="text"
                    value={fineNumber}
                    onChange={(e) => setFineNumber(e.target.value.slice(0, 32))}
                    placeholder="Ej. 110010000000384920"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="fine-code" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Código infracción (ej. C29, C02)
                  </label>
                  <input
                    id="fine-code"
                    type="text"
                    value={fineCode}
                    onChange={(e) => setFineCode(e.target.value.toUpperCase().slice(0, 10))}
                    placeholder="Ej. C29"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs uppercase text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="fine-date" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Fecha de la infracción *
                  </label>
                  <input
                    id="fine-date"
                    type="date"
                    required
                    value={fineDate}
                    onChange={(e) => setFineDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                {fineKind === 'fotomulta' && (
                  <div>
                    <label htmlFor="fine-notif-date" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Fecha de notificación (fotomulta)
                    </label>
                    <input
                      id="fine-notif-date"
                      type="date"
                      value={fineNotifDate}
                      onChange={(e) => setFineNotifDate(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="fine-amount" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Valor oficial pendiente (COP) *
                  </label>
                  <input
                    id="fine-amount"
                    data-testid="fine-amount-input"
                    type="number"
                    min={1000}
                    required
                    value={fineAmount}
                    onChange={(e) => setFineAmount(e.target.value)}
                    placeholder="Ej. 650000"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="fine-city" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Ciudad / Autoridad
                  </label>
                  <select
                    id="fine-city"
                    value={fineCity}
                    onChange={(e) => setFineCity(e.target.value as ColombianCityCode)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  >
                    {COLOMBIAN_CITIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="fine-location" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Lugar de la infracción
                  </label>
                  <input
                    id="fine-location"
                    type="text"
                    value={fineLocation}
                    onChange={(e) => setFineLocation(e.target.value.slice(0, 100))}
                    placeholder="Ej. Av. Boyacá con Calle 80"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="fine-status" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Estado actual
                  </label>
                  <select
                    id="fine-status"
                    value={fineStatus}
                    onChange={(e) => setFineStatus(e.target.value as DetailedFineStatus)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="pendiente">Pendiente de pago</option>
                    <option value="curso_realizado">Curso realizado (por pagar)</option>
                    <option value="en_impugnacion">En impugnación</option>
                    <option value="acuerdo_pago">Acuerdo de pago</option>
                    <option value="pagado">Pagado (historial)</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="fine-desc" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Descripción de la infracción *
                </label>
                <input
                  id="fine-desc"
                  data-testid="fine-description-input"
                  type="text"
                  required
                  value={fineDescription}
                  onChange={(e) => setFineDescription(e.target.value.slice(0, 180))}
                  placeholder="Ej. Conducir un vehículo a velocidad superior a la máxima permitida"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddFineOpen(false)}
                  className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="fine-save-btn"
                  className="min-h-[38px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold"
                >
                  Guardar y calcular descuentos
                </button>
              </div>
            </form>
          )}

          {/* Filterable Infractions & History List */}
          <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Infracciones e historial ({filteredFines.length})
                </h3>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'todas', label: 'Todas' },
                    { id: 'pendientes', label: 'Pendientes' },
                    { id: 'fotomultas', label: 'Fotomultas' },
                    { id: 'comparendos', label: 'Comparendos' },
                    { id: 'historial', label: 'Pagadas / Historial' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={`min-h-[32px] px-2.5 rounded-full text-[11px] font-semibold ${
                      filter === f.id
                        ? 'liquid-glass-blue text-white'
                        : 'liquid-glass-chip text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredFines.length === 0 ? (
              <div className="rounded-xl liquid-glass-tile p-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {finesState.items.length === 0
                  ? 'No hay multas, comparendos ni fotomultas registradas para esta placa. Consulta SIMIT arriba y registra solo infracciones reales o confirma que estás al día.'
                  : 'No hay infracciones que coincidan con este filtro.'}
              </div>
            ) : (
              <ul data-testid="fines-items-list" className="space-y-3">
                {filteredFines.map((fine) => {
                  const statusMeta = getFineStatusMeta(fine.status);
                  const discount = evaluateStatutoryDiscounts(fine);
                  const cityPortal =
                    OFFICIAL_PAYMENT_PORTALS.find((p) => p.cityCode === fine.cityCode) ??
                    simitPortal;

                  return (
                    <li
                      key={fine.id}
                      data-testid={`fine-card-${fine.comparendoNumber}`}
                      className="rounded-2xl liquid-glass-tile p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {fine.kind === 'fotomulta' ? (
                              <Camera className="w-3.5 h-3.5 text-rose-500" />
                            ) : (
                              <Scale className="w-3.5 h-3.5 text-sky-500" />
                            )}
                            <span>{getInfractionKindLabel(fine.kind)}</span>
                            {fine.infractionCode && (
                              <span className="font-bold text-slate-900 dark:text-white">
                                · Código {fine.infractionCode}
                              </span>
                            )}
                            <span className="tabular-nums">· No. {fine.comparendoNumber}</span>
                          </div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                            {fine.description}
                          </h4>
                          <p className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3" /> {fine.location}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              Fecha: {formatShortDisplayDate(fine.infractionDate)}
                            </span>
                            {fine.notificationDate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  Notificada: {formatShortDisplayDate(fine.notificationDate)}
                                </span>
                              </>
                            )}
                          </p>
                        </div>

                        <div className="text-right shrink-0 space-y-1">
                          <TrafficLightStatus
                            tone={statusMeta.tone}
                            label={statusMeta.label}
                            compact
                          />
                          <p className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                            {formatCop(fine.pendingAmountCop)}
                          </p>
                        </div>
                      </div>

                      {/* Statutory Discount Window Box */}
                      <div className="rounded-xl bg-slate-900/5 dark:bg-white/5 p-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {discount.eligible
                              ? `Descuento estimado del ${discount.activePercent}% disponible`
                              : 'Estado de descuentos legales'}
                          </span>
                          {discount.eligible && (
                            <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                              Pagarías aprox. {formatCop(discount.estimatedPayableWithDiscountCop)}{' '}
                              (ahorro {formatCop(discount.estimatedSavingsCop)})
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          {discount.statusText}
                        </p>
                        {(discount.discount50Deadline || discount.discount25Deadline) && (
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {discount.discount50Deadline && (
                              <span>
                                Límite 50%: {formatShortDisplayDate(discount.discount50Deadline)}
                              </span>
                            )}
                            {discount.discount25Deadline && (
                              <span>
                                Límite 25%: {formatShortDisplayDate(discount.discount25Deadline)}
                              </span>
                            )}
                          </div>
                        )}
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          Referencia informativa ({discount.legalBasisLabel}). Confirma fechas exactas
                          y días festivos directamente en SIMIT.
                        </p>
                      </div>

                      {/* Row Actions: Status, Official Payment Link, Schedule Course, Impugnar, Delete */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={cityPortal.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] px-3 rounded-full liquid-glass-blue text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            Pagar en portal oficial <ExternalLink className="w-3 h-3" />
                          </a>
                          {discount.requiresCourse && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCourseFineId(fine.id);
                                setSubTab('cursos');
                              }}
                              className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1"
                            >
                              <GraduationCap className="w-3.5 h-3.5" /> Curso pedagógico
                            </button>
                          )}
                          {fine.status === 'pendiente' && (
                            <button
                              type="button"
                              onClick={() => setSubTab('impugnacion')}
                              className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                            >
                              Cómo impugnar
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Cambiar estado del comparendo ${fine.comparendoNumber}`}
                            value={fine.status}
                            onChange={(e) =>
                              handleUpdateFineStatus(
                                fine.id,
                                e.target.value as DetailedFineStatus
                              )
                            }
                            className="min-h-[34px] px-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                          >
                            <option value="pendiente">Pendiente</option>
                            <option value="curso_realizado">Curso realizado</option>
                            <option value="en_impugnacion">En impugnación</option>
                            <option value="acuerdo_pago">Acuerdo de pago</option>
                            <option value="pagado">Pagado</option>
                            <option value="anulado">Anulado</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleDeleteFine(fine.id)}
                            aria-label={`Eliminar comparendo ${fine.comparendoNumber}`}
                            className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 hover:text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 2: CURSOS PEDAGÓGICOS Y AGENDAMIENTO AUTORIZADO */}
      {subTab === 'cursos' && (
        <div data-testid="fines-courses-section" className="space-y-4">
          {/* Pedagogical Course Legal Rules */}
          <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                Cursos pedagógicos de seguridad vial ({PEDAGOGICAL_COURSE_GUIDE.legalBasis})
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Duración oficial: <strong>{PEDAGOGICAL_COURSE_GUIDE.duration}</strong>. Al completar el
              curso en la Secretaría de Movilidad o un CIA habilitado por el Ministerio de Transporte
              accedes a los descuentos legales vigentes:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PEDAGOGICAL_COURSE_GUIDE.rules.map((rule) => (
                <div key={rule.title} className="rounded-xl liquid-glass-tile p-3 space-y-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{rule.title}</p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                    {rule.fiftyWindow}
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                    {rule.twentyFiveWindow}
                  </p>
                </div>
              ))}
            </div>
            <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc pl-5">
              {PEDAGOGICAL_COURSE_GUIDE.requirements.map((req) => (
                <li key={req}>{req}</li>
              ))}
            </ul>
          </section>

          {/* Authorized CIA Providers & Booking Boundary */}
          <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                Agendamiento mediante proveedores autorizados (CIA / Movilidad)
              </h3>
              {activeFinesForCourse.length > 0 && (
                <select
                  aria-label="Seleccionar comparendo para curso"
                  value={selectedCourseFineId}
                  onChange={(e) => setSelectedCourseFineId(e.target.value)}
                  className="min-h-[34px] px-2.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                >
                  <option value="">Comparendo (opcional)...</option>
                  {activeFinesForCourse.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.comparendoNumber} · {formatCop(f.pendingAmountCop)}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {courseProviders.map((prov) => (
                <article
                  key={prov.id}
                  className="rounded-2xl liquid-glass-tile p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                          {prov.shortName}
                        </h4>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          {prov.authority} · {prov.coverage}
                        </p>
                      </div>
                      <TrafficLightStatus tone="yellow" label="API pendiente" compact />
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {prov.integrationNote}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                    <a
                      href={prov.officialBookingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 hover:underline"
                    >
                      Portal oficial <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      data-testid={`course-schedule-${prov.id}`}
                      onClick={() => handleScheduleCourseRequest(prov.id)}
                      className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-900 dark:text-white"
                    >
                      Agendar curso
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {scheduleNotice && (
              <div
                data-testid="course-schedule-notice"
                className="rounded-2xl liquid-glass-tile p-3.5 space-y-2 border border-amber-500/30"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Agendamiento API pendiente ({scheduleNotice.response.providerName})
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {scheduleNotice.response.message}
                </p>
                <div className="flex flex-wrap gap-2">
                  {scheduleNotice.response.officialBookingUrl && (
                    <a
                      href={scheduleNotice.response.officialBookingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-3 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      Abrir portal oficial <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    data-testid="course-open-manual-track-btn"
                    onClick={() => setApptFormOpen(true)}
                    className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    Registrar cita agendada
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* My Tracked CIA Course Appointments */}
          <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Mis citas de cursos pedagógicos ({finesState.courseAppointments.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setApptFormOpen((v) => !v)}
                className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Registrar cita
              </button>
            </div>

            {apptFormOpen && (
              <form
                data-testid="course-appointment-form"
                onSubmit={handleSaveCourseAppointment}
                className="rounded-2xl liquid-glass-tile p-3.5 space-y-3 border border-sky-500/25"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label htmlFor="appt-provider" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      CIA / Secretaría de Movilidad *
                    </label>
                    <input
                      id="appt-provider"
                      type="text"
                      required
                      value={apptProviderName}
                      onChange={(e) => setApptProviderName(e.target.value.slice(0, 80))}
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="appt-date" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Fecha *
                    </label>
                    <input
                      id="appt-date"
                      type="date"
                      required
                      value={apptDate}
                      onChange={(e) => setApptDate(e.target.value)}
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="appt-time" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Hora
                    </label>
                    <input
                      id="appt-time"
                      type="time"
                      value={apptTime}
                      onChange={(e) => setApptTime(e.target.value)}
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="appt-modality" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Modalidad
                    </label>
                    <select
                      id="appt-modality"
                      value={apptModality}
                      onChange={(e) =>
                        setApptModality(e.target.value === 'virtual' ? 'virtual' : 'presencial')
                      }
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="presencial">Presencial</option>
                      <option value="virtual">Virtual (CIA habilitado)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="appt-loc" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Sede / Dirección
                    </label>
                    <input
                      id="appt-loc"
                      type="text"
                      value={apptLocation}
                      onChange={(e) => setApptLocation(e.target.value.slice(0, 80))}
                      placeholder="Ej. Sede Calle 13 / Mall Plaza"
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="appt-ref" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Radicado / Código cita
                    </label>
                    <input
                      id="appt-ref"
                      type="text"
                      value={apptRef}
                      onChange={(e) => setApptRef(e.target.value.slice(0, 40))}
                      placeholder="Ej. VUS-2026-441"
                      className="w-full min-h-[38px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setApptFormOpen(false)}
                    className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    data-testid="course-appointment-save-btn"
                    className="min-h-[36px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold"
                  >
                    Guardar recordatorio de curso
                  </button>
                </div>
              </form>
            )}

            {finesState.courseAppointments.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                No tienes citas de cursos pedagógicos registradas.
              </p>
            ) : (
              <ul className="space-y-2">
                {finesState.courseAppointments.map((appt) => (
                  <li
                    key={appt.id}
                    className="rounded-xl liquid-glass-tile p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {appt.providerName} · {appt.modality}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatShortDisplayDate(appt.scheduledDate)} {appt.scheduledTime} ·{' '}
                        {appt.locationOrLink}
                        {appt.bookingReference ? ` · Ref. ${appt.bookingReference}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label={`Estado de cita en ${appt.providerName}`}
                        value={appt.status}
                        onChange={(e) =>
                          handleUpdateCourseStatus(
                            appt.id,
                            e.target.value as CourseAppointmentStatus
                          )
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                      >
                        <option value="agendada">Agendada</option>
                        <option value="realizada_pendiente_simit">Realizada (por reflejar)</option>
                        <option value="reportada_simit">Reportada en SIMIT</option>
                        <option value="cancelada">Cancelada</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleDeleteCourse(appt.id)}
                        aria-label={`Eliminar cita ${appt.providerName}`}
                        className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 3: PROCEDIMIENTO DE IMPUGNACIÓN */}
      {subTab === 'impugnacion' && (
        <section
          data-testid="fines-impugnacion-section"
          className="rounded-2xl liquid-glass-panel p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gavel className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                Guía oficial para impugnar comparendos y fotomultas
              </h3>
            </div>
            <a
              href={activeAuthority?.impugnacionUrl ?? getCityOption(vehicle.meta.city).mobilityUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 hover:underline shrink-0"
            >
              Solicitar audiencia <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {IMPUGNACION_GUIDE.summary}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {IMPUGNACION_GUIDE.deadlines.map((d) => (
              <div key={d.kind} className="rounded-xl liquid-glass-tile p-3 space-y-1">
                <p className="text-xs font-bold text-slate-900 dark:text-white">{d.kind}</p>
                <p className="text-xs text-amber-700 dark:text-amber-300 font-semibold">
                  {d.window}
                </p>
              </div>
            ))}
          </div>

          <ol className="space-y-2.5">
            {IMPUGNACION_GUIDE.steps.map((s) => (
              <li
                key={s.step}
                className="rounded-xl liquid-glass-tile p-3.5 flex items-start gap-3"
              >
                <span className="w-6 h-6 rounded-full liquid-glass-blue text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                  {s.step}
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{s.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                    {s.detail}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <div className="rounded-xl bg-slate-900/5 dark:bg-white/5 p-3 flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <BookOpen className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400 mt-0.5" />
            <span>
              Esta guía es informativa y no reemplaza asesoría jurídica. Las audiencias públicas de
              impugnación son gratuitas y se solicitan directamente ante la autoridad de tránsito.
            </span>
          </div>
        </section>
      )}

      {/* SUB-TAB 4: ALERTAS, RECORDATORIOS Y ENLACES OFICIALES DE PAGO */}
      {subTab === 'alertas' && (
        <div data-testid="fines-alerts-payments-section" className="space-y-4">
          {/* Alert & Periodic Check Reminders Configuration */}
          <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Alertas de nuevas multas y recordatorios
                </h3>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={finesState.alertConfig.enabled}
                onClick={() =>
                  persistFinesState({
                    ...finesState,
                    alertConfig: {
                      ...finesState.alertConfig,
                      enabled: !finesState.alertConfig.enabled,
                    },
                  })
                }
                className={`min-h-[34px] px-3 rounded-full text-xs font-semibold ${
                  finesState.alertConfig.enabled
                    ? 'liquid-glass-blue text-white'
                    : 'liquid-glass-chip text-slate-600 dark:text-slate-300'
                }`}
              >
                {finesState.alertConfig.enabled ? 'Activas' : 'Pausadas'}
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Define cada cuántos días quieres que te recordemos revisar SIMIT para detectar
              fotomultas nuevas a tiempo (sin perder el 50% de descuento):
            </p>
            <div className="flex flex-wrap gap-2">
              {([7, 15, 30] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  aria-pressed={finesState.alertConfig.checkIntervalDays === days}
                  onClick={() =>
                    persistFinesState({
                      ...finesState,
                      alertConfig: {
                        ...finesState.alertConfig,
                        checkIntervalDays: days,
                      },
                    })
                  }
                  className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold ${
                    finesState.alertConfig.checkIntervalDays === days
                      ? 'liquid-glass-blue text-white'
                      : 'liquid-glass-chip text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Revisar cada {days} días
                </button>
              ))}
            </div>

            {alerts.length > 0 && (
              <div className="space-y-2 pt-2">
                {alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`rounded-xl p-3 flex items-start gap-2.5 ${
                      TRAFFIC_LIGHT_STYLES[alert.tone].surfaceClass
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold">{alert.title}</p>
                      <p className="text-xs opacity-90 mt-0.5">{alert.message}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Official Payment Portals Directory */}
          <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                Enlaces oficiales de pago (SIMIT y Secretarías de Movilidad)
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Paga únicamente en los canales oficiales PSE de SIMIT y las autoridades de tránsito
              para evitar estafas y garantizar la actualización inmediata en el RUNT.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {OFFICIAL_PAYMENT_PORTALS.map((portal) => (
                <a
                  key={portal.id}
                  href={portal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-2xl liquid-glass-tile p-3.5 flex flex-col justify-between gap-2 hover:brightness-105"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {portal.name}
                    </p>
                    <ExternalLink className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                    {portal.description}
                  </p>
                </a>
              ))}
            </div>
            <div className="rounded-xl bg-emerald-500/10 p-3 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                No Me Lavo no procesa pagos ni cobra comisiones por comparendos: siempre te
                llevamos al portal oficial verificado.
              </span>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
