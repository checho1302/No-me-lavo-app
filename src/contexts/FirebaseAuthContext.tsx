import React, {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  createAppleAuthProvider,
  db,
  FIREBASE_AUTH_CALLBACK_URL,
  FIREBASE_PROJECT_ID,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type { UserPreferences } from '../types/weather';
import {
  formatSocialAuthError,
  type AuthProviderKind,
} from '../utils/authErrorMessages';
import {
  areUserPreferencesEqual,
  buildNewUserProfilePayload,
  reconcileExistingUserOnLogin,
  sanitizeUserPreferences,
  type StoredUserProfile,
} from '../utils/userAccountLogic';
import {
  LEY_1581_CONSENT_VERSION,
  maskPlateForAudit,
  type IntegralVehicleDossier,
} from '../utils/vehicleLookupLogic';
import type { VirtualGarageState } from '../utils/garageLogic';
import {
  sanitizeCarImagesPersistedRef,
  sanitizeVehicle3DPersistedRef,
  type CarImagesPersistedRef,
  type Vehicle3DPersistedRef,
} from '../utils/carImagesNormalization';
import type { FinesStoreState } from '../utils/finesLogic';
import type { InsuranceStoreState } from '../utils/insuranceLogic';
import type { RtmPeritajeStoreState } from '../utils/rtmPeritajeLogic';
import type { DriverExtraDocs, TroppiActionId } from '../utils/troppiAssistantLogic';
import type { PlacApiFullBundle } from '../utils/placapiFullTypes';
import {
  DEFAULT_USER_PRIVACY_SETTINGS,
  reconstructGarageFromCloudDocs,
  sanitizeDriverDocs,
  sanitizePrivacySettings,
  type PersistedPdfReport,
  type PersistedPurchasePayment,
  type PersistedVehicleNotification,
  type UserPrivacySettings,
} from '../utils/cloudPersistenceLogic';
import type { OnePayTransactionRecord } from '../utils/onePayTypes';
import type {
  PrivateFileCategory,
  StoredFileManifestRecord,
} from '../utils/mediaStorageLogic';
import {
  deleteLegalProcedureDocFromCloud,
  loadFullUserCloudData,
  persistSelectedVehiclePreferenceToCloud,
  recordAuthorizedApiBundleToCloud,
  recordPremiumPdfReportToCloud,
  recordPremiumVehicleHistoryToCloud,
  recordProviderQueryCacheToCloud,
  saveLegalProcedureDocToCloud,
  subscribeToUserCrossDeviceSync,
  syncDriverDocsToCloud,
  syncFinesStoreToCloud,
  syncGarageStateToCloud,
  syncInsuranceStoreToCloud,
  syncNotificationsToCloud,
  syncOnePayPurchaseToCloud,
  syncPrivacySettingsToCloud,
  syncRtmStoreToCloud,
  syncTroppiConversationToCloud,
  type TroppaCloudSnapshot,
} from '../services/troppaCloudStore';
import type {
  LegalDraftDocumentType,
  UserLegalProcedureDoc,
} from '../utils/troppiLegalTypes';
import type { PremiumVehicleHistoryReport } from '../utils/premiumVehicleHistoryLogic';
import type { ProviderQueryCacheRecord } from '../utils/providerQueryCacheLogic';
import {
  sanitizeExpirationLeadDays,
  sanitizeReminderCategories,
  type ReminderNotificationPreferences,
} from '../utils/dashboardLiveConnectionLogic';
import {
  clearInMemoryMediaUrlCache,
  deletePrivateUserFile,
  ensureVehicleTransparentSideRender,
  resolvePrivateFileUrl,
  uploadPrivateUserFile,
  uploadUserRealVehiclePhoto,
} from '../services/troppaStorageService';
import {
  isUserProvidedVehiclePhoto,
  type VehicleImagePrioritySource,
  type VehicleSideImageSourceTag,
} from '../utils/vehicleSideImageLogic';
import {
  isOfflineOrTransientNetworkError,
  reconcileDriverDocs,
  reconcileFinesStore,
  reconcileGarageWithCloud,
  reconcileInsuranceStore,
  reconcileNotifications,
  reconcilePreferencesByTimestamp,
  reconcileRtmStore,
  type DeletedVehicleTombstone,
} from '../utils/crossDeviceSyncLogic';
import {
  isBrowserOnline,
  loadOfflineCachedSession,
  loadPendingSyncQueue,
  markPendingSyncOperationsCompleted,
  patchOfflineCachedSession,
  purgeAllLocalPrivateSessionData,
  queuePendingSyncMutation,
  saveOfflineCachedSession,
} from '../services/troppaOfflineSyncService';

const DEVICE_SESSION_KEY = 'nomelavo_secure_device_session_v1';
const LOCAL_PREFS_STORAGE_KEY = 'nomelavo_prefs_v2';
const PREFS_SYNC_DEBOUNCE_MS = 1200;
const DOMAIN_SYNC_DEBOUNCE_MS = 1100;

function readLocalPreferencesSnapshot(): Partial<UserPreferences> | null {
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

let ephemeralTabSessionId: string | null = null;

function getOrCreateDeviceSessionId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{16,64}$/.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    const created = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(DEVICE_SESSION_KEY, created);
    return created;
  } catch {
    if (!ephemeralTabSessionId) {
      const bytes = new Uint8Array(18);
      crypto.getRandomValues(bytes);
      ephemeralTabSessionId = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return ephemeralTabSessionId;
  }
}

export interface FirebaseAuthContextValue {
  user: User | null;
  userProfile: StoredUserProfile | null;
  profileLoading: boolean;
  cloudData: TroppaCloudSnapshot | null;
  cloudDataLoading: boolean;
  cloudSyncRevision: number;
  authReady: boolean;
  signingIn: boolean;
  signingInProvider: AuthProviderKind | null;
  authError: string | null;
  deviceSessionId: string;
  signInWithGoogle: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  clearAuthError: () => void;
  signOutUser: () => Promise<void>;
  getAuthHeaders: () => Promise<Record<string, string>>;
  syncUserPreferences: (nextPrefs: UserPreferences) => Promise<void>;
  syncReminderPreferences: (nextReminderPrefs: ReminderNotificationPreferences) => Promise<void>;
  selectActiveVehicleInCloud: (vehicleId: string, currentPrefs?: UserPreferences) => void;
  syncGarageToCloud: (nextGarage: VirtualGarageState, options?: { immediate?: boolean }) => void;
  syncDriverDocs: (nextDocs: DriverExtraDocs) => void;
  syncPrivacySettings: (nextPrivacy: UserPrivacySettings) => Promise<void>;
  syncFinesStore: (nextFines: FinesStoreState) => void;
  syncInsuranceStore: (nextInsurance: InsuranceStoreState) => void;
  syncRtmStore: (nextRtm: RtmPeritajeStoreState) => void;
  syncNotifications: (nextNotifications: PersistedVehicleNotification[]) => void;
  recordAuthorizedApiBundle: (params: {
    bundle: PlacApiFullBundle;
    vehicleId?: string;
    maskedOwnerDoc?: string;
  }) => Promise<void>;
  recordPremiumVehicleHistory: (report: PremiumVehicleHistoryReport) => Promise<boolean>;
  recordProviderQueryCache: (records: ProviderQueryCacheRecord[]) => Promise<boolean>;
  recordOnePayPurchase: (tx: OnePayTransactionRecord) => Promise<PersistedPurchasePayment | null>;
  recordPaymentConfirmationNotification: (params: {
    vehicleId?: string;
    plate: string;
    transactionId: string;
    receiptNumber?: string | null;
    reportNumber?: string | null;
    amountCop: number;
  }) => Promise<void>;
  recordPremiumPdfReport: (params: {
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
  }) => Promise<PersistedPdfReport | null>;
  syncTroppiConversation: (params: {
    conversationId: string;
    title: string;
    vehicleId?: string;
    plate?: string;
    turns: Array<{
      id?: string;
      role: 'user' | 'troppi';
      text: string;
      actionLabel?: string;
      actionId?: TroppiActionId;
      createdAt?: string;
    }>;
  }) => Promise<boolean>;
  saveLegalProcedureDoc: (params: {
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
  }) => Promise<UserLegalProcedureDoc | null>;
  deleteLegalProcedureDoc: (docId: string) => Promise<boolean>;
  uploadPrivateFile: (params: {
    vehicleId?: string | null;
    plate?: string;
    category: PrivateFileCategory;
    file: Blob;
    fileName: string;
    fileId?: string;
    renderKey?: string;
    removeBackground?: boolean;
  }) => Promise<{ record: StoredFileManifestRecord; temporaryUrl: string } | null>;
  resolvePrivateFile: (params: {
    storagePath: string;
    storageBackend?: StoredFileManifestRecord['storageBackend'];
    sha256Hex?: string;
  }) => Promise<string | null>;
  ensureVehicleSideRender: (params: {
    vehicleId: string;
    plate: string;
    vehicleType: 'carro' | 'moto';
    brand?: string;
    line?: string;
    model?: string;
    year?: string;
    color?: string;
    bodywork?: string;
    version?: string;
    generation?: string;
    powertrain?: 'combustion' | 'hibrido' | 'electrico';
    vehicleClassLabel?: string;
    displacementCc?: string;
    savedSideImageStoragePath?: string | null;
    savedSideImageSource?: VehicleSideImageSourceTag | null;
    savedImageVerificationStatus?: 'verified' | 'representative_unverified' | 'user_confirmed' | 'pending' | null;
    savedImageCreatedAt?: string | null;
    forceRegenerate?: boolean;
    sourceAssetUrl: string;
  }) => Promise<{
    url: string | null;
    imageSource: VehicleImagePrioritySource;
    isRepresentative: boolean;
    verificationStatus?: 'verified' | 'representative_unverified' | 'user_confirmed' | 'pending';
  } | null>;
  persistVehicleCarImagesRef: (params: {
    vehicleId: string;
    carImagesRef?: CarImagesPersistedRef | null;
    model3DRef?: Vehicle3DPersistedRef | null;
    upgradeGenericImageSource?: boolean;
  }) => Promise<boolean>;
  replaceVehicleWithUserPhoto: (params: {
    vehicleId: string;
    plate: string;
    file: Blob;
    fileName?: string;
    removeBackground?: boolean;
    vehicleColorHint?: string;
  }) => Promise<{
    record: StoredFileManifestRecord;
    temporaryUrl: string;
    storagePath: string;
  } | null>;
  clearUserVehiclePhoto: (params: { vehicleId: string }) => Promise<void>;
  deletePrivateFile: (params: {
    fileId: string;
    storagePath: string;
    storageBackend?: StoredFileManifestRecord['storageBackend'];
    sha256Hex?: string;
  }) => Promise<void>;
  syncDossierToFirestore: (dossier: IntegralVehicleDossier, isPrimary?: boolean) => Promise<void>;
  purgeFirestoreUserData: () => Promise<void>;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | null>(null);

export const FirebaseAuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<StoredUserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [cloudData, setCloudData] = useState<TroppaCloudSnapshot | null>(null);
  const [cloudDataLoading, setCloudDataLoading] = useState(false);
  const [cloudSyncRevision, setCloudSyncRevision] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const [signingInProvider, setSigningInProvider] = useState<AuthProviderKind | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [deviceSessionId] = useState<string>(() => getOrCreateDeviceSessionId());
  const signingIn = signingInProvider !== null;

  const userProfileRef = useRef<StoredUserProfile | null>(null);
  const cloudDataRef = useRef<TroppaCloudSnapshot | null>(null);
  const syncedSessionUidRef = useRef<string | null>(null);
  const inFlightSyncRef = useRef<Map<string, Promise<StoredUserProfile | null>>>(new Map());
  const inFlightQueueFlushRef = useRef<Map<string, Promise<void>>>(new Map());
  const liveSyncUnsubRef = useRef<(() => void) | null>(null);
  const lastForegroundRefreshMsRef = useRef<number>(0);
  const lastSyncedPrefsRef = useRef<UserPreferences | null>(null);
  const lastSyncedVehicleIdsRef = useRef<string[]>([]);
  const lastKnownVehiclesByIdRef = useRef<Map<string, { id: string; plate: string }>>(new Map());

  const prefsSyncTimerRef = useRef<number | null>(null);
  const garageSyncTimerRef = useRef<number | null>(null);
  const driverDocsSyncTimerRef = useRef<number | null>(null);
  const finesSyncTimerRef = useRef<number | null>(null);
  const insuranceSyncTimerRef = useRef<number | null>(null);
  const rtmSyncTimerRef = useRef<number | null>(null);
  const notificationsSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    userProfileRef.current = userProfile;
  }, [userProfile]);

  useEffect(() => {
    cloudDataRef.current = cloudData;
  }, [cloudData]);

  const clearAllSyncTimers = useCallback(() => {
    const timers = [
      prefsSyncTimerRef,
      garageSyncTimerRef,
      driverDocsSyncTimerRef,
      finesSyncTimerRef,
      insuranceSyncTimerRef,
      rtmSyncTimerRef,
      notificationsSyncTimerRef,
    ];
    for (const ref of timers) {
      if (ref.current !== null) {
        window.clearTimeout(ref.current);
        ref.current = null;
      }
    }
  }, []);

  const detachLiveCrossDeviceListeners = useCallback(() => {
    if (liveSyncUnsubRef.current) {
      try {
        liveSyncUnsubRef.current();
      } catch {
        // ignore cleanup error
      }
      liveSyncUnsubRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearAllSyncTimers();
      detachLiveCrossDeviceListeners();
    };
  }, [clearAllSyncTimers, detachLiveCrossDeviceListeners]);

  const getVehicleIdByPlateMap = useCallback((): Record<string, string> => {
    const map: Record<string, string> = {};
    const vehicles = cloudDataRef.current?.garageState.vehicles ?? [];
    for (const v of vehicles) {
      map[v.plate.toUpperCase()] = v.id;
    }
    return map;
  }, []);

  const updateKnownVehiclesIndex = useCallback((garage: VirtualGarageState) => {
    const nextMap = new Map<string, { id: string; plate: string }>();
    for (const v of garage.vehicles) {
      nextMap.set(v.id, { id: v.id, plate: v.plate });
    }
    lastKnownVehiclesByIdRef.current = nextMap;
  }, []);

  const persistOfflineMirror = useCallback(
    (
      uid: string,
      snapshot: TroppaCloudSnapshot,
      profile: StoredUserProfile | null,
      timestamps?: {
        activeVehicleUpdatedAt?: string | null;
        preferencesUpdatedAt?: string | null;
        driverDocsUpdatedAt?: string | null;
      }
    ) => {
      const existing = loadOfflineCachedSession(uid);
      saveOfflineCachedSession({
        version: 1,
        uid,
        cachedAt: new Date().toISOString(),
        userProfile: profile ?? existing?.userProfile ?? null,
        cloudData: snapshot,
        activeVehicleUpdatedAt:
          timestamps?.activeVehicleUpdatedAt ?? existing?.activeVehicleUpdatedAt ?? null,
        preferencesUpdatedAt:
          timestamps?.preferencesUpdatedAt ?? existing?.preferencesUpdatedAt ?? null,
        driverDocsUpdatedAt:
          timestamps?.driverDocsUpdatedAt ?? existing?.driverDocsUpdatedAt ?? null,
      });
    },
    []
  );

  /**
   * Conflict-safe flush of any mutations queued while offline.
   * Reconciles each pending mutation against the latest cloud snapshot before writing
   * so newer data from Android/iOS/other tabs is NEVER overwritten and zero duplicates are created.
   */
  const flushPendingOfflineQueue = useCallback(
    async (
      uid: string,
      latestCloudSnapshot?: TroppaCloudSnapshot | null
    ): Promise<TroppaCloudSnapshot | null> => {
      if (!isBrowserOnline()) return latestCloudSnapshot ?? cloudDataRef.current;
      const activeUser = auth.currentUser;
      if (!activeUser || !activeUser.emailVerified || activeUser.uid !== uid) {
        return latestCloudSnapshot ?? cloudDataRef.current;
      }

      const pending = loadPendingSyncQueue(uid);
      if (pending.length === 0) {
        return latestCloudSnapshot ?? cloudDataRef.current;
      }

      const existingFlight = inFlightQueueFlushRef.current.get(uid);
      if (existingFlight) {
        await existingFlight;
        return cloudDataRef.current;
      }

      let reconciledSnapshot: TroppaCloudSnapshot | null =
        latestCloudSnapshot ?? cloudDataRef.current;

      const task = (async () => {
        try {
          if (!reconciledSnapshot) {
            const prof = userProfileRef.current;
            reconciledSnapshot = await loadFullUserCloudData({
              uid,
              activeVehicleId: prof?.activeVehicleId,
              driverDocs: prof?.driverDocs,
              privacySettings: prof?.privacySettings,
            });
          }

          const completedIds: string[] = [];
          const cachedSession = loadOfflineCachedSession(uid);

          for (const op of pending) {
            if (!isBrowserOnline() || auth.currentUser?.uid !== uid) break;
            try {
              if (op.domain === 'garage') {
                const localGarage = op.payload as VirtualGarageState;
                const rec = reconcileGarageWithCloud({
                  cloud: reconciledSnapshot.garageState,
                  local: localGarage,
                  tombstones: op.tombstones,
                  cloudActiveVehicleUpdatedAt: userProfileRef.current?.updatedAt,
                  localActiveVehicleUpdatedAt: cachedSession?.activeVehicleUpdatedAt ?? op.updatedAt,
                });
                if (rec.hasLocalChangesToPush) {
                  const res = await syncGarageStateToCloud(
                    uid,
                    rec.merged,
                    rec.activeDeletedIds,
                    { respectNewerCloud: true }
                  );
                  if (res.hadOfflineError) continue;
                }
                reconciledSnapshot = {
                  ...reconciledSnapshot,
                  garageState: rec.merged,
                };
                lastSyncedVehicleIdsRef.current = rec.merged.vehicles.map((v) => v.id);
                updateKnownVehiclesIndex(rec.merged);
                completedIds.push(op.id);
              } else if (op.domain === 'preferences') {
                const localPrefs = sanitizeUserPreferences(op.payload as UserPreferences);
                const cloudPrefs =
                  userProfileRef.current?.preferences ?? lastSyncedPrefsRef.current ?? localPrefs;
                const rec = reconcilePreferencesByTimestamp({
                  cloud: cloudPrefs,
                  local: localPrefs,
                  cloudUpdatedAt: userProfileRef.current?.updatedAt,
                  localUpdatedAt: op.updatedAt,
                });
                if (rec.localWon) {
                  await updateDoc(doc(db, 'users', uid), {
                    preferences: rec.preferences,
                    pushEnabled: rec.preferences.pushEnabled,
                    updatedAt: serverTimestamp(),
                  });
                }
                lastSyncedPrefsRef.current = rec.preferences;
                setUserProfile((prev) =>
                  prev && prev.uid === uid
                    ? {
                        ...prev,
                        preferences: rec.preferences,
                        pushEnabled: rec.preferences.pushEnabled,
                      }
                    : prev
                );
                completedIds.push(op.id);
              } else if (op.domain === 'driverDocs') {
                const localDocs = sanitizeDriverDocs(op.payload as DriverExtraDocs);
                const rec = reconcileDriverDocs({
                  cloud: reconciledSnapshot.driverDocs,
                  local: localDocs,
                  cloudUpdatedAt: userProfileRef.current?.updatedAt,
                  localUpdatedAt: op.updatedAt,
                });
                if (rec.localWon) {
                  await syncDriverDocsToCloud(uid, rec.docs);
                }
                reconciledSnapshot = { ...reconciledSnapshot, driverDocs: rec.docs };
                completedIds.push(op.id);
              } else if (op.domain === 'privacySettings') {
                const sanitized = sanitizePrivacySettings(
                  op.payload as UserPrivacySettings,
                  DEFAULT_USER_PRIVACY_SETTINGS
                );
                await syncPrivacySettingsToCloud(uid, sanitized);
                reconciledSnapshot = { ...reconciledSnapshot, privacySettings: sanitized };
                completedIds.push(op.id);
              } else if (op.domain === 'fines') {
                const merged = reconcileFinesStore(
                  reconciledSnapshot.finesStore,
                  op.payload as FinesStoreState
                );
                await syncFinesStoreToCloud(uid, merged, getVehicleIdByPlateMap());
                reconciledSnapshot = { ...reconciledSnapshot, finesStore: merged };
                completedIds.push(op.id);
              } else if (op.domain === 'insurance') {
                const merged = reconcileInsuranceStore(
                  reconciledSnapshot.insuranceStore,
                  op.payload as InsuranceStoreState
                );
                await syncInsuranceStoreToCloud(uid, merged, getVehicleIdByPlateMap());
                reconciledSnapshot = { ...reconciledSnapshot, insuranceStore: merged };
                completedIds.push(op.id);
              } else if (op.domain === 'rtm') {
                const merged = reconcileRtmStore(
                  reconciledSnapshot.rtmStore,
                  op.payload as RtmPeritajeStoreState
                );
                await syncRtmStoreToCloud(uid, merged, getVehicleIdByPlateMap());
                reconciledSnapshot = { ...reconciledSnapshot, rtmStore: merged };
                completedIds.push(op.id);
              } else if (op.domain === 'notifications') {
                const merged = reconcileNotifications(
                  reconciledSnapshot.notifications,
                  op.payload as PersistedVehicleNotification[]
                );
                await syncNotificationsToCloud(uid, merged);
                reconciledSnapshot = { ...reconciledSnapshot, notifications: merged };
                completedIds.push(op.id);
              } else if (op.domain === 'troppi') {
                const p = op.payload as {
                  conversationId: string;
                  title: string;
                  vehicleId?: string;
                  plate?: string;
                  turns: Array<{
                    id?: string;
                    role: 'user' | 'troppi';
                    text: string;
                    actionLabel?: string;
                    actionId?: TroppiActionId;
                    createdAt?: string;
                  }>;
                };
                await syncTroppiConversationToCloud({
                  uid,
                  ...p,
                  privacySettings:
                    userProfileRef.current?.privacySettings ?? DEFAULT_USER_PRIVACY_SETTINGS,
                });
                completedIds.push(op.id);
              }
            } catch (err) {
              if (isOfflineOrTransientNetworkError(err)) {
                break;
              }
            }
          }

          if (completedIds.length > 0) {
            markPendingSyncOperationsCompleted(uid, completedIds);
          }

          if (reconciledSnapshot && auth.currentUser?.uid === uid) {
            cloudDataRef.current = reconciledSnapshot;
            setCloudData(reconciledSnapshot);
            setCloudSyncRevision((r) => r + 1);
            persistOfflineMirror(uid, reconciledSnapshot, userProfileRef.current);
          }
        } finally {
          inFlightQueueFlushRef.current.delete(uid);
        }
      })();

      inFlightQueueFlushRef.current.set(uid, task);
      await task;
      return reconciledSnapshot;
    },
    [getVehicleIdByPlateMap, persistOfflineMirror, updateKnownVehiclesIndex]
  );

  const hydrateCloudSnapshotForUser = useCallback(
    async (profile: StoredUserProfile) => {
      const uid = profile.uid;
      setCloudDataLoading(true);
      try {
        let snapshot = await loadFullUserCloudData({
          uid,
          activeVehicleId:
            profile.preferences.lastSelectedVehicleId || profile.activeVehicleId,
          driverDocs: profile.driverDocs,
          privacySettings: profile.privacySettings,
        });

        if (auth.currentUser?.uid !== uid) return;

        // Reconcile & flush any offline changes queued before reconnecting
        const pendingQueue = loadPendingSyncQueue(uid);
        if (pendingQueue.length > 0 && isBrowserOnline()) {
          const flushed = await flushPendingOfflineQueue(uid, snapshot);
          if (flushed) {
            snapshot = flushed;
          }
        } else if (pendingQueue.length > 0) {
          // Still offline: merge pending offline garage changes locally without losing cloud data
          const pendingGarageOp = pendingQueue.find((op) => op.domain === 'garage');
          if (pendingGarageOp) {
            const rec = reconcileGarageWithCloud({
              cloud: snapshot.garageState,
              local: pendingGarageOp.payload as VirtualGarageState,
              tombstones: pendingGarageOp.tombstones,
              cloudActiveVehicleUpdatedAt: profile.updatedAt,
              localActiveVehicleUpdatedAt: pendingGarageOp.updatedAt,
            });
            snapshot = { ...snapshot, garageState: rec.merged };
          }
        }

        if (auth.currentUser?.uid !== uid) return;

        lastSyncedVehicleIdsRef.current = snapshot.garageState.vehicles.map((v) => v.id);
        updateKnownVehiclesIndex(snapshot.garageState);
        cloudDataRef.current = snapshot;
        setCloudData(snapshot);
        setCloudSyncRevision((r) => r + 1);
        persistOfflineMirror(uid, snapshot, profile);

        // Non-blocking: archive Google profile photo into private WebP storage once per user
        const hasProfilePhoto = snapshot.filesManifest.some((f) => f.category === 'profile_photo');
        if (!hasProfilePhoto && profile.photoURL && isBrowserOnline()) {
          void (async () => {
            try {
              const resp = await fetch(profile.photoURL);
              if (!resp.ok) return;
              const blob = await resp.blob();
              if (!blob.type.startsWith('image/')) return;
              const uploaded = await uploadPrivateUserFile({
                uid,
                category: 'profile_photo',
                file: blob,
                fileName: 'avatar.webp',
                fileId: 'profile_avatar',
                removeBackground: false,
                existingManifest: snapshot.filesManifest,
              });
              setCloudData((prev) =>
                prev && prev.uid === uid
                  ? {
                      ...prev,
                      filesManifest: [
                        ...prev.filesManifest.filter((f) => f.id !== uploaded.record.id),
                        uploaded.record,
                      ],
                    }
                  : prev
              );
            } catch {
              // Non-fatal: Google photoURL may block CORS in some browsers; keep photoURL on profile
            }
          })();
        }
      } catch (err) {
        // Offline cold-start fallback: hydrate seamlessly from UID-scoped temporary offline cache
        if (isOfflineOrTransientNetworkError(err)) {
          const cached = loadOfflineCachedSession(uid);
          if (cached && auth.currentUser?.uid === uid) {
            lastSyncedVehicleIdsRef.current = cached.cloudData.garageState.vehicles.map(
              (v) => v.id
            );
            updateKnownVehiclesIndex(cached.cloudData.garageState);
            cloudDataRef.current = cached.cloudData;
            setCloudData(cached.cloudData);
            setCloudSyncRevision((r) => r + 1);
          }
        }
      } finally {
        setCloudDataLoading(false);
      }
    },
    [flushPendingOfflineQueue, persistOfflineMirror, updateKnownVehiclesIndex]
  );

  const ensureFirestoreUserProfile = useCallback(
    async (
      firebaseUser: User,
      options?: { forceRefresh?: boolean }
    ): Promise<StoredUserProfile | null> => {
      if (!firebaseUser.emailVerified) return null;

      const uid = firebaseUser.uid;
      if (
        !options?.forceRefresh &&
        syncedSessionUidRef.current === uid &&
        userProfileRef.current?.uid === uid
      ) {
        return userProfileRef.current;
      }

      const existingInFlight = inFlightSyncRef.current.get(uid);
      if (existingInFlight) {
        return existingInFlight;
      }

      const syncTask = (async (): Promise<StoredUserProfile | null> => {
        const userPath = `users/${uid}`;
        const userRef = doc(db, 'users', uid);
        setProfileLoading(true);
        let operation: OperationType = OperationType.GET;

        try {
          const snap = await getDoc(userRef);
          const localPreferences = readLocalPreferencesSnapshot();
          const nowIso = new Date().toISOString();

          if (!snap.exists()) {
            operation = OperationType.CREATE;
            const newProfilePayload = buildNewUserProfilePayload({
              authUser: {
                uid,
                displayName: firebaseUser.displayName,
                email: firebaseUser.email,
                photoURL: firebaseUser.photoURL,
              },
              localPreferences,
            });

            await setDoc(userRef, {
              ...newProfilePayload,
              createdAt: serverTimestamp(),
              lastLoginAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            const createdProfile: StoredUserProfile = {
              ...newProfilePayload,
              driverDocs: sanitizeDriverDocs(newProfilePayload.driverDocs),
              createdAt: nowIso,
              lastLoginAt: nowIso,
              updatedAt: nowIso,
            };

            syncedSessionUidRef.current = uid;
            lastSyncedPrefsRef.current = createdProfile.preferences;
            userProfileRef.current = createdProfile;
            setUserProfile(createdProfile);
            void hydrateCloudSnapshotForUser(createdProfile);
            return createdProfile;
          }

          operation = OperationType.UPDATE;
          const { patch, hydratedProfile, hydratedPreferences } =
            reconcileExistingUserOnLogin({
              existingDoc: snap.data() as Record<string, unknown>,
              authUser: {
                uid,
                displayName: firebaseUser.displayName,
                email: firebaseUser.email,
                photoURL: firebaseUser.photoURL,
              },
              localPreferences,
              nowIso,
            });

          await updateDoc(userRef, {
            ...patch,
            lastLoginAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          syncedSessionUidRef.current = uid;
          lastSyncedPrefsRef.current = hydratedPreferences;
          userProfileRef.current = hydratedProfile;
          setUserProfile(hydratedProfile);
          void hydrateCloudSnapshotForUser(hydratedProfile);
          return hydratedProfile;
        } catch (error) {
          // Offline cold-start recovery from UID-scoped temporary cache
          const cached = loadOfflineCachedSession(uid);
          if (cached?.userProfile && auth.currentUser?.uid === uid) {
            syncedSessionUidRef.current = uid;
            lastSyncedPrefsRef.current = cached.userProfile.preferences;
            userProfileRef.current = cached.userProfile;
            setUserProfile(cached.userProfile);
            lastSyncedVehicleIdsRef.current = cached.cloudData.garageState.vehicles.map(
              (v) => v.id
            );
            updateKnownVehiclesIndex(cached.cloudData.garageState);
            cloudDataRef.current = cached.cloudData;
            setCloudData(cached.cloudData);
            setCloudSyncRevision((r) => r + 1);
            return cached.userProfile;
          }
          try {
            handleFirestoreError(error, operation, userPath);
          } catch {
            // Keep app usable even if Firestore profile sync is temporarily offline
          }
          return null;
        } finally {
          inFlightSyncRef.current.delete(uid);
          setProfileLoading(false);
        }
      })();

      inFlightSyncRef.current.set(uid, syncTask);
      return syncTask;
    },
    [hydrateCloudSnapshotForUser, updateKnownVehiclesIndex]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        // Hydrate immediately from temporary offline cache if available (0 latency & offline-ready)
        if (nextUser.emailVerified) {
          const cached = loadOfflineCachedSession(nextUser.uid);
          if (cached && !cloudDataRef.current) {
            if (cached.userProfile) {
              lastSyncedPrefsRef.current = cached.userProfile.preferences;
              userProfileRef.current = cached.userProfile;
              setUserProfile(cached.userProfile);
            }
            lastSyncedVehicleIdsRef.current = cached.cloudData.garageState.vehicles.map(
              (v) => v.id
            );
            updateKnownVehiclesIndex(cached.cloudData.garageState);
            cloudDataRef.current = cached.cloudData;
            setCloudData(cached.cloudData);
            setCloudSyncRevision((r) => r + 1);
          }
        }
        void ensureFirestoreUserProfile(nextUser);
      } else {
        clearAllSyncTimers();
        detachLiveCrossDeviceListeners();
        clearInMemoryMediaUrlCache();
        syncedSessionUidRef.current = null;
        lastSyncedPrefsRef.current = null;
        lastSyncedVehicleIdsRef.current = [];
        lastKnownVehiclesByIdRef.current.clear();
        userProfileRef.current = null;
        cloudDataRef.current = null;
        setUserProfile(null);
        setCloudData(null);
        setCloudSyncRevision(0);
      }
    });
    return () => unsubscribe();
  }, [
    clearAllSyncTimers,
    detachLiveCrossDeviceListeners,
    ensureFirestoreUserProfile,
    updateKnownVehiclesIndex,
  ]);

  // Live cross-device synchronization (Android, iOS, Web) + automatic reconnection sync
  useEffect(() => {
    if (!user || !user.emailVerified) {
      detachLiveCrossDeviceListeners();
      return;
    }

    const uid = user.uid;
    detachLiveCrossDeviceListeners();

    liveSyncUnsubRef.current = subscribeToUserCrossDeviceSync(uid, {
      onRemoteProfileUpdate: ({ rawDoc, updatedAtIso }) => {
        if (auth.currentUser?.uid !== uid) return;
        const { hydratedProfile, hydratedPreferences } = reconcileExistingUserOnLogin({
          existingDoc: rawDoc,
          authUser: {
            uid,
            displayName: user.displayName,
            email: user.email,
            photoURL: user.photoURL,
          },
          localPreferences: userProfileRef.current?.preferences ?? null,
          nowIso: updatedAtIso,
        });

        const pending = loadPendingSyncQueue(uid);
        const pendingPrefOp = pending.find((op) => op.domain === 'preferences');
        const pendingDocsOp = pending.find((op) => op.domain === 'driverDocs');
        const pendingGarageOp = pending.find((op) => op.domain === 'garage');

        const finalPrefs = pendingPrefOp
          ? reconcilePreferencesByTimestamp({
              cloud: hydratedPreferences,
              local: pendingPrefOp.payload as UserPreferences,
              cloudUpdatedAt: updatedAtIso,
              localUpdatedAt: pendingPrefOp.updatedAt,
            }).preferences
          : hydratedPreferences;

        const finalDocs = pendingDocsOp
          ? reconcileDriverDocs({
              cloud: hydratedProfile.driverDocs,
              local: pendingDocsOp.payload as DriverExtraDocs,
              cloudUpdatedAt: updatedAtIso,
              localUpdatedAt: pendingDocsOp.updatedAt,
            }).docs
          : hydratedProfile.driverDocs;

        const nextProfile: StoredUserProfile = {
          ...hydratedProfile,
          preferences: finalPrefs,
          driverDocs: finalDocs,
          updatedAt: updatedAtIso,
        };

        lastSyncedPrefsRef.current = finalPrefs;
        userProfileRef.current = nextProfile;
        setUserProfile(nextProfile);

        // Propagate remote activeVehicleId & driverDocs into cloudData immediately
        if (cloudDataRef.current && cloudDataRef.current.uid === uid) {
          const currSnap = cloudDataRef.current;
          const remoteActiveId =
            nextProfile.preferences.lastSelectedVehicleId ||
            nextProfile.activeVehicleId ||
            null;
          const nextActiveId =
            !pendingGarageOp &&
            remoteActiveId &&
            currSnap.garageState.vehicles.some((v) => v.id === remoteActiveId)
              ? remoteActiveId
              : currSnap.garageState.activeVehicleId;

          const updatedSnap: TroppaCloudSnapshot = {
            ...currSnap,
            driverDocs: finalDocs,
            privacySettings: nextProfile.privacySettings,
            garageState: {
              ...currSnap.garageState,
              activeVehicleId: nextActiveId,
            },
          };
          cloudDataRef.current = updatedSnap;
          setCloudData(updatedSnap);
          setCloudSyncRevision((r) => r + 1);
          persistOfflineMirror(uid, updatedSnap, nextProfile);
        }
      },
      onRemoteVehiclesUpdate: ({ docs }) => {
        if (auth.currentUser?.uid !== uid) return;
        const currSnap = cloudDataRef.current;
        if (!currSnap || currSnap.uid !== uid) return;

        // Reconstruct remote vehicles preserving cached histories & side image paths (0 API calls)
        const reconstructedRemote = reconstructGarageFromCloudDocs({
          vehicleDocs: docs,
          activeVehicleId:
            userProfileRef.current?.preferences.lastSelectedVehicleId ||
            userProfileRef.current?.activeVehicleId ||
            currSnap.garageState.activeVehicleId,
          vehicleHistories: currSnap.vehicleHistories.map((h) => ({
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
          filesManifest: currSnap.filesManifest.map((f) => ({
            vehicleId: f.vehicleId,
            plate: f.plate,
            category: f.category,
            storagePath: f.storagePath,
          })),
        });

        // If there are pending offline garage edits, reconcile safely so newer offline edits aren't overwritten
        const pendingGarageOp = loadPendingSyncQueue(uid).find((op) => op.domain === 'garage');
        const nextGarage = pendingGarageOp
          ? reconcileGarageWithCloud({
              cloud: reconstructedRemote,
              local: pendingGarageOp.payload as VirtualGarageState,
              tombstones: pendingGarageOp.tombstones,
              cloudActiveVehicleUpdatedAt: userProfileRef.current?.updatedAt,
              localActiveVehicleUpdatedAt: pendingGarageOp.updatedAt,
            }).merged
          : reconstructedRemote;

        const updatedSnap: TroppaCloudSnapshot = {
          ...currSnap,
          garageState: nextGarage,
          loadedAt: new Date().toISOString(),
        };
        lastSyncedVehicleIdsRef.current = nextGarage.vehicles.map((v) => v.id);
        updateKnownVehiclesIndex(nextGarage);
        cloudDataRef.current = updatedSnap;
        setCloudData(updatedSnap);
        setCloudSyncRevision((r) => r + 1);
        persistOfflineMirror(uid, updatedSnap, userProfileRef.current);
      },
      onRemoteNotificationsUpdate: ({ notifications: remoteNotifs }) => {
        if (auth.currentUser?.uid !== uid) return;
        const currSnap = cloudDataRef.current;
        if (!currSnap || currSnap.uid !== uid) return;

        const merged = reconcileNotifications(currSnap.notifications, remoteNotifs);
        const prevSig = currSnap.notifications
          .map((n) => `${n.id}:${n.read ? 1 : 0}`)
          .sort()
          .join('|');
        const nextSig = merged
          .map((n) => `${n.id}:${n.read ? 1 : 0}`)
          .sort()
          .join('|');
        if (prevSig === nextSig) return;

        const updatedSnap: TroppaCloudSnapshot = {
          ...currSnap,
          notifications: merged,
          loadedAt: new Date().toISOString(),
        };
        cloudDataRef.current = updatedSnap;
        setCloudData(updatedSnap);
        setCloudSyncRevision((r) => r + 1);
        persistOfflineMirror(uid, updatedSnap, userProfileRef.current);
      },
    });

    const handleOnlineReconnect = () => {
      if (auth.currentUser?.uid !== uid) return;
      void (async () => {
        const prof = await ensureFirestoreUserProfile(user, { forceRefresh: true });
        await flushPendingOfflineQueue(uid);
        if (prof) {
          await hydrateCloudSnapshotForUser(prof);
        }
      })();
    };

    const handleVisibilityResume = () => {
      if (document.visibilityState !== 'visible') return;
      if (!isBrowserOnline() || auth.currentUser?.uid !== uid) return;
      const now = Date.now();
      const hasPending = loadPendingSyncQueue(uid).length > 0;
      if (!hasPending && now - lastForegroundRefreshMsRef.current < 30_000) {
        return;
      }
      lastForegroundRefreshMsRef.current = now;
      void (async () => {
        await flushPendingOfflineQueue(uid);
        if (userProfileRef.current) {
          await hydrateCloudSnapshotForUser(userProfileRef.current);
        }
      })();
    };

    window.addEventListener('online', handleOnlineReconnect);
    document.addEventListener('visibilitychange', handleVisibilityResume);

    return () => {
      detachLiveCrossDeviceListeners();
      window.removeEventListener('online', handleOnlineReconnect);
      document.removeEventListener('visibilitychange', handleVisibilityResume);
    };
  }, [
    user,
    detachLiveCrossDeviceListeners,
    ensureFirestoreUserProfile,
    flushPendingOfflineQueue,
    hydrateCloudSnapshotForUser,
    persistOfflineMirror,
    updateKnownVehiclesIndex,
  ]);

  const runSocialPopupSignIn = useCallback(
    async (providerKind: AuthProviderKind) => {
      setSigningInProvider(providerKind);
      setAuthError(null);
      try {
        const provider =
          providerKind === 'apple' ? createAppleAuthProvider() : googleProvider;
        const result = await signInWithPopup(auth, provider);
        if (result.user) {
          await ensureFirestoreUserProfile(result.user, { forceRefresh: true });
        }
      } catch (error) {
        const formatted = formatSocialAuthError(error, providerKind, {
          projectId: FIREBASE_PROJECT_ID,
          callbackUrl: FIREBASE_AUTH_CALLBACK_URL,
        });
        if (formatted.shouldDisplay) {
          setAuthError(formatted.message);
        }
      } finally {
        setSigningInProvider(null);
      }
    },
    [ensureFirestoreUserProfile]
  );

  const signInWithGoogle = useCallback(
    () => runSocialPopupSignIn('google'),
    [runSocialPopupSignIn]
  );

  const signInWithApple = useCallback(
    () => runSocialPopupSignIn('apple'),
    [runSocialPopupSignIn]
  );

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const pendingGarageSyncRef = useRef<{
    uid: string;
    garage: VirtualGarageState;
    tombstones: DeletedVehicleTombstone[];
  } | null>(null);

  const computeDeletedVehicleTombstones = useCallback(
    (nextGarage: VirtualGarageState): DeletedVehicleTombstone[] => {
      const nextIdSet = new Set(nextGarage.vehicles.map((v) => v.id));
      const nextPlateSet = new Set(nextGarage.vehicles.map((v) => v.plate.toUpperCase()));
      const nowIso = new Date().toISOString();
      const tombstones: DeletedVehicleTombstone[] = [];
      for (const prev of lastKnownVehiclesByIdRef.current.values()) {
        if (!nextIdSet.has(prev.id) && !nextPlateSet.has(prev.plate.toUpperCase())) {
          tombstones.push({
            vehicleId: prev.id,
            plate: prev.plate,
            deletedAt: nowIso,
          });
        }
      }
      return tombstones;
    },
    []
  );

  const flushGarageSyncNow = useCallback(
    async (
      targetUid: string,
      nextGarage: VirtualGarageState,
      tombstones: DeletedVehicleTombstone[] = []
    ) => {
      const activeUser = auth.currentUser;
      if (!activeUser || !activeUser.emailVerified || activeUser.uid !== targetUid) return;

      const nowIso = new Date().toISOString();
      // Always update local temporary offline cache immediately
      if (cloudDataRef.current && cloudDataRef.current.uid === targetUid) {
        const updatedSnap: TroppaCloudSnapshot = {
          ...cloudDataRef.current,
          garageState: nextGarage,
        };
        cloudDataRef.current = updatedSnap;
        setCloudData(updatedSnap);
        persistOfflineMirror(targetUid, updatedSnap, userProfileRef.current, {
          activeVehicleUpdatedAt: nowIso,
        });
      }

      if (!isBrowserOnline()) {
        queuePendingSyncMutation({
          uid: targetUid,
          domain: 'garage',
          entityKey: 'garage',
          payload: nextGarage,
          updatedAt: nowIso,
          tombstones,
        });
        updateKnownVehiclesIndex(nextGarage);
        return;
      }

      await ensureFirestoreUserProfile(activeUser);
      const prevIds = Array.from(
        new Set([...lastSyncedVehicleIdsRef.current, ...tombstones.map((t) => t.vehicleId)])
      );
      const result = await syncGarageStateToCloud(targetUid, nextGarage, prevIds);
      if (result.hadOfflineError) {
        queuePendingSyncMutation({
          uid: targetUid,
          domain: 'garage',
          entityKey: 'garage',
          payload: nextGarage,
          updatedAt: nowIso,
          tombstones,
        });
        updateKnownVehiclesIndex(nextGarage);
        return;
      }

      lastSyncedVehicleIdsRef.current = nextGarage.vehicles.map((v) => v.id);
      updateKnownVehiclesIndex(nextGarage);
      if (
        pendingGarageSyncRef.current?.uid === targetUid &&
        pendingGarageSyncRef.current?.garage === nextGarage
      ) {
        pendingGarageSyncRef.current = null;
      }
      setUserProfile((prev) => {
        if (!prev || prev.uid !== targetUid) return prev;
        const nextActiveId = nextGarage.activeVehicleId ?? '';
        const nextPrefs = sanitizeUserPreferences({
          ...prev.preferences,
          lastSelectedVehicleId: nextActiveId || undefined,
        });
        const updatedProfile: StoredUserProfile = {
          ...prev,
          activeVehicleId: nextActiveId,
          preferences: nextPrefs,
          updatedAt: nowIso,
        };
        userProfileRef.current = updatedProfile;
        lastSyncedPrefsRef.current = nextPrefs;
        return updatedProfile;
      });
    },
    [ensureFirestoreUserProfile, persistOfflineMirror, updateKnownVehiclesIndex]
  );

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    const previousUid = auth.currentUser?.uid ?? user?.uid ?? null;

    // 1. Flush any pending mutations BEFORE clearing timers & signing out (when online)
    const pendingGarage = pendingGarageSyncRef.current;
    if (pendingGarage) {
      pendingGarageSyncRef.current = null;
      if (garageSyncTimerRef.current !== null) {
        window.clearTimeout(garageSyncTimerRef.current);
        garageSyncTimerRef.current = null;
      }
      if (isBrowserOnline()) {
        try {
          await flushGarageSyncNow(
            pendingGarage.uid,
            pendingGarage.garage,
            pendingGarage.tombstones
          );
        } catch {
          // Non-fatal flush error; still proceed with sign-out
        }
      }
    }
    if (previousUid && isBrowserOnline()) {
      try {
        await flushPendingOfflineQueue(previousUid);
      } catch {
        // Non-fatal; proceed with sign-out
      }
    }

    clearAllSyncTimers();
    detachLiveCrossDeviceListeners();

    try {
      // 2. Sign out strictly terminates the active session WITHOUT deleting any Firestore or Storage cloud records
      await signOut(auth);
      // 3. Erase ALL private local session data on this device (localStorage, offline cache, queue, Cache API, IndexedDB vault)
      await purgeAllLocalPrivateSessionData(previousUid);
      syncedSessionUidRef.current = null;
      lastSyncedPrefsRef.current = null;
      lastSyncedVehicleIdsRef.current = [];
      lastKnownVehiclesByIdRef.current.clear();
      userProfileRef.current = null;
      cloudDataRef.current = null;
      setUserProfile(null);
      setCloudData(null);
      setCloudSyncRevision(0);
    } catch {
      setAuthError('Error al cerrar sesión.');
    }
  }, [
    user?.uid,
    clearAllSyncTimers,
    detachLiveCrossDeviceListeners,
    flushGarageSyncNow,
    flushPendingOfflineQueue,
  ]);

  const syncUserPreferences = useCallback(
    async (nextPrefs: UserPreferences) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;

      const sanitized = sanitizeUserPreferences(nextPrefs);
      if (areUserPreferencesEqual(lastSyncedPrefsRef.current, sanitized)) {
        return;
      }

      if (prefsSyncTimerRef.current !== null) {
        window.clearTimeout(prefsSyncTimerRef.current);
      }

      const targetUid = current.uid;
      const nowIso = new Date().toISOString();
      patchOfflineCachedSession(targetUid, (prev) => ({
        ...prev,
        preferencesUpdatedAt: nowIso,
        userProfile: prev.userProfile
          ? { ...prev.userProfile, preferences: sanitized, pushEnabled: sanitized.pushEnabled }
          : prev.userProfile,
      }));

      if (!isBrowserOnline()) {
        queuePendingSyncMutation({
          uid: targetUid,
          domain: 'preferences',
          entityKey: 'preferences',
          payload: sanitized,
          updatedAt: nowIso,
        });
        return;
      }

      prefsSyncTimerRef.current = window.setTimeout(() => {
        prefsSyncTimerRef.current = null;
        void (async () => {
          const activeUser = auth.currentUser;
          if (!activeUser || !activeUser.emailVerified || activeUser.uid !== targetUid) {
            return;
          }
          if (areUserPreferencesEqual(lastSyncedPrefsRef.current, sanitized)) {
            return;
          }

          if (!isBrowserOnline()) {
            queuePendingSyncMutation({
              uid: targetUid,
              domain: 'preferences',
              entityKey: 'preferences',
              payload: sanitized,
              updatedAt: nowIso,
            });
            return;
          }

          await ensureFirestoreUserProfile(activeUser);

          const userPath = `users/${targetUid}`;
          const userRef = doc(db, 'users', targetUid);
          try {
            await updateDoc(userRef, {
              preferences: sanitized,
              pushEnabled: sanitized.pushEnabled,
              updatedAt: serverTimestamp(),
            });
            lastSyncedPrefsRef.current = sanitized;
            setUserProfile((prev) =>
              prev && prev.uid === targetUid
                ? {
                    ...prev,
                    preferences: sanitized,
                    pushEnabled: sanitized.pushEnabled,
                    updatedAt: new Date().toISOString(),
                  }
                : prev
            );
          } catch (error) {
            if (isOfflineOrTransientNetworkError(error)) {
              queuePendingSyncMutation({
                uid: targetUid,
                domain: 'preferences',
                entityKey: 'preferences',
                payload: sanitized,
                updatedAt: nowIso,
              });
              return;
            }
            try {
              handleFirestoreError(error, OperationType.UPDATE, userPath);
            } catch {
              // Non-fatal fallback
            }
          }
        })();
      }, PREFS_SYNC_DEBOUNCE_MS);
    },
    [ensureFirestoreUserProfile]
  );

  /**
   * Switches the active vehicle in Troppa with a single lightweight Firestore update on `/users/{uid}`
   * (`activeVehicleId` + `preferences.lastSelectedVehicleId`) — zero vehicle subcollection rewrites
   * and zero external API calls.
   */
  const selectActiveVehicleInCloud = useCallback(
    (vehicleId: string, currentPrefs?: UserPreferences) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      const targetUid = current.uid;
      const nowIso = new Date().toISOString();

      const basePrefs =
        currentPrefs ??
        userProfileRef.current?.preferences ??
        lastSyncedPrefsRef.current ??
        sanitizeUserPreferences(null);

      const nextPrefs = sanitizeUserPreferences({
        ...basePrefs,
        lastSelectedVehicleId: vehicleId || undefined,
      });

      // Immediately update local in-memory profile & cloudData mirror (0 API calls)
      if (userProfileRef.current && userProfileRef.current.uid === targetUid) {
        const updatedProfile: StoredUserProfile = {
          ...userProfileRef.current,
          activeVehicleId: vehicleId,
          preferences: nextPrefs,
          updatedAt: nowIso,
        };
        userProfileRef.current = updatedProfile;
        lastSyncedPrefsRef.current = nextPrefs;
        setUserProfile(updatedProfile);
      }

      if (cloudDataRef.current && cloudDataRef.current.uid === targetUid) {
        const nextGarage: VirtualGarageState = {
          ...cloudDataRef.current.garageState,
          activeVehicleId: vehicleId || null,
        };
        const updatedSnap: TroppaCloudSnapshot = {
          ...cloudDataRef.current,
          garageState: nextGarage,
        };
        cloudDataRef.current = updatedSnap;
        setCloudData(updatedSnap);
        persistOfflineMirror(targetUid, updatedSnap, userProfileRef.current, {
          activeVehicleUpdatedAt: nowIso,
        });
      } else {
        patchOfflineCachedSession(targetUid, (prev) => ({
          ...prev,
          activeVehicleUpdatedAt: nowIso,
          preferencesUpdatedAt: nowIso,
          userProfile: prev.userProfile
            ? { ...prev.userProfile, activeVehicleId: vehicleId, preferences: nextPrefs }
            : prev.userProfile,
          cloudData: {
            ...prev.cloudData,
            garageState: {
              ...prev.cloudData.garageState,
              activeVehicleId: vehicleId || null,
            },
          },
        }));
      }

      if (!isBrowserOnline()) {
        queuePendingSyncMutation({
          uid: targetUid,
          domain: 'preferences',
          entityKey: 'preferences',
          payload: nextPrefs,
          updatedAt: nowIso,
        });
        return;
      }

      void (async () => {
        const activeUser = auth.currentUser;
        if (!activeUser || !activeUser.emailVerified || activeUser.uid !== targetUid) return;
        await ensureFirestoreUserProfile(activeUser);
        const res = await persistSelectedVehiclePreferenceToCloud(
          targetUid,
          vehicleId,
          nextPrefs
        );
        if (res.hadOfflineError) {
          queuePendingSyncMutation({
            uid: targetUid,
            domain: 'preferences',
            entityKey: 'preferences',
            payload: nextPrefs,
            updatedAt: nowIso,
          });
        }
      })();
    },
    [ensureFirestoreUserProfile, persistOfflineMirror]
  );

  const syncGarageToCloud = useCallback(
    (nextGarage: VirtualGarageState, options?: { immediate?: boolean }) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      const targetUid = current.uid;

      const tombstones = computeDeletedVehicleTombstones(nextGarage);
      const mergedTombstones = [
        ...(pendingGarageSyncRef.current?.uid === targetUid
          ? pendingGarageSyncRef.current.tombstones
          : []),
        ...tombstones,
      ];

      pendingGarageSyncRef.current = {
        uid: targetUid,
        garage: nextGarage,
        tombstones: mergedTombstones,
      };
      updateKnownVehiclesIndex(nextGarage);

      // Persist immediately to temporary offline mirror so offline reloads preserve all changes
      const nowIso = new Date().toISOString();
      patchOfflineCachedSession(targetUid, (prev) => ({
        ...prev,
        activeVehicleUpdatedAt: nowIso,
        cloudData: { ...prev.cloudData, garageState: nextGarage },
      }));

      if (garageSyncTimerRef.current !== null) {
        window.clearTimeout(garageSyncTimerRef.current);
        garageSyncTimerRef.current = null;
      }

      if (!isBrowserOnline()) {
        queuePendingSyncMutation({
          uid: targetUid,
          domain: 'garage',
          entityKey: 'garage',
          payload: nextGarage,
          updatedAt: nowIso,
          tombstones: mergedTombstones,
        });
        return;
      }

      if (options?.immediate) {
        void flushGarageSyncNow(targetUid, nextGarage, mergedTombstones);
        return;
      }

      garageSyncTimerRef.current = window.setTimeout(() => {
        garageSyncTimerRef.current = null;
        void flushGarageSyncNow(targetUid, nextGarage, mergedTombstones);
      }, DOMAIN_SYNC_DEBOUNCE_MS);
    },
    [computeDeletedVehicleTombstones, flushGarageSyncNow, updateKnownVehiclesIndex]
  );

  const syncDriverDocs = useCallback(
    (nextDocs: DriverExtraDocs) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      const targetUid = current.uid;
      const sanitized = sanitizeDriverDocs(nextDocs);
      const nowIso = new Date().toISOString();

      patchOfflineCachedSession(targetUid, (prev) => ({
        ...prev,
        driverDocsUpdatedAt: nowIso,
        cloudData: { ...prev.cloudData, driverDocs: sanitized },
      }));

      if (!isBrowserOnline()) {
        queuePendingSyncMutation({
          uid: targetUid,
          domain: 'driverDocs',
          entityKey: 'driverDocs',
          payload: sanitized,
          updatedAt: nowIso,
        });
        return;
      }

      if (driverDocsSyncTimerRef.current !== null) {
        window.clearTimeout(driverDocsSyncTimerRef.current);
      }
      driverDocsSyncTimerRef.current = window.setTimeout(() => {
        driverDocsSyncTimerRef.current = null;
        void (async () => {
          const activeUser = auth.currentUser;
          if (!activeUser || !activeUser.emailVerified || activeUser.uid !== targetUid) return;
          if (!isBrowserOnline()) {
            queuePendingSyncMutation({
              uid: targetUid,
              domain: 'driverDocs',
              entityKey: 'driverDocs',
              payload: sanitized,
              updatedAt: nowIso,
            });
            return;
          }
          await ensureFirestoreUserProfile(activeUser);
          await syncDriverDocsToCloud(targetUid, sanitized);
          setCloudData((prev) =>
            prev && prev.uid === targetUid ? { ...prev, driverDocs: sanitized } : prev
          );
          setUserProfile((prev) =>
            prev && prev.uid === targetUid ? { ...prev, driverDocs: sanitized } : prev
          );
        })();
      }, DOMAIN_SYNC_DEBOUNCE_MS);
    },
    [ensureFirestoreUserProfile]
  );

  const syncPrivacySettings = useCallback(
    async (nextPrivacy: UserPrivacySettings) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      const sanitized = sanitizePrivacySettings(nextPrivacy, DEFAULT_USER_PRIVACY_SETTINGS);
      const nowIso = new Date().toISOString();

      patchOfflineCachedSession(current.uid, (prev) => ({
        ...prev,
        cloudData: { ...prev.cloudData, privacySettings: sanitized },
      }));

      if (!isBrowserOnline()) {
        queuePendingSyncMutation({
          uid: current.uid,
          domain: 'privacySettings',
          entityKey: 'privacySettings',
          payload: sanitized,
          updatedAt: nowIso,
        });
        setUserProfile((prev) =>
          prev && prev.uid === current.uid ? { ...prev, privacySettings: sanitized } : prev
        );
        setCloudData((prev) =>
          prev && prev.uid === current.uid ? { ...prev, privacySettings: sanitized } : prev
        );
        return;
      }

      await ensureFirestoreUserProfile(current);
      await syncPrivacySettingsToCloud(current.uid, sanitized);
      setUserProfile((prev) =>
        prev && prev.uid === current.uid ? { ...prev, privacySettings: sanitized } : prev
      );
      setCloudData((prev) =>
        prev && prev.uid === current.uid ? { ...prev, privacySettings: sanitized } : prev
      );
    },
    [ensureFirestoreUserProfile]
  );

  const syncReminderPreferences = useCallback(
    async (nextReminderPrefs: ReminderNotificationPreferences) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      const targetUid = current.uid;
      const sanitizedLeadDays = sanitizeExpirationLeadDays(nextReminderPrefs.reminderLeadDays);
      const sanitizedCategories = sanitizeReminderCategories(nextReminderPrefs.reminderCategories);
      const pushEnabled = Boolean(nextReminderPrefs.pushEnabled);
      const nowIso = new Date().toISOString();

      setUserProfile((prev) => {
        if (!prev || prev.uid !== targetUid) return prev;
        const updated: StoredUserProfile = {
          ...prev,
          reminderLeadDays: sanitizedLeadDays,
          reminderCategories: sanitizedCategories,
          pushEnabled,
          updatedAt: nowIso,
        };
        userProfileRef.current = updated;
        return updated;
      });

      patchOfflineCachedSession(targetUid, (prev) => ({
        ...prev,
        userProfile: prev.userProfile
          ? {
              ...prev.userProfile,
              reminderLeadDays: sanitizedLeadDays,
              reminderCategories: sanitizedCategories,
              pushEnabled,
              updatedAt: nowIso,
            }
          : prev.userProfile,
      }));

      if (!isBrowserOnline()) return;

      const userPath = `users/${targetUid}`;
      try {
        await ensureFirestoreUserProfile(current);
        await updateDoc(doc(db, 'users', targetUid), {
          reminderLeadDays: sanitizedLeadDays,
          reminderCategories: sanitizedCategories,
          pushEnabled,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, userPath);
        } catch {
          // non-fatal
        }
      }
    },
    [ensureFirestoreUserProfile]
  );

  const syncFinesStore = useCallback(
    (nextFines: FinesStoreState) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      const targetUid = current.uid;
      const nowIso = new Date().toISOString();

      patchOfflineCachedSession(targetUid, (prev) => ({
        ...prev,
        cloudData: { ...prev.cloudData, finesStore: nextFines },
      }));

      if (!isBrowserOnline()) {
        queuePendingSyncMutation({
          uid: targetUid,
          domain: 'fines',
          entityKey: 'fines',
          payload: nextFines,
          updatedAt: nowIso,
        });
        return;
      }

      if (finesSyncTimerRef.current !== null) {
        window.clearTimeout(finesSyncTimerRef.current);
      }
      finesSyncTimerRef.current = window.setTimeout(() => {
        finesSyncTimerRef.current = null;
        void (async () => {
          const activeUser = auth.currentUser;
          if (!activeUser || !activeUser.emailVerified || activeUser.uid !== targetUid) return;
          if (!isBrowserOnline()) {
            queuePendingSyncMutation({
              uid: targetUid,
              domain: 'fines',
              entityKey: 'fines',
              payload: nextFines,
              updatedAt: nowIso,
            });
            return;
          }
          await ensureFirestoreUserProfile(activeUser);
          await syncFinesStoreToCloud(targetUid, nextFines, getVehicleIdByPlateMap());
          setCloudData((prev) =>
            prev && prev.uid === targetUid ? { ...prev, finesStore: nextFines } : prev
          );
        })();
      }, DOMAIN_SYNC_DEBOUNCE_MS);
    },
    [ensureFirestoreUserProfile, getVehicleIdByPlateMap]
  );

  const syncInsuranceStore = useCallback(
    (nextInsurance: InsuranceStoreState) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      const targetUid = current.uid;
      const nowIso = new Date().toISOString();

      patchOfflineCachedSession(targetUid, (prev) => ({
        ...prev,
        cloudData: { ...prev.cloudData, insuranceStore: nextInsurance },
      }));

      if (!isBrowserOnline()) {
        queuePendingSyncMutation({
          uid: targetUid,
          domain: 'insurance',
          entityKey: 'insurance',
          payload: nextInsurance,
          updatedAt: nowIso,
        });
        return;
      }

      if (insuranceSyncTimerRef.current !== null) {
        window.clearTimeout(insuranceSyncTimerRef.current);
      }
      insuranceSyncTimerRef.current = window.setTimeout(() => {
        insuranceSyncTimerRef.current = null;
        void (async () => {
          const activeUser = auth.currentUser;
          if (!activeUser || !activeUser.emailVerified || activeUser.uid !== targetUid) return;
          if (!isBrowserOnline()) {
            queuePendingSyncMutation({
              uid: targetUid,
              domain: 'insurance',
              entityKey: 'insurance',
              payload: nextInsurance,
              updatedAt: nowIso,
            });
            return;
          }
          await ensureFirestoreUserProfile(activeUser);
          await syncInsuranceStoreToCloud(targetUid, nextInsurance, getVehicleIdByPlateMap());
          setCloudData((prev) =>
            prev && prev.uid === targetUid ? { ...prev, insuranceStore: nextInsurance } : prev
          );
        })();
      }, DOMAIN_SYNC_DEBOUNCE_MS);
    },
    [ensureFirestoreUserProfile, getVehicleIdByPlateMap]
  );

  const syncRtmStore = useCallback(
    (nextRtm: RtmPeritajeStoreState) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      const targetUid = current.uid;
      const nowIso = new Date().toISOString();

      patchOfflineCachedSession(targetUid, (prev) => ({
        ...prev,
        cloudData: { ...prev.cloudData, rtmStore: nextRtm },
      }));

      if (!isBrowserOnline()) {
        queuePendingSyncMutation({
          uid: targetUid,
          domain: 'rtm',
          entityKey: 'rtm',
          payload: nextRtm,
          updatedAt: nowIso,
        });
        return;
      }

      if (rtmSyncTimerRef.current !== null) {
        window.clearTimeout(rtmSyncTimerRef.current);
      }
      rtmSyncTimerRef.current = window.setTimeout(() => {
        rtmSyncTimerRef.current = null;
        void (async () => {
          const activeUser = auth.currentUser;
          if (!activeUser || !activeUser.emailVerified || activeUser.uid !== targetUid) return;
          if (!isBrowserOnline()) {
            queuePendingSyncMutation({
              uid: targetUid,
              domain: 'rtm',
              entityKey: 'rtm',
              payload: nextRtm,
              updatedAt: nowIso,
            });
            return;
          }
          await ensureFirestoreUserProfile(activeUser);
          await syncRtmStoreToCloud(targetUid, nextRtm, getVehicleIdByPlateMap());
          setCloudData((prev) =>
            prev && prev.uid === targetUid ? { ...prev, rtmStore: nextRtm } : prev
          );
        })();
      }, DOMAIN_SYNC_DEBOUNCE_MS);
    },
    [ensureFirestoreUserProfile, getVehicleIdByPlateMap]
  );

  const syncNotifications = useCallback(
    (nextNotifications: PersistedVehicleNotification[]) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      const targetUid = current.uid;
      const nowIso = new Date().toISOString();

      patchOfflineCachedSession(targetUid, (prev) => ({
        ...prev,
        cloudData: { ...prev.cloudData, notifications: nextNotifications },
      }));

      if (!isBrowserOnline()) {
        queuePendingSyncMutation({
          uid: targetUid,
          domain: 'notifications',
          entityKey: 'notifications',
          payload: nextNotifications,
          updatedAt: nowIso,
        });
        return;
      }

      if (notificationsSyncTimerRef.current !== null) {
        window.clearTimeout(notificationsSyncTimerRef.current);
      }
      notificationsSyncTimerRef.current = window.setTimeout(() => {
        notificationsSyncTimerRef.current = null;
        void (async () => {
          const activeUser = auth.currentUser;
          if (!activeUser || !activeUser.emailVerified || activeUser.uid !== targetUid) return;
          await ensureFirestoreUserProfile(activeUser);
          await syncNotificationsToCloud(targetUid, nextNotifications);
          setCloudData((prev) =>
            prev && prev.uid === targetUid ? { ...prev, notifications: nextNotifications } : prev
          );
        })();
      }, DOMAIN_SYNC_DEBOUNCE_MS);
    },
    [ensureFirestoreUserProfile]
  );

  const recordAuthorizedApiBundle = useCallback(
    async (params: {
      bundle: PlacApiFullBundle;
      vehicleId?: string;
      maskedOwnerDoc?: string;
    }) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      await ensureFirestoreUserProfile(current);
      await recordAuthorizedApiBundleToCloud({
        uid: current.uid,
        bundle: params.bundle,
        vehicleId: params.vehicleId,
        maskedOwnerDoc: params.maskedOwnerDoc,
        privacySettings:
          userProfileRef.current?.privacySettings ?? DEFAULT_USER_PRIVACY_SETTINGS,
      });
    },
    [ensureFirestoreUserProfile]
  );

  const recordPremiumVehicleHistory = useCallback(
    async (report: PremiumVehicleHistoryReport): Promise<boolean> => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return false;
      const targetUid = current.uid;

      // Update local state + offline cache immediately so the saved history is available offline too
      const mergeIntoList = (prevList?: PremiumVehicleHistoryReport[]) =>
        [
          report,
          ...(prevList ?? []).filter((item) => item.reportId !== report.reportId),
        ].slice(0, 30);

      if (cloudDataRef.current && cloudDataRef.current.uid === targetUid) {
        const updatedSnap: TroppaCloudSnapshot = {
          ...cloudDataRef.current,
          premiumHistories: mergeIntoList(cloudDataRef.current.premiumHistories),
        };
        cloudDataRef.current = updatedSnap;
        setCloudData(updatedSnap);
        persistOfflineMirror(targetUid, updatedSnap, userProfileRef.current);
      }

      await ensureFirestoreUserProfile(current);
      return recordPremiumVehicleHistoryToCloud({
        uid: targetUid,
        report,
      });
    },
    [ensureFirestoreUserProfile, persistOfflineMirror]
  );

  const recordProviderQueryCache = useCallback(
    async (records: ProviderQueryCacheRecord[]): Promise<boolean> => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified || !records.length) return false;
      const targetUid = current.uid;

      if (cloudDataRef.current && cloudDataRef.current.uid === targetUid) {
        const existing = cloudDataRef.current.providerQueryCache ?? [];
        const incomingIds = new Set(records.map((r) => r.id));
        const merged = [
          ...records,
          ...existing.filter((item) => !incomingIds.has(item.id)),
        ]
          .sort((a, b) => Date.parse(b.queriedAt) - Date.parse(a.queriedAt))
          .slice(0, 80);
        const updatedSnap: TroppaCloudSnapshot = {
          ...cloudDataRef.current,
          providerQueryCache: merged,
        };
        cloudDataRef.current = updatedSnap;
        setCloudData(updatedSnap);
        persistOfflineMirror(targetUid, updatedSnap, userProfileRef.current);
      }

      await ensureFirestoreUserProfile(current);
      return recordProviderQueryCacheToCloud({
        uid: targetUid,
        records,
      });
    },
    [ensureFirestoreUserProfile, persistOfflineMirror]
  );

  const recordOnePayPurchase = useCallback(
    async (tx: OnePayTransactionRecord): Promise<PersistedPurchasePayment | null> => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return null;
      const targetUid = current.uid;

      await ensureFirestoreUserProfile(current);
      const saved = await syncOnePayPurchaseToCloud(targetUid, tx);

      if (saved && cloudDataRef.current && cloudDataRef.current.uid === targetUid) {
        const nextPurchases = [
          saved,
          ...cloudDataRef.current.purchases.filter((p) => p.id !== saved.id),
        ].slice(0, 80);
        const updatedSnap: TroppaCloudSnapshot = {
          ...cloudDataRef.current,
          purchases: nextPurchases,
        };
        cloudDataRef.current = updatedSnap;
        setCloudData(updatedSnap);
        persistOfflineMirror(targetUid, updatedSnap, userProfileRef.current);
      }

      return saved;
    },
    [ensureFirestoreUserProfile, persistOfflineMirror]
  );

  const recordPaymentConfirmationNotification = useCallback(
    async (params: {
      vehicleId?: string;
      plate: string;
      transactionId: string;
      receiptNumber?: string | null;
      reportNumber?: string | null;
      amountCop: number;
    }) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      const targetUid = current.uid;
      const fallbackVehicleId =
        params.vehicleId ||
        cloudDataRef.current?.garageState.vehicles.find(
          (v) => v.plate.toUpperCase() === params.plate.toUpperCase()
        )?.id ||
        cloudDataRef.current?.garageState.activeVehicleId ||
        `plate_${params.plate.toUpperCase()}`;

      const formattedAmount = new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        maximumFractionDigits: 0,
      }).format(params.amountCop);

      const notif: PersistedVehicleNotification = {
        id: `pay_${params.transactionId}`,
        ownerId: targetUid,
        vehicleId: fallbackVehicleId,
        category: 'payment_confirmed',
        dedupeKey: `onepay_confirmed_${params.transactionId}`,
        title: `Pago confirmado · Historial ${params.plate.toUpperCase()}`,
        body: `Pago aprobado por ${formattedAmount} en One Pay${
          params.receiptNumber ? ` (Comprobante ${params.receiptNumber})` : ''
        }. Tu Historial Vehicular Premium${
          params.reportNumber ? ` ${params.reportNumber}` : ''
        } está listo para descargar.`,
        severity: 'green',
        read: false,
        createdAt: new Date().toISOString(),
      };

      const prevNotifs = cloudDataRef.current?.notifications ?? [];
      const merged = [notif, ...prevNotifs.filter((n) => n.id !== notif.id)].slice(0, 60);

      if (cloudDataRef.current && cloudDataRef.current.uid === targetUid) {
        const updatedSnap: TroppaCloudSnapshot = {
          ...cloudDataRef.current,
          notifications: merged,
        };
        cloudDataRef.current = updatedSnap;
        setCloudData(updatedSnap);
        persistOfflineMirror(targetUid, updatedSnap, userProfileRef.current);
      }

      await ensureFirestoreUserProfile(current);
      await syncNotificationsToCloud(targetUid, [notif]);
    },
    [ensureFirestoreUserProfile, persistOfflineMirror]
  );

  const recordPremiumPdfReport = useCallback(
    async (params: {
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
    }): Promise<PersistedPdfReport | null> => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return null;
      const targetUid = current.uid;

      await ensureFirestoreUserProfile(current);
      const saved = await recordPremiumPdfReportToCloud({
        uid: targetUid,
        ...params,
      });

      if (saved && cloudDataRef.current && cloudDataRef.current.uid === targetUid) {
        const nextPdfs = [
          saved,
          ...cloudDataRef.current.pdfReports.filter((p) => p.id !== saved.id),
        ].slice(0, 80);
        const updatedSnap: TroppaCloudSnapshot = {
          ...cloudDataRef.current,
          pdfReports: nextPdfs,
        };
        cloudDataRef.current = updatedSnap;
        setCloudData(updatedSnap);
        persistOfflineMirror(targetUid, updatedSnap, userProfileRef.current);
      }

      return saved;
    },
    [ensureFirestoreUserProfile, persistOfflineMirror]
  );

  const syncTroppiConversation = useCallback(
    async (params: {
      conversationId: string;
      title: string;
      vehicleId?: string;
      plate?: string;
      turns: Array<{
        id?: string;
        role: 'user' | 'troppi';
        text: string;
        actionLabel?: string;
        actionId?: TroppiActionId;
        createdAt?: string;
      }>;
    }): Promise<boolean> => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return false;
      const privacySettings =
        userProfileRef.current?.privacySettings ?? DEFAULT_USER_PRIVACY_SETTINGS;
      if (!privacySettings.saveTroppiConversations) return false;
      if (!isBrowserOnline()) {
        queuePendingSyncMutation({
          uid: current.uid,
          domain: 'troppi',
          entityKey: params.conversationId,
          payload: params,
          updatedAt: new Date().toISOString(),
        });
        return true;
      }
      await ensureFirestoreUserProfile(current);
      return syncTroppiConversationToCloud({
        uid: current.uid,
        ...params,
        privacySettings,
      });
    },
    [ensureFirestoreUserProfile]
  );

  const saveLegalProcedureDoc = useCallback(
    async (params: {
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
    }): Promise<UserLegalProcedureDoc | null> => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return null;
      const targetUid = current.uid;

      await ensureFirestoreUserProfile(current);
      const saved = await saveLegalProcedureDocToCloud(targetUid, {
        ...params,
        authorizedByUserAt: new Date().toISOString(),
      });

      if (saved && cloudDataRef.current && cloudDataRef.current.uid === targetUid) {
        const existing = cloudDataRef.current.legalDocuments ?? [];
        const nextDocs = [saved, ...existing.filter((d) => d.id !== saved.id)].slice(0, 50);
        const updatedSnap: TroppaCloudSnapshot = {
          ...cloudDataRef.current,
          legalDocuments: nextDocs,
        };
        cloudDataRef.current = updatedSnap;
        setCloudData(updatedSnap);
        persistOfflineMirror(targetUid, updatedSnap, userProfileRef.current);
      }

      return saved;
    },
    [ensureFirestoreUserProfile, persistOfflineMirror]
  );

  const deleteLegalProcedureDoc = useCallback(
    async (docId: string): Promise<boolean> => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return false;
      const targetUid = current.uid;

      const ok = await deleteLegalProcedureDocFromCloud(targetUid, docId);
      if (ok && cloudDataRef.current && cloudDataRef.current.uid === targetUid) {
        const nextDocs = (cloudDataRef.current.legalDocuments ?? []).filter((d) => d.id !== docId);
        const updatedSnap: TroppaCloudSnapshot = {
          ...cloudDataRef.current,
          legalDocuments: nextDocs,
        };
        cloudDataRef.current = updatedSnap;
        setCloudData(updatedSnap);
        persistOfflineMirror(targetUid, updatedSnap, userProfileRef.current);
      }
      return ok;
    },
    [persistOfflineMirror]
  );

  const uploadPrivateFile = useCallback(
    async (params: {
      vehicleId?: string | null;
      plate?: string;
      category: PrivateFileCategory;
      file: Blob;
      fileName: string;
      fileId?: string;
      renderKey?: string;
      removeBackground?: boolean;
    }) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return null;
      await ensureFirestoreUserProfile(current);
      const result = await uploadPrivateUserFile({
        uid: current.uid,
        ...params,
        existingManifest: cloudDataRef.current?.filesManifest,
      });
      setCloudData((prev) =>
        prev && prev.uid === current.uid
          ? {
              ...prev,
              filesManifest: [
                ...prev.filesManifest.filter((f) => f.id !== result.record.id),
                result.record,
              ],
            }
          : prev
      );
      return result;
    },
    [ensureFirestoreUserProfile]
  );

  const resolvePrivateFile = useCallback(
    async (params: {
      storagePath: string;
      storageBackend?: StoredFileManifestRecord['storageBackend'];
      sha256Hex?: string;
    }) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return null;
      return resolvePrivateFileUrl({
        uid: current.uid,
        ...params,
      });
    },
    []
  );

  const ensureVehicleSideRender = useCallback(
    async (params: {
      vehicleId: string;
      plate: string;
      vehicleType: 'carro' | 'moto';
      brand?: string;
      line?: string;
      model?: string;
      year?: string;
      color?: string;
      bodywork?: string;
      version?: string;
      generation?: string;
      powertrain?: 'combustion' | 'hibrido' | 'electrico';
      vehicleClassLabel?: string;
      displacementCc?: string;
      savedSideImageStoragePath?: string | null;
      savedSideImageSource?: VehicleSideImageSourceTag | null;
      savedImageVerificationStatus?: 'verified' | 'representative_unverified' | 'user_confirmed' | 'pending' | null;
      savedImageCreatedAt?: string | null;
      forceRegenerate?: boolean;
      sourceAssetUrl: string;
    }) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return null;
      const authHeaders: Record<string, string> = {
        'X-NML-Session-Id': deviceSessionId,
      };
      try {
        const token = await current.getIdToken();
        if (token) authHeaders.Authorization = `Bearer ${token}`;
      } catch {
        // Proceed with device session header
      }
      const res = await ensureVehicleTransparentSideRender({
        uid: current.uid,
        ...params,
        authHeaders,
        existingManifest: cloudDataRef.current?.filesManifest,
      });
      const isExistingUserPhoto =
        !params.forceRegenerate &&
        isUserProvidedVehiclePhoto(
          params.savedSideImageSource,
          params.savedSideImageStoragePath
        );
      if (res.record) {
        const createdRecord = res.record;
        const persistedSource: VehicleImagePrioritySource = isExistingUserPhoto
          ? 'user_photo'
          : res.imageSource;
        const persistedCreatedAt = (res.createdAt || new Date().toISOString()).slice(0, 40);
        const persistedVerification = isExistingUserPhoto
          ? 'user_confirmed'
          : res.verificationStatus;
        const persistedIsRep = isExistingUserPhoto ? false : res.isRepresentative;

        setCloudData((prev) =>
          prev && prev.uid === current.uid
            ? {
                ...prev,
                filesManifest: [
                  ...prev.filesManifest.filter((f) => f.id !== createdRecord.id),
                  createdRecord,
                ],
                garageState: {
                  ...prev.garageState,
                  vehicles: prev.garageState.vehicles.map((v) =>
                    v.id === params.vehicleId
                      ? {
                          ...v,
                          meta: {
                            ...v.meta,
                            generation: res.generation ?? v.meta.generation,
                            sideImageStoragePath: createdRecord.storagePath,
                            sideImageSource: persistedSource,
                            imageCreatedAt: persistedCreatedAt,
                            imageVerificationStatus: persistedVerification,
                            imageIsRepresentative: persistedIsRep,
                          },
                        }
                      : v
                  ),
                },
              }
            : prev
        );
        if (
          !isExistingUserPhoto &&
          createdRecord.storagePath &&
          createdRecord.storagePath.startsWith(`users/${current.uid}/`) &&
          params.vehicleId
        ) {
          const safeVehicleId = params.vehicleId.replace(/[^a-zA-Z0-9_-]/g, '');
          if (safeVehicleId) {
            const patch: Record<string, unknown> = {
              sideImageStoragePath: createdRecord.storagePath.slice(0, 320),
              imageSource: persistedSource,
              imageCreatedAt: persistedCreatedAt,
              imageVerificationStatus: persistedVerification,
              imageIsRepresentative: persistedIsRep,
              updatedAt: serverTimestamp(),
            };
            if (res.generation) {
              patch.generation = res.generation.slice(0, 60);
            }
            void updateDoc(doc(db, 'users', current.uid, 'vehicles', safeVehicleId), patch).catch(
              () => {
                // Non-fatal: vehicle doc may still be syncing
              }
            );
          }
        }
      }
      return {
        url: res.url,
        imageSource: res.imageSource,
        isRepresentative: res.isRepresentative,
        verificationStatus: res.verificationStatus,
      };
    },
    [deviceSessionId]
  );

  const persistVehicleCarImagesRef = useCallback(
    async (params: {
      vehicleId: string;
      carImagesRef?: CarImagesPersistedRef | null;
      model3DRef?: Vehicle3DPersistedRef | null;
      upgradeGenericImageSource?: boolean;
    }): Promise<boolean> => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return false;
      const safeVehicleId = params.vehicleId.replace(/[^a-zA-Z0-9_-]/g, '');
      if (!safeVehicleId) return false;

      const clean2D = params.carImagesRef
        ? sanitizeCarImagesPersistedRef(params.carImagesRef)
        : null;
      if (clean2D?.storagePath && !clean2D.storagePath.startsWith(`users/${current.uid}/`)) {
        delete clean2D.storagePath;
      }
      const clean3D = params.model3DRef
        ? sanitizeVehicle3DPersistedRef(params.model3DRef)
        : null;
      if (!clean2D && !clean3D) return false;

      const existingVehicle = cloudDataRef.current?.garageState.vehicles.find(
        (v) => v.id === params.vehicleId
      );
      const hasUserPhoto = existingVehicle
        ? isUserProvidedVehiclePhoto(
            existingVehicle.meta.sideImageSource,
            existingVehicle.meta.sideImageStoragePath
          )
        : false;
      const shouldUpgradeSource =
        Boolean(params.upgradeGenericImageSource) &&
        !hasUserPhoto &&
        Boolean(clean2D?.verifiedFound);
      const nowIso = new Date().toISOString().slice(0, 40);

      setCloudData((prev) =>
        prev && prev.uid === current.uid
          ? {
              ...prev,
              garageState: {
                ...prev.garageState,
                vehicles: prev.garageState.vehicles.map((v) =>
                  v.id === params.vehicleId
                    ? {
                        ...v,
                        meta: {
                          ...v.meta,
                          ...(clean2D ? { carImagesRef: clean2D } : {}),
                          ...(clean3D ? { model3DRef: clean3D } : {}),
                          ...(shouldUpgradeSource
                            ? {
                                sideImageSource: 'carimages_api' as const,
                                imageVerificationStatus: 'verified' as const,
                                imageIsRepresentative: true,
                                imageCreatedAt: nowIso,
                              }
                            : {}),
                        },
                      }
                    : v
                ),
              },
            }
          : prev
      );

      const patch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (clean2D) patch.carImagesRef = clean2D;
      if (clean3D) patch.model3DRef = clean3D;
      if (shouldUpgradeSource) {
        patch.imageSource = 'carimages_api';
        patch.imageVerificationStatus = 'verified';
        patch.imageIsRepresentative = true;
        patch.imageCreatedAt = nowIso;
      }

      try {
        await updateDoc(doc(db, 'users', current.uid, 'vehicles', safeVehicleId), patch);
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const replaceVehicleWithUserPhoto = useCallback(
    async (params: {
      vehicleId: string;
      plate: string;
      file: Blob;
      fileName?: string;
      removeBackground?: boolean;
      vehicleColorHint?: string;
    }) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return null;
      await ensureFirestoreUserProfile(current);
      const authHeaders: Record<string, string> = {
        'X-NML-Session-Id': deviceSessionId,
      };
      try {
        const token = await current.getIdToken();
        if (token) authHeaders.Authorization = `Bearer ${token}`;
      } catch {
        // Proceed with session header
      }
      const uploaded = await uploadUserRealVehiclePhoto({
        uid: current.uid,
        vehicleId: params.vehicleId,
        plate: params.plate,
        file: params.file,
        fileName: params.fileName,
        removeBackground: params.removeBackground !== false,
        vehicleColorHint: params.vehicleColorHint,
        authHeaders,
        existingManifest: cloudDataRef.current?.filesManifest,
      });

      const storagePath = uploaded.record.storagePath;
      const nowIso = new Date().toISOString();
      setCloudData((prev) =>
        prev && prev.uid === current.uid
          ? {
              ...prev,
              filesManifest: [
                ...prev.filesManifest.filter((f) => f.id !== uploaded.record.id),
                uploaded.record,
              ],
              garageState: {
                ...prev.garageState,
                vehicles: prev.garageState.vehicles.map((v) =>
                  v.id === params.vehicleId
                    ? {
                        ...v,
                        meta: {
                          ...v.meta,
                          sideImageStoragePath: storagePath,
                          sideImageUrl: null,
                          sideImageSource: 'user_photo',
                          imageCreatedAt: nowIso,
                          imageVerificationStatus: 'user_confirmed',
                          imageIsRepresentative: false,
                        },
                      }
                    : v
                ),
              },
            }
          : prev
      );

      const safeVehicleId = params.vehicleId.replace(/[^a-zA-Z0-9_-]/g, '');
      if (safeVehicleId && storagePath.startsWith(`users/${current.uid}/`)) {
        void updateDoc(doc(db, 'users', current.uid, 'vehicles', safeVehicleId), {
          sideImageStoragePath: storagePath.slice(0, 320),
          imageSource: 'user_photo',
          imageCreatedAt: nowIso,
          imageVerificationStatus: 'user_confirmed',
          imageIsRepresentative: false,
          updatedAt: serverTimestamp(),
        }).catch(() => {
          // Non-fatal: garage sync will also persist the updated vehicle doc
        });
      }

      return {
        record: uploaded.record,
        temporaryUrl: uploaded.temporaryUrl,
        storagePath,
      };
    },
    [deviceSessionId, ensureFirestoreUserProfile]
  );

  const clearUserVehiclePhoto = useCallback(async (params: { vehicleId: string }) => {
    const current = auth.currentUser;
    if (!current || !current.emailVerified) return;
    setCloudData((prev) =>
      prev && prev.uid === current.uid
        ? {
            ...prev,
            garageState: {
              ...prev.garageState,
              vehicles: prev.garageState.vehicles.map((v) =>
                v.id === params.vehicleId
                  ? {
                      ...v,
                      meta: {
                        ...v.meta,
                        sideImageStoragePath: null,
                        sideImageUrl: null,
                        sideImageSource: 'generic_silhouette',
                        imageCreatedAt: null,
                        imageVerificationStatus: 'pending',
                        imageIsRepresentative: true,
                      },
                    }
                  : v
              ),
            },
          }
        : prev
    );

    const safeVehicleId = params.vehicleId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (safeVehicleId) {
      void updateDoc(doc(db, 'users', current.uid, 'vehicles', safeVehicleId), {
        sideImageStoragePath: deleteField(),
        imageSource: 'generic_silhouette',
        imageVerificationStatus: 'pending',
        imageIsRepresentative: true,
        updatedAt: serverTimestamp(),
      }).catch(() => {
        // Non-fatal: garage sync will also persist the cleared image path
      });
    }
  }, []);

  const deletePrivateFile = useCallback(
    async (params: {
      fileId: string;
      storagePath: string;
      storageBackend?: StoredFileManifestRecord['storageBackend'];
      sha256Hex?: string;
    }) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;
      await deletePrivateUserFile({
        uid: current.uid,
        ...params,
      });
      setCloudData((prev) =>
        prev && prev.uid === current.uid
          ? {
              ...prev,
              filesManifest: prev.filesManifest.filter((f) => f.id !== params.fileId),
            }
          : prev
      );
    },
    []
  );

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      'X-NML-Session-Id': deviceSessionId,
    };
    const current = auth.currentUser;
    if (current) {
      try {
        const token = await current.getIdToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
      } catch {
        // Fallback safely to device session header if token refresh fails offline
      }
    }
    return headers;
  }, [deviceSessionId]);

  const syncDossierToFirestore = useCallback(
    async (dossier: IntegralVehicleDossier, isPrimary = false) => {
      const current = auth.currentUser;
      if (!current || !current.emailVerified) return;

      await ensureFirestoreUserProfile(current);

      const firestoreClass = dossier.vehicleCategory;
      const vehiclePath = `users/${current.uid}/vehicles/${dossier.id}`;
      const vehicleRef = doc(db, 'users', current.uid, 'vehicles', dossier.id);

      try {
        const snap = await getDoc(vehicleRef);
        const baseFields: Record<string, unknown> = {
          vehicleClass: firestoreClass,
          cityCode: dossier.cityCode.slice(0, 32),
          maskedOwnerDoc: dossier.maskedOwnerDoc.slice(0, 32),
          isPrimary,
          lastLookupAt: dossier.lastUpdatedAt.slice(0, 40),
          updatedAt: serverTimestamp(),
        };
        if (dossier.runt.brand) baseFields.brand = dossier.runt.brand.slice(0, 60);
        if (dossier.runt.line) baseFields.model = dossier.runt.line.slice(0, 60);
        if (dossier.soat.expiryDate) baseFields.soatExpiryDate = dossier.soat.expiryDate.slice(0, 10);
        if (dossier.tecnomecanica.expiryDate) {
          baseFields.rtmExpiryDate = dossier.tecnomecanica.expiryDate.slice(0, 10);
        }

        if (snap.exists()) {
          await updateDoc(vehicleRef, baseFields);
        } else {
          await setDoc(vehicleRef, {
            ownerId: current.uid,
            plate: dossier.plate,
            ...baseFields,
            createdAt: serverTimestamp(),
          });
        }

        const auditId = `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        const auditRef = doc(db, 'users', current.uid, 'lookupAudits', auditId);
        await setDoc(auditRef, {
          ownerId: current.uid,
          maskedPlate: maskPlateForAudit(dossier.plate).slice(0, 16),
          maskedOwnerDoc: dossier.maskedOwnerDoc.slice(0, 32),
          sourcesCount: Math.max(1, Math.min(20, dossier.providers.length)),
          consentVersion: LEY_1581_CONSENT_VERSION,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, vehiclePath);
        } catch {
          // Non-fatal sync fallback; backend API remains authoritative
        }
      }
    },
    [ensureFirestoreUserProfile]
  );

  const purgeFirestoreUserData = useCallback(async () => {
    const current = auth.currentUser;
    if (!current || !current.emailVerified) return;
    const subcollections = [
      'vehicles',
      'fines',
      'insurancePolicies',
      'maintenances',
      'purchases',
      'vehicleHistories',
      'vehicleIntelligence',
      'premiumHistories',
      'pdfReports',
      'notifications',
      'lookupAudits',
      'troppiConversations',
      'legalBookmarks',
      'legalDocuments',
      'files',
    ] as const;
    for (const sub of subcollections) {
      const colPath = `users/${current.uid}/${sub}`;
      try {
        const snap = await getDocs(collection(db, 'users', current.uid, sub));
        await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.DELETE, colPath);
        } catch {
          // Continue deleting other subcollections
        }
      }
    }
  }, []);

  const value = useMemo<FirebaseAuthContextValue>(
    () => ({
      user,
      userProfile,
      profileLoading,
      cloudData,
      cloudDataLoading,
      cloudSyncRevision,
      authReady,
      signingIn,
      signingInProvider,
      authError,
      deviceSessionId,
      signInWithGoogle,
      signInWithApple,
      clearAuthError,
      signOutUser,
      getAuthHeaders,
      syncUserPreferences,
      syncReminderPreferences,
      selectActiveVehicleInCloud,
      syncGarageToCloud,
      syncDriverDocs,
      syncPrivacySettings,
      syncFinesStore,
      syncInsuranceStore,
      syncRtmStore,
      syncNotifications,
      recordAuthorizedApiBundle,
      recordPremiumVehicleHistory,
      recordPremiumPdfReport,
      recordProviderQueryCache,
      recordOnePayPurchase,
      recordPaymentConfirmationNotification,
      syncTroppiConversation,
      saveLegalProcedureDoc,
      deleteLegalProcedureDoc,
      uploadPrivateFile,
      resolvePrivateFile,
      ensureVehicleSideRender,
      persistVehicleCarImagesRef,
      replaceVehicleWithUserPhoto,
      clearUserVehiclePhoto,
      deletePrivateFile,
      syncDossierToFirestore,
      purgeFirestoreUserData,
    }),
    [
      user,
      userProfile,
      profileLoading,
      cloudData,
      cloudDataLoading,
      cloudSyncRevision,
      authReady,
      signingIn,
      signingInProvider,
      authError,
      deviceSessionId,
      signInWithGoogle,
      signInWithApple,
      clearAuthError,
      signOutUser,
      getAuthHeaders,
      syncUserPreferences,
      syncReminderPreferences,
      selectActiveVehicleInCloud,
      syncGarageToCloud,
      syncDriverDocs,
      syncPrivacySettings,
      syncFinesStore,
      syncInsuranceStore,
      syncRtmStore,
      syncNotifications,
      recordAuthorizedApiBundle,
      recordPremiumVehicleHistory,
      recordPremiumPdfReport,
      recordProviderQueryCache,
      recordOnePayPurchase,
      recordPaymentConfirmationNotification,
      syncTroppiConversation,
      saveLegalProcedureDoc,
      deleteLegalProcedureDoc,
      uploadPrivateFile,
      resolvePrivateFile,
      ensureVehicleSideRender,
      persistVehicleCarImagesRef,
      replaceVehicleWithUserPhoto,
      clearUserVehiclePhoto,
      deletePrivateFile,
      syncDossierToFirestore,
      purgeFirestoreUserData,
    ]
  );

  return <FirebaseAuthContext.Provider value={value}>{children}</FirebaseAuthContext.Provider>;
};

export function useFirebaseAuth(): FirebaseAuthContextValue {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseAuthProvider');
  }
  return ctx;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Ocurrió un error inesperado al cargar el módulo.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-slate-950 text-white">
          <div className="max-w-md w-full rounded-3xl liquid-glass-panel p-6 space-y-4 text-center">
            <h2 className="text-lg font-extrabold font-display">
              Recuperación automática · No Me Lavo
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Detectamos una interrupción temporal en la interfaz. Tus datos locales del garaje
              siguen protegidos.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 rounded-full liquid-glass-blue text-white text-xs font-semibold"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
