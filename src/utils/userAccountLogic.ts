import type { UserPreferences } from '../types/weather';
import type { DriverExtraDocs } from './troppiAssistantLogic';
import {
  DEFAULT_USER_PRIVACY_SETTINGS,
  sanitizeDriverDocs,
  sanitizePrivacySettings,
  type UserPrivacySettings,
} from './cloudPersistenceLogic';
import {
  EXPIRATION_REMINDER_MODULES,
  sanitizeExpirationLeadDays,
  sanitizeReminderCategories,
  type ExpirationReminderModuleId,
} from './dashboardLiveConnectionLogic';

// Validation constants synchronized verbatim with firebase-blueprint.json and firestore.rules
export const USER_PROFILE_CONSTRAINTS = {
  uidMinLength: 1,
  uidMaxLength: 128,
  uidPattern: /^[a-zA-Z0-9_-]+$/,
  displayNameMinLength: 1,
  displayNameMaxLength: 80,
  emailMaxLength: 254,
  emailPattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  photoUrlMaxLength: 500,
  photoUrlPattern: /^https?:\/\/.+$/,
  cityMinLength: 2,
  cityMaxLength: 40,
  radiusMinKm: 1,
  radiusMaxKm: 50,
  allowedReminderLeadDays: [30, 15, 7, 3, 1] as const,
} as const;

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  tempUnit: 'C',
  windUnit: 'km/h',
  defaultRadiusKm: 10,
  gpsEnabled: false,
  pushEnabled: false,
  theme: 'light',
};

export interface AuthUserSnapshot {
  uid: string;
  displayName?: string | null;
  email?: string | null;
  photoURL?: string | null;
}

export interface StoredUserProfile {
  uid: string;
  ownerId: string;
  displayName: string;
  email: string;
  photoURL: string;
  city: string;
  habeasDataAccepted: boolean;
  reminderLeadDays: number[];
  reminderCategories: ExpirationReminderModuleId[];
  pushEnabled: boolean;
  preferences: UserPreferences;
  activeVehicleId: string;
  driverDocs: DriverExtraDocs;
  privacySettings: UserPrivacySettings;
  createdAt: string | null;
  lastLoginAt: string | null;
  updatedAt: string | null;
}

export interface NewUserProfileDocument {
  uid: string;
  ownerId: string;
  displayName: string;
  email: string;
  photoURL: string;
  city: string;
  habeasDataAccepted: boolean;
  reminderLeadDays: number[];
  reminderCategories: ExpirationReminderModuleId[];
  pushEnabled: boolean;
  preferences: UserPreferences;
  activeVehicleId: string;
  driverDocs: {
    driverLicenseExpiryDate: string;
    driverLicenseCategory: string;
    allRiskExpiryDate: string;
    allRiskInsurer: string;
    allRiskPolicyNumber: string;
    allRiskPhone: string;
  };
  privacySettings: UserPrivacySettings;
}

export interface ExistingUserLoginPatch {
  uid?: string;
  displayName: string;
  email: string;
  photoURL: string;
  preferences?: UserPreferences;
  pushEnabled?: boolean;
  reminderCategories?: ExpirationReminderModuleId[];
  activeVehicleId?: string;
  driverDocs?: {
    driverLicenseExpiryDate: string;
    driverLicenseCategory: string;
    allRiskExpiryDate: string;
    allRiskInsurer: string;
    allRiskPolicyNumber: string;
    allRiskPhone: string;
  };
  privacySettings?: UserPrivacySettings;
}

export function isValidUserUid(uid: unknown): uid is string {
  return (
    typeof uid === 'string' &&
    uid.length >= USER_PROFILE_CONSTRAINTS.uidMinLength &&
    uid.length <= USER_PROFILE_CONSTRAINTS.uidMaxLength &&
    USER_PROFILE_CONSTRAINTS.uidPattern.test(uid)
  );
}

export function sanitizeDisplayName(
  displayName?: string | null,
  email?: string | null,
  fallback = 'Conductor'
): string {
  const trimmedName = typeof displayName === 'string' ? displayName.trim() : '';
  const emailPrefix =
    typeof email === 'string' ? email.trim().split('@')[0]?.trim() ?? '' : '';
  const candidate = (trimmedName || emailPrefix || fallback).slice(
    0,
    USER_PROFILE_CONSTRAINTS.displayNameMaxLength
  );
  return candidate.length >= USER_PROFILE_CONSTRAINTS.displayNameMinLength
    ? candidate
    : fallback;
}

export function sanitizeEmail(email?: string | null): string {
  if (typeof email !== 'string') return '';
  const trimmed = email.trim().slice(0, USER_PROFILE_CONSTRAINTS.emailMaxLength);
  return USER_PROFILE_CONSTRAINTS.emailPattern.test(trimmed) ? trimmed : '';
}

export function sanitizePhotoURL(photoURL?: string | null): string {
  if (typeof photoURL !== 'string') return '';
  const trimmed = photoURL.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > USER_PROFILE_CONSTRAINTS.photoUrlMaxLength
  ) {
    return '';
  }
  return USER_PROFILE_CONSTRAINTS.photoUrlPattern.test(trimmed) ? trimmed : '';
}

export function sanitizeCity(city?: unknown, fallback = 'bogota'): string {
  if (typeof city !== 'string') return fallback;
  const trimmed = city.trim().slice(0, USER_PROFILE_CONSTRAINTS.cityMaxLength);
  return trimmed.length >= USER_PROFILE_CONSTRAINTS.cityMinLength ? trimmed : fallback;
}

export function sanitizeReminderLeadDays(raw: unknown): number[] {
  return sanitizeExpirationLeadDays(raw);
}

export function sanitizeUserPreferences(
  raw: unknown,
  fallback: UserPreferences = DEFAULT_USER_PREFERENCES
): UserPreferences {
  const source =
    raw && typeof raw === 'object' ? (raw as Partial<Record<keyof UserPreferences, unknown>>) : {};

  const tempUnit: UserPreferences['tempUnit'] =
    source.tempUnit === 'F' || source.tempUnit === 'C'
      ? source.tempUnit
      : fallback.tempUnit;

  const windUnit: UserPreferences['windUnit'] =
    source.windUnit === 'm/s' || source.windUnit === 'km/h'
      ? source.windUnit
      : fallback.windUnit;

  const rawRadius =
    typeof source.defaultRadiusKm === 'number' && Number.isFinite(source.defaultRadiusKm)
      ? Math.round(source.defaultRadiusKm)
      : fallback.defaultRadiusKm;
  const defaultRadiusKm = Math.min(
    USER_PROFILE_CONSTRAINTS.radiusMaxKm,
    Math.max(USER_PROFILE_CONSTRAINTS.radiusMinKm, rawRadius)
  );

  const gpsEnabled =
    typeof source.gpsEnabled === 'boolean' ? source.gpsEnabled : fallback.gpsEnabled;

  const pushEnabled =
    typeof source.pushEnabled === 'boolean' ? source.pushEnabled : fallback.pushEnabled;

  const theme: UserPreferences['theme'] =
    source.theme === 'dark' || source.theme === 'light' ? source.theme : fallback.theme;

  const rawLastVehicle =
    typeof source.lastSelectedVehicleId === 'string'
      ? source.lastSelectedVehicleId.trim().slice(0, USER_PROFILE_CONSTRAINTS.uidMaxLength)
      : typeof fallback.lastSelectedVehicleId === 'string'
        ? fallback.lastSelectedVehicleId.trim().slice(0, USER_PROFILE_CONSTRAINTS.uidMaxLength)
        : '';
  const validLastVehicle =
    rawLastVehicle.length > 0 && USER_PROFILE_CONSTRAINTS.uidPattern.test(rawLastVehicle)
      ? rawLastVehicle
      : undefined;

  const resolvedAutoPlayVoice =
    typeof source.troppiAutoPlayVoice === 'boolean'
      ? source.troppiAutoPlayVoice
      : typeof fallback.troppiAutoPlayVoice === 'boolean'
        ? fallback.troppiAutoPlayVoice
        : undefined;

  const resolvedHandsFreeEnabled =
    typeof source.troppiHandsFreeEnabled === 'boolean'
      ? source.troppiHandsFreeEnabled
      : typeof fallback.troppiHandsFreeEnabled === 'boolean'
        ? fallback.troppiHandsFreeEnabled
        : undefined;

  const resolvedHandsFreeWakeWord =
    typeof source.troppiHandsFreeWakeWord === 'boolean'
      ? source.troppiHandsFreeWakeWord
      : typeof fallback.troppiHandsFreeWakeWord === 'boolean'
        ? fallback.troppiHandsFreeWakeWord
        : undefined;

  const isValidNoiseProfile = (val: unknown): val is 'auto' | 'carro' | 'moto' =>
    val === 'auto' || val === 'carro' || val === 'moto';
  const resolvedDrivingNoiseProfile = isValidNoiseProfile(source.troppiDrivingNoiseProfile)
    ? source.troppiDrivingNoiseProfile
    : isValidNoiseProfile(fallback.troppiDrivingNoiseProfile)
      ? fallback.troppiDrivingNoiseProfile
      : undefined;

  return {
    tempUnit,
    windUnit,
    defaultRadiusKm,
    gpsEnabled,
    pushEnabled,
    theme,
    ...(validLastVehicle ? { lastSelectedVehicleId: validLastVehicle } : {}),
    ...(typeof resolvedAutoPlayVoice === 'boolean'
      ? { troppiAutoPlayVoice: resolvedAutoPlayVoice }
      : {}),
    ...(typeof resolvedHandsFreeEnabled === 'boolean'
      ? { troppiHandsFreeEnabled: resolvedHandsFreeEnabled }
      : {}),
    ...(typeof resolvedHandsFreeWakeWord === 'boolean'
      ? { troppiHandsFreeWakeWord: resolvedHandsFreeWakeWord }
      : {}),
    ...(resolvedDrivingNoiseProfile
      ? { troppiDrivingNoiseProfile: resolvedDrivingNoiseProfile }
      : {}),
  };
}

export function areUserPreferencesEqual(
  a: UserPreferences | null | undefined,
  b: UserPreferences | null | undefined
): boolean {
  if (!a || !b) return false;
  return (
    a.tempUnit === b.tempUnit &&
    a.windUnit === b.windUnit &&
    a.defaultRadiusKm === b.defaultRadiusKm &&
    a.gpsEnabled === b.gpsEnabled &&
    a.pushEnabled === b.pushEnabled &&
    a.theme === b.theme &&
    (a.lastSelectedVehicleId ?? '') === (b.lastSelectedVehicleId ?? '') &&
    (a.troppiAutoPlayVoice ?? true) === (b.troppiAutoPlayVoice ?? true) &&
    (a.troppiHandsFreeEnabled ?? false) === (b.troppiHandsFreeEnabled ?? false) &&
    (a.troppiHandsFreeWakeWord ?? true) === (b.troppiHandsFreeWakeWord ?? true) &&
    (a.troppiDrivingNoiseProfile ?? 'auto') === (b.troppiDrivingNoiseProfile ?? 'auto')
  );
}

/**
 * Converts Firestore Timestamp-like values, Date objects, or ISO strings into ISO-8601 strings.
 */
export function normalizeTimestampToIso(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      const date = (value as { toDate: () => Date }).toDate();
      return Number.isNaN(date.getTime()) ? null : date.toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Builds the initial Firestore document for a first-time Google/social user.
 * Caller attaches serverTimestamp() for createdAt, lastLoginAt, and updatedAt.
 */
export function buildNewUserProfilePayload(params: {
  authUser: AuthUserSnapshot;
  localPreferences?: Partial<UserPreferences> | null;
  city?: string;
}): NewUserProfileDocument {
  if (!isValidUserUid(params.authUser.uid)) {
    throw new Error('Invalid Firebase Auth UID');
  }

  const preferences = sanitizeUserPreferences(params.localPreferences, DEFAULT_USER_PREFERENCES);
  const email = sanitizeEmail(params.authUser.email);
  const displayName = sanitizeDisplayName(params.authUser.displayName, email);
  const photoURL = sanitizePhotoURL(params.authUser.photoURL);

  const sanitizedDriverDocs = sanitizeDriverDocs(null);
  return {
    uid: params.authUser.uid,
    ownerId: params.authUser.uid,
    displayName,
    email,
    photoURL,
    city: sanitizeCity(params.city),
    habeasDataAccepted: true,
    reminderLeadDays: [...USER_PROFILE_CONSTRAINTS.allowedReminderLeadDays],
    reminderCategories: [...EXPIRATION_REMINDER_MODULES],
    pushEnabled: preferences.pushEnabled,
    preferences,
    activeVehicleId: preferences.lastSelectedVehicleId ?? '',
    driverDocs: {
      driverLicenseExpiryDate: sanitizedDriverDocs.driverLicenseExpiryDate ?? '',
      driverLicenseCategory: sanitizedDriverDocs.driverLicenseCategory,
      allRiskExpiryDate: sanitizedDriverDocs.allRiskExpiryDate ?? '',
      allRiskInsurer: sanitizedDriverDocs.allRiskInsurer,
      allRiskPolicyNumber: sanitizedDriverDocs.allRiskPolicyNumber ?? '',
      allRiskPhone: sanitizedDriverDocs.allRiskPhone ?? '',
    },
    privacySettings: { ...DEFAULT_USER_PRIVACY_SETTINGS },
  };
}

function hasValidStoredPreferences(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Record<string, unknown>;
  return (
    (candidate.tempUnit === 'C' || candidate.tempUnit === 'F') &&
    (candidate.windUnit === 'km/h' || candidate.windUnit === 'm/s') &&
    typeof candidate.defaultRadiusKm === 'number' &&
    candidate.defaultRadiusKm >= USER_PROFILE_CONSTRAINTS.radiusMinKm &&
    candidate.defaultRadiusKm <= USER_PROFILE_CONSTRAINTS.radiusMaxKm &&
    typeof candidate.gpsEnabled === 'boolean' &&
    typeof candidate.pushEnabled === 'boolean' &&
    (candidate.theme === 'light' || candidate.theme === 'dark')
  );
}

/**
 * Reconciles an existing Firestore user document on sign-in without creating duplicates
 * or overwriting immutable fields (`ownerId`, `createdAt`, existing `uid`).
 * Preserves stored cross-device preferences whenever present in Firestore.
 */
export function reconcileExistingUserOnLogin(params: {
  existingDoc: Record<string, unknown>;
  authUser: AuthUserSnapshot;
  localPreferences?: Partial<UserPreferences> | null;
  nowIso?: string;
}): {
  patch: ExistingUserLoginPatch;
  hydratedProfile: StoredUserProfile;
  hydratedPreferences: UserPreferences;
} {
  if (!isValidUserUid(params.authUser.uid)) {
    throw new Error('Invalid Firebase Auth UID');
  }

  const { existingDoc, authUser } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();

  const fallbackLocalPrefs = sanitizeUserPreferences(
    params.localPreferences,
    DEFAULT_USER_PREFERENCES
  );
  const existingHasValidPrefs = hasValidStoredPreferences(existingDoc.preferences);

  // Cloud preferences win for returning users across devices; legacy docs without preferences
  // inherit the user's current pushEnabled flag + sanitized local preferences.
  const hydratedPreferences: UserPreferences = existingHasValidPrefs
    ? sanitizeUserPreferences(existingDoc.preferences, DEFAULT_USER_PREFERENCES)
    : sanitizeUserPreferences(
        {
          ...fallbackLocalPrefs,
          pushEnabled:
            typeof existingDoc.pushEnabled === 'boolean'
              ? existingDoc.pushEnabled
              : fallbackLocalPrefs.pushEnabled,
        },
        DEFAULT_USER_PREFERENCES
      );

  const authEmail = sanitizeEmail(authUser.email);
  const existingEmail = sanitizeEmail(
    typeof existingDoc.email === 'string' ? existingDoc.email : ''
  );
  const resolvedEmail = authEmail || existingEmail;

  const existingDisplayName =
    typeof existingDoc.displayName === 'string' ? existingDoc.displayName : '';
  const resolvedDisplayName = sanitizeDisplayName(
    authUser.displayName || existingDisplayName,
    resolvedEmail
  );

  const authPhoto = sanitizePhotoURL(authUser.photoURL);
  const existingPhoto = sanitizePhotoURL(
    typeof existingDoc.photoURL === 'string' ? existingDoc.photoURL : ''
  );
  const resolvedPhotoURL = authPhoto || existingPhoto;

  const resolvedCity = sanitizeCity(existingDoc.city);
  const resolvedHabeas =
    typeof existingDoc.habeasDataAccepted === 'boolean'
      ? existingDoc.habeasDataAccepted
      : true;
  const resolvedLeadDays = sanitizeReminderLeadDays(existingDoc.reminderLeadDays);
  const resolvedCategories = sanitizeReminderCategories(existingDoc.reminderCategories);
  const resolvedCreatedAt = normalizeTimestampToIso(existingDoc.createdAt);

  const patch: ExistingUserLoginPatch = {
    displayName: resolvedDisplayName,
    email: resolvedEmail,
    photoURL: resolvedPhotoURL,
  };

  const rawTopLevelActiveVehicleId =
    typeof existingDoc.activeVehicleId === 'string'
      ? existingDoc.activeVehicleId.trim().slice(0, 128)
      : '';
  const validTopLevelActiveVehicleId =
    rawTopLevelActiveVehicleId.length > 0 &&
    USER_PROFILE_CONSTRAINTS.uidPattern.test(rawTopLevelActiveVehicleId)
      ? rawTopLevelActiveVehicleId
      : '';

  // Prefer preferences.lastSelectedVehicleId, falling back to top-level activeVehicleId for backward compatibility
  const resolvedActiveVehicleId =
    hydratedPreferences.lastSelectedVehicleId || validTopLevelActiveVehicleId || '';

  const syncedPreferences: UserPreferences = resolvedActiveVehicleId
    ? { ...hydratedPreferences, lastSelectedVehicleId: resolvedActiveVehicleId }
    : hydratedPreferences;

  const resolvedDriverDocs = sanitizeDriverDocs(existingDoc.driverDocs);
  const resolvedPrivacySettings = sanitizePrivacySettings(
    existingDoc.privacySettings,
    DEFAULT_USER_PRIVACY_SETTINGS
  );

  // One-time backfill for legacy user documents created before newer cloud fields existed
  if (typeof existingDoc.uid !== 'string' || existingDoc.uid !== authUser.uid) {
    patch.uid = authUser.uid;
  }
  if (
    !existingHasValidPrefs ||
    (resolvedActiveVehicleId && !hydratedPreferences.lastSelectedVehicleId)
  ) {
    patch.preferences = syncedPreferences;
    patch.pushEnabled = syncedPreferences.pushEnabled;
  }
  if (!Array.isArray(existingDoc.reminderCategories)) {
    patch.reminderCategories = resolvedCategories;
  }
  if (
    typeof existingDoc.activeVehicleId !== 'string' ||
    (resolvedActiveVehicleId && existingDoc.activeVehicleId !== resolvedActiveVehicleId)
  ) {
    patch.activeVehicleId = resolvedActiveVehicleId;
  }
  if (!existingDoc.driverDocs || typeof existingDoc.driverDocs !== 'object') {
    patch.driverDocs = {
      driverLicenseExpiryDate: resolvedDriverDocs.driverLicenseExpiryDate ?? '',
      driverLicenseCategory: resolvedDriverDocs.driverLicenseCategory,
      allRiskExpiryDate: resolvedDriverDocs.allRiskExpiryDate ?? '',
      allRiskInsurer: resolvedDriverDocs.allRiskInsurer,
      allRiskPolicyNumber: resolvedDriverDocs.allRiskPolicyNumber ?? '',
      allRiskPhone: resolvedDriverDocs.allRiskPhone ?? '',
    };
  }
  if (!existingDoc.privacySettings || typeof existingDoc.privacySettings !== 'object') {
    patch.privacySettings = resolvedPrivacySettings;
  }

  const hydratedProfile: StoredUserProfile = {
    uid: authUser.uid,
    ownerId: authUser.uid,
    displayName: resolvedDisplayName,
    email: resolvedEmail,
    photoURL: resolvedPhotoURL,
    city: resolvedCity,
    habeasDataAccepted: resolvedHabeas,
    reminderLeadDays: resolvedLeadDays,
    reminderCategories: resolvedCategories,
    pushEnabled: syncedPreferences.pushEnabled,
    preferences: syncedPreferences,
    activeVehicleId: resolvedActiveVehicleId,
    driverDocs: resolvedDriverDocs,
    privacySettings: resolvedPrivacySettings,
    createdAt: resolvedCreatedAt,
    lastLoginAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    patch,
    hydratedProfile,
    hydratedPreferences: syncedPreferences,
  };
}
