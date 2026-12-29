import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileLock2,
  FileUp,
  History,
  Info,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import {
  COLOMBIA_INSURERS_CATALOG,
  RUNT_OFFICIAL_CONSULTATION_URL,
  classifySoatCategoryClient,
  createManualOrderTracker,
  evaluateAllVehicleInsuranceAlerts,
  evaluateSoatValidity,
  formatFileSize,
  getPurchaseStatusMeta,
  getVehicleInsuranceState,
  loadInsuranceStore,
  saveInsuranceStore,
  updateVehicleInsuranceState,
  type AuthorizedInsurerId,
  type InsuranceProviderInfo,
  type PurchaseOrderStatus,
  type StoredDocumentMeta,
  type TodoRiesgoPolicyRecord,
  type VehicleInsuranceState,
} from '../../utils/insuranceLogic';
import {
  deleteDocumentFromVault,
  downloadDocumentFromVault,
  downloadPrivateFileFromUrl,
  storeDocumentInVault,
} from '../../utils/documentVault';
import { useFirebaseAuth } from '../../contexts/FirebaseAuthContext';
import {
  formatShortDisplayDate,
  generateLocalId,
  getTodayIsoDate,
} from '../../utils/vehicleLogic';
import type { GarageVehicleRecord } from '../../utils/garageLogic';
import { ColombianPlateBadge } from './ColombianPlateBadge';
import { TRAFFIC_LIGHT_STYLES, TrafficLightStatus } from './TrafficLightStatus';

type InsuranceSection = 'soat' | 'cotizar' | 'todo_riesgo' | 'boveda';

interface SoatLookupApiResponse {
  ok: boolean;
  status: 'integration_pending' | 'invalid_plate' | 'upstream_unavailable';
  plate: string;
  formattedPlate: string;
  checkedAt: string;
  officialPortalUrl: string;
  message: string;
}

interface SoatQuoteApiResponse {
  ok: boolean;
  plate: string;
  formattedPlate: string;
  tariffCategory: {
    categoryCode: string;
    categoryLabel: string;
    tariffNote: string;
  };
  generatedAt: string;
  simulated: false;
  offers: Array<{
    providerId: AuthorizedInsurerId;
    providerName: string;
    shortName: string;
    regulatedBy: string;
    status: 'pending_commercial_agreement';
    quotedPriceCop: null;
    officialSoatUrl: string;
    note: string;
  }>;
  error?: string;
}

interface CheckoutApiResponse {
  ok: boolean;
  status: 'integration_pending' | 'invalid_request';
  simulated: false;
  plate: string;
  providerName: string | null;
  officialCheckoutUrl: string | null;
  message: string;
}

interface SoatInsuranceModuleProps {
  vehicle: GarageVehicleRecord;
  onSyncVehicleSoat: (update: { expiryDate: string | null; insurer: string }) => void;
  soatOnly?: boolean;
}

const ALERT_DAY_OPTIONS = [30, 15, 7, 1] as const;

export const SoatInsuranceModule: React.FC<SoatInsuranceModuleProps> = ({
  vehicle,
  onSyncVehicleSoat,
  soatOnly = false,
}) => {
  const {
    user: firebaseUser,
    cloudData,
    cloudSyncRevision,
    syncInsuranceStore,
    uploadPrivateFile,
    resolvePrivateFile,
    deletePrivateFile,
  } = useFirebaseAuth();
  const [section, setSection] = useState<InsuranceSection>('soat');
  const [store, setStore] = useState(() =>
    firebaseUser && cloudData?.insuranceStore ? cloudData.insuranceStore : loadInsuranceStore()
  );
  const hydratedInsuranceUidRef = useRef<string | null>(
    firebaseUser && cloudData?.uid === firebaseUser.uid ? cloudData.uid : null
  );
  const lastInsuranceRevRef = useRef<number>(cloudSyncRevision);
  const [providers, setProviders] = useState<InsuranceProviderInfo[]>(COLOMBIA_INSURERS_CATALOG);

  useEffect(() => {
    if (!firebaseUser) {
      if (hydratedInsuranceUidRef.current !== null) {
        hydratedInsuranceUidRef.current = null;
        lastInsuranceRevRef.current = 0;
        setStore(loadInsuranceStore());
      }
      return;
    }
    if (cloudData && cloudData.uid === firebaseUser.uid) {
      const isInitial = hydratedInsuranceUidRef.current !== cloudData.uid;
      const isRemoteRev = !isInitial && lastInsuranceRevRef.current !== cloudSyncRevision;
      if (isInitial || isRemoteRev) {
        hydratedInsuranceUidRef.current = cloudData.uid;
        lastInsuranceRevRef.current = cloudSyncRevision;
        if (Object.keys(cloudData.insuranceStore.byPlate).length > 0 || isRemoteRev) {
          setStore(cloudData.insuranceStore);
        }
      }
    }
  }, [firebaseUser, cloudData, cloudSyncRevision]);

  const vehicleInsurance = useMemo(
    () =>
      getVehicleInsuranceState(store, vehicle.plate, {
        expiryDate: vehicle.profile.documents.soatExpiryDate,
        insurer: vehicle.meta.soatInsurer,
      }),
    [store, vehicle.plate, vehicle.profile.documents.soatExpiryDate, vehicle.meta.soatInsurer]
  );

  const persistVehicleInsurance = (next: VehicleInsuranceState) => {
    setStore((prev) => {
      const updated = updateVehicleInsuranceState(prev, vehicle.plate, next);
      if (firebaseUser) {
        syncInsuranceStore(updated);
      } else {
        saveInsuranceStore(updated);
      }
      return updated;
    });
  };

  useEffect(() => {
    let active = true;
    fetch('/api/v1/insurance/providers')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data && Array.isArray(data.providers) && data.providers.length > 0) {
          setProviders(data.providers);
        }
      })
      .catch(() => {
        // Fallback silently to local catalog
      });
    return () => {
      active = false;
    };
  }, []);

  // --- Lookup state ---
  const [lookupPlate, setLookupPlate] = useState(vehicle.plate);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<SoatLookupApiResponse | null>(null);

  useEffect(() => {
    setLookupPlate(vehicle.plate);
    setLookupResult(null);
    setQuoteResult(null);
    setCheckoutNotice(null);
    setQuoteCc(vehicle.profile.vehicle.displacementCc || '');
    setSoatFormOpen(false);
    setSoatFormError(null);
    setTrFormOpen(false);
    setTrError(null);
    setVaultFeedback(null);
  }, [vehicle.id, vehicle.plate, vehicle.profile.vehicle.displacementCc]);

  // --- Manual SOAT record form ---
  const [soatFormOpen, setSoatFormOpen] = useState(false);
  const [soatInsurer, setSoatInsurer] = useState(vehicleInsurance.soat.insurer);
  const [soatPolicyNumber, setSoatPolicyNumber] = useState(vehicleInsurance.soat.policyNumber);
  const [soatIssueDate, setSoatIssueDate] = useState(vehicleInsurance.soat.issueDate ?? '');
  const [soatExpiryDate, setSoatExpiryDate] = useState(vehicleInsurance.soat.expiryDate ?? '');
  const [soatDocId, setSoatDocId] = useState(vehicleInsurance.soat.documentId ?? '');
  const [soatFormError, setSoatFormError] = useState<string | null>(null);

  useEffect(() => {
    setSoatInsurer(vehicleInsurance.soat.insurer);
    setSoatPolicyNumber(vehicleInsurance.soat.policyNumber);
    setSoatIssueDate(vehicleInsurance.soat.issueDate ?? '');
    setSoatExpiryDate(vehicleInsurance.soat.expiryDate ?? '');
    setSoatDocId(vehicleInsurance.soat.documentId ?? '');
  }, [vehicleInsurance.soat]);

  // --- Quote & checkout state ---
  const [quoteCc, setQuoteCc] = useState(vehicle.profile.vehicle.displacementCc || '');
  const [quoteClass, setQuoteClass] = useState<'particular' | 'campero_camioneta'>('particular');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteResult, setQuoteResult] = useState<SoatQuoteApiResponse | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState<{
    providerId: AuthorizedInsurerId;
    response: CheckoutApiResponse;
  } | null>(null);
  const [orderRefInput, setOrderRefInput] = useState('');

  // --- Todo Riesgo form state ---
  const [trFormOpen, setTrFormOpen] = useState(false);
  const [trInsurer, setTrInsurer] = useState('Seguros SURA');
  const [trPolicyNum, setTrPolicyNum] = useState('');
  const [trCoverage, setTrCoverage] = useState<TodoRiesgoPolicyRecord['coverageType']>('todo_riesgo');
  const [trIssueDate, setTrIssueDate] = useState('');
  const [trExpiryDate, setTrExpiryDate] = useState('');
  const [trAlertDays, setTrAlertDays] = useState('30');
  const [trDeductible, setTrDeductible] = useState('');
  const [trPhone, setTrPhone] = useState('');
  const [trError, setTrError] = useState<string | null>(null);

  // --- Document vault state ---
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [vaultDocKind, setVaultDocKind] = useState<StoredDocumentMeta['kind']>('soat_pdf');
  const [vaultLabel, setVaultLabel] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultFeedback, setVaultFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  const soatSummary = useMemo(
    () => evaluateSoatValidity(vehicleInsurance.soat, vehicleInsurance.alertConfig),
    [vehicleInsurance.soat, vehicleInsurance.alertConfig]
  );

  const activeAlerts = useMemo(() => {
    const all = evaluateAllVehicleInsuranceAlerts(vehicleInsurance);
    return soatOnly ? all.filter((a) => a.kind === 'soat') : all;
  }, [vehicleInsurance, soatOnly]);

  const linkedSoatDoc = useMemo(
    () =>
      vehicleInsurance.soat.documentId
        ? vehicleInsurance.documentsMeta.find((d) => d.id === vehicleInsurance.soat.documentId) ??
          null
        : vehicleInsurance.documentsMeta.find((d) => d.kind === 'soat_pdf') ?? null,
    [vehicleInsurance.soat.documentId, vehicleInsurance.documentsMeta]
  );

  const handleSoatLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupLoading(true);
    setLookupResult(null);
    try {
      const resp = await fetch('/api/v1/insurance/soat/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plate: lookupPlate }),
      });
      const json = (await resp.json()) as SoatLookupApiResponse;
      setLookupResult(json);
    } catch {
      setLookupResult({
        ok: false,
        status: 'upstream_unavailable',
        plate: lookupPlate,
        formattedPlate: lookupPlate,
        checkedAt: new Date().toISOString(),
        officialPortalUrl: RUNT_OFFICIAL_CONSULTATION_URL,
        message: 'No se pudo contactar al servidor local. Consulta directamente en RUNT.',
      });
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSaveSoatRecord = (e: React.FormEvent) => {
    e.preventDefault();
    setSoatFormError(null);
    if (!soatExpiryDate) {
      setSoatFormError('Ingresa la fecha de vencimiento verificada en el RUNT o tu póliza.');
      return;
    }
    if (soatIssueDate && soatIssueDate > soatExpiryDate) {
      setSoatFormError('La fecha de expedición no puede ser posterior al vencimiento.');
      return;
    }

    const today = getTodayIsoDate();
    const cleanInsurer = soatInsurer.trim();
    const cleanPolicy = soatPolicyNumber.trim();
    const nextSoat = {
      status: 'verified' as const,
      policyNumber: cleanPolicy,
      insurer: cleanInsurer,
      issueDate: soatIssueDate || null,
      expiryDate: soatExpiryDate,
      lastConsultedAt: today,
      sourceLabel: 'Verificado manualmente desde RUNT / Póliza',
      documentId: soatDocId || vehicleInsurance.soat.documentId || null,
    };

    const historyEntry = {
      id: generateLocalId('hist'),
      kind: 'soat' as const,
      insurer: cleanInsurer || 'Aseguradora sin especificar',
      policyNumber: cleanPolicy || 'Sin número registrado',
      issueDate: soatIssueDate || null,
      expiryDate: soatExpiryDate,
      recordedAt: today,
      sourceLabel: 'Registro verificado RUNT / Póliza',
      documentId: nextSoat.documentId,
    };

    // Avoid duplicating exact same expiryDate + policyNumber in history
    const alreadyInHistory = vehicleInsurance.history.some(
      (h) =>
        h.kind === 'soat' &&
        h.expiryDate === historyEntry.expiryDate &&
        h.policyNumber === historyEntry.policyNumber
    );

    persistVehicleInsurance({
      ...vehicleInsurance,
      soat: nextSoat,
      history: alreadyInHistory
        ? vehicleInsurance.history
        : [historyEntry, ...vehicleInsurance.history].slice(0, 25),
    });

    onSyncVehicleSoat({
      expiryDate: soatExpiryDate,
      insurer: cleanInsurer,
    });
    setSoatFormOpen(false);
  };

  const handleToggleAlertEnabled = () => {
    persistVehicleInsurance({
      ...vehicleInsurance,
      alertConfig: {
        ...vehicleInsurance.alertConfig,
        enabled: !vehicleInsurance.alertConfig.enabled,
      },
    });
  };

  const handleToggleAlertDay = (day: number) => {
    const exists = vehicleInsurance.alertConfig.daysBefore.includes(day);
    const nextDays = exists
      ? vehicleInsurance.alertConfig.daysBefore.filter((d) => d !== day)
      : [...vehicleInsurance.alertConfig.daysBefore, day].sort((a, b) => b - a);
    if (nextDays.length === 0) return;
    persistVehicleInsurance({
      ...vehicleInsurance,
      alertConfig: {
        ...vehicleInsurance.alertConfig,
        daysBefore: nextDays,
      },
    });
  };

  const handleRequestQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuoteLoading(true);
    setCheckoutNotice(null);
    try {
      const resp = await fetch('/api/v1/insurance/soat/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plate: vehicle.plate,
          vehicleType: vehicle.profile.vehicle.type,
          displacementCc: quoteCc ? Number(quoteCc) : null,
          vehicleClass: quoteClass,
        }),
      });
      const json = (await resp.json()) as SoatQuoteApiResponse;
      setQuoteResult(json);
    } catch {
      setQuoteResult(null);
    } finally {
      setQuoteLoading(false);
    }
  };

  const handleAuthorizedCheckout = async (
    providerId: AuthorizedInsurerId,
    product: 'soat' | 'todo_riesgo' = 'soat'
  ) => {
    try {
      const resp = await fetch('/api/v1/insurance/orders/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plate: vehicle.plate,
          providerId,
          product,
        }),
      });
      const json = (await resp.json()) as CheckoutApiResponse;
      setCheckoutNotice({ providerId, response: json });
      setOrderRefInput('');
    } catch {
      // Ignore network hiccup
    }
  };

  const handleTrackExternalOrder = () => {
    if (!checkoutNotice || !checkoutNotice.response.providerName) return;
    const tracker = createManualOrderTracker({
      plate: vehicle.plate,
      product: 'soat',
      providerId: checkoutNotice.providerId,
      providerName: checkoutNotice.response.providerName,
      externalReference: orderRefInput,
    });
    persistVehicleInsurance({
      ...vehicleInsurance,
      orders: [tracker, ...vehicleInsurance.orders].slice(0, 20),
    });
    setOrderRefInput('');
  };

  const handleUpdateOrderStatus = (orderId: string, status: PurchaseOrderStatus) => {
    persistVehicleInsurance({
      ...vehicleInsurance,
      orders: vehicleInsurance.orders.map((o) =>
        o.id === orderId ? { ...o, status, updatedAt: getTodayIsoDate() } : o
      ),
    });
  };

  const handleDeleteOrder = (orderId: string) => {
    persistVehicleInsurance({
      ...vehicleInsurance,
      orders: vehicleInsurance.orders.filter((o) => o.id !== orderId),
    });
  };

  const handleAddTodoRiesgo = (e: React.FormEvent) => {
    e.preventDefault();
    setTrError(null);
    if (!trInsurer.trim() || !trExpiryDate) {
      setTrError('Indica la aseguradora y la fecha de vencimiento de tu póliza Todo Riesgo.');
      return;
    }
    const today = getTodayIsoDate();
    const policy: TodoRiesgoPolicyRecord = {
      id: generateLocalId('tr'),
      insurer: trInsurer.trim(),
      policyNumber: trPolicyNum.trim(),
      coverageType: trCoverage,
      issueDate: trIssueDate || null,
      expiryDate: trExpiryDate,
      alertDaysBefore: Math.max(1, Math.min(90, Number(trAlertDays) || 30)),
      deductibleNote: trDeductible.trim(),
      assistancePhone: trPhone.trim(),
      documentId: null,
    };

    const hist = {
      id: generateLocalId('hist'),
      kind: trCoverage === 'rc_extracontractual' ? ('rc_extracontractual' as const) : ('todo_riesgo' as const),
      insurer: policy.insurer,
      policyNumber: policy.policyNumber || 'Sin número registrado',
      issueDate: policy.issueDate,
      expiryDate: policy.expiryDate,
      recordedAt: today,
      sourceLabel: 'Póliza voluntaria registrada',
      documentId: null,
    };

    persistVehicleInsurance({
      ...vehicleInsurance,
      todoRiesgoPolicies: [policy, ...vehicleInsurance.todoRiesgoPolicies],
      history: [hist, ...vehicleInsurance.history].slice(0, 25),
    });
    setTrPolicyNum('');
    setTrIssueDate('');
    setTrExpiryDate('');
    setTrDeductible('');
    setTrPhone('');
    setTrFormOpen(false);
  };

  const handleDeleteTodoRiesgo = (id: string) => {
    persistVehicleInsurance({
      ...vehicleInsurance,
      todoRiesgoPolicies: vehicleInsurance.todoRiesgoPolicies.filter((p) => p.id !== id),
    });
  };

  const handleUploadVaultFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVaultBusy(true);
    setVaultFeedback(null);
    try {
      const res = await storeDocumentInVault({
        file,
        plate: vehicle.plate,
        kind: vaultDocKind,
        label: vaultLabel.trim() || file.name,
      });
      if (!res.ok) {
        setVaultFeedback({
          type: 'error',
          text: res.error || 'No se pudo validar el archivo seleccionado.',
        });
        return;
      }

      let finalMeta = res.meta;
      let syncedToPrivateCloud = false;
      if (firebaseUser) {
        try {
          const uploaded = await uploadPrivateFile({
            vehicleId: vehicle.id,
            plate: vehicle.plate,
            category: vaultDocKind,
            file,
            fileName: res.meta.fileName,
            fileId: res.meta.id,
            removeBackground: false,
          });
          if (uploaded) {
            syncedToPrivateCloud = true;
            finalMeta = {
              ...res.meta,
              fileName: uploaded.record.fileName,
              sizeBytes: uploaded.record.sizeBytes,
              sha256Hex: uploaded.record.sha256Hex,
            };
          }
        } catch {
          // Local vault copy remains available while offline
        }
      }

      const nextDocs = [finalMeta, ...vehicleInsurance.documentsMeta];
      const nextSoat =
        vaultDocKind === 'soat_pdf'
          ? { ...vehicleInsurance.soat, documentId: finalMeta.id }
          : vehicleInsurance.soat;

      persistVehicleInsurance({
        ...vehicleInsurance,
        soat: nextSoat,
        documentsMeta: nextDocs,
      });
      setVaultLabel('');
      setVaultFeedback({
        type: 'ok',
        text: syncedToPrivateCloud
          ? `Documento "${finalMeta.label}" guardado de forma privada en la nube con verificación SHA-256.`
          : `Documento "${finalMeta.label}" guardado en la bóveda local con verificación SHA-256.`,
      });
    } finally {
      setVaultBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadVaultDoc = async (docItem: StoredDocumentMeta) => {
    const res = await downloadDocumentFromVault(docItem.id, docItem.fileName);
    if (res.ok) return;

    // Cross-device private cloud recovery via authorized temporary link
    if (firebaseUser && cloudData?.filesManifest) {
      const manifestMatch = cloudData.filesManifest.find(
        (f) => f.id === docItem.id || (docItem.sha256Hex && f.sha256Hex === docItem.sha256Hex)
      );
      if (manifestMatch) {
        const tempUrl = await resolvePrivateFile({
          storagePath: manifestMatch.storagePath,
          storageBackend: manifestMatch.storageBackend,
          sha256Hex: manifestMatch.sha256Hex,
        });
        if (tempUrl) {
          const cloudRes = await downloadPrivateFileFromUrl(tempUrl, docItem.fileName);
          if (cloudRes.ok) return;
        }
      }
    }

    setVaultFeedback({
      type: 'error',
      text: res.error ?? 'No fue posible descargar el documento.',
    });
  };

  const handleDeleteVaultDoc = async (docItem: StoredDocumentMeta) => {
    await deleteDocumentFromVault(docItem.id);
    if (firebaseUser && cloudData?.filesManifest) {
      const manifestMatch = cloudData.filesManifest.find(
        (f) => f.id === docItem.id || (docItem.sha256Hex && f.sha256Hex === docItem.sha256Hex)
      );
      if (manifestMatch) {
        await deletePrivateFile({
          fileId: manifestMatch.id,
          storagePath: manifestMatch.storagePath,
          storageBackend: manifestMatch.storageBackend,
          sha256Hex: manifestMatch.sha256Hex,
        });
      }
    }
    persistVehicleInsurance({
      ...vehicleInsurance,
      soat:
        vehicleInsurance.soat.documentId === docItem.id
          ? { ...vehicleInsurance.soat, documentId: null }
          : vehicleInsurance.soat,
      documentsMeta: vehicleInsurance.documentsMeta.filter((d) => d.id !== docItem.id),
    });
    setVaultFeedback({ type: 'ok', text: `Documento "${docItem.label}" eliminado de la bóveda.` });
  };

  return (
    <div data-testid="soat-insurance-module" className="space-y-4">
      {/* Sub-navigation inside SOAT y Seguros */}
      <div
        role="tablist"
        aria-label="Secciones del módulo SOAT"
        className={`grid ${
          soatOnly ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
        } gap-1 p-1 rounded-2xl sm:rounded-full liquid-glass-chip`}
      >
        {(
          [
            { id: 'soat', label: soatOnly ? 'Mi SOAT' : 'SOAT y Consulta', icon: ShieldCheck },
            { id: 'cotizar', label: soatOnly ? 'Cotizar' : 'Cotizar y Comprar', icon: ShoppingBag },
            ...(!soatOnly
              ? ([{ id: 'todo_riesgo', label: 'Todo Riesgo', icon: Shield }] as const)
              : []),
            { id: 'boveda', label: soatOnly ? 'Pólizas' : 'Historial y Bóveda', icon: FileLock2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              data-testid={`soat-subtab-${tab.id}`}
              aria-selected={active}
              onClick={() => setSection(tab.id)}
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

      {/* Automatic Expiry Alerts Banner (SOAT + Todo Riesgo) */}
      {activeAlerts.length > 0 && (
        <section
          data-testid="insurance-active-alerts"
          aria-label="Alertas automáticas de seguros"
          className="space-y-2"
        >
          {activeAlerts.map((alert) => (
            <div
              key={alert.id}
              className={`rounded-2xl p-3.5 flex items-start gap-3 ${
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

      {/* SUB-TAB 1: SOAT Y CONSULTA */}
      {section === 'soat' && (
        <div className="space-y-4">
          {/* Consulta del SOAT mediante placa */}
          <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Consulta del SOAT por placa
                </h3>
              </div>
              <a
                href={RUNT_OFFICIAL_CONSULTATION_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 hover:underline"
              >
                Abrir RUNT oficial <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <form onSubmit={handleSoatLookup} className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1">
                <label htmlFor="soat-lookup-plate" className="sr-only">
                  Placa para consultar SOAT
                </label>
                <input
                  id="soat-lookup-plate"
                  data-testid="soat-lookup-plate-input"
                  type="text"
                  value={lookupPlate}
                  onChange={(e) =>
                    setLookupPlate(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                  }
                  placeholder="Ej. ABC123 o ABC12D"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-white/75 dark:bg-slate-900/60 border border-slate-900/12 dark:border-white/15 text-sm font-bold tracking-wider uppercase text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                data-testid="soat-lookup-submit-btn"
                disabled={lookupLoading}
                className="min-h-[42px] px-4 rounded-xl liquid-glass-blue text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                <Search className="w-3.5 h-3.5" />
                {lookupLoading ? 'Consultando...' : 'Consultar SOAT'}
              </button>
            </form>

            {lookupResult && (
              <div
                data-testid="soat-lookup-result"
                className="rounded-xl liquid-glass-tile p-3.5 space-y-2 border border-amber-500/25"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Info className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {lookupResult.status === 'integration_pending'
                        ? `Integración API RUNT pendiente (${lookupResult.formattedPlate})`
                        : lookupResult.status === 'invalid_plate'
                          ? 'Placa inválida'
                          : 'Servicio no disponible'}
                    </p>
                  </div>
                  <TrafficLightStatus
                    tone={lookupResult.status === 'invalid_plate' ? 'red' : 'yellow'}
                    label={
                      lookupResult.status === 'integration_pending'
                        ? 'API pendiente'
                        : 'Verificar en RUNT'
                    }
                    compact
                  />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {lookupResult.message}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={lookupResult.officialPortalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[36px] px-3 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    Consultar en RUNT <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setSoatFormOpen(true)}
                    className="min-h-[36px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    Registrar datos consultados
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* SOAT Current Policy & Validity Card */}
          <section
            data-testid="soat-validity-card"
            className="rounded-2xl liquid-glass-panel p-4 sm:p-5 space-y-4"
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
                    Seguro Obligatorio (SOAT)
                  </p>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-display">
                    {vehicleInsurance.soat.insurer || 'Aseguradora pendiente de consulta'}
                  </h3>
                </div>
              </div>

              <TrafficLightStatus
                tone={soatSummary.tone}
                label={soatSummary.statusLabel}
              />
            </div>

            {/* Key metrics grid */}
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl liquid-glass-tile p-3">
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                  Fecha de expedición
                </dt>
                <dd className="font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {soatSummary.issueDateFormatted}
                </dd>
              </div>
              <div className="rounded-xl liquid-glass-tile p-3">
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                  Fecha de vencimiento
                </dt>
                <dd className="font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {soatSummary.expiryDateFormatted}
                </dd>
              </div>
              <div className="rounded-xl liquid-glass-tile p-3">
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                  Días restantes
                </dt>
                <dd
                  data-testid="soat-days-remaining"
                  className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums"
                >
                  {soatSummary.daysRemaining === null
                    ? 'Pendiente'
                    : soatSummary.daysRemaining < 0
                      ? `Vencido (${Math.abs(soatSummary.daysRemaining)}d)`
                      : `${soatSummary.daysRemaining} días`}
                </dd>
              </div>
              <div className="rounded-xl liquid-glass-tile p-3">
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                  Número de póliza
                </dt>
                <dd className="font-bold text-slate-900 dark:text-white mt-1 truncate tabular-nums">
                  {vehicleInsurance.soat.policyNumber || 'Sin registrar'}
                </dd>
              </div>
            </dl>

            {/* 365-day progress bar */}
            {soatSummary.validityProgressPct !== null && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>Progreso de vigencia anual</span>
                  <span>{soatSummary.validityProgressPct}% transcurrido</span>
                </div>
                <div className="h-2 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      soatSummary.tone === 'red'
                        ? 'bg-rose-500'
                        : soatSummary.tone === 'yellow'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${soatSummary.validityProgressPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Action row: Register/Edit + Download Policy */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="soat-open-edit-form-btn"
                  onClick={() => setSoatFormOpen((v) => !v)}
                  className="min-h-[38px] px-3.5 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  {soatSummary.isPendingQuery
                    ? 'Registrar SOAT verificado'
                    : 'Actualizar datos SOAT'}
                </button>
                <button
                  type="button"
                  onClick={() => setSection('cotizar')}
                  className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  Cotizar / Renovar
                </button>
              </div>

              {linkedSoatDoc ? (
                <button
                  type="button"
                  data-testid="soat-download-policy-btn"
                  onClick={() => handleDownloadVaultDoc(linkedSoatDoc)}
                  className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar póliza ({formatFileSize(linkedSoatDoc.sizeBytes)})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSection('boveda')}
                  className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  Descarga no disponible · Adjuntar PDF
                </button>
              )}
            </div>

            {/* Inline form for verified SOAT registration */}
            {soatFormOpen && (
              <form
                data-testid="soat-record-form"
                onSubmit={handleSaveSoatRecord}
                className="rounded-2xl liquid-glass-tile p-4 space-y-3 border border-sky-500/25"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Registrar datos reales del SOAT (consultados en RUNT o tu póliza oficial)
                </p>
                {soatFormError && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {soatFormError}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="soat-insurer-select"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Aseguradora autorizada
                    </label>
                    <select
                      id="soat-insurer-select"
                      value={soatInsurer}
                      onChange={(e) => setSoatInsurer(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="">Selecciona aseguradora...</option>
                      {providers
                        .filter((p) => p.supportsSoat)
                        .map((p) => (
                          <option key={p.id} value={p.shortName}>
                            {p.shortName}
                          </option>
                        ))}
                      <option value="La Previsora Seguros">La Previsora Seguros</option>
                      <option value="Solidaria de Colombia">Aseguradora Solidaria</option>
                      <option value="Otra aseguradora autorizada">Otra aseguradora autorizada</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="soat-policy-number"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Número de póliza (opcional)
                    </label>
                    <input
                      id="soat-policy-number"
                      type="text"
                      value={soatPolicyNumber}
                      onChange={(e) => setSoatPolicyNumber(e.target.value.slice(0, 40))}
                      placeholder="Ej. 150245896321"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="soat-issue-date"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Fecha de expedición
                    </label>
                    <input
                      id="soat-issue-date"
                      type="date"
                      value={soatIssueDate}
                      onChange={(e) => setSoatIssueDate(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="soat-expiry-date"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Fecha de vencimiento *
                    </label>
                    <input
                      id="soat-expiry-date"
                      type="date"
                      required
                      value={soatExpiryDate}
                      onChange={(e) => setSoatExpiryDate(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {vehicleInsurance.documentsMeta.length > 0 && (
                  <div>
                    <label
                      htmlFor="soat-doc-link"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Vincular póliza guardada en bóveda
                    </label>
                    <select
                      id="soat-doc-link"
                      value={soatDocId}
                      onChange={(e) => setSoatDocId(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="">Sin documento vinculado</option>
                      {vehicleInsurance.documentsMeta.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label} ({d.fileName})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSoatFormOpen(false)}
                    className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    data-testid="soat-save-record-btn"
                    className="min-h-[38px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold"
                  >
                    Guardar SOAT y sincronizar
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Automatic Expiry Alerts Configuration */}
          <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Alertas automáticas de vencimiento
                </h3>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={vehicleInsurance.alertConfig.enabled}
                onClick={handleToggleAlertEnabled}
                className={`min-h-[34px] px-3 rounded-full text-xs font-semibold transition-colors ${
                  vehicleInsurance.alertConfig.enabled
                    ? 'liquid-glass-blue text-white'
                    : 'liquid-glass-chip text-slate-600 dark:text-slate-300'
                }`}
              >
                {vehicleInsurance.alertConfig.enabled ? 'Activas' : 'Pausadas'}
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Elige con cuántos días de anticipación quieres recibir alertas automáticas antes de
              que venza tu SOAT:
            </p>
            <div className="flex flex-wrap gap-2">
              {ALERT_DAY_OPTIONS.map((day) => {
                const selected = vehicleInsurance.alertConfig.daysBefore.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleToggleAlertDay(day)}
                    className={`min-h-[36px] px-3 rounded-full text-xs font-semibold transition-all ${
                      selected
                        ? 'liquid-glass-blue text-white'
                        : 'liquid-glass-chip text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {day === 1 ? '1 día antes' : `${day} días antes`}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 2: COTIZAR, COMPARAR OFERTAS Y SEGUIMIENTO DE COMPRAS */}
      {section === 'cotizar' && (
        <div className="space-y-4">
          <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                Cotización de SOAT y comparación de aseguradoras autorizadas
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Las tarifas máximas del SOAT en Colombia están reguladas por la Superintendencia
              Financiera. No Me Lavo no inventa precios ni simula transacciones: mientras se
              formalizan los convenios API comerciales, clasificamos tu categoría oficial y te
              conectamos directo con los canales oficiales de cada aseguradora.
            </p>

            <form
              onSubmit={handleRequestQuote}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end"
            >
              <div>
                <label
                  htmlFor="quote-cc-input"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Cilindraje (cc)
                </label>
                <input
                  id="quote-cc-input"
                  data-testid="soat-quote-cc-input"
                  type="number"
                  min={50}
                  max={8000}
                  value={quoteCc}
                  onChange={(e) => setQuoteCc(e.target.value)}
                  placeholder={vehicle.profile.vehicle.type === 'moto' ? 'Ej. 200' : 'Ej. 1600'}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                />
              </div>
              {vehicle.profile.vehicle.type === 'carro' ? (
                <div>
                  <label
                    htmlFor="quote-class-select"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Clase de vehículo
                  </label>
                  <select
                    id="quote-class-select"
                    value={quoteClass}
                    onChange={(e) =>
                      setQuoteClass(
                        e.target.value === 'campero_camioneta' ? 'campero_camioneta' : 'particular'
                      )
                    }
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="particular">Automóvil familiar</option>
                    <option value="campero_camioneta">Campero / Camioneta</option>
                  </select>
                </div>
              ) : (
                <div className="rounded-xl liquid-glass-tile px-3 py-2 text-xs">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                    Clasificación preliminar
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {classifySoatCategoryClient('moto', quoteCc ? Number(quoteCc) : null)}
                  </span>
                </div>
              )}

              <button
                type="submit"
                data-testid="soat-request-quote-btn"
                disabled={quoteLoading}
                className="min-h-[40px] px-4 rounded-xl liquid-glass-blue text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60"
              >
                {quoteLoading ? 'Consultando ofertas...' : 'Cotizar SOAT'}
              </button>
            </form>

            {quoteResult && (
              <div data-testid="soat-quote-results" className="space-y-3 pt-2">
                <div className="rounded-xl liquid-glass-tile p-3 space-y-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Categoría tarifaria: {quoteResult.tariffCategory.categoryLabel}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    {quoteResult.tariffCategory.tariffNote}
                  </p>
                </div>

                {/* Comparison cards for regulated Colombian insurers */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {quoteResult.offers.map((offer) => (
                    <article
                      key={offer.providerId}
                      data-testid={`soat-offer-${offer.providerId}`}
                      className="rounded-2xl liquid-glass-tile p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                              {offer.shortName}
                            </h4>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              {offer.regulatedBy}
                            </p>
                          </div>
                          <TrafficLightStatus
                            tone="yellow"
                            label="Convenio API pendiente"
                            compact
                          />
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                          {offer.note}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                        <a
                          href={offer.officialSoatUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 hover:underline"
                        >
                          Portal oficial <ExternalLink className="w-3 h-3" />
                        </a>
                        <button
                          type="button"
                          data-testid={`soat-buy-${offer.providerId}`}
                          onClick={() => handleAuthorizedCheckout(offer.providerId, 'soat')}
                          className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-900 dark:text-white"
                        >
                          Comprar / Renovar
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            )}

            {/* Honest checkout notice (never simulates transactions) */}
            {checkoutNotice && (
              <div
                data-testid="soat-checkout-notice"
                className="rounded-2xl liquid-glass-tile p-4 space-y-3 border border-amber-500/30"
              >
                <div className="flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Compra directa pendiente de convenio comercial ({checkoutNotice.response.providerName})
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {checkoutNotice.response.message}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                  {checkoutNotice.response.officialCheckoutUrl && (
                    <a
                      href={checkoutNotice.response.officialCheckoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3.5 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      Ir a {checkoutNotice.response.providerName} <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <input
                    type="text"
                    value={orderRefInput}
                    onChange={(e) => setOrderRefInput(e.target.value.slice(0, 40))}
                    placeholder="Ref. opcional del portal (ej. PSE-8841)"
                    className="flex-1 min-h-[38px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    data-testid="soat-track-order-btn"
                    onClick={handleTrackExternalOrder}
                    className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap"
                  >
                    Registrar seguimiento
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Seguimiento del estado de compras */}
          <section
            data-testid="soat-orders-tracker"
            className="rounded-2xl liquid-glass-panel p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Seguimiento del estado de compras
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                {vehicleInsurance.orders.length}{' '}
                {vehicleInsurance.orders.length === 1 ? 'trámite' : 'trámites'}
              </span>
            </div>

            {vehicleInsurance.orders.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                No tienes trámites de compra en curso para esta placa. Cuando inicies una compra en
                el portal oficial de una aseguradora autorizada, puedes registrar su seguimiento aquí.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {vehicleInsurance.orders.map((order) => {
                  const statusMeta = getPurchaseStatusMeta(order.status);
                  return (
                    <li
                      key={order.id}
                      className="rounded-xl liquid-glass-tile p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {order.product === 'soat' ? 'SOAT' : 'Todo Riesgo'} · {order.providerName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Iniciado {formatShortDisplayDate(order.createdAt)}
                            {order.externalReference ? ` · Ref. ${order.externalReference}` : ''}
                          </p>
                        </div>
                        <TrafficLightStatus
                          tone={statusMeta.tone}
                          label={statusMeta.label}
                          compact
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <select
                          aria-label={`Estado del trámite con ${order.providerName}`}
                          value={order.status}
                          onChange={(e) =>
                            handleUpdateOrderStatus(
                              order.id,
                              e.target.value as PurchaseOrderStatus
                            )
                          }
                          className="min-h-[34px] px-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                        >
                          <option value="redirected_to_provider">Redirigido a portal oficial</option>
                          <option value="pending_provider_validation">Pago en validación RUNT</option>
                          <option value="policy_verified">Póliza emitida y verificada</option>
                          <option value="cancelled">Cancelada / No completada</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleDeleteOrder(order.id)}
                          aria-label={`Eliminar trámite ${order.providerName}`}
                          className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 3: RECORDATORIOS DE SEGUROS TODO RIESGO */}
      {section === 'todo_riesgo' && (
        <section
          data-testid="soat-todo-riesgo-section"
          className="rounded-2xl liquid-glass-panel p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                Seguros Todo Riesgo y pólizas voluntarias
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Registra tus pólizas voluntarias para recibir recordatorios de renovación y tener a
                mano la línea de asistencia.
              </p>
            </div>
            <button
              type="button"
              data-testid="todo-riesgo-add-btn"
              onClick={() => setTrFormOpen((v) => !v)}
              className="min-h-[38px] px-3.5 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" /> Agregar póliza
            </button>
          </div>

          {trFormOpen && (
            <form
              data-testid="todo-riesgo-form"
              onSubmit={handleAddTodoRiesgo}
              className="rounded-2xl liquid-glass-tile p-4 space-y-3 border border-sky-500/25"
            >
              {trError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{trError}</p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tr-insurer" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Aseguradora *
                  </label>
                  <select
                    id="tr-insurer"
                    value={trInsurer}
                    onChange={(e) => setTrInsurer(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  >
                    {providers.map((p) => (
                      <option key={p.id} value={p.shortName}>
                        {p.shortName}
                      </option>
                    ))}
                    <option value="HDI Seguros">HDI Seguros</option>
                    <option value="Mapfre Colombia">Mapfre Colombia</option>
                    <option value="SBS Seguros">SBS Seguros</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tr-coverage" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Tipo de cobertura
                  </label>
                  <select
                    id="tr-coverage"
                    value={trCoverage}
                    onChange={(e) =>
                      setTrCoverage(e.target.value as TodoRiesgoPolicyRecord['coverageType'])
                    }
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="todo_riesgo">Todo Riesgo</option>
                    <option value="perdida_total">Pérdida Total (hurto/daños)</option>
                    <option value="rc_extracontractual">Responsabilidad Civil Extracontractual</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tr-policy-num" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Número de póliza
                  </label>
                  <input
                    id="tr-policy-num"
                    type="text"
                    value={trPolicyNum}
                    onChange={(e) => setTrPolicyNum(e.target.value.slice(0, 40))}
                    placeholder="Ej. TR-900241"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="tr-expiry" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Fecha de vencimiento *
                  </label>
                  <input
                    id="tr-expiry"
                    type="date"
                    required
                    value={trExpiryDate}
                    onChange={(e) => setTrExpiryDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="tr-alert-days" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Recordar con días de anticipación
                  </label>
                  <input
                    id="tr-alert-days"
                    type="number"
                    min={1}
                    max={90}
                    value={trAlertDays}
                    onChange={(e) => setTrAlertDays(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="tr-phone" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Línea de asistencia (ej. #888)
                  </label>
                  <input
                    id="tr-phone"
                    type="text"
                    value={trPhone}
                    onChange={(e) => setTrPhone(e.target.value.slice(0, 24))}
                    placeholder="Ej. #888 o #322"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTrFormOpen(false)}
                  className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="todo-riesgo-save-btn"
                  className="min-h-[38px] px-4 rounded-full liquid-glass-blue text-white text-xs font-semibold"
                >
                  Guardar recordatorio
                </button>
              </div>
            </form>
          )}

          {vehicleInsurance.todoRiesgoPolicies.length === 0 ? (
            <div className="rounded-xl liquid-glass-tile p-4 text-xs text-slate-600 dark:text-slate-300">
              Aún no has registrado una póliza Todo Riesgo o de Responsabilidad Civil para{' '}
              <strong>{vehicle.plate}</strong>.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {vehicleInsurance.todoRiesgoPolicies.map((pol) => {
                const polAlert = activeAlerts.find((a) => a.id === `alert-tr-${pol.id}`);
                const tone = polAlert ? polAlert.tone : 'green';
                return (
                  <li
                    key={pol.id}
                    className="rounded-xl liquid-glass-tile p-3.5 flex flex-wrap items-start justify-between gap-2.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {pol.insurer} ·{' '}
                        {pol.coverageType === 'todo_riesgo'
                          ? 'Todo Riesgo'
                          : pol.coverageType === 'perdida_total'
                            ? 'Pérdida Total'
                            : 'RC Extracontractual'}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                        Vence {formatShortDisplayDate(pol.expiryDate)} · Alerta {pol.alertDaysBefore}{' '}
                        días antes
                        {pol.policyNumber ? ` · Póliza ${pol.policyNumber}` : ''}
                        {pol.assistancePhone ? ` · Asistencia ${pol.assistancePhone}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <TrafficLightStatus
                        tone={tone}
                        label={polAlert ? (tone === 'red' ? 'Vencida' : 'Próxima a vencer') : 'Vigente'}
                        compact
                      />
                      <button
                        type="button"
                        onClick={() => handleDeleteTodoRiesgo(pol.id)}
                        aria-label={`Eliminar póliza ${pol.insurer}`}
                        className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* SUB-TAB 4: HISTORIAL DE SEGUROS Y BÓVEDA DOCUMENTAL SEGURA */}
      {section === 'boveda' && (
        <div className="space-y-4">
          {/* Bóveda documental segura en IndexedDB */}
          <section
            data-testid="insurance-document-vault"
            className="rounded-2xl liquid-glass-panel p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <FileLock2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                Bóveda segura de documentos vehiculares
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Guarda localmente tus pólizas reales (PDF, JPG, PNG o WebP, máximo 5 MB) con
              verificación de firma binaria y huella SHA-256 para descargarlas sin conexión.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
              <div>
                <label htmlFor="vault-kind" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Tipo de documento
                </label>
                <select
                  id="vault-kind"
                  value={vaultDocKind}
                  onChange={(e) => setVaultDocKind(e.target.value as StoredDocumentMeta['kind'])}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                >
                  <option value="soat_pdf">Póliza SOAT (PDF/Imagen)</option>
                  <option value="todo_riesgo_pdf">Póliza Todo Riesgo</option>
                  <option value="tarjeta_propiedad">Tarjeta de propiedad</option>
                  <option value="otro">Otro soporte</option>
                </select>
              </div>
              <div>
                <label htmlFor="vault-label" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Etiqueta descriptiva
                </label>
                <input
                  id="vault-label"
                  type="text"
                  value={vaultLabel}
                  onChange={(e) => setVaultLabel(e.target.value.slice(0, 60))}
                  placeholder="Ej. SOAT 2026-2027"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-900/12 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  data-testid="vault-file-input"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={handleUploadVaultFile}
                  className="sr-only"
                  id="vault-file-upload"
                />
                <label
                  htmlFor="vault-file-upload"
                  className="w-full min-h-[40px] px-4 rounded-xl liquid-glass-blue text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  {vaultBusy ? 'Validando...' : 'Adjuntar documento'}
                </label>
              </div>
            </div>

            {vaultFeedback && (
              <div
                data-testid="vault-feedback"
                className={`rounded-xl p-2.5 text-xs font-semibold flex items-center gap-2 ${
                  vaultFeedback.type === 'ok'
                    ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-500/15 text-rose-800 dark:text-rose-200'
                }`}
              >
                {vaultFeedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>{vaultFeedback.text}</span>
              </div>
            )}

            {vehicleInsurance.documentsMeta.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bóveda vacía para esta placa. Adjunta tu póliza oficial en PDF para habilitar su
                descarga rápida.
              </p>
            ) : (
              <ul className="space-y-2">
                {vehicleInsurance.documentsMeta.map((doc) => (
                  <li
                    key={doc.id}
                    className="rounded-xl liquid-glass-tile p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {doc.label}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {doc.fileName} · {formatFileSize(doc.sizeBytes)} · SHA-256{' '}
                        {doc.sha256Hex.slice(0, 12)}…
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDownloadVaultDoc(doc)}
                        className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> Descargar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteVaultDoc(doc)}
                        aria-label={`Eliminar documento ${doc.label}`}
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

          {/* Historial de seguros */}
          <section
            data-testid="insurance-history-section"
            className="rounded-2xl liquid-glass-panel p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Historial de seguros ({vehicleInsurance.history.length})
                </h3>
              </div>
            </div>

            {vehicleInsurance.history.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Aquí aparecerá automáticamente cada SOAT o póliza Todo Riesgo que registres o
                renueves.
              </p>
            ) : (
              <ul className="divide-y divide-slate-900/8 dark:divide-white/10">
                {vehicleInsurance.history.map((item) => {
                  const linkedDoc = item.documentId
                    ? vehicleInsurance.documentsMeta.find((d) => d.id === item.documentId)
                    : null;
                  return (
                    <li
                      key={item.id}
                      className="py-2.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {item.kind === 'soat'
                            ? 'SOAT'
                            : item.kind === 'todo_riesgo'
                              ? 'Todo Riesgo'
                              : 'RC Extracontractual'}{' '}
                          · {item.insurer}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          Póliza {item.policyNumber} · Vigencia{' '}
                          {item.issueDate ? formatShortDisplayDate(item.issueDate) : '—'} a{' '}
                          {item.expiryDate ? formatShortDisplayDate(item.expiryDate) : '—'}
                        </p>
                      </div>
                      {linkedDoc && (
                        <button
                          type="button"
                          onClick={() => handleDownloadVaultDoc(linkedDoc)}
                          className="min-h-[32px] px-2.5 rounded-full liquid-glass-chip text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" /> PDF
                        </button>
                      )}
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
