import {
  normalizeVehicleForCarImages,
  type CarImagesNormalizationInput,
  type Vehicle3DPersistedRef,
} from '../utils/carImagesNormalization.ts';
import {
  ensureCarImagesSdkLoaded,
  fetchCarImagesPublicSdkConfig,
} from './carImagesSdkService.ts';

export type Vehicle3DCameraPreset =
  | 'side'
  | 'side-r'
  | '3-4'
  | 'front34'
  | 'front'
  | 'rear'
  | 'top'
  | 'hero';

export type Vehicle3DBackdropPreset =
  | 'light'
  | 'dark'
  | 'graphite'
  | 'slate'
  | 'sand'
  | 'sky'
  | 'mint'
  | 'black';

export interface Vehicle3DViewerAttributes {
  'data-ci-make': string;
  'data-ci-model': string;
  'data-ci-year': string;
  'camera-controls': true;
  'auto-rotate'?: true;
  'data-ci-view'?: Vehicle3DCameraPreset;
  'data-ci-speed'?: string;
  'data-ci-light'?: string;
  'data-ci-backdrop'?: Vehicle3DBackdropPreset;
  'touch-action': 'pan-y';
  alt: string;
}

export interface Vehicle3DResolutionResult {
  ok: boolean;
  configured: boolean;
  available: boolean;
  reason?: string;
  signedModelUrl?: string | null;
  sdkLoaded: boolean;
  attributes: Vehicle3DViewerAttributes | null;
  persistedRef: Vehicle3DPersistedRef | null;
  limitations: string[];
}

export interface Vehicle3DRequestOptions {
  autoRotate?: boolean;
  cameraPreset?: Vehicle3DCameraPreset;
  rotationSpeed?: number | 'off';
  lightingIntensity?: number;
  backdrop?: Vehicle3DBackdropPreset;
  authHeaders?: Record<string, string>;
  fetchImpl?: typeof fetch;
}

const KNOWN_3D_LIMITATIONS = [
  'CarImages 3D solo soporta automóviles; no dispone de modelos 3D para motocicletas.',
  'Los modelos 3D conservan la pintura original de fábrica (ignoran data-ci-color).',
  'En el plan gratuito de CarImages, los modelos 3D incluyen marca de agua en la malla.',
];

/**
 * Vehicle3DService — Lazy on-demand 3D vehicle viewer architecture powered by CarImages API
 * `<model-viewer data-ci-make="..." data-ci-model="..." data-ci-year="..." camera-controls auto-rotate>`.
 *
 * Strictly lazy: NEVER auto-loads 3D assets on home screen or across all garage vehicles.
 * Ready to be mounted in a future dedicated vehicle detail view without changing current Troppa UI.
 */
export class Vehicle3DService {
  private readonly availabilityCache = new Map<string, Vehicle3DResolutionResult>();
  private readonly inFlight = new Map<string, Promise<Vehicle3DResolutionResult>>();

  buildModelViewerAttributes(
    input: CarImagesNormalizationInput,
    options: Pick<
      Vehicle3DRequestOptions,
      'autoRotate' | 'cameraPreset' | 'rotationSpeed' | 'lightingIntensity' | 'backdrop'
    > = {}
  ): Vehicle3DViewerAttributes | null {
    const normalized = normalizeVehicleForCarImages(input);
    if (!normalized.eligible || !normalized.query) return null;
    if (normalized.query.isMotorcycle) return null;

    const speed =
      options.rotationSpeed === 'off'
        ? 'off'
        : typeof options.rotationSpeed === 'number' && Number.isFinite(options.rotationSpeed)
          ? String(Math.min(70, Math.max(6, Math.round(options.rotationSpeed))))
          : undefined;
    const light =
      typeof options.lightingIntensity === 'number' && Number.isFinite(options.lightingIntensity)
        ? String(Math.min(10, Math.max(1, Math.round(options.lightingIntensity))))
        : undefined;

    const attrs: Vehicle3DViewerAttributes = {
      'data-ci-make': normalized.query.make,
      'data-ci-model': normalized.query.model,
      'data-ci-year': normalized.query.year,
      'camera-controls': true,
      ...(options.autoRotate !== false ? { 'auto-rotate': true } : {}),
      ...(options.cameraPreset ? { 'data-ci-view': options.cameraPreset } : {}),
      ...(speed ? { 'data-ci-speed': speed } : {}),
      ...(light ? { 'data-ci-light': light } : {}),
      ...(options.backdrop ? { 'data-ci-backdrop': options.backdrop } : {}),
      'touch-action': 'pan-y',
      alt: `Modelo 3D interactivo de ${normalized.altText}`,
    };

    return attrs;
  }

  /**
   * Lazily checks whether an interactive 3D GLB model is available for a specific vehicle
   * and prepares the `<model-viewer>` attributes + official SDK only when requested.
   */
  async prepareVehicle3D(
    input: CarImagesNormalizationInput,
    options: Vehicle3DRequestOptions = {}
  ): Promise<Vehicle3DResolutionResult> {
    const normalized = normalizeVehicleForCarImages(input);
    if (!normalized.eligible || !normalized.query) {
      return {
        ok: false,
        configured: false,
        available: false,
        reason: normalized.reason ?? 'insufficient_specs',
        sdkLoaded: false,
        attributes: null,
        persistedRef: null,
        limitations: [...KNOWN_3D_LIMITATIONS],
      };
    }

    if (normalized.query.isMotorcycle) {
      return {
        ok: true,
        configured: true,
        available: false,
        reason: 'motorcycles_not_supported_in_3d',
        sdkLoaded: false,
        attributes: null,
        persistedRef: {
          provider: 'carimages_api_3d',
          make: normalized.query.make,
          model: normalized.query.model,
          year: normalized.query.year,
          available: false,
          checkedAt: new Date().toISOString(),
        },
        limitations: [...KNOWN_3D_LIMITATIONS],
      };
    }

    const cacheKey = `3d|${normalized.query.make}|${normalized.query.model}|${normalized.query.year || 'any'}`;
    const cached = this.availabilityCache.get(cacheKey);
    if (cached) {
      return {
        ...cached,
        attributes: cached.available
          ? this.buildModelViewerAttributes(input, options)
          : null,
      };
    }

    const existing = this.inFlight.get(cacheKey);
    if (existing) {
      return existing;
    }

    const fetchFn = options.fetchImpl ?? fetch;
    const promise = (async (): Promise<Vehicle3DResolutionResult> => {
      try {
        const resp = await fetchFn('/api/v1/carimages/3d/resolve', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(options.authHeaders ?? {}),
          },
          body: JSON.stringify({
            vehicleType: 'carro',
            brand: normalized.query!.make,
            line: normalized.query!.model,
            model: normalized.query!.model,
            year: normalized.query!.year,
          }),
        });

        const data = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          configured?: boolean;
          available?: boolean;
          reason?: string;
          signedModelUrl?: string | null;
          persistedRef?: Vehicle3DPersistedRef;
        } | null;

        if (!resp.ok || !data) {
          return {
            ok: false,
            configured: Boolean(data?.configured),
            available: false,
            reason: data?.reason ?? `http_${resp.status}`,
            sdkLoaded: false,
            attributes: null,
            persistedRef: null,
            limitations: [...KNOWN_3D_LIMITATIONS],
          };
        }

        let sdkLoaded = false;
        if (data.available && typeof window !== 'undefined') {
          const config = await fetchCarImagesPublicSdkConfig();
          if (config.allowBrowserSdk) {
            const state = await ensureCarImagesSdkLoaded(config);
            sdkLoaded = state.loaded;
          }
        }

        const attributes = data.available
          ? this.buildModelViewerAttributes(input, options)
          : null;

        const result: Vehicle3DResolutionResult = {
          ok: data.ok === true,
          configured: data.configured === true,
          available: data.available === true,
          reason: data.reason,
          signedModelUrl: data.signedModelUrl ?? null,
          sdkLoaded,
          attributes,
          persistedRef: data.persistedRef ?? {
            provider: 'carimages_api_3d',
            make: normalized.query!.make,
            model: normalized.query!.model,
            year: normalized.query!.year,
            available: data.available === true,
            checkedAt: new Date().toISOString(),
            ...(options.cameraPreset ? { defaultView: options.cameraPreset } : {}),
          },
          limitations: [...KNOWN_3D_LIMITATIONS],
        };

        if (result.configured) {
          this.availabilityCache.set(cacheKey, result);
        }
        return result;
      } catch {
        return {
          ok: false,
          configured: false,
          available: false,
          reason: 'network_error',
          sdkLoaded: false,
          attributes: null,
          persistedRef: null,
          limitations: [...KNOWN_3D_LIMITATIONS],
        };
      } finally {
        this.inFlight.delete(cacheKey);
      }
    })();

    this.inFlight.set(cacheKey, promise);
    return promise;
  }

  clearCache(): void {
    this.availabilityCache.clear();
    this.inFlight.clear();
  }
}

export const vehicle3DService = new Vehicle3DService();
