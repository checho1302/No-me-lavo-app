import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BadgeDollarSign,
  Ban,
  Calendar,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  CreditCard,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FileWarning,
  Flag,
  Gauge,
  History,
  Info,
  Landmark,
  Loader2,
  LocateFixed,
  Lock,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Users,
  Wrench,
} from 'lucide-react';
import { useFirebaseAuth } from '../../contexts/FirebaseAuthContext';
import {
  fetchIntelligenceProvidersCatalog,
  generatePremiumVehiclePdfOnServer,
  verifyPremiumPdfAccess,
  type IntelligenceProviderCatalogEntry,
} from '../../services/vehicleIntelligenceClient';
import {
  cancelOrRefundOnePayOrder,
  createOnePayPremiumHistoryOrder,
  fetchOnePayGatewayConfig,
  fulfillApprovedOnePayOrder,
  listOnePayOrders,
  reconcileOnePayOrders,
  verifyOnePayOrderStatus,
} from '../../services/onePayClient';
import {
  describeOnePayStatus,
  formatOnePayMethodLabel,
  isValidSafeHttpsUrl,
  type OnePayGatewayConfig,
  type OnePayTransactionRecord,
} from '../../utils/onePayTypes';
import {
  validateColombianPlate,
  type ColombianCityCode,
  type GarageVehicleRecord,
} from '../../utils/garageLogic';
import type { PlacApiFullBundle } from '../../utils/placapiFullTypes';
import type { ColombianDocumentType } from '../../utils/vehicleLookupLogic';
import {
  buildMyVehicleReportsCatalog,
  buildPremiumVehicleHistoryReport,
  canDownloadPremiumPdfReport,
  describeVerificationStatus,
  filterPremiumHistoriesForVehicle,
  formatHistoryDisplayDate,
  formatHistoryShortDate,
  loadLocalPremiumHistories,
  saveLocalPremiumHistory,
  VEHICLE_TIMELINE_CATEGORY_LABELS,
  type MyVehicleReportItem,
  type PremiumHistoryPdfRef,
  type PremiumHistorySection,
  type PremiumHistorySectionId,
  type PremiumPdfReportStatus,
  type PremiumVehicleHistoryReport,
  type VehicleTimelineEvent,
  type VehicleTimelineEventCategory,
} from '../../utils/premiumVehicleHistoryLogic';
import {
  extractVehicleVisualSpecFromGarage,
  inferVehicleGeneration,
  isUserProvidedVehiclePhoto,
  resolveVehicleStudioPlan,
  type VehiclePaintTarget,
  type VehicleVisualSpec,
} from '../../utils/vehicleSideImageLogic';
import { evaluateVehicleRefreshSchedule } from '../../utils/providerQueryCacheLogic';
import { renderCustomVehicleSideWebP } from '../../services/troppaStorageService';
import { OverturnedCarIcon } from './TroppaNotchedFeatureCard';
import { TroppaSheetShell } from './TroppaSheetShell';
import {
  InlineEmailReportModal,
  InlinePdfPreviewModal,
  MyVehicleReportsSection,
  PremiumReportReadyBanner,
  type ReportPdfActionHandlers,
} from './MyVehicleReportsSection';
import {
  OnePayPurchasesHistoryCard,
  type UnifiedOnePayPurchaseRow,
} from './OnePayPurchasesHistoryCard';

export interface PremiumVehicleHistorySheetProps {
  open: boolean;
  onClose: () => void;
  activeVehicle: GarageVehicleRecord | null;
  vehicles?: GarageVehicleRecord[];
  defaultCity?: ColombianCityCode;
  liveCoords?: { lat: number; lng: number } | null;
  onBundleReceived?: (bundle: PlacApiFullBundle) => void;
  onSyncBundleToGarage?: (bundle: PlacApiFullBundle) => void;
  onSavePdfToMyDocuments?: (doc: {
    id: string;
    plate: string;
    fileName: string;
    sizeBytes: number;
    sha256Hex: string;
    label: string;
    uploadedAt: string;
  }) => void;
}

type SheetMode = 'informe' | 'timeline' | 'consultar' | 'mis_informes';
type SectionFilter = 'all' | 'verified' | 'alerts' | 'pending';
type TimelineOrder = 'asc' | 'desc';

const TROPPA_MOTO_IMG = '/assets/vehicles/moto_naked.jpg';
const TROPPA_CAR_IMG = '/assets/vehicles/sedan.jpg';

const DOC_TYPES: Array<{ value: ColombianDocumentType; label: string }> = [
  { value: 'CC', label: 'Cédula de Ciudadanía (CC)' },
  { value: 'CE', label: 'Cédula de Extranjería (CE)' },
  { value: 'NIT', label: 'NIT (Persona Jurídica)' },
  { value: 'PAS', label: 'Pasaporte (PAS)' },
  { value: 'TI', label: 'Tarjeta de Identidad (TI)' },
];

const CITY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Todas las ciudades' },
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

const guestHeaderImageCache = new Map<string, string>();

function renderSectionIcon(id: PremiumHistorySectionId, className = 'w-4 h-4') {
  switch (id) {
    case 'resumen_vehicular':
      return <ShieldCheck className={className} />;
    case 'ficha_tecnica':
      return <Car className={className} />;
    case 'historial_propietarios':
      return <Users className={className} />;
    case 'historial_traspasos':
      return <ArrowRightLeft className={className} />;
    case 'accidentes_siniestros':
      return <OverturnedCarIcon className={className} />;
    case 'perdidas_totales':
      return <ShieldAlert className={className} />;
    case 'reparaciones_indemnizadas':
      return <Wrench className={className} />;
    case 'embargos_prendas':
      return <Scale className={className} />;
    case 'limitaciones_propiedad':
      return <Ban className={className} />;
    case 'historial_soat':
      return <FileCheck2 className={className} />;
    case 'historial_tecnomecanica':
      return <FileSpreadsheet className={className} />;
    case 'multas_comparendos':
      return <FileWarning className={className} />;
    case 'impuestos':
      return <Landmark className={className} />;
    case 'avaluo_comercial':
      return <BadgeDollarSign className={className} />;
    case 'financiacion':
      return <Lock className={className} />;
    case 'historial_kilometraje':
      return <Gauge className={className} />;
  }
}

function renderTimelineCategoryIcon(category: VehicleTimelineEventCategory, className = 'w-4 h-4') {
  switch (category) {
    case 'matricula_inicial':
      return <Flag className={className} />;
    case 'cambio_propietario':
      return <Users className={className} />;
    case 'traspaso':
      return <ArrowRightLeft className={className} />;
    case 'accidente':
      return <OverturnedCarIcon className={className} />;
    case 'siniestro':
      return <ShieldAlert className={className} />;
    case 'constitucion_prenda':
      return <Lock className={className} />;
    case 'levantamiento_prenda':
      return <Unlock className={className} />;
    case 'revision_tecnomecanica':
      return <FileSpreadsheet className={className} />;
    case 'expedicion_seguro':
      return <FileCheck2 className={className} />;
    case 'otro_tramite':
    default:
      return <FileText className={className} />;
  }
}

function getTimelineNodeClasses(tone: VehicleTimelineEvent['severityTone']): string {
  switch (tone) {
    case 'positive':
      return 'bg-[#ECFCCB] dark:bg-[#B5ED33]/20 text-[#365314] dark:text-[#D9F99D] border-[#B5ED33]/70';
    case 'danger':
      return 'bg-[#FEE2E2] dark:bg-rose-500/20 text-[#991B1B] dark:text-rose-200 border-[#FCA5A5] dark:border-rose-400/40';
    case 'warning':
      return 'bg-[#FEF3C7] dark:bg-amber-500/20 text-[#92400E] dark:text-amber-200 border-[#FCD34D] dark:border-amber-400/40';
    case 'neutral':
    default:
      return 'bg-[#F1F2F3] dark:bg-[#2C303A] text-[#3A3E45] dark:text-[#E5E7EB] border-[#D1D5DB] dark:border-white/[0.14]';
  }
}

function getToneBadgeClasses(tone: 'positive' | 'warning' | 'neutral' | 'danger'): string {
  switch (tone) {
    case 'positive':
      return 'bg-[#ECFCCB] dark:bg-[#B5ED33]/18 text-[#365314] dark:text-[#D9F99D]';
    case 'danger':
      return 'bg-[#FEE2E2] dark:bg-rose-500/20 text-[#991B1B] dark:text-rose-200';
    case 'warning':
      return 'bg-[#FEF3C7] dark:bg-amber-500/20 text-[#92400E] dark:text-amber-200';
    case 'neutral':
    default:
      return 'bg-[#F1F2F3] dark:bg-[#2C303A] text-[#5F646D] dark:text-[#CBD5E1]';
  }
}

function getFieldValueToneClasses(tone?: 'neutral' | 'positive' | 'warning' | 'danger'): string {
  switch (tone) {
    case 'positive':
      return 'text-[#2F6B17] dark:text-[#B5ED33]';
    case 'danger':
      return 'text-[#B91C1C] dark:text-rose-300';
    case 'warning':
      return 'text-[#B45309] dark:text-amber-300';
    case 'neutral':
    default:
      return 'text-[#1F1F1F] dark:text-white';
  }
}

export const PremiumVehicleHistorySheet: React.FC<PremiumVehicleHistorySheetProps> = ({
  open,
  onClose,
  activeVehicle,
  vehicles = [],
  defaultCity = 'bogota',
  liveCoords = null,
  onBundleReceived,
  onSyncBundleToGarage,
  onSavePdfToMyDocuments,
}) => {
  const {
    user: firebaseUser,
    cloudData,
    getAuthHeaders,
    signInWithGoogle,
    resolvePrivateFile,
    recordPremiumVehicleHistory,
    recordPremiumPdfReport,
    recordProviderQueryCache,
    recordOnePayPurchase,
    recordPaymentConfirmationNotification,
  } = useFirebaseAuth();

  const [mode, setMode] = useState<SheetMode>('informe');
  const [sectionFilter, setSectionFilter] = useState<SectionFilter>('all');
  const [timelineCategoryFilter, setTimelineCategoryFilter] = useState<
    'all' | VehicleTimelineEventCategory
  >('all');
  const [timelineOrder, setTimelineOrder] = useState<TimelineOrder>('asc');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [guestSavedHistories, setGuestSavedHistories] = useState<PremiumVehicleHistoryReport[]>(() =>
    loadLocalPremiumHistories()
  );
  const [sessionReportsByPlate, setSessionReportsByPlate] = useState<
    Record<string, { report: PremiumVehicleHistoryReport; bundle: PlacApiFullBundle | null }>
  >({});

  // Query form state
  const [plate, setPlate] = useState(activeVehicle?.plate ?? '');
  const [docType, setDocType] = useState<ColombianDocumentType>('CC');
  const [docNumber, setDocNumber] = useState('');
  const [primerApellido, setPrimerApellido] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>(DEFAULT_CITY_MAP[defaultCity] ?? '');
  const [useGpsCoords, setUseGpsCoords] = useState(false);
  const [manualGpsCoords, setManualGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsRequesting, setGpsRequesting] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);

  const [providersInfo, setProvidersInfo] = useState<IntelligenceProviderCatalogEntry[]>([]);
  const [onePayConfig, setOnePayConfig] = useState<OnePayGatewayConfig | null>(null);
  const [onePayOrders, setOnePayOrders] = useState<OnePayTransactionRecord[]>([]);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>('onepay_omnichannel');
  const [activeOrder, setActiveOrder] = useState<OnePayTransactionRecord | null>(null);
  const [paymentActionBusy, setPaymentActionBusy] = useState<string | null>(null);
  const [paymentFeedback, setPaymentFeedback] = useState<string | null>(null);
  const [reconcilingPayments, setReconcilingPayments] = useState(false);

  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [queryBanner, setQueryBanner] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [syncedFeedback, setSyncedFeedback] = useState(false);
  const [pdfBusyAction, setPdfBusyAction] = useState<string | null>(null);
  const [pdfFeedback, setPdfFeedback] = useState<string | null>(null);
  const [pdfStatusOverrides, setPdfStatusOverrides] = useState<
    Record<string, { status: PremiumPdfReportStatus; fileExists: boolean; savedToMyDocuments?: boolean }>
  >({});
  const [previewState, setPreviewState] = useState<{
    item: MyVehicleReportItem;
    blobUrl: string;
  } | null>(null);
  const [emailModalItem, setEmailModalItem] = useState<MyVehicleReportItem | null>(null);

  // In-memory cache of verified PDF blobs for instant preview/share/re-download in session
  const sessionPdfBlobsRef = useRef<Map<string, Blob>>(new Map());

  // Saved lateral vehicle image URL
  const [resolvedSideImgUrl, setResolvedSideImgUrl] = useState<string | null>(null);
  const [sideImgFailed, setSideImgFailed] = useState(false);

  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const effectiveGps = manualGpsCoords ?? liveCoords ?? null;

  const activePlateNorm = (activeVehicle?.plate ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  // Strictly isolate state when active vehicle changes
  useEffect(() => {
    setPlate(activeVehicle?.plate ?? '');
    setSelectedCity(DEFAULT_CITY_MAP[defaultCity] ?? '');
    setSelectedReportId(null);
    setFormError(null);
    setQueryBanner(null);
    setSavedFeedback(null);
    setSyncedFeedback(false);
    setPdfFeedback(null);
    setDocNumber('');
    setSectionFilter('all');
    setTimelineCategoryFilter('all');
    setTimelineOrder('asc');
    setMode('informe');
  }, [activeVehicle?.id, activeVehicle?.plate, defaultCity]);

  // Refresh local guest saved reports when opening
  useEffect(() => {
    if (!open) return;
    if (!firebaseUser) {
      setGuestSavedHistories(loadLocalPremiumHistories());
    }
    setSyncedFeedback(false);
  }, [open, firebaseUser]);

  // Fetch registered providers & One Pay gateway configuration + user orders when sheet opens
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        const [provRes, cfg] = await Promise.all([
          fetchIntelligenceProvidersCatalog(),
          fetchOnePayGatewayConfig(),
        ]);
        if (!cancelled) {
          if (Array.isArray(provRes.providers)) {
            setProvidersInfo(provRes.providers);
          }
          if (cfg) {
            setOnePayConfig(cfg);
          }
        }
        if (!cancelled && firebaseUser) {
          const authHeaders = await getAuthHeaders();
          const orders = await listOnePayOrders({ authHeaders });
          if (!cancelled) {
            setOnePayOrders(orders);
          }
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, firebaseUser, getAuthHeaders]);

  // Combine permanently saved histories (cloud for authenticated user, local for guest)
  const allSavedHistories = useMemo<PremiumVehicleHistoryReport[]>(() => {
    const base =
      firebaseUser && cloudData?.uid === firebaseUser.uid
        ? cloudData.premiumHistories ?? []
        : guestSavedHistories;
    const sessionList = Object.values(sessionReportsByPlate).map((item) => item.report);
    const byId = new Map<string, PremiumVehicleHistoryReport>();
    for (const r of [...sessionList, ...base]) {
      if (!byId.has(r.reportId)) {
        byId.set(r.reportId, r);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => Date.parse(b.consultedAt) - Date.parse(a.consultedAt)
    );
  }, [firebaseUser, cloudData?.uid, cloudData?.premiumHistories, guestSavedHistories, sessionReportsByPlate]);

  const vehicleSavedHistories = useMemo(
    () =>
      filterPremiumHistoriesForVehicle(
        allSavedHistories,
        activeVehicle?.plate,
        activeVehicle?.id
      ),
    [allSavedHistories, activeVehicle?.plate, activeVehicle?.id]
  );

  // Build baseline report for the active vehicle when no saved report exists yet
  const baselineReport = useMemo<PremiumVehicleHistoryReport | null>(() => {
    if (!activeVehicle) return null;
    return buildPremiumVehicleHistoryReport({
      plate: activeVehicle.plate,
      vehicle: activeVehicle,
    });
  }, [activeVehicle]);

  const currentReport = useMemo<PremiumVehicleHistoryReport | null>(() => {
    if (selectedReportId) {
      const found = allSavedHistories.find((r) => r.reportId === selectedReportId);
      if (found) return found;
    }
    if (activePlateNorm && sessionReportsByPlate[activePlateNorm]) {
      return sessionReportsByPlate[activePlateNorm].report;
    }
    if (vehicleSavedHistories.length > 0) {
      return vehicleSavedHistories[0];
    }
    return baselineReport;
  }, [selectedReportId, allSavedHistories, activePlateNorm, sessionReportsByPlate, vehicleSavedHistories, baselineReport]);

  // Zero-credit local evaluation of persisted provider query cache timestamps for the active vehicle
  const latestCachedUpdateAt = useMemo<string | null>(() => {
    if (!currentReport) return null;
    const cachedRecords =
      firebaseUser && cloudData?.uid === firebaseUser.uid
        ? cloudData.providerQueryCache ?? []
        : [];
    const schedule = evaluateVehicleRefreshSchedule({
      vehicleId: activeVehicle?.id ?? currentReport.vehicleId ?? currentReport.plate,
      plate: currentReport.plate,
      cachedRecords,
      soatExpiryDate: activeVehicle?.profile.documents.soatExpiryDate ?? null,
      rtmExpiryDate: activeVehicle?.profile.documents.rtmExpiryDate ?? null,
    });
    const reportMs = Date.parse(currentReport.consultedAt);
    const cacheMs = schedule.lastUpdatedAt ? Date.parse(schedule.lastUpdatedAt) : NaN;
    if (Number.isFinite(cacheMs) && (!Number.isFinite(reportMs) || cacheMs >= reportMs)) {
      return schedule.lastUpdatedAt;
    }
    return currentReport.consultedAt;
  }, [
    currentReport,
    firebaseUser,
    cloudData?.uid,
    cloudData?.providerQueryCache,
    activeVehicle?.id,
    activeVehicle?.profile.documents.soatExpiryDate,
    activeVehicle?.profile.documents.rtmExpiryDate,
  ]);

  const effectiveVehicles = useMemo<GarageVehicleRecord[]>(() => {
    if (vehicles.length > 0) return vehicles;
    return activeVehicle ? [activeVehicle] : [];
  }, [vehicles, activeVehicle]);

  // Unified cross-device "Mis informes" catalog (auto-recovered on sign-in from cloud premiumHistories + pdfReports)
  const myReportsCatalog = useMemo<MyVehicleReportItem[]>(() => {
    const baseItems = buildMyVehicleReportsCatalog({
      premiumHistories: allSavedHistories,
      pdfReports:
        firebaseUser && cloudData?.uid === firebaseUser.uid ? cloudData.pdfReports : [],
      vehicles: effectiveVehicles,
    });
    return baseItems.map((item) => {
      const override = pdfStatusOverrides[item.reportNumber];
      if (!override) return item;
      return {
        ...item,
        status: override.status,
        fileExists: override.fileExists,
        savedToMyDocuments: override.savedToMyDocuments ?? item.savedToMyDocuments,
      };
    });
  }, [
    allSavedHistories,
    firebaseUser,
    cloudData?.uid,
    cloudData?.pdfReports,
    effectiveVehicles,
    pdfStatusOverrides,
  ]);

  // Report item corresponding to the currently open consolidated report (for the "Tu historial vehicular está listo" banner)
  const currentReportCardItem = useMemo<MyVehicleReportItem | null>(() => {
    if (!currentReport || !currentReport.isAuthorizedConsultation) return null;
    const found = myReportsCatalog.find(
      (r) =>
        r.reportId === currentReport.reportId ||
        (currentReport.pdfReport?.reportNumber &&
          r.reportNumber === currentReport.pdfReport.reportNumber)
    );
    if (found) return found;
    const pdf = currentReport.pdfReport ?? null;
    const reportNumber = pdf?.reportNumber || currentReport.reportId;
    const override = pdfStatusOverrides[reportNumber];
    const inferredStatus: PremiumPdfReportStatus =
      override?.status ??
      pdf?.status ??
      (pdf?.fileExists ? (currentReport.isPartial ? 'partial' : 'completed') : 'pending');
    const inferredExists =
      override?.fileExists ??
      Boolean(pdf?.fileExists === true && (pdf.storagePath || pdf.temporaryUrl || pdf.sizeBytes > 0));
    const vehicleLabel = [currentReport.brand, currentReport.line, currentReport.year]
      .filter((s) => s && s !== 'No reportada' && s !== 'No reportado')
      .join(' ')
      .trim() || `Vehículo ${currentReport.plate}`;
    return {
      id: currentReport.reportId,
      reportNumber,
      reportId: currentReport.reportId,
      plate: currentReport.plate,
      vehicleId: currentReport.vehicleId,
      vehicleType: currentReport.vehicleType,
      vehicleLabel,
      brand: currentReport.brand,
      line: currentReport.line,
      model: currentReport.model,
      year: currentReport.year,
      color: currentReport.color,
      sideImageStoragePath: currentReport.sideImageStoragePath,
      sideImageUrl: currentReport.sideImageUrl,
      consultedAt: currentReport.consultedAt,
      expiresAt: pdf?.expiresAt || currentReport.expiresAt,
      status: inferredStatus,
      fileExists: inferredExists,
      savedToMyDocuments: override?.savedToMyDocuments ?? pdf?.savedToMyDocuments === true,
      fileName:
        pdf?.fileName ||
        `Troppa_Historial_Vehicular_${currentReport.plate}_${currentReport.consultedAt.slice(0, 10).replace(/-/g, '')}.pdf`,
      sizeBytes: pdf?.sizeBytes ?? 0,
      sha256Hex: pdf?.sha256Hex ?? '',
      storagePath: pdf?.storagePath || null,
      storageBackend: pdf?.storageBackend || null,
      verificationCode: pdf?.verificationCode || null,
      verificationUrl: pdf?.verificationUrl || null,
      temporaryUrl: pdf?.temporaryUrl || null,
      linkedReport: currentReport,
      eventsCount: currentReport.timeline?.totalEventsCount ?? 0,
    };
  }, [currentReport, myReportsCatalog, pdfStatusOverrides]);

  // Clean up preview blob URL when unmounting or closing preview
  useEffect(() => {
    return () => {
      if (previewState?.blobUrl) {
        URL.revokeObjectURL(previewState.blobUrl);
      }
    };
  }, [previewState?.blobUrl]);

  const currentLiveBundle = useMemo<PlacApiFullBundle | null>(() => {
    const reportPlate = (currentReport?.plate ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!reportPlate) return null;
    const sessionEntry = sessionReportsByPlate[reportPlate];
    if (sessionEntry && sessionEntry.report.reportId === currentReport?.reportId) {
      return sessionEntry.bundle;
    }
    return null;
  }, [currentReport, sessionReportsByPlate]);

  // Resolve the saved lateral vehicle image strictly matched by plate (NEVER leak Vehicle A's image onto Vehicle B's report)
  useEffect(() => {
    if (!open) return;
    let active = true;
    setSideImgFailed(false);

    const normalizePlate = (raw?: string | null) =>
      String(raw ?? '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');

    const reportPlate = normalizePlate(currentReport?.plate);
    const activePlate = normalizePlate(activeVehicle?.plate);

    // Match the garage vehicle strictly by plate when viewing a report
    const matchedVehicle: GarageVehicleRecord | null = reportPlate
      ? (vehicles ?? []).find((v) => normalizePlate(v.plate) === reportPlate) ??
        (activeVehicle && activePlate === reportPlate ? activeVehicle : null)
      : activeVehicle;

    const targetPath =
      currentReport?.sideImageStoragePath || matchedVehicle?.meta.sideImageStoragePath || null;
    const savedSource = matchedVehicle?.meta.sideImageSource ?? null;
    const isUserPhoto = isUserProvidedVehiclePhoto(savedSource, targetPath);

    if (firebaseUser && targetPath) {
      const manifest = cloudData?.filesManifest.find((f) => f.storagePath === targetPath);
      void (async () => {
        const url = await resolvePrivateFile({
          storagePath: targetPath,
          storageBackend: manifest?.storageBackend,
          sha256Hex: manifest?.sha256Hex,
        });
        if (active && url) {
          setResolvedSideImgUrl(url);
        }
      })();
      return () => {
        active = false;
      };
    }

    if (isUserPhoto && matchedVehicle?.meta.sideImageUrl) {
      setResolvedSideImgUrl(matchedVehicle.meta.sideImageUrl);
      return () => {
        active = false;
      };
    }

    // Build visual spec strictly for the report's own vehicle (or matched garage vehicle)
    const visualSpec: VehicleVisualSpec | null = matchedVehicle
      ? extractVehicleVisualSpecFromGarage(matchedVehicle)
      : currentReport
        ? {
            vehicleType: currentReport.vehicleType === 'carro' ? 'carro' : 'moto',
            brand: currentReport.brand || '',
            line: currentReport.line || currentReport.model || '',
            model: currentReport.model || currentReport.line || '',
            year: currentReport.year || '',
            color: currentReport.color || '',
            bodywork: '',
            version: '',
            generation: inferVehicleGeneration({
              brand: currentReport.brand,
              model: currentReport.model,
              line: currentReport.line,
              year: currentReport.year,
            }),
            vehicleClassLabel: '',
            displacementCc: '',
          }
        : null;

    if (visualSpec) {
      const studioPlan = resolveVehicleStudioPlan(visualSpec);
      const cached = guestHeaderImageCache.get(studioPlan.renderKey);
      if (cached) {
        setSideImgFailed(false);
        setResolvedSideImgUrl(cached);
      } else {
        setResolvedSideImgUrl(null);
        void (async () => {
          let assetUrl = studioPlan.assetPath;
          let paint: VehiclePaintTarget = studioPlan.paint;
          let requiresColorTransfer = true;
          let requiresTransparencyCutout = true;

          if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            try {
              const resp = await fetch('/api/v1/vehicles/image/resolve', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...visualSpec,
                  plate: reportPlate || activePlate,
                  vehicleId: matchedVehicle?.id ?? '',
                }),
              });
              if (resp.ok) {
                const data = (await resp.json()) as {
                  ok?: boolean;
                  assetUrl?: string;
                  paint?: VehiclePaintTarget;
                  requiresColorTransfer?: boolean;
                  requiresTransparencyCutout?: boolean;
                };
                if (data?.ok && data.assetUrl) {
                  assetUrl = data.assetUrl;
                  paint = data.paint ?? studioPlan.paint;
                  requiresColorTransfer = data.requiresColorTransfer !== false;
                  requiresTransparencyCutout = data.requiresTransparencyCutout !== false;
                }
              }
            } catch {
              // Fall back cleanly to studio silhouette
            }
          }

          try {
            const res = await renderCustomVehicleSideWebP({
              assetUrl,
              paint,
              requiresColorTransfer,
              requiresTransparencyCutout,
              maxDimension: 720,
              quality: 0.9,
            });
            if (active && res?.blob) {
              const objUrl = URL.createObjectURL(res.blob);
              guestHeaderImageCache.set(studioPlan.renderKey, objUrl);
              setSideImgFailed(false);
              setResolvedSideImgUrl(objUrl);
            }
          } catch {
            if (active && studioPlan.assetPath) {
              setSideImgFailed(false);
              setResolvedSideImgUrl(studioPlan.assetPath);
            }
          }
        })();
      }
    } else {
      setResolvedSideImgUrl(null);
    }

    return () => {
      active = false;
    };
  }, [
    open,
    firebaseUser,
    cloudData?.filesManifest,
    currentReport?.plate,
    currentReport?.vehicleType,
    currentReport?.brand,
    currentReport?.line,
    currentReport?.model,
    currentReport?.year,
    currentReport?.color,
    currentReport?.sideImageStoragePath,
    activeVehicle,
    vehicles,
    resolvePrivateFile,
  ]);

  if (!open) return null;

  const fallbackVehicleImg =
    (currentReport?.vehicleType ?? activeVehicle?.profile.vehicle.type) === 'moto'
      ? TROPPA_MOTO_IMG
      : TROPPA_CAR_IMG;
  const headerImgSrc = !sideImgFailed ? resolvedSideImgUrl || fallbackVehicleImg : fallbackVehicleImg;

  const toggleSectionExpanded = (id: PremiumHistorySectionId) => {
    setExpandedSections((prev) => ({
      ...prev,
      [id]: prev[id] === false ? true : prev[id] === undefined ? false : !prev[id],
    }));
  };

  const isSectionExpanded = (id: PremiumHistorySectionId) => expandedSections[id] !== false;

  const jumpToSection = (id: PremiumHistorySectionId) => {
    setExpandedSections((prev) => ({ ...prev, [id]: true }));
    const el = sectionRefs.current[id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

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

  const formatCopPrice = (amountCop: number) =>
    new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(Math.max(0, Math.round(amountCop || 0)));

  const upsertLocalOnePayOrder = (tx: OnePayTransactionRecord) => {
    setOnePayOrders((prev) => [
      tx,
      ...prev.filter((item) => item.transactionId !== tx.transactionId),
    ]);
    setActiveOrder((prev) =>
      prev && prev.transactionId === tx.transactionId ? tx : prev
    );
  };

  // Detect already-acquired non-expired report for the current plate to prevent unnecessary repeat payments
  const existingAcquiredReportForInputPlate = useMemo<MyVehicleReportItem | null>(() => {
    const clean = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) return null;
    const now = Date.now();
    return (
      myReportsCatalog.find(
        (item) =>
          item.plate.toUpperCase().replace(/[^A-Z0-9]/g, '') === clean &&
          canDownloadPremiumPdfReport({
            status: item.status,
            fileExists: item.fileExists,
            expiresAt: item.expiresAt,
            nowMs: now,
          })
      ) ?? null
    );
  }, [plate, myReportsCatalog]);

  // Match any active pending or approved-unfulfilled One Pay order for the entered plate
  const currentPlateOnePayOrder = useMemo<OnePayTransactionRecord | null>(() => {
    const clean = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (activeOrder && (!clean || activeOrder.plate === clean)) {
      return activeOrder;
    }
    if (!clean) return null;
    const approvedUnfulfilled = onePayOrders.find(
      (tx) => tx.plate === clean && tx.status === 'aprobado' && !tx.fulfilledReportId
    );
    if (approvedUnfulfilled) return approvedUnfulfilled;
    const pending = onePayOrders.find((tx) => tx.plate === clean && tx.status === 'pendiente');
    return pending ?? null;
  }, [plate, activeOrder, onePayOrders]);

  /**
   * Executes Steps 6–11 after One Pay payment confirmation (`aprobado`):
   * Backend queries PlacAPI + Verifik -> consolidates -> auto-generates private A4 PDF ->
   * persists permanently in UID cloud -> sends confirmation notification -> unlocks immediate PDF download.
   */
  const executeApprovedOrderFulfillment = async (
    tx: OnePayTransactionRecord,
    overrides?: { docType?: ColombianDocumentType; docNumber?: string; primerApellido?: string }
  ) => {
    setFormError(null);
    setQueryBanner(null);
    setSavedFeedback(null);
    setSyncedFeedback(false);
    setLoading(true);
    setPaymentActionBusy(tx.transactionId);

    try {
      const normPlate = tx.plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const matchingVehicle =
        effectiveVehicles.find(
          (v) => v.plate.toUpperCase().replace(/[^A-Z0-9]/g, '') === normPlate
        ) ??
        (activeVehicle &&
        activeVehicle.plate.toUpperCase().replace(/[^A-Z0-9]/g, '') === normPlate
          ? activeVehicle
          : null);

      const cleanDoc = (overrides?.docNumber ?? docNumber).trim().replace(/[^A-Za-z0-9]/g, '');
      const authHeaders = await getAuthHeaders();

      const result = await fulfillApprovedOnePayOrder({
        transactionId: tx.transactionId,
        docType: overrides?.docType ?? docType,
        docNumber: cleanDoc || undefined,
        primerApellido: (overrides?.primerApellido ?? primerApellido).trim() || undefined,
        ciudad: !useGpsCoords && selectedCity ? selectedCity : undefined,
        lat: useGpsCoords && effectiveGps ? effectiveGps.lat : null,
        lng: useGpsCoords && effectiveGps ? effectiveGps.lng : null,
        vehicleId: matchingVehicle?.id || tx.vehicleId,
        sideImageStoragePath: matchingVehicle?.meta.sideImageStoragePath ?? null,
        authHeaders,
      });

      if (result.transaction) {
        upsertLocalOnePayOrder(result.transaction);
        setActiveOrder(result.transaction);
        void recordOnePayPurchase(result.transaction);
      }

      if (!result.ok) {
        setFormError(
          result.message ||
            'El pago aún no ha sido aprobado por One Pay. Completa el pago y vuelve a verificar.'
        );
        return;
      }

      if (!result.intelligence && !result.bundle) {
        setFormError(
          result.message ||
            'Tu pago fue confirmado, pero los proveedores vehiculares no respondieron en este momento. Puedes reintentar la generación desde Mis informes sin volver a pagar.'
        );
        return;
      }

      const builtReport = buildPremiumVehicleHistoryReport({
        plate: normPlate,
        vehicle: matchingVehicle,
        intelligence: result.intelligence ?? null,
        bundle: result.bundle ?? null,
      });

      const autoPdf = result.pdfReport ?? null;
      const resolvedVehicleLabel = [builtReport.brand, builtReport.line, builtReport.year]
        .filter((s) => s && s !== 'No reportada' && s !== 'No reportado')
        .join(' ')
        .trim();

      if (autoPdf) {
        const safeBackend: 'firebase_storage' | 'server_private_vault' =
          autoPdf.storageBackend === 'firebase_storage'
            ? 'firebase_storage'
            : 'server_private_vault';
        const verifiedExists = Boolean(
          autoPdf.fileExists === true &&
            autoPdf.sizeBytes > 0 &&
            (autoPdf.storagePath || autoPdf.temporaryUrl)
        );
        const pdfStatus: PremiumPdfReportStatus =
          autoPdf.status ||
          (verifiedExists ? (builtReport.isPartial ? 'partial' : 'completed') : 'failed');

        const pdfRef: PremiumHistoryPdfRef = {
          reportNumber: autoPdf.reportNumber,
          fileName: autoPdf.fileName,
          storagePath: autoPdf.storagePath || '',
          storageBackend: safeBackend,
          sizeBytes: autoPdf.sizeBytes,
          sha256Hex: autoPdf.sha256Hex,
          verificationCode: autoPdf.verificationCode,
          expiresAt: autoPdf.expiresAt || builtReport.expiresAt,
          status: pdfStatus,
          fileExists: verifiedExists,
          savedToMyDocuments: false,
          verificationUrl: autoPdf.verificationUrl || null,
          temporaryUrl: autoPdf.temporaryUrl,
        };
        builtReport.pdfReport = pdfRef;
      }

      setSessionReportsByPlate((prev) => ({
        ...prev,
        [normPlate]: {
          report: builtReport,
          bundle: result.bundle ?? null,
        },
      }));
      setSelectedReportId(builtReport.reportId);

      // Step 9: Permanently persist report, PDF, query cache & updated One Pay receipt under UID
      const fulfilledTx = result.transaction ?? tx;
      if (firebaseUser) {
        const savedOk = await recordPremiumVehicleHistory(builtReport);
        if (Array.isArray(result.queryCacheRecords) && result.queryCacheRecords.length > 0) {
          void recordProviderQueryCache(result.queryCacheRecords);
        }
        if (autoPdf?.storagePath && autoPdf.fileExists) {
          await recordPremiumPdfReport({
            plate: builtReport.plate,
            vehicleId: builtReport.vehicleId || matchingVehicle?.id,
            reportNumber: autoPdf.reportNumber,
            fileName: autoPdf.fileName,
            storagePath: autoPdf.storagePath,
            storageBackend:
              autoPdf.storageBackend === 'firebase_storage'
                ? 'firebase_storage'
                : 'server_private_vault',
            sizeBytes: autoPdf.sizeBytes,
            sha256Hex: autoPdf.sha256Hex,
            verificationCode: autoPdf.verificationCode,
            expiresAt: autoPdf.expiresAt || builtReport.expiresAt,
            reportStatus:
              autoPdf.status || (builtReport.isPartial ? 'partial' : 'completed'),
            fileExists: true,
            savedToMyDocuments: false,
            vehicleLabel: resolvedVehicleLabel || `Vehículo ${builtReport.plate}`,
            consultedAt: builtReport.consultedAt,
            sideImageStoragePath: builtReport.sideImageStoragePath,
          });
        }
        await recordOnePayPurchase(fulfilledTx);

        // Step 10: Confirmation notification linked to UID & vehicle
        await recordPaymentConfirmationNotification({
          vehicleId: builtReport.vehicleId || matchingVehicle?.id,
          plate: builtReport.plate,
          transactionId: fulfilledTx.transactionId,
          receiptNumber: fulfilledTx.receiptNumber,
          reportNumber: autoPdf?.reportNumber ?? null,
          amountCop: fulfilledTx.amountCop,
        });

        setSavedFeedback(
          savedOk
            ? `Pago confirmado (${fulfilledTx.receiptNumber || fulfilledTx.transactionId}). Tu historial vehicular está listo y guardado en tu cuenta hasta ${formatHistoryShortDate(builtReport.expiresAt)}.`
            : `Pago confirmado (${fulfilledTx.receiptNumber || fulfilledTx.transactionId}). Tu historial vehicular está listo.`
        );
      }

      if (result.bundle) {
        onBundleReceived?.(result.bundle);
      }

      if (result.isPartial) {
        setQueryBanner(
          result.message ||
            'Resultado parcial: se muestra la información disponible de las fuentes activas.'
        );
      }

      // Step 11: Switch to Informe tab where immediate PDF download banner is ready
      setPdfFeedback('Tu historial vehicular está listo');
      setMode('informe');
    } catch {
      setFormError(
        'Error al verificar el pago o generar el informe. Si tu pago ya fue aprobado, puedes generar tu informe desde Mis informes sin volver a pagar.'
      );
    } finally {
      setLoading(false);
      setPaymentActionBusy(null);
    }
  };

  // Steps 1–4: Start or resume One Pay payment flow for Historial Vehicular Premium
  const handleStartOnePayPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setPaymentFeedback(null);
    setQueryBanner(null);

    const plateCheck = validateColombianPlate(plate);
    if (!plateCheck.valid) {
      setFormError(
        plateCheck.error || 'Ingresa una placa colombiana válida (ej. ABC123 o BDQ25I).'
      );
      return;
    }

    const cleanDoc = docNumber.trim().replace(/[^A-Za-z0-9]/g, '');
    if (cleanDoc.length > 0 && (cleanDoc.length < 5 || cleanDoc.length > 20)) {
      setFormError('El documento del propietario debe tener entre 5 y 20 caracteres.');
      return;
    }

    if (!consentChecked) {
      setFormError(
        'Confirma la autorización de consulta de datos (Ley 1581 de 2012) para continuar.'
      );
      return;
    }

    if (!firebaseUser) {
      setFormError(
        'Inicia sesión con tu cuenta de Google para procesar el pago con One Pay y conservar tu comprobante e informe PDF en tu cuenta.'
      );
      return;
    }

    // If there is already an approved unfulfilled order for this plate, fulfill directly with 0 extra charge
    if (
      currentPlateOnePayOrder &&
      currentPlateOnePayOrder.plate === plateCheck.normalized &&
      currentPlateOnePayOrder.status === 'aprobado' &&
      !currentPlateOnePayOrder.fulfilledReportId
    ) {
      await executeApprovedOrderFulfillment(currentPlateOnePayOrder);
      return;
    }

    setLoading(true);
    try {
      const matchingVehicle =
        effectiveVehicles.find(
          (v) => v.plate.toUpperCase().replace(/[^A-Z0-9]/g, '') === plateCheck.normalized
        ) ?? null;

      const authHeaders = await getAuthHeaders();
      const orderResp = await createOnePayPremiumHistoryOrder({
        plate: plateCheck.normalized,
        vehicleId: matchingVehicle?.id,
        email: firebaseUser.email,
        preferredMethod: selectedPaymentMethod,
        authHeaders,
      });

      if (!orderResp.ok || !orderResp.transaction) {
        setFormError(
          orderResp.message ||
            'No fue posible crear la orden de pago en One Pay en este momento.'
        );
        return;
      }

      const tx = orderResp.transaction;
      upsertLocalOnePayOrder(tx);
      setActiveOrder(tx);
      void recordOnePayPurchase(tx);

      if (tx.status === 'aprobado' && !tx.fulfilledReportId) {
        setPaymentFeedback(
          'Pago aprobado detectado en One Pay. Generando tu Historial Vehicular Premium...'
        );
        await executeApprovedOrderFulfillment(tx);
        return;
      }

      setPaymentFeedback(orderResp.message);
    } catch {
      setFormError('Error de conexión con One Pay. Intenta nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  // Step 5: Verify payment status with One Pay backend and automatically trigger Steps 6–11 if approved
  const handleVerifyOnePayStatus = async (transactionId: string, autoFulfill = true) => {
    if (!firebaseUser) return;
    setFormError(null);
    setPaymentFeedback(null);
    setPaymentActionBusy(transactionId);

    try {
      const authHeaders = await getAuthHeaders();
      const res = await verifyOnePayOrderStatus({
        transactionId,
        authHeaders,
      });

      if (!res.ok || !res.transaction) {
        setPaymentFeedback(res.message || 'No se pudo consultar el estado de la transacción.');
        return;
      }

      const tx = res.transaction;
      upsertLocalOnePayOrder(tx);
      if (activeOrder?.transactionId === tx.transactionId) {
        setActiveOrder(tx);
      }
      void recordOnePayPurchase(tx);

      if (tx.status === 'aprobado' && !tx.fulfilledReportId && autoFulfill) {
        setPaymentFeedback('Pago aprobado en One Pay. Consultando PlacAPI + Verifik y generando PDF...');
        await executeApprovedOrderFulfillment(tx);
        return;
      }

      setPaymentFeedback(res.message);
    } catch {
      setPaymentFeedback('No fue posible verificar la transacción en One Pay.');
    } finally {
      setPaymentActionBusy(null);
    }
  };

  const handleCancelOrRefundOnePay = async (transactionId: string) => {
    if (!firebaseUser) return;
    setPaymentActionBusy(transactionId);
    setPaymentFeedback(null);
    setFormError(null);

    try {
      const authHeaders = await getAuthHeaders();
      const res = await cancelOrRefundOnePayOrder({
        transactionId,
        reason: 'Solicitud del usuario desde Troppa',
        authHeaders,
      });
      if (res.transaction) {
        upsertLocalOnePayOrder(res.transaction);
        if (activeOrder?.transactionId === res.transaction.transactionId) {
          setActiveOrder(res.transaction);
        }
        void recordOnePayPurchase(res.transaction);
      }
      setPaymentFeedback(res.message);
    } catch {
      setPaymentFeedback('No se pudo procesar la cancelación o solicitud de devolución.');
    } finally {
      setPaymentActionBusy(null);
    }
  };

  const handleReconcileAllOnePayOrders = async () => {
    if (!firebaseUser) return;
    setReconcilingPayments(true);
    setPaymentFeedback(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await reconcileOnePayOrders({ authHeaders });
      if (res.ok) {
        setOnePayOrders(res.transactions);
        for (const tx of res.transactions.slice(0, 10)) {
          void recordOnePayPurchase(tx);
        }
        setPaymentFeedback(
          res.checkedCount === 0
            ? 'No tienes pagos pendientes por conciliar en One Pay.'
            : `Conciliación completada: ${res.checkedCount} pagos verificados, ${res.updatedCount} actualizados.`
        );
      }
    } catch {
      setPaymentFeedback('No fue posible conciliar pagos con One Pay en este momento.');
    } finally {
      setReconcilingPayments(false);
    }
  };

  const handleFulfillFromHistoryRow = async (row: UnifiedOnePayPurchaseRow) => {
    const serverTx = onePayOrders.find((o) => o.transactionId === row.transactionId);
    const tx: OnePayTransactionRecord = serverTx ?? {
      transactionId: row.transactionId,
      idempotencyKey: `troppa_${row.transactionId}`,
      uid: firebaseUser?.uid ?? '',
      vehicleId: '',
      plate: row.plate,
      product: 'historial_vehicular_premium',
      productTitle: `Historial Vehicular Premium Troppa - ${row.plate}`,
      amountCop: row.amountCop,
      currency: 'COP',
      gateway: 'onepay',
      environment: row.environment,
      status: row.status,
      onepayRawStatus: row.status,
      onepayPaymentId: row.onepayPaymentId,
      onepayChargeId: null,
      paymentLink: row.paymentLink,
      paymentMethod: row.paymentMethod,
      receiptNumber: row.receiptNumber,
      fulfilledReportId: row.reportId,
      fulfilledReportNumber: row.reportNumber,
      fulfilledAt: null,
      refundStatus: row.refundStatus,
      refundReason: row.refundReason,
      refundRequestedAt: null,
      reconciledAt: row.reconciledAt,
      paidAt: row.paidAt,
      expiresAt: null,
      createdAt: row.createdAt,
      updatedAt: row.createdAt,
      lastWebhookEventId: null,
      lastWebhookEventType: null,
      notes: row.notes,
    };
    await executeApprovedOrderFulfillment(tx);
  };

  const triggerBrowserPdfDownload = (blob: Blob, fileName: string) => {
    const safeName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeName;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  /**
   * Resolves the real verified PDF Blob for an acquired report via UID-authorized temporary URL
   * without running any new API consultation or charging again.
   */
  const resolveVerifiedPdfBlob = async (item: MyVehicleReportItem): Promise<Blob | null> => {
    const cachedBlob = sessionPdfBlobsRef.current.get(item.reportNumber);
    if (cachedBlob && cachedBlob.size > 16) {
      return cachedBlob;
    }

    // 1. Authenticated UID-authorized temporary URL from private cloud vault
    if (firebaseUser && item.storagePath) {
      if (item.storageBackend !== 'firebase_storage') {
        const authHeaders = await getAuthHeaders();
        const access = await verifyPremiumPdfAccess({
          storagePath: item.storagePath,
          authHeaders,
        });
        if (access.ok && access.exists && access.temporaryUrl) {
          const resp = await fetch(access.temporaryUrl);
          if (resp.ok) {
            const blob = await resp.blob();
            if (blob.size > 16) {
              sessionPdfBlobsRef.current.set(item.reportNumber, blob);
              return blob;
            }
          }
        }
      }

      const resolvedUrl = await resolvePrivateFile({
        storagePath: item.storagePath,
        storageBackend: item.storageBackend ?? undefined,
      });
      if (resolvedUrl) {
        const resp = await fetch(resolvedUrl);
        if (resp.ok) {
          const blob = await resp.blob();
          if (blob.size > 16) {
            sessionPdfBlobsRef.current.set(item.reportNumber, blob);
            return blob;
          }
        }
      }
    }

    // 2. Active session temporary signed URL
    if (item.temporaryUrl) {
      const resp = await fetch(item.temporaryUrl);
      if (resp.ok) {
        const blob = await resp.blob();
        if (blob.size > 16) {
          sessionPdfBlobsRef.current.set(item.reportNumber, blob);
          return blob;
        }
      }
    }

    return null;
  };

  /**
   * Generates the A4 PDF from an ALREADY-ACQUIRED consolidated report (zero re-query / zero recharge)
   * when an older or pending report doesn't have its PDF file stored yet.
   */
  const handlePrepareMissingPdf = async (item: MyVehicleReportItem) => {
    if (!item.linkedReport || pdfBusyAction) return;
    setPdfBusyAction(`prepare:${item.reportNumber}`);
    setPdfFeedback(null);
    setPdfStatusOverrides((prev) => ({
      ...prev,
      [item.reportNumber]: { status: 'processing', fileExists: false },
    }));

    try {
      const authHeaders = await getAuthHeaders();
      const generated = await generatePremiumVehiclePdfOnServer({
        report: item.linkedReport,
        vehicleId: item.vehicleId || item.linkedReport.vehicleId,
        sideImageStoragePath: item.sideImageStoragePath,
        authHeaders,
      });

      if (!generated.ok || !generated.pdfReport || !generated.pdfBase64 || !generated.pdfReport.fileExists) {
        setPdfStatusOverrides((prev) => ({
          ...prev,
          [item.reportNumber]: { status: 'failed', fileExists: false },
        }));
        setPdfFeedback(generated.error || 'No fue posible generar el archivo PDF. Intenta nuevamente.');
        return;
      }

      const binary = atob(generated.pdfBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const pdfBlob = new Blob([bytes], { type: 'application/pdf' });
      sessionPdfBlobsRef.current.set(generated.pdfReport.reportNumber, pdfBlob);

      const nextStatus: PremiumPdfReportStatus =
        generated.pdfReport.status || (item.linkedReport.isPartial ? 'partial' : 'completed');

      const pdfRef: PremiumHistoryPdfRef = {
        reportNumber: generated.pdfReport.reportNumber,
        fileName: generated.pdfReport.fileName,
        storagePath: generated.pdfReport.storagePath || '',
        storageBackend:
          generated.pdfReport.storageBackend === 'firebase_storage'
            ? 'firebase_storage'
            : 'server_private_vault',
        sizeBytes: generated.pdfReport.sizeBytes,
        sha256Hex: generated.pdfReport.sha256Hex,
        verificationCode: generated.pdfReport.verificationCode,
        expiresAt: generated.pdfReport.expiresAt || item.expiresAt,
        status: nextStatus,
        fileExists: true,
        savedToMyDocuments: item.savedToMyDocuments,
        verificationUrl: generated.pdfReport.verificationUrl || null,
        temporaryUrl: generated.pdfReport.temporaryUrl,
      };

      const updatedReport: PremiumVehicleHistoryReport = {
        ...item.linkedReport,
        pdfReport: pdfRef,
      };
      const normPlate = updatedReport.plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
      setSessionReportsByPlate((prev) => ({
        ...prev,
        [normPlate]: {
          report: updatedReport,
          bundle: prev[normPlate]?.bundle ?? null,
        },
      }));
      setPdfStatusOverrides((prev) => ({
        ...prev,
        [item.reportNumber]: { status: nextStatus, fileExists: true },
        [generated.pdfReport!.reportNumber]: { status: nextStatus, fileExists: true },
      }));

      if (firebaseUser && generated.pdfReport.storagePath) {
        await recordPremiumPdfReport({
          plate: updatedReport.plate,
          vehicleId: updatedReport.vehicleId,
          reportNumber: generated.pdfReport.reportNumber,
          fileName: generated.pdfReport.fileName,
          storagePath: generated.pdfReport.storagePath,
          storageBackend:
            generated.pdfReport.storageBackend === 'firebase_storage'
              ? 'firebase_storage'
              : 'server_private_vault',
          sizeBytes: generated.pdfReport.sizeBytes,
          sha256Hex: generated.pdfReport.sha256Hex,
          verificationCode: generated.pdfReport.verificationCode,
          expiresAt: generated.pdfReport.expiresAt || updatedReport.expiresAt,
          reportStatus: nextStatus,
          fileExists: true,
          savedToMyDocuments: item.savedToMyDocuments,
          vehicleLabel: item.vehicleLabel,
          consultedAt: updatedReport.consultedAt,
          sideImageStoragePath: updatedReport.sideImageStoragePath,
        });
        await recordPremiumVehicleHistory(updatedReport);
      } else {
        setGuestSavedHistories(saveLocalPremiumHistory(updatedReport));
      }

      setPdfFeedback('Tu historial vehicular está listo.');
    } catch {
      setPdfStatusOverrides((prev) => ({
        ...prev,
        [item.reportNumber]: { status: 'failed', fileExists: false },
      }));
      setPdfFeedback('Ocurrió un error al preparar el PDF. Puedes reintentar sin costo adicional.');
    } finally {
      setPdfBusyAction(null);
    }
  };

  const reportActionHandlers: ReportPdfActionHandlers = {
    onDownloadPdf: async (item) => {
      if (
        !canDownloadPremiumPdfReport({
          status: item.status,
          fileExists: item.fileExists,
          expiresAt: item.expiresAt,
        })
      ) {
        setPdfFeedback('El archivo PDF aún no está disponible para descarga.');
        return;
      }
      setPdfBusyAction(`download:${item.reportNumber}`);
      setPdfFeedback(null);
      try {
        const blob = await resolveVerifiedPdfBlob(item);
        if (!blob) {
          setPdfStatusOverrides((prev) => ({
            ...prev,
            [item.reportNumber]: { status: 'failed', fileExists: false },
          }));
          setPdfFeedback(
            'El archivo no se encontró en el almacenamiento privado. Usa "Reintentar PDF" sin costo adicional.'
          );
          return;
        }
        triggerBrowserPdfDownload(blob, item.fileName);
        setPdfFeedback(`PDF descargado: ${item.fileName}`);
      } catch {
        setPdfFeedback('No fue posible descargar el PDF en este momento.');
      } finally {
        setPdfBusyAction(null);
      }
    },

    onPreviewPdf: async (item) => {
      if (
        !canDownloadPremiumPdfReport({
          status: item.status,
          fileExists: item.fileExists,
          expiresAt: item.expiresAt,
        })
      ) {
        return;
      }
      setPdfBusyAction(`preview:${item.reportNumber}`);
      setPdfFeedback(null);
      try {
        const blob = await resolveVerifiedPdfBlob(item);
        if (!blob) {
          setPdfStatusOverrides((prev) => ({
            ...prev,
            [item.reportNumber]: { status: 'failed', fileExists: false },
          }));
          setPdfFeedback('No se encontró el archivo PDF para visualizar.');
          return;
        }
        if (previewState?.blobUrl) {
          URL.revokeObjectURL(previewState.blobUrl);
        }
        const blobUrl = URL.createObjectURL(blob);
        setPreviewState({ item, blobUrl });
      } catch {
        setPdfFeedback('No fue posible abrir la vista previa del informe.');
      } finally {
        setPdfBusyAction(null);
      }
    },

    onShareReport: async (item) => {
      if (
        !canDownloadPremiumPdfReport({
          status: item.status,
          fileExists: item.fileExists,
          expiresAt: item.expiresAt,
        })
      ) {
        return;
      }
      setPdfBusyAction(`share:${item.reportNumber}`);
      setPdfFeedback(null);
      try {
        const shareTitle = `Troppa · Historial Vehicular Premium · ${item.plate}`;
        const shareText = `Informe privado de consulta vehicular Troppa (${item.reportNumber}) · ${item.vehicleLabel} · Placa ${item.plate}. No es certificado oficial del RUNT.`;

        // Prefer sharing the verified PDF file directly via Web Share API when supported
        const blob = await resolveVerifiedPdfBlob(item);
        if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          const pdfFile = new File([blob], item.fileName, { type: 'application/pdf' });
          const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
          if (nav.canShare?.({ files: [pdfFile] })) {
            await navigator.share({
              title: shareTitle,
              text: shareText,
              files: [pdfFile],
            });
            setPdfFeedback('Informe compartido de forma segura.');
            return;
          }
          await navigator.share({
            title: shareTitle,
            text: shareText,
            ...(item.verificationUrl ? { url: item.verificationUrl } : {}),
          });
          setPdfFeedback('Referencia del informe compartida.');
          return;
        }

        // Safe fallback: copy non-PII summary & public QR verification URL (never raw private URLs)
        const copyPayload = item.verificationUrl
          ? `${shareText}\nVerificación: ${item.verificationUrl}`
          : shareText;
        await navigator.clipboard.writeText(copyPayload);
        setPdfFeedback('Resumen y código de verificación copiados para compartir.');
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setPdfFeedback('No se pudo compartir en este dispositivo; puedes descargar el PDF.');
        }
      } finally {
        setPdfBusyAction(null);
      }
    },

    onOpenEmailPanel: (item) => {
      if (
        !canDownloadPremiumPdfReport({
          status: item.status,
          fileExists: item.fileExists,
          expiresAt: item.expiresAt,
        })
      ) {
        return;
      }
      setEmailModalItem(item);
    },

    onSaveToMyDocuments: async (item) => {
      if (
        !canDownloadPremiumPdfReport({
          status: item.status,
          fileExists: item.fileExists,
          expiresAt: item.expiresAt,
        })
      ) {
        return;
      }
      setPdfBusyAction(`docs:${item.reportNumber}`);
      setPdfFeedback(null);
      try {
        onSavePdfToMyDocuments?.({
          id: `pdf_${item.reportNumber}`,
          plate: item.plate,
          fileName: item.fileName,
          sizeBytes: item.sizeBytes || 1,
          sha256Hex: item.sha256Hex || item.verificationCode || 'verified_pdf',
          label: `Historial Vehicular Premium · ${item.plate} (${item.reportNumber})`,
          uploadedAt: item.consultedAt,
        });

        setPdfStatusOverrides((prev) => ({
          ...prev,
          [item.reportNumber]: {
            status: item.status,
            fileExists: item.fileExists,
            savedToMyDocuments: true,
          },
        }));

        if (firebaseUser && item.storagePath) {
          await recordPremiumPdfReport({
            plate: item.plate,
            vehicleId: item.vehicleId,
            reportNumber: item.reportNumber,
            fileName: item.fileName,
            storagePath: item.storagePath,
            storageBackend: item.storageBackend || 'server_private_vault',
            sizeBytes: item.sizeBytes || 1,
            sha256Hex: item.sha256Hex || '00000000',
            verificationCode: item.verificationCode || '00000000',
            expiresAt: item.expiresAt,
            reportStatus: item.status,
            fileExists: item.fileExists,
            savedToMyDocuments: true,
            vehicleLabel: item.vehicleLabel,
            consultedAt: item.consultedAt,
            sideImageStoragePath: item.sideImageStoragePath,
          });
        }

        if (item.linkedReport && item.linkedReport.pdfReport) {
          const updated: PremiumVehicleHistoryReport = {
            ...item.linkedReport,
            pdfReport: {
              ...item.linkedReport.pdfReport,
              savedToMyDocuments: true,
            },
          };
          if (firebaseUser) {
            await recordPremiumVehicleHistory(updated);
          } else {
            setGuestSavedHistories(saveLocalPremiumHistory(updated));
          }
        }

        setPdfFeedback(`Guardado en Mis documentos (${item.fileName}).`);
      } catch {
        setPdfFeedback('No fue posible guardar el informe en Mis documentos.');
      } finally {
        setPdfBusyAction(null);
      }
    },

    onRetryPreparePdf: handlePrepareMissingPdf,

    onOpenFullReport: (item) => {
      if (!item.linkedReport) return;
      setSelectedReportId(item.linkedReport.reportId);
      setMode('informe');
    },
  };

  const filteredSections: PremiumHistorySection[] = useMemo(() => {
    if (!currentReport) return [];
    return currentReport.sections.filter((sec) => {
      if (sectionFilter === 'all') return true;
      if (sectionFilter === 'verified') return sec.status === 'verified' || sec.status === 'stale';
      if (sectionFilter === 'alerts') return sec.confirmedClear === false;
      if (sectionFilter === 'pending')
        return sec.status === 'unavailable' || sec.status === 'query_error';
      return true;
    });
  }, [currentReport, sectionFilter]);

  const timelineEvents = useMemo(() => {
    const rawEvents = currentReport?.timeline?.events ?? [];
    const byCat =
      timelineCategoryFilter === 'all'
        ? rawEvents
        : rawEvents.filter((evt) => evt.category === timelineCategoryFilter);
    const dated = byCat.filter((evt) => evt.date !== null);
    const undated = byCat.filter((evt) => evt.date === null);
    const orderedDated = timelineOrder === 'asc' ? dated : [...dated].reverse();
    return { dated: orderedDated, undated };
  }, [currentReport?.timeline?.events, timelineCategoryFilter, timelineOrder]);

  const unconfiguredProviders = providersInfo.filter((p) => !p.configured);

  const topBarContent = (
    <div
      role="tablist"
      aria-label="Navegación Historial Vehicular Premium"
      className="flex items-center p-[4px] rounded-full bg-[#F1F2F3] dark:bg-[#191C22] gap-1"
    >
      {(
        [
          { id: 'informe', label: 'Informe' },
          { id: 'timeline', label: 'Línea de tiempo' },
          { id: 'consultar', label: 'Consultar' },
          {
            id: 'mis_informes',
            label:
              myReportsCatalog.length > 0
                ? `Mis informes (${myReportsCatalog.length})`
                : 'Mis informes',
          },
        ] as Array<{ id: SheetMode; label: string }>
      ).map((tab) => {
        const selected = mode === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-testid={`premium-history-tab-${tab.id}`}
            aria-selected={selected}
            onClick={() => setMode(tab.id)}
            className={`flex-auto min-h-[36px] px-2 sm:px-3 rounded-full text-[11px] sm:text-[12px] whitespace-nowrap transition-all cursor-pointer ${
              selected
                ? 'bg-white dark:bg-[#2E323D] text-[#222222] dark:text-white font-semibold shadow-[0_2px_8px_rgba(0,0,0,0.08)]'
                : 'text-[#9A9FA6] dark:text-[#9CA3AF] hover:text-[#4B5563] dark:hover:text-white font-normal'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <TroppaSheetShell
      open={open}
      onClose={onClose}
      title="HISTORIAL VEHICULAR PREMIUM"
      titleId="premium-vehicle-history-title"
      closeLabel="Cerrar Historial Vehicular Premium"
      testId="premium-vehicle-history-sheet"
      maxWidth="lg"
      topBar={topBarContent}
    >
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-4 py-3.5 sm:py-4 space-y-3.5">
        {/* ================================================================ */}
        {/* TAB 1: INFORME PREMIUM (HEADER + 16 MANDATORY SECTIONS)          */}
        {/* ================================================================ */}
        {mode === 'informe' && currentReport && (
          <>
            {/* HERO HEADER CARD: Lateral Image + Placa + Marca + Línea + Modelo + Año + Fecha de consulta */}
            <section
              data-testid="premium-history-header-card"
              className="rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 sm:p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-3.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                {/* Saved Lateral Vehicle Image (object-contain, natural blend) */}
                <div className="w-full sm:w-[190px] h-[112px] flex items-center justify-center shrink-0">
                  <img
                    src={headerImgSrc}
                    alt={`${currentReport.brand} ${currentReport.line} ${currentReport.plate}`}
                    data-testid="premium-history-side-image"
                    onError={() => setSideImgFailed(true)}
                    className="max-h-[108px] max-w-full w-auto h-auto object-contain select-none"
                  />
                </div>

                {/* Vehicle Identity Metadata */}
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-center flex-wrap gap-2">
                    <span
                      data-testid="premium-history-plate"
                      className="inline-flex items-center px-2.5 py-0.5 rounded-[8px] bg-[#FACC15] text-[#111111] font-mono text-[13px] font-extrabold tracking-[0.08em] border border-[#111111]/20"
                    >
                      {currentReport.plate}
                    </span>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${getToneBadgeClasses(
                        describeVerificationStatus(currentReport.overallStatus).tone
                      )}`}
                    >
                      {currentReport.isAuthorizedConsultation
                        ? currentReport.isPartial
                          ? 'Resultado parcial'
                          : describeVerificationStatus(currentReport.overallStatus).label
                        : 'Consulta oficial pendiente'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px]">
                    <div>
                      <span className="text-[#8A8F98] dark:text-[#9CA3AF] block text-[11px]">
                        Marca
                      </span>
                      <span
                        data-testid="premium-history-brand"
                        className="font-semibold text-[#1F1F1F] dark:text-white truncate block"
                      >
                        {currentReport.brand}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#8A8F98] dark:text-[#9CA3AF] block text-[11px]">
                        Línea
                      </span>
                      <span
                        data-testid="premium-history-line"
                        className="font-semibold text-[#1F1F1F] dark:text-white truncate block"
                      >
                        {currentReport.line}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#8A8F98] dark:text-[#9CA3AF] block text-[11px]">
                        Modelo
                      </span>
                      <span
                        data-testid="premium-history-model"
                        className="font-semibold text-[#1F1F1F] dark:text-white truncate block"
                      >
                        {currentReport.model}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#8A8F98] dark:text-[#9CA3AF] block text-[11px]">
                        Año
                      </span>
                      <span
                        data-testid="premium-history-year"
                        className="font-semibold text-[#1F1F1F] dark:text-white tabular-nums"
                      >
                        {currentReport.year}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Consultation Timestamp + Actions Row */}
              <div className="pt-3 border-t border-[#ECEEF0] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 text-[11.5px] text-[#6B7079] dark:text-[#9CA3AF]">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span data-testid="premium-history-consulted-at">
                    Última actualización: {formatHistoryDisplayDate(latestCachedUpdateAt ?? currentReport.consultedAt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {currentLiveBundle && onSyncBundleToGarage && (
                    <button
                      type="button"
                      onClick={() => {
                        onSyncBundleToGarage(currentLiveBundle);
                        setSyncedFeedback(true);
                      }}
                      className="min-h-[34px] px-3 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] text-[12px] font-medium text-[#222222] dark:text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#365314] dark:text-[#B5ED33]" />
                      {syncedFeedback ? 'Sincronizado' : 'Sincronizar al garaje'}
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="premium-history-open-query-btn"
                    onClick={() => setMode('consultar')}
                    className="min-h-[34px] px-3.5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {currentReport.isAuthorizedConsultation
                      ? 'Actualizar consulta'
                      : 'Consultar PlacAPI + Verifik'}
                  </button>
                </div>
              </div>

              {savedFeedback && (
                <div className="rounded-[14px] bg-[#F4FBE3] dark:bg-[#B5ED33]/12 px-3 py-2 text-[11.5px] text-[#2F4E0E] dark:text-[#D9F99D] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{savedFeedback}</span>
                </div>
              )}

              {queryBanner && (
                <div className="rounded-[14px] bg-[#FEF3C7] dark:bg-amber-500/15 px-3 py-2 text-[11.5px] text-[#92400E] dark:text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{queryBanner}</span>
                </div>
              )}
            </section>

            {/* IMMEDIATE PDF READY BANNER & 5 FUNCTIONAL REPORT ACTIONS */}
            {currentReportCardItem && (
              <PremiumReportReadyBanner
                item={currentReportCardItem}
                busyAction={pdfBusyAction}
                feedback={pdfFeedback}
                handlers={reportActionHandlers}
              />
            )}

            {/* QUICK ENTRY CARD TO CHRONOLOGICAL TIMELINE */}
            <button
              type="button"
              data-testid="premium-history-timeline-entry-card"
              onClick={() => setMode('timeline')}
              className="w-full text-left rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] hover:border-[#B5ED33] px-4 py-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-[12px] bg-[#F4FBE3] dark:bg-[#B5ED33]/15 text-[#2F4E0E] dark:text-[#B5ED33] flex items-center justify-center shrink-0">
                  <History className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-display font-semibold text-[#1D1D1D] dark:text-white">
                    Línea de tiempo cronológica
                  </p>
                  <p className="text-[11.5px] text-[#6B7079] dark:text-[#9CA3AF] truncate">
                    {currentReport.timeline.totalEventsCount > 0
                      ? `${currentReport.timeline.totalEventsCount} acontecimientos${
                          currentReport.timeline.ownershipSummary.ownersCountConfirmed &&
                          currentReport.timeline.ownershipSummary.ownersCount !== null
                            ? ` · ${currentReport.timeline.ownershipSummary.ownersCount} ${
                                currentReport.timeline.ownershipSummary.ownersCount === 1
                                  ? 'propietario'
                                  : 'propietarios'
                              }`
                            : ''
                        }`
                      : 'Consulta PlacAPI + Verifik para ver la vida cronológica del vehículo'}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F1F2F3] dark:bg-[#191C22] text-[11px] font-semibold text-[#222222] dark:text-white shrink-0">
                Ver
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </button>

            {/* FILTER BAR + QUICK SECTION JUMP PILLS */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {(
                  [
                    { id: 'all', label: `Todas (${currentReport.sections.length})` },
                    {
                      id: 'verified',
                      label: `Verificadas (${currentReport.sections.filter((s) => s.status === 'verified' || s.status === 'stale').length})`,
                    },
                    {
                      id: 'alerts',
                      label: `Alertas (${currentReport.sections.filter((s) => s.confirmedClear === false).length})`,
                    },
                    {
                      id: 'pending',
                      label: `No disponibles (${currentReport.sections.filter((s) => s.status === 'unavailable' || s.status === 'query_error').length})`,
                    },
                  ] as Array<{ id: SectionFilter; label: string }>
                ).map((f) => {
                  const active = sectionFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSectionFilter(f.id)}
                      className={`min-h-[32px] px-3 rounded-full text-[11.5px] whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#17191E] dark:bg-[#B5ED33] text-white dark:text-[#1D2215] font-semibold'
                          : 'bg-white dark:bg-[#23262E] text-[#5F646D] dark:text-[#CBD5E1] hover:bg-[#ECEEF0] dark:hover:bg-[#2E323D]'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              {/* Horizontal Section Index */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {currentReport.sections.map((sec, idx) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => jumpToSection(sec.id)}
                    className="min-h-[28px] px-2.5 rounded-full bg-[#ECEEF0] dark:bg-[#191C22] hover:bg-[#E2E5E9] dark:hover:bg-[#2C303A] text-[11px] font-medium text-[#3A3E45] dark:text-[#D1D5DB] whitespace-nowrap cursor-pointer"
                  >
                    {idx + 1}. {sec.title}
                  </button>
                ))}
              </div>
            </div>

            {/* ALL 16 ORGANIZED SECTIONS */}
            <div className="space-y-3" data-testid="premium-history-sections-list">
              {filteredSections.map((section) => {
                const statusInfo = describeVerificationStatus(section.status);
                const expanded = isSectionExpanded(section.id);

                return (
                  <article
                    key={section.id}
                    ref={(el) => {
                      sectionRefs.current[section.id] = el;
                    }}
                    data-testid={`premium-section-${section.id}`}
                    className="rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-3"
                  >
                    {/* Section Header */}
                    <button
                      type="button"
                      onClick={() => toggleSectionExpanded(section.id)}
                      aria-expanded={expanded}
                      className="w-full flex items-start justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] text-[#222222] dark:text-[#B5ED33] flex items-center justify-center shrink-0 mt-0.5">
                          {renderSectionIcon(section.id, 'w-4 h-4')}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-[14.5px] font-display font-semibold text-[#1D1D1D] dark:text-white tracking-[-0.01em]">
                            {section.title}
                          </h3>
                          <div className="flex flex-col gap-0.5 mt-1 text-[11px] text-[#7D828A] dark:text-[#9CA3AF] leading-snug">
                            <span className="break-words">Fuente: {section.sourceLabel}</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>
                                {section.consultedAt
                                  ? formatHistoryDisplayDate(section.consultedAt)
                                  : 'Sin consulta registrada'}
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {section.confirmedClear === false && (
                          <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#FEE2E2] dark:bg-rose-500/20 text-[#991B1B] dark:text-rose-200">
                            Alerta
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold ${getToneBadgeClasses(
                            statusInfo.tone
                          )}`}
                        >
                          {statusInfo.shortLabel}
                        </span>
                        {expanded ? (
                          <ChevronUp className="w-4 h-4 text-[#8A8F98]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#8A8F98]" />
                        )}
                      </div>
                    </button>

                    {/* Section Body */}
                    {expanded && (
                      <div className="space-y-3 pt-1">
                        <p className="text-[12.5px] text-[#4B5058] dark:text-[#D1D5DB] leading-relaxed">
                          {section.summaryText}
                        </p>

                        {/* Structured Fields Grid */}
                        {section.fields.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {section.fields.map((field, idx) => (
                              <div
                                key={`${section.id}_f_${idx}`}
                                className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] px-3 py-2"
                              >
                                <span className="block text-[10.5px] text-[#7D828A] dark:text-[#9CA3AF]">
                                  {field.label}
                                </span>
                                <span
                                  className={`block text-[12.5px] font-semibold mt-0.5 break-words ${getFieldValueToneClasses(
                                    field.tone
                                  )}`}
                                >
                                  {field.value}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Detailed Records / Timeline */}
                        {section.records.length > 0 && (
                          <div className="space-y-2">
                            {section.records.map((row) => (
                              <div
                                key={row.id}
                                className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] px-3.5 py-2.5 flex items-start justify-between gap-3"
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <p className="text-[12.5px] font-semibold text-[#1F1F1F] dark:text-white break-words">
                                    {row.title}
                                  </p>
                                  {row.subtitle && (
                                    <p className="text-[11.5px] text-[#5F646D] dark:text-[#9CA3AF] break-words">
                                      {row.subtitle}
                                    </p>
                                  )}
                                  {(row.date || row.meta) && (
                                    <p className="text-[11px] text-[#7D828A] dark:text-[#8A919E]">
                                      {[row.date, row.meta].filter(Boolean).join(' · ')}
                                    </p>
                                  )}
                                </div>
                                {row.badge && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${getToneBadgeClasses(
                                      row.badgeTone ?? 'neutral'
                                    )}`}
                                  >
                                    {row.badge}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Explicit Truthfulness / Caution Notice */}
                        {section.cautionNotice && (
                          <div className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] border border-[#E5E7EB] dark:border-white/[0.06] px-3 py-2 flex items-start gap-2 text-[11px] text-[#5F646D] dark:text-[#9CA3AF] leading-relaxed">
                            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#5F646D] dark:text-[#B5ED33]" />
                            <span>{section.cautionNotice}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Provider Retention & Privacy Footnote */}
            <div className="rounded-[18px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] px-4 py-3 text-[11px] text-[#6B7079] dark:text-[#9CA3AF] space-y-1">
              <p className="font-semibold text-[#222222] dark:text-white">
                Conservación y privacidad (Ley 1581 de 2012)
              </p>
              <p>
                Los historiales autorizados se conservan vinculados a tu cuenta hasta{' '}
                <strong className="text-[#1F1F1F] dark:text-white">
                  {formatHistoryShortDate(currentReport.expiresAt)}
                </strong>{' '}
                ({currentReport.effectiveRetentionDays} días) según las condiciones de conservación de cada proveedor. Los datos personales de terceros permanecen anonimizados.
              </p>
            </div>
          </>
        )}

        {/* EMPTY STATE WHEN NO VEHICLE IS SELECTED IN INFORME TAB */}
        {mode === 'informe' && !currentReport && (
          <div className="rounded-[22px] bg-white dark:bg-[#23262E] p-6 text-center space-y-3 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
            <Car className="w-8 h-8 mx-auto text-[#5F646D] dark:text-[#B5ED33]" />
            <h3 className="text-[15px] font-display font-semibold text-[#1D1D1D] dark:text-white">
              Consulta cualquier placa de Colombia
            </h3>
            <p className="text-[12.5px] text-[#6B7079] dark:text-[#9CA3AF] leading-relaxed">
              Consolida en un solo informe las 16 secciones del Historial Vehicular Premium mediante PlacAPI y Verifik.
            </p>
            <button
              type="button"
              onClick={() => setMode('consultar')}
              className="min-h-[42px] px-5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[13px] font-semibold cursor-pointer"
            >
              Iniciar nueva consulta
            </button>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 2: LÍNEA DE TIEMPO CRONOLÓGICA DEL VEHÍCULO                  */}
        {/* ================================================================ */}
        {mode === 'timeline' && currentReport && (
          <div className="space-y-3.5" data-testid="premium-timeline-view">
            {/* Compact Vehicle Context Header */}
            <section className="rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] px-4 py-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-[7px] bg-[#FACC15] text-[#111111] font-mono text-[12px] font-extrabold tracking-[0.06em] border border-[#111111]/20">
                    {currentReport.plate}
                  </span>
                  <span className="text-[13.5px] font-display font-semibold text-[#1D1D1D] dark:text-white truncate">
                    {currentReport.brand} {currentReport.line} {currentReport.year}
                  </span>
                </div>
                <p className="text-[11px] text-[#7D828A] dark:text-[#9CA3AF] flex items-center gap-1">
                  <Calendar className="w-3 h-3 shrink-0" />
                  <span>Consulta: {formatHistoryDisplayDate(currentReport.consultedAt)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMode('consultar')}
                className="min-h-[32px] px-3 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[11.5px] font-semibold shrink-0 cursor-pointer"
              >
                Actualizar
              </button>
            </section>

            {/* CONFIRMED-ONLY OWNERSHIP COUNT & TENURE CARD */}
            {(() => {
              const own = currentReport.timeline.ownershipSummary;
              const ownStatus = describeVerificationStatus(own.verificationStatus);
              return (
                <section
                  data-testid="premium-timeline-ownership-card"
                  className="rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-3"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] text-[#222222] dark:text-[#B5ED33] flex items-center justify-center shrink-0 mt-0.5">
                        <Users className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-[14px] font-display font-semibold text-[#1D1D1D] dark:text-white">
                          Propietarios y tiempo de permanencia
                        </h3>
                        <p className="text-[11px] text-[#7D828A] dark:text-[#9CA3AF] mt-0.5 break-words">
                          Fuente: {own.sourceLabel}
                          {own.consultedAt ? ` · ${formatHistoryShortDate(own.consultedAt)}` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${getToneBadgeClasses(
                        ownStatus.tone
                      )}`}
                    >
                      {ownStatus.shortLabel}
                    </span>
                  </div>

                  {own.ownersCountConfirmed && own.ownersCount !== null ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] px-3 py-2">
                          <span className="block text-[10.5px] text-[#7D828A] dark:text-[#9CA3AF]">
                            Propietarios confirmados
                          </span>
                          <span
                            data-testid="premium-timeline-owners-count"
                            className="block text-[15px] font-display font-semibold text-[#1F1F1F] dark:text-white tabular-nums mt-0.5"
                          >
                            {own.ownersCount}
                          </span>
                        </div>
                        <div className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] px-3 py-2">
                          <span className="block text-[10.5px] text-[#7D828A] dark:text-[#9CA3AF]">
                            Cambios de propietario
                          </span>
                          <span className="block text-[15px] font-display font-semibold text-[#1F1F1F] dark:text-white tabular-nums mt-0.5">
                            {own.ownershipChangesCount !== null
                              ? own.ownershipChangesCount
                              : 'No confirmado'}
                          </span>
                        </div>
                      </div>

                      {own.tenures.length > 0 && (
                        <div className="space-y-1.5" data-testid="premium-timeline-tenures-list">
                          {own.tenures.map((tenure) => (
                            <div
                              key={`tenure_${tenure.order}`}
                              className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] px-3 py-2.5 flex items-start justify-between gap-2.5"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <p className="text-[12.5px] font-semibold text-[#1F1F1F] dark:text-white">
                                  {tenure.label}
                                </p>
                                <p className="text-[11px] text-[#5F646D] dark:text-[#9CA3AF]">
                                  {tenure.ownerCategory === 'persona_natural'
                                    ? 'Persona natural'
                                    : tenure.ownerCategory === 'persona_juridica'
                                      ? 'Persona jurídica'
                                      : 'Tipo no especificado'}
                                  {tenure.acquisitionDate
                                    ? ` · Desde ${formatHistoryShortDate(tenure.acquisitionDate)}`
                                    : ''}
                                  {tenure.endDate
                                    ? ` hasta ${formatHistoryShortDate(tenure.endDate)}`
                                    : tenure.isCurrent
                                      ? ' · Vigente'
                                      : ''}
                                </p>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${getToneBadgeClasses(
                                  tenure.durationConfirmed ? 'positive' : 'neutral'
                                )}`}
                              >
                                {tenure.durationConfirmed && tenure.durationLabel
                                  ? tenure.durationLabel
                                  : 'Permanencia no confirmada'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      data-testid="premium-timeline-owners-unconfirmed"
                      className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] px-3 py-2.5 text-[12px] text-[#5F646D] dark:text-[#9CA3AF] leading-relaxed"
                    >
                      Cantidad de propietarios y tiempo de permanencia no confirmados todavía. Solo se muestran cuando están verificados por una fuente autorizada.
                    </div>
                  )}

                  {/* Ley 1581 Third-Party Privacy Protection Notice */}
                  <div className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] border border-[#E5E7EB] dark:border-white/[0.06] px-3 py-2 flex items-start gap-2 text-[11px] text-[#5F646D] dark:text-[#9CA3AF] leading-relaxed">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#365314] dark:text-[#B5ED33]" />
                    <span>{own.privacyNotice}</span>
                  </div>
                </section>
              );
            })()}

            {/* TIMELINE CONTROLS: ORDER + CATEGORY FILTER PILLS */}
            {currentReport.timeline.totalEventsCount > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[12px] font-semibold text-[#3A3E45] dark:text-[#D1D5DB]">
                    {currentReport.timeline.totalEventsCount} acontecimientos registrados
                  </p>
                  <div className="flex items-center p-[3px] rounded-full bg-white dark:bg-[#23262E] gap-0.5 shadow-[0_1px_6px_rgba(0,0,0,0.04)]">
                    <button
                      type="button"
                      data-testid="premium-timeline-sort-asc"
                      onClick={() => setTimelineOrder('asc')}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                        timelineOrder === 'asc'
                          ? 'bg-[#17191E] dark:bg-[#B5ED33] text-white dark:text-[#1D2215]'
                          : 'text-[#6B7079] dark:text-[#9CA3AF]'
                      }`}
                    >
                      Cronológico
                    </button>
                    <button
                      type="button"
                      data-testid="premium-timeline-sort-desc"
                      onClick={() => setTimelineOrder('desc')}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                        timelineOrder === 'desc'
                          ? 'bg-[#17191E] dark:bg-[#B5ED33] text-white dark:text-[#1D2215]'
                          : 'text-[#6B7079] dark:text-[#9CA3AF]'
                      }`}
                    >
                      Recientes
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setTimelineCategoryFilter('all')}
                    className={`min-h-[30px] px-3 rounded-full text-[11px] whitespace-nowrap transition-colors cursor-pointer ${
                      timelineCategoryFilter === 'all'
                        ? 'bg-[#17191E] dark:bg-[#B5ED33] text-white dark:text-[#1D2215] font-semibold'
                        : 'bg-white dark:bg-[#23262E] text-[#5F646D] dark:text-[#CBD5E1] hover:bg-[#ECEEF0] dark:hover:bg-[#2E323D]'
                    }`}
                  >
                    Todos ({currentReport.timeline.totalEventsCount})
                  </button>
                  {currentReport.timeline.availableCategories.map((cat) => {
                    const count = currentReport.timeline.events.filter(
                      (evt) => evt.category === cat
                    ).length;
                    const active = timelineCategoryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setTimelineCategoryFilter(cat)}
                        className={`min-h-[30px] px-3 rounded-full text-[11px] whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#17191E] dark:bg-[#B5ED33] text-white dark:text-[#1D2215] font-semibold'
                            : 'bg-white dark:bg-[#23262E] text-[#5F646D] dark:text-[#CBD5E1] hover:bg-[#ECEEF0] dark:hover:bg-[#2E323D]'
                        }`}
                      >
                        {VEHICLE_TIMELINE_CATEGORY_LABELS[cat]} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* VERTICAL CHRONOLOGICAL TIMELINE */}
            {timelineEvents.dated.length > 0 || timelineEvents.undated.length > 0 ? (
              <div className="space-y-4" data-testid="premium-timeline-events-list">
                {timelineEvents.dated.length > 0 && (
                  <ol className="relative pl-6 space-y-3 before:content-[''] before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-[2px] before:bg-[#E2E5E9] dark:before:bg-white/[0.12]">
                    {timelineEvents.dated.map((evt) => {
                      const statusInfo = describeVerificationStatus(evt.verificationStatus);
                      return (
                        <li
                          key={evt.id}
                          data-testid={`premium-timeline-event-${evt.id}`}
                          className="relative"
                        >
                          <span
                            className={`absolute -left-6 top-3.5 w-[30px] h-[30px] rounded-full border flex items-center justify-center shadow-xs ${getTimelineNodeClasses(
                              evt.severityTone
                            )}`}
                          >
                            {renderTimelineCategoryIcon(evt.category, 'w-3.5 h-3.5')}
                          </span>

                          <article className="ml-2 rounded-[18px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-2">
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#1D1D1D] dark:text-white tabular-nums">
                                  <Calendar className="w-3 h-3 text-[#7D828A]" />
                                  {evt.displayDate}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-[#F1F2F3] dark:bg-[#191C22] text-[10.5px] font-medium text-[#4B5058] dark:text-[#D1D5DB]">
                                  {evt.categoryLabel}
                                </span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${getToneBadgeClasses(
                                  statusInfo.tone
                                )}`}
                              >
                                {statusInfo.shortLabel}
                              </span>
                            </div>

                            <div className="space-y-1">
                              <h4 className="text-[13px] font-display font-semibold text-[#1D1D1D] dark:text-white leading-snug break-words">
                                {evt.title}
                              </h4>
                              <p className="text-[12px] text-[#4B5058] dark:text-[#D1D5DB] leading-relaxed break-words">
                                {evt.description}
                              </p>
                              {evt.meta && (
                                <p className="text-[11px] text-[#7D828A] dark:text-[#9CA3AF] break-words">
                                  {evt.meta}
                                </p>
                              )}
                            </div>

                            <div className="pt-2 border-t border-[#F1F2F3] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-1.5 text-[10.5px] text-[#7D828A] dark:text-[#9CA3AF]">
                              <span className="break-words">Fuente: {evt.sourceLabel}</span>
                              <span>Estado: {statusInfo.label}</span>
                            </div>
                          </article>
                        </li>
                      );
                    })}
                  </ol>
                )}

                {timelineEvents.undated.length > 0 && (
                  <div className="space-y-2.5">
                    <p className="text-[11.5px] font-semibold text-[#6B7079] dark:text-[#9CA3AF] px-1">
                      Sin fecha exacta reportada por la fuente ({timelineEvents.undated.length})
                    </p>
                    <ol className="relative pl-6 space-y-3 before:content-[''] before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-[2px] before:border-l-2 before:border-dashed before:border-[#D1D5DB] dark:before:border-white/[0.15]">
                      {timelineEvents.undated.map((evt) => {
                        const statusInfo = describeVerificationStatus(evt.verificationStatus);
                        return (
                          <li
                            key={evt.id}
                            data-testid={`premium-timeline-event-${evt.id}`}
                            className="relative"
                          >
                            <span
                              className={`absolute -left-6 top-3.5 w-[30px] h-[30px] rounded-full border flex items-center justify-center ${getTimelineNodeClasses(
                                evt.severityTone
                              )}`}
                            >
                              {renderTimelineCategoryIcon(evt.category, 'w-3.5 h-3.5')}
                            </span>

                            <article className="ml-2 rounded-[18px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-2">
                              <div className="flex items-start justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7D828A] dark:text-[#9CA3AF]">
                                    <Clock className="w-3 h-3" />
                                    {evt.displayDate}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-[#F1F2F3] dark:bg-[#191C22] text-[10.5px] font-medium text-[#4B5058] dark:text-[#D1D5DB]">
                                    {evt.categoryLabel}
                                  </span>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${getToneBadgeClasses(
                                    statusInfo.tone
                                  )}`}
                                >
                                  {statusInfo.shortLabel}
                                </span>
                              </div>

                              <div className="space-y-1">
                                <h4 className="text-[13px] font-display font-semibold text-[#1D1D1D] dark:text-white leading-snug break-words">
                                  {evt.title}
                                </h4>
                                <p className="text-[12px] text-[#4B5058] dark:text-[#D1D5DB] leading-relaxed break-words">
                                  {evt.description}
                                </p>
                                {evt.meta && (
                                  <p className="text-[11px] text-[#7D828A] dark:text-[#9CA3AF] break-words">
                                    {evt.meta}
                                  </p>
                                )}
                              </div>

                              <div className="pt-2 border-t border-[#F1F2F3] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-1.5 text-[10.5px] text-[#7D828A] dark:text-[#9CA3AF]">
                                <span className="break-words">Fuente: {evt.sourceLabel}</span>
                                <span>Estado: {statusInfo.label}</span>
                              </div>
                            </article>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </div>
            ) : (
              <div
                data-testid="premium-timeline-empty"
                className="rounded-[22px] bg-white dark:bg-[#23262E] p-5 text-center space-y-3 shadow-[0_2px_12px_rgba(0,0,0,0.03)]"
              >
                <History className="w-8 h-8 mx-auto text-[#8A8F98] dark:text-[#B5ED33]" />
                <h3 className="text-[14.5px] font-display font-semibold text-[#1D1D1D] dark:text-white">
                  Aún no hay acontecimientos cronológicos verificados
                </h3>
                <p className="text-[12px] text-[#6B7079] dark:text-[#9CA3AF] leading-relaxed">
                  {currentReport.timeline.notice ||
                    'Cuando consultes PlacAPI y Verifik, aquí verás en orden cronológico matrícula inicial, cambios de propietario, traspasos, prendas, revisiones tecnomecánicas, seguros, siniestros y trámites autorizados.'}
                </p>
                <button
                  type="button"
                  onClick={() => setMode('consultar')}
                  className="min-h-[40px] px-4 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[12.5px] font-semibold cursor-pointer"
                >
                  Consultar PlacAPI + Verifik
                </button>
              </div>
            )}

            {/* Persistence Footnote */}
            <div className="rounded-[18px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] px-4 py-3 text-[11px] text-[#6B7079] dark:text-[#9CA3AF] space-y-1">
              <p className="font-semibold text-[#222222] dark:text-white">
                Línea de tiempo guardada con tu historial
              </p>
              <p>
                Cada línea de tiempo cronológica se almacena vinculada a tu cuenta como parte del Historial Vehicular Premium hasta{' '}
                <strong className="text-[#1F1F1F] dark:text-white">
                  {formatHistoryShortDate(currentReport.expiresAt)}
                </strong>
                . La ausencia de un evento no garantiza inexistencia fuera de las fuentes consultadas.
              </p>
            </div>
          </div>
        )}

        {mode === 'timeline' && !currentReport && (
          <div className="rounded-[22px] bg-white dark:bg-[#23262E] p-6 text-center space-y-3 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
            <History className="w-8 h-8 mx-auto text-[#5F646D] dark:text-[#B5ED33]" />
            <h3 className="text-[15px] font-display font-semibold text-[#1D1D1D] dark:text-white">
              Sin vehículo seleccionado
            </h3>
            <p className="text-[12.5px] text-[#6B7079] dark:text-[#9CA3AF] leading-relaxed">
              Realiza una consulta autorizada para construir y guardar la línea de tiempo cronológica del vehículo.
            </p>
            <button
              type="button"
              onClick={() => setMode('consultar')}
              className="min-h-[42px] px-5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[13px] font-semibold cursor-pointer"
            >
              Iniciar nueva consulta
            </button>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 3: COMPRA Y CONSULTA CON ONE PAY (11-STEP VERIFIED FLOW)     */}
        {/* ================================================================ */}
        {mode === 'consultar' && (
          <form onSubmit={handleStartOnePayPurchase} noValidate className="space-y-3.5">
            {/* Duplicate-Charge Protection Banner when plate already has a valid acquired report */}
            {existingAcquiredReportForInputPlate && (
              <div
                data-testid="onepay-already-acquired-banner"
                className="rounded-[20px] bg-[#ECFCCB] dark:bg-[#B5ED33]/15 border border-[#B5ED33]/60 px-4 py-3.5 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-1 text-[12px] text-[#2F4A12] dark:text-[#D9F99D]">
                  <p className="font-semibold">
                    Ya adquiriste el Historial Vehicular Premium de{' '}
                    {existingAcquiredReportForInputPlate.plate}
                  </p>
                  <p className="text-[11.5px] opacity-90">
                    Puedes abrirlo y descargar el PDF nuevamente sin volver a pagar ni consumir otra consulta.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (existingAcquiredReportForInputPlate.linkedReport) {
                      setSelectedReportId(
                        existingAcquiredReportForInputPlate.linkedReport.reportId
                      );
                      setMode('informe');
                    } else {
                      setMode('mis_informes');
                    }
                  }}
                  className="min-h-[34px] px-3.5 rounded-full bg-[#17191E] dark:bg-[#B5ED33] text-white dark:text-[#1D2215] text-[11.5px] font-semibold shrink-0 cursor-pointer"
                >
                  Abrir sin costo
                </button>
              </div>
            )}

            {/* One Pay Price & Enabled Colombian Payment Methods Card */}
            <section
              data-testid="onepay-checkout-pricing-card"
              className="rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 sm:p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-[12px] bg-[#B5ED33] text-[#1D2215] flex items-center justify-center shrink-0 mt-0.5">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-[14.5px] font-display font-semibold text-[#1D1D1D] dark:text-white">
                        {onePayConfig?.products.historial_vehicular_premium.title ||
                          'Historial Vehicular Premium Troppa'}
                      </h3>
                      <span className="px-2 py-0.5 rounded-full bg-[#F1F2F3] dark:bg-[#191C22] text-[10px] font-semibold text-[#4B5058] dark:text-[#CBD5E1]">
                        One Pay ·{' '}
                        {onePayConfig?.environment === 'production'
                          ? 'Producción'
                          : 'Sandbox (Pruebas)'}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-[#6B7079] dark:text-[#9CA3AF] mt-0.5 leading-relaxed">
                      Pago único verificado en One Pay. Incluye consolidación PlacAPI + Verifik, 16 secciones, línea de tiempo y PDF corporativo descargable.
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="block text-[10.5px] text-[#7D828A] dark:text-[#9CA3AF]">
                    Valor total
                  </span>
                  <span
                    data-testid="onepay-price-cop"
                    className="block text-[17px] font-display font-bold text-[#1D1D1D] dark:text-white tabular-nums"
                  >
                    {formatCopPrice(
                      onePayConfig?.products.historial_vehicular_premium.priceCop ?? 29900
                    )}
                  </span>
                  <span className="block text-[10px] text-[#7D828A] dark:text-[#9CA3AF]">COP</span>
                </div>
              </div>

              {/* Enabled One Pay Methods */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-[#5F646D] dark:text-[#9CA3AF]">
                  Métodos habilitados en One Pay
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    onePayConfig?.supportedMethods ?? [
                      { id: 'credit_card', label: 'Tarjetas de crédito', enabled: true },
                      { id: 'debit_card', label: 'Tarjetas débito', enabled: true },
                      { id: 'pse', label: 'PSE', enabled: true },
                      { id: 'digital_wallets', label: 'Billeteras digitales', enabled: true },
                      { id: 'bank_transfer', label: 'Transferencias bancarias', enabled: true },
                      { id: 'other_authorized', label: 'Otros métodos autorizados', enabled: true },
                    ]
                  )
                    .filter((m) => m.enabled)
                    .map((method) => {
                      const active = selectedPaymentMethod === method.id;
                      return (
                        <button
                          key={method.id}
                          type="button"
                          onClick={() =>
                            setSelectedPaymentMethod(
                              active ? 'onepay_omnichannel' : method.id
                            )
                          }
                          className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#17191E] dark:bg-[#B5ED33] text-white dark:text-[#1D2215] font-semibold'
                              : 'bg-[#F1F2F3] dark:bg-[#191C22] text-[#3A3E45] dark:text-[#D1D5DB] hover:bg-[#E7E9EC] dark:hover:bg-[#2C303A]'
                          }`}
                        >
                          {method.label}
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="rounded-[12px] bg-[#F7F8F9] dark:bg-[#191C22] px-3 py-2 flex items-start gap-2 text-[11px] text-[#5F646D] dark:text-[#9CA3AF]">
                <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#365314] dark:text-[#B5ED33]" />
                <span>
                  El pago se procesa directamente en la pasarela certificada de One Pay. Troppa nunca solicita ni almacena números de tarjeta ni códigos CVV.
                </span>
              </div>

              {onePayConfig && !onePayConfig.configured && onePayConfig.configurationMessage && (
                <div
                  data-testid="onepay-config-notice"
                  className="rounded-[14px] bg-[#FEF3C7] dark:bg-amber-500/15 px-3.5 py-2.5 text-[11.5px] text-[#92400E] dark:text-amber-200 flex items-start gap-2"
                >
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{onePayConfig.configurationMessage}</span>
                </div>
              )}
            </section>

            {/* Active One Pay Order Status & Checkout Link Card (Steps 4–11) */}
            {currentPlateOnePayOrder && (
              <section
                data-testid="onepay-active-order-card"
                className="rounded-[22px] bg-white dark:bg-[#23262E] border border-[#B5ED33]/60 dark:border-[#B5ED33]/35 p-4 sm:p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] space-y-3"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-1">
                    <p className="text-[13.5px] font-display font-semibold text-[#1D1D1D] dark:text-white">
                      Orden de pago One Pay · {currentPlateOnePayOrder.plate}
                    </p>
                    <p className="text-[11px] font-mono text-[#5F646D] dark:text-[#9CA3AF] break-all">
                      ID: {currentPlateOnePayOrder.transactionId}
                    </p>
                    <p className="text-[11.5px] text-[#5F646D] dark:text-[#9CA3AF]">
                      {formatCopPrice(currentPlateOnePayOrder.amountCop)} COP ·{' '}
                      {formatOnePayMethodLabel(currentPlateOnePayOrder.paymentMethod)}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${getToneBadgeClasses(
                      describeOnePayStatus(currentPlateOnePayOrder.status).tone
                    )}`}
                  >
                    {describeOnePayStatus(currentPlateOnePayOrder.status).label}
                  </span>
                </div>

                {paymentFeedback && (
                  <div className="rounded-[12px] bg-[#F7F8F9] dark:bg-[#191C22] px-3 py-2 text-[11.5px] text-[#3A3E45] dark:text-[#D1D5DB]">
                    {paymentFeedback}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {currentPlateOnePayOrder.status === 'pendiente' &&
                    isValidSafeHttpsUrl(currentPlateOnePayOrder.paymentLink) && (
                      <a
                        href={currentPlateOnePayOrder.paymentLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="onepay-checkout-link"
                        className="min-h-[40px] px-4 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[12.5px] font-semibold inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Ir a pagar en One Pay</span>
                      </a>
                    )}

                  {(currentPlateOnePayOrder.status === 'pendiente' ||
                    (currentPlateOnePayOrder.status === 'aprobado' &&
                      !currentPlateOnePayOrder.fulfilledReportId)) && (
                    <button
                      type="button"
                      disabled={
                        loading || paymentActionBusy === currentPlateOnePayOrder.transactionId
                      }
                      onClick={() => {
                        if (currentPlateOnePayOrder.status === 'aprobado') {
                          void executeApprovedOrderFulfillment(currentPlateOnePayOrder);
                        } else {
                          void handleVerifyOnePayStatus(
                            currentPlateOnePayOrder.transactionId,
                            true
                          );
                        }
                      }}
                      className="min-h-[40px] px-4 rounded-full bg-[#17191E] dark:bg-white text-white dark:text-[#17191E] text-[12.5px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                    >
                      {loading || paymentActionBusy === currentPlateOnePayOrder.transactionId ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>
                        {currentPlateOnePayOrder.status === 'aprobado'
                          ? 'Generar informe y PDF ahora'
                          : 'Verificar pago y generar informe'}
                      </span>
                    </button>
                  )}

                  {(currentPlateOnePayOrder.status === 'pendiente' ||
                    (currentPlateOnePayOrder.status === 'aprobado' &&
                      !currentPlateOnePayOrder.fulfilledReportId)) && (
                    <button
                      type="button"
                      disabled={paymentActionBusy === currentPlateOnePayOrder.transactionId}
                      onClick={() =>
                        void handleCancelOrRefundOnePay(currentPlateOnePayOrder.transactionId)
                      }
                      className="min-h-[38px] px-3.5 rounded-full bg-[#F1F2F3] dark:bg-[#191C22] hover:bg-[#FEE2E2] dark:hover:bg-rose-500/20 text-[#5F646D] hover:text-[#991B1B] dark:text-[#9CA3AF] dark:hover:text-rose-200 text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>
                        {currentPlateOnePayOrder.status === 'pendiente'
                          ? 'Cancelar orden'
                          : 'Solicitar devolución'}
                      </span>
                    </button>
                  )}
                </div>
              </section>
            )}

            {unconfiguredProviders.length > 0 && (
              <div className="rounded-[20px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] px-4 py-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] flex items-start gap-3">
                <Info className="w-4 h-4 text-[#2B2B2B] dark:text-[#B5ED33] shrink-0 mt-0.5" />
                <div className="text-[12px] text-[#5F646D] dark:text-[#9CA3AF] leading-relaxed">
                  <p className="font-semibold text-[#1F1F1F] dark:text-white">
                    Estado de proveedores vehiculares
                  </p>
                  <p className="mt-0.5">
                    {unconfiguredProviders.map((p) => p.name).join(' · ')} aún no tiene credenciales configuradas en el servidor. Si una fuente no responde tras la aprobación del pago, Troppa mostrará únicamente los resultados verificados de las fuentes activas como resultado parcial.
                  </p>
                </div>
              </div>
            )}

            <div className="rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 sm:p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-3.5">
              <h3 className="text-[15.5px] font-display font-normal text-[#262626] dark:text-[#E5E7EB] tracking-[-0.015em]">
                Datos del <strong className="font-semibold text-[#1D1D1D] dark:text-white">vehículo</strong>
              </h3>

              <div>
                <label
                  htmlFor="premium-history-plate-input"
                  className="block text-[12px] text-[#7D828A] dark:text-[#9CA3AF] mb-1.5"
                >
                  Placa
                </label>
                <input
                  id="premium-history-plate-input"
                  data-testid="premium-history-plate-input"
                  type="text"
                  value={plate}
                  onChange={(e) =>
                    setPlate(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                  }
                  placeholder="EJ. BDQ25I o ABC123"
                  autoComplete="off"
                  className="w-full h-[42px] px-4 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[13.5px] font-medium uppercase tracking-[0.04em] text-[#222222] dark:text-white placeholder:text-[#A4A8AF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-7">
                  <label
                    htmlFor="premium-history-city-select"
                    className="block text-[12px] text-[#7D828A] dark:text-[#9CA3AF] mb-1.5"
                  >
                    Ciudad (Pico y Placa)
                  </label>
                  <div className="relative">
                    <select
                      id="premium-history-city-select"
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
                <p className="text-[12px] text-[#B91C1C] dark:text-rose-300 font-medium">
                  {gpsError}
                </p>
              )}
            </div>

            <div className="rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 sm:p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-3.5">
              <h3 className="text-[15.5px] font-display font-normal text-[#262626] dark:text-[#E5E7EB] tracking-[-0.015em]">
                Datos del <strong className="font-semibold text-[#1D1D1D] dark:text-white">propietario</strong>
              </h3>

              <div>
                <label
                  htmlFor="premium-history-doctype"
                  className="block text-[12px] text-[#7D828A] dark:text-[#9CA3AF] mb-1.5"
                >
                  Tipo de documento
                </label>
                <div className="relative">
                  <select
                    id="premium-history-doctype"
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
                <div>
                  <label
                    htmlFor="premium-history-docnum"
                    className="block text-[12px] text-[#7D828A] dark:text-[#9CA3AF] mb-1.5"
                  >
                    Número de documento (requerido para PlacAPI/RUNT)
                  </label>
                  <input
                    id="premium-history-docnum"
                    data-testid="premium-history-doc-input"
                    type="text"
                    inputMode="numeric"
                    value={docNumber}
                    onChange={(e) =>
                      setDocNumber(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 20))
                    }
                    placeholder="Cédula o NIT"
                    autoComplete="off"
                    className="w-full h-[42px] px-4 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[13px] font-medium text-[#222222] dark:text-white placeholder:text-[#A4A8AF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="premium-history-surname"
                    className="block text-[12px] text-[#7D828A] dark:text-[#9CA3AF] mb-1.5"
                  >
                    Primer apellido (opcional, siniestros)
                  </label>
                  <input
                    id="premium-history-surname"
                    type="text"
                    value={primerApellido}
                    onChange={(e) => setPrimerApellido(e.target.value.slice(0, 40))}
                    placeholder="Ej. PÉREZ"
                    autoComplete="off"
                    className="w-full h-[42px] px-4 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[13px] font-medium text-[#222222] dark:text-white placeholder:text-[#A4A8AF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="premium-history-consent-checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-[#1D2215] cursor-pointer"
                />
                <span className="text-[11.5px] text-[#5F646D] dark:text-[#9CA3AF] leading-relaxed">
                  Autorizo el pago mediante One Pay y la consulta vehicular en fuentes autorizadas (PlacAPI y Verifik) conforme a la Ley 1581 de 2012. Troppa nunca almacena tu cédula sin enmascarar ni datos de tarjetas bancarias.
                </span>
              </label>

              {formError && (
                <div className="rounded-[14px] bg-[#FEE2E2] dark:bg-rose-500/15 px-3.5 py-2.5 text-[12px] text-[#991B1B] dark:text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {!firebaseUser ? (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="w-full min-h-[46px] px-5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[13.5px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>Inicia sesión con Google para pagar con One Pay</span>
                </button>
              ) : (
                <button
                  type="submit"
                  data-testid="premium-history-submit-btn"
                  disabled={loading}
                  className="w-full min-h-[46px] px-5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] disabled:opacity-60 text-[#1D2215] text-[13.5px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Procesando con One Pay...
                    </>
                  ) : currentPlateOnePayOrder?.status === 'aprobado' &&
                    !currentPlateOnePayOrder.fulfilledReportId ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Pago aprobado · Generar Historial Premium</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-4 h-4 shrink-0" />
                      <span>
                        Pagar{' '}
                        {formatCopPrice(
                          onePayConfig?.products.historial_vehicular_premium.priceCop ?? 29900
                        )}{' '}
                        con One Pay
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          </form>
        )}

        {/* ================================================================ */}
        {/* TAB 4: MIS INFORMES + HISTORIAL DE COMPRAS ONE PAY               */}
        {/* ================================================================ */}
        {mode === 'mis_informes' && (
          <div className="space-y-3.5">
            <MyVehicleReportsSection
              reports={myReportsCatalog}
              selectedReportId={currentReport?.reportId ?? null}
              vehicles={effectiveVehicles}
              filesManifest={cloudData?.filesManifest ?? []}
              isAuthenticated={Boolean(firebaseUser)}
              resolvePrivateFile={resolvePrivateFile}
              busyAction={pdfBusyAction}
              feedback={pdfFeedback}
              handlers={reportActionHandlers}
              onStartNewQuery={() => setMode('consultar')}
            />

            <OnePayPurchasesHistoryCard
              serverOrders={onePayOrders}
              cloudPurchases={
                firebaseUser && cloudData?.uid === firebaseUser.uid ? cloudData.purchases : []
              }
              isAuthenticated={Boolean(firebaseUser)}
              reconciling={reconcilingPayments}
              busyTxId={paymentActionBusy}
              feedback={paymentFeedback}
              onReconcile={handleReconcileAllOnePayOrders}
              onVerifyStatus={(txId) => handleVerifyOnePayStatus(txId, true)}
              onFulfillApproved={handleFulfillFromHistoryRow}
              onCancelOrRefund={handleCancelOrRefundOnePay}
              onOpenReportByNumberOrPlate={(reportNumber, targetPlate) => {
                const match =
                  myReportsCatalog.find(
                    (r) =>
                      (reportNumber && r.reportNumber === reportNumber) ||
                      r.plate.toUpperCase() === targetPlate.toUpperCase()
                  ) ?? null;
                if (match?.linkedReport) {
                  setSelectedReportId(match.linkedReport.reportId);
                  setMode('informe');
                }
              }}
            />
          </div>
        )}
      </div>

      {/* Inline PDF Viewer Modal (zero window.open) */}
      <InlinePdfPreviewModal
        open={previewState !== null}
        item={previewState?.item ?? null}
        blobUrl={previewState?.blobUrl ?? null}
        onClose={() => {
          if (previewState?.blobUrl) {
            URL.revokeObjectURL(previewState.blobUrl);
          }
          setPreviewState(null);
        }}
        onDownload={() => {
          if (previewState?.item) {
            void reportActionHandlers.onDownloadPdf(previewState.item);
          }
        }}
      />

      {/* Inline Email Report Handoff Modal */}
      <InlineEmailReportModal
        open={emailModalItem !== null}
        item={emailModalItem}
        defaultEmail={firebaseUser?.email ?? null}
        onClose={() => setEmailModalItem(null)}
        onDownloadAttachment={(item) => reportActionHandlers.onDownloadPdf(item)}
      />
    </TroppaSheetShell>
  );
};
