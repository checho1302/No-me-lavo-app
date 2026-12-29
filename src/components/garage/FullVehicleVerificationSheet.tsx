import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  FileCheck2,
  FileWarning,
  IdCard,
  Info,
  Loader2,
  LocateFixed,
  Lock,
  MapPin,
  Receipt,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  TrafficCone,
  Wrench,
} from 'lucide-react';
import { OverturnedCarIcon, TroppaNotchedFeatureCard } from './TroppaNotchedFeatureCard';
import { TroppaSheetShell } from './TroppaSheetShell';
import type { ColombianCityCode, GarageVehicleRecord } from '../../utils/garageLogic';
import { validateColombianPlate } from '../../utils/garageLogic';
import type { ColombianDocumentType } from '../../utils/vehicleLookupLogic';
import {
  formatCopCurrency,
  summarizeFullBundleAlerts,
  type PlacApiFullBundle,
  type PlacApiFullVerifyResponse,
} from '../../utils/placapiFullTypes';
import { useFirebaseAuth } from '../../contexts/FirebaseAuthContext';

export interface FullVehicleVerificationSheetProps {
  open: boolean;
  onClose: () => void;
  activeVehicle: GarageVehicleRecord | null;
  defaultCity?: ColombianCityCode;
  liveCoords?: { lat: number; lng: number } | null;
  onBundleReceived?: (bundle: PlacApiFullBundle, maskedDocument?: string) => void;
  onSyncBundleToGarage?: (bundle: PlacApiFullBundle, maskedDocument?: string) => void;
}

type ReportTabId =
  | 'vehiculo'
  | 'soat_rtm'
  | 'simit_antecedentes'
  | 'siniestros'
  | 'fasecolda_impuesto'
  | 'pico_licencia';

interface PlacApiStatusInfo {
  configured: boolean;
  creditsPerFullCheck: number;
}

const CITY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Todas las ciudades monitoreadas' },
  { value: 'Bogotá', label: 'Bogotá D.C.' },
  { value: 'Medellín', label: 'Medellín' },
  { value: 'Cali', label: 'Cali' },
  { value: 'Barranquilla', label: 'Barranquilla' },
  { value: 'Bucaramanga', label: 'Bucaramanga' },
  { value: 'Cartagena', label: 'Cartagena' },
  { value: 'Pereira', label: 'Pereira' },
  { value: 'Manizales', label: 'Manizales' },
];

const DEFAULT_CITY_MAP: Record<ColombianCityCode, string> = {
  bogota: 'Bogotá',
  medellin: 'Medellín',
  cali: 'Cali',
  barranquilla: 'Barranquilla',
  bucaramanga: 'Bucaramanga',
  cartagena: 'Cartagena',
  pereira: 'Pereira',
  manizales: 'Manizales',
  otra: '',
};

const DOC_TYPES: Array<{ value: ColombianDocumentType; label: string }> = [
  { value: 'CC', label: 'CC · Cédula' },
  { value: 'CE', label: 'CE · Extranjería' },
  { value: 'NIT', label: 'NIT · Empresa' },
  { value: 'TI', label: 'TI · Tarjeta ID' },
  { value: 'PAS', label: 'PAS · Pasaporte' },
];

const INCLUDED_SOURCES_PREVIEW: Array<{
  line1: string;
  line2Lime: string;
  detail: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    line1: 'Accidentes',
    line2Lime: 'Ocultos',
    detail: 'Pérdidas totales y reparaciones indemnizadas ante aseguradoras.',
    icon: OverturnedCarIcon,
  },
  {
    line1: 'Alertas',
    line2Lime: 'Legales',
    detail: 'Embargos con número de oficio, prendas, limitaciones y hurto.',
    icon: Scale,
  },
  {
    line1: 'RUNT y',
    line2Lime: 'Trámites',
    detail: 'Ficha técnica completa, señales, servicio público y traspasos.',
    icon: Car,
  },
  {
    line1: 'Multas y',
    line2Lime: 'Comparendos',
    detail: 'Comparendos SIMIT por placa/documento, cartera y acuerdos de pago.',
    icon: CreditCard,
  },
  {
    line1: 'Valor del',
    line2Lime: 'Mercado',
    detail: 'Avalúo comercial Fasecolda con ficha técnica de 38 campos.',
    icon: Receipt,
  },
  {
    line1: 'SOAT y',
    line2Lime: 'Tecno. (RTM)',
    detail: 'Vigencias actuales y todo el histórico registrado en RUNT.',
    icon: ShieldCheck,
  },
  {
    line1: 'Impuesto',
    line2Lime: 'Vehicular',
    detail: 'Estado al día, vigencias pendientes, base gravable y fechas.',
    icon: FileCheck2,
  },
  {
    line1: 'Licencia y',
    line2Lime: 'Pico y Placa',
    detail: 'Estado de licencia del propietario y restricción por ciudad o GPS.',
    icon: IdCard,
  },
];

function formatSignalValue(val: boolean | string | null): string {
  if (val === null) return 'No reportado';
  if (typeof val === 'boolean') return val ? 'Sí' : 'No';
  return val;
}

function isSignalFlagged(val: boolean | string | null): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    return lower === 'si' || lower === 'sí' || lower === 'true' || lower === 'activo';
  }
  return false;
}

export const FullVehicleVerificationSheet: React.FC<FullVehicleVerificationSheetProps> = ({
  open,
  onClose,
  activeVehicle,
  defaultCity = 'bogota',
  liveCoords = null,
  onBundleReceived,
  onSyncBundleToGarage,
}) => {
  const { getAuthHeaders } = useFirebaseAuth();
  const [plate, setPlate] = useState(activeVehicle?.plate ?? '');
  const [docType, setDocType] = useState<ColombianDocumentType>('CC');
  const [docNumber, setDocNumber] = useState('');
  const [primerApellido, setPrimerApellido] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>(DEFAULT_CITY_MAP[defaultCity] ?? '');
  const [useGpsCoords, setUseGpsCoords] = useState<boolean>(false);
  const [manualGpsCoords, setManualGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsRequesting, setGpsRequesting] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);

  const [statusInfo, setStatusInfo] = useState<PlacApiStatusInfo | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<PlacApiFullVerifyResponse | null>(null);
  const cachedResponsesByPlateRef = React.useRef<Map<string, PlacApiFullVerifyResponse>>(
    new Map()
  );
  const [preQueryTab, setPreQueryTab] = useState<'consulta' | 'incluye'>('consulta');
  const [activeTab, setActiveTab] = useState<ReportTabId>('vehiculo');
  const [syncedFeedback, setSyncedFeedback] = useState(false);

  const effectiveGps = manualGpsCoords ?? liveCoords ?? null;

  // Strictly isolate verification reports by active vehicle plate so Vehicle A's report never leaks into Vehicle B
  useEffect(() => {
    const normPlate = (activeVehicle?.plate ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    setPlate(activeVehicle?.plate ?? '');
    setSelectedCity(DEFAULT_CITY_MAP[defaultCity] ?? '');
    setResponse(normPlate ? cachedResponsesByPlateRef.current.get(normPlate) ?? null : null);
    setActiveTab('vehiculo');
    setFormError(null);
    setSyncedFeedback(false);
    setDocNumber('');
  }, [activeVehicle?.id, activeVehicle?.plate, defaultCity]);

  useEffect(() => {
    if (!open) return;
    if (activeVehicle?.plate) {
      setPlate(activeVehicle.plate);
    }
    setSelectedCity(DEFAULT_CITY_MAP[defaultCity] ?? '');
    setSyncedFeedback(false);
  }, [open, activeVehicle?.plate, defaultCity]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getAuthHeaders()
      .then((headers) => fetch('/api/v1/placapi/status', { headers }))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PlacApiStatusInfo | null) => {
        if (!cancelled && data && typeof data.configured === 'boolean') {
          setStatusInfo(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatusInfo({ configured: false, creditsPerFullCheck: 3 });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, getAuthHeaders]);

  useEffect(() => {
    if (!open) return;
    setPreQueryTab('consulta');
  }, [open]);

  const bundle = response?.bundle ?? null;
  const alertSummary = useMemo(
    () => (bundle ? summarizeFullBundleAlerts(bundle) : null),
    [bundle]
  );

  if (!open) return null;

  const handleToggleGps = () => {
    setGpsError(null);
    if (useGpsCoords) {
      setUseGpsCoords(false);
      return;
    }
    if (effectiveGps) {
      setUseGpsCoords(true);
      return;
    }
    if (!navigator.geolocation) {
      setGpsError('Tu navegador no soporta geolocalización; selecciona una ciudad.');
      return;
    }
    setGpsRequesting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setManualGpsCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
        setUseGpsCoords(true);
        setGpsRequesting(false);
      },
      () => {
        setGpsError('No se pudo obtener tu GPS. Puedes elegir la ciudad manualmente.');
        setGpsRequesting(false);
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSyncedFeedback(false);

    const plateCheck = validateColombianPlate(plate);
    if (!plateCheck.valid) {
      setFormError(plateCheck.error || 'Ingresa una placa colombiana válida (ej. ABC123 o BDQ25I).');
      return;
    }

    const cleanDoc = docNumber.trim().replace(/[^A-Za-z0-9]/g, '');
    if (cleanDoc.length < 5 || cleanDoc.length > 20) {
      setFormError('Ingresa el número de documento del propietario (entre 5 y 20 caracteres).');
      return;
    }

    if (!consentChecked) {
      setFormError('Confirma la autorización de consulta de datos (Ley 1581 de 2012) para continuar.');
      return;
    }

    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        plate: plateCheck.normalized,
        docType,
        docNumber: cleanDoc,
      };
      if (primerApellido.trim()) {
        payload.primerApellido = primerApellido.trim();
      }
      if (useGpsCoords && effectiveGps) {
        payload.lat = effectiveGps.lat;
        payload.lng = effectiveGps.lng;
      } else if (selectedCity) {
        payload.ciudad = selectedCity;
      }

      const authHeaders = await getAuthHeaders();
      const res = await fetch('/api/v1/placapi/full-verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as PlacApiFullVerifyResponse;
      setResponse(data);
      if (data.status === 'ok' && data.bundle) {
        cachedResponsesByPlateRef.current.set(plateCheck.normalized, data);
        setActiveTab('vehiculo');
        onBundleReceived?.(data.bundle, data.maskedDocument);
      }
    } catch {
      setResponse({
        ok: false,
        status: 'upstream_unavailable',
        configured: Boolean(statusInfo?.configured),
        creditsCost: 3,
        latencyMs: 0,
        plate: plateCheck.normalized,
        maskedDocument: `${docType} ••••`,
        message: 'No pudimos conectar con el servidor de verificación. Intenta de nuevo en unos segundos.',
        bundle: null,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSyncToGarage = () => {
    if (!bundle || !onSyncBundleToGarage) return;
    onSyncBundleToGarage(bundle, response?.maskedDocument);
    setSyncedFeedback(true);
  };

  const tabs: Array<{ id: ReportTabId; label: string }> = [
    { id: 'vehiculo', label: 'Vehículo' },
    { id: 'soat_rtm', label: 'SOAT y Tecno' },
    { id: 'simit_antecedentes', label: 'SIMIT y Legal' },
    { id: 'siniestros', label: 'Siniestros' },
    { id: 'fasecolda_impuesto', label: 'Fasecolda' },
    { id: 'pico_licencia', label: 'Pico y Licencia' },
  ];

  const topBarContent = !bundle ? (
    <div
      role="tablist"
      aria-label="Vistas de Consulta Troppa"
      className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#F3F4F6] dark:bg-[#15181E] border border-transparent dark:border-white/[0.06]"
    >
      <button
        type="button"
        role="tab"
        aria-selected={preQueryTab === 'consulta'}
        data-testid="full-verify-tab-consulta"
        onClick={() => setPreQueryTab('consulta')}
        className={`min-h-[38px] px-3 rounded-full text-[13px] transition-all whitespace-nowrap cursor-pointer ${
          preQueryTab === 'consulta'
            ? 'bg-white dark:bg-[#2E323D] text-[#222222] dark:text-white font-medium shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
            : 'text-[#9A9FA6] dark:text-[#9CA3AF] hover:text-[#4B5563] dark:hover:text-white font-normal'
        }`}
      >
        Consulta full
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={preQueryTab === 'incluye'}
        data-testid="full-verify-tab-incluye"
        onClick={() => setPreQueryTab('incluye')}
        className={`min-h-[38px] px-3 rounded-full text-[13px] transition-all whitespace-nowrap cursor-pointer ${
          preQueryTab === 'incluye'
            ? 'bg-white dark:bg-[#2E323D] text-[#222222] dark:text-white font-medium shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
            : 'text-[#9A9FA6] dark:text-[#9CA3AF] hover:text-[#4B5563] dark:hover:text-white font-normal'
        }`}
      >
        ¿Qué incluye?
      </button>
    </div>
  ) : (
    <div className="flex items-center gap-2">
      <div
        role="tablist"
        aria-label="Secciones del reporte vehicular"
        className="flex-1 flex items-center gap-1 p-1 rounded-full bg-[#F3F4F6] dark:bg-[#15181E] border border-transparent dark:border-white/[0.06] overflow-x-auto no-scrollbar"
      >
        {tabs.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[36px] px-3.5 rounded-full text-[12.5px] whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                selected
                  ? 'bg-white dark:bg-[#2E323D] text-[#222222] dark:text-white font-medium shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
                  : 'text-[#9A9FA6] dark:text-[#9CA3AF] hover:text-[#4B5563] dark:hover:text-white font-normal'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => setResponse(null)}
        className="min-h-[36px] px-3 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] text-[12px] font-medium text-[#3A3E45] dark:text-[#E5E7EB] whitespace-nowrap shrink-0 cursor-pointer"
      >
        Nueva
      </button>
    </div>
  );

  return (
    <TroppaSheetShell
      open={open}
      onClose={onClose}
      title="CONSULTA TROPPA"
      titleId="full-verify-title"
      closeLabel="Cerrar Consulta Troppa"
      testId="full-verification-sheet"
      maxWidth="lg"
      topBar={topBarContent}
    >
      {/* Scrollable Inner Content */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-4 py-3.5 sm:py-4 space-y-3.5">
        {/* PlacAPI Connection Status Notice (when secret not configured yet) */}
        {statusInfo && !statusInfo.configured && (
          <div
            data-testid="placapi-secret-notice"
            className="rounded-[20px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] px-4 py-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] flex items-start gap-3"
          >
            <Info className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33] shrink-0 mt-0.5" />
            <div className="text-[12px] text-[#5F646D] dark:text-[#9CA3AF] leading-relaxed">
              <p className="font-semibold text-[#1F1F1F] dark:text-white">
                Falta configurar tu llave de PlacAPI en el servidor
              </p>
              <p className="mt-0.5">
                Agrega <span className="font-mono font-semibold text-[#1F1F1F] dark:text-white">PLACAPI_API_KEY</span> en{' '}
                <span className="font-medium text-[#1F1F1F] dark:text-white">Settings → Secrets</span> para ejecutar consultas en vivo. Tu llave solo se usa en el servidor.
              </p>
            </div>
          </div>
        )}

        {/* TAB A (PRE-QUERY): FORMULARIO ESTILO TROPPA */}
        {!bundle && preQueryTab === 'consulta' && (
          <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
            {/* Card 1: Datos del vehículo */}
            <div className="rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 sm:p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-3.5">
              <h3 className="text-[15.5px] font-display font-normal text-[#262626] dark:text-[#E5E7EB] tracking-[-0.015em]">
                Datos del <strong className="font-semibold text-[#1D1D1D] dark:text-white">vehículo</strong>
              </h3>

              {/* Placa */}
              <div>
                <label
                  htmlFor="full-verify-plate"
                  className="block text-[12px] text-[#7D828A] dark:text-[#9CA3AF] mb-1.5"
                >
                  Placa
                </label>
                <input
                  id="full-verify-plate"
                  data-testid="full-verify-plate-input"
                  type="text"
                  value={plate}
                  onChange={(e) =>
                    setPlate(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                  }
                  placeholder="EJ. BDQ25I o ABC123"
                  autoComplete="off"
                  className="w-full h-[42px] px-4 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[13.5px] font-medium uppercase tracking-[0.04em] text-[#222222] dark:text-white placeholder:text-[#A4A8AF] dark:placeholder:text-[#6B7280] placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                />
              </div>

              {/* Ciudad Pico y Placa + GPS */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-7">
                  <label
                    htmlFor="full-verify-city"
                    className="block text-[12px] text-[#7D828A] dark:text-[#9CA3AF] mb-1.5"
                  >
                    Ciudad (Pico y Placa)
                  </label>
                  <div className="relative">
                    <select
                      id="full-verify-city"
                      data-testid="full-verify-city-select"
                      value={selectedCity}
                      disabled={useGpsCoords}
                      onChange={(e) => setSelectedCity(e.target.value)}
                      className="w-full h-[42px] pl-4 pr-9 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[13px] font-medium text-[#222222] dark:text-white appearance-none disabled:opacity-55 focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer"
                    >
                      {CITY_OPTIONS.map((city) => (
                        <option key={city.value || 'all'} value={city.value}>
                          {city.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#4B5563] dark:text-[#D1D5DB]" />
                  </div>
                </div>

                <div className="sm:col-span-5">
                  <button
                    type="button"
                    data-testid="full-verify-gps-toggle"
                    onClick={handleToggleGps}
                    disabled={gpsRequesting}
                    className={`w-full h-[42px] px-3.5 rounded-[12px] text-[13px] font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      useGpsCoords
                        ? 'bg-[#B5ED33] text-[#1D2215] font-semibold'
                        : 'bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] hover:bg-[#E7E9EC] dark:hover:bg-[#2C303A] text-[#3A3E45] dark:text-[#E5E7EB]'
                    }`}
                  >
                    {gpsRequesting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <LocateFixed className="w-4 h-4" />
                    )}
                    <span className="truncate">
                      {useGpsCoords && effectiveGps
                        ? `GPS (${effectiveGps.lat.toFixed(2)}, ${effectiveGps.lng.toFixed(2)})`
                        : 'Usar mi GPS'}
                    </span>
                  </button>
                </div>
              </div>

              {gpsError && (
                <p className="text-[12px] text-[#B91C1C] dark:text-rose-300 font-medium">{gpsError}</p>
              )}
            </div>

            {/* Card 2: Datos del propietario */}
            <div className="rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 sm:p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-3.5">
              <h3 className="text-[15.5px] font-display font-normal text-[#262626] dark:text-[#E5E7EB] tracking-[-0.015em]">
                Datos del <strong className="font-semibold text-[#1D1D1D] dark:text-white">propietario</strong>
              </h3>

              {/* Tipo de documento */}
              <div>
                <label
                  htmlFor="full-verify-doctype"
                  className="block text-[12px] text-[#7D828A] dark:text-[#9CA3AF] mb-1.5"
                >
                  Tipo de documento
                </label>
                <div className="relative">
                  <select
                    id="full-verify-doctype"
                    data-testid="full-verify-doctype-select"
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as ColombianDocumentType)}
                    className="w-full h-[42px] pl-4 pr-9 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[13px] font-medium text-[#222222] dark:text-white appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer"
                  >
                    {DOC_TYPES.map((dt) => (
                      <option key={dt.value} value={dt.value}>
                        {dt.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#4B5563] dark:text-[#D1D5DB]" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Número de documento */}
                <div>
                  <label
                    htmlFor="full-verify-docnum"
                    className="block text-[12px] text-[#7D828A] dark:text-[#9CA3AF] mb-1.5"
                  >
                    Número de documento
                  </label>
                  <input
                    id="full-verify-docnum"
                    data-testid="full-verify-doc-input"
                    type="text"
                    inputMode="numeric"
                    value={docNumber}
                    onChange={(e) =>
                      setDocNumber(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 20))
                    }
                    placeholder="Cédula o NIT"
                    autoComplete="off"
                    className="w-full h-[42px] px-4 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[13.5px] text-[#222222] dark:text-white placeholder:text-[#A4A8AF] dark:placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                  />
                </div>

                {/* Primer apellido opcional */}
                <div>
                  <label
                    htmlFor="full-verify-surname"
                    className="block text-[12px] text-[#7D828A] dark:text-[#9CA3AF] mb-1.5"
                  >
                    Primer apellido (opcional)
                  </label>
                  <input
                    id="full-verify-surname"
                    data-testid="full-verify-surname-input"
                    type="text"
                    value={primerApellido}
                    onChange={(e) => setPrimerApellido(e.target.value.slice(0, 60))}
                    placeholder="Para licencia"
                    autoComplete="off"
                    className="w-full h-[42px] px-4 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[13.5px] text-[#222222] dark:text-white placeholder:text-[#A4A8AF] dark:placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                  />
                </div>
              </div>

              {/* Ley 1581 Privacy Lock Note */}
              <div className="flex items-start gap-2 pt-0.5 text-[11px] text-[#9A9FA6] dark:text-[#9CA3AF] leading-[1.4]">
                <Lock className="w-3.5 h-3.5 text-[#A4A8AF] dark:text-[#9CA3AF] shrink-0 mt-0.5" />
                <p>
                  Tu documento nunca se almacena en texto plano ni se registra en logs; solo se consulta de forma cifrada (Ley 1581 de 2012).
                </p>
              </div>
            </div>

            {/* Consentimiento Ley 1581 + CTA */}
            <div className="px-1 space-y-3.5 pt-0.5">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <span className="relative mt-0.5 shrink-0">
                  <input
                    type="checkbox"
                    data-testid="full-verify-consent"
                    checked={consentChecked}
                    onChange={(e) => {
                      setConsentChecked(e.target.checked);
                      setFormError(null);
                    }}
                    className="peer sr-only"
                  />
                  <span className="w-5 h-5 rounded-[6px] border border-[#D4D7DC] dark:border-white/20 bg-white dark:bg-[#23262E] peer-checked:bg-[#B5ED33] peer-checked:border-[#94CC16] flex items-center justify-center transition-colors">
                    {consentChecked && (
                      <Check className="w-3.5 h-3.5 text-[#1D2215] stroke-[2.8]" />
                    )}
                  </span>
                </span>
                <span className="text-[12px] text-[#7D828A] dark:text-[#9CA3AF] leading-[1.45]">
                  Autorizo consultar esta placa y documento en fuentes oficiales conforme a la Ley 1581 de 2012 (Habeas Data Colombia).
                </span>
              </label>

              {formError && (
                <div
                  role="alert"
                  data-testid="full-verify-form-error"
                  className="rounded-[14px] bg-[#FEF2F2] dark:bg-rose-950/60 border border-[#FECACA] dark:border-rose-500/40 px-3.5 py-2.5 text-[12px] text-[#B91C1C] dark:text-rose-200 font-medium flex items-center gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <button
                type="submit"
                data-testid="full-verify-submit-btn"
                disabled={loading}
                className="w-full min-h-[48px] px-5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] active:scale-[0.99] disabled:opacity-60 text-[#1D2215] font-bold font-display text-[14.5px] tracking-[0.04em] uppercase shadow-[0_6px_18px_rgba(181,237,51,0.38)] flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#1D2215]" />
                    <span>CONSULTANDO FUENTES...</span>
                  </>
                ) : (
                  <span>VERIFICAR VEHÍCULO COMPLETO</span>
                )}
              </button>
            </div>
          </form>
        )}

        {/* Non-OK API Response Banner */}
        {response && response.status !== 'ok' && (
          <div
            role="status"
            data-testid="full-verify-api-status"
            className={`rounded-[22px] p-4 sm:p-5 ${
              response.status === 'pending_credentials'
                ? 'bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] shadow-[0_2px_12px_rgba(0,0,0,0.03)]'
                : 'bg-[#FEF2F2] dark:bg-rose-950/55 border border-[#FECACA] dark:border-rose-500/40'
            }`}
          >
            <div className="flex items-start gap-3">
              {response.status === 'pending_credentials' ? (
                <Info className="w-5 h-5 text-[#2B2B2B] dark:text-[#B5ED33] shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-[#EF3B19] shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <h3 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                  {response.status === 'pending_credentials'
                    ? 'Integración lista · Falta activar PLACAPI_API_KEY'
                    : response.status === 'invalid_request'
                      ? 'Revisa los datos ingresados'
                      : response.status === 'not_found'
                        ? 'Sin registros encontrados en fuente oficial'
                        : response.status === 'credits_exhausted'
                          ? 'Límite de créditos alcanzado'
                          : response.status === 'rate_limited'
                            ? 'Límite temporal de solicitudes alcanzado'
                            : 'El servicio de verificación no respondió en este intento'}
                </h3>
                <p className="text-[12.5px] text-[#4B5563] dark:text-[#CBD0D8] leading-relaxed">
                  {response.message}
                </p>
                <p className="text-[11.5px] text-[#6B7280] dark:text-[#9CA3AF] pt-1">
                  Placa validada:{' '}
                  <span className="font-mono font-semibold text-[#1F1F1F] dark:text-white">{response.plate}</span> · Documento:{' '}
                  <span className="font-mono">{response.maskedDocument}</span>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB B (PRE-QUERY): ¿QUÉ INCLUYE EL INFORME? (Dark Troppa concave-notched cards) */}
        {!bundle && preQueryTab === 'incluye' && (
          <section
            aria-label="Fuentes incluidas en la Consulta Troppa"
            className="rounded-[22px] bg-[#2B2B2B] text-white p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium tracking-[0.04em] text-[#B5ED33] uppercase">
                  ¿QUÉ INCLUYE TU INFORME?
                </p>
                <h3 className="text-[19px] sm:text-[22px] font-bold font-display tracking-[-0.02em] text-white mt-0.5">
                  Todo en una sola consulta
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreQueryTab('consulta')}
                className="min-h-[34px] px-3.5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2215] text-[12px] font-bold whitespace-nowrap cursor-pointer"
              >
                Consultar
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3.5">
              {INCLUDED_SOURCES_PREVIEW.map((src) => (
                <TroppaNotchedFeatureCard
                  key={`${src.line1}-${src.line2Lime}`}
                  icon={src.icon}
                  line1={src.line1}
                  line2Lime={src.line2Lime}
                  description={src.detail}
                  onClick={() => setPreQueryTab('consulta')}
                />
              ))}
            </div>
          </section>
        )}

        {/* LIVE FULL BUNDLE REPORT */}
        {bundle && (
          <div data-testid="full-verify-report" className="space-y-3.5">
            {/* Top Identity & Sync Summary Card */}
            <section className="rounded-[22px] bg-[#2B2B2B] text-white p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div>
                  <p className="text-[11.5px] text-white/70 font-medium">
                    Reporte consolidado · Placa {bundle.plate}
                    {bundle.vehicle.claseVehiculo ? ` · ${bundle.vehicle.claseVehiculo}` : ''}
                    {bundle.picoYPlaca.digitoPlaca ? ` · Dígito evaluado ${bundle.picoYPlaca.digitoPlaca}` : ''}
                  </p>
                  <h3 className="text-[19px] sm:text-[21px] font-bold tracking-[-0.02em] mt-0.5">
                    {[bundle.vehicle.marca, bundle.vehicle.linea, bundle.vehicle.modelo]
                      .filter(Boolean)
                      .join(' ') || `Vehículo ${bundle.plate}`}
                  </h3>
                  <p className="text-[12px] text-white/75 mt-1">
                    {[
                      bundle.vehicle.color,
                      bundle.vehicle.tipoServicio,
                      bundle.vehicle.estadoVehiculo ? `Estado RUNT: ${bundle.vehicle.estadoVehiculo}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Registro verificado'}
                  </p>
                </div>

                {onSyncBundleToGarage && (
                  <button
                    type="button"
                    data-testid="full-verify-sync-btn"
                    onClick={handleSyncToGarage}
                    className="min-h-[42px] px-4 rounded-full bg-[#B5ED33] hover:bg-[#A8E026] text-[#1D2215] text-[13px] font-bold flex items-center justify-center gap-2 shrink-0 transition-colors cursor-pointer"
                  >
                    {syncedFeedback ? (
                      <>
                        <Check className="w-4 h-4 stroke-[2.5]" />
                        <span>Sincronizado en Troppa</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-4 h-4" />
                        <span>Guardar en mi vehículo</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Key Highlights / Alerts */}
              {alertSummary && alertSummary.highlights.length > 0 ? (
                <div className="rounded-[14px] bg-white/10 border border-white/10 px-3.5 py-2.5 space-y-1">
                  <p className="text-[11.5px] font-semibold text-[#B5ED33]">
                    Hallazgos clave detectados
                  </p>
                  <ul className="space-y-1 text-[12.5px] text-white/95">
                    {alertSummary.highlights.map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#EF3B19] shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="rounded-[14px] bg-white/10 px-3.5 py-2.5 flex items-center gap-2 text-[12.5px] text-white/90">
                  <CheckCircle2 className="w-4 h-4 text-[#B5ED33] shrink-0" />
                  <span>
                    {bundle.intelligence?.isPartial ||
                    bundle.intelligence?.obligations.fines.confirmedClear === null ||
                    bundle.intelligence?.historyAndRisks.accidentsAndClaims.confirmedClear === null ||
                    bundle.intelligence?.historyAndRisks.liensAndEmbargoes.confirmedClear === null
                      ? 'Resultado parcial: sin alertas en las fuentes verificadas; algunas fuentes no confirmaron antecedentes.'
                      : 'Sin alertas críticas reportadas en limitaciones, pérdidas totales o deuda SIMIT.'}
                  </span>
                </div>
              )}

              {((bundle.sourceNotices && bundle.sourceNotices.length > 0) ||
                bundle.intelligence?.isPartial ||
                (bundle.intelligence?.inconsistencies &&
                  bundle.intelligence.inconsistencies.length > 0)) && (
                <div
                  data-testid="full-verify-source-notices"
                  className="rounded-[14px] bg-[#FEF2F2]/15 border border-white/15 px-3.5 py-2.5 space-y-1 text-[12px] text-white/90"
                >
                  <p className="font-semibold text-[#FDE68A]">
                    {bundle.intelligence?.isPartial
                      ? 'Resultado parcial · Novedades en fuentes oficiales consultadas'
                      : 'Novedades en fuentes oficiales consultadas'}
                  </p>
                  <ul className="space-y-0.5">
                    {(bundle.sourceNotices ?? []).map((notice, idx) => (
                      <li key={`${notice.source}-${idx}`}>
                        <span className="font-semibold">{notice.source}:</span> {notice.message}
                      </li>
                    ))}
                    {(bundle.intelligence?.inconsistencies ?? []).map((inc) => (
                      <li key={inc.id}>
                        <span className="font-semibold">Inconsistencia ({inc.label}):</span> {inc.summary}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

              {/* TAB 1: VEHÍCULO, SEÑALES, SERVICIO PÚBLICO Y TRÁMITES */}
              {activeTab === 'vehiculo' && (
                <div className="space-y-3.5">
                  {/* Normalización alert */}
                  {bundle.vehicle.normalizacion?.tieneDeficiencia && (
                    <div className="rounded-[18px] bg-[#FEF2F2] border border-[#FECACA] p-4 flex items-start gap-3">
                      <FileWarning className="w-5 h-5 text-[#EF3B19] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-[13.5px] font-bold text-[#991B1B]">
                          Deficiencia de matrícula / Normalización RUNT
                        </p>
                        <p className="text-[12.5px] text-[#7F1D1D] mt-0.5">
                          {[
                            bundle.vehicle.normalizacion.estado,
                            bundle.vehicle.normalizacion.descripcion,
                            bundle.vehicle.normalizacion.fecha,
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'El registro marca un proceso de normalización pendiente.'}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Core RUNT & Dynamic Specs */}
                  <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Car className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                      <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                        Ficha técnica del registro RUNT
                      </h4>
                    </div>
                    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 text-[12.5px]">
                      {[
                        ['Marca / Línea', [bundle.vehicle.marca, bundle.vehicle.linea].filter(Boolean).join(' ')],
                        ['Modelo / Color', [bundle.vehicle.modelo, bundle.vehicle.color].filter(Boolean).join(' · ')],
                        ['Clase / Servicio', [bundle.vehicle.claseVehiculo, bundle.vehicle.tipoServicio].filter(Boolean).join(' · ')],
                        ['Carrocería', bundle.vehicle.carroceria],
                        ['Cilindraje', bundle.vehicle.cilindraje ? `${bundle.vehicle.cilindraje} cc` : null],
                        ['Combustible', bundle.vehicle.combustible],
                        ['Organismo tránsito', bundle.vehicle.organismoTransito],
                        ['Fecha matrícula', bundle.vehicle.fechaMatricula],
                        ['Licencia de tránsito', bundle.vehicle.numeroLicenciaTransito],
                        ['Capacidad carga', bundle.vehicle.capacidadCargaKg !== null ? `${bundle.vehicle.capacidadCargaKg} kg` : null],
                        ['Peso bruto', bundle.vehicle.pesoBrutoKg !== null ? `${bundle.vehicle.pesoBrutoKg} kg` : null],
                        ['Ejes / Llantas', bundle.vehicle.ejes !== null || bundle.vehicle.llantas !== null ? `${bundle.vehicle.ejes ?? '—'} ejes · ${bundle.vehicle.llantas ?? '—'} llantas` : null],
                        ['Pasajeros / Puertas', bundle.vehicle.pasajeros !== null || bundle.vehicle.puertas !== null ? `${bundle.vehicle.pasajeros ?? '—'} pas. · ${bundle.vehicle.puertas ?? '—'} puertas` : null],
                        ['Nro. Serie (enmascarado)', bundle.vehicle.maskedNumeroSerie],
                        ['Nro. Motor (enmascarado)', bundle.vehicle.maskedNumeroMotor],
                        ['Nro. Chasis / VIN', bundle.vehicle.maskedVin ?? bundle.vehicle.maskedNumeroChasis],
                      ].map(([label, val]) => (
                        <div key={String(label)} className="min-w-0">
                          <dt className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] font-medium">{label}</dt>
                          <dd className="text-[#1F1F1F] dark:text-white font-semibold mt-0.5 break-words">
                            {val || 'No reportado'}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  {/* Señales del registro */}
                  <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3">
                    <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                      Señales especiales del registro
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          ['Regrabados', bundle.vehicle.signals.regrabados],
                          ['Repotenciado', bundle.vehicle.signals.repotenciado],
                          ['Importado', bundle.vehicle.signals.importado],
                          ['Vehículo enseñanza', bundle.vehicle.signals.vehiculoEnsenanza],
                          ['Antiguo / Clásico', bundle.vehicle.signals.antiguoClasico],
                          ['Seguridad del Estado', bundle.vehicle.signals.seguridadEstado],
                        ] as Array<[string, boolean | string | null]>
                      ).map(([label, value]) => {
                        const flagged = isSignalFlagged(value);
                        return (
                          <div
                            key={label}
                            className={`rounded-[14px] px-3 py-2.5 border ${
                              flagged
                                ? 'bg-[#FFFBEB] border-[#FDE68A]'
                                : 'bg-[#F7F8F9] dark:bg-[#191C22] border-black/[0.04]'
                            }`}
                          >
                            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">{label}</p>
                            <p className="text-[13px] font-semibold text-[#1F1F1F] dark:text-white mt-0.5">
                              {formatSignalValue(value)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Servicio Público: Tarjeta de Operación y Pólizas RC */}
                  {(bundle.vehicle.tarjetaOperacion || bundle.vehicle.polizasRc.length > 0) && (
                    <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3.5">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                        <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                          Servicio público · Tarjeta de operación y Pólizas RC
                        </h4>
                      </div>

                      {bundle.vehicle.tarjetaOperacion && (
                        <div className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] p-3.5 text-[12.5px] space-y-1">
                          <p className="font-semibold text-[#1F1F1F] dark:text-white">
                            Tarjeta Nro. {bundle.vehicle.tarjetaOperacion.numero || 'No reportado'}
                            {bundle.vehicle.tarjetaOperacion.estado ? ` · ${bundle.vehicle.tarjetaOperacion.estado}` : ''}
                          </p>
                          <p className="text-[#4B5563] dark:text-[#CBD0D8]">
                            {[
                              bundle.vehicle.tarjetaOperacion.empresa,
                              bundle.vehicle.tarjetaOperacion.modalidad,
                              bundle.vehicle.tarjetaOperacion.radioAccion,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'Sin detalles de empresa/modalidad'}
                          </p>
                          <p className="text-[11.5px] text-[#6B7280] dark:text-[#9CA3AF]">
                            Expedición: {bundle.vehicle.tarjetaOperacion.fechaExpedicion || '—'} · Vence:{' '}
                            {bundle.vehicle.tarjetaOperacion.fechaVencimiento || '—'}
                          </p>
                        </div>
                      )}

                      {bundle.vehicle.polizasRc.length > 0 && (
                        <div className="space-y-2.5">
                          {bundle.vehicle.polizasRc.map((poliza, idx) => (
                            <div
                              key={`${poliza.numeroPoliza ?? idx}`}
                              className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] p-3.5 text-[12.5px] space-y-1.5"
                            >
                              <p className="font-semibold text-[#1F1F1F] dark:text-white">
                                {poliza.tipo || 'Póliza RC'} · {poliza.aseguradora || 'Aseguradora no reportada'}
                              </p>
                              <p className="text-[11.5px] text-[#5F646D] dark:text-[#9CA3AF]">
                                Póliza {poliza.numeroPoliza || '—'} · {poliza.estado || 'Sin estado'} · Vence:{' '}
                                {poliza.fechaVencimiento || '—'}
                              </p>
                              {poliza.amparos.length > 0 && (
                                <ul className="pt-1 border-t border-black/[0.06] space-y-1 text-[11.5px] text-[#374151] dark:text-[#D1D5DB]">
                                  {poliza.amparos.map((amp, aIdx) => (
                                    <li key={`${amp.nombre}-${aIdx}`} className="flex items-center justify-between gap-2">
                                      <span>{amp.nombre}</span>
                                      <span className="font-medium tabular-nums">
                                        {amp.valorAsegurado !== null ? formatCopCurrency(amp.valorAsegurado) : amp.deducible || 'Incluido'}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Histórico de Trámites RUNT */}
                  <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                        <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                          Histórico de trámites RUNT
                        </h4>
                      </div>
                      <span className="text-[12px] text-[#5F646D] dark:text-[#9CA3AF] tabular-nums">
                        {bundle.vehicle.tramites.length} registro(s)
                      </span>
                    </div>

                    {bundle.traspaso && (
                      <div className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] px-3.5 py-2.5 text-[12px] space-y-1">
                        <p className="font-semibold text-[#1F1F1F] dark:text-white">
                          Traspaso:{' '}
                          {bundle.traspaso.aptoTraspaso === true
                            ? 'Apto sin bloqueos reportados'
                            : bundle.traspaso.aptoTraspaso === false
                              ? 'Presenta bloqueos o novedades para traspaso'
                              : 'Verificar bloqueos en RUNT'}
                          {bundle.traspaso.historicoPropietarios !== null
                            ? ` · Propietarios históricos: ${bundle.traspaso.historicoPropietarios}`
                            : ''}
                          {bundle.traspaso.traspasosCount > 0
                            ? ` · ${bundle.traspaso.traspasosCount} traspaso(s)`
                            : ''}
                        </p>
                        {bundle.traspaso.bloqueos.length > 0 && (
                          <p className="text-[#B91C1C] dark:text-rose-300">
                            Bloqueos: {bundle.traspaso.bloqueos.join(' · ')}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Historial anónimo de propietarios (Verifik complementario · Ley 1581) */}
                    {bundle.propietarios?.available && (
                      <div className="space-y-2 pt-1">
                        <div className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] px-3.5 py-2.5 text-[12px] space-y-1">
                          <p className="font-semibold text-[#1F1F1F] dark:text-white">
                            Propietarios registrados: {bundle.propietarios.ownersCount ?? bundle.propietarios.ownersHistory.length}
                            {bundle.propietarios.ownershipChangesCount !== null
                              ? ` · Cambios de propietario: ${bundle.propietarios.ownershipChangesCount}`
                              : ''}
                            {bundle.propietarios.financingHistory.length > 0
                              ? ` · Financiaciones: ${bundle.propietarios.financingHistory.length}`
                              : ''}
                            {bundle.propietarios.pledgesHistory.length > 0
                              ? ` · Prendas: ${bundle.propietarios.pledgesHistory.length}`
                              : ''}
                          </p>
                          <p className="text-[11px] text-[#5F646D] dark:text-[#9CA3AF]">
                            {bundle.propietarios.privacyNotice}
                          </p>
                        </div>

                        {bundle.propietarios.ownersHistory.length > 0 && (
                          <ol className="space-y-2">
                            {bundle.propietarios.ownersHistory.map((owner) => {
                              const hasFinancing = Boolean(
                                owner.financingType || owner.financialEntity || owner.financingMonths
                              );
                              const hasPledge = Boolean(owner.pledgeStatus || owner.pledgeActive === true);
                              return (
                                <li
                                  key={`owner-${owner.order}-${owner.acquisitionDate ?? 'na'}`}
                                  className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                                >
                                  <div className="space-y-0.5">
                                    <p className="text-[13px] font-semibold text-[#1F1F1F] dark:text-white">
                                      {owner.label}
                                      {owner.isCurrent && !owner.label.toLowerCase().includes('actual')
                                        ? ' · Actual'
                                        : ''}
                                      {owner.ownerCategory === 'persona_juridica'
                                        ? ' · Persona jurídica'
                                        : owner.ownerCategory === 'persona_natural'
                                          ? ' · Persona natural'
                                          : ''}
                                    </p>
                                    <p className="text-[11.5px] text-[#5F646D] dark:text-[#9CA3AF]">
                                      {[
                                        hasFinancing
                                          ? `Financiación${owner.financingType ? `: ${owner.financingType}` : ''}${owner.financialEntity ? ` (${owner.financialEntity})` : ''}${owner.financingMonths ? ` · ${owner.financingMonths} meses` : ''}`
                                          : null,
                                        hasPledge
                                          ? `Prenda${owner.pledgeStatus ? `: ${owner.pledgeStatus}` : ''}`
                                          : null,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ') || 'Sin financiación ni prenda reportada en este periodo'}
                                    </p>
                                  </div>
                                  <div className="text-[11.5px] sm:text-right text-[#4B5563] dark:text-[#CBD0D8] tabular-nums shrink-0">
                                    <p className="font-semibold text-[#1F1F1F] dark:text-white">
                                      {owner.acquisitionDate || 'Sin fecha'} →{' '}
                                      {owner.endDate || (owner.isCurrent ? 'Vigente' : 'Sin fecha')}
                                    </p>
                                    {owner.duration?.label && <p>Permanencia: {owner.duration.label}</p>}
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        )}
                      </div>
                    )}

                    {bundle.vehicle.tramites.length === 0 ? (
                      <p className="text-[12.5px] text-[#6B7280] dark:text-[#9CA3AF]">
                        No se reportaron trámites históricos (traspasos, cambios de color o servicio) para esta placa.
                      </p>
                    ) : (
                      <ol className="space-y-2">
                        {bundle.vehicle.tramites.map((tramite, idx) => (
                          <li
                            key={`${tramite.tipo}-${tramite.fecha ?? idx}`}
                            className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                          >
                            <div>
                              <p className="text-[13px] font-semibold text-[#1F1F1F] dark:text-white">
                                {tramite.tipo}
                              </p>
                              <p className="text-[11.5px] text-[#5F646D] dark:text-[#9CA3AF]">
                                {[tramite.organismo, tramite.detalle].filter(Boolean).join(' · ') || 'Sin organismo reportado'}
                              </p>
                            </div>
                            <div className="text-[11.5px] sm:text-right text-[#4B5563] dark:text-[#CBD0D8] tabular-nums shrink-0">
                              <p className="font-semibold text-[#1F1F1F] dark:text-white">{tramite.fecha || 'Sin fecha'}</p>
                              {tramite.estado && <p>{tramite.estado}</p>}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: SOAT Y TECNOMECÁNICA (VIGENTE + HISTÓRICO) */}
              {activeTab === 'soat_rtm' && (
                <div className="space-y-3.5">
                  {/* SOAT */}
                  <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                      <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                        SOAT · Vigente e histórico ({bundle.soat.historico.length})
                      </h4>
                    </div>

                    {bundle.soat.vigente ? (
                      <div className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] border border-black/[0.05] p-3.5 text-[12.5px] space-y-1">
                        <p className="font-bold text-[#1F1F1F] dark:text-white">
                          {bundle.soat.vigente.aseguradora || 'Aseguradora no reportada'} ·{' '}
                          {bundle.soat.vigente.estado || 'Registrado'}
                        </p>
                        <p className="text-[#4B5563] dark:text-[#CBD0D8] tabular-nums">
                          Póliza: {bundle.soat.vigente.numeroPoliza || '—'} · Vigencia:{' '}
                          {bundle.soat.vigente.fechaInicio || '—'} a {bundle.soat.vigente.fechaVencimiento || '—'}
                        </p>
                      </div>
                    ) : (
                      <p className="text-[12.5px] text-[#6B7280] dark:text-[#9CA3AF]">No se reporta póliza SOAT vigente.</p>
                    )}

                    {bundle.soat.historico.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[11.5px] font-semibold text-[#5F646D] dark:text-[#9CA3AF]">
                          Todas las vigencias registradas
                        </p>
                        {bundle.soat.historico.map((item, idx) => (
                          <div
                            key={`${item.numeroPoliza ?? idx}`}
                            className="rounded-[12px] bg-[#F7F8F9] dark:bg-[#191C22] px-3 py-2 text-[12px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                          >
                            <span className="font-medium text-[#1F1F1F] dark:text-white">
                              {item.aseguradora || 'SOAT'} · {item.numeroPoliza || 'Sin póliza'}
                            </span>
                            <span className="text-[#5F646D] dark:text-[#9CA3AF] tabular-nums">
                              {item.fechaInicio || '—'} → {item.fechaVencimiento || '—'}
                              {item.estado ? ` · ${item.estado}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* RTM */}
                  <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                      <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                        Revisión Tecnomecánica · Vigente e histórico ({bundle.rtm.historico.length})
                      </h4>
                    </div>

                    {bundle.rtm.vigente ? (
                      <div className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] border border-black/[0.05] p-3.5 text-[12.5px] space-y-1">
                        <p className="font-bold text-[#1F1F1F] dark:text-white">
                          {bundle.rtm.vigente.cda || 'CDA no reportado'} ·{' '}
                          {bundle.rtm.vigente.estado || (bundle.rtm.vigente.vigente ? 'Vigente' : 'Registrado')}
                        </p>
                        <p className="text-[#4B5563] dark:text-[#CBD0D8] tabular-nums">
                          Certificado: {bundle.rtm.vigente.numeroCertificado || '—'} · Expedición:{' '}
                          {bundle.rtm.vigente.fechaExpedicion || '—'} · Vence: {bundle.rtm.vigente.fechaVencimiento || '—'}
                        </p>
                      </div>
                    ) : (
                      <p className="text-[12.5px] text-[#6B7280] dark:text-[#9CA3AF]">No se reporta certificado RTM vigente.</p>
                    )}

                    {bundle.rtm.historico.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[11.5px] font-semibold text-[#5F646D] dark:text-[#9CA3AF]">
                          Todas las revisiones registradas
                        </p>
                        {bundle.rtm.historico.map((item, idx) => (
                          <div
                            key={`${item.numeroCertificado ?? idx}`}
                            className="rounded-[12px] bg-[#F7F8F9] dark:bg-[#191C22] px-3 py-2 text-[12px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                          >
                            <span className="font-medium text-[#1F1F1F] dark:text-white">
                              {item.cda || 'CDA'} · {item.numeroCertificado || 'Sin certificado'}
                            </span>
                            <span className="text-[#5F646D] dark:text-[#9CA3AF] tabular-nums">
                              Vence: {item.fechaVencimiento || '—'}
                              {item.estado ? ` · ${item.estado}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: SIMIT Y ANTECEDENTES */}
              {activeTab === 'simit_antecedentes' && (
                <div className="space-y-3.5">
                  {/* SIMIT */}
                  <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Scale className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                        <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                          Comparendos SIMIT ({bundle.simit.comparendos.length})
                        </h4>
                      </div>
                      <span className="text-[13px] font-bold text-[#1F1F1F] dark:text-white tabular-nums">
                        Total: {formatCopCurrency(bundle.simit.totalDeuda)}
                      </span>
                    </div>

                    {bundle.simit.comparendos.length === 0 ? (
                      <p className="text-[12.5px] text-[#5F646D] dark:text-[#9CA3AF]">
                        Sin comparendos o multas pendientes reportadas en SIMIT.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {bundle.simit.comparendos.map((comp) => {
                          const associationLabel = [
                            comp.asociadaPlaca ? 'Asociado a esta placa' : null,
                            comp.asociadaDocumento ? 'Asociado al documento consultado' : null,
                          ]
                            .filter(Boolean)
                            .join(' · ');

                          return (
                            <div
                              key={comp.numero}
                              className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] border border-black/[0.05] p-3.5 space-y-1.5 text-[12.5px]"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-bold text-[#1F1F1F] dark:text-white">
                                  #{comp.numero} {comp.codigoInfraccion ? `· ${comp.codigoInfraccion}` : ''}
                                </p>
                                <p className="font-bold text-[#EF3B19] tabular-nums">
                                  {formatCopCurrency(comp.valorPagar)}
                                </p>
                              </div>
                              <p className="text-[#374151] dark:text-[#D1D5DB]">{comp.descripcion}</p>
                              <p className="text-[11.5px] text-[#5F646D] dark:text-[#9CA3AF]">
                                {[
                                  comp.secretaria,
                                  comp.departamento,
                                  comp.fecha,
                                  comp.estadoCartera ? `Cartera: ${comp.estadoCartera}` : comp.estado,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                              {associationLabel && (
                                <p className="text-[11.5px] font-semibold text-[#1F1F1F] dark:text-white">
                                  {associationLabel}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Acuerdos de pago */}
                    {bundle.simit.acuerdosPago.length > 0 && (
                      <div className="pt-2 border-t border-black/[0.06] space-y-2">
                        <p className="text-[12.5px] font-bold text-[#1F1F1F] dark:text-white">
                          Acuerdos de pago ({bundle.simit.acuerdosPago.length})
                        </p>
                        {bundle.simit.acuerdosPago.map((acuerdo, idx) => (
                          <div
                            key={`${acuerdo.numeroAcuerdo ?? idx}`}
                            className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] p-3 text-[12px] space-y-1"
                          >
                            <p className="font-semibold text-[#1F1F1F] dark:text-white">
                              Acuerdo {acuerdo.numeroAcuerdo || '—'} · {acuerdo.secretaria || 'Secretaría'}
                              {acuerdo.estado ? ` · ${acuerdo.estado}` : ''}
                            </p>
                            <p className="text-[#5F646D] dark:text-[#9CA3AF] tabular-nums">
                              Saldo: {formatCopCurrency(acuerdo.saldoPendiente)} · Cuotas pendientes:{' '}
                              {acuerdo.cuotasPendientes ?? '—'}
                              {acuerdo.proximaCuota ? ` · Próxima cuota: ${acuerdo.proximaCuota}` : ''}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Antecedentes y Embargos */}
                  <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                      <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                        Antecedentes, embargos y limitaciones
                      </h4>
                    </div>

                    {bundle.antecedentes.embargos.length === 0 ? (
                      <p className="text-[12.5px] text-[#5F646D] dark:text-[#9CA3AF]">
                        No figuran embargos ni limitaciones judiciales registradas en el RUNT.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {bundle.antecedentes.embargos.map((emb, idx) => (
                          <div
                            key={`${emb.documento ?? idx}`}
                            className="rounded-[14px] bg-[#FEF2F2] border border-[#FECACA] p-3.5 text-[12.5px] space-y-1"
                          >
                            <p className="font-bold text-[#991B1B]">
                              {emb.tipo} {emb.estado ? `· ${emb.estado}` : ''}
                            </p>
                            <p className="text-[#7F1D1D]">
                              Oficio / Documento: <span className="font-mono font-semibold">{emb.documento || 'No reportado'}</span>
                              {emb.entidad ? ` · ${emb.entidad}` : ''}
                              {emb.fecha ? ` · ${emb.fecha}` : ''}
                            </p>
                            {emb.detalle && <p className="text-[12px] text-[#7F1D1D]">{emb.detalle}</p>}
                          </div>
                        ))}
                      </div>
                    )}

                    {bundle.antecedentes.prendas.length > 0 && (
                      <p className="text-[12.5px] text-[#374151] dark:text-[#D1D5DB]">
                        <span className="font-semibold text-[#1F1F1F] dark:text-white">Prendas / Gravámenes:</span>{' '}
                        {bundle.antecedentes.prendas.join(' · ')}
                      </p>
                    )}

                    {bundle.antecedentes.reportesHurto && (
                      <p className="text-[12.5px] text-[#374151] dark:text-[#D1D5DB]">
                        <span className="font-semibold text-[#1F1F1F] dark:text-white">Reporte de hurto:</span>{' '}
                        {bundle.antecedentes.reportesHurto}
                      </p>
                    )}

                    {/* Historial de financiación y prendas (Verifik complementario) */}
                    {bundle.propietarios?.available &&
                      (bundle.propietarios.financingHistory.length > 0 ||
                        bundle.propietarios.pledgesHistory.length > 0) && (
                        <div className="pt-2 border-t border-black/[0.06] space-y-2">
                          <p className="text-[12.5px] font-bold text-[#1F1F1F] dark:text-white">
                            Historial de financiación y prendas ({bundle.propietarios.financingHistory.length + bundle.propietarios.pledgesHistory.length})
                          </p>
                          {bundle.propietarios.financingHistory.map((fin, idx) => (
                            <div
                              key={`fin-${fin.ownerOrder}-${idx}`}
                              className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] p-3 text-[12px] space-y-0.5"
                            >
                              <p className="font-semibold text-[#1F1F1F] dark:text-white">
                                Financiación · Propietario #{fin.ownerOrder}
                                {fin.financingType ? ` · ${fin.financingType}` : ''}
                              </p>
                              <p className="text-[#5F646D] dark:text-[#9CA3AF] tabular-nums">
                                {[
                                  fin.financialEntity,
                                  fin.financingMonths ? `Plazo: ${fin.financingMonths} meses` : null,
                                  fin.startDate ? `Desde ${fin.startDate}` : null,
                                  fin.endDate ? `hasta ${fin.endDate}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'Entidad no especificada'}
                              </p>
                            </div>
                          ))}
                          {bundle.propietarios.pledgesHistory.map((pledge, idx) => (
                            <div
                              key={`pledge-${pledge.ownerOrder}-${idx}`}
                              className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] p-3 text-[12px] space-y-0.5"
                            >
                              <p className="font-semibold text-[#1F1F1F] dark:text-white">
                                Prenda · Propietario #{pledge.ownerOrder}
                                {pledge.status ? ` · ${pledge.status}` : ''}
                              </p>
                              <p className="text-[#5F646D] dark:text-[#9CA3AF] tabular-nums">
                                {[
                                  pledge.financialEntity,
                                  pledge.startDate ? `Desde ${pledge.startDate}` : null,
                                  pledge.endDate ? `hasta ${pledge.endDate}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'Sin entidad financiera reportada'}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                  </div>
                </div>
              )}

              {/* TAB 4: SINIESTROS (ASEGURADORAS) */}
              {activeTab === 'siniestros' && (
                <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3.5">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                    <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                      Historial de siniestros ante aseguradoras
                    </h4>
                  </div>

                  {!bundle.siniestros.available ? (
                    <div className="rounded-[14px] bg-[#FFFBEB] border border-[#FDE68A] p-3.5 text-[12.5px] text-[#78350F] space-y-1">
                      <p className="font-bold">
                        Fuente complementaria de siniestros temporalmente sin respuesta
                        {bundle.siniestros.errorCode ? ` (${bundle.siniestros.errorCode})` : ''}
                      </p>
                      <p>
                        {bundle.siniestros.errorMessage ||
                          'El resto de las fuentes del vehículo fueron consultadas y entregadas con normalidad.'}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div
                        className={`rounded-[14px] p-3.5 border text-[13px] ${
                          bundle.siniestros.perdidaTotal
                            ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                            : 'bg-[#F7F8F9] dark:bg-[#191C22] border-black/[0.05] text-[#1F1F1F] dark:text-white'
                        }`}
                      >
                        <p className="font-bold">
                          {bundle.siniestros.perdidaTotal
                            ? 'Registra pérdida total en aseguradoras'
                            : 'No figura pérdida total en aseguradoras'}
                        </p>
                        <p className="text-[12px] mt-0.5 opacity-85">
                          Reclamaciones registradas: {bundle.siniestros.totalReclamaciones}
                        </p>
                      </div>

                      {bundle.siniestros.reclamaciones.length > 0 && (
                        <div className="space-y-2">
                          {bundle.siniestros.reclamaciones.map((rec, idx) => (
                            <div
                              key={`${rec.fecha ?? idx}-${rec.tipo ?? 'rec'}`}
                              className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] p-3.5 text-[12.5px] space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-semibold text-[#1F1F1F] dark:text-white">
                                  {rec.tipo || (rec.perdidaTotal ? 'Pérdida total' : 'Reparación indemnizada')}
                                </p>
                                <span className="font-semibold tabular-nums text-[#1F1F1F] dark:text-white">
                                  {rec.valorIndemnizado !== null
                                    ? formatCopCurrency(rec.valorIndemnizado)
                                    : rec.fecha || '—'}
                                </span>
                              </div>
                              <p className="text-[11.5px] text-[#5F646D] dark:text-[#9CA3AF]">
                                {[rec.aseguradora, rec.amparo, rec.fecha].filter(Boolean).join(' · ') || 'Sin detalle adicional'}
                              </p>
                              {rec.descripcion && (
                                <p className="text-[12px] text-[#374151] dark:text-[#D1D5DB]">{rec.descripcion}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  {/* Mandatory Disclaimer */}
                  <p className="text-[11.5px] text-[#5F646D] dark:text-[#9CA3AF] leading-relaxed border-t border-black/[0.06] pt-3">
                    {bundle.siniestros.disclaimer}
                  </p>
                </div>
              )}

              {/* TAB 5: FASECOLDA (38 CAMPOS) E IMPUESTO */}
              {activeTab === 'fasecolda_impuesto' && (
                <div className="space-y-3.5">
                  {/* Fasecolda */}
                  <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                        <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                          Avalúo y ficha técnica Fasecolda
                        </h4>
                      </div>
                      {bundle.fasecolda.valorComercial !== null && (
                        <span className="text-[15px] font-bold text-[#1F1F1F] dark:text-white tabular-nums">
                          {formatCopCurrency(bundle.fasecolda.valorComercial)}
                        </span>
                      )}
                    </div>

                    <p className="text-[12.5px] text-[#4B5563] dark:text-[#CBD0D8]">
                      Código: <span className="font-mono font-semibold text-[#1F1F1F] dark:text-white">{bundle.fasecolda.codigo || 'No reportado'}</span>
                      {bundle.fasecolda.origen ? ` · Origen: ${bundle.fasecolda.origen}` : ''}
                      {bundle.fasecolda.referencia ? ` · ${bundle.fasecolda.referencia}` : ''}
                    </p>

                    {bundle.fasecolda.fichaTecnica.length > 0 ? (
                      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 pt-2 border-t border-black/[0.06] text-[12px]">
                        {bundle.fasecolda.fichaTecnica.map((field) => (
                          <div key={field.key} className="min-w-0">
                            <dt className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">{field.label}</dt>
                            <dd className="font-semibold text-[#1F1F1F] dark:text-white break-words mt-0.5">
                              {field.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="text-[12px] text-[#6B7280] dark:text-[#9CA3AF]">
                        No se reportaron campos de ficha técnica Fasecolda para este vehículo.
                      </p>
                    )}
                  </div>

                  {/* Impuesto Vehicular */}
                  <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Receipt className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                      <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                        Impuesto vehicular
                      </h4>
                    </div>

                    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[12.5px]">
                      <div>
                        <dt className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Estado</dt>
                        <dd className="font-semibold text-[#1F1F1F] dark:text-white mt-0.5">
                          {bundle.impuesto.estado ||
                            (bundle.impuesto.alDia === true
                              ? 'Al día'
                              : bundle.impuesto.alDia === false
                                ? 'Pendiente'
                                : 'No reportado')}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Departamento</dt>
                        <dd className="font-semibold text-[#1F1F1F] dark:text-white mt-0.5">
                          {bundle.impuesto.departamento || 'No reportado'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Vigencias pendientes</dt>
                        <dd className="font-semibold text-[#1F1F1F] dark:text-white mt-0.5">
                          {bundle.impuesto.vigenciasPendientes.length > 0
                            ? bundle.impuesto.vigenciasPendientes.join(', ')
                            : 'Ninguna'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Valor pendiente</dt>
                        <dd className="font-semibold text-[#1F1F1F] dark:text-white mt-0.5 tabular-nums">
                          {formatCopCurrency(bundle.impuesto.valorPendiente)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Base gravable</dt>
                        <dd className="font-semibold text-[#1F1F1F] dark:text-white mt-0.5 tabular-nums">
                          {formatCopCurrency(bundle.impuesto.baseGravable)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Fechas clave</dt>
                        <dd className="font-semibold text-[#1F1F1F] dark:text-white mt-0.5 tabular-nums">
                          {bundle.impuesto.fechaDescuento || bundle.impuesto.fechaLimite
                            ? [
                                bundle.impuesto.fechaDescuento ? `Desc: ${bundle.impuesto.fechaDescuento}` : null,
                                bundle.impuesto.fechaLimite ? `Límite: ${bundle.impuesto.fechaLimite}` : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : 'No reportado'}
                        </dd>
                      </div>
                    </dl>

                    {bundle.impuesto.anios && bundle.impuesto.anios.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-black/[0.06]">
                        <p className="text-[11.5px] font-semibold text-[#5F646D] dark:text-[#9CA3AF]">
                          Histórico de vigencias reportado
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {bundle.impuesto.anios.map((item) => (
                            <div
                              key={item.anio}
                              className={`rounded-[12px] px-3 py-2 text-[12px] flex items-center justify-between gap-2 border ${
                                item.pagado === false
                                  ? 'bg-[#FEF2F2] dark:bg-rose-950/40 border-[#FECACA] dark:border-rose-500/30'
                                  : 'bg-[#F7F8F9] dark:bg-[#191C22] border-black/[0.04] dark:border-white/[0.06]'
                              }`}
                            >
                              <span className="font-bold text-[#1F1F1F] dark:text-white tabular-nums">{item.anio}</span>
                              <span className="text-right">
                                <span className="block font-semibold text-[#1F1F1F] dark:text-white tabular-nums">
                                  {item.valor !== null && item.valor > 0
                                    ? formatCopCurrency(item.valor)
                                    : item.pagado === true
                                      ? 'Pagado'
                                      : 'Por liquidar'}
                                </span>
                                <span
                                  className={`block text-[10.5px] font-medium ${
                                    item.pagado === false
                                      ? 'text-[#B91C1C] dark:text-rose-300'
                                      : 'text-[#5F646D] dark:text-[#9CA3AF]'
                                  }`}
                                >
                                  {item.pagado === true
                                    ? 'Pagado'
                                    : item.pagado === false
                                      ? 'Pendiente'
                                      : 'Reportado'}
                                </span>
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {bundle.impuesto.portalUrl && (
                      <div className="pt-1">
                        <a
                          href={bundle.impuesto.portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#1F1F1F] dark:text-white underline underline-offset-2 hover:text-[#4B5563] dark:hover:text-[#CBD0D8]"
                        >
                          <span>Ir al portal oficial de Hacienda para liquidar</span>
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 6: PICO Y PLACA Y LICENCIA DE CONDUCCIÓN */}
              {activeTab === 'pico_licencia' && (
                <div className="space-y-3.5">
                  {/* Pico y Placa */}
                  <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <TrafficCone className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                        <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                          Pico y Placa
                        </h4>
                      </div>
                      {bundle.picoYPlaca.digitoPlaca && (
                        <span className="text-[12px] font-semibold text-[#5F646D] dark:text-[#9CA3AF]">
                          Dígito evaluado: {bundle.picoYPlaca.digitoPlaca}
                        </span>
                      )}
                    </div>

                    {bundle.picoYPlaca.ubicacion && (
                      <p className="text-[12.5px] text-[#4B5563] dark:text-[#CBD0D8] flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#2B2B2B] dark:text-[#B5ED33] shrink-0" />
                        <span>
                          {[bundle.picoYPlaca.ubicacion.ciudad, bundle.picoYPlaca.ubicacion.departamento]
                            .filter(Boolean)
                            .join(', ') || 'Todas las ciudades monitoreadas'}
                          {' · '}
                          {bundle.picoYPlaca.ubicacion.origen === 'gps'
                            ? 'Geolocalizado por GPS'
                            : bundle.picoYPlaca.ubicacion.origen === 'ciudad'
                              ? 'Filtrado por ciudad'
                              : 'Cobertura nacional'}
                        </span>
                      </p>
                    )}

                    {(bundle.picoYPlaca.puedeCircularHoy !== null || bundle.picoYPlaca.detalle) && (
                      <div
                        className={`rounded-[14px] p-3.5 text-[13px] ${
                          bundle.picoYPlaca.aplicaHoy === true
                            ? 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                            : 'bg-[#F7F8F9] dark:bg-[#191C22] border border-black/[0.05] text-[#1F1F1F] dark:text-white'
                        }`}
                      >
                        <p className="font-bold">
                          {bundle.picoYPlaca.aplicaHoy === true
                            ? 'Tienes restricción de Pico y Placa hoy'
                            : bundle.picoYPlaca.puedeCircularHoy === true
                              ? 'Hoy puedes circular sin restricción'
                              : 'Estado reportado'}
                        </p>
                        {(bundle.picoYPlaca.horario || bundle.picoYPlaca.detalle) && (
                          <p className="text-[12px] mt-0.5 opacity-85">
                            {[bundle.picoYPlaca.horario, bundle.picoYPlaca.detalle].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                    )}

                    {bundle.picoYPlaca.ciudades.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[11.5px] font-semibold text-[#5F646D] dark:text-[#9CA3AF]">
                          Ciudades monitoreadas ({bundle.picoYPlaca.ciudades.length})
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {bundle.picoYPlaca.ciudades.map((item) => (
                            <div
                              key={item.ciudad}
                              className="rounded-[12px] bg-[#F7F8F9] dark:bg-[#191C22] px-3 py-2 text-[12px]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[#1F1F1F] dark:text-white">{item.ciudad}</span>
                                <span className="font-medium text-[#4B5563] dark:text-[#CBD0D8]">
                                  {item.aplicaHoy === true
                                    ? 'Restricción hoy'
                                    : item.puedeCircularHoy === true
                                      ? 'Puede salir'
                                      : 'Consultar'}
                                </span>
                              </div>
                              {(item.horario || item.detalle) && (
                                <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                                  {[item.horario, item.detalle].filter(Boolean).join(' · ')}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Licencia de Conducción */}
                  <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-black/[0.05] dark:border-white/[0.07] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <IdCard className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33]" />
                      <h4 className="text-[14px] font-bold text-[#1F1F1F] dark:text-white">
                        Licencia de conducción del propietario
                      </h4>
                    </div>

                    {!bundle.licencia.encontrada ? (
                      <p className="text-[12.5px] text-[#6B7280] dark:text-[#9CA3AF]">
                        {bundle.licencia.errorMessage ||
                          'No se encontró licencia de conducción asociada a este documento en el registro. Si la fuente oficial requiere el primer apellido, agrégalo en el formulario.'}
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        <p className="text-[12.5px] text-[#374151] dark:text-[#D1D5DB]">
                          Estado: <span className="font-semibold text-[#1F1F1F] dark:text-white">{bundle.licencia.estado || 'Activa'}</span>
                          {bundle.licencia.organismoTransito ? ` · ${bundle.licencia.organismoTransito}` : ''}
                          {bundle.licencia.fechaVencimiento ? ` · Vence: ${bundle.licencia.fechaVencimiento}` : ''}
                        </p>
                        {bundle.licencia.restricciones && (
                          <p className="text-[12px] text-[#5F646D] dark:text-[#9CA3AF]">
                            Restricciones: {bundle.licencia.restricciones}
                          </p>
                        )}
                        {bundle.licencia.categorias.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {bundle.licencia.categorias.map((cat, idx) => (
                              <div
                                key={`${cat.categoria}-${idx}`}
                                className="rounded-[12px] bg-[#F7F8F9] dark:bg-[#191C22] px-3 py-2 text-[12px]"
                              >
                                <p className="font-bold text-[#1F1F1F] dark:text-white flex items-center gap-1.5">
                                  <Calendar className="w-3.5 h-3.5 text-[#5F646D] dark:text-[#9CA3AF]" />
                                  <span>Categoría {cat.categoria}</span>
                                </p>
                                <p className="text-[11px] text-[#5F646D] dark:text-[#9CA3AF] mt-0.5 tabular-nums">
                                  Vence: {cat.fechaVencimiento || 'No reportado'}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
    </TroppaSheetShell>
  );
};
