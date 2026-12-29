import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  flipVehicleImageHorizontally,
  removeBackgroundAndVerifyTransparency,
  verifyBufferTransparency,
} from './vehicleImageSegmentation.ts';

async function createSyntheticVehicleStudioImage(params: {
  width: number;
  height: number;
  bg: [number, number, number];
  bodyColor: [number, number, number];
  checkerboard?: boolean;
  withEnclosedWheelHole?: boolean;
  asymmetricLeftNose?: boolean;
}): Promise<Buffer> {
  const { width, height, bg, bodyColor } = params;
  const raw = Buffer.alloc(width * height * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      let r = bg[0];
      let g = bg[1];
      let b = bg[2];

      if (params.checkerboard) {
        const tile = (Math.floor(x / 8) + Math.floor(y / 8)) % 2;
        const v = tile === 0 ? 255 : 204;
        r = v;
        g = v;
        b = v;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  // Draw a centered vehicle body silhouette (well away from canvas borders)
  const left = Math.floor(width * 0.2);
  const right = Math.floor(width * 0.8);
  const top = Math.floor(height * 0.3);
  const bottom = Math.floor(height * 0.72);

  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const idx = (y * width + x) * 4;
      raw[idx] = bodyColor[0];
      raw[idx + 1] = bodyColor[1];
      raw[idx + 2] = bodyColor[2];
      raw[idx + 3] = 255;
    }
  }

  // Add distinctive bright headlight on the left side when testing horizontal flip
  if (params.asymmetricLeftNose) {
    for (let y = top + 6; y <= top + 16; y++) {
      for (let x = left + 2; x <= left + 14; x++) {
        const idx = (y * width + x) * 4;
        raw[idx] = 240;
        raw[idx + 1] = 210;
        raw[idx + 2] = 40;
        raw[idx + 3] = 255;
      }
    }
  }

  // Add dark rubber wheels with an enclosed white spoke/frame hole inside
  if (params.withEnclosedWheelHole) {
    const cx = Math.floor(width * 0.35);
    const cy = Math.floor(height * 0.65);
    for (let y = cy - 18; y <= cy + 18; y++) {
      for (let x = cx - 18; x <= cx + 18; x++) {
        const dist = Math.hypot(x - cx, y - cy);
        const idx = (y * width + x) * 4;
        if (dist <= 18 && dist >= 9) {
          raw[idx] = 26;
          raw[idx + 1] = 28;
          raw[idx + 2] = 32;
          raw[idx + 3] = 255;
        } else if (dist < 8) {
          raw[idx] = bg[0];
          raw[idx + 1] = bg[1];
          raw[idx + 2] = bg[2];
          raw[idx + 3] = 255;
        }
      }
    }
  }

  return sharp(raw, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

test('removes pure white studio background to real alpha PNG with zero cropping', async () => {
  const input = await createSyntheticVehicleStudioImage({
    width: 240,
    height: 140,
    bg: [255, 255, 255],
    bodyColor: [185, 24, 34], // Red Mazda / car
  });

  const before = await verifyBufferTransparency(input);
  assert.equal(before.verifiedTransparent, false);

  const result = await removeBackgroundAndVerifyTransparency(input, {
    outputFormat: 'png',
    vehicleColorHint: 'Rojo Alma',
  });

  assert.equal(result.mimeType, 'image/png');
  assert.equal(result.segmentationMethod, 'sharp_border_matte');
  assert.equal(result.alphaReport.verifiedTransparent, true);
  assert.equal(result.alphaReport.hasAlphaChannel, true);
  assert.equal(result.alphaReport.transparentCornerCount, 4);
  assert.ok(result.alphaReport.transparentBorderRatio >= 0.95);
  assert.equal(result.alphaReport.isCroppedAtEdge, false);
  assert.ok(result.alphaReport.opaqueSubjectRatio > 0.35);
});

test('removes light-gray studio cyclorama background and outputs transparent WebP', async () => {
  const input = await createSyntheticVehicleStudioImage({
    width: 240,
    height: 140,
    bg: [222, 224, 228],
    bodyColor: [24, 26, 30], // Black Yamaha MT-03
  });

  const result = await removeBackgroundAndVerifyTransparency(input, {
    outputFormat: 'webp',
    vehicleColorHint: 'Negro',
  });

  assert.equal(result.mimeType, 'image/webp');
  assert.equal(result.alphaReport.format, 'webp');
  assert.equal(result.alphaReport.verifiedTransparent, true);
  assert.equal(result.alphaReport.transparentCornerCount, 4);
});

test('strips AI checkerboard pseudo-transparency into real alpha channel', async () => {
  const input = await createSyntheticVehicleStudioImage({
    width: 240,
    height: 140,
    bg: [255, 255, 255],
    bodyColor: [30, 96, 200], // Blue BYD EV
    checkerboard: true,
  });

  const result = await removeBackgroundAndVerifyTransparency(input, {
    outputFormat: 'png',
    vehicleColorHint: 'Azul',
  });

  assert.equal(result.alphaReport.verifiedTransparent, true);
  assert.equal(result.alphaReport.transparentCornerCount, 4);
  assert.ok(result.alphaReport.transparentBorderRatio >= 0.95);
});

test('cuts enclosed white studio hole inside dark motorcycle wheel/frame without erasing tires', async () => {
  const input = await createSyntheticVehicleStudioImage({
    width: 240,
    height: 140,
    bg: [255, 255, 255],
    bodyColor: [35, 38, 42],
    withEnclosedWheelHole: true,
  });

  const result = await removeBackgroundAndVerifyTransparency(input, {
    outputFormat: 'png',
    vehicleColorHint: 'Negro',
  });

  assert.equal(result.alphaReport.verifiedTransparent, true);
  // Decode output pixels and confirm interior transparent pixels exist inside the subject bounding box
  const { data, info } = await sharp(result.buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Count transparent pixels inside the center band of the trimmed image (where the wheel hole lives)
  let interiorTransparent = 0;
  for (let y = Math.floor(info.height * 0.45); y < Math.floor(info.height * 0.9); y++) {
    for (let x = Math.floor(info.width * 0.15); x < Math.floor(info.width * 0.45); x++) {
      const a = data[(y * info.width + x) * 4 + 3];
      if (a < 24) interiorTransparent++;
    }
  }
  assert.ok(interiorTransparent >= 50, `Expected enclosed wheel hole transparency, got ${interiorTransparent}`);
});

test('preserves already-transparent native alpha PNG without degradation', async () => {
  const width = 180;
  const height = 100;
  const raw = Buffer.alloc(width * height * 4, 0);
  for (let y = 25; y < 75; y++) {
    for (let x = 35; x < 145; x++) {
      const idx = (y * width + x) * 4;
      raw[idx] = 240;
      raw[idx + 1] = 240;
      raw[idx + 2] = 242;
      raw[idx + 3] = 255;
    }
  }
  const nativePng = await sharp(raw, { raw: { width, height, channels: 4 } }).png().toBuffer();

  const result = await removeBackgroundAndVerifyTransparency(nativePng, {
    outputFormat: 'png',
    vehicleColorHint: 'Blanco Perlado',
  });

  assert.equal(result.segmentationMethod, 'native_alpha');
  assert.equal(result.alphaReport.verifiedTransparent, true);
  assert.equal(result.alphaReport.transparentCornerCount, 4);
});

test('flipVehicleImageHorizontally mirrors vehicle cleanly while preserving RGBA transparency', async () => {
  const input = await createSyntheticVehicleStudioImage({
    width: 200,
    height: 120,
    bg: [255, 255, 255],
    bodyColor: [40, 45, 55],
    asymmetricLeftNose: true,
  });
  const cutout = await removeBackgroundAndVerifyTransparency(input, { outputFormat: 'png' });
  const flipped = await flipVehicleImageHorizontally(cutout.buffer, 'png');
  const report = await verifyBufferTransparency(flipped);
  assert.equal(report.verifiedTransparent, true);

  // Confirm the yellow headlight moved from left half to right half
  const { data, info } = await sharp(flipped).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let yellowLeft = 0;
  let yellowRight = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const idx = (y * info.width + x) * 4;
      if (data[idx + 3] > 200 && data[idx] > 200 && data[idx + 1] > 180 && data[idx + 2] < 80) {
        if (x < info.width / 2) yellowLeft++;
        else yellowRight++;
      }
    }
  }
  assert.ok(yellowRight > yellowLeft && yellowRight > 40, 'Expected headlight to flip to opposite side');
});
