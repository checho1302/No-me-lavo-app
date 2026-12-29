import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, PencilLine, RefreshCw } from 'lucide-react';
import { useFirebaseAuth } from '../../contexts/FirebaseAuthContext';
import {
  normalizeVehicleForCarImages,
  type CarImagesPersistedRef,
  type CarImagesSdkImgAttributes,
} from '../../utils/carImagesNormalization';
import { resolveCarImages2DForVehicle } from '../../services/carImagesSdkService';
import {
  describeVehicleImageSource,
  isValidVehicleSideImageSource,
  resolveVehicleStudioPlan,
  type VehicleImageVerificationStatus,
  type VehiclePaintTarget,
  type VehicleSideImageSourceTag,
} from '../../utils/vehicleSideImageLogic';
import {
  optimizeImageToTransparentWebP,
  renderCustomVehicleSideWebP,
} from '../../services/troppaStorageService';
import type { VehicleType } from '../../utils/vehicleLogic';

export interface VehiclePreviewConfirmedPayload {
  confirmed: boolean;
  sideImageUrl?: string | null;
  sideImageSource?: VehicleSideImageSourceTag;
  imageVerificationStatus?: VehicleImageVerificationStatus;
  imageTransparentVerified?: boolean;
  imageRequiresUserConfirmation?: boolean;
  carImagesRef?: CarImagesPersistedRef | null;
}

interface VehicleRegistrationPreviewCardProps {
  vehicleType: VehicleType;
  categoryLabel: string;
  brand: string;
  line: string;
  year: string;
  generation?: string;
  version?: string;
  engineSpec?: string;
  displacementCc?: string;
  bodywork?: string;
  color?: string;
  powertrain?: 'combustion' | 'hibrido' | 'electrico';
  isManualReference?: boolean;
  confirmed: boolean;
  onConfirmChange: (payload: VehiclePreviewConfirmedPayload) => void;
  onRequestCorrection: () => void;
  variant?: 'sheet' | 'modal';
}

interface CachedPreviewEntry {
  renderKey: string;
  imageUrl: string | null;
  sdkAttrs: CarImagesSdkImgAttributes | null;
  source: VehicleSideImageSourceTag;
  sourceLabel: string;
  transparentVerified: boolean;
  carImagesRef: CarImagesPersistedRef | null;
}

// Session-scoped deduplication cache so changing plate/city/doc never repeats API calls
const previewSessionCache = new Map<string, CachedPreviewEntry>();

export const VehicleRegistrationPreviewCard: React.FC<VehicleRegistrationPreviewCardProps> = ({
  vehicleType,
  categoryLabel,
  brand,
  line,
  year,
  generation,
  version,
  engineSpec,
  displacementCc,
  bodywork,
  color,
  powertrain = 'combustion',
  isManualReference = false,
  confirmed,
  onConfirmChange,
  onRequestCorrection,
  variant = 'sheet',
}) => {
  const { getAuthHeaders } = useFirebaseAuth();
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<CachedPreviewEntry | null>(null);
  const [manualTriggerNonce, setManualTriggerNonce] = useState(0);

  const cleanBrand = brand.trim();
  const cleanLine = line.trim();
  const cleanYear = year.replace(/\D/g, '').slice(0, 4);
  const cleanColor = (color ?? '').trim();

  const hasBaseSelection = Boolean(cleanBrand && cleanLine && cleanYear.length === 4);
  const isSufficientlyComplete = Boolean(hasBaseSelection && (cleanColor || manualTriggerNonce > 0));

  const normalized = useMemo(() => {
    if (!hasBaseSelection) return null;
    return normalizeVehicleForCarImages({
      vehicleType,
      brand: cleanBrand,
      line: cleanLine,
      model: cleanLine,
      year: cleanYear,
      generation,
      version,
      bodywork,
      color: cleanColor,
      vehicleClassLabel: categoryLabel,
      displacementCc,
      powertrain,
      engineSpec,
      view: 'side',
      width: 800,
      format: 'webp',
    });
  }, [
    hasBaseSelection,
    vehicleType,
    cleanBrand,
    cleanLine,
    cleanYear,
    generation,
    version,
    bodywork,
    cleanColor,
    categoryLabel,
    displacementCc,
    powertrain,
    engineSpec,
  ]);

  const previewKey = useMemo(() => {
    if (!hasBaseSelection) return '';
    return [
      normalized?.renderKey || `${cleanBrand}|${cleanLine}|${cleanYear}`,
      (version ?? '').trim().toLowerCase(),
      (generation ?? '').trim().toLowerCase(),
      cleanColor.toLowerCase(),
      (bodywork ?? '').trim().toLowerCase(),
    ].join('::');
  }, [hasBaseSelection, normalized, cleanBrand, cleanLine, cleanYear, version, generation, cleanColor, bodywork]);

  const lastConfirmedKeyRef = useRef<string>('');
  const requestIdRef = useRef<number>(0);
  const latestRef = useRef({
    normalized,
    isManualReference,
    getAuthHeaders,
    vehicleType,
    categoryLabel,
    cleanBrand,
    cleanLine,
    cleanYear,
    generation,
    version,
    bodywork,
    cleanColor,
    displacementCc,
    engineSpec,
    powertrain,
  });
  latestRef.current = {
    normalized,
    isManualReference,
    getAuthHeaders,
    vehicleType,
    categoryLabel,
    cleanBrand,
    cleanLine,
    cleanYear,
    generation,
    version,
    bodywork,
    cleanColor,
    displacementCc,
    engineSpec,
    powertrain,
  };

  // Reset confirmation when the vehicle identity changes
  useEffect(() => {
    if (!previewKey) {
      setPreview(null);
      setLoading(false);
      if (confirmed) {
        onConfirmChange({ confirmed: false });
      }
      lastConfirmedKeyRef.current = '';
      return;
    }
    if (lastConfirmedKeyRef.current && lastConfirmedKeyRef.current !== previewKey && confirmed) {
      onConfirmChange({ confirmed: false });
    }
  }, [previewKey, confirmed, onConfirmChange]);

  useEffect(() => {
    if (!isSufficientlyComplete || !previewKey) {
      setLoading(false);
      return;
    }

    const cached = previewSessionCache.get(previewKey);
    if (cached) {
      setPreview(cached);
      setLoading(false);
      return;
    }

    const myReqId = ++requestIdRef.current;
    const isActive = () => requestIdRef.current === myReqId;
    const debounceMs = manualTriggerNonce > 0 ? 80 : 250;

    setLoading(true);

    const timer = window.setTimeout(() => {
      void (async () => {
        const snap = latestRef.current;
        let authHeaders: Record<string, string> = {};
        try {
          const resolvedHeaders = await Promise.race([
            snap.getAuthHeaders(),
            new Promise<Record<string, string>>((resolve) => window.setTimeout(() => resolve({}), 1500)),
          ]);
          authHeaders = resolvedHeaders ?? {};
        } catch {
          authHeaders = {};
        }
        if (!isActive()) return;

        // 1. Try CarImages API 2D first when model is eligible (never wastes credits: check:true + cached)
        if (snap.normalized?.eligible && snap.normalized.query && !snap.isManualReference) {
          try {
            const ciRes = await Promise.race([
              resolveCarImages2DForVehicle({
                normalized: snap.normalized,
                authHeaders,
              }),
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2000)),
            ]);
            if (isActive() && ciRes && ciRes.found && (ciRes.signedUrl || (ciRes.sdkReady && snap.normalized.sdkAttributes))) {
              const entry: CachedPreviewEntry = {
                renderKey: previewKey,
                imageUrl: ciRes.signedUrl ?? null,
                sdkAttrs: ciRes.sdkReady ? snap.normalized.sdkAttributes : null,
                source: 'carimages_api',
                sourceLabel: 'CarImages API · Fondo transparente',
                transparentVerified: true,
                carImagesRef: ciRes.persistedRef ?? null,
              };
              previewSessionCache.set(previewKey, entry);
              setPreview(entry);
              setLoading(false);
              return;
            }
          } catch {
            // Fall through cleanly to Troppa transparent cutout pipeline
          }
        }
        if (!isActive()) return;

        // 2. Check cached OEM / authorized catalog image (no slow/costly AI generation during form preview)
        const visualSpec = {
          vehicleType: snap.vehicleType,
          vehicleClassLabel: snap.categoryLabel,
          brand: snap.cleanBrand,
          line: snap.cleanLine,
          model: snap.cleanLine,
          year: snap.cleanYear,
          generation: snap.generation || '',
          version: snap.version || '',
          trimLevel: snap.version || '',
          bodywork: snap.bodywork || '',
          color: snap.cleanColor,
          displacementCc: snap.displacementCc || '',
          engineSpec: snap.engineSpec || '',
          powertrain: snap.powertrain,
          allowAiGeneration: false,
        };
        const studioPlan = resolveVehicleStudioPlan(visualSpec);
        let assetUrl = studioPlan.assetPath;
        let paint: VehiclePaintTarget = studioPlan.paint;
        let requiresColorTransfer = true;
        let requiresTransparencyCutout = true;
        let resolvedSource: VehicleSideImageSourceTag = 'generic_silhouette';

        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          const resolveAbort = new AbortController();
          const abortTimer = window.setTimeout(() => resolveAbort.abort(), 1800);
          try {
            const resp = await fetch('/api/v1/vehicles/image/resolve', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...authHeaders },
              body: JSON.stringify(visualSpec),
              signal: resolveAbort.signal,
            });
            if (resp.ok) {
              const data = (await resp.json()) as {
                ok?: boolean;
                source?: string;
                assetUrl?: string;
                paint?: VehiclePaintTarget;
                requiresColorTransfer?: boolean;
                requiresTransparencyCutout?: boolean;
              };
              if (data?.ok && data.assetUrl) {
                assetUrl = data.assetUrl;
                paint = data.paint ?? studioPlan.paint;
                requiresColorTransfer = data.requiresColorTransfer !== false;
                requiresTransparencyCutout = data.requiresTransparencyCutout !== false;
                if (isValidVehicleSideImageSource(data.source)) {
                  resolvedSource = data.source;
                }
              }
            }
          } catch {
            // Keep local transparent studio plan
          } finally {
            window.clearTimeout(abortTimer);
          }
        }
        if (!isActive()) return;

        try {
          const rendered = await renderCustomVehicleSideWebP({
            assetUrl,
            paint,
            requiresColorTransfer,
            requiresTransparencyCutout,
            maxDimension: 520,
            quality: 0.88,
          });
          if (!isActive()) return;
          const objectUrl = URL.createObjectURL(rendered.blob);
          const descriptor = describeVehicleImageSource(resolvedSource);
          const entry: CachedPreviewEntry = {
            renderKey: previewKey,
            imageUrl: objectUrl,
            sdkAttrs: null,
            source: resolvedSource,
            sourceLabel: `${descriptor.label} · Fondo transparente`,
            transparentVerified: true,
            carImagesRef: null,
          };
          previewSessionCache.set(previewKey, entry);
          setPreview(entry);
        } catch {
          try {
            const fallback = await optimizeImageToTransparentWebP(studioPlan.assetPath, {
              removeBackground: true,
              maxDimension: 520,
              quality: 0.86,
            });
            if (!isActive()) return;
            const objectUrl = URL.createObjectURL(fallback.blob);
            const entry: CachedPreviewEntry = {
              renderKey: previewKey,
              imageUrl: objectUrl,
              sdkAttrs: null,
              source: 'generic_silhouette',
              sourceLabel: 'Vista representativa · Fondo transparente',
              transparentVerified: true,
              carImagesRef: null,
            };
            previewSessionCache.set(previewKey, entry);
            setPreview(entry);
          } catch {
            if (isActive()) setPreview(null);
          }
        } finally {
          if (isActive()) setLoading(false);
        }
      })();
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isSufficientlyComplete, previewKey, manualTriggerNonce]);

  if (!hasBaseSelection) return null;

  const titleParts = [cleanBrand, cleanLine, version?.trim(), cleanYear].filter(Boolean);
  const subtitleParts = [generation?.trim(), cleanColor || 'Color por definir'].filter(Boolean);

  const handleConfirmClick = () => {
    const nextConfirmed = !confirmed;
    lastConfirmedKeyRef.current = nextConfirmed ? previewKey : '';
    onConfirmChange({
      confirmed: nextConfirmed,
      sideImageUrl: preview?.carImagesRef ? null : undefined,
      sideImageSource: preview?.source ?? 'generic_silhouette',
      imageVerificationStatus: nextConfirmed ? 'user_confirmed' : 'pending',
      imageTransparentVerified: preview?.transparentVerified ?? true,
      imageRequiresUserConfirmation: !nextConfirmed,
      carImagesRef: preview?.carImagesRef ?? null,
    });
  };

  const containerClass =
    variant === 'modal'
      ? 'rounded-2xl liquid-glass-tile p-3 space-y-2.5'
      : 'rounded-[16px] bg-[#F7F8F9] dark:bg-[#191C22] border border-black/[0.05] dark:border-white/[0.08] p-3 space-y-2.5';

  return (
    <div data-testid="vehicle-registration-preview-card" className={containerClass}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-light text-[#848992] dark:text-[#9CA3AF]">
            Vista previa de tu vehículo
          </p>
          <p
            data-testid="vehicle-preview-title"
            className="text-[12.5px] font-semibold text-[#222222] dark:text-white truncate"
          >
            {titleParts.join(' ')}
          </p>
          <p className="text-[11px] text-[#7D828A] dark:text-[#9CA3AF] truncate">
            {subtitleParts.join(' · ')}
          </p>
        </div>

        {!isSufficientlyComplete && (
          <button
            type="button"
            data-testid="vehicle-preview-trigger-btn"
            onClick={() => setManualTriggerNonce((n) => n + 1)}
            className="shrink-0 h-[30px] px-3 rounded-full bg-white dark:bg-[#23262E] border border-black/[0.08] dark:border-white/[0.12] text-[11px] font-medium text-[#222222] dark:text-white hover:bg-[#EFEFEF] dark:hover:bg-[#2E323D] cursor-pointer"
          >
            Ver vista previa
          </button>
        )}
      </div>

      {isSufficientlyComplete && (
        <>
          <div className="relative h-[126px] w-full rounded-[12px] flex items-center justify-center overflow-hidden bg-transparent">
            {loading ? (
              <div className="flex items-center gap-2 text-[11.5px] text-[#848992] dark:text-[#9CA3AF]">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Buscando vista exacta con fondo transparente...</span>
              </div>
            ) : preview?.sdkAttrs && !preview.imageUrl ? (
              <img
                data-testid="vehicle-preview-image"
                {...preview.sdkAttrs}
                alt={titleParts.join(' ')}
                className="max-h-[116px] max-w-full object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,0.16)]"
              />
            ) : preview?.imageUrl ? (
              <img
                data-testid="vehicle-preview-image"
                src={preview.imageUrl}
                alt={titleParts.join(' ')}
                className="max-h-[116px] max-w-full object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,0.16)]"
              />
            ) : (
              <span className="text-[11px] text-[#848992] dark:text-[#9CA3AF]">
                Vista previa lista al confirmar color o versión.
              </span>
            )}
          </div>

          {preview?.sourceLabel && !loading && (
            <p className="text-[10px] font-light text-[#848992] dark:text-[#9CA3AF] text-center">
              {preview.sourceLabel}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              data-testid="vehicle-preview-confirm-btn"
              onClick={handleConfirmClick}
              disabled={loading}
              className={`min-h-[36px] px-3.5 rounded-full text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all cursor-pointer disabled:opacity-55 ${
                confirmed
                  ? 'bg-[#B5ED33] text-[#1D2215] shadow-[0_4px_12px_rgba(181,237,51,0.35)]'
                  : 'bg-white dark:bg-[#23262E] text-[#222222] dark:text-white border border-black/[0.08] dark:border-white/[0.12] hover:border-[#B5ED33]'
              }`}
            >
              <Check className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
              {confirmed ? 'Vehículo confirmado' : 'Sí, es mi vehículo'}
            </button>

            <button
              type="button"
              data-testid="vehicle-preview-correct-btn"
              onClick={onRequestCorrection}
              className="flex-1 min-h-[36px] px-3 rounded-full bg-white dark:bg-[#23262E] text-[#52565E] dark:text-[#CBD0D8] border border-black/[0.07] dark:border-white/[0.1] hover:text-[#222222] dark:hover:text-white text-[11px] font-normal inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <PencilLine className="w-3.5 h-3.5 shrink-0" />
              Corregir versión, generación o color
            </button>
          </div>
        </>
      )}
    </div>
  );
};
