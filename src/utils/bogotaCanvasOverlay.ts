/**
 * Pure GeoJSON parser, outer-perimeter dissolver, Mercator projector, and 2D Canvas
 * renderer for Bogotá's urban localities (excluding rural Sumapaz).
 *
 * Draws crisp hairline locality dividers, a fine dotted outer city boundary, and
 * collision-checked uppercase locality labels on a Google Maps OverlayView canvas.
 */

export type LngLatTuple = [number, number];

export interface ParsedLocalityArea {
  name: string;
  rings: LngLatTuple[][];
}

export interface LocalityLabelAnchor {
  name: string;
  lat: number;
  lng: number;
  areaDeg2: number;
}

export interface ParsedBogotaAreas {
  areas: ParsedLocalityArea[];
  outline: LngLatTuple[][];
  labels: LocalityLabelAnchor[];
  bbox: { west: number; south: number; east: number; north: number };
}

export interface ProjectedBogotaAreas {
  rings: Float64Array[];
  outline: Float64Array[];
  labels: Array<{ name: string; x: number; y: number }>;
}

export interface ViewportTransform {
  scale: number;
  offX: number;
  offY: number;
}

const EXCLUDED_LOCALITIES = ['SUMAPAZ'];
const NAME_PROPERTY_KEYS = [
  'LocNombre',
  'LOCNOMBRE',
  'NOMBRE',
  'Nombre',
  'nombre',
  'name',
  'NAME',
  'LocNom',
];
const LABEL_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", Roboto, sans-serif';
const TILE_SIZE = 256;

function normalizeUpper(val: unknown): string {
  return String(val ?? '').trim().toUpperCase();
}

function stripDiacritics(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function signedRingArea(ring: LngLatTuple[]): number {
  let sum = 0;
  for (let i = 0, prev = ring.length - 1; i < ring.length; prev = i++) {
    sum += ring[prev][0] * ring[i][1] - ring[i][0] * ring[prev][1];
  }
  return sum / 2;
}

function ringCentroid(ring: LngLatTuple[]): LngLatTuple {
  const area = signedRingArea(ring);
  if (Math.abs(area) < 1e-12) {
    const acc = ring.reduce<[number, number]>(
      (s, pt) => [s[0] + pt[0], s[1] + pt[1]],
      [0, 0]
    );
    return [acc[0] / ring.length, acc[1] / ring.length];
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0, prev = ring.length - 1; i < ring.length; prev = i++) {
    const cross = ring[prev][0] * ring[i][1] - ring[i][0] * ring[prev][1];
    cx += (ring[prev][0] + ring[i][0]) * cross;
    cy += (ring[prev][1] + ring[i][1]) * cross;
  }
  return [cx / (6 * area), cy / (6 * area)];
}

function pointInRing(x: number, y: number, ring: LngLatTuple[]): boolean {
  let inside = false;
  for (let i = 0, prev = ring.length - 1; i < ring.length; prev = i++) {
    const [xi, yi] = ring[i];
    const [xp, yp] = ring[prev];
    if (yi > y !== yp > y && x < ((xp - xi) * (y - yi)) / (yp - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function coordKey(pt: LngLatTuple): string {
  return `${pt[0].toFixed(5)},${pt[1].toFixed(5)}`;
}

/**
 * Extracts only the outer perimeter polylines shared by a single locality polygon
 * (dissolving all internal shared edges between adjacent Bogotá localities).
 */
function dissolveOuterPerimeter(areas: ParsedLocalityArea[]): LngLatTuple[][] {
  const edgeCounts = new Map<string, { a: LngLatTuple; b: LngLatTuple; n: number }>();

  for (const area of areas) {
    for (const ring of area.rings) {
      for (let i = 0; i < ring.length - 1; i++) {
        const a = ring[i];
        const b = ring[i + 1];
        const ka = coordKey(a);
        const kb = coordKey(b);
        if (ka === kb) continue;
        const edgeId = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        const existing = edgeCounts.get(edgeId);
        if (existing) {
          existing.n += 1;
        } else {
          edgeCounts.set(edgeId, { a, b, n: 1 });
        }
      }
    }
  }

  const adj = new Map<string, Array<{ to: LngLatTuple; edge: string }>>();
  for (const [edgeId, entry] of edgeCounts) {
    if (entry.n !== 1) continue;
    const ka = coordKey(entry.a);
    const kb = coordKey(entry.b);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka)!.push({ to: entry.b, edge: edgeId });
    adj.get(kb)!.push({ to: entry.a, edge: edgeId });
  }

  const visited = new Set<string>();
  const chains: LngLatTuple[][] = [];

  for (const [edgeId, entry] of edgeCounts) {
    if (entry.n !== 1 || visited.has(edgeId)) continue;
    visited.add(edgeId);
    const chain: LngLatTuple[] = [entry.a, entry.b];

    let cur = entry.b;
    for (;;) {
      const next = adj.get(coordKey(cur))?.find((e) => !visited.has(e.edge));
      if (!next) break;
      visited.add(next.edge);
      chain.push(next.to);
      cur = next.to;
    }

    cur = entry.a;
    for (;;) {
      const prev = adj.get(coordKey(cur))?.find((e) => !visited.has(e.edge));
      if (!prev) break;
      visited.add(prev.edge);
      chain.unshift(prev.to);
      cur = prev.to;
    }

    chains.push(chain);
  }

  return chains;
}

export function parseBogotaLocalitiesGeoJson(raw: unknown): ParsedBogotaAreas | null {
  const fc = raw as {
    type?: string;
    features?: Array<{
      properties?: Record<string, unknown>;
      geometry?: { type?: string; coordinates?: unknown };
    }>;
  } | null;

  if (!fc || fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) {
    return null;
  }

  const areas: ParsedLocalityArea[] = [];

  for (const feat of fc.features) {
    const props = feat.properties ?? {};
    const lowerKeyMap = new Map<string, unknown>();
    for (const [k, v] of Object.entries(props)) {
      lowerKeyMap.set(k.toLowerCase(), v);
    }
    const nameKey = NAME_PROPERTY_KEYS.find((k) => {
      const val = lowerKeyMap.get(k.toLowerCase());
      return val !== undefined && val !== null;
    });
    const name = normalizeUpper(nameKey ? lowerKeyMap.get(nameKey.toLowerCase()) : '');
    if (EXCLUDED_LOCALITIES.some((ex) => stripDiacritics(name).includes(ex))) {
      continue;
    }

    const geom = feat.geometry;
    if (!geom) continue;

    let polygons: unknown[] = [];
    if (geom.type === 'Polygon') {
      polygons = [geom.coordinates];
    } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      polygons = geom.coordinates;
    }

    const rings: LngLatTuple[][] = [];
    for (const poly of polygons) {
      const outer = (poly as unknown[])?.[0];
      if (Array.isArray(outer) && outer.length >= 4) {
        rings.push(outer.map((pt: unknown) => [Number((pt as number[])[0]), Number((pt as number[])[1])]));
      }
    }

    if (rings.length > 0) {
      areas.push({ name, rings });
    }
  }

  if (areas.length === 0) return null;

  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;

  for (const area of areas) {
    for (const ring of area.rings) {
      for (const [lng, lat] of ring) {
        if (lng < west) west = lng;
        if (lng > east) east = lng;
        if (lat < south) south = lat;
        if (lat > north) north = lat;
      }
    }
  }

  const labels: LocalityLabelAnchor[] = areas
    .filter((a) => Boolean(a.name))
    .map((a) => {
      const largestRing = a.rings.reduce((best, r) =>
        Math.abs(signedRingArea(r)) > Math.abs(signedRingArea(best)) ? r : best
      );
      let [lng, lat] = ringCentroid(largestRing);
      if (!pointInRing(lng, lat, largestRing)) {
        [lng, lat] = largestRing[Math.floor(largestRing.length / 2)];
      }
      return {
        name: a.name,
        lat,
        lng,
        areaDeg2: Math.abs(signedRingArea(largestRing)),
      };
    })
    .sort((a, b) => b.areaDeg2 - a.areaDeg2);

  return {
    areas,
    outline: dissolveOuterPerimeter(areas),
    labels,
    bbox: { west, south, east, north },
  };
}

export function projectLatLngToWorld(lat: number, lng: number): [number, number] {
  const sinLat = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return [
    TILE_SIZE * (0.5 + lng / 360),
    TILE_SIZE * (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)),
  ];
}

export function createViewportTransform(
  centerLat: number,
  centerLng: number,
  centerPixel: { x: number; y: number },
  zoom: number
): ViewportTransform {
  const scale = 2 ** zoom;
  const [wx, wy] = projectLatLngToWorld(centerLat, centerLng);
  return {
    scale,
    offX: centerPixel.x - wx * scale,
    offY: centerPixel.y - wy * scale,
  };
}

const projectionCache = new WeakMap<ParsedBogotaAreas, ProjectedBogotaAreas>();

export function projectBogotaAreas(parsed: ParsedBogotaAreas): ProjectedBogotaAreas {
  const cached = projectionCache.get(parsed);
  if (cached) return cached;

  const packLine = (pts: LngLatTuple[]): Float64Array => {
    const arr = new Float64Array(pts.length * 2);
    pts.forEach(([lng, lat], idx) => {
      const [wx, wy] = projectLatLngToWorld(lat, lng);
      arr[idx * 2] = wx;
      arr[idx * 2 + 1] = wy;
    });
    return arr;
  };

  const projected: ProjectedBogotaAreas = {
    rings: parsed.areas.flatMap((a) => a.rings.map(packLine)),
    outline: parsed.outline.map(packLine),
    labels: parsed.labels.map((lbl) => {
      const [x, y] = projectLatLngToWorld(lbl.lat, lbl.lng);
      return { name: lbl.name, x, y };
    }),
  };

  projectionCache.set(parsed, projected);
  return projected;
}

function traceProjectedPath(
  ctx: CanvasRenderingContext2D,
  coords: Float64Array,
  transform: ViewportTransform,
  close: boolean
): void {
  const count = coords.length / 2;
  if (count < 2) return;
  let lastX = coords[0] * transform.scale + transform.offX;
  let lastY = coords[1] * transform.scale + transform.offY;
  ctx.moveTo(lastX, lastY);

  for (let i = 1; i < count; i++) {
    const x = coords[i * 2] * transform.scale + transform.offX;
    const y = coords[i * 2 + 1] * transform.scale + transform.offY;
    if (i !== count - 1 && Math.abs(x - lastX) < 0.8 && Math.abs(y - lastY) < 0.8) {
      continue;
    }
    ctx.lineTo(x, y);
    lastX = x;
    lastY = y;
  }
  if (close) ctx.closePath();
}

export function drawBogotaLocalitiesCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  transform: ViewportTransform,
  projected: ProjectedBogotaAreas | null,
  options: { theme: 'light' | 'dark'; zoom: number; showLabels: boolean }
): void {
  ctx.clearRect(0, 0, width, height);
  if (!projected) return;

  const isDark = options.theme === 'dark';

  // 1. Subtle hairline internal locality boundaries (zero filled polygon shading)
  if (options.zoom >= 10) {
    ctx.beginPath();
    for (const ring of projected.rings) {
      traceProjectedPath(ctx, ring, transform, true);
    }
    ctx.lineWidth = 0.8;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = isDark ? 'rgba(235, 235, 245, 0.2)' : 'rgba(60, 60, 67, 0.26)';
    ctx.stroke();
  }

  // 2. Crisp dotted outer urban perimeter of Bogotá
  ctx.save();
  ctx.lineWidth = options.zoom >= 13 ? 2 : 1.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([0.1, options.zoom >= 13 ? 4.5 : 3.6]);
  ctx.strokeStyle = isDark ? 'rgba(235, 235, 245, 0.7)' : 'rgba(44, 44, 46, 0.78)';
  for (const chain of projected.outline) {
    ctx.beginPath();
    traceProjectedPath(ctx, chain, transform, false);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Collision-checked uppercase locality labels
  if (options.showLabels && options.zoom >= 10.5 && options.zoom < 14.5) {
    const fontSize = options.zoom >= 13 ? 11.5 : options.zoom >= 12 ? 10.5 : 9.5;
    ctx.save();
    ctx.font = `600 ${fontSize}px ${LABEL_FONT_FAMILY}`;
    if ('letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${(
        fontSize * 0.14
      ).toFixed(1)}px`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = isDark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(255, 255, 255, 0.6)';
    ctx.fillStyle = isDark ? 'rgba(235, 235, 245, 0.78)' : 'rgba(44, 44, 46, 0.72)';

    const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
    for (const lbl of projected.labels) {
      const px = lbl.x * transform.scale + transform.offX;
      const py = lbl.y * transform.scale + transform.offY;
      if (px < -100 || py < -20 || px > width + 100 || py > height + 20) continue;

      const textW = ctx.measureText(lbl.name).width;
      const box = {
        x0: px - textW / 2 - 4,
        y0: py - fontSize,
        x1: px + textW / 2 + 4,
        y1: py + fontSize,
      };

      const collides = placed.some(
        (b) => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1)
      );
      if (collides) continue;

      placed.push(box);
      ctx.strokeText(lbl.name, px, py);
      ctx.fillText(lbl.name, px, py);
    }
    ctx.restore();
  }
}
