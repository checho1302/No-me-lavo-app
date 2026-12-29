import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { VehicleBackgroundRemovalService } from './vehicleBackgroundRemovalService.ts';

async function createSyntheticCarBuffer(params: {
  bgType: 'transparent' | 'white' | 'gray' | 'black' | 'checkerboard';
  width?: number;
  height?: number;
  withWhiteHalo?: boolean;
}): Promise<Buffer> {
  const width = params.width ?? 480;
  const height = params.height ?? 260;
  const rgba = Buffer.alloc(width * height * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (params.bgType === 'transparent') {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      } else if (params.bgType === 'white') {
        rgba[idx] = 255;
        rgba[idx + 1] = 255;
        rgba[idx + 2] = 255;
        rgba[idx + 3] = 255;
      } else if (params.bgType === 'gray') {
        rgba[idx] = 212;
        rgba[idx + 1] = 214;
        rgba[idx + 2] = 216;
        rgba[idx + 3] = 255;
      } else if (params.bgType === 'black') {
        rgba[idx] = 4;
        rgba[idx + 1] = 4;
        rgba[idx + 2] = 5;
        rgba[idx + 3] = 255;
      } else {
        // Classic 8x8 pseudo-transparent checkerboard
        const isWhiteCell = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 === 0;
        const c = isWhiteCell ? 250 : 196;
        rgba[idx] = c;
        rgba[idx + 1] = c;
        rgba[idx + 2] = c;
        rgba[idx + 3] = 255;
      }
    }
  }

  // Draw a centered red SUV silhouette (Mazda CX-30 style) with dark wheels & glass
  for (let y = 85; y < 195; y++) {
    for (let x = 90; x < 390; x++) {
      const idx = (y * width + x) * 4;
      const isBorderHalo =
        params.withWhiteHalo && (y === 85 || y === 194 || x === 90 || x === 389);
      if (isBorderHalo) {
        rgba[idx] = 250;
        rgba[idx + 1] = 250;
        rgba[idx + 2] = 250;
        rgba[idx + 3] = 255;
      } else {
        rgba[idx] = 185;
        rgba[idx + 1] = 26;
        rgba[idx + 2] = 36;
        rgba[idx + 3] = 255;
      }
    }
  }
  // Roof cabin
  for (let y = 55; y < 90; y++) {
    for (let x = 155; x < 335; x++) {
      const idx = (y * width + x) * 4;
      rgba[idx] = 40;
      rgba[idx + 1] = 52;
      rgba[idx + 2] = 66;
      rgba[idx + 3] = 255;
    }
  }
  // Front & rear dark tires with silver alloy hub
  for (const cx of [150, 330]) {
    const cy = 195;
    for (let y = cy - 28; y <= cy + 28; y++) {
      for (let x = cx - 28; x <= cx + 28; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= 28) {
          const idx = (y * width + x) * 4;
          if (d <= 14) {
            rgba[idx] = 175;
            rgba[idx + 1] = 180;
            rgba[idx + 2] = 186;
            rgba[idx + 3] = 255;
          } else {
            rgba[idx] = 28;
            rgba[idx + 1] = 30;
            rgba[idx + 2] = 34;
            rgba[idx + 3] = 255;
          }
        }
      }
    }
  }

  return sharp(rgba, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

test('preserves already-compliant native transparent PNG without re-segmenting and caches by SHA-256', async () => {
  const svc = new VehicleBackgroundRemovalService();
  const transparentCar = await createSyntheticCarBuffer({ bgType: 'transparent' });

  const first = await svc.processVehicleImageBackground(transparentCar, {
    outputFormat: 'png',
    vehicleColorHint: 'Rojo',
  });
  assert.equal(first.ok, true);
  assert.equal(first.segmentationMethod, 'native_alpha');
  assert.equal(first.modified, false);
  assert.equal(first.cacheHit, false);
  assert.equal(first.qualityReport.passesMandatoryTransparency, true);
  assert.equal(first.qualityReport.detectedBackgroundKind, 'transparent');

  const second = await svc.processVehicleImageBackground(transparentCar, {
    outputFormat: 'png',
    vehicleColorHint: 'Rojo',
  });
  assert.equal(second.cacheHit, true);
  assert.equal(second.inputSha256, first.inputSha256);
});

test('removes solid white, solid gray, solid black, and checkerboard backgrounds into verified real alpha PNGs', async () => {
  const svc = new VehicleBackgroundRemovalService();

  for (const bgType of ['white', 'gray', 'black', 'checkerboard'] as const) {
    const raw = await createSyntheticCarBuffer({ bgType });
    const preAudit = await svc.inspectImageTransparencyAndQuality(raw, {
      vehicleColorHint: 'Rojo',
    });
    assert.equal(preAudit.passesMandatoryTransparency, false, `Pre-audit must reject ${bgType}`);
    assert.equal(preAudit.detectedBackgroundKind, bgType, `Must classify ${bgType} accurately`);
    if (bgType === 'checkerboard') {
      assert.equal(preAudit.hasCheckerboardPattern, true);
    }

    const cleaned = await svc.processVehicleImageBackground(raw, {
      outputFormat: 'png',
      vehicleColorHint: 'Rojo',
      sourceProvider: 'user_photo',
    });
    assert.equal(cleaned.ok, true, `Cleanup must succeed for ${bgType}`);
    assert.equal(cleaned.alphaReport.verifiedTransparent, true, `Must have real alpha after ${bgType}`);
    assert.equal(
      cleaned.qualityReport.detectedBackgroundKind,
      'transparent',
      `Post-cleanup background must be transparent for ${bgType}`
    );
    assert.equal(cleaned.qualityReport.hasCheckerboardPattern, false);
    assert.equal(cleaned.qualityReport.subjectPreserved, true);
  }
});

test('detects and cleans white-halo edge fringe around transparent silhouette', async () => {
  const svc = new VehicleBackgroundRemovalService();
  const haloCar = await createSyntheticCarBuffer({
    bgType: 'transparent',
    withWhiteHalo: true,
  });

  const before = await svc.inspectImageTransparencyAndQuality(haloCar, {
    vehicleColorHint: 'Rojo',
  });
  assert.equal(before.hasWhiteHalo, true);
  assert.equal(before.passesMandatoryTransparency, false);

  const fixed = await svc.processVehicleImageBackground(haloCar, {
    outputFormat: 'png',
    vehicleColorHint: 'Rojo',
    sourceProvider: 'user_photo',
  });
  assert.equal(fixed.ok, true);
  assert.equal(fixed.qualityReport.hasWhiteHalo, false);
});

test('enforces CarImages commercial license gate before modifying opaque CarImages assets', async () => {
  const svc = new VehicleBackgroundRemovalService();
  const whiteBgCar = await createSyntheticCarBuffer({ bgType: 'white' });

  const blocked = await svc.processVehicleImageBackground(whiteBgCar, {
    sourceProvider: 'carimages_api',
    allowLicensedModification: false,
    outputFormat: 'png',
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.blockedByLicense, true);
  assert.equal(blocked.modified, false);
  assert.equal(blocked.reason, 'carimages_modification_not_licensed');

  const allowed = await svc.processVehicleImageBackground(whiteBgCar, {
    sourceProvider: 'carimages_api',
    allowLicensedModification: true,
    outputFormat: 'png',
  });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.blockedByLicense, false);
  assert.equal(allowed.modified, true);
  assert.equal(allowed.alphaReport.verifiedTransparent, true);
});
