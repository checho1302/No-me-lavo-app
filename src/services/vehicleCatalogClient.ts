import {
  searchCatalogModels,
  type CatalogSearchMatch,
} from '../utils/vehicleCatalogData';

/**
 * Client-side helper to search commercial vehicle references in Troppa's Colombian catalog,
 * returning instant local results and merging any extended catalog results from
 * `/api/v1/vehicles/catalog/search` when available.
 */
export async function searchVehicleCatalogRemote(
  query: string,
  options?: { categoryId?: string; brand?: string; signal?: AbortSignal }
): Promise<CatalogSearchMatch[]> {
  const local = searchCatalogModels(query, {
    categoryId: options?.categoryId,
    brand: options?.brand,
    limit: 20,
  });

  const clean = query.trim();
  if (clean.length < 2) return local;

  try {
    const params = new URLSearchParams({ q: clean });
    if (options?.categoryId) params.set('categoryId', options.categoryId);
    if (options?.brand) params.set('brand', options.brand);

    const resp = await fetch(`/api/v1/vehicles/catalog/search?${params.toString()}`, {
      method: 'GET',
      signal: options?.signal,
    });
    if (!resp.ok) return local;

    const data = (await resp.json()) as {
      ok?: boolean;
      matches?: CatalogSearchMatch[];
    };
    if (data?.ok && Array.isArray(data.matches) && data.matches.length > 0) {
      return data.matches;
    }
    return local;
  } catch {
    return local;
  }
}
