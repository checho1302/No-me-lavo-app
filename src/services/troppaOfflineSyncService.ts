import type { StoredUserProfile } from '../utils/userAccountLogic';
import type { TroppaCloudSnapshot } from './troppaCloudStore';
import {
  buildOfflineSnapshotStorageKey,
  buildPendingSyncQueueStorageKey,
  collectPrivateLocalStorageKeysToPurge,
  enqueuePendingSyncOperation,
  removePendingSyncOperations,
  type DeletedVehicleTombstone,
  type PendingSyncOperation,
  type SyncDomain,
} from '../utils/crossDeviceSyncLogic';
import { clearDocumentVault } from '../utils/documentVault';
import { purgePrivateMediaBrowserCache } from './troppaStorageService';

export interface OfflineCachedSession {
  version: 1;
  uid: string;
  cachedAt: string;
  userProfile: StoredUserProfile | null;
  cloudData: TroppaCloudSnapshot;
  activeVehicleUpdatedAt?: string | null;
  preferencesUpdatedAt?: string | null;
  driverDocsUpdatedAt?: string | null;
}

export function isBrowserOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

/**
 * Reads the UID-scoped temporary offline cache so an authenticated user can immediately
 * access their vehicles, documents, preferences, maintenances, and notifications offline
 * without ever being prompted to re-register existing vehicles.
 */
export function loadOfflineCachedSession(uid: string): OfflineCachedSession | null {
  if (!uid || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(buildOfflineSnapshotStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineCachedSession>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      parsed.uid !== uid ||
      !parsed.cloudData ||
      parsed.cloudData.uid !== uid
    ) {
      return null;
    }
    return parsed as OfflineCachedSession;
  } catch {
    return null;
  }
}

/**
 * Persists a temporary UID-scoped offline mirror of the authenticated user's cloud state.
 * Completely wiped on sign-out via `purgeAllLocalPrivateSessionData`.
 */
export function saveOfflineCachedSession(session: OfflineCachedSession): void {
  if (!session.uid || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      buildOfflineSnapshotStorageKey(session.uid),
      JSON.stringify({
        ...session,
        version: 1,
        cachedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore localStorage quota exceeded errors; Firestore IndexedDB cache still operates
  }
}

export function patchOfflineCachedSession(
  uid: string,
  updater: (prev: OfflineCachedSession) => OfflineCachedSession
): void {
  const existing = loadOfflineCachedSession(uid);
  if (!existing) return;
  saveOfflineCachedSession(updater(existing));
}

export function loadPendingSyncQueue(uid: string): PendingSyncOperation[] {
  if (!uid || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(buildPendingSyncQueueStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingSyncOperation =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as PendingSyncOperation).id === 'string' &&
        (item as PendingSyncOperation).uid === uid &&
        typeof (item as PendingSyncOperation).domain === 'string'
    );
  } catch {
    return [];
  }
}

export function savePendingSyncQueue(uid: string, queue: PendingSyncOperation[]): void {
  if (!uid || typeof localStorage === 'undefined') return;
  try {
    const key = buildPendingSyncQueueStorageKey(uid);
    if (queue.length === 0) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors
  }
}

export function queuePendingSyncMutation(params: {
  uid: string;
  domain: SyncDomain;
  entityKey: string;
  payload: unknown;
  updatedAt?: string;
  tombstones?: DeletedVehicleTombstone[];
}): PendingSyncOperation[] {
  const updatedAt = params.updatedAt || new Date().toISOString();
  const op: PendingSyncOperation = {
    id: `sync_${params.domain}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    uid: params.uid,
    domain: params.domain,
    entityKey: params.entityKey,
    updatedAt,
    payload: params.payload,
    tombstones: params.tombstones,
    attempts: 0,
  };
  const current = loadPendingSyncQueue(params.uid);
  const next = enqueuePendingSyncOperation(current, op);
  savePendingSyncQueue(params.uid, next);
  return next;
}

export function markPendingSyncOperationsCompleted(uid: string, completedIds: string[]): void {
  if (completedIds.length === 0) return;
  const current = loadPendingSyncQueue(uid);
  const next = removePendingSyncOperations(current, completedIds);
  savePendingSyncQueue(uid, next);
}

/**
 * Erases ALL private session data stored locally on this device when the user signs out:
 * - UID-scoped offline snapshots & pending sync queues
 * - All private localStorage stores (vehicles, docs, fines, insurance, RTM, preferences, notifications)
 * - Private browser Cache API media bucket (`troppa-private-media-cache-v1`)
 * - Local IndexedDB private document vault (`nomelavo_insurance_vault_v1`)
 * - Session storage entries
 *
 * CRITICAL: NEVER deletes any Firestore or Firebase Storage records in the cloud.
 */
export async function purgeAllLocalPrivateSessionData(uid?: string | null): Promise<void> {
  // 1. Purge all private localStorage keys
  if (typeof localStorage !== 'undefined') {
    try {
      const existingKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key) existingKeys.push(key);
      }
      const keysToRemove = collectPrivateLocalStorageKeysToPurge(existingKeys, uid);
      for (const key of keysToRemove) {
        try {
          localStorage.removeItem(key);
        } catch {
          // continue wiping remaining keys
        }
      }
    } catch {
      // ignore restricted storage contexts
    }
  }

  // 2. Purge private sessionStorage items
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.clear();
    } catch {
      // ignore
    }
  }

  // 3. Purge private cached images/renders/PDFs from memory + Browser Cache API & local IndexedDB vault
  await Promise.allSettled([purgePrivateMediaBrowserCache(), clearDocumentVault()]);
}
