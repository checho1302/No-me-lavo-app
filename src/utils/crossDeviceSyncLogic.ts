import type { UserPreferences } from '../types/weather';
import type { FinesStoreState, VehicleFinesModuleState } from './finesLogic';
import {
  deduplicateGarageVehiclesByPlate,
  normalizePlateKey,
  type GarageVehicleRecord,
  type VirtualGarageState,
} from './garageLogic';
import type { InsuranceStoreState, VehicleInsuranceState } from './insuranceLogic';
import type { RtmPeritajeStoreState, VehicleRtmPeritajeState } from './rtmPeritajeLogic';
import type { DriverExtraDocs } from './troppiAssistantLogic';
import type { PersistedVehicleNotification } from './cloudPersistenceLogic';
import { sanitizeUserPreferences } from './userAccountLogic';

export type SyncDomain =
  | 'garage'
  | 'preferences'
  | 'driverDocs'
  | 'privacySettings'
  | 'fines'
  | 'insurance'
  | 'rtm'
  | 'notifications'
  | 'troppi';

export interface DeletedVehicleTombstone {
  vehicleId: string;
  plate: string;
  deletedAt: string;
}

export interface PendingSyncOperation {
  id: string;
  uid: string;
  domain: SyncDomain;
  entityKey: string;
  updatedAt: string;
  payload: unknown;
  tombstones?: DeletedVehicleTombstone[];
  attempts: number;
}

export interface ReconcileGarageResult {
  merged: VirtualGarageState;
  hasLocalChangesToPush: boolean;
  effectiveActiveVehicleId: string | null;
  activeDeletedIds: string[];
}

export const OFFLINE_SNAPSHOT_PREFIX = 'troppa_offline_snapshot_v1:';
export const PENDING_SYNC_QUEUE_PREFIX = 'troppa_pending_sync_queue_v1:';
export const SYNC_META_PREFIX = 'troppa_sync_meta_v1:';

/**
 * Exhaustive registry of localStorage keys that hold private user, vehicle, document,
 * or session data and MUST be purged from the local device when signing out
 * (without ever deleting cloud Firestore/Storage records).
 */
export const PRIVATE_LOCAL_STORAGE_KEYS: readonly string[] = [
  'nomelavo_virtual_garage_v2',
  'nomelavo_vehicle_garage_v1',
  'troppa_owner_doc_hashes_v1',
  'nomelavo_insurance_module_v1',
  'nomelavo_fines_module_v1',
  'nomelavo_rtm_peritaje_v1',
  'troppa_driver_docs_v1',
  'nomelavo_moto_passport_v1',
  'nomelavo_prefs_v2',
  'nomelavo_local_favorites_v1',
  'nomelavo_local_rules_v1',
  'nomelavo_local_reports_v1',
  'nomelavo_citizen_profile_v1',
  'nomelavo_notif_read_v1',
  'nomelavo_recent_searches_v1',
  'nomelavo_sos_alerts_v1',
  'nomelavo_pico_alert_settings_v1',
  'nomelavo_secure_device_session_v1',
  'troppa_premium_vehicle_histories_v1',
] as const;

export const PRIVATE_LOCAL_STORAGE_PREFIXES: readonly string[] = [
  OFFLINE_SNAPSHOT_PREFIX,
  PENDING_SYNC_QUEUE_PREFIX,
  SYNC_META_PREFIX,
] as const;

export const PRIVATE_BROWSER_CACHE_NAMES: readonly string[] = [
  'troppa-private-media-cache-v1',
] as const;

export const PRIVATE_INDEXEDDB_NAMES: readonly string[] = [
  'nomelavo_insurance_vault_v1',
] as const;

export function buildOfflineSnapshotStorageKey(uid: string): string {
  return `${OFFLINE_SNAPSHOT_PREFIX}${uid}`;
}

export function buildPendingSyncQueueStorageKey(uid: string): string {
  return `${PENDING_SYNC_QUEUE_PREFIX}${uid}`;
}

export function buildSyncMetaStorageKey(uid: string): string {
  return `${SYNC_META_PREFIX}${uid}`;
}

export function parseSyncTimestampMs(iso?: string | null): number {
  if (!iso || typeof iso !== 'string') return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function getVehicleUpdatedAtMs(vehicle: GarageVehicleRecord): number {
  const updated = parseSyncTimestampMs(vehicle.updatedAt);
  const created = parseSyncTimestampMs(vehicle.createdAt);
  return Math.max(updated, created);
}

function mergeArrayByKey<T>(
  primary: T[],
  secondary: T[],
  keyFn: (item: T) => string,
  maxItems: number
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of primary) {
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= maxItems) return out;
  }
  for (const item of secondary) {
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= maxItems) return out;
  }
  return out;
}

function mergeTwoVehicleRecords(params: {
  cloud: GarageVehicleRecord;
  local: GarageVehicleRecord;
}): { merged: GarageVehicleRecord; localWon: boolean } {
  const { cloud, local } = params;
  const cloudTs = getVehicleUpdatedAtMs(cloud);
  const localTs = getVehicleUpdatedAtMs(local);
  // Newer timestamp wins; cloud wins on exact ties to guarantee cross-device authority
  const localWon = localTs > cloudTs;
  const primary = localWon ? local : cloud;
  const secondary = localWon ? cloud : local;

  const mergedMaint = mergeArrayByKey(
    primary.profile.maintenanceHistory,
    secondary.profile.maintenanceHistory,
    (m) => m.id || `${m.date}|${m.type}|${m.km}|${m.costCop}`,
    60
  );

  const mergedExpenses = mergeArrayByKey(
    primary.profile.expenses,
    secondary.profile.expenses,
    (e) => e.id || `${e.date}|${e.category}|${e.amountCop}|${e.description}`,
    80
  );

  const mergedReminders = mergeArrayByKey(
    primary.meta.maintenanceReminders,
    secondary.meta.maintenanceReminders,
    (r) => r.id || `${r.title}|${r.dueDate ?? ''}|${r.dueKm ?? ''}`,
    40
  );

  const mergedLookupHistory = mergeArrayByKey(
    primary.meta.lookupHistory ?? [],
    secondary.meta.lookupHistory ?? [],
    (h) => h.id || `${h.provider}|${h.consultedAt}`,
    30
  );

  const merged: GarageVehicleRecord = {
    ...primary,
    // Always retain the canonical cloud document ID so Firestore never creates duplicate docs for the same plate
    id: cloud.id || primary.id,
    plate: normalizePlateKey(cloud.plate || primary.plate) || primary.plate,
    createdAt:
      parseSyncTimestampMs(cloud.createdAt) > 0 &&
      (parseSyncTimestampMs(local.createdAt) === 0 ||
        parseSyncTimestampMs(cloud.createdAt) <= parseSyncTimestampMs(local.createdAt))
        ? cloud.createdAt
        : primary.createdAt,
    updatedAt: localWon ? local.updatedAt || primary.createdAt : cloud.updatedAt || cloud.createdAt,
    profile: {
      ...primary.profile,
      vehicle: {
        ...secondary.profile.vehicle,
        ...primary.profile.vehicle,
        brand: primary.profile.vehicle.brand || secondary.profile.vehicle.brand,
        model: primary.profile.vehicle.model || secondary.profile.vehicle.model,
        year: primary.profile.vehicle.year || secondary.profile.vehicle.year,
        displacementCc:
          primary.profile.vehicle.displacementCc || secondary.profile.vehicle.displacementCc,
        plate: normalizePlateKey(cloud.plate || primary.plate) || primary.profile.vehicle.plate,
      },
      documents: {
        ...secondary.profile.documents,
        ...primary.profile.documents,
        soatExpiryDate:
          primary.profile.documents.soatExpiryDate ?? secondary.profile.documents.soatExpiryDate,
        rtmExpiryDate:
          primary.profile.documents.rtmExpiryDate ?? secondary.profile.documents.rtmExpiryDate,
      },
      maintenanceHistory: mergedMaint,
      expenses: mergedExpenses,
    },
    meta: {
      ...secondary.meta,
      ...primary.meta,
      line: primary.meta.line || secondary.meta.line,
      color: primary.meta.color || secondary.meta.color,
      vehicleClassLabel: primary.meta.vehicleClassLabel || secondary.meta.vehicleClassLabel,
      bodywork: primary.meta.bodywork || secondary.meta.bodywork,
      fuelType: primary.meta.fuelType || secondary.meta.fuelType,
      sideImageStoragePath:
        primary.meta.sideImageStoragePath ?? secondary.meta.sideImageStoragePath ?? null,
      sideImageUrl: primary.meta.sideImageUrl ?? secondary.meta.sideImageUrl ?? null,
      authorizedTechnicalInfo:
        primary.meta.authorizedTechnicalInfo ?? secondary.meta.authorizedTechnicalInfo ?? null,
      lookupHistory: mergedLookupHistory,
      maintenanceReminders: mergedReminders,
    },
  };

  const addedSubItemsFromLocal =
    !localWon &&
    (mergedMaint.length > cloud.profile.maintenanceHistory.length ||
      mergedExpenses.length > cloud.profile.expenses.length ||
      mergedReminders.length > cloud.meta.maintenanceReminders.length);

  return {
    merged,
    localWon: localWon || addedSubItemsFromLocal,
  };
}

/**
 * Conflict-safe, timestamp-aware Garage reconciliation across Android, iOS, and Web.
 * - Deduplicates strictly by normalized plate (zero duplicate plates).
 * - Never overwrites newer cloud data with older offline edits.
 * - Preserves newer offline edits & newly added offline vehicles.
 * - Respects explicit offline deletions unless a newer update occurred on another device.
 * - Preserves the last selected activeVehicleId across devices.
 */
export function reconcileGarageWithCloud(params: {
  cloud: VirtualGarageState;
  local: VirtualGarageState;
  tombstones?: DeletedVehicleTombstone[];
  cloudActiveVehicleUpdatedAt?: string | null;
  localActiveVehicleUpdatedAt?: string | null;
  preferCloudActiveSelection?: boolean;
}): ReconcileGarageResult {
  const cloudVehicles = deduplicateGarageVehiclesByPlate(params.cloud.vehicles);
  const localVehicles = deduplicateGarageVehiclesByPlate(params.local.vehicles);

  const tombstoneByPlate = new Map<string, DeletedVehicleTombstone>();
  const tombstoneById = new Map<string, DeletedVehicleTombstone>();
  for (const t of params.tombstones ?? []) {
    const p = normalizePlateKey(t.plate);
    if (p) {
      const prev = tombstoneByPlate.get(p);
      if (!prev || parseSyncTimestampMs(t.deletedAt) >= parseSyncTimestampMs(prev.deletedAt)) {
        tombstoneByPlate.set(p, t);
      }
    }
    if (t.vehicleId) {
      const prevId = tombstoneById.get(t.vehicleId);
      if (!prevId || parseSyncTimestampMs(t.deletedAt) >= parseSyncTimestampMs(prevId.deletedAt)) {
        tombstoneById.set(t.vehicleId, t);
      }
    }
  }

  const cloudByPlate = new Map<string, GarageVehicleRecord>();
  for (const v of cloudVehicles) {
    const p = normalizePlateKey(v.plate);
    if (p) cloudByPlate.set(p, v);
  }

  const localByPlate = new Map<string, GarageVehicleRecord>();
  for (const v of localVehicles) {
    const p = normalizePlateKey(v.plate);
    if (p) localByPlate.set(p, v);
  }

  const mergedVehicles: GarageVehicleRecord[] = [];
  const activeDeletedIds: string[] = [];
  const localIdToCanonicalId = new Map<string, string>();
  let hasLocalChangesToPush = false;

  // 1. Walk cloud vehicles first (preserves cross-device ordering)
  for (const [plate, cloudVehicle] of cloudByPlate.entries()) {
    const tombstone =
      tombstoneByPlate.get(plate) ?? tombstoneById.get(cloudVehicle.id) ?? null;
    if (tombstone) {
      const deletedAtMs = parseSyncTimestampMs(tombstone.deletedAt);
      const cloudUpdatedMs = getVehicleUpdatedAtMs(cloudVehicle);
      // Delete only if no newer update arrived from another device after deletion
      if (deletedAtMs >= cloudUpdatedMs) {
        activeDeletedIds.push(cloudVehicle.id);
        hasLocalChangesToPush = true;
        continue;
      }
    }

    const localVehicle = localByPlate.get(plate);
    if (!localVehicle) {
      mergedVehicles.push(cloudVehicle);
      continue;
    }

    const { merged, localWon } = mergeTwoVehicleRecords({
      cloud: cloudVehicle,
      local: localVehicle,
    });
    localIdToCanonicalId.set(localVehicle.id, merged.id);
    if (localWon) {
      hasLocalChangesToPush = true;
    }
    mergedVehicles.push(merged);
  }

  // 2. Append any local-only vehicles (registered while offline) not already in cloud
  for (const [plate, localVehicle] of localByPlate.entries()) {
    if (cloudByPlate.has(plate)) continue;
    const tombstone =
      tombstoneByPlate.get(plate) ?? tombstoneById.get(localVehicle.id) ?? null;
    if (tombstone && parseSyncTimestampMs(tombstone.deletedAt) >= getVehicleUpdatedAtMs(localVehicle)) {
      continue;
    }
    mergedVehicles.push(localVehicle);
    hasLocalChangesToPush = true;
  }

  const finalVehicles = deduplicateGarageVehiclesByPlate(mergedVehicles);
  const validIdSet = new Set(finalVehicles.map((v) => v.id));

  // Resolve last selected vehicle cleanly across devices
  const mappedLocalActiveId = params.local.activeVehicleId
    ? localIdToCanonicalId.get(params.local.activeVehicleId) ?? params.local.activeVehicleId
    : null;
  const cloudActiveId = params.cloud.activeVehicleId;

  const cloudSelMs = parseSyncTimestampMs(params.cloudActiveVehicleUpdatedAt);
  const localSelMs = parseSyncTimestampMs(params.localActiveVehicleUpdatedAt);

  let effectiveActiveVehicleId: string | null = null;
  if (params.preferCloudActiveSelection) {
    if (cloudActiveId && validIdSet.has(cloudActiveId)) {
      effectiveActiveVehicleId = cloudActiveId;
    } else if (mappedLocalActiveId && validIdSet.has(mappedLocalActiveId)) {
      effectiveActiveVehicleId = mappedLocalActiveId;
    }
  } else if (localSelMs > cloudSelMs && mappedLocalActiveId && validIdSet.has(mappedLocalActiveId)) {
    effectiveActiveVehicleId = mappedLocalActiveId;
    if (effectiveActiveVehicleId !== cloudActiveId) {
      hasLocalChangesToPush = true;
    }
  } else if (cloudActiveId && validIdSet.has(cloudActiveId)) {
    effectiveActiveVehicleId = cloudActiveId;
  } else if (mappedLocalActiveId && validIdSet.has(mappedLocalActiveId)) {
    effectiveActiveVehicleId = mappedLocalActiveId;
  }

  if (!effectiveActiveVehicleId) {
    effectiveActiveVehicleId = finalVehicles[0]?.id ?? null;
  }

  return {
    merged: {
      version: 2,
      activeVehicleId: effectiveActiveVehicleId,
      vehicles: finalVehicles,
    },
    hasLocalChangesToPush,
    effectiveActiveVehicleId,
    activeDeletedIds,
  };
}

/**
 * Conflict-safe reconciliation of FinesStoreState (zero duplicate comparendos, newer updatedAt wins).
 */
export function reconcileFinesStore(
  cloud: FinesStoreState,
  local: FinesStoreState
): FinesStoreState {
  const byPlate: Record<string, VehicleFinesModuleState> = {};
  const allPlates = new Set([...Object.keys(cloud.byPlate), ...Object.keys(local.byPlate)]);

  for (const plate of allPlates) {
    const c = cloud.byPlate[plate];
    const l = local.byPlate[plate];
    if (c && !l) {
      byPlate[plate] = c;
      continue;
    }
    if (l && !c) {
      byPlate[plate] = l;
      continue;
    }
    if (!c || !l) continue;

    const itemMap = new Map<string, VehicleFinesModuleState['items'][number]>();
    for (const item of c.items) {
      const key = item.comparendoNumber ? `num:${item.comparendoNumber}` : `id:${item.id}`;
      itemMap.set(key, item);
    }
    for (const item of l.items) {
      const key = item.comparendoNumber ? `num:${item.comparendoNumber}` : `id:${item.id}`;
      const existing = itemMap.get(key);
      if (!existing) {
        itemMap.set(key, item);
      } else if (parseSyncTimestampMs(item.updatedAt) > parseSyncTimestampMs(existing.updatedAt)) {
        itemMap.set(key, { ...item, id: existing.id });
      }
    }

    const appointments = mergeArrayByKey(
      c.courseAppointments,
      l.courseAppointments,
      (a) => a.id,
      30
    );

    const cloudConsultMs = parseSyncTimestampMs(c.lastConsultedAt);
    const localConsultMs = parseSyncTimestampMs(l.lastConsultedAt);
    const useLocalMeta = localConsultMs > cloudConsultMs;

    byPlate[plate] = {
      ...(useLocalMeta ? l : c),
      plate,
      items: Array.from(itemMap.values()),
      courseAppointments: appointments,
    };
  }

  return { version: 1, byPlate };
}

/**
 * Conflict-safe reconciliation of InsuranceStoreState (SOAT, Todo Riesgo, orders/payments, PDFs).
 */
export function reconcileInsuranceStore(
  cloud: InsuranceStoreState,
  local: InsuranceStoreState
): InsuranceStoreState {
  const byPlate: Record<string, VehicleInsuranceState> = {};
  const allPlates = new Set([...Object.keys(cloud.byPlate), ...Object.keys(local.byPlate)]);

  for (const plate of allPlates) {
    const c = cloud.byPlate[plate];
    const l = local.byPlate[plate];
    if (c && !l) {
      byPlate[plate] = c;
      continue;
    }
    if (l && !c) {
      byPlate[plate] = l;
      continue;
    }
    if (!c || !l) continue;

    const useLocalSoat =
      parseSyncTimestampMs(l.soat.lastConsultedAt) > parseSyncTimestampMs(c.soat.lastConsultedAt) ||
      (c.soat.status !== 'verified' && l.soat.status === 'verified');

    const ordersMap = new Map<string, VehicleInsuranceState['orders'][number]>();
    for (const o of c.orders) ordersMap.set(o.id, o);
    for (const o of l.orders) {
      const existing = ordersMap.get(o.id);
      if (!existing || parseSyncTimestampMs(o.updatedAt) > parseSyncTimestampMs(existing.updatedAt)) {
        ordersMap.set(o.id, o);
      }
    }

    byPlate[plate] = {
      plate,
      soat: useLocalSoat ? { ...c.soat, ...l.soat } : { ...l.soat, ...c.soat },
      alertConfig: c.alertConfig,
      todoRiesgoPolicies: mergeArrayByKey(
        c.todoRiesgoPolicies,
        l.todoRiesgoPolicies,
        (p) => p.id || `${p.insurer}|${p.policyNumber}`,
        20
      ),
      history: mergeArrayByKey(c.history, l.history, (h) => h.id, 40),
      orders: Array.from(ordersMap.values()),
      documentsMeta: mergeArrayByKey(
        c.documentsMeta,
        l.documentsMeta,
        (d) => d.sha256Hex || d.id,
        40
      ),
    };
  }

  return { version: 1, byPlate };
}

/**
 * Conflict-safe reconciliation of RtmPeritajeStoreState (appointments, inspections, certificates).
 */
export function reconcileRtmStore(
  cloud: RtmPeritajeStoreState,
  local: RtmPeritajeStoreState
): RtmPeritajeStoreState {
  const byPlate: Record<string, VehicleRtmPeritajeState> = {};
  const allPlates = new Set([...Object.keys(cloud.byPlate), ...Object.keys(local.byPlate)]);

  for (const plate of allPlates) {
    const c = cloud.byPlate[plate];
    const l = local.byPlate[plate];
    if (c && !l) {
      byPlate[plate] = c;
      continue;
    }
    if (l && !c) {
      byPlate[plate] = l;
      continue;
    }
    if (!c || !l) continue;

    const apptMap = new Map<string, VehicleRtmPeritajeState['appointments'][number]>();
    for (const a of c.appointments) apptMap.set(a.id, a);
    for (const a of l.appointments) {
      const existing = apptMap.get(a.id);
      if (!existing || parseSyncTimestampMs(a.updatedAt) > parseSyncTimestampMs(existing.updatedAt)) {
        apptMap.set(a.id, a);
      }
    }

    const useLocalRtm =
      parseSyncTimestampMs(l.rtm.lastConsultedAt) > parseSyncTimestampMs(c.rtm.lastConsultedAt) ||
      (c.rtm.status !== 'verified' && l.rtm.status === 'verified');

    byPlate[plate] = {
      plate,
      rtm: useLocalRtm ? { ...c.rtm, ...l.rtm } : { ...l.rtm, ...c.rtm },
      alertConfig: c.alertConfig,
      appointments: Array.from(apptMap.values()),
      inspectionHistory: mergeArrayByKey(
        c.inspectionHistory,
        l.inspectionHistory,
        (h) => h.id || `${h.inspectionDate}|${h.certificateNumber}`,
        30
      ),
      certificatesMeta: mergeArrayByKey(
        c.certificatesMeta,
        l.certificatesMeta,
        (d) => d.sha256Hex || d.id,
        30
      ),
    };
  }

  return { version: 1, byPlate };
}

/**
 * Reconciles user preferences by timestamp; cloud wins on ties or when no newer local edit exists.
 */
export function reconcilePreferencesByTimestamp(params: {
  cloud: UserPreferences;
  local: UserPreferences;
  cloudUpdatedAt?: string | null;
  localUpdatedAt?: string | null;
}): { preferences: UserPreferences; localWon: boolean } {
  const cloudMs = parseSyncTimestampMs(params.cloudUpdatedAt);
  const localMs = parseSyncTimestampMs(params.localUpdatedAt);
  if (localMs > cloudMs) {
    return {
      preferences: sanitizeUserPreferences(params.local),
      localWon: true,
    };
  }
  return {
    preferences: sanitizeUserPreferences(params.cloud),
    localWon: false,
  };
}

/**
 * Reconciles driver extra documents (license + all-risk policy) by timestamp,
 * filling blank fields from the older copy without overwriting newer non-empty values.
 */
export function reconcileDriverDocs(params: {
  cloud: DriverExtraDocs;
  local: DriverExtraDocs;
  cloudUpdatedAt?: string | null;
  localUpdatedAt?: string | null;
}): { docs: DriverExtraDocs; localWon: boolean } {
  const cloudMs = parseSyncTimestampMs(params.cloudUpdatedAt);
  const localMs = parseSyncTimestampMs(params.localUpdatedAt);
  const localWon = localMs > cloudMs;
  const primary = localWon ? params.local : params.cloud;
  const secondary = localWon ? params.cloud : params.local;

  return {
    docs: {
      driverLicenseExpiryDate:
        primary.driverLicenseExpiryDate ?? secondary.driverLicenseExpiryDate ?? null,
      driverLicenseCategory:
        primary.driverLicenseCategory || secondary.driverLicenseCategory || 'A2 / B1',
      allRiskExpiryDate: primary.allRiskExpiryDate ?? secondary.allRiskExpiryDate ?? null,
      allRiskInsurer: primary.allRiskInsurer || secondary.allRiskInsurer || '',
      allRiskPolicyNumber: primary.allRiskPolicyNumber || secondary.allRiskPolicyNumber || '',
      allRiskPhone: primary.allRiskPhone || secondary.allRiskPhone || '',
    },
    localWon,
  };
}

/**
 * Reconciles notifications across devices with zero duplicates and monotonic `read` state
 * (if read on any device, it remains read across all devices).
 */
export function reconcileNotifications(
  cloud: PersistedVehicleNotification[],
  local: PersistedVehicleNotification[]
): PersistedVehicleNotification[] {
  const byKey = new Map<string, PersistedVehicleNotification>();

  for (const n of cloud) {
    const key = n.dedupeKey || n.id;
    byKey.set(key, n);
  }
  for (const n of local) {
    const key = n.dedupeKey || n.id;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, n);
    } else {
      const newer =
        parseSyncTimestampMs(n.createdAt) > parseSyncTimestampMs(existing.createdAt)
          ? n
          : existing;
      byKey.set(key, {
        ...newer,
        id: existing.id,
        read: existing.read || n.read,
      });
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) => parseSyncTimestampMs(b.createdAt) - parseSyncTimestampMs(a.createdAt)
  );
}

/**
 * Enqueues a pending offline sync operation, coalescing repeated edits to the same
 * `(uid, domain, entityKey)` so reconnecting never replays stale mutations or creates duplicates.
 */
export function enqueuePendingSyncOperation(
  queue: PendingSyncOperation[],
  incoming: PendingSyncOperation
): PendingSyncOperation[] {
  const next = [...queue];
  const existingIdx = next.findIndex(
    (op) =>
      op.uid === incoming.uid &&
      op.domain === incoming.domain &&
      op.entityKey === incoming.entityKey
  );

  if (existingIdx === -1) {
    next.push(incoming);
    return next;
  }

  const existing = next[existingIdx];
  const existingMs = parseSyncTimestampMs(existing.updatedAt);
  const incomingMs = parseSyncTimestampMs(incoming.updatedAt);

  // Merge tombstones from both operations so offline vehicle deletions are never lost
  const tombstoneMap = new Map<string, DeletedVehicleTombstone>();
  for (const t of [...(existing.tombstones ?? []), ...(incoming.tombstones ?? [])]) {
    const key = normalizePlateKey(t.plate) || t.vehicleId;
    if (!key) continue;
    const prev = tombstoneMap.get(key);
    if (!prev || parseSyncTimestampMs(t.deletedAt) >= parseSyncTimestampMs(prev.deletedAt)) {
      tombstoneMap.set(key, t);
    }
  }
  const mergedTombstones = Array.from(tombstoneMap.values());

  if (incomingMs >= existingMs) {
    next[existingIdx] = {
      ...incoming,
      tombstones: mergedTombstones.length > 0 ? mergedTombstones : undefined,
      attempts: 0,
    };
  } else {
    next[existingIdx] = {
      ...existing,
      tombstones: mergedTombstones.length > 0 ? mergedTombstones : undefined,
    };
  }

  return next;
}

export function removePendingSyncOperations(
  queue: PendingSyncOperation[],
  completedIds: string[]
): PendingSyncOperation[] {
  if (completedIds.length === 0) return queue;
  const completed = new Set(completedIds);
  return queue.filter((op) => !completed.has(op.id));
}

/**
 * Returns every localStorage key that contains private user/session data and must be
 * erased on sign-out, while leaving non-private device keys untouched.
 */
export function collectPrivateLocalStorageKeysToPurge(
  existingKeys: string[],
  uid?: string | null
): string[] {
  const exactSet = new Set<string>(PRIVATE_LOCAL_STORAGE_KEYS);
  const toPurge = new Set<string>();

  for (const key of existingKeys) {
    if (exactSet.has(key)) {
      toPurge.add(key);
      continue;
    }
    if (PRIVATE_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      toPurge.add(key);
      continue;
    }
    if (uid && uid.length >= 6 && key.includes(uid)) {
      toPurge.add(key);
    }
  }

  return Array.from(toPurge);
}

/**
 * Identifies transient offline / network errors so writes can be safely queued for reconnect.
 */
export function isOfflineOrTransientNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === 'string'
        ? error.toLowerCase()
        : '';
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : '';

  return (
    code === 'unavailable' ||
    code === 'network-request-failed' ||
    code === 'deadline-exceeded' ||
    msg.includes('client is offline') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('unavailable')
  );
}
