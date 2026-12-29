import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areUserPreferencesEqual,
  buildNewUserProfilePayload,
  DEFAULT_USER_PREFERENCES,
  isValidUserUid,
  reconcileExistingUserOnLogin,
  sanitizeDisplayName,
  sanitizeEmail,
  sanitizePhotoURL,
  sanitizeUserPreferences,
} from './userAccountLogic';

test('isValidUserUid enforces blueprint UID pattern and length bounds', () => {
  assert.equal(isValidUserUid('abcDEF_123-xyz'), true);
  assert.equal(isValidUserUid(''), false);
  assert.equal(isValidUserUid('../escape'), false);
  assert.equal(isValidUserUid('a'.repeat(129)), false);
});

test('sanitizeUserPreferences clamps bounds and rejects invalid enum values', () => {
  const sanitized = sanitizeUserPreferences({
    tempUnit: 'F',
    windUnit: 'm/s',
    defaultRadiusKm: 999,
    gpsEnabled: true,
    pushEnabled: true,
    theme: 'dark',
  });

  assert.deepEqual(sanitized, {
    tempUnit: 'F',
    windUnit: 'm/s',
    defaultRadiusKm: 50,
    gpsEnabled: true,
    pushEnabled: true,
    theme: 'dark',
  });

  const fallback = sanitizeUserPreferences({
    tempUnit: 'K' as unknown as 'C',
    windUnit: 'mph' as unknown as 'km/h',
    defaultRadiusKm: -5,
    theme: 'neon' as unknown as 'light',
  });

  assert.deepEqual(fallback, {
    ...DEFAULT_USER_PREFERENCES,
    defaultRadiusKm: 1,
  });
});

test('sanitizePhotoURL accepts https/http URLs within 500 chars and strips invalid/data URLs', () => {
  assert.equal(
    sanitizePhotoURL('https://lh3.googleusercontent.com/a/avatar123=s96-c'),
    'https://lh3.googleusercontent.com/a/avatar123=s96-c'
  );
  assert.equal(sanitizePhotoURL('javascript:alert(1)'), '');
  assert.equal(sanitizePhotoURL('data:image/png;base64,AAAA'), '');
  assert.equal(sanitizePhotoURL(`https://example.com/${'a'.repeat(500)}`), '');
});

test('sanitizeEmail & sanitizeDisplayName enforce blueprint constraints', () => {
  assert.equal(sanitizeEmail('  piloto@troppa.co  '), 'piloto@troppa.co');
  assert.equal(sanitizeEmail('not-an-email'), '');
  assert.equal(sanitizeDisplayName('  ', 'piloto@troppa.co'), 'piloto');
  assert.equal(sanitizeDisplayName('A'.repeat(120), null).length, 80);
});

test('buildNewUserProfilePayload creates a single UID-keyed profile with preferences and metadata', () => {
  const payload = buildNewUserProfilePayload({
    authUser: {
      uid: 'uid_google_12345',
      displayName: 'Camila Rojas',
      email: 'camila@example.com',
      photoURL: 'https://lh3.googleusercontent.com/a/camila=s96-c',
    },
    localPreferences: {
      theme: 'dark',
      defaultRadiusKm: 15,
      pushEnabled: true,
    },
  });

  assert.equal(payload.uid, 'uid_google_12345');
  assert.equal(payload.ownerId, 'uid_google_12345');
  assert.equal(payload.displayName, 'Camila Rojas');
  assert.equal(payload.email, 'camila@example.com');
  assert.equal(payload.photoURL, 'https://lh3.googleusercontent.com/a/camila=s96-c');
  assert.equal(payload.pushEnabled, true);
  assert.equal(payload.preferences.theme, 'dark');
  assert.equal(payload.preferences.defaultRadiusKm, 15);
  assert.equal(payload.habeasDataAccepted, true);
});

test('reconcileExistingUserOnLogin preserves createdAt and cross-device preferences without duplicates', () => {
  const createdDate = new Date('2026-01-15T10:00:00.000Z');
  const existingDoc = {
    uid: 'uid_google_12345',
    ownerId: 'uid_google_12345',
    displayName: 'Nombre Viejo',
    email: 'camila@example.com',
    photoURL: 'https://lh3.googleusercontent.com/a/old=s96-c',
    city: 'medellin',
    habeasDataAccepted: true,
    reminderLeadDays: [30, 7, 1],
    pushEnabled: true,
    preferences: {
      tempUnit: 'F',
      windUnit: 'm/s',
      defaultRadiusKm: 25,
      gpsEnabled: true,
      pushEnabled: true,
      theme: 'dark',
    },
    createdAt: { toDate: () => createdDate },
    lastLoginAt: { toDate: () => new Date('2026-02-01T12:00:00.000Z') },
  };

  // Simulate signing in on a brand-new device with default light local preferences
  const result = reconcileExistingUserOnLogin({
    existingDoc,
    authUser: {
      uid: 'uid_google_12345',
      displayName: 'Camila Rojas Actualizada',
      email: 'camila@example.com',
      photoURL: 'https://lh3.googleusercontent.com/a/new=s96-c',
    },
    localPreferences: DEFAULT_USER_PREFERENCES,
    nowIso: '2026-12-14T20:00:00.000Z',
  });

  // Never overwrites immutable uid or createdAt, and never clobbers cloud preferences with local defaults
  assert.equal('uid' in result.patch, false);
  assert.equal('preferences' in result.patch, false);
  assert.equal(result.patch.displayName, 'Camila Rojas Actualizada');
  assert.equal(result.patch.photoURL, 'https://lh3.googleusercontent.com/a/new=s96-c');
  assert.equal(result.hydratedProfile.createdAt, '2026-01-15T10:00:00.000Z');
  assert.equal(result.hydratedProfile.lastLoginAt, '2026-12-14T20:00:00.000Z');
  assert.equal(result.hydratedProfile.city, 'medellin');
  assert.deepEqual(result.hydratedPreferences, existingDoc.preferences);
  assert.equal(
    areUserPreferencesEqual(result.hydratedPreferences, result.hydratedProfile.preferences),
    true
  );
});

test('reconcileExistingUserOnLogin smoothly backfills legacy user docs missing uid/email/preferences', () => {
  const legacyDoc = {
    ownerId: 'uid_legacy_999',
    displayName: 'Usuario Previo',
    city: 'bogota',
    habeasDataAccepted: true,
    reminderLeadDays: [30, 15, 7, 3, 1],
    pushEnabled: true,
    createdAt: '2025-11-01T08:30:00.000Z',
  };

  const result = reconcileExistingUserOnLogin({
    existingDoc: legacyDoc,
    authUser: {
      uid: 'uid_legacy_999',
      displayName: 'Usuario Previo',
      email: 'legacy@troppa.co',
      photoURL: 'https://lh3.googleusercontent.com/a/legacy=s96-c',
    },
    localPreferences: { theme: 'dark', defaultRadiusKm: 12 },
  });

  assert.equal(result.patch.uid, 'uid_legacy_999');
  assert.equal(result.patch.email, 'legacy@troppa.co');
  assert.equal(result.patch.photoURL, 'https://lh3.googleusercontent.com/a/legacy=s96-c');
  assert.ok(result.patch.preferences);
  assert.equal(result.patch.preferences.theme, 'dark');
  assert.equal(result.patch.preferences.pushEnabled, true);
  assert.equal(result.hydratedProfile.createdAt, '2025-11-01T08:30:00.000Z');
});
