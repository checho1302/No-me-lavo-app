import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultVehicleProfile } from './vehicleLogic.ts';
import type { GarageVehicleRecord } from './garageLogic.ts';
import {
  auditExistingGarageVehicle,
  auditExistingGarageVehicles,
} from './existingVehicleAuditLogic.ts';

function makeVehicle(overrides: {
  id: string;
  plate: string;
  type: 'carro' | 'moto';
  brand: string;
  line: string;
  year: string;
  color: string;
  meta?: Partial<GarageVehicleRecord['meta']>;
}): GarageVehicleRecord {
  const profile = createDefaultVehicleProfile();
  profile.vehicle = {
    type: overrides.type,
    brand: overrides.brand,
    model: overrides.line,
    year: overrides.year,
    plate: overrides.plate,
    displacementCc: overrides.type === 'moto' ? '200' : '1998',
  };
  return {
    id: overrides.id,
    plate: overrides.plate,
    createdAt: '2026-01-01T00:00:00.000Z',
    profile,
    meta: {
      line: overrides.line,
      color: overrides.color,
      city: 'bogota',
      serviceType: 'particular',
      specsStatus: 'verified',
      specsCheckedAt: '2026-01-01T00:00:00.000Z',
      soatInsurer: 'Sura',
      soatCheckedAt: null,
      rtmCdaName: '',
      rtmCheckedAt: null,
      fines: {
        consultationStatus: 'pending',
        lastCheckedAt: null,
        sourceLabel: 'SIMIT',
        items: [],
      },
      taxes: {
        consultationStatus: 'pending',
        year: 2026,
        status: 'pending_query',
        dueDate: null,
        discountDueDate: null,
        amountCop: null,
        lastCheckedAt: null,
        sourceLabel: 'Hacienda',
      },
      maintenanceReminders: [],
      ...(overrides.meta ?? {}),
    },
  };
}

test('preserves user real photos untouched and never marks them for overwrite or deletion', () => {
  const v = makeVehicle({
    id: 'v_user_photo',
    plate: 'ABC123',
    type: 'carro',
    brand: 'Mazda',
    line: 'CX-30 Grand Touring',
    year: '2024',
    color: 'Rojo',
    meta: {
      sideImageSource: 'user_photo',
      sideImageStoragePath: 'users/u1/vehicles/v_user_photo/photos/real.png',
      imageTransparentVerified: false,
    },
  });

  const audit = auditExistingGarageVehicle(v);
  assert.equal(audit.status, 'ok');
  assert.equal(audit.preservesUserPhoto, true);
  assert.equal(audit.canAutoResolveImageWithoutPaidCalls, false);
});

test('detects generic images, wrong-year/generation refs, non-transparent JPEGs, and unconfirmed representative images non-destructively', () => {
  const genericVeh = makeVehicle({
    id: 'v_generic',
    plate: 'DEF456',
    type: 'carro',
    brand: 'Mazda',
    line: 'CX-30',
    year: '2024',
    color: 'Rojo',
    meta: {
      sideImageSource: 'generic_silhouette',
    },
  });

  const wrongGenVeh = makeVehicle({
    id: 'v_wrong_gen',
    plate: 'GHI789',
    type: 'carro',
    brand: 'Mazda',
    line: 'CX-30',
    year: '2024',
    color: 'Rojo',
    meta: {
      sideImageSource: 'carimages_api',
      carImagesRef: {
        provider: 'carimages_api',
        make: 'Mazda',
        model: 'CX-30',
        year: '2018', // mismatched year/generation
        type: 'any',
        view: 'side',
        width: 800,
        format: 'webp',
        renderKey: 'ci_v1|mazda|cx-30|2018',
        verifiedFound: true,
        verifiedAt: '2026-01-01T00:00:00.000Z',
      },
    },
  });

  const opaqueJpgVeh = makeVehicle({
    id: 'v_opaque_jpg',
    plate: 'JKL12D',
    type: 'moto',
    brand: 'Bajaj',
    line: 'Pulsar NS 200',
    year: '2024',
    color: 'Negro',
    meta: {
      sideImageSource: 'authorized_catalog',
      sideImageUrl: 'https://cdn.example.com/ns200.jpg',
      imageTransparentVerified: false,
    },
  });

  const unconfirmedVeh = makeVehicle({
    id: 'v_unconfirmed',
    plate: 'MNO34E',
    type: 'moto',
    brand: 'Bajaj',
    line: 'Pulsar NS 200',
    year: '2024',
    color: 'Negro',
    meta: {
      sideImageSource: 'gemini_representative',
      sideImageUrl: '/assets/ns200.png',
      imageTransparentVerified: true,
      imageVerificationStatus: 'representative_unverified',
      imageRequiresUserConfirmation: true,
    },
  });

  const results = auditExistingGarageVehicles([
    genericVeh,
    wrongGenVeh,
    opaqueJpgVeh,
    unconfirmedVeh,
  ]);

  assert.equal(results[0].status, 'needs_image_upgrade');
  assert.equal(results[0].canAutoResolveImageWithoutPaidCalls, true);

  assert.equal(results[1].status, 'needs_image_upgrade');
  assert.equal(results[1].hasGenerationOrIdentityMismatch, true);

  assert.equal(results[2].status, 'needs_transparency_fix');
  assert.equal(results[2].hasVisibleBackgroundOrUnverifiedAlpha, true);
  assert.equal(results[2].canAutoResolveImageWithoutPaidCalls, true);

  assert.equal(results[3].status, 'needs_user_confirmation');
  assert.equal(results[3].needsUserConfirmation, true);
  assert.equal(results[3].canAutoResolveImageWithoutPaidCalls, false);
});
