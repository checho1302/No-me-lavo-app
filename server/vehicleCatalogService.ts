import {
  COLOMBIAN_STANDARD_BODYWORKS_CAR,
  COLOMBIAN_STANDARD_BODYWORKS_MOTO,
  COLOMBIAN_STANDARD_COLORS,
  COLOMBIAN_STANDARD_FUEL_TYPES,
  COLOMBIAN_STANDARD_TRANSMISSIONS_CAR,
  COLOMBIAN_STANDARD_TRANSMISSIONS_MOTO,
  COLOMBIAN_VEHICLE_CATALOG,
  COLOMBIAN_VEHICLE_CATEGORIES,
  getCatalogBrandsByCategory,
  getCatalogLinesByCategoryAndBrand,
  getCatalogModelDetails,
  normalizeCatalogCategoryId,
  searchCatalogModels,
  validateCatalogCombination,
  type CatalogCombinationValidationResult,
  type CatalogModelDetailOptions,
  type CatalogSearchMatch,
  type VehicleCatalogCategoryId,
  type VehicleCatalogCategoryOption,
  type VehicleCatalogModelEntry,
} from '../src/utils/vehicleCatalogData.ts';
import { isSafeVehicleImageProviderUrl } from './vehicleImageService.ts';

export interface VehicleCatalogProviderAvailability {
  troppaColombianCatalog: true;
  carImagesApi: boolean;
  placApi: boolean;
  verifik: boolean;
  externalCatalogApi: boolean;
}

export interface VehicleCatalogServiceStatus {
  service: 'VehicleCatalogService';
  country: 'CO';
  totalCategories: number;
  totalBrands: number;
  totalModels: number;
  externalCatalogConfigured: boolean;
  externalCatalogProvider: string | null;
  providers: VehicleCatalogProviderAvailability;
  supportsManualRegistration: true;
}

export interface ExternalCatalogSearchRecord {
  brand: string;
  line: string;
  categoryId?: VehicleCatalogCategoryId;
  years?: string[];
  versions?: string[];
  displacementsCc?: string[];
  fuelTypes?: string[];
  bodywork?: string;
}

const EXTERNAL_CATALOG_TIMEOUT_MS = 5_000;

function sanitizeQueryParam(raw: unknown, maxLen = 80): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Centralized Colombian VehicleCatalogService for Troppa.
 * Combines the curated real Colombian vehicle catalog (10 categories: Automóviles,
 * Motocicletas, Camionetas, SUV, Pickups, Eléctricos, Híbridos, Camiones, Buses,
 * Vehículos comerciales) with authorized provider availability (CarImages API,
 * PlacApi, Verifik, and optional external catalog API).
 */
export class VehicleCatalogService {
  public getCategories(): readonly VehicleCatalogCategoryOption[] {
    return COLOMBIAN_VEHICLE_CATEGORIES;
  }

  public getBrands(categoryId?: string | null): string[] {
    return getCatalogBrandsByCategory(categoryId);
  }

  public getLines(
    categoryId?: string | null,
    brand?: string | null
  ): VehicleCatalogModelEntry[] {
    return getCatalogLinesByCategoryAndBrand(categoryId, brand);
  }

  public getModelDetails(params: {
    categoryId?: string | null;
    brand?: string | null;
    line?: string | null;
    year?: string | null;
    generation?: string | null;
    version?: string | null;
  }): CatalogModelDetailOptions {
    return getCatalogModelDetails({
      categoryId: sanitizeQueryParam(params.categoryId, 32),
      brand: sanitizeQueryParam(params.brand, 60),
      line: sanitizeQueryParam(params.line, 80),
      year: sanitizeQueryParam(params.year, 8),
      generation: sanitizeQueryParam(params.generation, 60),
      version: sanitizeQueryParam(params.version, 60),
    });
  }

  public validateCombination(params: {
    categoryId?: string | null;
    brand?: string | null;
    line?: string | null;
    year?: string | null;
    generation?: string | null;
    version?: string | null;
  }): CatalogCombinationValidationResult {
    return validateCatalogCombination({
      categoryId: sanitizeQueryParam(params.categoryId, 32),
      brand: sanitizeQueryParam(params.brand, 60),
      line: sanitizeQueryParam(params.line, 80),
      year: sanitizeQueryParam(params.year, 8),
      generation: sanitizeQueryParam(params.generation, 60),
      version: sanitizeQueryParam(params.version, 60),
    });
  }

  public getStandardColors(): readonly string[] {
    return COLOMBIAN_STANDARD_COLORS;
  }

  public getStandardFuelTypes(): readonly string[] {
    return COLOMBIAN_STANDARD_FUEL_TYPES;
  }

  public getStandardTransmissions(isMoto = false): readonly string[] {
    return isMoto ? COLOMBIAN_STANDARD_TRANSMISSIONS_MOTO : COLOMBIAN_STANDARD_TRANSMISSIONS_CAR;
  }

  public getStandardBodyworks(isMoto = false): readonly string[] {
    return isMoto ? COLOMBIAN_STANDARD_BODYWORKS_MOTO : COLOMBIAN_STANDARD_BODYWORKS_CAR;
  }

  /**
   * Searches commercial references locally and optionally enriches from a configured
   * authorized external automotive catalog API (SSRF-guarded HTTPS only).
   */
  public async searchModels(
    rawQuery: string,
    options?: {
      categoryId?: string | null;
      brand?: string | null;
      limit?: number;
      fetchImpl?: typeof fetch;
    }
  ): Promise<{
    matches: CatalogSearchMatch[];
    externalEnriched: boolean;
  }> {
    const query = sanitizeQueryParam(rawQuery, 80);
    const categoryId = sanitizeQueryParam(options?.categoryId, 32);
    const brand = sanitizeQueryParam(options?.brand, 60);
    const limit = Math.min(40, Math.max(1, options?.limit ?? 20));

    const localMatches = searchCatalogModels(query, {
      categoryId,
      brand,
      limit,
    });

    const externalUrl = (process.env.VEHICLE_CATALOG_API_URL ?? '').trim();
    if (!externalUrl || !query || !isSafeVehicleImageProviderUrl(externalUrl)) {
      return { matches: localMatches, externalEnriched: false };
    }

    const fetchImpl = options?.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), EXTERNAL_CATALOG_TIMEOUT_MS);

    try {
      const url = new URL(externalUrl);
      url.searchParams.set('country', 'CO');
      url.searchParams.set('q', query);
      if (categoryId) url.searchParams.set('category', categoryId);
      if (brand) url.searchParams.set('brand', brand);

      const headers: Record<string, string> = { Accept: 'application/json' };
      const apiKey = (process.env.VEHICLE_CATALOG_API_KEY ?? '').trim();
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const resp = await fetchImpl(url.toString(), {
        method: 'GET',
        headers,
        signal: controller.signal,
      });
      if (!resp.ok) {
        return { matches: localMatches, externalEnriched: false };
      }

      const payload = (await resp.json().catch(() => null)) as
        | { results?: ExternalCatalogSearchRecord[]; items?: ExternalCatalogSearchRecord[] }
        | null;
      const rawItems = Array.isArray(payload?.results)
        ? payload.results
        : Array.isArray(payload?.items)
          ? payload.items
          : [];

      const seenKeys = new Set(
        localMatches.map((m) => `${m.model.brand.toLowerCase()}|${m.model.line.toLowerCase()}`)
      );

      const merged = [...localMatches];
      for (const ext of rawItems.slice(0, 15)) {
        const extBrand = sanitizeQueryParam(ext.brand, 60);
        const extLine = sanitizeQueryParam(ext.line, 80);
        if (!extBrand || !extLine) continue;
        const key = `${extBrand.toLowerCase()}|${extLine.toLowerCase()}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const resolvedCat: VehicleCatalogCategoryId =
          normalizeCatalogCategoryId(ext.categoryId ?? categoryId) || 'automovil';
        const yearsNum = (ext.years ?? [])
          .map((y) => Number(String(y).replace(/\D/g, '')))
          .filter((y) => Number.isFinite(y) && y >= 1980 && y <= 2030);
        const startYear = yearsNum.length > 0 ? Math.min(...yearsNum) : 2015;
        const endYear = yearsNum.length > 0 ? Math.max(...yearsNum) : 2026;
        const fuels =
          Array.isArray(ext.fuelTypes) && ext.fuelTypes.length > 0
            ? ext.fuelTypes.map((f) => sanitizeQueryParam(f, 32)).filter(Boolean)
            : ['Gasolina'];
        const bodywork = sanitizeQueryParam(ext.bodywork, 48) || 'Estándar';

        const modelEntry: VehicleCatalogModelEntry = {
          id: `ext-${extBrand.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${extLine
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')}`,
          categoryIds: [resolvedCat],
          vehicleType: resolvedCat === 'motocicleta' ? 'moto' : 'carro',
          brand: extBrand,
          line: extLine,
          startYear,
          endYear,
          generations: [],
          versions: (ext.versions ?? [])
            .map((v) => sanitizeQueryParam(v, 48))
            .filter(Boolean)
            .map((name) => ({
              name,
              fuelTypes: fuels,
              bodywork,
            })),
          displacementsCc: (ext.displacementsCc ?? [])
            .map((cc) => String(cc).replace(/\D/g, ''))
            .filter(Boolean),
          fuelTypes: fuels,
          defaultBodywork: bodywork,
        };

        merged.push({
          model: modelEntry,
          primaryCategoryId: resolvedCat,
        });
      }

      return {
        matches: merged.slice(0, limit),
        externalEnriched: true,
      };
    } catch {
      return { matches: localMatches, externalEnriched: false };
    } finally {
      clearTimeout(timer);
    }
  }

  public getStatusSnapshot(): VehicleCatalogServiceStatus {
    const extUrl = (process.env.VEHICLE_CATALOG_API_URL ?? '').trim();
    const externalConfigured = Boolean(extUrl && isSafeVehicleImageProviderUrl(extUrl));
    const uniqueBrands = new Set(COLOMBIAN_VEHICLE_CATALOG.map((m) => m.brand));
    const carImagesConfigured = Boolean(
      (process.env.CARIMAGES_API_KEY ?? '').trim() ||
        (process.env.CARIMAGES_API_SECRET ?? '').trim()
    );
    const placApiConfigured = Boolean(
      (process.env.PLACAPI_API_KEY ?? '').trim() ||
        (process.env.PLACAPI_TOKEN ?? '').trim() ||
        (process.env.PLACAPI_USERNAME ?? '').trim()
    );
    const verifikConfigured = Boolean(
      (process.env.VERIFIK_API_KEY ?? '').trim() ||
        (process.env.VERIFIK_TOKEN ?? '').trim()
    );
    return {
      service: 'VehicleCatalogService',
      country: 'CO',
      totalCategories: COLOMBIAN_VEHICLE_CATEGORIES.length,
      totalBrands: uniqueBrands.size,
      totalModels: COLOMBIAN_VEHICLE_CATALOG.length,
      externalCatalogConfigured: externalConfigured,
      externalCatalogProvider: externalConfigured ? new URL(extUrl).hostname : null,
      providers: {
        troppaColombianCatalog: true,
        carImagesApi: carImagesConfigured,
        placApi: placApiConfigured,
        verifik: verifikConfigured,
        externalCatalogApi: externalConfigured,
      },
      supportsManualRegistration: true,
    };
  }
}

export const vehicleCatalogService = new VehicleCatalogService();
