/**
 * Troppa — Automatic Backend A4 PDF Generator & Secure QR Verifier
 * for "Historial Vehicular Premium" (PlacAPI + Verifik).
 *
 * Corporate identity strictly aligned with Troppa:
 *  - Acid Lime #B5ED33 · Deep Charcoal #1D1F24 / #2B2B2B · Matte Surface #F4F5F6 · White #FFFFFF
 *  - Colombian License Plate Badge #FACC15
 *  - Format: A4 (595.28 × 841.89 pt), structured tables, running headers, page numbering ("Página X de Y").
 *  - Filename: Troppa_Historial_Vehicular_PLACA_FECHA.pdf
 *  - Legal clarity: Explicitly identified as a PRIVATE CONSULTATION REPORT, NOT an official RUNT certificate.
 *  - Privacy & QR security: QR encodes ONLY an opaque HMAC-signed report verification URL without PII and
 *    NEVER exposes personal data or allows downloading private documents without owner authentication.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import sharp from 'sharp';
import type {
  PremiumHistorySection,
  PremiumVehicleHistoryReport,
} from '../src/utils/premiumVehicleHistoryLogic.ts';
import {
  describeVerificationStatus,
  formatHistoryShortDate,
} from '../src/utils/premiumVehicleHistoryLogic.ts';
import {
  sanitizeFirestoreDocId,
  sanitizePlateForCloud,
} from '../src/utils/cloudPersistenceLogic.ts';
import {
  inferVehicleGeneration,
  recolorStudioVehiclePixels,
  resolveVehicleStudioPlan,
  type VehicleVisualSpec,
} from '../src/utils/vehicleSideImageLogic.ts';
import {
  readPrivateBufferForOwner,
  savePrivateBufferForOwner,
  verifyPrivatePdfForOwner,
} from './privateMediaStorage.ts';
import { vehicleImageService } from './vehicleImageService.ts';
import { removeBackgroundAndVerifyTransparency } from './vehicleImageSegmentation.ts';

// ============================================================================
// TYPES & CONSTANTS
// ============================================================================

export type PremiumPdfReportStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'partial'
  | 'failed';

export interface PremiumPdfReportMetadata {
  reportNumber: string;
  reportId: string;
  plate: string;
  vehicleId: string;
  fileName: string;
  mimeType: 'application/pdf';
  sizeBytes: number;
  sha256Hex: string;
  pageCount: number;
  status: PremiumPdfReportStatus;
  fileExists: boolean;
  isOfficialRuntCertificate: false;
  storagePath: string | null;
  storageBackend: 'firebase_storage' | 'server_private_vault' | 'ephemeral_session';
  consultedAt: string;
  expiresAt: string;
  verificationCode: string;
  verificationUrl: string;
  temporaryUrl: string | null;
  temporaryUrlExpiresAtMs: number | null;
  disclaimer: string;
}

export interface GeneratedPremiumPdfResult {
  buffer: Buffer;
  metadata: PremiumPdfReportMetadata;
}

export interface PublicQrVerificationRecord {
  reportNumber: string;
  maskedPlate: string;
  consultedAt: string;
  expiresAt: string;
  sha256Prefix: string;
  completeness: 'complete' | 'partial' | 'unavailable';
  providersCount: number;
  tokenHash: string;
  isOfficialRuntCertificate: false;
}

export interface PublicQrVerificationResult {
  valid: boolean;
  expired?: boolean;
  reportNumber: string;
  maskedPlate?: string;
  consultedAt?: string;
  expiresAt?: string;
  sha256Prefix?: string;
  completeness?: 'complete' | 'partial' | 'unavailable';
  providersCount?: number;
  documentKind: 'Informe privado de consulta vehicular Troppa';
  isOfficialRuntCertificate: false;
  downloadAvailableViaQr: false;
  message: string;
}

export const TROPPA_PDF_DISCLAIMER =
  'INFORME PRIVADO DE CONSULTA — Este documento es generado automáticamente por Troppa con fines informativos privados a partir de proveedores autorizados (PlacAPI y Verifik). NO constituye un certificado oficial del RUNT ni reemplaza constancias expedidas por autoridades de tránsito.';

const DATA_ROOT = path.resolve(process.cwd(), '.nomelavo-data');
const VERIFY_REGISTRY_PATH = path.join(DATA_ROOT, 'pdf-verify-registry.json');
const STUDIO_VEHICLES_DIR = path.resolve(process.cwd(), 'public', 'assets', 'vehicles');
const MAX_REGISTRY_ENTRIES = 500;

// Server-only HMAC signing key for QR verification tokens (never hardcoded, never exposed to client)
const REPORT_VERIFY_SECRET =
  (process.env.TROPPA_REPORT_VERIFY_SECRET ?? '').trim() ||
  crypto.randomBytes(32).toString('hex');

// Corporate Troppa Palette (strictly matching Troppa brand system)
const COLORS = {
  lime: '#B5ED33',
  limeSoft: '#ECFCCB',
  limeText: '#365314',
  charcoal: '#1D1F24',
  charcoalSoft: '#2B2B2B',
  slateText: '#4B5058',
  mutedText: '#767C86',
  surface: '#F4F5F6',
  surfaceLight: '#F8F9FA',
  border: '#E2E5E9',
  white: '#FFFFFF',
  plateYellow: '#FACC15',
  plateBorder: '#111111',
  warnBg: '#FEF3C7',
  warnText: '#92400E',
  dangerBg: '#FEE2E2',
  dangerText: '#991B1B',
  neutralBg: '#ECEEF0',
  neutralText: '#4B5058',
} as const;

// ============================================================================
// PURE FORMATTERS & SECURE QR VERIFICATION HELPERS
// ============================================================================

function formatBogotaDateStamp(iso: string): string {
  const parsed = Date.parse(iso);
  const d = Number.isFinite(parsed) ? new Date(parsed) : new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const yyyy = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const mm = parts.find((p) => p.type === 'month')?.value ?? '01';
  const dd = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${yyyy}${mm}${dd}`;
}

export function formatBogotaDateTime(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return `${new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(parsed))} (COT)`;
}

export function buildTroppaPdfFileName(plate: string, consultedAtIso: string): string {
  const safePlate = sanitizePlateForCloud(plate) || 'VEHICULO';
  const stamp = formatBogotaDateStamp(consultedAtIso);
  return `Troppa_Historial_Vehicular_${safePlate}_${stamp}.pdf`;
}

export function generateUniqueReportNumber(
  plate: string,
  consultedAtIso: string,
  entropySeed?: string
): string {
  const stamp = formatBogotaDateStamp(consultedAtIso);
  const hash = crypto
    .createHash('sha256')
    .update(
      `${sanitizePlateForCloud(plate)}|${consultedAtIso}|${entropySeed ?? crypto.randomBytes(12).toString('hex')}`
    )
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  return `TRP-${stamp}-${hash}`;
}

export function maskPlateForPublicVerification(plate: string): string {
  const clean = sanitizePlateForCloud(plate);
  if (clean.length < 4) return '•••';
  return `${clean.slice(0, 2)}•••${clean.slice(-1)}`;
}

function computeQrVerificationToken(
  reportNumber: string,
  sha256Hex: string,
  consultedAt: string
): string {
  return crypto
    .createHmac('sha256', REPORT_VERIFY_SECRET)
    .update(`${reportNumber}|${sha256Hex}|${consultedAt}`)
    .digest('base64url')
    .slice(0, 24);
}

function hashVerificationToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function resolvePublicBaseUrl(overrideBaseUrl?: string | null): string {
  const candidate = (overrideBaseUrl || process.env.APP_URL || '').trim();
  if (candidate && /^https?:\/\/[a-zA-Z0-9._:-]+/.test(candidate)) {
    return candidate.replace(/\/+$/, '');
  }
  return 'https://troppa.co';
}

// ============================================================================
// NON-PII QR VERIFICATION REGISTRY (NO NAMES, NO DOCS, NO UID, NO DOWNLOADS)
// ============================================================================

const inMemoryVerifyRegistry = new Map<string, PublicQrVerificationRecord>();
let registryLoaded = false;

function loadVerifyRegistry(): void {
  if (registryLoaded) return;
  registryLoaded = true;
  try {
    if (!fs.existsSync(VERIFY_REGISTRY_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(VERIFY_REGISTRY_PATH, 'utf8')) as unknown;
    if (!Array.isArray(raw)) return;
    const nowMs = Date.now();
    for (const item of raw) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as PublicQrVerificationRecord).reportNumber === 'string' &&
        typeof (item as PublicQrVerificationRecord).tokenHash === 'string'
      ) {
        const rec = item as PublicQrVerificationRecord;
        const expMs = Date.parse(rec.expiresAt);
        if (!Number.isFinite(expMs) || expMs > nowMs) {
          inMemoryVerifyRegistry.set(rec.reportNumber, rec);
        }
      }
    }
  } catch {
    // Start clean if file is absent or corrupt
  }
}

function persistVerifyRegistry(): void {
  try {
    if (!fs.existsSync(DATA_ROOT)) {
      fs.mkdirSync(DATA_ROOT, { recursive: true });
    }
    const entries = Array.from(inMemoryVerifyRegistry.values()).slice(-MAX_REGISTRY_ENTRIES);
    fs.writeFileSync(VERIFY_REGISTRY_PATH, JSON.stringify(entries, null, 2));
  } catch {
    // Non-fatal in ephemeral containers
  }
}

function registerNonPiiQrVerification(rec: PublicQrVerificationRecord): void {
  loadVerifyRegistry();
  if (inMemoryVerifyRegistry.size >= MAX_REGISTRY_ENTRIES) {
    const oldestKey = inMemoryVerifyRegistry.keys().next().value;
    if (oldestKey) inMemoryVerifyRegistry.delete(oldestKey);
  }
  inMemoryVerifyRegistry.set(rec.reportNumber, rec);
  persistVerifyRegistry();
}

export function verifyReportQrToken(
  rawReportNumber: string,
  rawToken: string
): PublicQrVerificationResult {
  loadVerifyRegistry();
  const reportNumber = String(rawReportNumber ?? '').trim().toUpperCase();
  const token = String(rawToken ?? '').trim();

  if (!/^TRP-[0-9]{8}-[A-F0-9]{6}$/.test(reportNumber) || token.length < 16 || token.length > 64) {
    return {
      valid: false,
      reportNumber: reportNumber.slice(0, 32) || 'INVALIDO',
      documentKind: 'Informe privado de consulta vehicular Troppa',
      isOfficialRuntCertificate: false,
      downloadAvailableViaQr: false,
      message: 'El código de verificación proporcionado no corresponde a un informe válido de Troppa.',
    };
  }

  const record = inMemoryVerifyRegistry.get(reportNumber);
  if (!record) {
    return {
      valid: false,
      reportNumber,
      documentKind: 'Informe privado de consulta vehicular Troppa',
      isOfficialRuntCertificate: false,
      downloadAvailableViaQr: false,
      message:
        'No se encontró un registro activo para este número de informe (puede haber expirado según la política de retención del proveedor).',
    };
  }

  const providedHash = Buffer.from(hashVerificationToken(token));
  const expectedHash = Buffer.from(record.tokenHash);
  const matches =
    providedHash.length === expectedHash.length &&
    crypto.timingSafeEqual(providedHash, expectedHash);

  if (!matches) {
    return {
      valid: false,
      reportNumber,
      documentKind: 'Informe privado de consulta vehicular Troppa',
      isOfficialRuntCertificate: false,
      downloadAvailableViaQr: false,
      message: 'Firma de verificación QR inválida. El documento podría haber sido alterado.',
    };
  }

  const expMs = Date.parse(record.expiresAt);
  const expired = Number.isFinite(expMs) && Date.now() > expMs;

  return {
    valid: !expired,
    expired,
    reportNumber: record.reportNumber,
    maskedPlate: record.maskedPlate,
    consultedAt: record.consultedAt,
    expiresAt: record.expiresAt,
    sha256Prefix: record.sha256Prefix,
    completeness: record.completeness,
    providersCount: record.providersCount,
    documentKind: 'Informe privado de consulta vehicular Troppa',
    isOfficialRuntCertificate: false,
    downloadAvailableViaQr: false,
    message: expired
      ? 'Informe auténtico emitido por Troppa, pero su periodo de vigencia de consulta ya expiró.'
      : 'Informe privado de consulta vehicular emitido auténticamente por Troppa. Por privacidad, el QR no expone datos personales ni permite descargar el PDF.',
  };
}

// ============================================================================
// PERSONALIZED LATERAL VEHICLE IMAGE LOADER (PATH-CONFINED + WEBP->PNG)
// ============================================================================

async function resolveLateralVehicleImagePngBuffer(params: {
  uid?: string | null;
  sideImageStoragePath?: string | null;
  report: PremiumVehicleHistoryReport;
}): Promise<Buffer | null> {
  const { uid, sideImageStoragePath, report } = params;

  // 1. Try authenticated owner's saved personalized side image from private UID-scoped storage
  if (uid && sideImageStoragePath) {
    const privateImg = readPrivateBufferForOwner({ uid, storagePath: sideImageStoragePath });
    if (privateImg && privateImg.buffer.byteLength > 0) {
      try {
        return await sharp(privateImg.buffer)
          .resize({ width: 920, height: 380, fit: 'inside', withoutEnlargement: true })
          .ensureAlpha()
          .png({ compressionLevel: 8 })
          .toBuffer();
      } catch {
        // Fall through to cached VehicleImageService / studio profile
      }
    }
  }

  const reportSpec: VehicleVisualSpec = {
    vehicleType: report.vehicleType,
    brand: report.brand || '',
    line: report.line || report.model || '',
    model: report.model || report.line || '',
    year: report.year || '',
    color: report.color || '',
    bodywork: '',
    version: '',
    generation: inferVehicleGeneration({
      brand: report.brand,
      model: report.model,
      line: report.line,
      year: report.year,
    }),
    vehicleClassLabel: '',
    displacementCc: '',
  };

  // 2. Reuse VehicleImageService memory/disk cached transparent image (OEM / catalog / Gemini) with 0 extra credits
  const cachedServiceBuf = vehicleImageService.getCachedPngBufferForSpec(reportSpec);
  if (cachedServiceBuf && cachedServiceBuf.byteLength > 0) {
    try {
      return await sharp(cachedServiceBuf)
        .resize({ width: 920, height: 380, fit: 'inside', withoutEnlargement: true })
        .ensureAlpha()
        .png({ compressionLevel: 8 })
        .toBuffer();
    } catch {
      // Fall through to transparent studio fallback
    }
  }

  // 3. Fallback to the matched left-facing Troppa studio vehicle silhouette (strictly confined to public/assets/vehicles)
  //    recolored to the registered vehicle's paint & stripped to real transparent RGBA PNG
  const studioPlan = resolveVehicleStudioPlan(reportSpec);

  const fileName = path.basename(studioPlan.assetPath || (report.vehicleType === 'moto' ? 'moto_naked.jpg' : 'sedan.jpg'));
  const resolvedPath = path.resolve(STUDIO_VEHICLES_DIR, fileName);
  if (!resolvedPath.startsWith(STUDIO_VEHICLES_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    return null;
  }

  try {
    const { data, info } = await sharp(resolvedPath)
      .resize({ width: 920, height: 380, fit: 'inside', withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
    recolorStudioVehiclePixels(rgba, info.width, info.height, studioPlan.paint);

    const coloredPng = await sharp(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .png()
      .toBuffer();

    const transparent = await removeBackgroundAndVerifyTransparency(coloredPng, {
      outputFormat: 'png',
      maxDimension: 920,
      vehicleColorHint: report.color || '',
    });
    return transparent.buffer;
  } catch {
    return null;
  }
}

// ============================================================================
// TEXT SANITIZER FOR PDFKIT STANDARD FONTS (WINANSI-SAFE)
// ============================================================================

function pdfText(raw: string | null | undefined, maxLen = 400): string {
  if (!raw) return '—';
  const cleaned = String(raw)
    .replace(/\u2022/g, '*') // bullet mask -> *
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF\n]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '—';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 3)}...` : cleaned;
}

function getToneColors(tone: 'positive' | 'warning' | 'danger' | 'neutral'): {
  bg: string;
  fg: string;
} {
  switch (tone) {
    case 'positive':
      return { bg: COLORS.limeSoft, fg: COLORS.limeText };
    case 'warning':
      return { bg: COLORS.warnBg, fg: COLORS.warnText };
    case 'danger':
      return { bg: COLORS.dangerBg, fg: COLORS.dangerText };
    case 'neutral':
    default:
      return { bg: COLORS.neutralBg, fg: COLORS.neutralText };
  }
}

// ============================================================================
// A4 CORPORATE PDF RENDERING ENGINE (PDFKIT)
// ============================================================================

export async function generatePremiumVehicleHistoryPdfBuffer(params: {
  report: PremiumVehicleHistoryReport;
  uid?: string | null;
  vehicleId?: string | null;
  sideImageStoragePath?: string | null;
  baseUrl?: string | null;
  reportNumberOverride?: string;
}): Promise<{
  buffer: Buffer;
  reportNumber: string;
  fileName: string;
  sha256Hex: string;
  pageCount: number;
  verificationCode: string;
  verificationUrl: string;
}> {
  const { report, uid } = params;
  const reportNumber =
    params.reportNumberOverride ||
    generateUniqueReportNumber(report.plate, report.consultedAt, report.reportId);
  const fileName = buildTroppaPdfFileName(report.plate, report.consultedAt);

  // Pre-compute deterministic integrity seed for QR (derived from report core payload + reportNumber)
  const canonicalPayloadFingerprint = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        reportNumber,
        plate: report.plate,
        consultedAt: report.consultedAt,
        overallStatus: report.overallStatus,
        sectionsCount: report.sections.length,
        eventsCount: report.timeline.totalEventsCount,
      })
    )
    .digest('hex');

  const verificationCode = computeQrVerificationToken(
    reportNumber,
    canonicalPayloadFingerprint,
    report.consultedAt
  );
  const verificationUrl = `${resolvePublicBaseUrl(params.baseUrl)}/api/v1/reports/verify/${encodeURIComponent(
    reportNumber
  )}?v=${encodeURIComponent(verificationCode)}`;

  const [qrPngBuffer, vehiclePngBuffer] = await Promise.all([
    QRCode.toBuffer(verificationUrl, {
      type: 'png',
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 240,
      color: { dark: '#1D1F24', light: '#FFFFFF' },
    }),
    resolveLateralVehicleImagePngBuffer({
      uid,
      sideImageStoragePath: params.sideImageStoragePath ?? report.sideImageStoragePath,
      report,
    }),
  ]);

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 68, bottom: 56, left: 42, right: 42 },
    bufferPages: true,
    autoFirstPage: true,
    info: {
      Title: `Historial Vehicular Premium - ${report.plate} (${reportNumber})`,
      Author: 'Troppa',
      Subject: 'Informe privado de consulta vehicular consolidado (PlacAPI + Verifik)',
      Creator: 'Troppa VehicleIntelligenceService',
      Keywords: `Troppa, Historial Vehicular Premium, ${report.plate}, ${reportNumber}`,
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const PAGE_W = doc.page.width; // 595.28
  const PAGE_H = doc.page.height; // 841.89
  const MARGIN_X = 42;
  const CONTENT_W = PAGE_W - MARGIN_X * 2; // 511.28
  const SAFE_BOTTOM = PAGE_H - 64;

  // Helpers for interior layout
  const ensureSpace = (neededHeight: number) => {
    if (doc.y + neededHeight > SAFE_BOTTOM) {
      doc.addPage();
      doc.y = 74;
    }
  };

  const drawBadge = (
    x: number,
    y: number,
    text: string,
    tone: 'positive' | 'warning' | 'danger' | 'neutral'
  ): number => {
    const label = pdfText(text, 36);
    doc.font('Helvetica-Bold').fontSize(7.5);
    const w = Math.min(140, doc.widthOfString(label) + 14);
    const palette = getToneColors(tone);
    doc.save();
    doc.roundedRect(x, y, w, 15, 7.5).fill(palette.bg);
    doc.fillColor(palette.fg).text(label, x + 7, y + 4, { width: w - 14, lineBreak: false });
    doc.restore();
    return w;
  };

  const drawSectionHeader = (
    num: string,
    title: string,
    statusLabel?: string,
    statusTone: 'positive' | 'warning' | 'danger' | 'neutral' = 'neutral',
    sourceLine?: string
  ) => {
    ensureSpace(88);
    const startY = doc.y + 4;
    doc.save();
    // Subtle left lime accent bar
    doc.roundedRect(MARGIN_X, startY, 4, 24, 2).fill(COLORS.lime);
    doc
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .fillColor(COLORS.charcoal)
      .text(`${num}. ${pdfText(title, 80)}`, MARGIN_X + 12, startY + 1, {
        width: CONTENT_W - 135,
      });

    if (statusLabel) {
      doc.font('Helvetica-Bold').fontSize(7.5);
      const bw = Math.min(130, doc.widthOfString(pdfText(statusLabel, 32)) + 16);
      drawBadge(MARGIN_X + CONTENT_W - bw, startY + 2, statusLabel, statusTone);
    }

    if (sourceLine) {
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor(COLORS.mutedText)
        .text(pdfText(sourceLine, 140), MARGIN_X + 12, startY + 16, {
          width: CONTENT_W - 14,
        });
    }

    doc
      .moveTo(MARGIN_X, startY + 29)
      .lineTo(MARGIN_X + CONTENT_W, startY + 29)
      .lineWidth(0.75)
      .strokeColor(COLORS.border)
      .stroke();
    doc.restore();
    doc.y = startY + 35;
  };

  const drawParagraph = (text: string, options?: { muted?: boolean; indent?: number }) => {
    const clean = pdfText(text, 700);
    const x = MARGIN_X + (options?.indent ?? 0);
    const w = CONTENT_W - (options?.indent ?? 0);
    doc.font('Helvetica').fontSize(9);
    const h = doc.heightOfString(clean, { width: w, lineGap: 2 });
    ensureSpace(h + 8);
    doc
      .fillColor(options?.muted ? COLORS.mutedText : COLORS.slateText)
      .text(clean, x, doc.y, { width: w, lineGap: 2 });
    doc.y += 5;
  };

  const drawCalloutBox = (
    title: string,
    body: string,
    tone: 'neutral' | 'warning' | 'danger' | 'positive' = 'neutral'
  ) => {
    const palette = getToneColors(tone);
    const cleanTitle = pdfText(title, 120);
    const cleanBody = pdfText(body, 600);
    doc.font('Helvetica-Bold').fontSize(8.5);
    const th = doc.heightOfString(cleanTitle, { width: CONTENT_W - 24 });
    doc.font('Helvetica').fontSize(8.3);
    const bh = doc.heightOfString(cleanBody, { width: CONTENT_W - 24, lineGap: 1.5 });
    const boxH = th + bh + 16;
    ensureSpace(boxH + 8);
    const y = doc.y;
    doc.save();
    doc.roundedRect(MARGIN_X, y, CONTENT_W, boxH, 8).fill(palette.bg);
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor(palette.fg)
      .text(cleanTitle, MARGIN_X + 12, y + 7, { width: CONTENT_W - 24 });
    doc
      .font('Helvetica')
      .fontSize(8.3)
      .fillColor(COLORS.charcoalSoft)
      .text(cleanBody, MARGIN_X + 12, y + 7 + th + 3, {
        width: CONTENT_W - 24,
        lineGap: 1.5,
      });
    doc.restore();
    doc.y = y + boxH + 8;
  };

  const drawDataTable = (headers: string[], rows: string[][], colRatios: number[]) => {
    const colWidths = colRatios.map((r) => Math.floor(CONTENT_W * r));
    // Absorb rounding drift in last column
    const sumW = colWidths.reduce((a, b) => a + b, 0);
    colWidths[colWidths.length - 1] += Math.round(CONTENT_W - sumW);

    const drawHeaderRow = () => {
      ensureSpace(36);
      const y = doc.y;
      const headerH = 21;
      doc.save();
      doc.roundedRect(MARGIN_X, y, CONTENT_W, headerH, 4).fill(COLORS.charcoal);
      doc.rect(MARGIN_X, y + headerH - 2, CONTENT_W, 2).fill(COLORS.lime);
      let cx = MARGIN_X;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.white);
      for (let i = 0; i < headers.length; i++) {
        doc.text(pdfText(headers[i], 40), cx + 6, y + 6, {
          width: colWidths[i] - 12,
          lineBreak: false,
        });
        cx += colWidths[i];
      }
      doc.restore();
      doc.y = y + headerH;
    };

    drawHeaderRow();

    if (rows.length === 0) {
      const y = doc.y;
      doc.save();
      doc.rect(MARGIN_X, y, CONTENT_W, 22).fill(COLORS.surfaceLight);
      doc
        .font('Helvetica-Oblique')
        .fontSize(8.2)
        .fillColor(COLORS.mutedText)
        .text('Sin registros disponibles en las fuentes consultadas.', MARGIN_X + 8, y + 6, {
          width: CONTENT_W - 16,
        });
      doc
        .moveTo(MARGIN_X, y + 22)
        .lineTo(MARGIN_X + CONTENT_W, y + 22)
        .lineWidth(0.5)
        .strokeColor(COLORS.border)
        .stroke();
      doc.restore();
      doc.y = y + 28;
      return;
    }

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx];
      doc.font('Helvetica').fontSize(8.2);
      let rowH = 18;
      for (let c = 0; c < colWidths.length; c++) {
        const cellText = pdfText(row[c] ?? '—', 240);
        const h = doc.heightOfString(cellText, { width: colWidths[c] - 12, lineGap: 1.3 });
        rowH = Math.max(rowH, h + 10);
      }

      if (doc.y + rowH > SAFE_BOTTOM) {
        doc.addPage();
        doc.y = 74;
        drawHeaderRow();
      }

      const y = doc.y;
      doc.save();
      if (rIdx % 2 === 1) {
        doc.rect(MARGIN_X, y, CONTENT_W, rowH).fill(COLORS.surfaceLight);
      } else {
        doc.rect(MARGIN_X, y, CONTENT_W, rowH).fill(COLORS.white);
      }

      let cx = MARGIN_X;
      for (let c = 0; c < colWidths.length; c++) {
        const cellText = pdfText(row[c] ?? '—', 240);
        doc
          .font(c === 0 ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8.2)
          .fillColor(c === 0 ? COLORS.charcoal : COLORS.slateText)
          .text(cellText, cx + 6, y + 5, {
            width: colWidths[c] - 12,
            lineGap: 1.3,
          });
        cx += colWidths[c];
      }

      doc
        .moveTo(MARGIN_X, y + rowH)
        .lineTo(MARGIN_X + CONTENT_W, y + rowH)
        .lineWidth(0.5)
        .strokeColor(COLORS.border)
        .stroke();
      doc.restore();
      doc.y = y + rowH;
    }

    doc.y += 8;
  };

  const drawKeyValueGrid = (pairs: Array<{ label: string; value: string }>) => {
    const rows: string[][] = [];
    for (let i = 0; i < pairs.length; i += 2) {
      const a = pairs[i];
      const b = pairs[i + 1];
      rows.push([
        a.label,
        a.value,
        b ? b.label : '',
        b ? b.value : '',
      ]);
    }
    drawDataTable(['Campo', 'Valor registrado', 'Campo', 'Valor registrado'], rows, [
      0.22, 0.28, 0.22, 0.28,
    ]);
  };

  // Helper to look up a section from the 16-section report cleanly
  const getSection = (id: string): PremiumHistorySection | undefined =>
    report.sections.find((s) => s.id === id);

  // ==========================================================================
  // PAGE 1 — CORPORATE TROPPA COVER PAGE (PORTADA)
  // ==========================================================================
  doc.save();
  // Top Acid Lime corporate Troppa curved header band
  doc.rect(0, 0, PAGE_W, 88).fill(COLORS.lime);
  doc
    .moveTo(0, 88)
    .quadraticCurveTo(PAGE_W / 2, 114, PAGE_W, 88)
    .lineTo(PAGE_W, 88)
    .lineTo(0, 88)
    .fill(COLORS.lime);

  // Original Troppa Corporate Logo (bold geometric charcoal wordmark + icon emblem)
  doc.roundedRect(MARGIN_X, 24, 34, 34, 10).fill(COLORS.charcoal);
  // Subtle lime road/shield chevron emblem inside brand icon
  doc
    .moveTo(MARGIN_X + 10, 34)
    .lineTo(MARGIN_X + 24, 34)
    .lineWidth(3)
    .strokeColor(COLORS.lime)
    .stroke();
  doc
    .moveTo(MARGIN_X + 17, 34)
    .lineTo(MARGIN_X + 17, 50)
    .lineWidth(3)
    .strokeColor(COLORS.lime)
    .stroke();

  doc
    .font('Helvetica-Bold')
    .fontSize(26)
    .fillColor(COLORS.charcoal)
    .text('Troppa', MARGIN_X + 44, 27, { characterSpacing: -0.9, lineBreak: false });

  // Private report pill on top right
  doc.roundedRect(PAGE_W - MARGIN_X - 182, 31, 182, 22, 11).fill(COLORS.charcoal);
  doc
    .font('Helvetica-Bold')
    .fontSize(8)
    .fillColor(COLORS.lime)
    .text('INFORME PRIVADO DE CONSULTA', PAGE_W - MARGIN_X - 172, 38, {
      width: 162,
      align: 'center',
      lineBreak: false,
    });
  doc.restore();

  // Main Cover Title
  doc.y = 122;
  doc
    .font('Helvetica-Bold')
    .fontSize(25)
    .fillColor(COLORS.charcoal)
    .text('Historial Vehicular Premium', MARGIN_X, doc.y, { width: CONTENT_W });

  doc
    .font('Helvetica')
    .fontSize(10.5)
    .fillColor(COLORS.slateText)
    .text(
      'Consolidación técnica, legal y cronológica generada automáticamente mediante fuentes autorizadas (PlacAPI y Verifik).',
      MARGIN_X,
      doc.y + 4,
      { width: CONTENT_W }
    );

  // Personalized Lateral Vehicle Image Showcase Card
  const showcaseY = 186;
  const showcaseH = 188;
  doc.save();
  doc.roundedRect(MARGIN_X, showcaseY, CONTENT_W, showcaseH, 14).fill(COLORS.surface);
  doc
    .roundedRect(MARGIN_X, showcaseY, CONTENT_W, showcaseH, 14)
    .lineWidth(0.8)
    .strokeColor(COLORS.border)
    .stroke();

  if (vehiclePngBuffer) {
    try {
      doc.image(vehiclePngBuffer, MARGIN_X + 36, showcaseY + 14, {
        fit: [CONTENT_W - 72, showcaseH - 36],
        align: 'center',
        valign: 'center',
      });
    } catch {
      // Non-fatal fallback
    }
  }
  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor(COLORS.mutedText)
    .text(
      'Vista lateral representativa del vehículo registrado en Troppa',
      MARGIN_X + 12,
      showcaseY + showcaseH - 16,
      { width: CONTENT_W - 24, align: 'center' }
    );
  doc.restore();

  // Colombian Plate Badge + Vehicle Identity Summary Grid
  const identityY = showcaseY + showcaseH + 16;
  doc.save();
  doc.roundedRect(MARGIN_X, identityY, CONTENT_W, 118, 12).fill(COLORS.white);
  doc
    .roundedRect(MARGIN_X, identityY, CONTENT_W, 118, 12)
    .lineWidth(0.9)
    .strokeColor(COLORS.border)
    .stroke();

  // Colombian Yellow Plate Badge
  doc.roundedRect(MARGIN_X + 16, identityY + 14, 112, 34, 6).fill(COLORS.plateYellow);
  doc
    .roundedRect(MARGIN_X + 16, identityY + 14, 112, 34, 6)
    .lineWidth(1.6)
    .strokeColor(COLORS.plateBorder)
    .stroke();
  doc
    .font('Helvetica-Bold')
    .fontSize(17)
    .fillColor(COLORS.plateBorder)
    .text(pdfText(report.plate, 10), MARGIN_X + 16, identityY + 23, {
      width: 112,
      align: 'center',
      characterSpacing: 1.5,
      lineBreak: false,
    });

  // Overall status badge next to plate
  const overallInfo = describeVerificationStatus(report.overallStatus);
  drawBadge(
    MARGIN_X + 140,
    identityY + 23,
    report.isPartial ? 'Resultado parcial' : overallInfo.label,
    overallInfo.tone
  );

  // 4-column identity grid: Marca, Línea, Modelo, Color
  const idCols = [
    { label: 'MARCA', value: pdfText(report.brand, 36) },
    { label: 'LÍNEA', value: pdfText(report.line, 36) },
    { label: 'MODELO / AÑO', value: pdfText(`${report.model} (${report.year})`, 36) },
    { label: 'COLOR', value: pdfText(report.color, 36) },
  ];
  const idColW = (CONTENT_W - 32) / 4;
  for (let i = 0; i < idCols.length; i++) {
    const cx = MARGIN_X + 16 + i * idColW;
    doc
      .font('Helvetica-Bold')
      .fontSize(7.2)
      .fillColor(COLORS.mutedText)
      .text(idCols[i].label, cx, identityY + 62, { width: idColW - 8 });
    doc
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .fillColor(COLORS.charcoal)
      .text(idCols[i].value, cx, identityY + 74, { width: idColW - 8 });
  }
  doc.restore();

  // Report Metadata & Secure QR Verification Card
  const metaY = identityY + 132;
  const metaH = 136;
  doc.save();
  doc.roundedRect(MARGIN_X, metaY, CONTENT_W, metaH, 12).fill(COLORS.surface);
  doc
    .roundedRect(MARGIN_X, metaY, CONTENT_W, metaH, 12)
    .lineWidth(0.8)
    .strokeColor(COLORS.border)
    .stroke();

  const leftColW = CONTENT_W - 148;
  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor(COLORS.charcoal)
    .text('Datos de trazabilidad y verificación del informe', MARGIN_X + 16, metaY + 14, {
      width: leftColW,
    });

  const metaLines: Array<[string, string]> = [
    ['Número único del informe:', reportNumber],
    ['Fecha y hora de consulta:', formatBogotaDateTime(report.consultedAt)],
    ['Conservación autorizada hasta:', formatHistoryShortDate(report.expiresAt)],
    ['Fuentes consultadas:', report.providers.length > 0 ? report.providers.map((p) => p.providerName).join(' · ') : 'PlacAPI / Verifik'],
    ['Integridad (SHA-256):', canonicalPayloadFingerprint.slice(0, 24).toUpperCase()],
  ];

  let my = metaY + 34;
  for (const [k, v] of metaLines) {
    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor(COLORS.mutedText)
      .text(k, MARGIN_X + 16, my, { width: 130, lineBreak: false });
    doc
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .fillColor(COLORS.charcoal)
      .text(pdfText(v, 70), MARGIN_X + 146, my, { width: leftColW - 134, lineBreak: false });
    my += 18;
  }

  // Right QR Panel (crisp white card + QR PNG + privacy legend)
  const qrBoxX = MARGIN_X + CONTENT_W - 122;
  const qrBoxY = metaY + 12;
  doc.roundedRect(qrBoxX, qrBoxY, 108, 112, 8).fill(COLORS.white);
  doc.image(qrPngBuffer, qrBoxX + 14, qrBoxY + 6, { width: 80, height: 80 });
  doc
    .font('Helvetica-Bold')
    .fontSize(6.4)
    .fillColor(COLORS.charcoal)
    .text('VERIFICACIÓN SEGURA', qrBoxX + 4, qrBoxY + 88, {
      width: 100,
      align: 'center',
      lineBreak: false,
    });
  doc
    .font('Helvetica')
    .fontSize(5.7)
    .fillColor(COLORS.mutedText)
    .text('Sin datos personales ni descarga pública', qrBoxX + 4, qrBoxY + 97, {
      width: 100,
      align: 'center',
    });
  doc.restore();

  // Explicit Non-Official Private Report Legal Banner on Cover Bottom
  const legalY = metaY + metaH + 16;
  doc.save();
  doc.roundedRect(MARGIN_X, legalY, CONTENT_W, 66, 10).fill(COLORS.warnBg);
  doc
    .roundedRect(MARGIN_X, legalY, 4, 66, 2)
    .fill(COLORS.warnText);
  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor(COLORS.warnText)
    .text(
      'AVISO LEGAL: INFORME PRIVADO DE CONSULTA — NO ES UN CERTIFICADO OFICIAL DEL RUNT',
      MARGIN_X + 14,
      legalY + 10,
      { width: CONTENT_W - 24 }
    );
  doc
    .font('Helvetica')
    .fontSize(7.8)
    .fillColor(COLORS.charcoalSoft)
    .text(
      'Este informe consolida información consultada en proveedores autorizados bajo la Ley 1581 de 2012. Los datos personales de terceros permanecen estrictamente protegidos y anonimizados. La ausencia de registros o campos no disponibles no garantiza inexistencia de novedades.',
      MARGIN_X + 14,
      legalY + 25,
      { width: CONTENT_W - 24, lineGap: 1.5 }
    );
  doc.restore();

  // ==========================================================================
  // INTERIOR PAGES (PAGES 2..N) — ALL 13 MANDATORY CORPORATE SECTIONS
  // ==========================================================================
  doc.addPage();
  doc.y = 74;

  // --- 1. RESUMEN EJECUTIVO ---
  const secResumen = getSection('resumen_vehicular');
  drawSectionHeader(
    '01',
    'Resumen ejecutivo',
    report.isPartial ? 'Parcial' : overallInfo.shortLabel,
    overallInfo.tone,
    secResumen ? `Fuente: ${secResumen.sourceLabel}` : 'Fuente: VehicleIntelligenceService (PlacAPI + Verifik)'
  );
  if (secResumen) {
    drawParagraph(secResumen.summaryText);
    if (secResumen.fields.length > 0) {
      drawKeyValueGrid(secResumen.fields.map((f) => ({ label: f.label, value: f.value })));
    }
  }
  const kpiRows: string[][] = [
    [
      'Secciones verificadas',
      String(report.statusBreakdown.verified),
      'Secciones desactualizadas',
      String(report.statusBreakdown.stale),
    ],
    [
      'No disponibles / sin consulta',
      String(report.statusBreakdown.unavailable),
      'Errores de consulta',
      String(report.statusBreakdown.query_error),
    ],
    [
      'Acontecimientos cronológicos',
      String(report.timeline.totalEventsCount),
      'Propietarios confirmados',
      report.timeline.ownershipSummary.ownersCountConfirmed &&
      report.timeline.ownershipSummary.ownersCount !== null
        ? String(report.timeline.ownershipSummary.ownersCount)
        : 'No confirmado',
    ],
  ];
  drawDataTable(['Indicador', 'Valor', 'Indicador', 'Valor'], kpiRows, [0.32, 0.18, 0.32, 0.18]);

  // --- 2. FICHA TÉCNICA ---
  const secFicha = getSection('ficha_tecnica');
  const fichaSt = describeVerificationStatus(secFicha?.status ?? 'unavailable');
  drawSectionHeader(
    '02',
    'Ficha técnica',
    fichaSt.shortLabel,
    fichaSt.tone,
    `Fuente: ${secFicha?.sourceLabel ?? 'PlacAPI / RUNT'}`
  );
  if (secFicha) {
    drawParagraph(secFicha.summaryText);
    if (secFicha.fields.length > 0) {
      drawKeyValueGrid(secFicha.fields.map((f) => ({ label: f.label, value: f.value })));
    }
    if (secFicha.cautionNotice) {
      drawCalloutBox('Nota técnica', secFicha.cautionNotice, 'neutral');
    }
  }

  // --- 3. HISTORIAL DE PROPIETARIOS AUTORIZADO ---
  const secProp = getSection('historial_propietarios');
  const ownSum = report.timeline.ownershipSummary;
  const propSt = describeVerificationStatus(secProp?.status ?? ownSum.verificationStatus);
  drawSectionHeader(
    '03',
    'Historial de propietarios autorizado',
    propSt.shortLabel,
    propSt.tone,
    `Fuente: ${ownSum.sourceLabel}`
  );
  if (secProp) {
    drawParagraph(secProp.summaryText);
  }
  if (ownSum.ownersCountConfirmed && ownSum.ownersCount !== null) {
    drawKeyValueGrid([
      { label: 'Propietarios confirmados', value: String(ownSum.ownersCount) },
      {
        label: 'Cambios de propietario',
        value: ownSum.ownershipChangesCount !== null ? String(ownSum.ownershipChangesCount) : 'No confirmado',
      },
    ]);
    if (ownSum.tenures.length > 0) {
      drawDataTable(
        ['Propietario (Anónimo)', 'Tipo', 'Adquisición', 'Finalización', 'Permanencia'],
        ownSum.tenures.map((t) => [
          t.label,
          t.ownerCategory === 'persona_natural'
            ? 'Persona natural'
            : t.ownerCategory === 'persona_juridica'
              ? 'Persona jurídica'
              : 'No especificado',
          t.acquisitionDate ? formatHistoryShortDate(t.acquisitionDate) : 'No reportada',
          t.endDate ? formatHistoryShortDate(t.endDate) : t.isCurrent ? 'Vigente' : 'No reportada',
          t.durationConfirmed && t.durationLabel ? t.durationLabel : 'No confirmada',
        ]),
        [0.24, 0.18, 0.18, 0.18, 0.22]
      );
    }
  } else {
    drawCalloutBox(
      'Información de propietarios no confirmada',
      'La cantidad de propietarios y tiempos de permanencia se muestran únicamente cuando han sido confirmados por una fuente autorizada.',
      'neutral'
    );
  }
  drawCalloutBox('Protección de datos de terceros (Ley 1581 de 2012)', ownSum.privacyNotice, 'positive');

  // --- 4. LÍNEA DE TIEMPO DE TRASPASOS Y VIDA DEL VEHÍCULO ---
  const secTraspasos = getSection('historial_traspasos');
  const traspSt = describeVerificationStatus(secTraspasos?.status ?? 'unavailable');
  drawSectionHeader(
    '04',
    'Línea de tiempo de traspasos y vida del vehículo',
    `${report.timeline.totalEventsCount} eventos`,
    report.timeline.totalEventsCount > 0 ? 'positive' : traspSt.tone,
    `Fuente: ${secTraspasos?.sourceLabel ?? 'PlacAPI + Verifik'}`
  );
  if (secTraspasos) {
    drawParagraph(secTraspasos.summaryText);
    if (secTraspasos.fields.length > 0) {
      drawKeyValueGrid(secTraspasos.fields.map((f) => ({ label: f.label, value: f.value })));
    }
  }
  if (report.timeline.events.length > 0) {
    drawDataTable(
      ['Fecha', 'Categoría', 'Acontecimiento y descripción', 'Fuente', 'Estado'],
      report.timeline.events.slice(0, 60).map((evt) => [
        evt.displayDate,
        evt.categoryLabel,
        `${evt.title} - ${evt.description}`,
        evt.sourceLabel,
        describeVerificationStatus(evt.verificationStatus).shortLabel,
      ]),
      [0.14, 0.17, 0.41, 0.16, 0.12]
    );
  } else {
    drawCalloutBox(
      'Sin acontecimientos cronológicos verificados',
      report.timeline.notice ||
        'No se registran eventos cronológicos confirmados aún en las fuentes consultadas.',
      'neutral'
    );
  }

  // --- 5. ACCIDENTES Y SINIESTROS ---
  const secAcc = getSection('accidentes_siniestros');
  const secRep = getSection('reparaciones_indemnizadas');
  const accSt = describeVerificationStatus(secAcc?.status ?? 'unavailable');
  drawSectionHeader(
    '05',
    'Accidentes y siniestros',
    secAcc?.confirmedClear === false ? 'Alerta' : accSt.shortLabel,
    secAcc?.confirmedClear === false ? 'danger' : accSt.tone,
    `Fuente: ${secAcc?.sourceLabel ?? 'PlacAPI / Fasecolda'}`
  );
  if (secAcc) {
    drawParagraph(secAcc.summaryText);
    if (secAcc.fields.length > 0) {
      drawKeyValueGrid(secAcc.fields.map((f) => ({ label: f.label, value: f.value })));
    }
    if (secAcc.records.length > 0) {
      drawDataTable(
        ['Fecha', 'Tipo / Descripción', 'Detalle', 'Estado'],
        secAcc.records.map((r) => [
          r.date || 'No reportada',
          r.title,
          [r.subtitle, r.meta].filter(Boolean).join(' · ') || '—',
          r.badge || 'Registrado',
        ]),
        [0.16, 0.34, 0.34, 0.16]
      );
    }
    if (secAcc.cautionNotice) {
      drawCalloutBox('Advertencia sobre siniestros', secAcc.cautionNotice, 'warning');
    }
  }
  if (secRep && secRep.records.length > 0) {
    drawParagraph(`Reparaciones indemnizadas registradas (${secRep.records.length}):`);
    drawDataTable(
      ['Fecha', 'Reparación / Amparo', 'Valor / Aseguradora'],
      secRep.records.map((r) => [
        r.date || 'No reportada',
        r.title,
        [r.subtitle, r.meta].filter(Boolean).join(' · ') || '—',
      ]),
      [0.18, 0.44, 0.38]
    );
  }

  // --- 6. PÉRDIDAS TOTALES ---
  const secPt = getSection('perdidas_totales');
  const ptSt = describeVerificationStatus(secPt?.status ?? 'unavailable');
  drawSectionHeader(
    '06',
    'Pérdidas totales',
    secPt?.confirmedClear === false ? 'Alerta' : ptSt.shortLabel,
    secPt?.confirmedClear === false ? 'danger' : ptSt.tone,
    `Fuente: ${secPt?.sourceLabel ?? 'PlacAPI / Fasecolda'}`
  );
  if (secPt) {
    drawParagraph(secPt.summaryText);
    if (secPt.fields.length > 0) {
      drawKeyValueGrid(secPt.fields.map((f) => ({ label: f.label, value: f.value })));
    }
    if (secPt.cautionNotice) {
      drawCalloutBox('Verificación de pérdidas totales', secPt.cautionNotice, 'warning');
    }
  }

  // --- 7. EMBARGOS Y PRENDAS (+ LIMITACIONES A LA PROPIEDAD) ---
  const secEmb = getSection('embargos_prendas');
  const secLim = getSection('limitaciones_propiedad');
  const embSt = describeVerificationStatus(secEmb?.status ?? 'unavailable');
  drawSectionHeader(
    '07',
    'Embargos, prendas y limitaciones a la propiedad',
    secEmb?.confirmedClear === false || secLim?.confirmedClear === false
      ? 'Alerta legal'
      : embSt.shortLabel,
    secEmb?.confirmedClear === false || secLim?.confirmedClear === false ? 'danger' : embSt.tone,
    `Fuente: ${secEmb?.sourceLabel ?? 'PlacAPI / Verifik'}`
  );
  if (secEmb) {
    drawParagraph(secEmb.summaryText);
    if (secEmb.fields.length > 0) {
      drawKeyValueGrid(secEmb.fields.map((f) => ({ label: f.label, value: f.value })));
    }
    if (secEmb.records.length > 0) {
      drawDataTable(
        ['Registro', 'Detalle / Entidad', 'Fecha / Periodo', 'Estado'],
        secEmb.records.map((r) => [
          r.title,
          [r.subtitle, r.meta].filter(Boolean).join(' · ') || '—',
          r.date || 'No reportada',
          r.badge || 'Registrado',
        ]),
        [0.28, 0.36, 0.2, 0.16]
      );
    }
  }
  if (secLim) {
    drawParagraph(`Limitaciones a la propiedad: ${secLim.summaryText}`);
    if (secLim.cautionNotice) {
      drawCalloutBox('Nota sobre limitaciones', secLim.cautionNotice, 'warning');
    }
  }

  // --- 8. SOAT Y TECNOMECÁNICA ---
  const secSoat = getSection('historial_soat');
  const secRtm = getSection('historial_tecnomecanica');
  const soatSt = describeVerificationStatus(secSoat?.status ?? 'unavailable');
  drawSectionHeader(
    '08',
    'SOAT y revisión tecnomecánica',
    soatSt.shortLabel,
    soatSt.tone,
    `Fuente: ${[secSoat?.sourceLabel, secRtm?.sourceLabel].filter(Boolean).join(' · ') || 'PlacAPI / RUNT'}`
  );
  if (secSoat) {
    drawParagraph(`SOAT: ${secSoat.summaryText}`);
    if (secSoat.fields.length > 0) {
      drawKeyValueGrid(secSoat.fields.map((f) => ({ label: f.label, value: f.value })));
    }
    if (secSoat.records.length > 0) {
      drawDataTable(
        ['Póliza / Aseguradora', 'Vigencia', 'Estado'],
        secSoat.records.map((r) => [
          [r.title, r.subtitle].filter(Boolean).join(' - '),
          r.date || r.meta || 'No reportada',
          r.badge || 'Registrada',
        ]),
        [0.46, 0.34, 0.2]
      );
    }
  }
  if (secRtm) {
    drawParagraph(`Revisión Tecnomecánica (RTM): ${secRtm.summaryText}`);
    if (secRtm.fields.length > 0) {
      drawKeyValueGrid(secRtm.fields.map((f) => ({ label: f.label, value: f.value })));
    }
    if (secRtm.records.length > 0) {
      drawDataTable(
        ['CDA / Certificado', 'Vigencia', 'Estado'],
        secRtm.records.map((r) => [
          [r.title, r.subtitle].filter(Boolean).join(' - '),
          r.date || r.meta || 'No reportada',
          r.badge || 'Registrada',
        ]),
        [0.46, 0.34, 0.2]
      );
    }
  }

  // --- 9. MULTAS E IMPUESTOS ---
  const secMultas = getSection('multas_comparendos');
  const secImp = getSection('impuestos');
  const multasSt = describeVerificationStatus(secMultas?.status ?? 'unavailable');
  drawSectionHeader(
    '09',
    'Multas, comparendos e impuestos vehiculares',
    secMultas?.confirmedClear === false || secImp?.confirmedClear === false
      ? 'Pendiente'
      : multasSt.shortLabel,
    secMultas?.confirmedClear === false || secImp?.confirmedClear === false
      ? 'warning'
      : multasSt.tone,
    `Fuente: ${[secMultas?.sourceLabel, secImp?.sourceLabel].filter(Boolean).join(' · ') || 'SIMIT / Hacienda'}`
  );
  if (secMultas) {
    drawParagraph(`Multas y comparendos: ${secMultas.summaryText}`);
    if (secMultas.fields.length > 0) {
      drawKeyValueGrid(secMultas.fields.map((f) => ({ label: f.label, value: f.value })));
    }
    if (secMultas.records.length > 0) {
      drawDataTable(
        ['Comparendo / Infracción', 'Detalle / Valor', 'Fecha', 'Estado'],
        secMultas.records.map((r) => [
          r.title,
          [r.subtitle, r.meta].filter(Boolean).join(' · ') || '—',
          r.date || 'No reportada',
          r.badge || 'Registrado',
        ]),
        [0.28, 0.36, 0.18, 0.18]
      );
    }
  }
  if (secImp) {
    drawParagraph(`Impuestos vehiculares: ${secImp.summaryText}`);
    if (secImp.fields.length > 0) {
      drawKeyValueGrid(secImp.fields.map((f) => ({ label: f.label, value: f.value })));
    }
    if (secImp.records.length > 0) {
      drawDataTable(
        ['Vigencia', 'Detalle / Valor', 'Estado'],
        secImp.records.map((r) => [
          r.title,
          [r.subtitle, r.meta].filter(Boolean).join(' · ') || '—',
          r.badge || 'Registrado',
        ]),
        [0.25, 0.5, 0.25]
      );
    }
  }

  // --- 10. AVALÚO COMERCIAL ---
  const secAval = getSection('avaluo_comercial');
  const avalSt = describeVerificationStatus(secAval?.status ?? 'unavailable');
  drawSectionHeader(
    '10',
    'Avalúo comercial',
    avalSt.shortLabel,
    avalSt.tone,
    `Fuente: ${secAval?.sourceLabel ?? 'PlacAPI / Fasecolda'}`
  );
  if (secAval) {
    drawParagraph(secAval.summaryText);
    if (secAval.fields.length > 0) {
      drawKeyValueGrid(secAval.fields.map((f) => ({ label: f.label, value: f.value })));
    }
  }
  const secKm = getSection('historial_kilometraje');
  if (secKm && secKm.records.length > 0) {
    drawParagraph(`Referencias de kilometraje disponibles (${secKm.records.length}):`);
    drawDataTable(
      ['Fecha', 'Lectura de kilometraje', 'Origen'],
      secKm.records.slice(0, 10).map((r) => [
        r.date || 'No reportada',
        r.title,
        [r.subtitle, r.meta].filter(Boolean).join(' · ') || 'Registro guardado',
      ]),
      [0.22, 0.34, 0.44]
    );
  }

  // --- 11. FINANCIACIÓN ---
  const secFin = getSection('financiacion');
  const finSt = describeVerificationStatus(secFin?.status ?? 'unavailable');
  drawSectionHeader(
    '11',
    'Financiación',
    finSt.shortLabel,
    finSt.tone,
    `Fuente: ${secFin?.sourceLabel ?? 'Verifik'}`
  );
  if (secFin) {
    drawParagraph(secFin.summaryText);
    if (secFin.fields.length > 0) {
      drawKeyValueGrid(secFin.fields.map((f) => ({ label: f.label, value: f.value })));
    }
    if (secFin.records.length > 0) {
      drawDataTable(
        ['Entidad / Modalidad', 'Detalle / Plazo', 'Periodo', 'Estado'],
        secFin.records.map((r) => [
          r.title,
          [r.subtitle, r.meta].filter(Boolean).join(' · ') || '—',
          r.date || 'No reportado',
          r.badge || 'Registrado',
        ]),
        [0.3, 0.34, 0.2, 0.16]
      );
    }
    if (secFin.cautionNotice) {
      drawCalloutBox('Nota sobre financiación', secFin.cautionNotice, 'neutral');
    }
  }

  // --- 12. FUENTES CONSULTADAS ---
  drawSectionHeader(
    '12',
    'Fuentes consultadas y trazabilidad',
    `${report.providers.length} fuente(s)`,
    report.providers.length > 0 ? 'positive' : 'neutral',
    'Consolidado por Troppa VehicleIntelligenceService'
  );
  drawDataTable(
    ['Proveedor autorizado', 'Estado', 'Fecha consulta', 'Observación'],
    report.providers.length > 0
      ? report.providers.map((p) => [
          p.providerName,
          describeVerificationStatus(p.status).label,
          formatBogotaDateTime(p.consultedAt),
          p.message || 'Consulta ejecutada',
        ])
      : [
          [
            'PlacAPI / Verifik',
            'Sin consulta oficial activa',
            formatBogotaDateTime(report.consultedAt),
            'Informe consolidado desde los registros disponibles.',
          ],
        ],
    [0.28, 0.18, 0.22, 0.32]
  );

  // --- 13. OBSERVACIONES Y ADVERTENCIAS ---
  drawSectionHeader(
    '13',
    'Observaciones, advertencias y marco legal',
    'Ley 1581',
    'warning',
    'Privacidad, retención y carácter privado del informe'
  );

  if (report.inconsistencies.length > 0) {
    drawCalloutBox(
      `Inconsistencias detectadas entre proveedores (${report.inconsistencies.length})`,
      report.inconsistencies
        .map((inc) => `[${inc.fieldLabel}] ${inc.summary}`)
        .join(' | '),
      'warning'
    );
  }

  drawCalloutBox(
    'Naturaleza privada del informe (No es certificado oficial del RUNT)',
    TROPPA_PDF_DISCLAIMER,
    'warning'
  );
  drawCalloutBox(
    'Principio de veracidad e interpretación de campos no disponibles',
    'Los campos vacíos, pendientes o no disponibles indican exclusivamente que el proveedor no devolvió información verificable al momento de la consulta. En ningún caso deben interpretarse como certificación de ausencia de multas, accidentes, pérdidas totales, embargos, prendas o limitaciones.',
    'neutral'
  );
  drawCalloutBox(
    'Protección de datos personales y retención (Ley 1581 de 2012)',
    `Este informe protege estrictamente nombres y documentos de identidad de terceros. Se conserva en almacenamiento privado vinculado a la cuenta del titular hasta ${formatHistoryShortDate(
      report.expiresAt
    )} (${report.effectiveRetentionDays} días) conforme a los términos de conservación de los proveedores autorizados.`,
    'positive'
  );

  // ==========================================================================
  // FINAL PASS: CORPORATE RUNNING HEADERS (PAGES 2..N) & FOOTERS (ALL PAGES)
  // ==========================================================================
  const pageRange = doc.bufferedPageRange();
  const totalPages = pageRange.count;

  for (let i = 0; i < totalPages; i++) {
    doc.switchToPage(pageRange.start + i);
    const pageNum = i + 1;

    // Running corporate header on interior pages (pages 2..N)
    if (pageNum > 1) {
      doc.save();
      doc.rect(0, 0, PAGE_W, 48).fill(COLORS.white);
      doc.rect(0, 48, PAGE_W, 2.5).fill(COLORS.lime);
      doc
        .font('Helvetica-Bold')
        .fontSize(13)
        .fillColor(COLORS.charcoal)
        .text('Troppa', MARGIN_X, 17, { characterSpacing: -0.4, lineBreak: false });
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(COLORS.mutedText)
        .text('Historial Vehicular Premium  |  Informe privado de consulta', MARGIN_X + 56, 20, {
          lineBreak: false,
        });
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(COLORS.charcoalSoft)
        .text(`Placa: ${pdfText(report.plate, 10)}  ·  ${reportNumber}`, MARGIN_X, 20, {
          width: CONTENT_W,
          align: 'right',
          lineBreak: false,
        });
      doc.restore();
    }

    // Corporate footer + page numbering on every page
    doc.save();
    const footerY = PAGE_H - 38;
    doc
      .moveTo(MARGIN_X, footerY - 6)
      .lineTo(MARGIN_X + CONTENT_W, footerY - 6)
      .lineWidth(0.6)
      .strokeColor(COLORS.border)
      .stroke();

    doc
      .font('Helvetica')
      .fontSize(7.4)
      .fillColor(COLORS.mutedText)
      .text(
        `Troppa · Informe privado de consulta (No es certificado oficial del RUNT) · ${reportNumber}`,
        MARGIN_X,
        footerY,
        { width: CONTENT_W - 86, lineBreak: false }
      );
    doc
      .font('Helvetica-Bold')
      .fontSize(7.8)
      .fillColor(COLORS.charcoal)
      .text(`Página ${pageNum} de ${totalPages}`, MARGIN_X + CONTENT_W - 84, footerY, {
        width: 84,
        align: 'right',
        lineBreak: false,
      });
    doc.restore();
  }

  doc.end();

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const sha256Hex = crypto.createHash('sha256').update(buffer).digest('hex');

  // Register non-PII verification entry in secure QR registry
  registerNonPiiQrVerification({
    reportNumber,
    maskedPlate: maskPlateForPublicVerification(report.plate),
    consultedAt: report.consultedAt,
    expiresAt: report.expiresAt,
    sha256Prefix: sha256Hex.slice(0, 16).toUpperCase(),
    completeness: report.completeness,
    providersCount: report.providers.length,
    tokenHash: hashVerificationToken(verificationCode),
    isOfficialRuntCertificate: false,
  });

  return {
    buffer,
    reportNumber,
    fileName,
    sha256Hex,
    pageCount: totalPages,
    verificationCode,
    verificationUrl,
  };
}

// ============================================================================
// ORCHESTRATOR: GENERATE + STORE IN PRIVATE UID-SCOPED CLOUD STORAGE
// ============================================================================

export function verifyStoredPremiumPdfAccess(params: {
  uid: string;
  storagePath: string;
}): {
  exists: boolean;
  storagePath: string | null;
  sizeBytes: number;
  sha256Hex: string | null;
  fileName: string | null;
  temporaryUrl: string | null;
  expiresAtMs: number | null;
} {
  const verified = verifyPrivatePdfForOwner({
    uid: params.uid,
    storagePath: params.storagePath,
  });
  if (!verified) {
    return {
      exists: false,
      storagePath: null,
      sizeBytes: 0,
      sha256Hex: null,
      fileName: null,
      temporaryUrl: null,
      expiresAtMs: null,
    };
  }
  return {
    exists: true,
    storagePath: verified.storagePath,
    sizeBytes: verified.sizeBytes,
    sha256Hex: verified.sha256Hex,
    fileName: verified.fileName ?? null,
    temporaryUrl: verified.temporaryUrl,
    expiresAtMs: verified.expiresAtMs,
  };
}

export async function generateAndStorePremiumVehiclePdf(params: {
  report: PremiumVehicleHistoryReport;
  uid?: string | null;
  vehicleId?: string | null;
  sideImageStoragePath?: string | null;
  baseUrl?: string | null;
}): Promise<GeneratedPremiumPdfResult> {
  const { report, uid } = params;
  const safeVehicleId = params.vehicleId
    ? sanitizeFirestoreDocId(params.vehicleId, 'veh')
    : report.vehicleId
      ? sanitizeFirestoreDocId(report.vehicleId, 'veh')
      : '';

  const generated = await generatePremiumVehicleHistoryPdfBuffer({
    report,
    uid,
    vehicleId: safeVehicleId,
    sideImageStoragePath: params.sideImageStoragePath ?? report.sideImageStoragePath,
    baseUrl: params.baseUrl,
  });

  let storagePath: string | null = null;
  let storageBackend: PremiumPdfReportMetadata['storageBackend'] = 'ephemeral_session';
  let temporaryUrl: string | null = null;
  let temporaryUrlExpiresAtMs: number | null = null;
  let fileExists = generated.buffer.byteLength > 16;

  // Automatically persist into private UID-scoped cloud storage when caller is authenticated
  if (uid && /^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    const scopeFolder = safeVehicleId ? `vehicles/${safeVehicleId}/reports` : 'reports';
    const candidatePath = `users/${uid}/${scopeFolder}/${sanitizeFirestoreDocId(
      generated.reportNumber,
      'trp'
    )}.pdf`;

    const saved = savePrivateBufferForOwner({
      uid,
      storagePath: candidatePath,
      contentType: 'application/pdf',
      buffer: generated.buffer,
      fileName: generated.fileName,
    });
    if (saved) {
      const confirmed = verifyPrivatePdfForOwner({ uid, storagePath: saved.storagePath });
      storagePath = saved.storagePath;
      storageBackend = 'server_private_vault';
      temporaryUrl = confirmed?.temporaryUrl ?? saved.temporaryUrl;
      temporaryUrlExpiresAtMs = confirmed?.expiresAtMs ?? saved.expiresAtMs;
      fileExists = Boolean(confirmed?.exists);
    }
  }

  const reportStatus: PremiumPdfReportStatus = !fileExists
    ? 'failed'
    : report.isPartial || report.completeness === 'partial'
      ? 'partial'
      : 'completed';

  return {
    buffer: generated.buffer,
    metadata: {
      reportNumber: generated.reportNumber,
      reportId: report.reportId,
      plate: report.plate,
      vehicleId: safeVehicleId,
      fileName: generated.fileName,
      mimeType: 'application/pdf',
      sizeBytes: generated.buffer.byteLength,
      sha256Hex: generated.sha256Hex,
      pageCount: generated.pageCount,
      status: reportStatus,
      fileExists,
      isOfficialRuntCertificate: false,
      storagePath,
      storageBackend,
      consultedAt: report.consultedAt,
      expiresAt: report.expiresAt,
      verificationCode: generated.verificationCode,
      verificationUrl: generated.verificationUrl,
      temporaryUrl,
      temporaryUrlExpiresAtMs,
      disclaimer: TROPPA_PDF_DISCLAIMER,
    },
  };
}
