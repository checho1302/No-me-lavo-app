import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFirebaseAuthCode,
  formatSocialAuthError,
  getAuthProviderDisplayLabel,
} from './authErrorMessages';

test('extractFirebaseAuthCode extracts code from Firebase error objects and Error messages', () => {
  assert.equal(
    extractFirebaseAuthCode({ code: 'auth/operation-not-allowed' }),
    'auth/operation-not-allowed'
  );
  assert.equal(
    extractFirebaseAuthCode(new Error('Firebase: Error (auth/popup-blocked).')),
    'auth/popup-blocked'
  );
  assert.equal(
    extractFirebaseAuthCode(new Error('OPERATION_NOT_ALLOWED : The identity provider configuration is not found.')),
    'auth/operation-not-allowed'
  );
  assert.equal(extractFirebaseAuthCode(null), '');
});

test('formatSocialAuthError suppresses user-cancelled popups and surfaces Apple console enablement guidance', () => {
  const cancelled = formatSocialAuthError({ code: 'auth/popup-closed-by-user' }, 'apple');
  assert.equal(cancelled.shouldDisplay, false);
  assert.equal(cancelled.message, '');

  const appleDisabled = formatSocialAuthError({ code: 'auth/operation-not-allowed' }, 'apple', {
    projectId: 'crypto-drive-vvr20',
    callbackUrl: 'https://crypto-drive-vvr20.firebaseapp.com/__/auth/handler',
  });
  assert.equal(appleDisabled.shouldDisplay, true);
  assert.equal(appleDisabled.needsConsoleEnablement, true);
  assert.match(appleDisabled.message, /Apple/);
  assert.match(appleDisabled.message, /Firebase Console/);
  assert.match(appleDisabled.message, /crypto-drive-vvr20\.firebaseapp\.com\/__\/auth\/handler/);

  const conflict = formatSocialAuthError(
    { code: 'auth/account-exists-with-different-credential' },
    'google'
  );
  assert.equal(conflict.shouldDisplay, true);
  assert.match(conflict.message, /Ya existe una cuenta/);
});

test('getAuthProviderDisplayLabel distinguishes Apple, Google, and fallback providers', () => {
  assert.equal(getAuthProviderDisplayLabel([{ providerId: 'apple.com' }]), 'Apple');
  assert.equal(getAuthProviderDisplayLabel([{ providerId: 'google.com' }]), 'Google');
  assert.equal(getAuthProviderDisplayLabel([]), 'Firebase Auth');
});
