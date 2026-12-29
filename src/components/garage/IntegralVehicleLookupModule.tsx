import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Building2,
  Car,
  CheckCircle2,
  Cloud,
  ExternalLink,
  FileClock,
  Gauge,
  History,
  Landmark,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Save,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  TrafficCone,
  Trash2,
} from 'lucide-react';
import { useFirebaseAuth } from '../../contexts/FirebaseAuthContext';
import {
  COLOMBIAN_CITIES,
  createVehicleByPlate,
  sanitizeAuthorizedTechnicalInfo,
  type ColombianCityCode,
  type GarageVehicleRecord,
  type VirtualGarageState,
} from '../../utils/garageLogic';
import {
  COLOMBIAN_DOCUMENT_TYPES,
  INTEGRAL_VEHICLE_CATEGORIES,
  LEY_1581_CONSENT_VERSION,
  validateIntegralLookupInput,
  type ColombianDocumentType,
  type IntegralVehicleCategory,
  type IntegralVehicleDossier,
  type ProviderAdapterReport,
} from '../../utils/vehicleLookupLogic';
import { formatCop, getTodayIsoDate } from '../../utils/vehicleLogic';
import { ColombianPlateBadge } from './ColombianPlateBadge';
import {
  TRAFFIC_LIGHT_STYLES,
  TrafficLightStatus,
  TrafficLightTriad,
} from './TrafficLightStatus';

interface MonitoringNotificationItem {
  id: string;
  vehicleId: string;
  plate: string;
  category: string;
  title: string;
  body: string;
  severity: 'green' | 'yellow' | 'red' | 'gray';
  read: boolean;
  deliveryChannel: string;
  createdAt: string;
}

const VALID_CLOUD_NOTIFICATION_CATEGORIES = new Set([
  'soat_expiry',
  'rtm_expiry',
  'new_fines',
  'fines_discount',
  'pico_y_placa',
  'vehicle_taxes',
  'document_change',
  'preventive_maintenance',
] as const);

function toCloudNotificationCategory(
  raw: string
):
  | 'soat_expiry'
  | 'rtm_expiry'
  | 'new_fines'
  | 'fines_discount'
  | 'pico_y_placa'
  | 'vehicle_taxes'
  | 'document_change'
  | 'preventive_maintenance' {
  if (
    VALID_CLOUD_NOTIFICATION_CATEGORIES.has(
      raw as 'soat_expiry'
    )
  ) {
    return raw as 'soat_expiry';
  }
  return 'document_change';
}

interface ProvidersStatusPayload {
  generatedAt: string;
  operationalCount: number;
  pendingCount: number;
  fcmPushConfigured: boolean;
  providers: ProviderAdapterReport[];
}

type DossierSectionTab =
  | 'resumen'
  | 'runt'
  | 'soat_rtm'
  | 'multas_impuestos'
  | 'pico_historial'
  | 'alertas_proveedores';

interface IntegralVehicleLookupModuleProps {
  garage: VirtualGarageState;
  defaultCity?: ColombianCityCode;
  onSaveDossierToGarage: (record: GarageVehicleRecord, setPrimary: boolean) => void;
  onOpenGarageTab?: (tab: 'resumen' | 'pico_y_placa' | 'seguros' | 'multas') => void;
}

function formatDateTimeEs(iso: string | null | undefined): string {
  if (!iso) return 'Sin registro';
  try {
    return new Intl.DateTimeFormat('es-CO', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

export const IntegralVehicleLookupModule: React.FC<IntegralVehicleLookupModuleProps> = ({
  garage,
  defaultCity = 'bogota',
  onSaveDossierToGarage,
  onOpenGarageTab,
}) => {
  const {
    user,
    cloudData,
    cloudSyncRevision,
    signingIn,
    authError,
    signInWithGoogle,
    signOutUser,
    getAuthHeaders,
    syncDossierToFirestore,
    syncNotifications,
    purgeFirestoreUserData,
  } = useFirebaseAuth();

  // Form state
  const [plate, setPlate] = useState('');
  const [vehicleCategory, setVehicleCategory] = useState<IntegralVehicleCategory>('carro');
  const [cityCode, setCityCode] = useState<ColombianCityCode>(defaultCity);
  const [documentType, setDocumentType] = useState<ColombianDocumentType>('CC');
  const [documentNumber, setDocumentNumber] = useState('');
  const [dataTreatmentAuthorized, setDataTreatmentAuthorized] = useState(false);
  const [ownerQueryAuthorized, setOwnerQueryAuthorized] = useState(false);
  const [showPrivacyPolicy, setShowPrivacyPolicy] = useState(false);

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Dossiers & active view state
  const [dossiers, setDossiers] = useState<IntegralVehicleDossier[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<DossierSectionTab>('resumen');
  const [refreshingSource, setRefreshingSource] = useState<string | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);

  // Monitoring & providers state
  const [notifications, setNotifications] = useState<MonitoringNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastMonitoringRunAt, setLastMonitoringRunAt] = useState<string | null>(null);
  const [providersStatus, setProvidersStatus] = useState<ProvidersStatusPayload | null>(null);
  const [runningMonitoring, setRunningMonitoring] = useState(false);

  // Owner verified official data sync drawer
  const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);
  const [syncSaving, setSyncSaving] = useState(false);
  const [syncBrand, setSyncBrand] = useState('');
  const [syncLine, setSyncLine] = useState('');
  const [syncYear, setSyncYear] = useState('');
  const [syncColor, setSyncColor] = useState('');
  const [syncSoatExpiry, setSyncSoatExpiry] = useState('');
  const [syncSoatInsurer, setSyncSoatInsurer] = useState('');
  const [syncSoatPolicy, setSyncSoatPolicy] = useState('');
  const [syncRtmExpiry, setSyncRtmExpiry] = useState('');
  const [syncRtmCda, setSyncRtmCda] = useState('');
  const [syncTaxStatus, setSyncTaxStatus] = useState<'' | 'al_dia' | 'pendiente'>('');
  const [syncFineNumber, setSyncFineNumber] = useState('');
  const [syncFineScope, setSyncFineScope] = useState<'vehicle' | 'owner_person'>('vehicle');
  const [syncFineAmount, setSyncFineAmount] = useState('');

  // Confirm Ley 1581 data erasure
  const [confirmPurge, setConfirmPurge] = useState(false);

  const selectedDossier = useMemo(
    () => dossiers.find((d) => d.id === selectedVehicleId) ?? dossiers[0] ?? null,
    [dossiers, selectedVehicleId]
  );

  const isSavedInGarage = useMemo(() => {
    if (!selectedDossier) return false;
    return garage.vehicles.some((v) => v.plate === selectedDossier.plate);
  }, [garage.vehicles, selectedDossier]);

  const showToast = useCallback((message: string) => {
    setStatusToast(message);
    window.setTimeout(() => {
      setStatusToast((prev) => (prev === message ? null : prev));
    }, 5000);
  }, []);

  const loadOwnerData = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const [vehResp, notifResp, provResp] = await Promise.all([
        fetch('/api/vehicles', { headers }),
        fetch('/api/vehicles/monitoring/notifications', { headers }),
        fetch('/api/vehicles/providers/status'),
      ]);

      if (vehResp.ok) {
        const data = (await vehResp.json()) as { vehicles?: IntegralVehicleDossier[] };
        const list = Array.isArray(data.vehicles) ? data.vehicles : [];
        setDossiers(list);
        setSelectedVehicleId((curr) =>
          curr && list.some((v) => v.id === curr) ? curr : (list[0]?.id ?? null)
        );
      }

      if (notifResp.ok) {
        const nd = (await notifResp.json()) as {
          notifications?: MonitoringNotificationItem[];
          unreadCount?: number;
          lastMonitoringRunAt?: string | null;
        };
        const apiList = Array.isArray(nd.notifications) ? nd.notifications : [];
        if (apiList.length > 0) {
          setNotifications(apiList);
          setUnreadCount(typeof nd.unreadCount === 'number' ? nd.unreadCount : 0);
          if (user) {
            syncNotifications(
              apiList.map((n) => ({
                id: n.id,
                ownerId: user.uid,
                vehicleId: n.vehicleId,
                category: toCloudNotificationCategory(n.category),
                dedupeKey: n.id,
                title: n.title,
                body: n.body,
                severity: n.severity,
                read: n.read,
                createdAt: n.createdAt,
              }))
            );
          }
        }
        setLastMonitoringRunAt(nd.lastMonitoringRunAt ?? null);
      }

      if (provResp.ok) {
        const pd = (await provResp.json()) as ProvidersStatusPayload;
        setProvidersStatus(pd);
      }
    } catch {
      // Non-fatal offline tolerance
    } finally {
      setLoadingInitial(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    void loadOwnerData();
  }, [loadOwnerData, user?.uid]);

  const handleSubmitLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlobalError(null);

    const validation = validateIntegralLookupInput({
      plate,
      documentType,
      documentNumber,
      vehicleCategory,
      cityCode,
      dataTreatmentAuthorized,
      ownerQueryAuthorized,
    });

    if (!validation.valid) {
      setFormErrors(validation.errors as Record<string, string>);
      return;
    }

    setFormErrors({});
    setSubmitting(true);

    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/vehicles/lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          plate: validation.normalizedPlate,
          documentType,
          documentNumber,
          vehicleCategory,
          cityCode,
          dataTreatmentAuthorized,
          ownerQueryAuthorized,
        }),
      });

      const payload = (await resp.json()) as {
        error?: string;
        fieldErrors?: Record<string, string>;
        vehicle?: IntegralVehicleDossier;
        cached?: boolean;
      };

      if (!resp.ok || !payload.vehicle) {
        if (payload.fieldErrors && Object.keys(payload.fieldErrors).length > 0) {
          setFormErrors(payload.fieldErrors);
        }
        setGlobalError(payload.error || 'No fue posible completar la consulta vehicular.');
        return;
      }

      const nextDossier = payload.vehicle;
      setDossiers((prev) => [nextDossier, ...prev.filter((d) => d.id !== nextDossier.id)]);
      setSelectedVehicleId(nextDossier.id);
      setActiveSection('resumen');
      // Clear raw document number from input memory immediately after lookup (Ley 1581 minimization)
      setDocumentNumber('');
      showToast(
        payload.cached
          ? `Consulta cargada desde caché segura para ${nextDossier.formattedPlate}.`
          : `Consulta vehicular integral completada para ${nextDossier.formattedPlate}.`
      );

      // Refresh notifications & optionally mirror privacy-safe summary to Firestore when signed in
      void loadOwnerData();
      if (user) {
        void syncDossierToFirestore(nextDossier, dossiers.length === 0);
      }
    } catch {
      setGlobalError('Error de conexión con el motor de consultas. Intenta nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshDossier = async (source = 'all') => {
    if (!selectedDossier) return;
    setRefreshingSource(source);
    setGlobalError(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(
        `/api/vehicles/${encodeURIComponent(selectedDossier.id)}/refresh?source=${encodeURIComponent(source)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ source }),
        }
      );
      const data = (await resp.json()) as { vehicle?: IntegralVehicleDossier; error?: string };
      if (!resp.ok || !data.vehicle) {
        setGlobalError(data.error || 'No se pudo actualizar la información del vehículo.');
        return;
      }
      setDossiers((prev) => prev.map((d) => (d.id === data.vehicle!.id ? data.vehicle! : d)));
      showToast(
        source === 'all'
          ? `Fuentes actualizadas para ${data.vehicle.formattedPlate}.`
          : `Sección ${source.toUpperCase()} actualizada.`
      );
      void loadOwnerData();
    } catch {
      setGlobalError('No se pudo conectar al servidor para actualizar.');
    } finally {
      setRefreshingSource(null);
    }
  };

  const handleSaveToVirtualGarage = (setPrimary = true) => {
    if (!selectedDossier) return;
    const authorizedTechnicalInfo = sanitizeAuthorizedTechnicalInfo({
      organismoTransito: selectedDossier.runt.transitAuthority ?? undefined,
      fechaMatricula: selectedDossier.runt.initialRegistrationDate ?? undefined,
      estadoVehiculo: selectedDossier.runt.vehicleStatus ?? undefined,
      maskedVin: selectedDossier.runt.maskedVin ?? undefined,
      maskedNumeroMotor: selectedDossier.runt.maskedEngineNumber ?? undefined,
      maskedNumeroChasis: selectedDossier.runt.maskedChassisNumber ?? undefined,
      sourceProvider: selectedDossier.runt.sourceName || 'RUNT',
      verifiedAt: selectedDossier.lastUpdatedAt,
    });

    const base = createVehicleByPlate({
      plate: selectedDossier.plate,
      type: selectedDossier.vehicleType,
      city: selectedDossier.cityCode,
      powertrain: selectedDossier.powertrain,
      brand: selectedDossier.runt.brand ?? '',
      model: selectedDossier.runt.line ?? '',
      line: selectedDossier.runt.line ?? '',
      year: selectedDossier.runt.modelYear ?? '',
      color: selectedDossier.runt.color ?? '',
      displacementCc: selectedDossier.runt.displacementCc
        ? String(selectedDossier.runt.displacementCc)
        : '',
      vehicleClassLabel: selectedDossier.runt.vehicleClass ?? undefined,
      bodywork: selectedDossier.runt.bodyType ?? undefined,
      fuelType: selectedDossier.runt.fuelType ?? undefined,
      maskedOwnerDoc: selectedDossier.maskedOwnerDoc || undefined,
      authorizedTechnicalInfo,
      lookupHistory: [
        {
          id: `hist_${Date.now().toString(36)}`,
          consultedAt: selectedDossier.lastUpdatedAt,
          provider: selectedDossier.runt.sourceName || 'Consulta integral',
          summary: [
            selectedDossier.runt.brand,
            selectedDossier.runt.line,
            selectedDossier.runt.modelYear,
          ]
            .filter(Boolean)
            .join(' · ') || 'Consulta integral vehicular',
          cached: false,
          sourcesCount: selectedDossier.providers.filter((p) => p.operational).length,
        },
      ],
    });

    const today = getTodayIsoDate();
    const hasVerifiedFines =
      selectedDossier.fines.vehicleFines.length > 0 ||
      selectedDossier.fines.ownerPersonFines.length > 0;
    const hasVerifiedTaxes = selectedDossier.taxes.tone !== 'gray';

    const enriched: GarageVehicleRecord = {
      ...base,
      profile: {
        ...base.profile,
        documents: {
          ...base.profile.documents,
          soatExpiryDate: selectedDossier.soat.expiryDate,
          rtmExpiryDate: selectedDossier.tecnomecanica.expiryDate,
        },
      },
      meta: {
        ...base.meta,
        serviceType: selectedDossier.serviceType,
        soatInsurer: selectedDossier.soat.insurerName ?? '',
        soatCheckedAt: selectedDossier.soat.expiryDate ? today : null,
        rtmCdaName: selectedDossier.tecnomecanica.cdaName ?? '',
        rtmCheckedAt: selectedDossier.tecnomecanica.expiryDate ? today : null,
        fines: {
          consultationStatus: hasVerifiedFines ? 'verified' : 'pending',
          lastCheckedAt: hasVerifiedFines ? today : null,
          sourceLabel: selectedDossier.fines.sourceName,
          items: selectedDossier.fines.vehicleFines.map((f) => ({
            id: f.id,
            comparendoNumber: f.infractionNumber,
            date: f.date,
            reason: f.description,
            amountCop: f.pendingAmountCop,
            discountDeadline: f.discountDeadline,
            status:
              f.status === 'pagado'
                ? 'pagado'
                : f.status === 'acuerdo_pago'
                  ? 'acuerdo_pago'
                  : 'pendiente',
          })),
        },
        taxes: {
          consultationStatus: hasVerifiedTaxes ? 'verified' : 'pending',
          year: selectedDossier.taxes.pendingYears[0] ?? new Date().getFullYear(),
          status:
            selectedDossier.taxes.tone === 'green'
              ? 'paid'
              : selectedDossier.taxes.tone === 'red'
                ? 'overdue'
                : selectedDossier.taxes.pendingYears.length > 0
                  ? 'due_soon'
                  : 'pending_query',
          dueDate: selectedDossier.taxes.paymentDeadline,
          discountDueDate: selectedDossier.taxes.discountDeadline,
          amountCop: selectedDossier.taxes.pendingAmountCop,
          lastCheckedAt: hasVerifiedTaxes ? today : null,
          sourceLabel: selectedDossier.taxes.sourceName,
        },
      },
    };

    onSaveDossierToGarage(enriched, setPrimary);
    showToast(
      `Vehículo ${selectedDossier.formattedPlate} sincronizado automáticamente en tu Garaje Virtual.`
    );
  };

  const handleOpenSyncDrawer = () => {
    if (!selectedDossier) return;
    setSyncBrand(selectedDossier.runt.brand ?? '');
    setSyncLine(selectedDossier.runt.line ?? '');
    setSyncYear(selectedDossier.runt.modelYear ?? '');
    setSyncColor(selectedDossier.runt.color ?? '');
    setSyncSoatExpiry(selectedDossier.soat.expiryDate ?? '');
    setSyncSoatInsurer(selectedDossier.soat.insurerName ?? '');
    setSyncSoatPolicy(selectedDossier.soat.policyNumber ?? '');
    setSyncRtmExpiry(selectedDossier.tecnomecanica.expiryDate ?? '');
    setSyncRtmCda(selectedDossier.tecnomecanica.cdaName ?? '');
    setSyncTaxStatus('');
    setSyncFineNumber('');
    setSyncFineAmount('');
    setSyncDrawerOpen(true);
  };

  const handleSubmitVerifiedSync = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDossier) return;
    setSyncSaving(true);
    setGlobalError(null);
    try {
      const headers = await getAuthHeaders();
      const patch: Record<string, unknown> = {};
      if (syncBrand.trim()) patch.brand = syncBrand.trim();
      if (syncLine.trim()) patch.line = syncLine.trim();
      if (/^\d{4}$/.test(syncYear.trim())) patch.modelYear = syncYear.trim();
      if (syncColor.trim()) patch.color = syncColor.trim();
      if (syncSoatExpiry) patch.soatExpiryDate = syncSoatExpiry;
      if (syncSoatInsurer.trim()) patch.soatInsurerName = syncSoatInsurer.trim();
      if (syncSoatPolicy.trim()) patch.soatPolicyNumber = syncSoatPolicy.trim();
      if (syncRtmExpiry) patch.rtmExpiryDate = syncRtmExpiry;
      if (syncRtmCda.trim()) patch.rtmCdaName = syncRtmCda.trim();
      if (syncTaxStatus) patch.taxStatus = syncTaxStatus;
      if (syncFineNumber.trim()) {
        const amount = Math.max(0, Number(syncFineAmount) || 0);
        patch.newFine = {
          infractionNumber: syncFineNumber.trim(),
          kind: 'comparendo',
          scope: syncFineScope,
          date: getTodayIsoDate(),
          transitAuthority: selectedDossier.fines.localAuthorityName,
          description: 'Comparendo verificado por el propietario en SIMIT',
          originalAmountCop: amount,
          pendingAmountCop: amount,
        };
      }

      const resp = await fetch(
        `/api/vehicles/${encodeURIComponent(selectedDossier.id)}/verified-data`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify(patch),
        }
      );
      const data = (await resp.json()) as {
        vehicle?: IntegralVehicleDossier;
        changesDetected?: string[];
        error?: string;
      };
      if (!resp.ok || !data.vehicle) {
        setGlobalError(data.error || 'No se pudieron guardar los datos verificados.');
        return;
      }

      setDossiers((prev) => prev.map((d) => (d.id === data.vehicle!.id ? data.vehicle! : d)));
      setSyncDrawerOpen(false);
      showToast(
        data.changesDetected && data.changesDetected.length > 0
          ? `Datos verificados sincronizados (${data.changesDetected.length} cambio(s) detectados).`
          : 'Datos verificados sincronizados.'
      );
      void loadOwnerData();
      if (user) {
        void syncDossierToFirestore(data.vehicle, true);
      }
    } catch {
      setGlobalError('Error de red al guardar los datos verificados.');
    } finally {
      setSyncSaving(false);
    }
  };

  const handleRunMonitoringCycle = async () => {
    setRunningMonitoring(true);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/vehicles/monitoring/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          summary?: { evaluatedVehicles: number; newNotifications: number };
          notifications?: MonitoringNotificationItem[];
          unreadCount?: number;
          lastMonitoringRunAt?: string | null;
        };
        const nextNotifs = Array.isArray(data.notifications) ? data.notifications : [];
        setNotifications(nextNotifs);
        setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
        setLastMonitoringRunAt(data.lastMonitoringRunAt ?? null);
        if (user && nextNotifs.length > 0) {
          syncNotifications(
            nextNotifs.map((n) => ({
              id: n.id,
              ownerId: user.uid,
              vehicleId: n.vehicleId,
              category: toCloudNotificationCategory(n.category),
              dedupeKey: n.id,
              title: n.title,
              body: n.body,
              severity: n.severity,
              read: n.read,
              createdAt: n.createdAt,
            }))
          );
        }
        showToast(
          `Monitoreo ejecutado: ${data.summary?.evaluatedVehicles ?? 0} vehículo(s) evaluados, ${data.summary?.newNotifications ?? 0} alerta(s) nueva(s) sin duplicados.`
        );
      }
    } catch {
      setGlobalError('No se pudo ejecutar el ciclo de monitoreo.');
    } finally {
      setRunningMonitoring(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setDossiers([]);
      return;
    }
    if (cloudData && cloudData.uid === user.uid && cloudData.notifications.length > 0) {
      const mapped: MonitoringNotificationItem[] = cloudData.notifications.map((n) => {
        const veh = cloudData.garageState.vehicles.find((v) => v.id === n.vehicleId);
        return {
          id: n.id,
          vehicleId: n.vehicleId,
          plate: veh?.plate ?? '',
          category: n.category,
          title: n.title,
          body: n.body,
          severity: n.severity,
          read: n.read,
          deliveryChannel: 'in_app',
          createdAt: n.createdAt,
        };
      });
      setNotifications((prev) => {
        const byKey = new Map<string, MonitoringNotificationItem>();
        for (const item of mapped) byKey.set(item.id, item);
        for (const item of prev) {
          const existing = byKey.get(item.id);
          byKey.set(item.id, existing ? { ...existing, read: existing.read || item.read } : item);
        }
        const merged = Array.from(byKey.values());
        setUnreadCount(merged.filter((item) => !item.read).length);
        return merged;
      });
    }
  }, [user, cloudData, cloudSyncRevision]);

  const handleMarkNotificationRead = async (notifId: string) => {
    setNotifications((prev) => {
      const updated = prev.map((n) => (n.id === notifId ? { ...n, read: true } : n));
      setUnreadCount(updated.filter((n) => !n.read).length);
      if (user) {
        syncNotifications(
          updated.map((n) => ({
            id: n.id,
            ownerId: user.uid,
            vehicleId: n.vehicleId,
            category: toCloudNotificationCategory(n.category),
            dedupeKey: n.id,
            title: n.title,
            body: n.body,
            severity: n.severity,
            read: n.read,
            createdAt: n.createdAt,
          }))
        );
      }
      return updated;
    });
    try {
      const headers = await getAuthHeaders();
      await fetch(
        `/api/vehicles/monitoring/notifications/${encodeURIComponent(notifId)}/read`,
        { method: 'PATCH', headers }
      );
    } catch {
      // Offline-safe: read status is already queued/synced to Firestore
    }
  };

  const handleDeleteDossier = async (vehicleId: string) => {
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(`/api/vehicles/${encodeURIComponent(vehicleId)}`, {
        method: 'DELETE',
        headers,
      });
      if (resp.ok) {
        const remaining = dossiers.filter((d) => d.id !== vehicleId);
        setDossiers(remaining);
        setSelectedVehicleId(remaining[0]?.id ?? null);
        showToast('Expediente vehicular eliminado correctamente.');
      }
    } catch {
      setGlobalError('No se pudo eliminar el expediente.');
    }
  };

  const handleLey1581Purge = async () => {
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/vehicles/privacy/purge', {
        method: 'DELETE',
        headers,
      });
      if (resp.ok) {
        await purgeFirestoreUserData();
        setDossiers([]);
        setSelectedVehicleId(null);
        setNotifications([]);
        setUnreadCount(0);
        setConfirmPurge(false);
        showToast('Todos tus datos de consulta vehicular fueron suprimidos (Ley 1581 de 2012).');
      }
    } catch {
      setGlobalError('No se pudo completar la supresión de datos.');
    }
  };

  const selectedDocOption =
    COLOMBIAN_DOCUMENT_TYPES.find((d) => d.code === documentType) ?? COLOMBIAN_DOCUMENT_TYPES[0];

  const previewPlate = plate.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'ABC123';
  const previewService = vehicleCategory === 'comercial' ? 'publico' : 'particular';

  return (
    <div data-testid="integral-lookup-module" className="space-y-4">
      {/* Top Identity & Privacy Strip */}
      <section className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-display">
              Consulta Vehicular Integral · Colombia
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
              Ingresa la placa y el documento del propietario para consultar fuentes oficiales y
              proveedores autorizados sin datos inventados.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
                  <Cloud className="w-3.5 h-3.5" />
                  <span className="max-w-[140px] truncate">{user.displayName || user.email}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="min-h-[38px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Salir
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="min-h-[40px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                {signingIn ? 'Conectando...' : 'Sincronizar con Google'}
              </button>
            )}
          </div>
        </div>

        {authError && (
          <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{authError}</p>
        )}
        {statusToast && (
          <div
            role="status"
            data-testid="integral-status-toast"
            className="rounded-2xl bg-emerald-500/14 border border-emerald-500/30 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusToast}</span>
          </div>
        )}
        {globalError && (
          <div
            role="alert"
            data-testid="integral-error-banner"
            className="rounded-2xl bg-rose-500/14 border border-rose-500/30 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{globalError}</span>
          </div>
        )}
      </section>

      {/* 1. Integral Vehicle Lookup Form */}
      <form
        onSubmit={(e) => void handleSubmitLookup(e)}
        noValidate
        data-testid="integral-lookup-form"
        className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white font-display">
              1. Datos del vehículo y titular
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Carros, camionetas, motocicletas, eléctricos, híbridos y vehículos comerciales.
            </p>
          </div>
          <ColombianPlateBadge plate={previewPlate} serviceType={previewService} size="md" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Placa */}
          <div className="space-y-1">
            <label
              htmlFor="nml-lookup-plate"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Placa del vehículo
            </label>
            <input
              id="nml-lookup-plate"
              data-testid="lookup-plate-input"
              type="text"
              autoCapitalize="characters"
              maxLength={7}
              placeholder={vehicleCategory === 'moto' ? 'Ej. ABC12D' : 'Ej. KLO456'}
              value={plate}
              onChange={(e) => {
                const raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
                setPlate(raw);
                if (formErrors.plate) setFormErrors((prev) => ({ ...prev, plate: '' }));
              }}
              className="w-full min-h-[44px] px-3.5 rounded-2xl liquid-glass-tile text-sm font-bold tracking-wider uppercase text-slate-900 dark:text-white placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            />
            {formErrors.plate && (
              <p data-testid="lookup-error-plate" className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                {formErrors.plate}
              </p>
            )}
          </div>

          {/* Categoría */}
          <div className="space-y-1">
            <label
              htmlFor="nml-lookup-category"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Tipo de vehículo
            </label>
            <select
              id="nml-lookup-category"
              data-testid="lookup-category-select"
              value={vehicleCategory}
              onChange={(e) => setVehicleCategory(e.target.value as IntegralVehicleCategory)}
              className="w-full min-h-[44px] px-3.5 rounded-2xl liquid-glass-tile text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            >
              {INTEGRAL_VEHICLE_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id} className="text-slate-900 bg-white">
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          {/* Ciudad / Departamento */}
          <div className="space-y-1">
            <label
              htmlFor="nml-lookup-city"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Ciudad / Jurisdicción
            </label>
            <select
              id="nml-lookup-city"
              data-testid="lookup-city-select"
              value={cityCode}
              onChange={(e) => setCityCode(e.target.value as ColombianCityCode)}
              className="w-full min-h-[44px] px-3.5 rounded-2xl liquid-glass-tile text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            >
              {COLOMBIAN_CITIES.map((c) => (
                <option key={c.code} value={c.code} className="text-slate-900 bg-white">
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {/* Tipo de documento */}
          <div className="space-y-1">
            <label
              htmlFor="nml-lookup-doctype"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Tipo de documento
            </label>
            <select
              id="nml-lookup-doctype"
              data-testid="lookup-doctype-select"
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value as ColombianDocumentType)}
              className="w-full min-h-[44px] px-3.5 rounded-2xl liquid-glass-tile text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            >
              {COLOMBIAN_DOCUMENT_TYPES.map((dt) => (
                <option key={dt.code} value={dt.code} className="text-slate-900 bg-white">
                  {dt.code} · {dt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Número de documento */}
          <div className="space-y-1 sm:col-span-2">
            <label
              htmlFor="nml-lookup-docnum"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Número de documento del propietario
            </label>
            <input
              id="nml-lookup-docnum"
              data-testid="lookup-docnum-input"
              type="text"
              inputMode={documentType === 'CC' || documentType === 'TI' || documentType === 'NIT' ? 'numeric' : 'text'}
              autoComplete="off"
              placeholder={selectedDocOption.hint}
              value={documentNumber}
              onChange={(e) => {
                setDocumentNumber(e.target.value.slice(0, 18));
                if (formErrors.documentNumber) {
                  setFormErrors((prev) => ({ ...prev, documentNumber: '' }));
                }
              }}
              className="w-full min-h-[44px] px-3.5 rounded-2xl liquid-glass-tile text-sm font-medium tabular-nums text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/50"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Lock className="w-3 h-3 shrink-0" />
              Nunca almacenamos tu documento completo en texto plano; solo se conserva enmascarado y
              con hash criptográfico (Ley 1581 de 2012).
            </p>
            {formErrors.documentNumber && (
              <p data-testid="lookup-error-docnum" className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                {formErrors.documentNumber}
              </p>
            )}
          </div>
        </div>

        {/* Consentimientos obligatorios Ley 1581 */}
        <div className="space-y-2.5 pt-2 border-t border-slate-900/8 dark:border-white/10">
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="lookup-consent-data"
              checked={dataTreatmentAuthorized}
              onChange={(e) => {
                setDataTreatmentAuthorized(e.target.checked);
                if (formErrors.dataTreatmentAuthorized) {
                  setFormErrors((prev) => ({ ...prev, dataTreatmentAuthorized: '' }));
                }
              }}
              className="mt-0.5 w-5 h-5 rounded accent-sky-600 shrink-0"
            />
            <span className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              Autorizo el tratamiento de mis datos personales para consultar información vehicular y
              enviar recordatorios conforme a la{' '}
              <strong>Ley 1581 de 2012 (Habeas Data Colombia)</strong>.{' '}
              <button
                type="button"
                onClick={() => setShowPrivacyPolicy((p) => !p)}
                className="text-sky-700 dark:text-sky-300 font-semibold underline"
              >
                {showPrivacyPolicy ? 'Ocultar aviso' : 'Ver aviso de privacidad'}
              </button>
            </span>
          </label>
          {formErrors.dataTreatmentAuthorized && (
            <p data-testid="lookup-error-consent-data" className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 pl-7">
              {formErrors.dataTreatmentAuthorized}
            </p>
          )}

          {showPrivacyPolicy && (
            <div className="rounded-2xl liquid-glass-tile p-3 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
              <p>
                <strong>Versión de consentimiento:</strong> {LEY_1581_CONSENT_VERSION} · Retención
                de auditoría: 90 días.
              </p>
              <p>
                Finalidad: consultar el estado de obligaciones vehiculares (RUNT, SOAT, RTM, SIMIT,
                Hacienda y Pico y Placa) y activar alertas de vencimiento. Puedes suprimir todos tus
                datos en cualquier momento desde la pestaña «Alertas y Proveedores».
              </p>
            </div>
          )}

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="lookup-consent-owner"
              checked={ownerQueryAuthorized}
              onChange={(e) => {
                setOwnerQueryAuthorized(e.target.checked);
                if (formErrors.ownerQueryAuthorized) {
                  setFormErrors((prev) => ({ ...prev, ownerQueryAuthorized: '' }));
                }
              }}
              className="mt-0.5 w-5 h-5 rounded accent-sky-600 shrink-0"
            />
            <span className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              Confirmo que soy el propietario o cuento con autorización expresa del titular para
              consultar este vehículo.
            </span>
          </label>
          {formErrors.ownerQueryAuthorized && (
            <p data-testid="lookup-error-consent-owner" className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 pl-7">
              {formErrors.ownerQueryAuthorized}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Semáforo de 4 colores: Verde (al día) · Amarillo (próximo) · Rojo (urgente) · Gris (no
            verificado)
          </span>
          <button
            type="submit"
            disabled={submitting}
            data-testid="lookup-submit-btn"
            className="min-h-[46px] px-6 rounded-full liquid-glass-blue text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60"
          >
            <Search className="w-4 h-4" />
            {submitting ? 'Consultando fuentes...' : 'Consultar mi vehículo'}
          </button>
        </div>
      </form>

      {/* Saved Consulted Vehicles Strip */}
      {dossiers.length > 0 && (
        <section aria-label="Vehículos consultados" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Expedientes consultados ({dossiers.length})
            </h4>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Acceso aislado por titular
            </span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {dossiers.map((item) => {
              const active = selectedDossier?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`dossier-chip-${item.plate}`}
                  onClick={() => setSelectedVehicleId(item.id)}
                  className={`min-h-[44px] px-3 py-2 rounded-2xl shrink-0 inline-flex items-center gap-2.5 transition-all ${
                    active ? 'liquid-glass-tile-active ring-1 ring-sky-500/40' : 'liquid-glass-panel'
                  }`}
                >
                  <ColombianPlateBadge
                    plate={item.plate}
                    serviceType={item.serviceType}
                    size="sm"
                  />
                  <div className="text-left">
                    <p className="text-xs font-bold text-slate-900 dark:text-white leading-none">
                      {item.runt.brand || item.restrictions.cityLabel.split(' ')[0]}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {item.maskedOwnerDoc}
                    </p>
                  </div>
                  <TrafficLightTriad activeTone={item.overallTone} size="sm" showGrayDot />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. INTEGRAL VEHICLE DASHBOARD */}
      {!loadingInitial && selectedDossier && (
        <div data-testid="integral-vehicle-dashboard" className="space-y-4">
          {/* Dashboard Header & Overall 4-Color Status */}
          <section className="rounded-3xl liquid-glass-panel p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <ColombianPlateBadge
                  plate={selectedDossier.plate}
                  serviceType={selectedDossier.serviceType}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold">
                      {INTEGRAL_VEHICLE_CATEGORIES.find(
                        (c) => c.id === selectedDossier.vehicleCategory
                      )?.label ?? 'Vehículo'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedDossier.restrictions.cityLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span data-testid="dossier-masked-doc" className="tabular-nums font-semibold">
                      {selectedDossier.maskedOwnerDoc}
                    </span>
                  </div>
                  <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-display truncate mt-0.5">
                    {[
                      selectedDossier.runt.brand,
                      selectedDossier.runt.line,
                      selectedDossier.runt.modelYear,
                    ]
                      .filter(Boolean)
                      .join(' ') || `Expediente ${selectedDossier.formattedPlate}`}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    Última actualización: {formatDateTimeEs(selectedDossier.lastUpdatedAt)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="dossier-save-garage-btn"
                  onClick={() => handleSaveToVirtualGarage(true)}
                  className="min-h-[40px] px-3.5 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isSavedInGarage ? 'Sincronizar en Mi Garaje' : 'Guardar en Mi Garaje'}
                </button>
                <button
                  type="button"
                  data-testid="dossier-refresh-all-btn"
                  disabled={refreshingSource !== null}
                  onClick={() => void handleRefreshDossier('all')}
                  className="min-h-[40px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshingSource === 'all' ? 'animate-spin' : ''}`}
                  />
                  Actualizar todo
                </button>
                <button
                  type="button"
                  data-testid="dossier-open-sync-btn"
                  onClick={handleOpenSyncDrawer}
                  className="min-h-[40px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Registrar dato oficial
                </button>
              </div>
            </div>

            {/* 4-Color Overall Banner */}
            <div
              data-testid="dossier-overall-banner"
              className={`rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                TRAFFIC_LIGHT_STYLES[selectedDossier.overallTone].surfaceClass
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="pt-0.5 shrink-0">
                  <TrafficLightTriad activeTone={selectedDossier.overallTone} showGrayDot />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold leading-snug">
                    {selectedDossier.overallHeadline}
                  </p>
                  <p className="text-xs opacity-90 mt-0.5 leading-relaxed">
                    {selectedDossier.overallSubline}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label={`Eliminar expediente ${selectedDossier.plate}`}
                onClick={() => void handleDeleteDossier(selectedDossier.id)}
                className="min-h-[36px] px-3 rounded-full bg-black/10 dark:bg-white/10 text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-center shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar
              </button>
            </div>

            {/* Inline Verified Official Data Sync Form */}
            {syncDrawerOpen && (
              <form
                onSubmit={(e) => void handleSubmitVerifiedSync(e)}
                data-testid="verified-data-sync-form"
                className="rounded-2xl liquid-glass-tile p-4 space-y-3 border border-sky-500/30"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h5 className="text-xs font-bold text-slate-900 dark:text-white">
                      Registrar datos verificados desde portales oficiales (RUNT / SIMIT / Hacienda)
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Activa automáticamente el semáforo real, detección de cambios y recordatorios
                      30, 15, 7, 3 y 1 día antes.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSyncDrawerOpen(false)}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    Cerrar
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    placeholder="Marca (ej. Mazda / Yamaha)"
                    value={syncBrand}
                    onChange={(e) => setSyncBrand(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    placeholder="Línea / Modelo"
                    value={syncLine}
                    onChange={(e) => setSyncLine(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    placeholder="Año (ej. 2022)"
                    maxLength={4}
                    value={syncYear}
                    onChange={(e) => setSyncYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs tabular-nums text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    placeholder="Color"
                    value={syncColor}
                    onChange={(e) => setSyncColor(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Vencimiento SOAT
                    </label>
                    <input
                      type="date"
                      data-testid="sync-soat-expiry-input"
                      value={syncSoatExpiry}
                      onChange={(e) => setSyncSoatExpiry(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Aseguradora SOAT
                    </label>
                    <input
                      type="text"
                      placeholder="SURA, Bolívar, Mundial..."
                      value={syncSoatInsurer}
                      onChange={(e) => setSyncSoatInsurer(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      N° póliza SOAT
                    </label>
                    <input
                      type="text"
                      placeholder="Número de póliza"
                      value={syncSoatPolicy}
                      onChange={(e) => setSyncSoatPolicy(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Vencimiento Tecnomecánica
                    </label>
                    <input
                      type="date"
                      data-testid="sync-rtm-expiry-input"
                      value={syncRtmExpiry}
                      onChange={(e) => setSyncRtmExpiry(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Centro CDA
                    </label>
                    <input
                      type="text"
                      placeholder="Nombre del CDA"
                      value={syncRtmCda}
                      onChange={(e) => setSyncRtmCda(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Estado impuesto vehicular
                    </label>
                    <select
                      value={syncTaxStatus}
                      onChange={(e) =>
                        setSyncTaxStatus(e.target.value as '' | 'al_dia' | 'pendiente')
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs text-slate-900 dark:text-white"
                    >
                      <option value="" className="text-slate-900 bg-white">
                        Sin cambios
                      </option>
                      <option value="al_dia" className="text-slate-900 bg-white">
                        Al día (verificado en Hacienda)
                      </option>
                      <option value="pendiente" className="text-slate-900 bg-white">
                        Pendiente de pago
                      </option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    placeholder="Registrar comparendo SIMIT (opcional)"
                    value={syncFineNumber}
                    onChange={(e) => setSyncFineNumber(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs text-slate-900 dark:text-white"
                  />
                  <select
                    value={syncFineScope}
                    onChange={(e) =>
                      setSyncFineScope(e.target.value as 'vehicle' | 'owner_person')
                    }
                    className="min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs text-slate-900 dark:text-white"
                  >
                    <option value="vehicle" className="text-slate-900 bg-white">
                      Infracción del vehículo (placa)
                    </option>
                    <option value="owner_person" className="text-slate-900 bg-white">
                      Infracción personal del propietario
                    </option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    placeholder="Valor pendiente COP"
                    value={syncFineAmount}
                    onChange={(e) => setSyncFineAmount(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl liquid-glass-panel text-xs tabular-nums text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSyncDrawerOpen(false)}
                    className="min-h-[40px] px-4 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={syncSaving}
                    data-testid="sync-verified-submit-btn"
                    className="min-h-[40px] px-5 rounded-full liquid-glass-blue text-white text-xs font-semibold"
                  >
                    {syncSaving ? 'Guardando...' : 'Guardar y evaluar alertas'}
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Dossier Sub-Navigation */}
          <div
            role="tablist"
            aria-label="Secciones del expediente vehicular"
            className="flex sm:grid sm:grid-cols-6 gap-1 p-1 rounded-2xl sm:rounded-full liquid-glass-chip overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: 'resumen', label: 'Resumen', icon: ShieldCheck },
                { id: 'runt', label: 'RUNT', icon: Car },
                { id: 'soat_rtm', label: 'SOAT y RTM', icon: Gauge },
                { id: 'multas_impuestos', label: 'Multas / Imp.', icon: Scale },
                { id: 'pico_historial', label: 'Pico y Hist.', icon: History },
                { id: 'alertas_proveedores', label: `Alertas (${unreadCount})`, icon: BellRing },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-testid={`dossier-tab-${tab.id}`}
                  aria-selected={active}
                  onClick={() => setActiveSection(tab.id)}
                  className={`min-h-[40px] min-w-[104px] sm:min-w-0 flex-1 px-2.5 rounded-xl sm:rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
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

          {/* SECTION 1: RESUMEN GENERAL */}
          {activeSection === 'resumen' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  {
                    id: 'runt',
                    title: 'Ficha RUNT',
                    tone: selectedDossier.runt.tone,
                    statusLabel: selectedDossier.runt.brand
                      ? `${selectedDossier.runt.brand} ${selectedDossier.runt.modelYear ?? ''}`.trim()
                      : 'Pendiente API RUNT',
                    detail: selectedDossier.runt.technicalSummaryNote,
                    source: selectedDossier.runt.sourceName,
                    url: selectedDossier.runt.sourceUrl,
                    targetTab: 'runt' as DossierSectionTab,
                  },
                  {
                    id: 'soat',
                    title: 'SOAT',
                    tone: selectedDossier.soat.tone,
                    statusLabel: selectedDossier.soat.classificationLabel,
                    detail: selectedDossier.soat.expiryDate
                      ? `Vence ${selectedDossier.soat.expiryDate} · ${selectedDossier.soat.tariffCategoryLabel}`
                      : selectedDossier.soat.tariffCategoryLabel,
                    source: selectedDossier.soat.sourceName,
                    url: selectedDossier.soat.sourceUrl,
                    targetTab: 'soat_rtm' as DossierSectionTab,
                  },
                  {
                    id: 'rtm',
                    title: 'Revisión Tecnomecánica',
                    tone: selectedDossier.tecnomecanica.tone,
                    statusLabel: selectedDossier.tecnomecanica.statusLabel,
                    detail: selectedDossier.tecnomecanica.expiryDate
                      ? `Vence ${selectedDossier.tecnomecanica.expiryDate} · ${selectedDossier.tecnomecanica.cdaName ?? 'CDA verificado'}`
                      : `${selectedDossier.tecnomecanica.availableCdaCount} centros CDA en directorio oficial.`,
                    source: selectedDossier.tecnomecanica.sourceName,
                    url: selectedDossier.tecnomecanica.sourceUrl,
                    targetTab: 'soat_rtm' as DossierSectionTab,
                  },
                  {
                    id: 'fines',
                    title: 'Multas y Comparendos',
                    tone: selectedDossier.fines.tone,
                    statusLabel:
                      selectedDossier.fines.statusLabel === 'Pendiente de verificación SIMIT'
                        ? 'Pendiente SIMIT'
                        : selectedDossier.fines.statusLabel,
                    detail: `Vehículo: ${selectedDossier.fines.vehicleFines.length} (${formatCop(selectedDossier.fines.vehiclePendingTotalCop)}) · Propietario: ${selectedDossier.fines.ownerPersonFines.length} (${formatCop(selectedDossier.fines.ownerPendingTotalCop)})`,
                    source: selectedDossier.fines.sourceName,
                    url: selectedDossier.fines.sourceUrl,
                    targetTab: 'multas_impuestos' as DossierSectionTab,
                  },
                  {
                    id: 'taxes',
                    title: 'Impuestos Vehiculares',
                    tone: selectedDossier.taxes.tone,
                    statusLabel:
                      selectedDossier.taxes.statusLabel === 'Pendiente de verificación en Hacienda'
                        ? 'Pendiente Hacienda'
                        : selectedDossier.taxes.statusLabel,
                    detail: `${selectedDossier.taxes.registrationDepartment} · ${selectedDossier.taxes.sourceName}`,
                    source: selectedDossier.taxes.sourceName,
                    url: selectedDossier.taxes.liquidationUrl,
                    targetTab: 'multas_impuestos' as DossierSectionTab,
                  },
                  {
                    id: 'restrictions',
                    title: 'Pico y Placa Hoy',
                    tone: selectedDossier.restrictions.tone,
                    statusLabel: selectedDossier.restrictions.todayStatusLabel,
                    detail: `${selectedDossier.restrictions.todaySchedule} · Mañana: ${selectedDossier.restrictions.tomorrowStatusLabel}`,
                    source: selectedDossier.restrictions.sourceName,
                    url: selectedDossier.restrictions.sourceUrl,
                    targetTab: 'pico_historial' as DossierSectionTab,
                  },
                ].map((card) => (
                  <article
                    key={card.id}
                    data-testid={`dossier-card-${card.id}`}
                    className="rounded-2xl liquid-glass-panel p-4 flex flex-col justify-between gap-3 overflow-hidden"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                          {card.title}
                        </h5>
                        <TrafficLightStatus tone={card.tone} label={card.statusLabel} compact />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {card.detail}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Fuente: {card.source}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                      <a
                        href={card.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 hover:underline"
                      >
                        Portal oficial <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setActiveSection(card.targetTab)}
                        className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                      >
                        Ver detalle
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              {/* Servicios Recomendados + Historial de Actualizaciones */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section className="rounded-2xl liquid-glass-panel p-4 space-y-2.5">
                  <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                    Servicios recomendados
                  </h5>
                  <ul className="space-y-2">
                    {selectedDossier.recommendedServices.map((srv) => (
                      <li
                        key={srv.id}
                        className="rounded-xl liquid-glass-tile p-3 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {srv.title}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                            {srv.reason}
                          </p>
                        </div>
                        {srv.url ? (
                          <a
                            href={srv.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 shrink-0"
                          >
                            Ir <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          onOpenGarageTab && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenGarageTab(
                                  srv.actionType === 'soat'
                                    ? 'seguros'
                                    : srv.actionType === 'fines'
                                      ? 'multas'
                                      : srv.actionType === 'pico_y_placa'
                                        ? 'pico_y_placa'
                                        : 'resumen'
                                )
                              }
                              className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100 shrink-0"
                            >
                              Abrir
                            </button>
                          )
                        )}
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="rounded-2xl liquid-glass-panel p-4 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <FileClock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                      Historial de actualizaciones
                    </h5>
                  </div>
                  <ul className="space-y-2">
                    {selectedDossier.updateHistory.slice(0, 5).map((entry) => (
                      <li key={entry.id} className="rounded-xl liquid-glass-tile p-3 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {entry.source}
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatDateTimeEs(entry.timestamp)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          {entry.summary}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </div>
          )}

          {/* SECTION 2: RUNT TECHNICAL SHEET */}
          {activeSection === 'runt' && (
            <section className="rounded-2xl liquid-glass-panel p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                    Registro Único Nacional de Tránsito (RUNT)
                  </h5>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Fuente: {selectedDossier.runt.sourceName} · Act.{' '}
                    {formatDateTimeEs(selectedDossier.runt.lastUpdatedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRefreshDossier('runt')}
                    className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-100"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${refreshingSource === 'runt' ? 'animate-spin' : ''}`}
                    />
                    Reconsultar RUNT
                  </button>
                  <a
                    href={selectedDossier.runt.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    Consulta Ciudadana RUNT <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 rounded-xl liquid-glass-tile p-3 leading-relaxed">
                {selectedDossier.runt.technicalSummaryNote}
              </p>

              <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                {[
                  { label: 'Placa', value: selectedDossier.formattedPlate },
                  { label: 'Marca', value: selectedDossier.runt.brand },
                  { label: 'Línea', value: selectedDossier.runt.line },
                  { label: 'Modelo (año)', value: selectedDossier.runt.modelYear },
                  { label: 'Color', value: selectedDossier.runt.color },
                  { label: 'Clase de vehículo', value: selectedDossier.runt.vehicleClass },
                  { label: 'Tipo de servicio', value: selectedDossier.runt.serviceType },
                  { label: 'Carrocería', value: selectedDossier.runt.bodyType },
                  {
                    label: 'Cilindraje',
                    value: selectedDossier.runt.displacementCc
                      ? `${selectedDossier.runt.displacementCc} cc`
                      : null,
                  },
                  { label: 'Combustible', value: selectedDossier.runt.fuelType },
                  { label: 'Motor (enmascarado)', value: selectedDossier.runt.maskedEngineNumber },
                  { label: 'Chasis (enmascarado)', value: selectedDossier.runt.maskedChassisNumber },
                  { label: 'VIN (enmascarado)', value: selectedDossier.runt.maskedVin },
                  { label: 'Estado del vehículo', value: selectedDossier.runt.vehicleStatus },
                  {
                    label: 'Matrícula inicial',
                    value: selectedDossier.runt.initialRegistrationDate,
                  },
                  { label: 'Organismo de tránsito', value: selectedDossier.runt.transitAuthority },
                  { label: 'Información de matrícula', value: selectedDossier.runt.registrationInfo },
                  {
                    label: 'Limitaciones a la propiedad',
                    value: selectedDossier.runt.ownershipLimitations,
                  },
                  { label: 'Gravámenes y prendas', value: selectedDossier.runt.liensAndPledges },
                ].map((field) => (
                  <div key={field.label} className="rounded-xl liquid-glass-tile p-2.5 min-w-0">
                    <dt className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {field.label}
                    </dt>
                    <dd
                      className={`font-semibold truncate mt-0.5 tabular-nums ${
                        field.value
                          ? 'text-slate-900 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400 font-normal'
                      }`}
                    >
                      {field.value || 'No disponible (pendiente RUNT)'}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {/* SECTION 3: SOAT (5 STATES + 30/15/7/3/1d REMINDERS) & TECNOMECÁNICA */}
          {activeSection === 'soat_rtm' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* SOAT */}
              <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                      SOAT · Seguro Obligatorio
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedDossier.soat.sourceName} · Act.{' '}
                      {formatDateTimeEs(selectedDossier.soat.lastUpdatedAt)}
                    </p>
                  </div>
                  <TrafficLightStatus
                    tone={selectedDossier.soat.tone}
                    label={selectedDossier.soat.classificationLabel}
                    compact
                  />
                </div>

                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <dt className="text-[10px] text-slate-500 dark:text-slate-400">Póliza</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {selectedDossier.soat.policyNumber || 'No verificada'}
                    </dd>
                  </div>
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <dt className="text-[10px] text-slate-500 dark:text-slate-400">Aseguradora</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white">
                      {selectedDossier.soat.insurerName || 'No verificada'}
                    </dd>
                  </div>
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <dt className="text-[10px] text-slate-500 dark:text-slate-400">Vencimiento</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {selectedDossier.soat.expiryDate || 'Pendiente RUNT'}
                    </dd>
                  </div>
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <dt className="text-[10px] text-slate-500 dark:text-slate-400">
                      Días restantes
                    </dt>
                    <dd className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {selectedDossier.soat.daysRemaining !== null
                        ? `${selectedDossier.soat.daysRemaining} días`
                        : '—'}
                    </dd>
                  </div>
                </dl>

                <div className="rounded-xl liquid-glass-tile p-3 space-y-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Tarifa oficial Superfinanciera: {selectedDossier.soat.tariffCategoryLabel}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    {selectedDossier.soat.tariffNote}
                  </p>
                </div>

                {/* 30/15/7/3/1 Reminder Schedule */}
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Recordatorios automáticos (30, 15, 7, 3 y 1 día antes)
                  </p>
                  {selectedDossier.soat.reminderSchedule.length === 0 ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Registra la fecha oficial de vencimiento del SOAT para programar los 5 avisos
                      automáticos en el backend.
                    </p>
                  ) : (
                    <div className="grid grid-cols-5 gap-1.5 text-center tabular-nums">
                      {selectedDossier.soat.reminderSchedule.map((r) => (
                        <div key={r.leadDays} className="rounded-xl liquid-glass-tile p-2">
                          <span className="block text-xs font-extrabold text-sky-700 dark:text-sky-300">
                            -{r.leadDays}d
                          </span>
                          <span className="block text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {r.scheduledDate.slice(5)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Authorized Insurers */}
                <div className="space-y-1.5 pt-2 border-t border-slate-900/8 dark:border-white/10">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Aseguradoras autorizadas para compra oficial
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {selectedDossier.soat.authorizedInsurers.map((ins) => (
                      <a
                        key={ins.id}
                        href={ins.officialSoatUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] px-2.5 rounded-xl liquid-glass-tile text-[11px] font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-between gap-1 hover:brightness-105"
                      >
                        <span className="truncate">{ins.shortName}</span>
                        <ExternalLink className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              </section>

              {/* REVISIÓN TECNOMECÁNICA */}
              <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                      Revisión Tecnomecánica y Gases (RTM)
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedDossier.tecnomecanica.sourceName} · Act.{' '}
                      {formatDateTimeEs(selectedDossier.tecnomecanica.lastUpdatedAt)}
                    </p>
                  </div>
                  <TrafficLightStatus
                    tone={selectedDossier.tecnomecanica.tone}
                    label={selectedDossier.tecnomecanica.statusLabel}
                    compact
                  />
                </div>

                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <dt className="text-[10px] text-slate-500 dark:text-slate-400">Certificado</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {selectedDossier.tecnomecanica.certificateNumber || 'No verificado'}
                    </dd>
                  </div>
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <dt className="text-[10px] text-slate-500 dark:text-slate-400">Centro CDA</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white">
                      {selectedDossier.tecnomecanica.cdaName || 'No verificado'}
                    </dd>
                  </div>
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <dt className="text-[10px] text-slate-500 dark:text-slate-400">Vencimiento</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {selectedDossier.tecnomecanica.expiryDate || 'Pendiente RUNT'}
                    </dd>
                  </div>
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <dt className="text-[10px] text-slate-500 dark:text-slate-400">
                      Próxima obligatoria
                    </dt>
                    <dd className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {selectedDossier.tecnomecanica.nextMandatoryDate || '—'}
                    </dd>
                  </div>
                </dl>

                <div className="rounded-xl liquid-glass-tile p-3 space-y-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Agendamiento en Centros de Diagnóstico Automotor (CDA)
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    Consulta el directorio nacional de CDA habilitados ante RUNT y MinTransporte
                    para verificar tarifas reales y disponibilidad de agenda sin citas ficticias.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={selectedDossier.tecnomecanica.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1.5"
                    >
                      Verificar RTM en RUNT <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={selectedDossier.tecnomecanica.cdaDirectoryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-3 rounded-full liquid-glass-blue text-white text-[11px] font-semibold inline-flex items-center gap-1.5"
                    >
                      Directorio CDA oficial <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* SECTION 4: MULTAS (VEHICLE vs OWNER PERSON) & IMPUESTOS BY JURISDICTION */}
          {activeSection === 'multas_impuestos' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Multas */}
              <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                      Multas, Comparendos y Fotomultas (SIMIT)
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedDossier.fines.sourceName} +{' '}
                      {selectedDossier.fines.localAuthorityName}
                    </p>
                  </div>
                  <TrafficLightStatus
                    tone={selectedDossier.fines.tone}
                    label={selectedDossier.fines.statusLabel}
                    compact
                  />
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-300 rounded-xl liquid-glass-tile p-3 leading-relaxed">
                  {selectedDossier.fines.attributionPolicyNote}
                </p>

                {/* Strict separation: Vehicle vs Owner Person */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="rounded-xl liquid-glass-tile p-3 space-y-1.5">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Infracciones del vehículo ({selectedDossier.fines.vehicleFines.length})
                    </p>
                    <p className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-white">
                      {formatCop(selectedDossier.fines.vehiclePendingTotalCop)}
                    </p>
                    {selectedDossier.fines.vehicleFines.length === 0 ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Sin comparendos asociados a la placa registrados.
                      </p>
                    ) : (
                      <ul className="space-y-1.5 pt-1">
                        {selectedDossier.fines.vehicleFines.map((fine) => (
                          <li key={fine.id} className="text-[11px] border-t border-slate-900/8 dark:border-white/10 pt-1">
                            <span className="font-bold">{fine.infractionNumber}</span> ·{' '}
                            {formatCop(fine.pendingAmountCop)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-xl liquid-glass-tile p-3 space-y-1.5">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Infracciones del propietario ({selectedDossier.fines.ownerPersonFines.length})
                    </p>
                    <p className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-white">
                      {formatCop(selectedDossier.fines.ownerPendingTotalCop)}
                    </p>
                    {selectedDossier.fines.ownerPersonFines.length === 0 ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Sin infracciones personales registradas para {selectedDossier.maskedOwnerDoc}.
                      </p>
                    ) : (
                      <ul className="space-y-1.5 pt-1">
                        {selectedDossier.fines.ownerPersonFines.map((fine) => (
                          <li key={fine.id} className="text-[11px] border-t border-slate-900/8 dark:border-white/10 pt-1">
                            <span className="font-bold">{fine.infractionNumber}</span> ·{' '}
                            {formatCop(fine.pendingAmountCop)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <a
                    href={selectedDossier.fines.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-full liquid-glass-blue text-white text-[11px] font-semibold inline-flex items-center gap-1.5"
                  >
                    Consultar y pagar en SIMIT <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={selectedDossier.fines.localAuthorityUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5"
                  >
                    Secretaría local <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </section>

              {/* Impuestos Vehiculares por Departamento */}
              <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display flex items-center gap-1.5">
                      <Landmark className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      Impuestos · {selectedDossier.taxes.registrationDepartment}
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedDossier.taxes.sourceName}
                    </p>
                  </div>
                  <TrafficLightStatus
                    tone={selectedDossier.taxes.tone}
                    label={selectedDossier.taxes.statusLabel}
                    compact
                  />
                </div>

                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <dt className="text-[10px] text-slate-500 dark:text-slate-400">
                      Avalúo comercial oficial
                    </dt>
                    <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                      {selectedDossier.taxes.commercialAppraisalCop !== null
                        ? formatCop(selectedDossier.taxes.commercialAppraisalCop)
                        : 'Consultar en SIBGA'}
                    </dd>
                  </div>
                  <div className="rounded-xl liquid-glass-tile p-2.5">
                    <dt className="text-[10px] text-slate-500 dark:text-slate-400">
                      Saldo pendiente
                    </dt>
                    <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                      {selectedDossier.taxes.pendingAmountCop !== null
                        ? formatCop(selectedDossier.taxes.pendingAmountCop)
                        : 'No consultado'}
                    </dd>
                  </div>
                </dl>

                <div className="rounded-xl liquid-glass-tile p-3 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  <p>
                    <strong>Calendario tributario:</strong> {selectedDossier.taxes.calendarNote}
                  </p>
                  <p>
                    <strong>Descuentos:</strong> {selectedDossier.taxes.activeDiscountsNote}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <a
                    href={selectedDossier.taxes.liquidationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-full liquid-glass-blue text-white text-[11px] font-semibold inline-flex items-center gap-1.5"
                  >
                    Liquidar y pagar oficial <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={selectedDossier.taxes.minTransporteBaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5"
                  >
                    Base gravable SIBGA <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </section>
            </div>
          )}

          {/* SECTION 5: PICO Y PLACA (OPERATIONAL) & VEHICLE HISTORY (FREE vs PAID + LEGAL NOTICE) */}
          {activeSection === 'pico_historial' && (
            <div className="space-y-4">
              {/* Pico y Placa Operativo */}
              <section className="rounded-2xl liquid-glass-panel p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display flex items-center gap-1.5">
                      <TrafficCone className="w-4 h-4 text-amber-500" />
                      Pico y Placa Automático · {selectedDossier.restrictions.cityLabel}
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Fuente: {selectedDossier.restrictions.sourceName} · Operativo en tiempo real
                    </p>
                  </div>
                  <TrafficLightStatus
                    tone={selectedDossier.restrictions.tone}
                    label={selectedDossier.restrictions.todayStatusLabel}
                    compact
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-xl liquid-glass-tile p-3 space-y-1">
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      Restricción hoy
                    </p>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {selectedDossier.restrictions.todayStatusLabel}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {selectedDossier.restrictions.todaySchedule} ·{' '}
                      {selectedDossier.restrictions.todayDetail}
                    </p>
                  </div>
                  <div className="rounded-xl liquid-glass-tile p-3 space-y-1">
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      Mañana y próxima restricción
                    </p>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {selectedDossier.restrictions.tomorrowStatusLabel}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {selectedDossier.restrictions.nextRestrictionSummary}
                    </p>
                  </div>
                  <div className="rounded-xl liquid-glass-tile p-3 space-y-1">
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      Regional, excepciones y festivos
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {selectedDossier.restrictions.exemptionsSummary}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {selectedDossier.restrictions.regionalSummary}
                    </p>
                  </div>
                </div>
              </section>

              {/* Historial Vehicular: Free vs Paid + Mandatory Legal Notice */}
              <section className="rounded-2xl liquid-glass-panel p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                      Historial Vehicular (Gratuito vs Informes Pagos)
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedDossier.history.sourceName}
                    </p>
                  </div>
                  <TrafficLightStatus
                    tone={selectedDossier.history.tone}
                    label={selectedDossier.history.statusLabel}
                    compact
                  />
                </div>

                {/* Mandatory legal disclaimer */}
                <div
                  data-testid="history-legal-disclaimer"
                  className="rounded-xl bg-amber-500/14 border border-amber-500/30 p-3 text-xs text-amber-900 dark:text-amber-200 leading-relaxed flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{selectedDossier.history.noAbsenceGuaranteeDisclaimer}</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Consultas gratuitas oficiales
                    </p>
                    {selectedDossier.history.freeTierItems.map((item) => (
                      <div key={item.id} className="rounded-xl liquid-glass-tile p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {item.label}
                          </span>
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1"
                          >
                            Consultar <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          {item.summary}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Informes certificados pagos (RUNT Histórico / Fasecolda)
                    </p>
                    {selectedDossier.history.paidTierItems.map((item) => (
                      <div key={item.id} className="rounded-xl liquid-glass-tile p-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {item.label}
                          </span>
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1"
                          >
                            Solicitar <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          {item.summary}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* SECTION 6: AUTOMATIC MONITORING NOTIFICATIONS, PROVIDERS STATUS & LEY 1581 ERASURE */}
          {activeSection === 'alertas_proveedores' && (
            <div className="space-y-4">
              {/* Backend Monitoring Notifications */}
              <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                      Monitoreo Automático y Alertas Sin Duplicados
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Motor backend independiente del navegador · Último ciclo:{' '}
                      {lastMonitoringRunAt ? formatDateTimeEs(lastMonitoringRunAt) : 'Programado'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={runningMonitoring}
                    data-testid="run-monitoring-cycle-btn"
                    onClick={() => void handleRunMonitoringCycle()}
                    className="min-h-[38px] px-3.5 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    {runningMonitoring ? 'Evaluando...' : 'Ejecutar monitoreo ahora'}
                  </button>
                </div>

                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 rounded-xl liquid-glass-tile p-3">
                    Aún no hay alertas emitidas. Registra tus fechas verificadas de SOAT,
                    Tecnomecánica o impuestos para recibir avisos automáticos 30, 15, 7, 3 y 1 día
                    antes, además de avisos de Pico y Placa.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {notifications.slice(0, 10).map((n) => (
                      <li
                        key={n.id}
                        className={`rounded-xl liquid-glass-tile p-3 flex items-start justify-between gap-3 ${
                          n.read ? 'opacity-70' : ''
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <TrafficLightStatus tone={n.severity} label={n.title} compact />
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatDateTimeEs(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
                        </div>
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => void handleMarkNotificationRead(n.id)}
                            className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100 shrink-0"
                          >
                            Leída
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Transparent Providers Report: Operational vs Pending Credentials */}
              <section
                data-testid="providers-transparency-report"
                className="rounded-2xl liquid-glass-panel p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                      Estado de Integraciones y Proveedores Oficiales
                    </h5>
                  </div>
                  {providersStatus && (
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                      {providersStatus.operationalCount} operativos · {providersStatus.pendingCount}{' '}
                      pendientes de convenio/credenciales
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(providersStatus?.providers ?? selectedDossier.providers).map((prov) => (
                    <div key={prov.id} className="rounded-xl liquid-glass-tile p-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {prov.name}
                        </p>
                        <TrafficLightStatus
                          tone={prov.operational ? 'green' : 'gray'}
                          label={prov.operational ? 'Operativo' : 'Pendiente API'}
                          compact
                        />
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {prov.message}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        Requisito comercial: {prov.commercialRequirement}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Ley 1581 Personal Data Erasure */}
              <section className="rounded-2xl liquid-glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Privacidad y supresión de datos personales (Ley 1581 de 2012)
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                    Elimina permanentemente tus expedientes consultados, alertas y registros de
                    nube.
                  </p>
                </div>
                {confirmPurge ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="confirm-ley1581-purge-btn"
                      onClick={() => void handleLey1581Purge()}
                      className="min-h-[38px] px-4 rounded-full liquid-glass-red text-white text-xs font-semibold"
                    >
                      Confirmar supresión
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPurge(false)}
                      className="min-h-[38px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="open-ley1581-purge-btn"
                    onClick={() => setConfirmPurge(true)}
                    className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar mis datos
                  </button>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
