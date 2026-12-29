import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFirebaseAuth } from '../contexts/FirebaseAuthContext';
import {
  optimizeImageToTransparentWebP,
  renderCustomVehicleSideWebP,
} from '../services/troppaStorageService';
import {
  describeVehicleImageSource,
  extractVehicleVisualSpecFromGarage,
  isSavedSideRenderCurrent,
  isUserProvidedVehiclePhoto,
  isValidVehicleSideImageSource,
  resolveVehicleStudioPlan,
  type VehicleImagePrioritySource,
  type VehiclePaintTarget,
} from '../utils/vehicleSideImageLogic';
import {
  normalizeGarageVehicleForCarImages,
  type CarImagesSdkImgAttributes,
} from '../utils/carImagesNormalization';
import { resolveCarImages2DForVehicle } from '../services/carImagesSdkService';
import {
  Bell,
  Car,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CloudRain,
  Coins,
  Droplets,
  FileText,
  Gavel,
  IdCard,
  Move,
  Plus,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  Users,
  Wrench,
} from 'lucide-react';
import { TroppaAccountIcon } from './TroppaAccountIcon';
import { TroppaBottomNavBar } from './TroppaBottomNavBar';
import {
  formatPlateDisplay,
  getActiveGarageVehicle,
  type GarageVehicleRecord,
  type VirtualGarageState,
} from '../utils/garageLogic';
import { formatTemperature } from '../utils/weatherLogic';
import {
  loadDriverExtraDocs,
  saveDriverExtraDocs,
  type DriverExtraDocs,
  type TroppiActionId,
  type TroppiAssistantContext,
} from '../utils/troppiAssistantLogic';
import {
  loadLocalPremiumHistories,
  type PremiumVehicleHistoryReport,
} from '../utils/premiumVehicleHistoryLogic';
import type { SpecificAutomotiveCategoryId } from '../utils/automotiveServicesLogic';
import type { TrackedServiceKind } from '../utils/rtmPeritajeLogic';
import {
  DriverDocsEditorModal,
  TroppiAssistantModal,
  TroppiMascotIcon,
} from './TroppiAssistantModal';
import type { GarageDashboardTab } from './garage/GarageDashboard';
import type { FocusedApartadoId } from './garage/FocusedSectionSheet';
import type { ObligationEditorSection } from './garage/ObligationEditorModal';
import { OverturnedCarIcon, TroppaNotchedFeatureCard } from './garage/TroppaNotchedFeatureCard';
import type { AutomotiveServicesTab } from './AutomotiveServicesSheet';
import {
  loadInsuranceStore,
  saveInsuranceStore,
  type InsuranceStoreState,
} from '../utils/insuranceLogic';
import { loadRtmPeritajeStore, type RtmPeritajeStoreState } from '../utils/rtmPeritajeLogic';
import { loadFinesStore, type FinesStoreState } from '../utils/finesLogic';
import {
  buildVehicleHeroCacheKey,
  evaluateIsolatedVehicleObligations,
  upsertVehicleAllRiskPolicyInStore,
} from '../utils/vehicleSwitchIsolationLogic';
import { buildDashboardLiveSnapshot } from '../utils/dashboardLiveConnectionLogic';

const TROPPA_MOTO_IMG = '/src/assets/images/troppa_moto_profile_1796701945060.jpg';
const TROPPA_CAR_IMG = '/src/assets/images/troppa_car_profile_1796701943537.jpg';
const guestCutoutCache = new Map<
  string,
  { url: string; source: VehicleImagePrioritySource }
>();
const resolvedHeroUrlCache = new Map<
  string,
  { url: string; source: VehicleImagePrioritySource }
>();

export interface AutomotiveHubHomeProps {
  garage: VirtualGarageState;
  userFirstName: string;
  onSelectVehicle: (vehicleId: string) => void;
  onOpenAddVehicle: () => void;
  weatherTempC: number | null;
  tempUnit: 'C' | 'F';
  locationLabel: string;
  weatherSummaryLine: string;
  urgentAlertsCount: number;
  onOpenMap: () => void;
  onOpenNotifications: () => void;
  onOpenGarage: (tab?: GarageDashboardTab, editor?: ObligationEditorSection | null) => void;
  onOpenFocusedSection: (section: FocusedApartadoId) => void;
  onOpenFullVerification: () => void;
  onOpenServicesSheet: (
    tab: AutomotiveServicesTab,
    options?: {
      category?: SpecificAutomotiveCategoryId;
      appointmentKind?: TrackedServiceKind;
    }
  ) => void;
  onOpenSos: () => void;
  onOpenProfile: () => void;
}

/** Custom minimalist motorcycle outline matching the lime plate selector */
const MotoOutlineIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 28 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="6.2" cy="14" r="3.8" />
    <circle cx="21.8" cy="14" r="3.8" />
    <path d="M6.2 14L11.5 9H17.2L21.8 14" />
    <path d="M10.5 9L8.4 6.5H6" />
    <path d="M16.5 9L18.5 5.2H21.2" />
    <path d="M11.8 13.5H16.2" />
  </svg>
);

/** Custom engine outline icon matching "Revisión y aceite" card */
const EngineOutlineIcon: React.FC<{ className?: string }> = ({ className = 'w-[18px] h-[18px]' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.85"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M7 7h8l2 2h2.5a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17l-2 2H9l-2-2H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h2V7Z" />
    <path d="M9 4h6" />
    <path d="M12 4v3" />
    <path d="M2 10v6" />
  </svg>
);

/** Custom spoked wheel/tire outline icon matching "Llantas" card */
const TireWheelIcon: React.FC<{ className?: string }> = ({ className = 'w-[18px] h-[18px]' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="2.6" />
    <path d="M12 3.5V9.4" />
    <path d="M12 14.6V20.5" />
    <path d="M4.6 7.8L9.7 10.7" />
    <path d="M14.3 13.3L19.4 16.2" />
    <path d="M19.4 7.8L14.3 10.7" />
    <path d="M9.7 13.3L4.6 16.2" />
  </svg>
);

/** 12-segment circular SVG progress ring matching Troppa obligation cards (unfilled gray when unconfigured) */
const SegmentedProgressRing: React.FC<{
  filledSegments: number;
  totalSegments?: number;
  solid?: boolean;
  unconfigured?: boolean;
  tone?: 'lime' | 'amber' | 'red';
  icon: React.ReactNode;
}> = ({
  filledSegments,
  totalSegments = 12,
  solid = false,
  unconfigured = false,
  tone = 'lime',
  icon,
}) => {
  const size = 46;
  const cx = size / 2;
  const cy = size / 2;
  const r = 19.2;
  const strokeWidth = solid ? 2.1 : 2.35;

  const activeColor =
    tone === 'red' ? '#EF4444' : tone === 'amber' ? '#F59E0B' : '#B5ED33';
  const iconColorClass = unconfigured
    ? 'text-[#A4DF22]'
    : tone === 'red'
      ? 'text-[#EF4444]'
      : tone === 'amber'
        ? 'text-[#D97706]'
        : 'text-[#A4DF22]';

  const polarToCartesian = (angleDeg: number) => {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  const describeArc = (startAngle: number, endAngle: number) => {
    const start = polarToCartesian(endAngle);
    const end = polarToCartesian(startAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  };

  const segmentStep = 360 / totalSegments;
  const gapDeg = 5.8;
  // Scale 0..10 caller filledSegments cleanly onto totalSegments
  const scaledFilled = Math.round((filledSegments / 10) * totalSegments);
  const visualFilled = unconfigured ? 0 : Math.min(totalSegments, Math.max(0, scaledFilled));

  return (
    <div className="relative w-[44px] h-[44px] sm:w-[46px] sm:h-[46px] shrink-0 flex items-center justify-center">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full h-full"
        aria-hidden="true"
      >
        {solid ? (
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={visualFilled > 0 ? activeColor : undefined}
            className={visualFilled > 0 ? undefined : 'stroke-[#E6E8EB] dark:stroke-white/15'}
            strokeWidth={strokeWidth}
          />
        ) : (
          Array.from({ length: totalSegments }).map((_, idx) => {
            const start = idx * segmentStep + gapDeg / 2;
            const end = (idx + 1) * segmentStep - gapDeg / 2;
            const isFilled = idx < visualFilled;
            return (
              <path
                key={idx}
                d={describeArc(start, end)}
                fill="none"
                stroke={isFilled ? activeColor : undefined}
                className={isFilled ? undefined : 'stroke-[#E6E8EB] dark:stroke-white/15'}
                strokeWidth={strokeWidth}
                strokeLinecap="butt"
              />
            );
          })
        )}
      </svg>
      <div className={`absolute inset-0 flex items-center justify-center ${iconColorClass}`}>
        {icon}
      </div>
    </div>
  );
};

/** Crisp embedded Bogotá street & rain preview inside the lime "Mapa de lluvia en vivo" card */
const EmbeddedRainMapPreview: React.FC<{ localityShort: string }> = ({ localityShort }) => (
  <div className="relative w-[36%] sm:w-[39%] shrink-0 rounded-l-[16px] overflow-hidden bg-[#EEF1F4] border-l border-black/[0.07] select-none">
    <svg
      viewBox="0 0 185 118"
      className="w-full h-full object-cover block"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="185" height="118" fill="#EFF1F3" />
      <ellipse cx="14" cy="68" rx="46" ry="52" fill="#B6E3F8" opacity="0.52" />
      <ellipse cx="4" cy="66" rx="28" ry="34" fill="#8CD2F5" opacity="0.45" />
      <polygon points="105,0 135,0 126,28 96,20" fill="#E3ECE3" />
      <polygon points="140,74 185,68 185,118 148,118" fill="#E5ECE6" />
      <path d="M0 24 L185 10" stroke="#FFFFFF" strokeWidth="2.5" />
      <path d="M0 54 L185 44" stroke="#FFFFFF" strokeWidth="2.2" />
      <path d="M0 86 L185 78" stroke="#FFFFFF" strokeWidth="2.4" />
      <path d="M22 0 L38 118" stroke="#FFFFFF" strokeWidth="2.2" />
      <path d="M62 0 L76 118" stroke="#FFFFFF" strokeWidth="2.4" />
      <path d="M114 0 L122 118" stroke="#FFFFFF" strokeWidth="2.4" />
      <path d="M154 0 L166 118" stroke="#FFFFFF" strokeWidth="2.2" />
      <path d="M0 108 Q64 84 114 48 T185 12" stroke="#FFFFFF" strokeWidth="4.2" fill="none" />
      <path d="M18 0 L96 118" stroke="#FFFFFF" strokeWidth="3.6" fill="none" />
      <text x="48" y="34" fill="#7D8590" fontSize="5.4" fontWeight="700" fontFamily="DM Sans, sans-serif">
        LOS MOLINOS
      </text>
      <text x="54" y="41" fill="#7D8590" fontSize="5.1" fontWeight="600" fontFamily="DM Sans, sans-serif">
        DEL SUR
      </text>
      <text x="108" y="34" fill="#7D8590" fontSize="5.2" fontWeight="700" fontFamily="DM Sans, sans-serif">
        CIUDAD
      </text>
      <text x="108" y="41" fill="#7D8590" fontSize="5.2" fontWeight="600" fontFamily="DM Sans, sans-serif">
        BOCHICA
      </text>
      <text x="142" y="36" fill="#7D8590" fontSize="5.1" fontWeight="600" fontFamily="DM Sans, sans-serif">
        GUACAMAYAS
      </text>
      <text x="68" y="88" fill="#7D8590" fontSize="5.3" fontWeight="600" fontFamily="DM Sans, sans-serif">
        LA PICOTA
      </text>
      <text x="106" y="76" fill="#7D8590" fontSize="5.2" fontWeight="600" fontFamily="DM Sans, sans-serif">
        {localityShort.toUpperCase().slice(0, 14)}
      </text>
      <circle cx="94" cy="56" r="10" fill="#2563EB" opacity="0.16" />
      <circle cx="94" cy="56" r="4.4" fill="#2563EB" stroke="#FFFFFF" strokeWidth="1.6" />
    </svg>

    <span className="absolute bottom-2 right-2 w-6 h-6 rounded-full bg-white/85 backdrop-blur-sm text-[#242424] flex items-center justify-center shadow-xs">
      <Move className="w-3.5 h-3.5 stroke-[2.2]" />
    </span>
  </div>
);

interface ConsultaFeatureCardItem {
  id: string;
  line1: string;
  accentInLine1?: string;
  line2Lime: string;
  description: string;
  icon: React.FC<{ className?: string }>;
}

const CONSULTA_TROPPA_FEATURES: ConsultaFeatureCardItem[] = [
  {
    id: 'accidentes',
    line1: 'Accidentes',
    line2Lime: 'Ocultos',
    description: 'Detecta choques, siniestros o reparaciones que no te contaron.',
    icon: OverturnedCarIcon,
  },
  {
    id: 'legales',
    line1: 'Alertas',
    line2Lime: 'Legales',
    description: 'Confirma si tiene deudas, bloqueos legales o restricciones de venta.',
    icon: Gavel,
  },
  {
    id: 'propietarios',
    line1: 'Historial de',
    line2Lime: 'Propietarios',
    description: 'Conoce cuántos dueños tuvo, su tipo y el tiempo con cada uno.',
    icon: Users,
  },
  {
    id: 'multas',
    line1: 'Multas y',
    line2Lime: 'Comparendos',
    description: 'Revisa si registra infracciones de tránsito activas o por pagar.',
    icon: Ticket,
  },
  {
    id: 'mercado',
    line1: 'Valor del',
    line2Lime: 'Mercado',
    description: 'Compara su precio justo frente a vehículos similares en el país.',
    icon: Coins,
  },
  {
    id: 'costos',
    line1: 'Costos Anuales',
    accentInLine1: 'Anuales',
    line2Lime: '(SOAT + RTM)',
    description: 'Consulta sus vigencias actuales y cuánto cuesta renovarlos al año.',
    icon: ShieldCheck,
  },
  {
    id: 'ficha',
    line1: 'Ficha Técnica',
    line2Lime: 'RUNT',
    description: 'Verifica cilindraje, seriales, trámites, servicio y matrícula.',
    icon: FileText,
  },
  {
    id: 'licencia',
    line1: 'Licencia y',
    line2Lime: 'Pico y Placa',
    description: 'Revisa el estado de la licencia y restricciones vigentes por ciudad.',
    icon: IdCard,
  },
];

export const AutomotiveHubHome: React.FC<AutomotiveHubHomeProps> = ({
  garage,
  userFirstName,
  onSelectVehicle,
  onOpenAddVehicle,
  weatherTempC,
  tempUnit,
  locationLabel,
  weatherSummaryLine,
  urgentAlertsCount,
  onOpenMap,
  onOpenNotifications,
  onOpenGarage,
  onOpenFocusedSection,
  onOpenFullVerification,
  onOpenServicesSheet,
  onOpenSos,
  onOpenProfile,
}) => {
  const {
    user: firebaseUser,
    cloudData,
    cloudSyncRevision,
    syncDriverDocs,
    syncInsuranceStore,
    resolvePrivateFile,
    ensureVehicleSideRender,
    persistVehicleCarImagesRef,
    getAuthHeaders,
  } = useFirebaseAuth();

  const [searchText, setSearchText] = useState('');
  const [troppiOpen, setTroppiOpen] = useState(false);
  const [troppiInitialQuery, setTroppiInitialQuery] = useState('');
  const [vehicleSwitcherOpen, setVehicleSwitcherOpen] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [transparentHeroUrl, setTransparentHeroUrl] = useState<string | null>(null);
  const [resolvedHeroSource, setResolvedHeroSource] =
    useState<VehicleImagePrioritySource>('generic_silhouette');
  const [carImagesFailed, setCarImagesFailed] = useState(false);
  const [activeCarImagesMatch, setActiveCarImagesMatch] = useState<{
    vehicleId: string;
    renderKey: string;
    sdkReady: boolean;
    sdkAttributes: CarImagesSdkImgAttributes | null;
    signedUrl: string | null;
    altText: string;
  } | null>(null);
  const carImagesImgRef = useRef<HTMLImageElement | null>(null);

  const [driverDocs, setDriverDocs] = useState<DriverExtraDocs>(() => loadDriverExtraDocs());
  const [localInsuranceStore, setLocalInsuranceStore] = useState<InsuranceStoreState>(() =>
    loadInsuranceStore()
  );
  const [localRtmStore, setLocalRtmStore] = useState<RtmPeritajeStoreState>(() =>
    loadRtmPeritajeStore()
  );
  const [localFinesStore, setLocalFinesStore] = useState<FinesStoreState>(() => loadFinesStore());
  const [localPremiumHistories, setLocalPremiumHistories] = useState<PremiumVehicleHistoryReport[]>(
    () => loadLocalPremiumHistories()
  );
  const hydratedDriverDocsUidRef = useRef<string | null>(null);
  const lastDriverDocsRevRef = useRef<number>(0);
  const [docsModalOpen, setDocsModalOpen] = useState(false);
  const [docsModalFocus, setDocsModalFocus] = useState<'license' | 'all_risk'>('license');

  // Recover & live-sync driver license & per-vehicle insurance/RTM/fines stores from Cloud Firestore
  useEffect(() => {
    if (!firebaseUser) {
      if (hydratedDriverDocsUidRef.current !== null) {
        hydratedDriverDocsUidRef.current = null;
        lastDriverDocsRevRef.current = 0;
        resolvedHeroUrlCache.clear();
        setDriverDocs(loadDriverExtraDocs());
        setLocalInsuranceStore(loadInsuranceStore());
        setLocalRtmStore(loadRtmPeritajeStore());
        setLocalFinesStore(loadFinesStore());
        setLocalPremiumHistories(loadLocalPremiumHistories());
        setTransparentHeroUrl(null);
      }
      return;
    }
    if (cloudData && cloudData.uid === firebaseUser.uid) {
      const isInitial = hydratedDriverDocsUidRef.current !== cloudData.uid;
      const isRemoteRev = !isInitial && lastDriverDocsRevRef.current !== cloudSyncRevision;
      if (isInitial || isRemoteRev) {
        hydratedDriverDocsUidRef.current = cloudData.uid;
        lastDriverDocsRevRef.current = cloudSyncRevision;
        setDriverDocs(cloudData.driverDocs);
        setLocalInsuranceStore(cloudData.insuranceStore);
        setLocalRtmStore(cloudData.rtmStore);
        setLocalFinesStore(cloudData.finesStore);
      }
    }
  }, [firebaseUser, cloudData, cloudSyncRevision]);

  const activeVehicle: GarageVehicleRecord | null = useMemo(
    () => getActiveGarageVehicle(garage),
    [garage]
  );

  // Refresh guest local stores whenever the active vehicle or garage changes (zero API calls)
  useEffect(() => {
    if (firebaseUser) return;
    setLocalInsuranceStore(loadInsuranceStore());
    setLocalRtmStore(loadRtmPeritajeStore());
    setLocalFinesStore(loadFinesStore());
    setLocalPremiumHistories(loadLocalPremiumHistories());
  }, [firebaseUser, activeVehicle?.id, activeVehicle?.updatedAt, garage.vehicles.length, troppiOpen]);

  const activeInsuranceStore =
    firebaseUser && cloudData?.uid === firebaseUser.uid
      ? cloudData.insuranceStore
      : localInsuranceStore;
  const activeRtmStore =
    firebaseUser && cloudData?.uid === firebaseUser.uid ? cloudData.rtmStore : localRtmStore;
  const activeFinesStore =
    firebaseUser && cloudData?.uid === firebaseUser.uid ? cloudData.finesStore : localFinesStore;
  const activePremiumHistories =
    firebaseUser && cloudData?.uid === firebaseUser.uid
      ? cloudData.premiumHistories
      : localPremiumHistories;
  const activeVehicleHistories =
    firebaseUser && cloudData?.uid === firebaseUser.uid ? cloudData.vehicleHistories : null;
  const activeVehicleIntelligence =
    firebaseUser && cloudData?.uid === firebaseUser.uid ? cloudData.vehicleIntelligence : null;

  const hasVehicles = garage.vehicles.length > 0 && activeVehicle !== null;

  const isolatedObligations = useMemo(
    () =>
      activeVehicle
        ? evaluateIsolatedVehicleObligations({
            vehicle: activeVehicle,
            insuranceStore: activeInsuranceStore,
            rtmStore: activeRtmStore,
          })
        : null,
    [activeVehicle, activeInsuranceStore, activeRtmStore]
  );
  const evaluation = isolatedObligations?.evaluation ?? null;

  // Real-data snapshot reconciling all 9 Troppa dashboard modules + Avalúo comercial (0 invented validities)
  const liveDashboard = useMemo(
    () =>
      buildDashboardLiveSnapshot({
        activeVehicle,
        totalVehiclesCount: garage.vehicles.length,
        driverDocs,
        insuranceStore: activeInsuranceStore,
        rtmStore: activeRtmStore,
        finesStore: activeFinesStore,
        vehicleHistories:
          firebaseUser && cloudData?.uid === firebaseUser.uid ? cloudData.vehicleHistories : null,
        vehicleIntelligence:
          firebaseUser && cloudData?.uid === firebaseUser.uid
            ? cloudData.vehicleIntelligence
            : null,
        premiumHistories:
          firebaseUser && cloudData?.uid === firebaseUser.uid ? cloudData.premiumHistories : null,
      }),
    [
      activeVehicle,
      garage.vehicles.length,
      driverDocs,
      activeInsuranceStore,
      activeRtmStore,
      activeFinesStore,
      firebaseUser,
      cloudData?.uid,
      cloudData?.vehicleHistories,
      cloudData?.vehicleIntelligence,
      cloudData?.premiumHistories,
    ]
  );

  const picoToday = liveDashboard.picoToday;
  const licenseEval = liveDashboard.licenseEval;
  const isolatedAllRisk = liveDashboard.allRisk;
  const allRiskEval = liveDashboard.allRiskEval;
  const oilCard = liveDashboard.oilCard;
  const tiresCard = liveDashboard.tiresCard;
  const taxesCard = liveDashboard.taxesCard;

  const vehicleType: 'moto' | 'carro' = activeVehicle?.profile.vehicle.type ?? 'moto';
  const baseHeroImageUrl = vehicleType === 'carro' ? TROPPA_CAR_IMG : TROPPA_MOTO_IMG;
  const activeVisualSpec = useMemo(
    () => (activeVehicle ? extractVehicleVisualSpecFromGarage(activeVehicle) : null),
    [activeVehicle]
  );
  const activeStudioPlan = useMemo(
    () => (activeVisualSpec ? resolveVehicleStudioPlan(activeVisualSpec) : null),
    [activeVisualSpec]
  );
  const activeCarImagesNormalized = useMemo(
    () => (activeVehicle ? normalizeGarageVehicleForCarImages(activeVehicle) : null),
    [activeVehicle]
  );

  // CarImages API official SDK dynamic resolution for the active vehicle:
  // - Never overrides Priority 1 user real photos
  // - Verifies exact model via backend `check: true` before rendering SDK attributes
  // - Persists verified reference to Firestore per vehicle (upgrades generic renders non-destructively)
  useEffect(() => {
    let active = true;
    setCarImagesFailed(false);
    setActiveCarImagesMatch(null);

    if (!activeVehicle || !activeCarImagesNormalized?.eligible || !activeCarImagesNormalized.query) {
      return () => {
        active = false;
      };
    }

    const isUserPhoto = isUserProvidedVehiclePhoto(
      activeVehicle.meta.sideImageSource,
      activeVehicle.meta.sideImageStoragePath
    );
    if (isUserPhoto) {
      return () => {
        active = false;
      };
    }

    void (async () => {
      let authHeaders: Record<string, string> | undefined;
      try {
        authHeaders = await getAuthHeaders();
      } catch {
        authHeaders = undefined;
      }

      const resolved = await resolveCarImages2DForVehicle({
        normalized: activeCarImagesNormalized,
        plate: activeVehicle.plate,
        vehicleId: activeVehicle.id,
        authHeaders,
        savedPersistedRef: activeVehicle.meta.carImagesRef ?? null,
      });

      if (!active || !resolved.ok || !resolved.found) return;

      setActiveCarImagesMatch({
        vehicleId: activeVehicle.id,
        renderKey: resolved.renderKey ?? activeCarImagesNormalized.renderKey,
        sdkReady: Boolean(resolved.sdkReady),
        sdkAttributes: activeCarImagesNormalized.sdkAttributes,
        signedUrl: resolved.signedUrl ?? null,
        altText: activeCarImagesNormalized.altText,
      });

      if (
        firebaseUser &&
        resolved.persistedRef &&
        activeVehicle.meta.carImagesRef?.renderKey !== resolved.persistedRef.renderKey
      ) {
        void persistVehicleCarImagesRef({
          vehicleId: activeVehicle.id,
          carImagesRef: resolved.persistedRef,
          upgradeGenericImageSource: true,
        });
      }
    })();

    return () => {
      active = false;
    };
  }, [activeVehicle, activeCarImagesNormalized, firebaseUser, getAuthHeaders, persistVehicleCarImagesRef]);

  // Observe carimages.js `data-ci-loaded="error"` attribute (the SDK does not trigger img onError
  // when its signed-urls fetch fails, e.g., domain allowlist or invalid key), falling back cleanly.
  useEffect(() => {
    const imgEl = carImagesImgRef.current;
    if (!imgEl || !activeCarImagesMatch?.sdkReady || carImagesFailed) return;

    const checkAttr = () => {
      const status = imgEl.getAttribute('data-ci-loaded');
      if (status === 'error') {
        setCarImagesFailed(true);
      }
    };
    checkAttr();

    const observer = new MutationObserver(() => checkAttr());
    observer.observe(imgEl, { attributes: true, attributeFilter: ['data-ci-loaded'] });

    const timeoutId = window.setTimeout(() => {
      if (imgEl.getAttribute('data-ci-loaded') !== 'true') {
        setCarImagesFailed(true);
      }
    }, 8000);

    return () => {
      observer.disconnect();
      window.clearTimeout(timeoutId);
    };
  }, [activeCarImagesMatch?.renderKey, activeCarImagesMatch?.sdkReady, carImagesFailed]);

  // Resolve cached/persisted vehicle image through VehicleImageService 5-tier priority order:
  // 1) User real photo -> 2) Licensed OEM -> 3) Authorized catalog -> 4) Gemini representative -> 5) Generic silhouette
  useEffect(() => {
    let active = true;
    setHeroImgFailed(false);

    if (!activeVehicle || !activeVisualSpec || !activeStudioPlan) {
      setTransparentHeroUrl(null);
      setResolvedHeroSource('generic_silhouette');
      return;
    }

    const heroCacheKey = buildVehicleHeroCacheKey(activeVehicle, activeStudioPlan.renderKey);
    const cachedHero = resolvedHeroUrlCache.get(heroCacheKey);
    if (cachedHero) {
      // Instant swap from in-memory per-vehicle cache: zero flash, zero API calls
      setTransparentHeroUrl(cachedHero.url);
      setResolvedHeroSource(cachedHero.source);
      return () => {
        active = false;
      };
    }

    // Synchronously clear previous vehicle's side image so Vehicle A NEVER lingers over Vehicle B
    setTransparentHeroUrl(null);
    setResolvedHeroSource('generic_silhouette');

    const savedPath = activeVehicle.meta.sideImageStoragePath;
    const savedSource = activeVehicle.meta.sideImageSource;
    const isUserPhoto = isUserProvidedVehiclePhoto(savedSource, savedPath);

    // Cost optimization: when a verified CarImages reference already matches this vehicle's specs
    // (and user hasn't uploaded a real photo and CarImages hasn't failed), skip redundant fallback calls.
    const hasMatchingPersistedCarImages =
      !isUserPhoto &&
      !carImagesFailed &&
      Boolean(activeCarImagesNormalized?.eligible) &&
      activeVehicle.meta.carImagesRef?.verifiedFound === true &&
      activeVehicle.meta.carImagesRef.renderKey === activeCarImagesNormalized?.renderKey;
    if (hasMatchingPersistedCarImages) {
      setResolvedHeroSource('authorized_catalog');
      return () => {
        active = false;
      };
    }

    if (firebaseUser) {
      const savedManifest = savedPath
        ? cloudData?.filesManifest.find((f) => f.storagePath === savedPath)
        : undefined;
      const savedMatchesCurrentSpecs = isSavedSideRenderCurrent(
        savedPath,
        activeStudioPlan.renderKey
      );

      void (async () => {
        // Priority 1: Always recover user's real photo immediately and NEVER overwrite with automatic tiers
        if (savedPath && isUserPhoto) {
          const userPhotoUrl = await resolvePrivateFile({
            storagePath: savedPath,
            storageBackend: savedManifest?.storageBackend,
            sha256Hex: savedManifest?.sha256Hex,
          });
          if (active && userPhotoUrl) {
            resolvedHeroUrlCache.set(heroCacheKey, {
              url: userPhotoUrl,
              source: 'user_photo',
            });
            setTransparentHeroUrl(userPhotoUrl);
            setResolvedHeroSource('user_photo');
            return;
          }
        }

        // Recover permanently saved cloud image immediately on sign-in / vehicle switch (0 regeneration when up to date)
        if (savedPath) {
          const cachedUrl = await resolvePrivateFile({
            storagePath: savedPath,
            storageBackend: savedManifest?.storageBackend,
            sha256Hex: savedManifest?.sha256Hex,
          });
          if (active && cachedUrl) {
            const sourceTag = describeVehicleImageSource(savedSource).source;
            resolvedHeroUrlCache.set(heroCacheKey, { url: cachedUrl, source: sourceTag });
            setTransparentHeroUrl(cachedUrl);
            setResolvedHeroSource(sourceTag);
            if (savedMatchesCurrentSpecs) {
              return;
            }
          }
        }

        // Only resolve & persist once when vehicle lacks a saved render matching its current PlacApi specs
        const resolved = await ensureVehicleSideRender({
          vehicleId: activeVehicle.id,
          plate: activeVehicle.plate,
          vehicleType,
          brand: activeVisualSpec.brand,
          line: activeVisualSpec.line,
          model: activeVisualSpec.model,
          year: activeVisualSpec.year,
          color: activeVisualSpec.color,
          bodywork: activeVisualSpec.bodywork,
          version: activeVisualSpec.version,
          generation: activeVisualSpec.generation,
          powertrain: activeVisualSpec.powertrain,
          vehicleClassLabel: activeVisualSpec.vehicleClassLabel,
          displacementCc: activeVisualSpec.displacementCc,
          savedSideImageStoragePath: savedPath,
          savedSideImageSource: savedSource,
          savedImageVerificationStatus: activeVehicle.meta.imageVerificationStatus ?? null,
          savedImageCreatedAt: activeVehicle.meta.imageCreatedAt ?? null,
          sourceAssetUrl: baseHeroImageUrl,
        });
        if (active && resolved?.url) {
          resolvedHeroUrlCache.set(heroCacheKey, {
            url: resolved.url,
            source: resolved.imageSource,
          });
          setTransparentHeroUrl(resolved.url);
          setResolvedHeroSource(resolved.imageSource);
        }
      })();
    } else {
      // Guest Priority 1: honor user-uploaded real vehicle photo if present
      if (isUserPhoto && activeVehicle.meta.sideImageUrl) {
        resolvedHeroUrlCache.set(heroCacheKey, {
          url: activeVehicle.meta.sideImageUrl,
          source: 'user_photo',
        });
        setTransparentHeroUrl(activeVehicle.meta.sideImageUrl);
        setResolvedHeroSource('user_photo');
        return () => {
          active = false;
        };
      }

      const guestKey = activeStudioPlan.renderKey;
      const cached = guestCutoutCache.get(guestKey);
      if (cached) {
        resolvedHeroUrlCache.set(heroCacheKey, cached);
        setTransparentHeroUrl(cached.url);
        setResolvedHeroSource(cached.source);
      } else {
        void (async () => {
          let assetUrl = activeStudioPlan.assetPath;
          let paint: VehiclePaintTarget = activeStudioPlan.paint;
          let requiresColorTransfer = true;
          let requiresTransparencyCutout = true;
          let resolvedSource: VehicleImagePrioritySource = 'generic_silhouette';

          if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            try {
              let guestAuthHeaders: Record<string, string> = {};
              try {
                guestAuthHeaders = await getAuthHeaders();
              } catch {
                guestAuthHeaders = {};
              }
              const resp = await fetch('/api/v1/vehicles/image/resolve', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...guestAuthHeaders },
                body: JSON.stringify({
                  ...activeVisualSpec,
                  plate: activeVehicle.plate,
                  vehicleId: activeVehicle.id,
                }),
              });
              if (resp.ok) {
                const data = (await resp.json()) as {
                  ok?: boolean;
                  source?: string;
                  assetUrl?: string;
                  paint?: VehiclePaintTarget;
                  requiresColorTransfer?: boolean;
                  requiresTransparencyCutout?: boolean;
                };
                if (data?.ok && data.assetUrl) {
                  assetUrl = data.assetUrl;
                  paint = data.paint ?? activeStudioPlan.paint;
                  requiresColorTransfer = data.requiresColorTransfer !== false;
                  requiresTransparencyCutout = data.requiresTransparencyCutout !== false;
                  if (isValidVehicleSideImageSource(data.source)) {
                    resolvedSource = describeVehicleImageSource(data.source).source;
                  }
                }
              }
            } catch {
              // Fall back cleanly to local transparent silhouette
            }
          }

          try {
            const res = await renderCustomVehicleSideWebP({
              assetUrl,
              paint,
              requiresColorTransfer,
              requiresTransparencyCutout,
              maxDimension: 1200,
              quality: 0.92,
            });
            const url = URL.createObjectURL(res.blob);
            const entry = { url, source: resolvedSource };
            guestCutoutCache.set(guestKey, entry);
            resolvedHeroUrlCache.set(heroCacheKey, entry);
            if (active) {
              setTransparentHeroUrl(url);
              setResolvedHeroSource(resolvedSource);
            }
          } catch {
            try {
              const res = await optimizeImageToTransparentWebP(baseHeroImageUrl, {
                removeBackground: true,
                maxDimension: 1200,
                quality: 0.88,
              });
              const url = URL.createObjectURL(res.blob);
              const entry = { url, source: 'generic_silhouette' as VehicleImagePrioritySource };
              guestCutoutCache.set(guestKey, entry);
              resolvedHeroUrlCache.set(heroCacheKey, entry);
              if (active) {
                setTransparentHeroUrl(url);
                setResolvedHeroSource('generic_silhouette');
              }
            } catch {
              if (active) {
                setTransparentHeroUrl(null);
                setResolvedHeroSource('generic_silhouette');
              }
            }
          }
        })();
      }
    }

    return () => {
      active = false;
    };
  }, [
    firebaseUser,
    activeVehicle?.id,
    activeVehicle?.plate,
    activeVehicle?.meta.sideImageStoragePath,
    activeVehicle?.meta.sideImageUrl,
    activeVehicle?.meta.sideImageSource,
    activeVehicle?.meta.carImagesRef?.renderKey,
    activeVehicle?.meta.carImagesRef?.verifiedFound,
    activeCarImagesNormalized?.eligible,
    activeCarImagesNormalized?.renderKey,
    carImagesFailed,
    vehicleType,
    activeVisualSpec,
    activeStudioPlan,
    baseHeroImageUrl,
    cloudData?.filesManifest,
    resolvePrivateFile,
    ensureVehicleSideRender,
  ]);

  const isCustomSideRender = Boolean(transparentHeroUrl);
  const heroImageUrl = transparentHeroUrl || baseHeroImageUrl;
  const heroImageAttribution = useMemo(
    () => describeVehicleImageSource(resolvedHeroSource),
    [resolvedHeroSource]
  );

  const formattedTemp =
    weatherTempC !== null && Number.isFinite(weatherTempC)
      ? formatTemperature(weatherTempC, tempUnit)
      : null;

  const localityShort = locationLabel.split(',')[0]?.trim() || 'Bogotá';

  // 9 Obligations Bento Cards copy & states (powered by reconciled real vehicle/user data, zero visual change)
  const picoSubtitle = liveDashboard.picoSubtitle;

  const tecnoUnconfigured = liveDashboard.rtmCard.unconfigured;
  const tecnoSubtitle = liveDashboard.rtmCard.subtitle;
  const tecnoFilled = liveDashboard.rtmCard.filledSegments;
  const tecnoTone = liveDashboard.rtmCard.tone;

  const soatUnconfigured = liveDashboard.soatCard.unconfigured;
  const soatSubtitle = liveDashboard.soatCard.subtitle;
  const soatFilled = liveDashboard.soatCard.filledSegments;
  const soatTone = liveDashboard.soatCard.tone;

  const finesUnconfigured = liveDashboard.finesCard.unconfigured;
  const finesSubtitle = liveDashboard.finesCard.subtitle;
  const finesTone = liveDashboard.finesCard.tone;
  const finesFilled = liveDashboard.finesCard.filledSegments;

  const licenseSubtitleCompact = liveDashboard.licenseSubtitleCompact;
  const allRiskSubtitleCompact = liveDashboard.allRiskSubtitleCompact;

  const plateDisplay = activeVehicle
    ? formatPlateDisplay(activeVehicle.plate).replace(/[^A-Z0-9]/g, '')
    : '+ AGREGAR';

  const handleTroppiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTroppiInitialQuery(searchText.trim());
    setTroppiOpen(true);
    setSearchText('');
  };

  const handleTroppiAction = (actionId: TroppiActionId) => {
    switch (actionId) {
      case 'open_map':
        onOpenMap();
        break;
      case 'open_garage_pico':
        onOpenFocusedSection('pico_y_placa');
        break;
      case 'open_garage_soat':
        onOpenFocusedSection('soat');
        break;
      case 'open_garage_rtm':
        onOpenFocusedSection('tecnomecanica');
        break;
      case 'open_garage_fines':
        onOpenFocusedSection('multas');
        break;
      case 'open_garage_lookup':
        onOpenAddVehicle();
        break;
      case 'open_garage_taxes':
        onOpenFocusedSection('impuestos');
        break;
      case 'open_garage_maintenance':
        onOpenFocusedSection('revision_aceite');
        break;
      case 'open_garage_tires':
        onOpenFocusedSection('llantas');
        break;
      case 'open_full_verification':
        onOpenFullVerification();
        break;
      case 'open_services_talleres':
        onOpenServicesSheet('talleres', { category: 'taller_mecanico' });
        break;
      case 'open_services_gruas':
        onOpenServicesSheet('gruas');
        break;
      case 'open_sos':
        onOpenSos();
        break;
      case 'open_driver_docs':
        setDocsModalFocus('license');
        setDocsModalOpen(true);
        break;
      case 'open_all_risk':
        setDocsModalFocus('all_risk');
        setDocsModalOpen(true);
        break;
    }
  };

  const isolatedDocsForActiveVehicle = useMemo<DriverExtraDocs>(
    () => ({
      driverLicenseExpiryDate: driverDocs.driverLicenseExpiryDate,
      driverLicenseCategory: driverDocs.driverLicenseCategory,
      allRiskExpiryDate: isolatedAllRisk?.expiryDate ?? null,
      allRiskInsurer: isolatedAllRisk?.insurer ?? '',
      allRiskPolicyNumber: isolatedAllRisk?.policyNumber ?? '',
      allRiskPhone: isolatedAllRisk?.assistancePhone ?? '',
    }),
    [
      driverDocs.driverLicenseExpiryDate,
      driverDocs.driverLicenseCategory,
      isolatedAllRisk,
    ]
  );

  const troppiContext = useMemo<TroppiAssistantContext>(
    () => ({
      activeVehicle,
      savedVehicles: garage.vehicles,
      soatEval: evaluation?.soat ?? null,
      rtmEval: evaluation?.rtm ?? null,
      picoToday,
      driverDocs: isolatedDocsForActiveVehicle,
      locationLabel,
      weatherSummaryLine,
      weatherTempLabel: formattedTemp,
      insuranceStore: activeInsuranceStore,
      rtmStore: activeRtmStore,
      finesStore: activeFinesStore,
      vehicleHistories: activeVehicleHistories,
      vehicleIntelligence: activeVehicleIntelligence,
      premiumHistories: activePremiumHistories,
    }),
    [
      activeVehicle,
      garage.vehicles,
      evaluation?.soat,
      evaluation?.rtm,
      picoToday,
      isolatedDocsForActiveVehicle,
      locationLabel,
      weatherSummaryLine,
      formattedTemp,
      activeInsuranceStore,
      activeRtmStore,
      activeFinesStore,
      activeVehicleHistories,
      activeVehicleIntelligence,
      activePremiumHistories,
    ]
  );

  const handleSaveDriverDocs = (next: DriverExtraDocs) => {
    if (docsModalFocus === 'all_risk' && activeVehicle) {
      // Save Seguro Todo Riesgo strictly scoped to the active vehicle's plate (never mixes vehicles)
      const updatedStore = upsertVehicleAllRiskPolicyInStore({
        store: activeInsuranceStore,
        plate: activeVehicle.plate,
        expiryDate: next.allRiskExpiryDate,
        insurer: next.allRiskInsurer,
        policyNumber: next.allRiskPolicyNumber ?? '',
        assistancePhone: next.allRiskPhone ?? '',
      });
      setLocalInsuranceStore(updatedStore);
      if (firebaseUser) {
        syncInsuranceStore(updatedStore);
      } else {
        saveInsuranceStore(updatedStore);
      }
      return;
    }

    const licenseOnlyUpdate: DriverExtraDocs = {
      ...driverDocs,
      driverLicenseExpiryDate: next.driverLicenseExpiryDate,
      driverLicenseCategory: next.driverLicenseCategory,
    };
    setDriverDocs(licenseOnlyUpdate);
    if (firebaseUser) {
      syncDriverDocs(licenseOnlyUpdate);
    } else {
      saveDriverExtraDocs(licenseOnlyUpdate);
    }
  };

  const tailoredServices = [
    {
      id: 'compra-soat',
      topLine: 'Compra',
      accentWord: 'tu',
      tailWord: 'SOAT',
      subtitle: 'Rápido y seguro.',
      icon: ShieldCheck,
      onClick: () => onOpenFocusedSection('soat'),
    },
    {
      id: 'agenda-tecno',
      topLine: 'Agenda',
      accentWord: 'tu',
      tailWord: 'tecno',
      subtitle: 'Sin filas.',
      icon: Wrench,
      onClick: () => onOpenServicesSheet('citas', { appointmentKind: 'rtm_cda' }),
    },
    {
      id: 'talleres-mecanicos',
      topLine: 'Talleres',
      accentWord: 'mecánicos',
      tailWord: '',
      subtitle: 'Cerca de ti.',
      icon: Settings,
      onClick: () => onOpenServicesSheet('talleres', { category: 'taller_mecanico' }),
    },
    {
      id: 'compra-llantas',
      topLine: 'Compra',
      accentWord: 'tus',
      tailWord: 'llantas',
      subtitle: 'Fácil y rápido.',
      icon: ShieldCheck,
      onClick: () => onOpenServicesSheet('talleres', { category: 'montallantas' }),
    },
    {
      id: 'agenda-lavada',
      topLine: 'Agenda',
      accentWord: 'tu',
      tailWord: 'lavada',
      subtitle: 'Con los mejores.',
      icon: Droplets,
      onClick: () => onOpenServicesSheet('talleres', { category: 'lavadero' }),
    },
    {
      id: 'agenda-peritaje',
      topLine: 'Agenda',
      accentWord: 'tu',
      tailWord: 'peritaje',
      subtitle: 'Sin filas.',
      icon: Wrench,
      onClick: () => onOpenServicesSheet('citas', { appointmentKind: 'peritaje' }),
    },
  ];

  return (
    <div className="min-h-[100dvh] w-full bg-[#2B2B2B] dark:bg-[#14161A] text-[#262626] dark:text-[#F3F4F6] flex flex-col transition-colors duration-200">
      {/* ===================================================================== */}
      {/* UPPER CANVAS (#FAFAFA Light / #1C1E24 Dark) WITH CURVED LIME RIM      */}
      {/* ===================================================================== */}
      <div className="w-full bg-[#FAFAFA] dark:bg-[#1C1E24] rounded-b-[32px] sm:rounded-b-[40px] border-b-[1.5px] border-[#B5ED33]/85 shadow-[0_14px_34px_rgba(0,0,0,0.2)] transition-colors duration-200">
        {/* TOP HERO BAND (#EFF1F2 Light / #23262E Dark on mobile, seamless on desktop) */}
        <div className="w-full bg-[#EFF1F2] dark:bg-[#23262E] lg:bg-transparent lg:dark:bg-transparent transition-colors duration-200">
          <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-1.5 pb-2 sm:pt-5 sm:pb-4">
            {/* 1. TOP 3-ZONE HEADER BAR (TroppaAccountIcon left · Troppa center · Bell right) */}
            <header className="flex items-center justify-between gap-4 h-11 sm:h-14">
              <button
                type="button"
                data-testid="home-profile-btn"
                onClick={onOpenProfile}
                aria-label="Abrir perfil y configuración"
                className="min-h-[44px] min-w-[44px] -ml-2 rounded-full hover:bg-black/[0.04] dark:hover:bg-white/[0.08] active:scale-95 text-[#1A1A1A] dark:text-[#F3F4F6] flex items-center justify-center transition-all cursor-pointer"
              >
                <TroppaAccountIcon className="w-[23px] h-[23px]" />
              </button>

              <h1 className="text-[28px] sm:text-[32px] font-extrabold font-display tracking-[-0.045em] text-[#2B2B2B] dark:text-white leading-none whitespace-nowrap select-none">
                Troppa
              </h1>

              <button
                type="button"
                data-testid="home-alerts-btn"
                onClick={onOpenNotifications}
                aria-label={
                  urgentAlertsCount > 0
                    ? `Notificaciones y alertas (${urgentAlertsCount} activas)`
                    : 'Notificaciones y alertas'
                }
                className="relative min-h-[44px] min-w-[44px] -mr-2 rounded-full hover:bg-black/[0.04] dark:hover:bg-white/[0.08] active:scale-95 text-[#1A1A1A] dark:text-[#F3F4F6] flex items-center justify-center transition-all cursor-pointer"
              >
                <Bell className="w-[22px] h-[22px] stroke-[1.85]" />
                {urgentAlertsCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-[#B5ED33] ring-2 ring-[#EFF1F2] dark:ring-[#23262E] lg:ring-[#FAFAFA] lg:dark:ring-[#1C1E24]"
                  />
                )}
              </button>
            </header>
          </div>
        </div>

        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-10 sm:pb-12">
          {/* RESPONSIVE 2-COLUMN DESKTOP / EXACT SINGLE-COLUMN MOBILE HERO */}
          <main className="grid grid-cols-1 lg:grid-cols-12 lg:gap-10 items-start">
            {/* LEFT COLUMN: Troppi Search + Dark Live Rain Map + Vehicle Hero & Two-Tone Curved Lime Divider */}
            <div className="lg:col-span-5 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-5 bg-[#EFF1F2] dark:bg-[#23262E] lg:rounded-[28px] lg:pt-5 lg:overflow-hidden space-y-2.5 sm:space-y-4 transition-colors duration-200">
              {/* 2. TROPPI AI ASSISTANT SEARCH BAR */}
              <form
                onSubmit={handleTroppiSubmit}
                className="relative w-full h-[46px] sm:h-[48px] rounded-[16px] sm:rounded-[18px] bg-white dark:bg-[#2B2F38] shadow-[0_3px_14px_rgba(0,0,0,0.035)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.28)] border border-black/[0.03] dark:border-white/[0.08] flex items-center pl-4 pr-2 transition-colors"
              >
                <div className="relative flex-1 min-w-0 h-full flex items-center">
                  {!searchText && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 text-[14.5px] text-[#9A9FA6] dark:text-[#9CA3AF] truncate max-w-full"
                    >
                      Preguntale a <strong className="font-semibold text-[#7A7F86] dark:text-[#E5E7EB]">Troppi...</strong>
                    </span>
                  )}
                  <input
                    type="text"
                    data-testid="troppi-search-input"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    aria-label="Preguntale a Troppi"
                    className="w-full h-full bg-transparent text-[14.5px] text-[#222222] dark:text-white focus:outline-none pr-2"
                  />
                </div>

                <button
                  type="submit"
                  data-testid="troppi-open-btn"
                  aria-label="Abrir asistente Troppi"
                  className="min-h-[40px] min-w-[40px] rounded-full hover:bg-[#F3FAE0] dark:hover:bg-white/10 active:scale-95 flex items-center justify-center shrink-0 transition-transform cursor-pointer"
                >
                  <TroppiMascotIcon className="w-[33px] h-[33px]" />
                </button>
              </form>

              {/* 3. VIBRANT TROPPA LIME "MAPA DE LLUVIA EN VIVO" BANNER */}
              <button
                type="button"
                data-testid="home-open-map-primary-btn"
                onClick={onOpenMap}
                aria-label={`Abrir mapa de lluvia en vivo en ${locationLabel}`}
                className="group w-full text-left rounded-[18px] sm:rounded-[20px] bg-gradient-to-br from-[#C2F442] via-[#B5ED33] to-[#9FDE22] hover:from-[#B9EE36] hover:via-[#ACE629] hover:to-[#95D51B] border border-[#8AC516]/30 dark:border-[#D4FB6E]/35 text-[#181D11] shadow-[0_10px_24px_-6px_rgba(148,214,24,0.45)] dark:shadow-[0_10px_28px_-6px_rgba(181,237,51,0.3)] overflow-hidden flex items-stretch min-h-[100px] sm:min-h-[118px] active:scale-[0.99] transition-all cursor-pointer"
              >
                <div className="flex-1 min-w-0 px-3 py-3 sm:px-3.5 sm:py-3.5 flex items-center gap-2.5 sm:gap-3">
                  <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#1E2216] text-[#B5ED33] flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(24,29,17,0.22)]">
                    <CloudRain className="w-5 h-5 sm:w-6 sm:h-6 stroke-[1.95]" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] sm:text-[14.5px] lg:text-[13.5px] xl:text-[14.5px] font-bold tracking-[-0.025em] text-[#181D11] leading-tight whitespace-nowrap truncate">
                      Mapa de lluvia en vivo
                    </p>
                    <p className="text-[10.5px] font-semibold text-[#181D11]/65 mt-1 leading-tight">
                      Tu ubicación
                    </p>
                    <p className="text-[11.5px] sm:text-[12.5px] font-bold text-[#181D11] leading-snug truncate mt-0.5">
                      {locationLabel}.
                    </p>
                    <p className="text-[10.5px] sm:text-[11.5px] font-medium text-[#181D11]/80 leading-snug truncate">
                      {weatherSummaryLine}
                    </p>
                  </div>
                </div>

                <EmbeddedRainMapPreview localityShort={localityShort} />
              </button>

              {/* 4. VEHICLE STUDIO SHOWCASE (OR AIRY "+ AGREGAR" EMPTY STATE) + TWO-TONE LIME CURVED DIVIDER */}
              <section
                aria-label="Mi vehículo activo"
                className={`relative flex flex-col items-center ${hasVehicles ? 'pt-2' : 'pt-8 sm:pt-9'}`}
              >
                {/* Only show studio vehicle image once user adds at least 1 vehicle */}
                {hasVehicles && (
                  <div className="w-full max-w-[268px] sm:max-w-[320px] h-[126px] sm:h-[156px] flex items-center justify-center dark:bg-[#EEF0F3] dark:rounded-[22px] dark:px-4 dark:py-2 dark:mb-2 dark:shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
                    {activeCarImagesMatch &&
                    activeCarImagesMatch.vehicleId === activeVehicle.id &&
                    !carImagesFailed &&
                    (activeCarImagesMatch.sdkReady || activeCarImagesMatch.signedUrl) ? (
                      <img
                        ref={carImagesImgRef}
                        key={`${activeVehicle.id}:${activeCarImagesMatch.renderKey}`}
                        {...(activeCarImagesMatch.sdkReady && activeCarImagesMatch.sdkAttributes
                          ? activeCarImagesMatch.sdkAttributes
                          : {})}
                        src={
                          !activeCarImagesMatch.sdkReady && activeCarImagesMatch.signedUrl
                            ? activeCarImagesMatch.signedUrl
                            : 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
                        }
                        alt={`${activeCarImagesMatch.altText} placa ${activeVehicle.plate}`}
                        title={describeVehicleImageSource('carimages_api').notice}
                        data-image-source="carimages_api"
                        data-image-representative="true"
                        referrerPolicy="no-referrer"
                        onError={() => setCarImagesFailed(true)}
                        className="w-full h-full object-contain select-none pointer-events-none !bg-transparent"
                      />
                    ) : !heroImgFailed ? (
                      <img
                        key={`${activeVehicle.id}:${heroImageUrl}`}
                        src={heroImageUrl}
                        alt={
                          heroImageAttribution.isRepresentative
                            ? `${
                                vehicleType === 'carro' ? 'Automóvil' : 'Motocicleta'
                              } placa ${activeVehicle.plate} (imagen representativa)`
                            : `Fotografía real de ${
                                vehicleType === 'carro' ? 'automóvil' : 'motocicleta'
                              } placa ${activeVehicle.plate}`
                        }
                        title={heroImageAttribution.notice}
                        data-image-source={heroImageAttribution.source}
                        data-image-representative={heroImageAttribution.isRepresentative ? 'true' : 'false'}
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImgFailed(true)}
                        className={
                          isCustomSideRender
                            ? 'w-full h-full object-contain select-none pointer-events-none'
                            : `w-full h-full object-contain mix-blend-multiply brightness-[1.03] contrast-[1.03] select-none pointer-events-none ${
                                vehicleType === 'moto' ? '-scale-x-100' : ''
                              }`
                        }
                      />
                    ) : (
                      <div className="flex items-center justify-center text-[#525252] dark:text-[#3A3E45]">
                        {vehicleType === 'carro' ? (
                          <Car className="w-16 h-16 stroke-[1.4]" />
                        ) : (
                          <MotoOutlineIcon className="w-20 h-14" />
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Quiet caption "Mis vehículos" */}
                <p className="text-[11px] font-light text-[#8E9299] dark:text-[#9CA3AF] tracking-tight mb-2">
                  Mis vehículos
                </p>

                {/* Single-Piece Unified SVG Organic Acid-Lime Pill ("+ AGREGAR" or "BDQ25I") */}
                <div className="relative flex flex-col items-center z-20">
                  <button
                    type="button"
                    data-testid="home-vehicle-plate-btn"
                    aria-expanded={hasVehicles ? vehicleSwitcherOpen : undefined}
                    aria-label={
                      hasVehicles
                        ? `Vehículo activo placa ${activeVehicle.plate}. Cambiar o agregar vehículo`
                        : 'Agregar vehículo a Mis vehículos'
                    }
                    onClick={() => {
                      if (hasVehicles) {
                        setVehicleSwitcherOpen(true);
                      } else {
                        onOpenAddVehicle();
                      }
                    }}
                    className="group relative w-[160px] h-[51px] flex flex-col items-center active:scale-[0.98] transition-transform cursor-pointer"
                  >
                    {/* True single-path organic pill + flared downward tongue (zero seam!) */}
                    <svg
                      viewBox="0 0 160 51"
                      className="absolute inset-0 w-full h-full block"
                      aria-hidden="true"
                    >
                      <path
                        d="M 19 0 H 141 A 19 19 0 0 1 141 38 L 116 38 C 98 38 93 50 80 50 C 67 50 62 38 44 38 L 19 38 A 19 19 0 0 1 19 0 Z"
                        className="fill-[#B5ED33] group-hover:fill-[#AAE425] transition-colors"
                      />
                    </svg>

                    {/* Pill Label centered inside y=0..38 */}
                    <span className="relative h-[38px] w-full flex items-center justify-center gap-2 text-[#1D2215] px-4">
                      {hasVehicles ? (
                        <>
                          {vehicleType === 'carro' ? (
                            <Car className="w-[17px] h-[17px] stroke-[1.85]" />
                          ) : (
                            <MotoOutlineIcon className="w-[21px] h-[15px]" />
                          )}
                          <span className="text-[17px] font-normal tracking-[0.02em] tabular-nums leading-none whitespace-nowrap">
                            {plateDisplay}
                          </span>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[16.5px] font-light tracking-[0.01em] leading-none whitespace-nowrap">
                          <Plus className="w-4 h-4 stroke-[1.75]" />
                          <span>AGREGAR</span>
                        </span>
                      )}
                    </span>

                    {/* Tiny Chevron nestled cleanly inside y=38..50 */}
                    <span className="relative h-[12px] flex items-center justify-center text-[#1D2215] -mt-0.5 pointer-events-none">
                      <ChevronDown className="w-3 h-3 stroke-[2]" />
                    </span>
                  </button>
                </div>

                {/* Two-Tone Curved Acid-Lime Divider (#EFF1F2 -> #FAFAFA Light / #23262E -> #1C1E24 Dark) */}
                <div className="w-[calc(100%+2rem)] sm:w-[calc(100%+3rem)] lg:w-[calc(100%+2.5rem)] -mx-4 sm:-mx-6 lg:-mx-5 -mt-[11px] pointer-events-none select-none overflow-hidden bg-[#FAFAFA] dark:bg-[#1C1E24] lg:bg-transparent lg:dark:bg-transparent transition-colors duration-200">
                  <svg
                    viewBox="0 0 390 28"
                    preserveAspectRatio="none"
                    className="w-full h-[26px] block"
                    aria-hidden="true"
                  >
                    {/* Upper region dipping cleanly below the pill tongue */}
                    <path
                      d="M 0 0 H 390 V 6 H 242 C 222 6 212 22 195 22 C 178 22 168 6 148 6 H 0 Z"
                      className="fill-[#EFF1F2] dark:fill-[#23262E] transition-colors duration-200"
                    />
                    {/* Crisp #C4E86D curved lime separator line */}
                    <path
                      d="M 0 6 H 148 C 168 6 178 22 195 22 C 212 22 222 6 242 6 H 390"
                      fill="none"
                      stroke="#C4E86D"
                      strokeWidth="1.45"
                    />
                  </svg>
                </div>
              </section>
            </div>

            {/* RIGHT COLUMN: Greeting Headline + Full 9-Card Obligations Bento Grid */}
            <div className="lg:col-span-7 space-y-4 sm:space-y-5 mt-5 sm:mt-6 lg:mt-1">
              {/* 5. PERSONALIZED GREETING HEADLINE (Airy light weight + bold acid-lime user name) */}
              <section aria-label="Bienvenida">
                <h2 className="text-[33px] sm:text-[39px] font-display font-light leading-[1.06] tracking-[-0.03em] text-[#2B2B2B] dark:text-white">
                  Hola,{' '}
                  <span className="font-semibold text-[#B5ED33]">{userFirstName}.</span>
                  <br />
                  Mantente al día.
                </h2>
              </section>

              {/* 6. 9 OBLIGATIONS BENTO GRID (2-col on mobile matching reference, 3x3 on xl desktop) */}
              <section aria-label="Estado de documentos y obligaciones">
                <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                  {/* Card 1: Pico & Placa — Cool Gray when unconfigured, Solid Acid-Lime when configured */}
                  <button
                    type="button"
                    data-testid="home-card-pico"
                    onClick={() => onOpenFocusedSection('pico_y_placa')}
                    className={`text-left rounded-[18px] sm:rounded-[20px] px-3 py-3 sm:p-4 min-h-[78px] sm:min-h-[86px] flex items-center gap-2.5 sm:gap-3 active:scale-[0.98] transition-all cursor-pointer ${
                      hasVehicles
                        ? 'bg-[#B5ED33] hover:bg-[#AAE426] shadow-[0_6px_18px_rgba(181,237,51,0.28)]'
                        : 'bg-[#DCDEDF] hover:bg-[#D2D4D7] dark:bg-[#2B2F39] dark:hover:bg-[#343946] dark:border dark:border-white/[0.06]'
                    }`}
                  >
                    <span className={`w-[44px] h-[44px] sm:w-[46px] sm:h-[46px] rounded-full flex items-center justify-center shrink-0 ${hasVehicles ? 'bg-[#2B2B2B] text-white' : 'bg-[#2B2B2B] dark:bg-[#191C22] text-white'}`}>
                      <Car className="w-5 h-5 stroke-[1.75]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className={`text-[14px] sm:text-[15px] font-normal leading-[1.15] tracking-[-0.015em] ${hasVehicles ? 'text-[#242424]' : 'text-[#242424] dark:text-[#F3F4F6]'}`}>
                        Pico &amp;
                        <br />
                        Placa
                      </h3>
                      <p
                        className={`text-[10.5px] sm:text-[11px] font-light mt-0.5 leading-snug truncate ${
                          hasVehicles ? 'text-[#2D351E]' : 'text-[#52565E] dark:text-[#9CA3AF]'
                        }`}
                      >
                        {picoSubtitle}
                      </p>
                    </div>
                  </button>

                  {/* Card 2: Licencia de conducción */}
                  <button
                    type="button"
                    data-testid="home-card-licencia"
                    onClick={() => {
                      setDocsModalFocus('license');
                      setDocsModalOpen(true);
                    }}
                    className="text-left rounded-[18px] sm:rounded-[20px] bg-white hover:bg-[#FCFCFC] dark:bg-[#252831] dark:hover:bg-[#2D313B] px-3 py-3 sm:p-4 min-h-[78px] sm:min-h-[86px] flex items-center gap-2.5 sm:gap-3 shadow-[0_4px_16px_rgba(0,0,0,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.28)] border border-black/[0.02] dark:border-white/[0.06] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <SegmentedProgressRing
                      filledSegments={licenseEval.filledSegments}
                      unconfigured={licenseEval.status === 'unconfigured'}
                      tone={
                        licenseEval.status === 'expired'
                          ? 'red'
                          : licenseEval.status === 'expiring'
                            ? 'amber'
                            : 'lime'
                      }
                      icon={<IdCard className="w-[17px] h-[17px] stroke-[1.7]" />}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[13.5px] sm:text-[14.5px] font-normal text-[#242424] dark:text-[#F3F4F6] leading-[1.15] tracking-[-0.015em]">
                        Licencia de conducción
                      </h3>
                      <p className="text-[10.5px] sm:text-[11px] font-light text-[#6B7078] dark:text-[#9CA3AF] mt-0.5 leading-snug truncate tabular-nums">
                        {licenseSubtitleCompact}
                      </p>
                    </div>
                  </button>

                  {/* Card 3: Tecno. */}
                  <button
                    type="button"
                    data-testid="home-card-tecno"
                    onClick={() => onOpenFocusedSection('tecnomecanica')}
                    className="text-left rounded-[18px] sm:rounded-[20px] bg-white hover:bg-[#FCFCFC] dark:bg-[#252831] dark:hover:bg-[#2D313B] px-3 py-3 sm:p-4 min-h-[78px] sm:min-h-[86px] flex items-center gap-2.5 sm:gap-3 shadow-[0_4px_16px_rgba(0,0,0,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.28)] border border-black/[0.02] dark:border-white/[0.06] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <SegmentedProgressRing
                      filledSegments={tecnoFilled}
                      unconfigured={tecnoUnconfigured}
                      tone={tecnoTone}
                      icon={<Wrench className="w-[17px] h-[17px] stroke-[1.7]" />}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[14px] sm:text-[15px] font-normal text-[#242424] dark:text-[#F3F4F6] leading-[1.15] tracking-[-0.015em]">
                        Tecno.
                      </h3>
                      <p className="text-[10.5px] sm:text-[11px] font-light text-[#6B7078] dark:text-[#9CA3AF] mt-0.5 leading-snug truncate tabular-nums">
                        {tecnoSubtitle}
                      </p>
                    </div>
                  </button>

                  {/* Card 4: SOAT */}
                  <button
                    type="button"
                    data-testid="home-card-soat"
                    onClick={() => onOpenFocusedSection('soat')}
                    className="text-left rounded-[18px] sm:rounded-[20px] bg-white hover:bg-[#FCFCFC] dark:bg-[#252831] dark:hover:bg-[#2D313B] px-3 py-3 sm:p-4 min-h-[78px] sm:min-h-[86px] flex items-center gap-2.5 sm:gap-3 shadow-[0_4px_16px_rgba(0,0,0,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.28)] border border-black/[0.02] dark:border-white/[0.06] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <SegmentedProgressRing
                      filledSegments={soatFilled}
                      unconfigured={soatUnconfigured}
                      tone={soatTone}
                      icon={<ShieldCheck className="w-[17px] h-[17px] stroke-[1.7]" />}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[14px] sm:text-[15px] font-normal text-[#242424] dark:text-[#F3F4F6] leading-[1.15] tracking-[-0.015em]">
                        SOAT
                      </h3>
                      <p className="text-[10.5px] sm:text-[11px] font-light text-[#6B7078] dark:text-[#9CA3AF] mt-0.5 leading-snug truncate tabular-nums">
                        {soatSubtitle}
                      </p>
                    </div>
                  </button>

                  {/* Card 5: Multas */}
                  <button
                    type="button"
                    data-testid="home-card-multas"
                    onClick={() => onOpenFocusedSection('multas')}
                    className="text-left rounded-[18px] sm:rounded-[20px] bg-white hover:bg-[#FCFCFC] dark:bg-[#252831] dark:hover:bg-[#2D313B] px-3 py-3 sm:p-4 min-h-[78px] sm:min-h-[86px] flex items-center gap-2.5 sm:gap-3 shadow-[0_4px_16px_rgba(0,0,0,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.28)] border border-black/[0.02] dark:border-white/[0.06] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <SegmentedProgressRing
                      filledSegments={finesFilled}
                      solid
                      unconfigured={finesUnconfigured}
                      tone={finesTone}
                      icon={<Ticket className="w-[17px] h-[17px] stroke-[1.7]" />}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[14px] sm:text-[15px] font-normal text-[#242424] dark:text-[#F3F4F6] leading-[1.15] tracking-[-0.015em]">
                        Multas
                      </h3>
                      <p className="text-[10.5px] sm:text-[11px] font-light text-[#6B7078] dark:text-[#9CA3AF] mt-0.5 leading-snug truncate">
                        {finesSubtitle}
                      </p>
                    </div>
                  </button>

                  {/* Card 6: Seguro todo riesgo */}
                  <button
                    type="button"
                    data-testid="home-card-seguro"
                    onClick={() => {
                      setDocsModalFocus('all_risk');
                      setDocsModalOpen(true);
                    }}
                    className="text-left rounded-[18px] sm:rounded-[20px] bg-white hover:bg-[#FCFCFC] dark:bg-[#252831] dark:hover:bg-[#2D313B] px-3 py-3 sm:p-4 min-h-[78px] sm:min-h-[86px] flex items-center gap-2.5 sm:gap-3 shadow-[0_4px_16px_rgba(0,0,0,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.28)] border border-black/[0.02] dark:border-white/[0.06] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <SegmentedProgressRing
                      filledSegments={allRiskEval.filledSegments}
                      unconfigured={allRiskEval.status === 'unconfigured'}
                      tone={
                        allRiskEval.status === 'expired'
                          ? 'red'
                          : allRiskEval.status === 'expiring'
                            ? 'amber'
                            : 'lime'
                      }
                      icon={<IdCard className="w-[17px] h-[17px] stroke-[1.7]" />}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[13.5px] sm:text-[14.5px] font-normal text-[#242424] dark:text-[#F3F4F6] leading-[1.15] tracking-[-0.015em]">
                        Seguro
                        <br />
                        todo riesgo
                      </h3>
                      <p className="text-[10.5px] sm:text-[11px] font-light text-[#6B7078] dark:text-[#9CA3AF] mt-0.5 leading-snug truncate tabular-nums">
                        {allRiskSubtitleCompact}
                      </p>
                    </div>
                  </button>

                  {/* Card 7: Revisión y aceite */}
                  <button
                    type="button"
                    data-testid="home-card-aceite"
                    onClick={() => onOpenFocusedSection('revision_aceite')}
                    className="text-left rounded-[18px] sm:rounded-[20px] bg-white hover:bg-[#FCFCFC] dark:bg-[#252831] dark:hover:bg-[#2D313B] px-3 py-3 sm:p-4 min-h-[78px] sm:min-h-[86px] flex items-center gap-2.5 sm:gap-3 shadow-[0_4px_16px_rgba(0,0,0,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.28)] border border-black/[0.02] dark:border-white/[0.06] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <SegmentedProgressRing
                      filledSegments={oilCard.filledSegments}
                      unconfigured={oilCard.unconfigured}
                      tone={oilCard.tone}
                      icon={<EngineOutlineIcon className="w-[18px] h-[18px]" />}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[13.5px] sm:text-[14.5px] font-normal text-[#242424] dark:text-[#F3F4F6] leading-[1.15] tracking-[-0.015em]">
                        Revisión
                        <br />
                        y aceite
                      </h3>
                      <p className="text-[10.5px] sm:text-[11px] font-light text-[#6B7078] dark:text-[#9CA3AF] mt-0.5 leading-snug truncate tabular-nums">
                        {oilCard.subtitle}
                      </p>
                    </div>
                  </button>

                  {/* Card 8: Llantas */}
                  <button
                    type="button"
                    data-testid="home-card-llantas"
                    onClick={() => onOpenFocusedSection('llantas')}
                    className="text-left rounded-[18px] sm:rounded-[20px] bg-white hover:bg-[#FCFCFC] dark:bg-[#252831] dark:hover:bg-[#2D313B] px-3 py-3 sm:p-4 min-h-[78px] sm:min-h-[86px] flex items-center gap-2.5 sm:gap-3 shadow-[0_4px_16px_rgba(0,0,0,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.28)] border border-black/[0.02] dark:border-white/[0.06] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <SegmentedProgressRing
                      filledSegments={tiresCard.filledSegments}
                      unconfigured={tiresCard.unconfigured}
                      tone={tiresCard.tone}
                      icon={<TireWheelIcon className="w-[18px] h-[18px]" />}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[14px] sm:text-[15px] font-normal text-[#242424] dark:text-[#F3F4F6] leading-[1.15] tracking-[-0.015em]">
                        Llantas
                      </h3>
                      <p className="text-[10.5px] sm:text-[11px] font-light text-[#6B7078] dark:text-[#9CA3AF] mt-0.5 leading-snug truncate tabular-nums">
                        {tiresCard.subtitle}
                      </p>
                    </div>
                  </button>

                  {/* Card 9: Impuestos */}
                  <button
                    type="button"
                    data-testid="home-card-impuestos"
                    onClick={() => onOpenFocusedSection('impuestos')}
                    className="text-left rounded-[18px] sm:rounded-[20px] bg-white hover:bg-[#FCFCFC] dark:bg-[#252831] dark:hover:bg-[#2D313B] px-3 py-3 sm:p-4 min-h-[78px] sm:min-h-[86px] flex items-center gap-2.5 sm:gap-3 shadow-[0_4px_16px_rgba(0,0,0,0.03)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.28)] border border-black/[0.02] dark:border-white/[0.06] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <SegmentedProgressRing
                      filledSegments={taxesCard.filledSegments}
                      solid
                      unconfigured={taxesCard.unconfigured}
                      tone={taxesCard.tone}
                      icon={<FileText className="w-[17px] h-[17px] stroke-[1.7]" />}
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[14px] sm:text-[15px] font-normal text-[#242424] dark:text-[#F3F4F6] leading-[1.15] tracking-[-0.015em]">
                        Impuestos
                      </h3>
                      <p className="text-[10.5px] sm:text-[11px] font-light text-[#6B7078] dark:text-[#9CA3AF] mt-0.5 leading-snug truncate tabular-nums">
                        {taxesCard.subtitle}
                      </p>
                    </div>
                  </button>
                </div>
              </section>
            </div>
          </main>

          {/* 7. "SERVICIOS A TU MEDIDA" HORIZONTAL CAROUSEL WITH NOTCHED RIGHT-EDGE LIME ARROW */}
          <section
            aria-label="Servicios a tu medida"
            className="mt-9 sm:mt-12"
            data-testid="home-servicios-a-tu-medida"
          >
            <h2 className="text-[32px] sm:text-[37px] font-display font-light leading-[1.06] tracking-[-0.03em] text-[#2B2B2B] dark:text-white mb-5">
              Servicios a
              <br />
              <span className="font-semibold text-[#B5ED33]">tu</span> medida
            </h2>

            <div className="flex items-stretch gap-4 overflow-x-auto no-scrollbar pb-2 pr-4 -mx-1 px-1 snap-x">
              {tailoredServices.map((item) => {
                const IconComp = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`service-card-${item.id}`}
                    onClick={item.onClick}
                    className="group relative snap-start shrink-0 w-[138px] sm:w-[164px] lg:flex-1 lg:min-w-[156px] min-h-[154px] sm:min-h-[168px] rounded-[20px] bg-white hover:bg-[#FCFCFC] dark:bg-[#252831] dark:hover:bg-[#2D313B] p-4 shadow-[0_6px_22px_rgba(0,0,0,0.04)] dark:shadow-[0_8px_22px_rgba(0,0,0,0.3)] border border-black/[0.02] dark:border-white/[0.06] text-left flex flex-col justify-between active:scale-[0.98] transition-all cursor-pointer"
                  >
                    {/* Top-Left Acid-Lime Square Icon Badge */}
                    <span className="w-9 h-9 rounded-[10px] bg-[#B5ED33] text-white flex items-center justify-center">
                      <IconComp className="w-[18px] h-[18px] stroke-[1.9]" />
                    </span>

                    {/* Circular Acid-Lime Arrow recessed into right card edge via matching canvas notch ring */}
                    <span
                      aria-hidden="true"
                      className="absolute -right-3 top-[50%] -translate-y-1/2 w-[24px] h-[24px] rounded-full bg-[#B5ED33] group-hover:bg-[#A6DF24] text-[#1D2215] ring-[4px] ring-[#FAFAFA] dark:ring-[#1C1E24] flex items-center justify-center transition-transform group-hover:translate-x-0.5 z-10"
                    >
                      <ChevronRight className="w-3.5 h-3.5 stroke-[2.3]" />
                    </span>

                    {/* Two-Line Light-Weight Title with Lime Highlight + Quiet Subtitle */}
                    <div className="mt-4 pr-1.5">
                      <h3 className="text-[16.5px] sm:text-[18px] font-display font-light leading-[1.12] tracking-[-0.02em] text-[#242424] dark:text-white">
                        {item.topLine}
                        <br />
                        <span className="font-semibold text-[#B5ED33]">{item.accentWord}</span>
                        {item.tailWord ? ` ${item.tailWord}` : ''}
                      </h3>
                      <p className="text-[10.5px] font-light text-[#848992] dark:text-[#9CA3AF] mt-1.5 leading-tight truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* LOWER DARK CHARCOAL SECTION (#2B2B2B Light / #14161A Dark)            */}
      {/* (Images 7 & 8 — Integrated directly with PlacAPI Consulta Full)       */}
      {/* ===================================================================== */}
      <section
        aria-label="Soluciones para ti · Consulta troppa"
        data-testid="home-soluciones-para-ti"
        className="w-full bg-[#2B2B2B] dark:bg-[#14161A] text-white flex-1 transition-colors duration-200"
      >
        <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-9 sm:pt-12 pb-32 sm:pb-36">
          {/* Section Title */}
          <h2 className="text-[34px] sm:text-[42px] font-display font-light leading-[1.04] tracking-[-0.03em] text-white mb-5 sm:mb-6">
            Soluciones
            <br />
            para <span className="font-semibold text-[#B5ED33]">ti</span>
          </h2>

          {/* Primary Action Banner Card: Consulta troppa */}
          <button
            type="button"
            data-testid="home-card-verificacion-full"
            onClick={onOpenFullVerification}
            className="group w-full text-left rounded-[20px] sm:rounded-[22px] bg-white hover:bg-[#FAFAFA] dark:bg-[#23262E] dark:hover:bg-[#2A2E38] dark:border dark:border-white/[0.08] px-4 py-4 sm:px-6 sm:py-5 flex items-center gap-3.5 sm:gap-5 shadow-[0_12px_32px_rgba(0,0,0,0.22)] active:scale-[0.99] transition-all cursor-pointer"
          >
            <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#B5ED33] text-[#1D2215] flex items-center justify-center shrink-0">
              <CloudRain className="w-6 h-6 sm:w-7 sm:h-7 stroke-[1.8]" />
            </span>

            <div className="min-w-0 flex-1">
              <h3 className="text-[19px] sm:text-[22px] font-semibold font-display tracking-[-0.025em] text-[#242424] dark:text-white leading-tight">
                Consulta troppa
              </h3>
              <p className="text-[12px] sm:text-[14px] font-normal text-[#3A3E45] dark:text-[#CBD0D8] leading-snug mt-0.5">
                Consulta el historial de tu{' '}
                <strong className="font-semibold text-[#B5ED33]">Vehículo en minutos</strong> con
                el mejor precio del mercado.
              </p>
            </div>

            <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#EAEBEC] group-hover:bg-[#E0E2E5] dark:bg-white/10 dark:group-hover:bg-white/15 text-[#262626] dark:text-white flex items-center justify-center shrink-0 transition-colors">
              <ChevronRight className="w-4 h-4 stroke-[2]" />
            </span>
          </button>

          {/* Subheader: ¿QUÉ INCLUYE TU INFORME? / Todo en una sola consulta */}
          <div className="mt-7 sm:mt-9 mb-4 sm:mb-5">
            <p className="text-[10.5px] sm:text-[12px] font-normal tracking-[0.04em] text-[#B5ED33] uppercase">
              ¿QUÉ INCLUYE TU INFORME?
            </p>
            <h3 className="text-[20px] sm:text-[26px] font-semibold font-display tracking-[-0.025em] text-white mt-0.5">
              Todo en una sola consulta
            </h3>
          </div>

          {/* 8 Dark Charcoal Organic Pebble Feature Cards aligned identically with banner width */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-4">
            {CONSULTA_TROPPA_FEATURES.map((feat) => (
              <TroppaNotchedFeatureCard
                key={feat.id}
                testId={`consulta-feature-${feat.id}`}
                icon={feat.icon}
                line1={feat.line1}
                accentInLine1={feat.accentInLine1}
                line2Lime={feat.line2Lime}
                description={liveDashboard.consultaFeatureDescriptions[feat.id] ?? feat.description}
                onClick={onOpenFullVerification}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* FULL-SCREEN VEHICLE SWITCHER OVERLAY (Exact organic lime flare)       */}
      {/* ===================================================================== */}
      {vehicleSwitcherOpen && hasVehicles && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Seleccionar vehículo"
          data-testid="vehicle-switcher-overlay"
          className="fixed inset-0 z-40 bg-black/52 backdrop-blur-[2px] flex flex-col items-center justify-center p-4"
          onClick={() => setVehicleSwitcherOpen(false)}
        >
          <div
            className="flex flex-col items-center drop-shadow-[0_22px_48px_rgba(0,0,0,0.38)]"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-[12px] font-light text-white/95 tracking-tight mb-2 select-none">
              Mis vehículos
            </p>

            {/* Expanded Solid Acid-Lime Dropdown Box */}
            <div className="min-w-[206px] max-w-[260px] rounded-[22px] bg-[#B5ED33] px-5 pt-3 pb-2.5 flex flex-col items-center">
              <div className="w-full divide-y divide-[#1D2215]/12">
                {garage.vehicles.map((veh) => {
                  const isSelected = veh.id === activeVehicle?.id;
                  const cleanPlate = formatPlateDisplay(veh.plate).replace(/[^A-Z0-9]/g, '');
                  return (
                    <button
                      key={veh.id}
                      type="button"
                      data-testid={`switcher-plate-${veh.plate}`}
                      onClick={() => {
                        onSelectVehicle(veh.id);
                        setVehicleSwitcherOpen(false);
                      }}
                      className={`w-full py-2.5 text-center text-[22px] font-display tracking-[0.03em] tabular-nums transition-opacity cursor-pointer ${
                        isSelected
                          ? 'font-medium text-[#171B10]'
                          : 'font-light text-[#1D2215]/85 hover:text-[#171B10]'
                      }`}
                    >
                      {cleanPlate}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="switcher-add-vehicle-btn"
                onClick={() => {
                  setVehicleSwitcherOpen(false);
                  onOpenAddVehicle();
                }}
                className="w-full mt-1 pt-2.5 pb-1 border-t border-[#1D2215]/12 text-center text-[11px] font-normal tracking-[0.04em] uppercase text-[#1D2215] hover:opacity-75 transition-opacity cursor-pointer"
              >
                AGREGAR VEHÍCULO
              </button>
            </div>

            {/* Seamless Organic Flared Lime Tongue with Upward Chevron */}
            <button
              type="button"
              onClick={() => setVehicleSwitcherOpen(false)}
              aria-label="Cerrar selector de vehículos"
              className="relative -mt-[2px] w-[82px] h-[16px] flex items-center justify-center text-[#1D2215] cursor-pointer"
            >
              <svg
                viewBox="0 0 82 16"
                className="absolute inset-0 w-full h-full block"
                aria-hidden="true"
              >
                <path
                  d="M 0 0 C 18 0 28 14 41 14 C 54 14 64 0 82 0 Z"
                  fill="#B5ED33"
                />
              </svg>
              <ChevronUp className="relative w-3.5 h-3.5 stroke-[2.2] -mt-0.5" />
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* FLOATING FROSTED PILL BOTTOM NAVIGATION BAR + CENTER SOS CIRCLE       */}
      {/* ===================================================================== */}
      <TroppaBottomNavBar
        activeTab="home"
        onSelectHome={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        onSelectGarage={() => onOpenGarage('resumen')}
        onSelectSos={onOpenSos}
        onSelectServices={() => onOpenServicesSheet('talleres')}
        onSelectMap={onOpenMap}
      />

      {/* Troppi Interactive Assistant Modal */}
      <TroppiAssistantModal
        open={troppiOpen}
        initialQuery={troppiInitialQuery}
        context={troppiContext}
        onClose={() => setTroppiOpen(false)}
        onExecuteAction={handleTroppiAction}
      />

      {/* Driver License OR All-Risk Insurance Dedicated Modal */}
      <DriverDocsEditorModal
        open={docsModalOpen}
        focusField={docsModalFocus}
        vehicleKey={activeVehicle?.id ?? 'none'}
        docs={isolatedDocsForActiveVehicle}
        onSave={handleSaveDriverDocs}
        onClose={() => setDocsModalOpen(false)}
      />
    </div>
  );
};
