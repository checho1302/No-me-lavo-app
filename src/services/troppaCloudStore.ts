import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  getVehicleUpdatedAtMs,
  isOfflineOrTransientNetworkError,
  parseSyncTimestampMs,
} from '../utils/crossDeviceSyncLogic';
import type {
  DetailedFineItem,
  FinesStoreState,
  VehicleFinesModuleState,
} from '../utils/finesLogic';
import {
  deduplicateGarageVehiclesByPlate,
  type VirtualGarageState,
} from '../utils/garageLogic';
import type {
  InsurancePurchaseOrder,
  InsuranceStoreState,
  StoredDocumentMeta,
  TodoRiesgoPolicyRecord,
  VehicleInsuranceState,
} from '../utils/insuranceLogic';
import type {
  RtmInspectionHistoryEntry,
  RtmPeritajeStoreState,
  TrackedAppointmentOrService,
  VehicleRtmPeritajeState,
} from '../utils/rtmPeritajeLogic';
import type { DriverExtraDocs } from '../utils/troppiAssistantLogic';
import type {
  PlacApiFullBundle,
  VerifikOwnershipHistoryBlock,
} from '../utils/placapiFullTypes';
import type { UnifiedVehicleIntelligence } from '../utils/vehicleIntelligenceTypes';
import {
  LEY_1581_CONSENT_VERSION,
  maskPlateForAudit,
} from '../utils/vehicleLookupLogic';
import {
  buildFirestoreVehiclePayload,
  buildSanitizedVehicleIntelligencePayload,
  canPersistTroppiConversation,
  computeRetentionExpiryIso,
  DEFAULT_USER_PRIVACY_SETTINGS,
  isRecordExpired,
  mapDocumentMetaToPdfReport,
  mapInsuranceOrderToPurchasePayment,
  mapOnePayTransactionToPurchasePayment,
  PROVIDER_RETENTION_POLICIES,
  reconstructGarageFromCloudDocs,
  sanitizeDriverDocs,
  sanitizeFirestoreDocId,
  sanitizeLegalBookmarkPayload,
  sanitizeLegalProcedureDocPayload,
  sanitizePlateForCloud,
  sanitizePrivacySettings,
  sanitizeTroppiTurns,
  sanitizeVerifikOwnershipTimelineForCloud,
  type PersistedPdfReport,
  type PersistedPurchasePayment,
  type PersistedTroppiConversation,
  type PersistedTroppiTurn,
  type PersistedVehicleHistory,
  type PersistedVehicleIntelligence,
  type PersistedVehicleNotification,
  type UserPrivacySettings,
} from '../utils/cloudPersistenceLogic';
import type { StoredFileManifestRecord } from '../utils/mediaStorageLogic';
import type { UserPreferences } from '../types/weather';
import { sanitizeUserPreferences } from '../utils/userAccountLogic';
import {
  reconstructPremiumHistoryFromCloudDoc,
  sanitizePremiumVehicleHistoryForCloud,
  type PremiumVehicleHistoryReport,
} from '../utils/premiumVehicleHistoryLogic';
import {
  isCacheRecordExpired,
  sanitizeProviderQueryCacheRecordForCloud,
  type ProviderQueryCacheRecord,
  type VehicleDataDomain,
} from '../utils/providerQueryCacheLogic';
import type { OnePayTransactionRecord } from '../utils/onePayTypes';
import type {
  LegalDraftDocumentType,
  UserLegalBookmark,
  UserLegalProcedureDoc,
} from '../utils/troppiLegalTypes';

export interface TroppaCloudSnapshot {
  uid: string;
  garageState: VirtualGarageState;
  driverDocs: DriverExtraDocs;
  privacySettings: UserPrivacySettings;
  finesStore: FinesStoreState;
  insuranceStore: InsuranceStoreState;
  rtmStore: RtmPeritajeStoreState;
  purchases: PersistedPurchasePayment[];
  vehicleHistories: PersistedVehicleHistory[];
  vehicleIntelligence?: PersistedVehicleIntelligence[];
  premiumHistories?: PremiumVehicleHistoryReport[];
  providerQueryCache?: ProviderQueryCacheRecord[];
  pdfReports: PersistedPdfReport[];
  notifications: PersistedVehicleNotification[];
  troppiConversations: PersistedTroppiConversation[];
  legalBookmarks?: UserLegalBookmark[];
  legalDocuments?: UserLegalProcedureDoc[];
  filesManifest: StoredFileManifestRecord[];
  loadedAt: string;
}

async function listOwnerSubcollection(
  uid: string,
  subcollection: string,
  maxDocs = 80
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const path = `users/${uid}/${subcollection}`;
  try {
    const q = query(
      collection(db, 'users', uid, subcollection),
      where('ownerId', '==', uid),
      limit(maxDocs)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      data: d.data() as Record<string, unknown>,
    }));
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      // Non-fatal fallback per subcollection
    }
    return [];
  }
}

async function pruneExpiredDocuments(
  uid: string,
  subcollection: string,
  expiredIds: string[]
): Promise<void> {
  for (const id of expiredIds.slice(0, 15)) {
    const path = `users/${uid}/${subcollection}/${id}`;
    try {
      await deleteDoc(doc(db, 'users', uid, subcollection, id));
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, path);
      } catch {
        // Best-effort retention cleanup
      }
    }
  }
}

function timestampToIso(val: unknown): string {
  if (typeof val === 'string' && val) return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: unknown }).toDate === 'function') {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  return new Date().toISOString();
}

/**
 * Automatically recovers ALL cloud data for the authenticated Google user UID on sign-in,
 * enforcing provider data-retention expiry windows and Troppi privacy settings.
 */
export async function loadFullUserCloudData(params: {
  uid: string;
  activeVehicleId?: string | null;
  driverDocs?: DriverExtraDocs;
  privacySettings?: UserPrivacySettings;
}): Promise<TroppaCloudSnapshot> {
  const { uid } = params;
  const privacySettings = sanitizePrivacySettings(
    params.privacySettings,
    DEFAULT_USER_PRIVACY_SETTINGS
  );
  const driverDocs = sanitizeDriverDocs(params.driverDocs);

  const [
    vehicleDocs,
    fineDocs,
    policyDocs,
    maintenanceDocs,
    purchaseDocs,
    historyDocs,
    intelligenceDocs,
    premiumHistoryDocs,
    pdfDocs,
    notificationDocs,
    troppiDocs,
    legalBookmarkDocs,
    legalDocumentDocs,
    fileDocs,
    queryCacheDocs,
  ] = await Promise.all([
    listOwnerSubcollection(uid, 'vehicles', 30),
    listOwnerSubcollection(uid, 'fines', 80),
    listOwnerSubcollection(uid, 'insurancePolicies', 80),
    listOwnerSubcollection(uid, 'maintenances', 100),
    listOwnerSubcollection(uid, 'purchases', 80),
    listOwnerSubcollection(uid, 'vehicleHistories', 40),
    listOwnerSubcollection(uid, 'vehicleIntelligence', 30),
    listOwnerSubcollection(uid, 'premiumHistories', 30),
    listOwnerSubcollection(uid, 'pdfReports', 80),
    listOwnerSubcollection(uid, 'notifications', 60),
    privacySettings.saveTroppiConversations
      ? listOwnerSubcollection(uid, 'troppiConversations', 20)
      : Promise.resolve([]),
    listOwnerSubcollection(uid, 'legalBookmarks', 50),
    listOwnerSubcollection(uid, 'legalDocuments', 50),
    listOwnerSubcollection(uid, 'files', 100),
    listOwnerSubcollection(uid, 'providerQueryCache', 80),
  ]);

  const nowMs = Date.now();

  // 1. Reconstruct FinesStoreState
  const finesByPlate: Record<string, DetailedFineItem[]> = {};
  const finesStoreByPlate: Record<string, VehicleFinesModuleState> = {};

  for (const { id, data } of fineDocs) {
    const plate = sanitizePlateForCloud(data.plate);
    if (!plate) continue;
    const fine: DetailedFineItem = {
      id,
      kind: (data.kind as DetailedFineItem['kind']) || 'comparendo',
      comparendoNumber: String(data.comparendoNumber ?? ''),
      infractionCode: String(data.infractionCode ?? ''),
      infractionDate: String(data.infractionDate ?? ''),
      notificationDate: typeof data.notificationDate === 'string' && data.notificationDate ? data.notificationDate : null,
      cityCode: (String(data.cityCode || 'bogota') as DetailedFineItem['cityCode']),
      location: String(data.location ?? ''),
      description: String(data.description ?? ''),
      authorityName: String(data.authorityName ?? ''),
      originalAmountCop: Number(data.originalAmountCop ?? 0),
      pendingAmountCop: Number(data.pendingAmountCop ?? 0),
      status: (data.status as DetailedFineItem['status']) || 'pendiente',
      paymentDeadline: typeof data.paymentDeadline === 'string' && data.paymentDeadline ? data.paymentDeadline : null,
      officialSourceLabel: String(data.officialSourceLabel ?? 'SIMIT Oficial'),
      paymentReference: typeof data.paymentReference === 'string' ? data.paymentReference : undefined,
      notes: typeof data.notes === 'string' ? data.notes : undefined,
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    };
    if (!finesByPlate[plate]) finesByPlate[plate] = [];
    finesByPlate[plate].push(fine);
  }

  for (const [plate, items] of Object.entries(finesByPlate)) {
    finesStoreByPlate[plate] = {
      plate,
      consultationStatus: items.length > 0 ? 'verified' : 'pending',
      lastConsultedAt: items[0]?.updatedAt?.slice(0, 10) ?? null,
      lastConsultedSource: items[0]?.officialSourceLabel || 'SIMIT Oficial',
      alertConfig: { enabled: true, checkIntervalDays: 15, discountAlertDaysBefore: 5 },
      items,
      courseAppointments: [],
    };
  }

  // 2. Reconstruct Maintenances & RTM Store
  const maintenancesByPlate: Record<
    string,
    Array<{
      id: string;
      entryKind: string;
      title: string;
      category: string;
      date: string;
      km: number;
      costCop: number;
      providerName: string;
      status: string;
      confirmationCode: string;
      notes?: string;
    }>
  > = {};

  const rtmByPlate: Record<string, VehicleRtmPeritajeState> = {};

  for (const { id, data } of maintenanceDocs) {
    const plate = sanitizePlateForCloud(data.plate);
    if (!plate) continue;
    const item = {
      id,
      entryKind: String(data.entryKind ?? 'maintenance'),
      title: String(data.title ?? ''),
      category: String(data.category ?? 'general'),
      date: String(data.date ?? ''),
      km: Number(data.km ?? 0),
      costCop: Number(data.costCop ?? 0),
      providerName: String(data.providerName ?? ''),
      status: String(data.status ?? ''),
      confirmationCode: String(data.confirmationCode ?? ''),
      notes: typeof data.notes === 'string' ? data.notes : undefined,
    };
    if (!maintenancesByPlate[plate]) maintenancesByPlate[plate] = [];
    maintenancesByPlate[plate].push(item);

    if (item.entryKind === 'rtm_inspection' || item.entryKind === 'appointment') {
      if (!rtmByPlate[plate]) {
        rtmByPlate[plate] = {
          plate,
          rtm: {
            status: 'pending_query',
            certificateNumber: '',
            cdaName: '',
            issueDate: null,
            expiryDate: null,
            lastConsultedAt: null,
            sourceLabel: 'RUNT Oficial',
            documentId: null,
          },
          alertConfig: { enabled: true, daysBefore: [30, 15, 7, 1] },
          appointments: [],
          inspectionHistory: [],
          certificatesMeta: [],
        };
      }
      if (item.entryKind === 'rtm_inspection') {
        const entry: RtmInspectionHistoryEntry = {
          id,
          inspectionDate: item.date.slice(0, 10),
          expiryDate: null,
          cdaName: item.providerName,
          certificateNumber: item.confirmationCode,
          result:
            item.status === 'rechazada' || item.status === 'condicionada'
              ? item.status
              : 'aprobada',
          documentId: null,
          notes: item.notes,
        };
        rtmByPlate[plate].inspectionHistory.push(entry);
      } else {
        const appt: TrackedAppointmentOrService = {
          id,
          kind: item.category === 'peritaje' ? 'peritaje' : 'rtm_cda',
          plate,
          providerId: sanitizeFirestoreDocId(item.providerName, 'prov'),
          providerName: item.providerName || item.title,
          cityCode: 'bogota',
          vehicleClass: 'carro',
          scheduledDate: item.date.slice(0, 10),
          scheduledTime: '09:00',
          status: (item.status as TrackedAppointmentOrService['status']) || 'por_confirmar_en_centro',
          confirmationCode: item.confirmationCode,
          confirmedAt: null,
          cancelledAt: null,
          notes: item.notes ?? '',
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
        rtmByPlate[plate].appointments.push(appt);
      }
    }
  }

  // (GarageState is reconstructed after vehicleHistories & filesManifest below so lookup history and side images hydrate with zero API calls)

  // 4. Reconstruct Purchases & Payments (includes One Pay receipts & linked reports across devices)
  const purchases: PersistedPurchasePayment[] = purchaseDocs.map(({ id, data }) => ({
    id,
    ownerId: uid,
    vehicleId: String(data.vehicleId ?? ''),
    plate: sanitizePlateForCloud(data.plate),
    product: (data.product as PersistedPurchasePayment['product']) || 'otro',
    providerId: String(data.providerId ?? ''),
    providerName: String(data.providerName ?? ''),
    status: (data.status as PersistedPurchasePayment['status']) || 'pending_provider_validation',
    channel: (data.channel as PersistedPurchasePayment['channel']) || 'external_official_portal',
    amountCop: Number(data.amountCop ?? 0),
    currency: data.currency === 'USD' ? 'USD' : 'COP',
    externalReference: String(data.externalReference ?? ''),
    notes: String(data.notes ?? ''),
    ...(typeof data.transactionId === 'string' && data.transactionId
      ? { transactionId: data.transactionId }
      : {}),
    ...(data.gateway === 'onepay' ? { gateway: 'onepay' as const } : {}),
    ...(data.gatewayEnvironment === 'sandbox' || data.gatewayEnvironment === 'production'
      ? { gatewayEnvironment: data.gatewayEnvironment }
      : {}),
    ...(typeof data.onepayPaymentId === 'string' && data.onepayPaymentId
      ? { onepayPaymentId: data.onepayPaymentId }
      : {}),
    ...(typeof data.onepayChargeId === 'string' && data.onepayChargeId
      ? { onepayChargeId: data.onepayChargeId }
      : {}),
    ...(typeof data.paymentMethod === 'string' && data.paymentMethod
      ? { paymentMethod: data.paymentMethod }
      : {}),
    ...(typeof data.paymentLink === 'string' && data.paymentLink
      ? { paymentLink: data.paymentLink }
      : {}),
    ...(typeof data.receiptNumber === 'string' && data.receiptNumber
      ? { receiptNumber: data.receiptNumber }
      : {}),
    ...(typeof data.reportId === 'string' && data.reportId ? { reportId: data.reportId } : {}),
    ...(typeof data.reportNumber === 'string' && data.reportNumber
      ? { reportNumber: data.reportNumber }
      : {}),
    ...(data.refundStatus === 'none' ||
    data.refundStatus === 'requested' ||
    data.refundStatus === 'completed' ||
    data.refundStatus === 'unsupported'
      ? { refundStatus: data.refundStatus }
      : {}),
    ...(typeof data.refundReason === 'string' && data.refundReason
      ? { refundReason: data.refundReason }
      : {}),
    ...(typeof data.reconciledAt === 'string' && data.reconciledAt
      ? { reconciledAt: data.reconciledAt }
      : {}),
    ...(typeof data.paidAt === 'string' && data.paidAt ? { paidAt: data.paidAt } : {}),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  }));

  // 5. Reconstruct PDF Reports (enforcing provider retention expiry)
  const expiredPdfIds: string[] = [];
  const pdfReports: PersistedPdfReport[] = [];
  for (const { id, data } of pdfDocs) {
    if (isRecordExpired(data.expiresAt, nowMs)) {
      expiredPdfIds.push(id);
      continue;
    }
    pdfReports.push({
      id,
      ownerId: uid,
      vehicleId: String(data.vehicleId ?? ''),
      plate: sanitizePlateForCloud(data.plate),
      kind: (data.kind as PersistedPdfReport['kind']) || 'otro',
      label: String(data.label ?? ''),
      fileName: String(data.fileName ?? ''),
      mimeType: (data.mimeType as PersistedPdfReport['mimeType']) || 'application/pdf',
      sizeBytes: Number(data.sizeBytes ?? 0),
      sha256Hex: String(data.sha256Hex ?? ''),
      storagePath: typeof data.storagePath === 'string' ? data.storagePath : undefined,
      storageBackend:
        data.storageBackend === 'firebase_storage' || data.storageBackend === 'server_private_vault'
          ? data.storageBackend
          : undefined,
      storageScope: (data.storageScope as PersistedPdfReport['storageScope']) || 'cloud_metadata_and_local_vault',
      sourceProvider: String(data.sourceProvider ?? 'user_upload'),
      reportNumber: typeof data.reportNumber === 'string' ? data.reportNumber : undefined,
      verificationCode: typeof data.verificationCode === 'string' ? data.verificationCode : undefined,
      reportStatus:
        data.reportStatus === 'pending' ||
        data.reportStatus === 'processing' ||
        data.reportStatus === 'completed' ||
        data.reportStatus === 'partial' ||
        data.reportStatus === 'failed'
          ? data.reportStatus
          : undefined,
      fileExists: typeof data.fileExists === 'boolean' ? data.fileExists : undefined,
      savedToMyDocuments: typeof data.savedToMyDocuments === 'boolean' ? data.savedToMyDocuments : undefined,
      vehicleLabel: typeof data.vehicleLabel === 'string' ? data.vehicleLabel : undefined,
      consultedAt: typeof data.consultedAt === 'string' ? data.consultedAt : undefined,
      sideImageStoragePath:
        typeof data.sideImageStoragePath === 'string' ? data.sideImageStoragePath : undefined,
      expiresAt: String(data.expiresAt ?? ''),
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    });
  }
  if (expiredPdfIds.length > 0) {
    void pruneExpiredDocuments(uid, 'pdfReports', expiredPdfIds);
  }

  // 6. Reconstruct InsuranceStoreState (SOAT + Todo Riesgo + Orders + PDFs)
  const insuranceByPlate: Record<string, VehicleInsuranceState> = {};
  const ensureInsPlate = (plate: string): VehicleInsuranceState => {
    if (!insuranceByPlate[plate]) {
      insuranceByPlate[plate] = {
        plate,
        soat: {
          status: 'pending_query',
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
    }
    return insuranceByPlate[plate];
  };

  for (const { id, data } of policyDocs) {
    const plate = sanitizePlateForCloud(data.plate);
    if (!plate) continue;
    const state = ensureInsPlate(plate);
    const kind = data.kind as 'soat' | 'todo_riesgo' | 'rc_extracontractual';
    const status = String(data.status ?? 'verified');

    if (kind === 'soat' && status !== 'historical') {
      state.soat = {
        status: status === 'verified' || status === 'active' ? 'verified' : 'pending_query',
        policyNumber: String(data.policyNumber ?? ''),
        insurer: String(data.insurer ?? ''),
        issueDate: typeof data.issueDate === 'string' && data.issueDate ? data.issueDate : null,
        expiryDate: typeof data.expiryDate === 'string' && data.expiryDate ? data.expiryDate : null,
        lastConsultedAt: timestampToIso(data.updatedAt).slice(0, 10),
        sourceLabel: String(data.sourceLabel ?? 'RUNT Oficial'),
        documentId: typeof data.documentId === 'string' && data.documentId ? data.documentId : null,
      };
    } else if (kind === 'todo_riesgo' && status !== 'historical') {
      const tr: TodoRiesgoPolicyRecord = {
        id,
        insurer: String(data.insurer ?? ''),
        policyNumber: String(data.policyNumber ?? ''),
        coverageType: (data.coverageType as TodoRiesgoPolicyRecord['coverageType']) || 'todo_riesgo',
        issueDate: typeof data.issueDate === 'string' && data.issueDate ? data.issueDate : null,
        expiryDate: typeof data.expiryDate === 'string' && data.expiryDate ? data.expiryDate : null,
        alertDaysBefore: Number(data.alertDaysBefore ?? 30),
        deductibleNote: String(data.deductibleNote ?? ''),
        assistancePhone: String(data.assistancePhone ?? ''),
        documentId: typeof data.documentId === 'string' && data.documentId ? data.documentId : null,
      };
      state.todoRiesgoPolicies.push(tr);
    } else {
      state.history.push({
        id,
        kind: kind || 'soat',
        insurer: String(data.insurer ?? ''),
        policyNumber: String(data.policyNumber ?? ''),
        issueDate: typeof data.issueDate === 'string' && data.issueDate ? data.issueDate : null,
        expiryDate: typeof data.expiryDate === 'string' && data.expiryDate ? data.expiryDate : null,
        recordedAt: timestampToIso(data.createdAt).slice(0, 10),
        sourceLabel: String(data.sourceLabel ?? 'Registro'),
        documentId: typeof data.documentId === 'string' && data.documentId ? data.documentId : null,
      });
    }
  }

  for (const purchase of purchases) {
    if (!purchase.plate) continue;
    if (purchase.product === 'soat' || purchase.product === 'todo_riesgo') {
      const state = ensureInsPlate(purchase.plate);
      const order: InsurancePurchaseOrder = {
        id: purchase.id,
        plate: purchase.plate,
        product: purchase.product,
        providerId: (purchase.providerId || 'sura') as InsurancePurchaseOrder['providerId'],
        providerName: purchase.providerName,
        createdAt: purchase.createdAt,
        updatedAt: purchase.updatedAt,
        status:
          purchase.status === 'completed'
            ? 'policy_verified'
            : (purchase.status as InsurancePurchaseOrder['status']),
        channel:
          purchase.channel === 'authorized_api' ? 'authorized_api' : 'external_official_portal',
        externalReference: purchase.externalReference,
        notes: purchase.notes,
      };
      state.orders.push(order);
    }
  }

  for (const pdf of pdfReports) {
    if (!pdf.plate) continue;
    const meta: StoredDocumentMeta = {
      id: pdf.id,
      plate: pdf.plate,
      kind:
        pdf.kind === 'soat_pdf' ||
        pdf.kind === 'todo_riesgo_pdf' ||
        pdf.kind === 'tarjeta_propiedad'
          ? pdf.kind
          : 'otro',
      fileName: pdf.fileName,
      mimeType: pdf.mimeType,
      sizeBytes: pdf.sizeBytes,
      sha256Hex: pdf.sha256Hex,
      uploadedAt: pdf.createdAt,
      label: pdf.label,
    };
    if (pdf.kind === 'rtm_pdf') {
      if (!rtmByPlate[pdf.plate]) {
        rtmByPlate[pdf.plate] = {
          plate: pdf.plate,
          rtm: {
            status: 'pending_query',
            certificateNumber: '',
            cdaName: '',
            issueDate: null,
            expiryDate: null,
            lastConsultedAt: null,
            sourceLabel: 'RUNT Oficial',
            documentId: pdf.id,
          },
          alertConfig: { enabled: true, daysBefore: [30, 15, 7, 1] },
          appointments: [],
          inspectionHistory: [],
          certificatesMeta: [],
        };
      }
      rtmByPlate[pdf.plate].certificatesMeta.push(meta);
    } else {
      ensureInsPlate(pdf.plate).documentsMeta.push(meta);
    }
  }

  // 7. Vehicle Histories (enforcing provider retention windows!)
  const expiredHistoryIds: string[] = [];
  const vehicleHistories: PersistedVehicleHistory[] = [];
  for (const { id, data } of historyDocs) {
    if (isRecordExpired(data.expiresAt, nowMs)) {
      expiredHistoryIds.push(id);
      continue;
    }
    vehicleHistories.push({
      id,
      ownerId: uid,
      vehicleId: String(data.vehicleId ?? ''),
      ...(typeof data.reportId === 'string' && data.reportId ? { reportId: data.reportId } : {}),
      plate: sanitizePlateForCloud(data.plate),
      sourceProvider: (data.sourceProvider as PersistedVehicleHistory['sourceProvider']) || 'placapi',
      summaryTitle: String(data.summaryTitle ?? ''),
      ownersCount: Number(data.ownersCount ?? 0),
      ...(typeof data.ownershipChangesCount === 'number'
        ? { ownershipChangesCount: Number(data.ownershipChangesCount) }
        : {}),
      ...(typeof data.financingCount === 'number'
        ? { financingCount: Number(data.financingCount) }
        : {}),
      ...(typeof data.pledgesCount === 'number'
        ? { pledgesCount: Number(data.pledgesCount) }
        : {}),
      ...(typeof data.hasActivePledge === 'boolean'
        ? { hasActivePledge: data.hasActivePledge }
        : {}),
      ...(Array.isArray(data.ownershipTimeline)
        ? { ownershipTimeline: sanitizeVerifikOwnershipTimelineForCloud(data.ownershipTimeline) }
        : {}),
      accidentsCount: Number(data.accidentsCount ?? 0),
      legalAlertsCount: Number(data.legalAlertsCount ?? 0),
      marketValueCop: Number(data.marketValueCop ?? 0),
      soatRecordsCount: Number(data.soatRecordsCount ?? 0),
      rtmRecordsCount: Number(data.rtmRecordsCount ?? 0),
      finesCount: Number(data.finesCount ?? 0),
      retentionPolicyDays: Number(data.retentionPolicyDays ?? PROVIDER_RETENTION_POLICIES.apiVehicleHistoryDays),
      expiresAt: String(data.expiresAt ?? ''),
      consentVersion: String(data.consentVersion ?? LEY_1581_CONSENT_VERSION),
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    });
  }
  if (expiredHistoryIds.length > 0) {
    void pruneExpiredDocuments(uid, 'vehicleHistories', expiredHistoryIds);
  }

  // 7b. Unified VehicleIntelligence snapshots (enforcing strictest per-provider retention!)
  const expiredIntelligenceIds: string[] = [];
  const vehicleIntelligence: PersistedVehicleIntelligence[] = [];
  for (const { id, data } of intelligenceDocs) {
    if (isRecordExpired(data.expiresAt, nowMs)) {
      expiredIntelligenceIds.push(id);
      continue;
    }
    const plate = sanitizePlateForCloud(data.plate);
    if (!plate) continue;
    vehicleIntelligence.push({
      id,
      ownerId: uid,
      vehicleId: String(data.vehicleId ?? ''),
      reportId: String(data.reportId ?? id),
      plate,
      schemaVersion: '1.0',
      completeness: (data.completeness as PersistedVehicleIntelligence['completeness']) || 'partial',
      isPartial: data.isPartial === true,
      overallStatus:
        (data.overallStatus as PersistedVehicleIntelligence['overallStatus']) || 'verified',
      consultedAt: String(data.consultedAt ?? ''),
      updatedAtSource: String(data.updatedAtSource ?? ''),
      effectiveRetentionDays: Number(data.effectiveRetentionDays ?? 30),
      expiresAt: String(data.expiresAt ?? ''),
      thirdPartyPiiProtected: true,
      statusBreakdown: (data.statusBreakdown as PersistedVehicleIntelligence['statusBreakdown']) ?? {
        verified: 0,
        stale: 0,
        unavailable: 0,
        query_error: 0,
      },
      providers: Array.isArray(data.providers)
        ? (data.providers as PersistedVehicleIntelligence['providers'])
        : [],
      inconsistencies: Array.isArray(data.inconsistencies)
        ? (data.inconsistencies as PersistedVehicleIntelligence['inconsistencies'])
        : [],
      providerRetentions: Array.isArray(data.providerRetentions)
        ? (data.providerRetentions as PersistedVehicleIntelligence['providerRetentions'])
        : [],
      riskSummary: data.riskSummary as PersistedVehicleIntelligence['riskSummary'],
      consentVersion: String(data.consentVersion ?? LEY_1581_CONSENT_VERSION),
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    });
  }
  if (expiredIntelligenceIds.length > 0) {
    void pruneExpiredDocuments(uid, 'vehicleIntelligence', expiredIntelligenceIds);
  }

  // 7c. Historial Vehicular Premium reports (16-section permanent records enforcing provider retention)
  const expiredPremiumIds: string[] = [];
  const premiumHistories: PremiumVehicleHistoryReport[] = [];
  for (const { id, data } of premiumHistoryDocs) {
    if (isRecordExpired(data.expiresAt, nowMs)) {
      expiredPremiumIds.push(id);
      continue;
    }
    const reconstructed = reconstructPremiumHistoryFromCloudDoc(id, data, nowMs);
    if (reconstructed) {
      premiumHistories.push({
        ...reconstructed,
        createdAt: timestampToIso(data.createdAt),
      });
    }
  }
  premiumHistories.sort((a, b) => Date.parse(b.consultedAt) - Date.parse(a.consultedAt));
  if (expiredPremiumIds.length > 0) {
    void pruneExpiredDocuments(uid, 'premiumHistories', expiredPremiumIds);
  }

  // 8. Notifications
  const notifications: PersistedVehicleNotification[] = notificationDocs.map(({ id, data }) => ({
    id,
    ownerId: uid,
    vehicleId: String(data.vehicleId ?? ''),
    category: (data.category as PersistedVehicleNotification['category']) || 'document_change',
    dedupeKey: String(data.dedupeKey ?? id),
    title: String(data.title ?? ''),
    body: String(data.body ?? ''),
    severity: (data.severity as PersistedVehicleNotification['severity']) || 'gray',
    ...(typeof data.dueDate === 'string' && data.dueDate.trim()
      ? { dueDate: data.dueDate.trim().slice(0, 10) }
      : {}),
    ...(typeof data.leadDays === 'number' && Number.isFinite(data.leadDays)
      ? { leadDays: data.leadDays }
      : {}),
    read: Boolean(data.read),
    createdAt: timestampToIso(data.createdAt),
  }));

  // 9. Troppi Conversations (privacy-gated + retention-enforced)
  const expiredTroppiIds: string[] = [];
  const troppiConversations: PersistedTroppiConversation[] = [];
  for (const { id, data } of troppiDocs) {
    if (isRecordExpired(data.expiresAt, nowMs)) {
      expiredTroppiIds.push(id);
      continue;
    }
    const rawMsgs = Array.isArray(data.messages) ? (data.messages as PersistedTroppiTurn[]) : [];
    troppiConversations.push({
      id,
      ownerId: uid,
      title: String(data.title ?? 'Conversación con Troppi'),
      vehicleId: String(data.vehicleId ?? ''),
      plate: sanitizePlateForCloud(data.plate),
      messages: sanitizeTroppiTurns(rawMsgs),
      retentionDays: Number(data.retentionDays ?? privacySettings.troppiRetentionDays),
      expiresAt: String(data.expiresAt ?? ''),
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    });
  }
  if (expiredTroppiIds.length > 0) {
    void pruneExpiredDocuments(uid, 'troppiConversations', expiredTroppiIds);
  }

  // 10. Private File Manifest (profile photo, vehicle photos, transparent side renders, PDFs, invoices, receipts)
  const filesManifest: StoredFileManifestRecord[] = [];
  for (const { id, data } of fileDocs) {
    if (isRecordExpired(data.expiresAt, nowMs)) continue;
    filesManifest.push({
      id,
      ownerId: uid,
      vehicleId: String(data.vehicleId ?? ''),
      plate: sanitizePlateForCloud(data.plate),
      category: (data.category as StoredFileManifestRecord['category']) || 'otro',
      storagePath: String(data.storagePath ?? ''),
      storageBackend:
        data.storageBackend === 'server_private_vault'
          ? 'server_private_vault'
          : 'firebase_storage',
      fileName: String(data.fileName ?? ''),
      contentType:
        (data.contentType as StoredFileManifestRecord['contentType']) || 'application/pdf',
      sizeBytes: Number(data.sizeBytes ?? 0),
      sha256Hex: String(data.sha256Hex ?? ''),
      hasTransparency: Boolean(data.hasTransparency),
      width: typeof data.width === 'number' ? data.width : undefined,
      height: typeof data.height === 'number' ? data.height : undefined,
      renderKey: typeof data.renderKey === 'string' ? data.renderKey : undefined,
      expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : undefined,
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    });
  }

  // 10b. Hydrate Provider Query Cache (zero-credit startup & automatic contractual expiry pruning)
  const expiredQueryCacheIds: string[] = [];
  const providerQueryCache: ProviderQueryCacheRecord[] = [];
  for (const { id, data } of queryCacheDocs) {
    const expiresAt = typeof data.expiresAt === 'string' ? data.expiresAt : '';
    if (isCacheRecordExpired(expiresAt, nowMs)) {
      expiredQueryCacheIds.push(id);
      continue;
    }
    const authRes =
      data.authorizedResult && typeof data.authorizedResult === 'object'
        ? (data.authorizedResult as Record<string, unknown>)
        : {};
    providerQueryCache.push({
      id,
      uid,
      ownerId: uid,
      vehicleId: String(data.vehicleId ?? ''),
      plate: sanitizePlateForCloud(data.plate),
      providerId: String(data.providerId ?? 'placapi'),
      providerName: String(data.providerName ?? data.providerId ?? 'Proveedor'),
      endpoint: String(data.endpoint ?? '/'),
      domain: (String(data.domain ?? 'full_intelligence') as VehicleDataDomain),
      authorizedResult: {
        reportId: String(authRes.reportId ?? id),
        completeness:
          authRes.completeness === 'complete' || authRes.completeness === 'partial'
            ? authRes.completeness
            : 'unavailable',
        summaryHeadline: String(authRes.summaryHeadline ?? ''),
        recordsCount: Number(authRes.recordsCount ?? 0),
        fieldsUpdated: Array.isArray(authRes.fieldsUpdated)
          ? authRes.fieldsUpdated.filter((f): f is string => typeof f === 'string')
          : [],
        hasAlerts: Boolean(authRes.hasAlerts),
        highlights: {},
      },
      queriedAt: typeof data.queriedAt === 'string' ? data.queriedAt : timestampToIso(data.updatedAt),
      sourceUpdatedAt:
        typeof data.sourceUpdatedAt === 'string' ? data.sourceUpdatedAt : timestampToIso(data.updatedAt),
      verificationStatus:
        data.verificationStatus === 'verified' ||
        data.verificationStatus === 'stale' ||
        data.verificationStatus === 'query_error'
          ? data.verificationStatus
          : 'unavailable',
      creditsConsumed: Number(data.creditsConsumed ?? 0),
      queryCostCop: Number(data.queryCostCop ?? 0),
      costCurrency: 'COP',
      expiresAt,
      retentionPolicyDays: Number(data.retentionPolicyDays ?? 30),
      staleAfterAt: typeof data.staleAfterAt === 'string' ? data.staleAfterAt : expiresAt,
      triggerMode:
        data.triggerMode === 'scheduled' || data.triggerMode === 'initial'
          ? data.triggerMode
          : 'manual',
      servedFromCache: Boolean(data.servedFromCache),
      deduplicatedReason:
        data.deduplicatedReason === 'cache_hit' ||
        data.deduplicatedReason === 'in_flight_coalesced' ||
        data.deduplicatedReason === 'cooldown_guard'
          ? data.deduplicatedReason
          : 'none',
      consentVersion: String(data.consentVersion ?? LEY_1581_CONSENT_VERSION),
    });
  }
  if (expiredQueryCacheIds.length > 0) {
    void pruneExpiredDocuments(uid, 'providerQueryCache', expiredQueryCacheIds);
  }
  providerQueryCache.sort((a, b) => Date.parse(b.queriedAt) - Date.parse(a.queriedAt));

  // 11. Reconstruct GarageState (all 15 vehicle attributes, lookupHistory & cached sideImageStoragePath — 0 API calls)
  const garageState = reconstructGarageFromCloudDocs({
    vehicleDocs,
    activeVehicleId: params.activeVehicleId,
    finesByPlate,
    maintenancesByPlate,
    vehicleHistories: vehicleHistories.map((h) => ({
      id: h.id,
      plate: h.plate,
      provider: h.sourceProvider,
      consultedAt: h.createdAt,
      summaryText: h.summaryTitle,
      cached: true,
      sourcesCount:
        (h.soatRecordsCount > 0 ? 1 : 0) +
        (h.rtmRecordsCount > 0 ? 1 : 0) +
        (h.finesCount >= 0 ? 1 : 0) +
        (h.marketValueCop > 0 ? 1 : 0),
    })),
    filesManifest: filesManifest.map((f) => ({
      vehicleId: f.vehicleId,
      plate: f.plate,
      category: f.category,
      storagePath: f.storagePath,
    })),
  });

  const legalBookmarks: UserLegalBookmark[] = legalBookmarkDocs.map(({ id, data }) => ({
    id,
    ownerId: uid,
    kind: data.kind === 'favorite_query' ? 'favorite_query' : 'article',
    ...(typeof data.recordId === 'string' && data.recordId ? { recordId: data.recordId } : {}),
    normCitation: String(data.normCitation ?? 'Ley 769 de 2002'),
    ...(typeof data.articleNumber === 'string' && data.articleNumber ? { articleNumber: data.articleNumber } : {}),
    ...(typeof data.question === 'string' && data.question ? { question: data.question } : {}),
    summary: String(data.summary ?? ''),
    officialSourceUrl: String(
      data.officialSourceUrl ?? 'http://www.secretariasenado.gov.co/senado/basedoc/ley_0769_2002.html'
    ),
    jurisdictionCity: (String(data.jurisdictionCity ?? 'Nacional') as UserLegalBookmark['jurisdictionCity']),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  }));

  const legalDocuments: UserLegalProcedureDoc[] = legalDocumentDocs
    .map(({ id, data }): UserLegalProcedureDoc => ({
      id,
      ownerId: uid,
      docCategory:
        data.docCategory === 'draft_document' || data.docCategory === 'comparendo_analysis'
          ? data.docCategory
          : 'procedure_consultation',
      ...(typeof data.draftType === 'string' &&
      (data.draftType === 'derecho_peticion' ||
        data.draftType === 'solicitud_informacion' ||
        data.draftType === 'solicitud_audiencia' ||
        data.draftType === 'recurso_administrativo')
        ? { draftType: data.draftType as LegalDraftDocumentType }
        : {}),
      title: String(data.title ?? 'Documento legal Troppi'),
      authorityName: String(data.authorityName ?? ''),
      city: String(data.city ?? 'Nacional') as UserLegalProcedureDoc['city'],
      plate: sanitizePlateForCloud(data.plate),
      comparendoNumber: String(data.comparendoNumber ?? ''),
      infractionCode: String(data.infractionCode ?? ''),
      infractionDate: String(data.infractionDate ?? ''),
      summary: String(data.summary ?? ''),
      contentText: String(data.contentText ?? ''),
      citationsSummary: Array.isArray(data.citationsSummary)
        ? data.citationsSummary.filter((c): c is string => typeof c === 'string')
        : [],
      officialSourceUrls: Array.isArray(data.officialSourceUrls)
        ? data.officialSourceUrls.filter((u): u is string => typeof u === 'string')
        : [],
      submittedToAuthority: false as const,
      authorizedByUserAt: String(data.authorizedByUserAt ?? timestampToIso(data.createdAt)),
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    }))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  return {
    uid,
    garageState,
    driverDocs,
    privacySettings,
    finesStore: { version: 1, byPlate: finesStoreByPlate },
    insuranceStore: { version: 1, byPlate: insuranceByPlate },
    rtmStore: { version: 1, byPlate: rtmByPlate },
    purchases,
    vehicleHistories,
    vehicleIntelligence,
    premiumHistories,
    providerQueryCache,
    pdfReports,
    notifications,
    troppiConversations,
    legalBookmarks,
    legalDocuments,
    filesManifest,
    loadedAt: new Date().toISOString(),
  };
}

/**
 * Syncs VirtualGarageState (all cars/motos, plates, specs, SOAT/RTM, taxes, odometer, oil,
 * reminders, maintenance history, expenses, and activeVehicleId) to Firestore.
 */
/**
 * Lightweight single-document write for switching the active vehicle in Troppa.
 * Persists `preferences.lastSelectedVehicleId` and `activeVehicleId` on `/users/{uid}`
 * without rewriting any vehicle documents or making external API calls.
 */
export async function persistSelectedVehiclePreferenceToCloud(
  uid: string,
  vehicleId: string,
  preferences: UserPreferences
): Promise<{ completed: boolean; hadOfflineError: boolean }> {
  const safeId = vehicleId ? sanitizeFirestoreDocId(vehicleId, 'veh') : '';
  const sanitizedPrefs = sanitizeUserPreferences({
    ...preferences,
    lastSelectedVehicleId: safeId || undefined,
  });
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeVehicleId: safeId,
      preferences: sanitizedPrefs,
      updatedAt: serverTimestamp(),
    });
    return { completed: true, hadOfflineError: false };
  } catch (error) {
    if (isOfflineOrTransientNetworkError(error)) {
      return { completed: false, hadOfflineError: true };
    }
    try {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    } catch {
      // Non-fatal fallback
    }
    return { completed: false, hadOfflineError: false };
  }
}

export async function syncGarageStateToCloud(
  uid: string,
  garageState: VirtualGarageState,
  previousVehicleIds: string[] = [],
  options?: { respectNewerCloud?: boolean }
): Promise<{ completed: boolean; hadOfflineError: boolean }> {
  let hadOfflineError = false;
  // 1. Update selected vehicle on /users/{uid}
  const activeId = garageState.activeVehicleId
    ? sanitizeFirestoreDocId(garageState.activeVehicleId, 'veh')
    : '';
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeVehicleId: activeId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineOrTransientNetworkError(error)) {
      hadOfflineError = true;
    }
    try {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    } catch {
      // continue vehicle sync
    }
  }

  // 2. Deduplicate vehicles by normalized plate & reconcile existing cloud docs so one account never stores duplicate plates
  const uniqueVehicles = deduplicateGarageVehiclesByPlate(garageState.vehicles).slice(0, 25);
  const existingCloudDocs = await listOwnerSubcollection(uid, 'vehicles', 30);
  const cloudDocIdByPlate = new Map<string, string>();
  const cloudDocDataById = new Map<string, Record<string, unknown>>();
  const duplicateCloudDocIds: string[] = [];
  for (const existingDoc of existingCloudDocs) {
    cloudDocDataById.set(existingDoc.id, existingDoc.data);
    const cloudPlate = sanitizePlateForCloud(existingDoc.data.plate);
    if (!cloudPlate) continue;
    if (cloudDocIdByPlate.has(cloudPlate)) {
      duplicateCloudDocIds.push(existingDoc.id);
    } else {
      cloudDocIdByPlate.set(cloudPlate, existingDoc.id);
    }
  }

  const currentIds = new Set<string>();
  for (const vehicle of uniqueVehicles) {
    const normalizedPlate = sanitizePlateForCloud(vehicle.plate);
    if (!normalizedPlate) continue;
    const preferredDocId =
      cloudDocIdByPlate.get(normalizedPlate) ?? sanitizeFirestoreDocId(vehicle.id, 'veh');
    const vehicleId = sanitizeFirestoreDocId(preferredDocId, 'veh');
    currentIds.add(vehicleId);
    const vehiclePath = `users/${uid}/vehicles/${vehicleId}`;
    const vehicleRef = doc(db, 'users', uid, 'vehicles', vehicleId);

    try {
      const payload = buildFirestoreVehiclePayload({
        uid,
        vehicle,
        isPrimary: garageState.activeVehicleId === vehicle.id,
      });
      const existing = await getDoc(vehicleRef);
      if (existing.exists()) {
        // Never overwrite newer cloud vehicle data when flushing offline/reconnected changes
        if (options?.respectNewerCloud) {
          const existingData = existing.data() as Record<string, unknown>;
          const cloudUpdatedMs = parseSyncTimestampMs(timestampToIso(existingData.updatedAt));
          const localUpdatedMs = getVehicleUpdatedAtMs(vehicle);
          if (cloudUpdatedMs > localUpdatedMs && localUpdatedMs > 0) {
            continue;
          }
        }
        const updateFields = { ...payload };
        delete updateFields.ownerId;
        delete updateFields.plate;
        await updateDoc(vehicleRef, {
          ...updateFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(vehicleRef, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Sync vehicle maintenance history & expenses into /users/{uid}/maintenances
      for (const m of vehicle.profile.maintenanceHistory.slice(0, 30)) {
        const mId = sanitizeFirestoreDocId(`maint_${vehicle.plate}_${m.id}`, 'maint');
        const mRef = doc(db, 'users', uid, 'maintenances', mId);
        const mSnap = await getDoc(mRef);
        const fields = {
          vehicleId,
          plate: sanitizePlateForCloud(vehicle.plate),
          entryKind: 'maintenance',
          title: String(m.type || 'Mantenimiento').trim().slice(0, 120),
          category: 'mantenimiento',
          date: String(m.date || '').slice(0, 20),
          km: Math.max(0, Math.round(m.km || 0)),
          costCop: Math.max(0, Math.round(m.costCop || 0)),
          providerName: '',
          status: 'completada',
          confirmationCode: '',
          notes: String(m.notes ?? '').trim().slice(0, 400),
          updatedAt: serverTimestamp(),
        };
        if (mSnap.exists()) {
          await updateDoc(mRef, fields);
        } else {
          await setDoc(mRef, {
            ownerId: uid,
            ...fields,
            createdAt: serverTimestamp(),
          });
        }
      }

      for (const exp of vehicle.profile.expenses.slice(0, 40)) {
        const eId = sanitizeFirestoreDocId(`exp_${vehicle.plate}_${exp.id}`, 'exp');
        const eRef = doc(db, 'users', uid, 'maintenances', eId);
        const eSnap = await getDoc(eRef);
        if (!eSnap.exists()) {
          await setDoc(eRef, {
            ownerId: uid,
            vehicleId,
            plate: sanitizePlateForCloud(vehicle.plate),
            entryKind: 'expense',
            title: String(exp.description || exp.category || 'Gasto').trim().slice(0, 120),
            category: String(exp.category || 'otros').slice(0, 40),
            date: String(exp.date || '').slice(0, 20),
            km: 0,
            costCop: Math.max(0, Math.round(exp.amountCop || 0)),
            providerName: '',
            status: 'completada',
            confirmationCode: '',
            notes: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      if (isOfflineOrTransientNetworkError(error)) {
        hadOfflineError = true;
      }
      try {
        handleFirestoreError(error, OperationType.WRITE, vehiclePath);
      } catch {
        // non-fatal
      }
    }
  }

  // 3. Delete removed vehicles (and any stale duplicate-plate docs) from Firestore
  const idsToDelete = new Set<string>([
    ...previousVehicleIds.map((prevId) => sanitizeFirestoreDocId(prevId, 'veh')),
    ...duplicateCloudDocIds.map((dupId) => sanitizeFirestoreDocId(dupId, 'veh')),
  ]);
  for (const safePrev of idsToDelete) {
    if (!currentIds.has(safePrev)) {
      const delPath = `users/${uid}/vehicles/${safePrev}`;
      try {
        if (cloudDocDataById.has(safePrev) || previousVehicleIds.includes(safePrev)) {
          await deleteDoc(doc(db, 'users', uid, 'vehicles', safePrev));
        }
      } catch (error) {
        if (isOfflineOrTransientNetworkError(error)) {
          hadOfflineError = true;
        }
        try {
          handleFirestoreError(error, OperationType.DELETE, delPath);
        } catch {
          // ignore
        }
      }
    }
  }

  return { completed: !hadOfflineError, hadOfflineError };
}

export async function syncDriverDocsToCloud(
  uid: string,
  driverDocs: DriverExtraDocs
): Promise<void> {
  const sanitized = sanitizeDriverDocs(driverDocs);
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      driverDocs: {
        driverLicenseExpiryDate: sanitized.driverLicenseExpiryDate ?? '',
        driverLicenseCategory: sanitized.driverLicenseCategory,
        allRiskExpiryDate: sanitized.allRiskExpiryDate ?? '',
        allRiskInsurer: sanitized.allRiskInsurer,
        allRiskPolicyNumber: sanitized.allRiskPolicyNumber ?? '',
        allRiskPhone: sanitized.allRiskPhone ?? '',
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.UPDATE, path);
    } catch {
      // non-fatal
    }
  }
}

export async function syncPrivacySettingsToCloud(
  uid: string,
  privacy: UserPrivacySettings
): Promise<void> {
  const sanitized = sanitizePrivacySettings(privacy);
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      privacySettings: sanitized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.UPDATE, path);
    } catch {
      // non-fatal
    }
  }
}

export async function syncFinesStoreToCloud(
  uid: string,
  finesStore: FinesStoreState,
  vehicleIdByPlate: Record<string, string> = {}
): Promise<void> {
  for (const [rawPlate, state] of Object.entries(finesStore.byPlate)) {
    const plate = sanitizePlateForCloud(rawPlate);
    if (!plate) continue;
    const vehicleId = vehicleIdByPlate[plate] ? sanitizeFirestoreDocId(vehicleIdByPlate[plate], 'veh') : '';
    for (const item of state.items.slice(0, 50)) {
      const fineId = sanitizeFirestoreDocId(item.id, 'fine');
      const finePath = `users/${uid}/fines/${fineId}`;
      const fineRef = doc(db, 'users', uid, 'fines', fineId);
      try {
        const snap = await getDoc(fineRef);
        const mutable = {
          vehicleId,
          plate,
          kind: item.kind,
          comparendoNumber: String(item.comparendoNumber || fineId).trim().slice(0, 64),
          infractionCode: String(item.infractionCode ?? '').trim().slice(0, 24),
          infractionDate: String(item.infractionDate ?? '').slice(0, 10),
          notificationDate: item.notificationDate ? String(item.notificationDate).slice(0, 10) : '',
          cityCode: String(item.cityCode || 'bogota').slice(0, 32),
          location: String(item.location ?? '').trim().slice(0, 160),
          description: String(item.description ?? '').trim().slice(0, 400),
          authorityName: String(item.authorityName ?? '').trim().slice(0, 120),
          originalAmountCop: Math.max(0, Math.round(item.originalAmountCop || 0)),
          pendingAmountCop: Math.max(0, Math.round(item.pendingAmountCop || 0)),
          status: item.status,
          paymentDeadline: item.paymentDeadline ? String(item.paymentDeadline).slice(0, 10) : '',
          officialSourceLabel: String(item.officialSourceLabel ?? 'SIMIT Oficial').trim().slice(0, 80),
          paymentReference: String(item.paymentReference ?? '').trim().slice(0, 80),
          notes: String(item.notes ?? '').trim().slice(0, 400),
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) {
          await updateDoc(fineRef, mutable);
        } else {
          await setDoc(fineRef, {
            ownerId: uid,
            ...mutable,
            createdAt: serverTimestamp(),
          });
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, finePath);
        } catch {
          // non-fatal
        }
      }
    }
  }
}

export async function syncInsuranceStoreToCloud(
  uid: string,
  insuranceStore: InsuranceStoreState,
  vehicleIdByPlate: Record<string, string> = {}
): Promise<void> {
  for (const [rawPlate, state] of Object.entries(insuranceStore.byPlate)) {
    const plate = sanitizePlateForCloud(rawPlate);
    if (!plate) continue;
    const vehicleId = vehicleIdByPlate[plate] ? sanitizeFirestoreDocId(vehicleIdByPlate[plate], 'veh') : '';

    // 1. Active SOAT policy
    if (state.soat.insurer || state.soat.expiryDate || state.soat.policyNumber) {
      const soatId = sanitizeFirestoreDocId(`soat_${plate}`, 'pol');
      const soatRef = doc(db, 'users', uid, 'insurancePolicies', soatId);
      try {
        const snap = await getDoc(soatRef);
        const mutable = {
          vehicleId,
          plate,
          kind: 'soat',
          coverageType: 'soat',
          insurer: String(state.soat.insurer || 'Por verificar').trim().slice(0, 100),
          policyNumber: String(state.soat.policyNumber ?? '').trim().slice(0, 64),
          issueDate: state.soat.issueDate ? String(state.soat.issueDate).slice(0, 10) : '',
          expiryDate: state.soat.expiryDate ? String(state.soat.expiryDate).slice(0, 10) : '',
          alertDaysBefore: 30,
          assistancePhone: '',
          deductibleNote: '',
          status: state.soat.status === 'verified' ? 'verified' : 'pending_query',
          sourceLabel: String(state.soat.sourceLabel ?? 'RUNT Oficial').trim().slice(0, 80),
          documentId: state.soat.documentId ? String(state.soat.documentId).slice(0, 128) : '',
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) {
          await updateDoc(soatRef, mutable);
        } else {
          await setDoc(soatRef, { ownerId: uid, ...mutable, createdAt: serverTimestamp() });
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/insurancePolicies/${soatId}`);
        } catch {
          // non-fatal
        }
      }
    }

    // 2. Todo Riesgo policies
    for (const pol of state.todoRiesgoPolicies.slice(0, 15)) {
      const polId = sanitizeFirestoreDocId(pol.id, 'tr');
      const polRef = doc(db, 'users', uid, 'insurancePolicies', polId);
      try {
        const snap = await getDoc(polRef);
        const mutable = {
          vehicleId,
          plate,
          kind: 'todo_riesgo',
          coverageType: pol.coverageType,
          insurer: String(pol.insurer || 'Aseguradora').trim().slice(0, 100),
          policyNumber: String(pol.policyNumber ?? '').trim().slice(0, 64),
          issueDate: pol.issueDate ? String(pol.issueDate).slice(0, 10) : '',
          expiryDate: pol.expiryDate ? String(pol.expiryDate).slice(0, 10) : '',
          alertDaysBefore: Math.max(1, Math.min(90, Math.round(pol.alertDaysBefore || 30))),
          assistancePhone: String(pol.assistancePhone ?? '').trim().slice(0, 32),
          deductibleNote: String(pol.deductibleNote ?? '').trim().slice(0, 200),
          status: 'active',
          sourceLabel: 'Registro usuario',
          documentId: pol.documentId ? String(pol.documentId).slice(0, 128) : '',
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) {
          await updateDoc(polRef, mutable);
        } else {
          await setDoc(polRef, { ownerId: uid, ...mutable, createdAt: serverTimestamp() });
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/insurancePolicies/${polId}`);
        } catch {
          // non-fatal
        }
      }
    }

    // 3. Purchase orders (Compras y pagos)
    for (const ord of state.orders.slice(0, 30)) {
      const mapped = mapInsuranceOrderToPurchasePayment(uid, ord, vehicleId);
      const ordRef = doc(db, 'users', uid, 'purchases', mapped.id);
      try {
        const snap = await getDoc(ordRef);
        const mutable = {
          vehicleId: mapped.vehicleId,
          plate: mapped.plate,
          product: mapped.product,
          providerId: mapped.providerId,
          providerName: mapped.providerName,
          status: mapped.status,
          channel: mapped.channel,
          amountCop: mapped.amountCop,
          currency: mapped.currency,
          externalReference: mapped.externalReference,
          notes: mapped.notes,
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) {
          await updateDoc(ordRef, mutable);
        } else {
          await setDoc(ordRef, { ownerId: uid, ...mutable, createdAt: serverTimestamp() });
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/purchases/${mapped.id}`);
        } catch {
          // non-fatal
        }
      }
    }

    // 4. PDF Documents metadata
    for (const docMeta of state.documentsMeta.slice(0, 30)) {
      const mapped = mapDocumentMetaToPdfReport(uid, docMeta, vehicleId);
      const pdfRef = doc(db, 'users', uid, 'pdfReports', mapped.id);
      try {
        const snap = await getDoc(pdfRef);
        const mutable = {
          vehicleId: mapped.vehicleId,
          plate: mapped.plate,
          kind: mapped.kind,
          label: mapped.label,
          fileName: mapped.fileName,
          mimeType: mapped.mimeType,
          sizeBytes: mapped.sizeBytes,
          sha256Hex: mapped.sha256Hex,
          storageScope: mapped.storageScope,
          sourceProvider: mapped.sourceProvider,
          expiresAt: mapped.expiresAt,
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) {
          await updateDoc(pdfRef, mutable);
        } else {
          await setDoc(pdfRef, { ownerId: uid, ...mutable, createdAt: serverTimestamp() });
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/pdfReports/${mapped.id}`);
        } catch {
          // non-fatal
        }
      }
    }
  }
}

export async function syncRtmStoreToCloud(
  uid: string,
  rtmStore: RtmPeritajeStoreState,
  vehicleIdByPlate: Record<string, string> = {}
): Promise<void> {
  for (const [rawPlate, state] of Object.entries(rtmStore.byPlate)) {
    const plate = sanitizePlateForCloud(rawPlate);
    if (!plate) continue;
    const vehicleId = vehicleIdByPlate[plate] ? sanitizeFirestoreDocId(vehicleIdByPlate[plate], 'veh') : '';

    for (const appt of state.appointments.slice(0, 25)) {
      const apptId = sanitizeFirestoreDocId(appt.id, 'appt');
      const apptRef = doc(db, 'users', uid, 'maintenances', apptId);
      try {
        const snap = await getDoc(apptRef);
        const mutable = {
          vehicleId,
          plate,
          entryKind: 'appointment',
          title: `${appt.kind === 'peritaje' ? 'Peritaje' : 'Cita CDA RTM'} · ${appt.providerName}`.slice(0, 120),
          category: appt.kind,
          date: String(appt.scheduledDate || '').slice(0, 20),
          km: 0,
          costCop: 0,
          providerName: String(appt.providerName || '').slice(0, 120),
          status: appt.status,
          confirmationCode: String(appt.confirmationCode || '').slice(0, 64),
          notes: String(appt.notes || '').slice(0, 400),
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) {
          await updateDoc(apptRef, mutable);
        } else {
          await setDoc(apptRef, { ownerId: uid, ...mutable, createdAt: serverTimestamp() });
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/maintenances/${apptId}`);
        } catch {
          // non-fatal
        }
      }
    }

    for (const hist of state.inspectionHistory.slice(0, 20)) {
      const histId = sanitizeFirestoreDocId(hist.id, 'rtm');
      const histRef = doc(db, 'users', uid, 'maintenances', histId);
      try {
        const snap = await getDoc(histRef);
        if (!snap.exists()) {
          await setDoc(histRef, {
            ownerId: uid,
            vehicleId,
            plate,
            entryKind: 'rtm_inspection',
            title: `Revisión Tecnomecánica · ${hist.cdaName}`.slice(0, 120),
            category: 'rtm_cda',
            date: String(hist.inspectionDate || '').slice(0, 20),
            km: 0,
            costCop: 0,
            providerName: String(hist.cdaName || '').slice(0, 120),
            status: hist.result,
            confirmationCode: String(hist.certificateNumber || '').slice(0, 64),
            notes: String(hist.notes || '').slice(0, 400),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/maintenances/${histId}`);
        } catch {
          // non-fatal
        }
      }
    }
  }
}

/**
 * Persists an authorized PlacAPI/RUNT/SIMIT verification summary into `vehicleHistories`
 * (strictly respecting provider retention days!) and `lookupAudits` (masked identifiers only).
 */
export async function recordAuthorizedApiBundleToCloud(params: {
  uid: string;
  bundle: PlacApiFullBundle;
  vehicleId?: string;
  maskedOwnerDoc?: string;
  privacySettings?: UserPrivacySettings;
}): Promise<void> {
  const { uid, bundle } = params;
  const plate = sanitizePlateForCloud(bundle.plate);
  if (!plate) return;

  const vehicleId = params.vehicleId ? sanitizeFirestoreDocId(params.vehicleId, 'veh') : '';
  const reportId = sanitizeFirestoreDocId(
    bundle.reportId || `rep_${plate}_${Date.now().toString(36)}`,
    'rep'
  );
  const retentionDays = Math.min(
    PROVIDER_RETENTION_POLICIES.apiVehicleHistoryMaxDays,
    Math.max(1, params.privacySettings?.apiCacheRetentionDays ?? PROVIDER_RETENTION_POLICIES.apiVehicleHistoryDays)
  );
  const expiresAt = computeRetentionExpiryIso(retentionDays);
  const histId = sanitizeFirestoreDocId(`hist_${plate}_${Date.now().toString(36)}`, 'hist');
  const histPath = `users/${uid}/vehicleHistories/${histId}`;

  const verifikBlock = bundle.propietarios?.available ? bundle.propietarios : null;
  const ownershipTimeline = verifikBlock
    ? sanitizeVerifikOwnershipTimelineForCloud(verifikBlock.ownersHistory)
    : [];

  const ownersCount = Math.min(
    200,
    Math.max(
      0,
      Math.round(
        verifikBlock?.ownersCount ??
          bundle.traspaso?.historicoPropietarios ??
          bundle.antecedentes?.historicoPropietarios ??
          bundle.traspaso?.traspasosCount ??
          (Array.isArray(bundle.vehicle?.tramites) ? bundle.vehicle.tramites.length : 0)
      )
    )
  );
  const respondedSourcesCount = Math.max(
    1,
    Math.min(
      20,
      [
        bundle.vehicle?.marca || bundle.vehicle?.linea,
        bundle.soat?.vigente || (bundle.soat?.historico?.length ?? 0) > 0,
        bundle.rtm?.vigente || (bundle.rtm?.historico?.length ?? 0) > 0,
        bundle.simit?.status !== null || (bundle.simit?.comparendos?.length ?? 0) > 0,
        bundle.impuesto?.alDia !== null || (bundle.impuesto?.anios?.length ?? 0) > 0,
        bundle.fasecolda?.valorComercial !== null || bundle.fasecolda?.codigo !== null,
        bundle.siniestros?.available,
        bundle.licencia?.encontrada,
        bundle.picoYPlaca?.aplicaHoy !== null || (bundle.picoYPlaca?.ciudades?.length ?? 0) > 0,
        bundle.antecedentes?.resumen !== null,
        Boolean(verifikBlock),
      ].filter(Boolean).length
    )
  );

  try {
    await setDoc(doc(db, 'users', uid, 'vehicleHistories', histId), {
      ownerId: uid,
      vehicleId,
      reportId,
      plate,
      sourceProvider: verifikBlock ? 'placapi_verifik' : 'placapi',
      summaryTitle: (verifikBlock
        ? `Verificación integral + Propietarios ${plate}`
        : `Verificación integral ${plate}`
      ).slice(0, 140),
      ownersCount,
      ...(verifikBlock
        ? {
            ownershipChangesCount: Math.max(
              0,
              Math.min(200, Math.round(verifikBlock.ownershipChangesCount ?? 0))
            ),
            financingCount: Math.max(0, Math.min(100, verifikBlock.financingHistory.length)),
            pledgesCount: Math.max(0, Math.min(100, verifikBlock.pledgesHistory.length)),
            hasActivePledge: verifikBlock.hasActivePledge === true,
            ownershipTimeline,
          }
        : {}),
      accidentsCount: Math.max(0, Math.min(500, bundle.siniestros?.totalReclamaciones ?? 0)),
      legalAlertsCount: Math.min(
        500,
        (bundle.antecedentes?.embargos?.length ?? 0) +
          (bundle.antecedentes?.prendas?.length ?? 0) +
          (bundle.antecedentes?.tieneLimitaciones ? 1 : 0)
      ),
      marketValueCop: Math.max(
        0,
        Math.min(10_000_000_000, Math.round(bundle.fasecolda?.valorComercial ?? 0))
      ),
      soatRecordsCount: Math.min(
        200,
        (bundle.soat?.historico?.length ?? 0) + (bundle.soat?.vigente ? 1 : 0)
      ),
      rtmRecordsCount: Math.min(
        200,
        (bundle.rtm?.historico?.length ?? 0) + (bundle.rtm?.vigente ? 1 : 0)
      ),
      finesCount: Math.min(1000, bundle.simit?.comparendos?.length ?? 0),
      retentionPolicyDays: retentionDays,
      expiresAt,
      consentVersion: LEY_1581_CONSENT_VERSION,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, histPath);
    } catch {
      // non-fatal
    }
  }

  const auditId = sanitizeFirestoreDocId(`aud_${Date.now().toString(36)}`, 'aud');
  const auditPath = `users/${uid}/lookupAudits/${auditId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'lookupAudits', auditId), {
      ownerId: uid,
      maskedPlate: maskPlateForAudit(plate).slice(0, 16),
      maskedOwnerDoc: (params.maskedOwnerDoc || 'CC ••••').slice(0, 32),
      providerName: verifikBlock ? 'placapi+verifik' : 'placapi',
      sourcesCount: respondedSourcesCount,
      consentVersion: LEY_1581_CONSENT_VERSION,
      retentionDays: PROVIDER_RETENTION_POLICIES.lookupAuditDays,
      expiresAt: computeRetentionExpiryIso(PROVIDER_RETENTION_POLICIES.lookupAuditDays),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, auditPath);
    } catch {
      // non-fatal
    }
  }

  // Persist normalized VehicleIntelligenceService snapshot if present
  if (bundle.intelligence) {
    await recordVehicleIntelligenceToCloud({
      uid,
      vehicleId,
      intelligence: bundle.intelligence,
      privacySettings: params.privacySettings,
    });
  }
}

/**
 * Persists a centralized UnifiedVehicleIntelligence snapshot under
 * `/users/{uid}/vehicleIntelligence/{reportId}`, strictly honoring the shortest
 * retention policy across all contributing providers and scrubbing third-party PII.
 */
export async function recordVehicleIntelligenceToCloud(params: {
  uid: string;
  intelligence: UnifiedVehicleIntelligence;
  vehicleId?: string;
  privacySettings?: UserPrivacySettings;
}): Promise<void> {
  const payload = buildSanitizedVehicleIntelligencePayload({
    uid: params.uid,
    vehicleId: params.vehicleId,
    intelligence: params.intelligence,
    privacySettings: params.privacySettings,
  });
  if (!payload) return;

  const intelPath = `users/${params.uid}/vehicleIntelligence/${payload.reportId}`;
  try {
    await setDoc(doc(db, 'users', params.uid, 'vehicleIntelligence', payload.reportId), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, intelPath);
    } catch {
      // non-fatal
    }
  }
}

/**
 * Persists a complete 16-section Historial Vehicular Premium report permanently under
 * `/users/{uid}/premiumHistories/{reportId}` respecting the strictest contributing
 * provider retention window and protecting third-party PII.
 */
export async function recordPremiumVehicleHistoryToCloud(params: {
  uid: string;
  report: PremiumVehicleHistoryReport;
}): Promise<boolean> {
  const { uid, report } = params;
  const sanitized = sanitizePremiumVehicleHistoryForCloud({ uid, report });
  const docPath = `users/${uid}/premiumHistories/${sanitized.reportId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'premiumHistories', sanitized.reportId), {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    } catch {
      // non-fatal
    }
    return false;
  }
}

/**
 * Registers the auto-generated A4 corporate PDF for Historial Vehicular Premium in
 * `/users/{uid}/pdfReports/{id}` and `/users/{uid}/files/{fileId}`, strictly scoped to the owner UID and vehicle.
 */
export async function recordPremiumPdfReportToCloud(params: {
  uid: string;
  plate: string;
  vehicleId?: string;
  reportNumber: string;
  fileName: string;
  storagePath: string;
  storageBackend: 'firebase_storage' | 'server_private_vault';
  sizeBytes: number;
  sha256Hex: string;
  verificationCode: string;
  expiresAt: string;
  label?: string;
  reportStatus?: 'pending' | 'processing' | 'completed' | 'partial' | 'failed';
  fileExists?: boolean;
  savedToMyDocuments?: boolean;
  vehicleLabel?: string;
  consultedAt?: string;
  sideImageStoragePath?: string | null;
}): Promise<PersistedPdfReport | null> {
  const { uid } = params;
  const safePlate = sanitizePlateForCloud(params.plate);
  if (!safePlate) return null;

  // Enforce strict UID ownership on private storagePath
  if (
    !params.storagePath ||
    !params.storagePath.startsWith(`users/${uid}/`) ||
    params.storagePath.includes('..') ||
    params.storagePath.length > 360
  ) {
    return null;
  }

  const safeVehicleId = params.vehicleId ? sanitizeFirestoreDocId(params.vehicleId, 'veh') : '';
  const safeReportNum = String(params.reportNumber || '').trim().slice(0, 40);
  const safeFileName = String(params.fileName || '').trim().slice(0, 160);
  const safeSha = String(params.sha256Hex || '').trim().slice(0, 128);
  const safeCode = String(params.verificationCode || '').trim().slice(0, 64);
  const safeSize = Math.max(1, Math.min(10 * 1024 * 1024, Math.round(Number(params.sizeBytes) || 1)));
  const safeExpiry = String(params.expiresAt || computeRetentionExpiryIso(30)).trim().slice(0, 40);
  const safeLabel = String(
    params.label || `Historial Vehicular Premium · ${safePlate}`
  )
    .trim()
    .slice(0, 120);
  const safeReportStatus = params.reportStatus ?? 'completed';
  const safeFileExists = params.fileExists !== false;
  const safeSavedToMyDocs = params.savedToMyDocuments === true;
  const safeVehicleLabel = params.vehicleLabel ? String(params.vehicleLabel).trim().slice(0, 120) : '';
  const safeConsultedAt = params.consultedAt ? String(params.consultedAt).trim().slice(0, 40) : new Date().toISOString();
  const safeSideImg =
    params.sideImageStoragePath &&
    params.sideImageStoragePath.startsWith(`users/${uid}/`) &&
    !params.sideImageStoragePath.includes('..') &&
    params.sideImageStoragePath.length >= 8 &&
    params.sideImageStoragePath.length <= 320
      ? params.sideImageStoragePath
      : undefined;

  if (safeReportNum.length < 4 || safeFileName.length < 5 || safeSha.length < 8 || safeCode.length < 8) {
    return null;
  }

  const docId = sanitizeFirestoreDocId(`pdf_${safeReportNum}`, 'pdf');
  const pdfPath = `users/${uid}/pdfReports/${docId}`;
  const fileDocId = sanitizeFirestoreDocId(`file_${safeReportNum}`, 'file');
  const fileManifestPath = `users/${uid}/files/${fileDocId}`;
  const nowIso = new Date().toISOString();

  const pdfPayload: Record<string, unknown> = {
    ownerId: uid,
    plate: safePlate,
    kind: 'consulta_troppa_pdf',
    label: safeLabel,
    fileName: safeFileName,
    mimeType: 'application/pdf',
    sizeBytes: safeSize,
    sha256Hex: safeSha,
    storagePath: params.storagePath,
    storageBackend: params.storageBackend,
    storageScope:
      params.storageBackend === 'firebase_storage'
        ? 'firebase_storage'
        : 'cloud_metadata_and_local_vault',
    sourceProvider: 'troppa_vehicle_intelligence',
    reportNumber: safeReportNum,
    verificationCode: safeCode,
    reportStatus: safeReportStatus,
    fileExists: safeFileExists,
    savedToMyDocuments: safeSavedToMyDocs,
    consultedAt: safeConsultedAt,
    expiresAt: safeExpiry,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (safeVehicleId) {
    pdfPayload.vehicleId = safeVehicleId;
  }
  if (safeVehicleLabel) {
    pdfPayload.vehicleLabel = safeVehicleLabel;
  }
  if (safeSideImg) {
    pdfPayload.sideImageStoragePath = safeSideImg;
  }

  const filePayload: Record<string, unknown> = {
    ownerId: uid,
    plate: safePlate,
    category: 'consulta_troppa_pdf',
    storagePath: params.storagePath,
    storageBackend: params.storageBackend,
    fileName: safeFileName,
    contentType: 'application/pdf',
    sizeBytes: safeSize,
    sha256Hex: safeSha,
    hasTransparency: false,
    expiresAt: safeExpiry,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (safeVehicleId) {
    filePayload.vehicleId = safeVehicleId;
  }

  try {
    await setDoc(doc(db, 'users', uid, 'pdfReports', docId), pdfPayload);
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, pdfPath);
    } catch {
      // non-fatal
    }
    return null;
  }

  try {
    await setDoc(doc(db, 'users', uid, 'files', fileDocId), filePayload);
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, fileManifestPath);
    } catch {
      // non-fatal
    }
  }

  return {
    id: docId,
    ownerId: uid,
    vehicleId: safeVehicleId,
    plate: safePlate,
    kind: 'consulta_troppa_pdf',
    label: safeLabel,
    fileName: safeFileName,
    mimeType: 'application/pdf',
    sizeBytes: safeSize,
    sha256Hex: safeSha,
    storagePath: params.storagePath,
    storageBackend: params.storageBackend,
    storageScope:
      params.storageBackend === 'firebase_storage'
        ? 'firebase_storage'
        : 'cloud_metadata_and_local_vault',
    sourceProvider: 'troppa_vehicle_intelligence',
    reportNumber: safeReportNum,
    verificationCode: safeCode,
    reportStatus: safeReportStatus,
    fileExists: safeFileExists,
    savedToMyDocuments: safeSavedToMyDocs,
    vehicleLabel: safeVehicleLabel || undefined,
    consultedAt: safeConsultedAt,
    sideImageStoragePath: safeSideImg,
    expiresAt: safeExpiry,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Persists a standalone authorized Verifik anonymized ownership, financing & pledges summary
 * linked to the vehicle, report, and authenticated user UID (never stores third-party PII).
 */
export async function recordVerifikOwnershipToCloud(params: {
  uid: string;
  plate: string;
  vehicleId?: string;
  reportId?: string;
  block: VerifikOwnershipHistoryBlock;
  privacySettings?: UserPrivacySettings;
}): Promise<void> {
  const { uid, block } = params;
  if (!block.available) return;
  const plate = sanitizePlateForCloud(params.plate);
  if (!plate) return;

  const vehicleId = params.vehicleId ? sanitizeFirestoreDocId(params.vehicleId, 'veh') : '';
  const reportId = sanitizeFirestoreDocId(
    params.reportId || `rep_verifik_${plate}_${Date.now().toString(36)}`,
    'rep'
  );
  const retentionDays = Math.min(
    PROVIDER_RETENTION_POLICIES.apiVehicleHistoryMaxDays,
    Math.max(1, params.privacySettings?.apiCacheRetentionDays ?? PROVIDER_RETENTION_POLICIES.apiVehicleHistoryDays)
  );
  const expiresAt = computeRetentionExpiryIso(retentionDays);
  const histId = sanitizeFirestoreDocId(`verifik_${plate}_${Date.now().toString(36)}`, 'hist');
  const histPath = `users/${uid}/vehicleHistories/${histId}`;
  const ownershipTimeline = sanitizeVerifikOwnershipTimelineForCloud(block.ownersHistory);

  try {
    await setDoc(doc(db, 'users', uid, 'vehicleHistories', histId), {
      ownerId: uid,
      vehicleId,
      reportId,
      plate,
      sourceProvider: 'verifik',
      summaryTitle: `Historial de propietarios y prendas ${plate}`.slice(0, 140),
      ownersCount: Math.max(0, Math.min(200, Math.round(block.ownersCount ?? 0))),
      ownershipChangesCount: Math.max(
        0,
        Math.min(200, Math.round(block.ownershipChangesCount ?? 0))
      ),
      financingCount: Math.max(0, Math.min(100, block.financingHistory.length)),
      pledgesCount: Math.max(0, Math.min(100, block.pledgesHistory.length)),
      hasActivePledge: block.hasActivePledge === true,
      ownershipTimeline,
      accidentsCount: 0,
      legalAlertsCount: block.hasActivePledge === true ? 1 : 0,
      marketValueCop: 0,
      soatRecordsCount: 0,
      rtmRecordsCount: 0,
      finesCount: 0,
      retentionPolicyDays: retentionDays,
      expiresAt,
      consentVersion: LEY_1581_CONSENT_VERSION,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, histPath);
    } catch {
      // non-fatal
    }
  }
}

/**
 * Persists a Troppi conversation ONLY when user privacySettings.saveTroppiConversations === true.
 */
export async function syncTroppiConversationToCloud(params: {
  uid: string;
  conversationId: string;
  title: string;
  vehicleId?: string;
  plate?: string;
  turns: Array<{
    id?: string;
    role: 'user' | 'troppi';
    text: string;
    actionLabel?: string;
    actionId?: PersistedTroppiTurn['actionId'];
    createdAt?: string;
  }>;
  privacySettings: UserPrivacySettings;
}): Promise<boolean> {
  if (!canPersistTroppiConversation(params.privacySettings)) {
    return false;
  }

  const sanitizedTurns = sanitizeTroppiTurns(params.turns);
  if (sanitizedTurns.length === 0) return false;

  const convId = sanitizeFirestoreDocId(params.conversationId, 'troppi');
  const convPath = `users/${params.uid}/troppiConversations/${convId}`;
  const convRef = doc(db, 'users', params.uid, 'troppiConversations', convId);
  const retentionDays = Math.max(
    1,
    Math.min(
      PROVIDER_RETENTION_POLICIES.troppiConversationMaxDays,
      params.privacySettings.troppiRetentionDays
    )
  );
  const expiresAt = computeRetentionExpiryIso(retentionDays);

  try {
    const snap = await getDoc(convRef);
    const mutable = {
      title: String(params.title || 'Conversación con Troppi').trim().slice(0, 120),
      vehicleId: params.vehicleId ? sanitizeFirestoreDocId(params.vehicleId, 'veh') : '',
      plate: sanitizePlateForCloud(params.plate ?? ''),
      messages: sanitizedTurns,
      retentionDays,
      expiresAt,
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(convRef, mutable);
    } else {
      await setDoc(convRef, {
        ownerId: params.uid,
        ...mutable,
        createdAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, convPath);
    } catch {
      // non-fatal
    }
    return false;
  }
}

/**
 * Syncs vehicle notifications (creation & monotonic `read` status) to `/users/{uid}/notifications`.
 */
export async function syncNotificationsToCloud(
  uid: string,
  notifications: PersistedVehicleNotification[]
): Promise<void> {
  for (const notif of notifications.slice(0, 60)) {
    const safeVehicleId = sanitizeFirestoreDocId(notif.vehicleId, 'veh');
    if (!safeVehicleId) continue;
    const notifId = sanitizeFirestoreDocId(notif.id || notif.dedupeKey, 'ntf');
    const notifPath = `users/${uid}/notifications/${notifId}`;
    const notifRef = doc(db, 'users', uid, 'notifications', notifId);
    try {
      const snap = await getDoc(notifRef);
      if (snap.exists()) {
        const existingRead = Boolean(snap.data()?.read);
        if (notif.read && !existingRead) {
          await updateDoc(notifRef, { read: true });
        }
      } else {
        const cleanDueDate =
          typeof notif.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(notif.dueDate.trim())
            ? notif.dueDate.trim()
            : null;
        const cleanLeadDays =
          typeof notif.leadDays === 'number' &&
          [0, 1, 3, 7, 15, 30].includes(notif.leadDays)
            ? notif.leadDays
            : null;

        await setDoc(notifRef, {
          ownerId: uid,
          vehicleId: safeVehicleId,
          category: notif.category,
          dedupeKey: String(notif.dedupeKey || notifId).slice(0, 120),
          title: String(notif.title || 'Alerta Troppa').slice(0, 120),
          body: String(notif.body || 'Revisa el estado de tu vehículo.').slice(0, 400),
          severity: notif.severity,
          ...(cleanDueDate ? { dueDate: cleanDueDate } : {}),
          ...(cleanLeadDays !== null ? { leadDays: cleanLeadDays } : {}),
          read: Boolean(notif.read),
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, notifPath);
      } catch {
        // non-fatal
      }
    }
  }
}

/**
 * Persists 10-field intelligent provider query cache & audit records under
 * `/users/{uid}/providerQueryCache/{cacheId}`, strictly obeying provider contractual expiration.
 */
export async function recordProviderQueryCacheToCloud(params: {
  uid: string;
  records: ProviderQueryCacheRecord[];
}): Promise<boolean> {
  const { uid, records } = params;
  if (!uid || !Array.isArray(records) || records.length === 0) return false;

  let savedAny = false;
  for (const rawRecord of records.slice(0, 12)) {
    const clean = sanitizeProviderQueryCacheRecordForCloud({ uid, record: rawRecord });
    if (isCacheRecordExpired(clean.expiresAt)) continue;
    const cacheId = sanitizeFirestoreDocId(
      rawRecord.id || `${clean.providerId}_${clean.plate}_${clean.domain}`,
      'qcache'
    );
    const cacheRef = doc(db, 'users', uid, 'providerQueryCache', cacheId);
    const cachePath = `users/${uid}/providerQueryCache/${cacheId}`;

    try {
      const existingSnap = await getDoc(cacheRef);
      if (existingSnap.exists()) {
        await updateDoc(cacheRef, {
          vehicleId: clean.vehicleId,
          plate: clean.plate,
          providerName: clean.providerName,
          authorizedResult: clean.authorizedResult,
          queriedAt: clean.queriedAt,
          sourceUpdatedAt: clean.sourceUpdatedAt,
          verificationStatus: clean.verificationStatus,
          creditsConsumed: clean.creditsConsumed,
          queryCostCop: clean.queryCostCop,
          expiresAt: clean.expiresAt,
          retentionPolicyDays: clean.retentionPolicyDays,
          staleAfterAt: clean.staleAfterAt,
          triggerMode: clean.triggerMode,
          servedFromCache: clean.servedFromCache,
          deduplicatedReason: clean.deduplicatedReason,
          consentVersion: clean.consentVersion,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(cacheRef, {
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      savedAny = true;
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, cachePath);
      } catch {
        // Non-fatal per record
      }
    }
  }
  return savedAny;
}

/**
 * Permanently persists a One Pay purchase & payment receipt under `/users/{uid}/purchases/{transactionId}`
 * so transaction history, receipts, and acquired reports survive device switches and reinstalls.
 */
export async function syncOnePayPurchaseToCloud(
  uid: string,
  tx: OnePayTransactionRecord
): Promise<PersistedPurchasePayment | null> {
  if (!uid || !tx.transactionId) return null;
  const mapped = mapOnePayTransactionToPurchasePayment(uid, tx);
  if (!mapped.plate) return null;

  const docId = mapped.id;
  const purchaseRef = doc(db, 'users', uid, 'purchases', docId);
  const purchasePath = `users/${uid}/purchases/${docId}`;
  const nowIso = new Date().toISOString();

  // Strip local-only `id` key before writing to Firestore
  const { id: _docId, ...fields } = mapped;

  try {
    const snap = await getDoc(purchaseRef);
    if (snap.exists()) {
      const mutableFields: Record<string, unknown> = { ...fields };
      delete mutableFields.ownerId;
      await updateDoc(purchaseRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(purchaseRef, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      ...mapped,
      createdAt: tx.createdAt || nowIso,
      updatedAt: tx.updatedAt || nowIso,
    };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, purchasePath);
    } catch {
      // Non-fatal fallback
    }
    return null;
  }
}

export interface CrossDeviceRemoteProfileUpdate {
  rawDoc: Record<string, unknown>;
  updatedAtIso: string;
}

export interface CrossDeviceRemoteVehiclesUpdate {
  docs: Array<{ id: string; data: Record<string, unknown> }>;
  fromCache: boolean;
}

export interface CrossDeviceRemoteNotificationsUpdate {
  notifications: PersistedVehicleNotification[];
  fromCache: boolean;
}

/**
 * Attaches bounded real-time Firestore `onSnapshot` listeners for automatic cross-device sync
 * across Android, iOS, and Web without polling loops or quota waste:
 * - `/users/{uid}` (preferences, activeVehicleId, reminderLeadDays, reminderCategories, driverDocs, privacySettings)
 * - `/users/{uid}/vehicles` (where ownerId == uid, limit 25)
 * - `/users/{uid}/notifications` (where ownerId == uid, limit 60)
 */
export function subscribeToUserCrossDeviceSync(
  uid: string,
  callbacks: {
    onRemoteProfileUpdate: (update: CrossDeviceRemoteProfileUpdate) => void;
    onRemoteVehiclesUpdate: (update: CrossDeviceRemoteVehiclesUpdate) => void;
    onRemoteNotificationsUpdate?: (update: CrossDeviceRemoteNotificationsUpdate) => void;
  }
): () => void {
  const userPath = `users/${uid}`;
  const vehiclesPath = `users/${uid}/vehicles`;
  const notificationsPath = `users/${uid}/notifications`;

  const unsubUser = onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) return;
      // Skip local unconfirmed echoes to avoid sync loops
      if (snap.metadata.hasPendingWrites) return;
      const rawDoc = snap.data() as Record<string, unknown>;
      callbacks.onRemoteProfileUpdate({
        rawDoc,
        updatedAtIso: timestampToIso(rawDoc.updatedAt),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, userPath);
      } catch {
        // Tolerate offline listener pause gracefully
      }
    }
  );

  const vehiclesQuery = query(
    collection(db, 'users', uid, 'vehicles'),
    where('ownerId', '==', uid),
    limit(25)
  );

  const unsubVehicles = onSnapshot(
    vehiclesQuery,
    (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      const docs = snap.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
      callbacks.onRemoteVehiclesUpdate({
        docs,
        fromCache: snap.metadata.fromCache,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, vehiclesPath);
      } catch {
        // Tolerate offline listener pause gracefully
      }
    }
  );

  const notificationsQuery = query(
    collection(db, 'users', uid, 'notifications'),
    where('ownerId', '==', uid),
    limit(60)
  );

  const unsubNotifications = callbacks.onRemoteNotificationsUpdate
    ? onSnapshot(
        notificationsQuery,
        (snap) => {
          if (snap.metadata.hasPendingWrites) return;
          const notifications: PersistedVehicleNotification[] = snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ownerId: uid,
              vehicleId: String(data.vehicleId ?? ''),
              category:
                (data.category as PersistedVehicleNotification['category']) || 'document_change',
              dedupeKey: String(data.dedupeKey ?? d.id),
              title: String(data.title ?? ''),
              body: String(data.body ?? ''),
              severity: (data.severity as PersistedVehicleNotification['severity']) || 'gray',
              ...(typeof data.dueDate === 'string' && data.dueDate.trim()
                ? { dueDate: data.dueDate.trim().slice(0, 10) }
                : {}),
              ...(typeof data.leadDays === 'number' && Number.isFinite(data.leadDays)
                ? { leadDays: data.leadDays }
                : {}),
              read: Boolean(data.read),
              createdAt: timestampToIso(data.createdAt),
            };
          });
          callbacks.onRemoteNotificationsUpdate?.({
            notifications,
            fromCache: snap.metadata.fromCache,
          });
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, notificationsPath);
          } catch {
            // Tolerate offline listener pause gracefully
          }
        }
      )
    : null;

  return () => {
    try {
      unsubUser();
    } catch {
      // ignore
    }
    try {
      unsubVehicles();
    } catch {
      // ignore
    }
    if (unsubNotifications) {
      try {
        unsubNotifications();
      } catch {
        // ignore
      }
    }
  };
}

/**
 * Persists a saved Colombian traffic law article or favorite Troppi legal query
 * under `/users/{uid}/legalBookmarks/{bookmarkId}` (referencing the centralized KB).
 */
export async function saveLegalBookmarkToCloud(
  uid: string,
  input: {
    bookmarkId?: string;
    kind: 'article' | 'favorite_query';
    recordId?: string;
    normCitation: string;
    articleNumber?: string;
    question?: string;
    summary: string;
    officialSourceUrl: string;
    jurisdictionCity?: string;
  }
): Promise<UserLegalBookmark | null> {
  const sanitized = sanitizeLegalBookmarkPayload({ uid, ...input });
  const bookmarkPath = `users/${uid}/legalBookmarks/${sanitized.id}`;
  const ref = doc(db, 'users', uid, 'legalBookmarks', sanitized.id);
  const { id: _ignoreId, ...fields } = sanitized;
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        normCitation: fields.normCitation,
        ...(fields.articleNumber ? { articleNumber: fields.articleNumber } : {}),
        ...(fields.question ? { question: fields.question } : {}),
        summary: fields.summary,
        officialSourceUrl: fields.officialSourceUrl,
        jurisdictionCity: fields.jurisdictionCity,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const nowIso = new Date().toISOString();
    return {
      ...sanitized,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, bookmarkPath);
    } catch {
      // Non-fatal fallback
    }
    return null;
  }
}

export async function deleteLegalBookmarkFromCloud(
  uid: string,
  bookmarkId: string
): Promise<boolean> {
  const safeId = sanitizeFirestoreDocId(bookmarkId, 'leg');
  const bookmarkPath = `users/${uid}/legalBookmarks/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'legalBookmarks', safeId));
    return true;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.DELETE, bookmarkPath);
    } catch {
      // Non-fatal fallback
    }
    return false;
  }
}

/**
 * Persists a user-authorized legal draft, comparendo analysis, or traffic rights consultation
 * under `/users/{uid}/legalDocuments/{docId}` synchronized to the user's personal Google account.
 * Strictly enforces `submittedToAuthority: false` (Troppa never auto-files before authorities).
 */
export async function saveLegalProcedureDocToCloud(
  uid: string,
  input: {
    docId?: string;
    docCategory: UserLegalProcedureDoc['docCategory'];
    draftType?: LegalDraftDocumentType;
    title: string;
    authorityName?: string;
    city?: string;
    plate?: string;
    comparendoNumber?: string;
    infractionCode?: string;
    infractionDate?: string;
    summary: string;
    contentText: string;
    citationsSummary?: string[];
    officialSourceUrls?: string[];
    authorizedByUserAt?: string;
  }
): Promise<UserLegalProcedureDoc | null> {
  const sanitized = sanitizeLegalProcedureDocPayload({ uid, ...input });
  const docPath = `users/${uid}/legalDocuments/${sanitized.id}`;
  const ref = doc(db, 'users', uid, 'legalDocuments', sanitized.id);
  const { id: _ignoreId, ...fields } = sanitized;

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        title: fields.title,
        authorityName: fields.authorityName,
        city: fields.city,
        plate: fields.plate,
        comparendoNumber: fields.comparendoNumber,
        infractionCode: fields.infractionCode,
        infractionDate: fields.infractionDate,
        summary: fields.summary,
        contentText: fields.contentText,
        citationsSummary: fields.citationsSummary,
        officialSourceUrls: fields.officialSourceUrls,
        authorizedByUserAt: fields.authorizedByUserAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const nowIso = new Date().toISOString();
    return {
      ...sanitized,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    } catch {
      // Non-fatal fallback
    }
    return null;
  }
}

export async function deleteLegalProcedureDocFromCloud(
  uid: string,
  docId: string
): Promise<boolean> {
  const safeId = sanitizeFirestoreDocId(docId, 'ldoc');
  const docPath = `users/${uid}/legalDocuments/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'legalDocuments', safeId));
    return true;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    } catch {
      // Non-fatal fallback
    }
    return false;
  }
}


