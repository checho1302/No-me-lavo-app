import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Check,
  CloudRain,
  Crosshair,
  Droplets,
  Info,
  Loader2,
  MapPin,
  Minus,
  Navigation,
  Pause,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { FavoriteLocation, RadarProductsResponse, WeatherStation } from '../types/weather';
import { COLOMBIA_LOCALITIES } from '../data/colombiaCatalog';
import {
  createViewportTransform,
  drawBogotaLocalitiesCanvas,
  parseBogotaLocalitiesGeoJson,
  projectBogotaAreas,
} from '../utils/bogotaCanvasOverlay';
import {
  evaluateRouteRainExposure,
  extractRainZones,
  formatDistanceEs,
  formatDurationEs,
  type LatLngPoint,
} from '../utils/routeWeatherLogic';
import { buildStationTooltipHtml, createStationLeafletIcon } from '../utils/sabMapMarkers';

interface FullScreenWeatherMapProps {
  center: { latitude: number; longitude: number; locality: string; city: string; isGps?: boolean };
  stations: WeatherStation[];
  radar: RadarProductsResponse | null;
  bogotaGeoJson: unknown | null;
  favorites?: FavoriteLocation[];
  theme: 'light' | 'dark';
  radarBarOpen: boolean;
  topOffsetForBanner?: boolean;
  onCloseRadarBar: () => void;
  onRefreshRadar: () => void;
  onSelectStation: (station: WeatherStation) => void;
  onRouteActiveChange?: (active: boolean) => void;
}

interface FallbackDestination {
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
}

interface FallbackRouteResult {
  path: LatLngPoint[];
  distanceMeters: number;
  durationMillis: number;
  rainZoneCount: number;
  rainExposureScore: number;
  hasActiveRain: boolean;
}

const DROPLET_LEGEND_PATH =
  'M12 2.5C12 2.5 4.75 10.7 4.75 15.25a7.25 7.25 0 0 0 14.5 0C19.25 10.7 12 2.5 12 2.5Z';

const SAB_LEGEND_ITEMS = [
  { label: 'Sin lluvias (0.0)', color: '#9CA3AF', stroke: '#374151' },
  { label: 'Bajos (0–10 mm)', color: '#38BDF8', stroke: '#0284C7' },
  { label: 'Moderados (10.1–30 mm)', color: '#84CC16', stroke: '#3F6212' },
  { label: 'Altos (30.1–50 mm)', color: '#F97316', stroke: '#9A3412' },
  { label: 'Muy altos (>50.1 mm)', color: '#9333EA', stroke: '#581C87' },
];

export const FullScreenWeatherMap: React.FC<FullScreenWeatherMapProps> = ({
  center,
  stations,
  radar,
  bogotaGeoJson,
  favorites = [],
  theme,
  radarBarOpen,
  topOffsetForBanner = false,
  onCloseRadarBar,
  onRefreshRadar,
  onSelectStation,
  onRouteActiveChange,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const refLayerRef = useRef<L.TileLayer | null>(null);
  const idigerOverlayRef = useRef<L.ImageOverlay | null>(null);
  const rainViewerLayerRef = useRef<L.TileLayer | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const lastCityRef = useRef<string>('');

  const [showRadar, setShowRadar] = useState(true);
  const [showStations, setShowStations] = useState(true);
  const [radarMode, setRadarMode] = useState<'idiger' | 'rainviewer'>('idiger');
  const [radarOpacity, setRadarOpacity] = useState(0.68);
  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showLegend, setShowLegend] = useState(false);

  // Clean destination search & OSRM rain-aware route state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [remoteSuggestions, setRemoteSuggestions] = useState<FallbackDestination[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [destination, setDestination] = useState<FallbackDestination | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [activeRoute, setActiveRoute] = useState<FallbackRouteResult | null>(null);

  const isBogota = center.city.toLowerCase().includes('bogot');
  const frames = useMemo(() => radar?.frames ?? [], [radar]);
  const parsedBogotaAreas = useMemo(
    () => parseBogotaLocalitiesGeoJson(bogotaGeoJson),
    [bogotaGeoJson]
  );

  useEffect(() => {
    onRouteActiveChange?.(Boolean(destination));
  }, [destination, onRouteActiveChange]);

  useEffect(() => {
    if (frames.length > 0) {
      setFrameIndex(frames.length - 1);
    }
  }, [frames]);

  // RainViewer playback interval when animation mode is active
  useEffect(() => {
    if (!isPlaying || frames.length <= 1 || radarMode !== 'rainviewer') return;
    const id = window.setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % frames.length);
    }, 800);
    return () => window.clearInterval(id);
  }, [isPlaying, frames.length, radarMode]);

  // Local + Nominatim destination autocomplete
  const localSuggestions = useMemo<FallbackDestination[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const favItems: FallbackDestination[] = favorites.map((f) => ({
      name: f.label,
      subtitle: `${f.locality}, ${f.city}`,
      lat: f.latitude,
      lng: f.longitude,
    }));
    const catalogItems: FallbackDestination[] = COLOMBIA_LOCALITIES.map((loc) => ({
      name: loc.name,
      subtitle: loc.city,
      lat: loc.latitude,
      lng: loc.longitude,
    }));
    const combined = [...favItems, ...catalogItems];
    if (!q) return combined.slice(0, 6);
    return combined
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [searchQuery, favorites]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 3) {
      setRemoteSuggestions([]);
      setSearchingRemote(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchingRemote(true);
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=co&limit=5&q=${encodeURIComponent(
          `${q}, ${center.city}`
        )}`;
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) return;
        const rows = (await res.json()) as Array<{
          display_name: string;
          lat: string;
          lon: string;
        }>;
        const parsed: FallbackDestination[] = rows
          .map((row) => {
            const parts = row.display_name.split(',').map((s) => s.trim());
            return {
              name: parts[0] || q,
              subtitle: parts.slice(1, 3).join(', ') || center.city,
              lat: Number(row.lat),
              lng: Number(row.lon),
            };
          })
          .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
        setRemoteSuggestions(parsed);
      } catch {
        // ignore abort/network issues
      } finally {
        setSearchingRemote(false);
      }
    }, 320);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [searchQuery, center.city]);

  const allSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const out: FallbackDestination[] = [];
    for (const item of [...remoteSuggestions, ...localSuggestions]) {
      const k = `${item.name.toLowerCase()}:${item.lat.toFixed(3)}:${item.lng.toFixed(3)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(item);
      if (out.length >= 6) break;
    }
    return out;
  }, [remoteSuggestions, localSuggestions]);

  // Compute route via public OSRM when user picks a destination
  useEffect(() => {
    if (!destination) {
      setActiveRoute(null);
      setRouteLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setRouteLoading(true);
    (async () => {
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${center.longitude},${center.latitude};${destination.lng},${destination.lat}?overview=full&geometries=geojson&alternatives=true`;
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error('route fetch failed');
        const json = (await res.json()) as {
          routes?: Array<{
            distance: number;
            duration: number;
            geometry: { coordinates: [number, number][] };
          }>;
        };
        const rainZones = extractRainZones(stations);
        const candidates = (json.routes ?? [])
          .filter((r) => r.geometry?.coordinates?.length >= 2)
          .map((r) => {
            const path: LatLngPoint[] = r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
            const exposure = evaluateRouteRainExposure(path, rainZones);
            return {
              path,
              distanceMeters: Math.round(r.distance),
              durationMillis: Math.round(r.duration * 1000),
              rainZoneCount: exposure.affectedZones.length,
              rainExposureScore: exposure.rainExposureScore,
              hasActiveRain: !exposure.isDry,
            };
          })
          .sort((a, b) => a.rainExposureScore - b.rainExposureScore || a.durationMillis - b.durationMillis);

        if (candidates[0]) {
          setActiveRoute(candidates[0]);
        }
      } catch {
        // Fallback direct line if OSRM is unreachable
        if (!ctrl.signal.aborted) {
          setActiveRoute({
            path: [
              { lat: center.latitude, lng: center.longitude },
              { lat: destination.lat, lng: destination.lng },
            ],
            distanceMeters: 0,
            durationMillis: 0,
            rainZoneCount: 0,
            rainExposureScore: 0,
            hasActiveRain: false,
          });
        }
      } finally {
        if (!ctrl.signal.aborted) setRouteLoading(false);
      }
    })();
    return () => ctrl.abort();
  }, [destination, center.latitude, center.longitude, stations]);

  // Initialize Leaflet full-screen map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [4.635, -74.085],
      zoom: 12,
      zoomControl: false,
      attributionControl: true,
    });

    map.attributionControl.setPrefix(false);
    map.attributionControl.setPosition('bottomright');

    markersGroupRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      refLayerRef.current = null;
      idigerOverlayRef.current = null;
      rainViewerLayerRef.current = null;
      markersGroupRef.current = null;
      userMarkerRef.current = null;
      routeLayerRef.current = null;
    };
  }, []);

  // Recenter smoothly when city/location changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || destination) return;
    const key = `${center.city}:${center.locality}:${center.latitude.toFixed(3)}:${center.longitude.toFixed(3)}`;
    if (lastCityRef.current === key) return;
    lastCityRef.current = key;

    if (center.isGps) {
      map.setView([center.latitude, center.longitude], 14, { animate: true });
    } else if (isBogota) {
      map.setView([4.635, -74.085], 12, { animate: true });
    } else {
      map.setView([center.latitude, center.longitude], 12, { animate: true });
    }
  }, [center.latitude, center.longitude, center.city, center.locality, center.isGps, isBogota, destination]);

  // Crisp monochrome roadmap basemap (CARTO Dark Matter / Positron) matching the previous map version
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
      baseLayerRef.current = null;
    }
    if (refLayerRef.current) {
      map.removeLayer(refLayerRef.current);
      refLayerRef.current = null;
    }

    baseLayerRef.current = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap · SAB IDIGER',
      maxNativeZoom: 19,
      maxZoom: 20,
      className: theme === 'dark' ? 'monochrome-osm-dark' : 'monochrome-osm-light',
    }).addTo(map);
  }, [theme]);

  // Crisp 2D Canvas Bogotá Localities Overlay (dotted outer urban perimeter, hairline dividers, collision-checked labels)
  useEffect(() => {
    const map = mapRef.current;
    const canvas = canvasRef.current;
    if (!map || !canvas) return;

    const projected = parsedBogotaAreas ? projectBogotaAreas(parsedBogotaAreas) : null;
    let rafId = 0;

    const draw = () => {
      rafId = 0;
      const size = map.getSize();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.max(1, Math.round(size.x * dpr));
      const targetH = Math.max(1, Math.round(size.y * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const c = map.getCenter();
      const zoom = map.getZoom();
      const transform = createViewportTransform(
        c.lat,
        c.lng,
        { x: size.x / 2, y: size.y / 2 },
        zoom
      );
      drawBogotaLocalitiesCanvas(ctx, size.x, size.y, transform, projected, {
        theme,
        zoom,
        showLabels: zoom <= 13,
      });
    };

    const schedule = () => {
      if (!rafId) rafId = requestAnimationFrame(draw);
    };

    schedule();
    map.on('move zoom viewreset resize zoomend moveend', schedule);
    return () => {
      cancelAnimationFrame(rafId);
      map.off('move zoom viewreset resize zoomend moveend', schedule);
    };
  }, [parsedBogotaAreas, theme, destination]);

  // User GPS blue dot marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (userMarkerRef.current) {
      userMarkerRef.current.remove();
      userMarkerRef.current = null;
    }

    const dotIcon = L.divIcon({
      className: 'nomelavo-user-gps-dot',
      html: `<span style="position:relative;display:flex;align-items:center;justify-content:center;width:28px;height:28px;">
        <span style="position:absolute;inset:2px;border-radius:9999px;background:rgba(14,165,233,0.24);"></span>
        <span style="position:relative;width:14px;height:14px;border-radius:9999px;background:#0284C7;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(2,132,199,0.5);"></span>
      </span>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    userMarkerRef.current = L.marker([center.latitude, center.longitude], {
      icon: dotIcon,
      interactive: false,
      zIndexOffset: 500,
    }).addTo(map);
  }, [center.latitude, center.longitude]);

  // Draw active route polyline & destination pin
  useEffect(() => {
    const map = mapRef.current;
    const group = routeLayerRef.current;
    if (!map || !group) return;
    group.clearLayers();

    if (!destination || !activeRoute || activeRoute.path.length < 2) return;

    const latLngs: L.LatLngExpression[] = activeRoute.path.map((pt) => [pt.lat, pt.lng]);
    const mainColor = activeRoute.rainExposureScore >= 25 ? '#C026D3' : '#7C3AED';

    L.polyline(latLngs, {
      color: '#FFFFFF',
      weight: 9,
      opacity: 0.92,
      lineJoin: 'round',
    }).addTo(group);

    L.polyline(latLngs, {
      color: mainColor,
      weight: 5.5,
      opacity: 1,
      lineJoin: 'round',
    }).addTo(group);

    const destIcon = L.divIcon({
      className: 'nomelavo-dest-pin',
      html: `<svg viewBox="0 0 32 40" width="30" height="38" style="display:block;filter:drop-shadow(0 3px 5px rgba(15,23,42,0.4));">
        <path d="M16 2C8.82 2 3 7.82 3 15c0 9.75 13 23 13 23s13-13.25 13-23C29 7.82 23.18 2 16 2z" fill="#E11D48" stroke="#FFFFFF" stroke-width="2.5"/>
        <circle cx="16" cy="15" r="5" fill="#FFFFFF"/>
      </svg>`,
      iconSize: [30, 38],
      iconAnchor: [15, 38],
    });
    L.marker([destination.lat, destination.lng], {
      icon: destIcon,
      zIndexOffset: 600,
    }).addTo(group);

    const bounds = L.latLngBounds(latLngs);
    map.fitBounds(bounds, { paddingTopLeft: [40, 120], paddingBottomRight: [40, 210] });
  }, [destination, activeRoute]);

  // Radar overlay: Live IDIGER 1399BOG in Bogotá OR RainViewer tiles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (idigerOverlayRef.current) {
      map.removeLayer(idigerOverlayRef.current);
      idigerOverlayRef.current = null;
    }
    if (rainViewerLayerRef.current) {
      map.removeLayer(rainViewerLayerRef.current);
      rainViewerLayerRef.current = null;
    }

    if (!showRadar) return;

    const useIdigerLive = isBogota && radarMode === 'idiger' && radar?.idigerRadar?.available;
    if (
      useIdigerLive &&
      radar?.idigerRadar &&
      radar.idigerRadar.imageUrl.startsWith('/api/v1/radar/idiger/image')
    ) {
      const { north, south, east, west } = radar.idigerRadar.bounds;
      const cacheKey = radar.idigerRadar.observedAt ?? radar.generatedAt;
      const sep = radar.idigerRadar.imageUrl.includes('?') ? '&' : '?';
      const imageUrl = `${radar.idigerRadar.imageUrl}${sep}t=${encodeURIComponent(cacheKey)}`;
      idigerOverlayRef.current = L.imageOverlay(
        imageUrl,
        [
          [south, west],
          [north, east],
        ],
        {
          opacity: radarOpacity,
          interactive: false,
          zIndex: 250,
        }
      ).addTo(map);
      return;
    }

    const activeFrame = frames[frameIndex] ?? frames[frames.length - 1];
    if (activeFrame) {
      rainViewerLayerRef.current = L.tileLayer(activeFrame.tileUrlTemplate, {
        opacity: radarOpacity,
        zIndex: 250,
        maxNativeZoom: 7,
        maxZoom: 18,
      }).addTo(map);
    }
  }, [showRadar, radarMode, isBogota, radar, frames, frameIndex, radarOpacity]);

  // Radar Rain Droplets (shown automatically wherever rain is detected when Radar or Estaciones is ON)
  // + dry station dots when Estaciones layer is active
  useEffect(() => {
    const group = markersGroupRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showStations && !showRadar) return;

    for (const st of stations) {
      const r = st.latestReading;
      const isMaint = st.status === 'maintenance' || r.qualityFlag === 'unavailable';
      const hasRain =
        !isMaint &&
        (Boolean(r.isRainingNow) || (r.accDayMm ?? 0) > 0 || (r.rainfallMmH ?? 0) > 0);
      if (!hasRain && !showStations) continue;

      const icon = createStationLeafletIcon(st);
      const marker = L.marker([st.latitude, st.longitude], {
        icon,
        zIndexOffset: hasRain ? (r.isRainingNow ? 400 : 300) : 120,
      });

      marker.bindTooltip(buildStationTooltipHtml(st), {
        direction: 'top',
        offset: [0, -14],
        opacity: 0.96,
      });

      marker.on('click', () => onSelectStation(st));
      marker.addTo(group);
    }
  }, [stations, showStations, showRadar, onSelectStation]);

  const activeFrame = frames[frameIndex] ?? frames[frames.length - 1] ?? null;

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    if (isBogota) {
      map.setView([4.635, -74.085], 12, { animate: true });
    } else {
      map.setView([center.latitude, center.longitude], 12, { animate: true });
    }
  };

  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-[#f3f3f1] dark:bg-[#1c1c1e]">
      {/* 100% Full-Screen Monochrome Leaflet Map */}
      <div
        ref={mapContainerRef}
        className="w-full h-full"
        aria-label="Mapa en vivo de lluvia y estaciones de No me lavo"
      />

      {/* Crisp 2D Canvas Bogotá Localities & Dotted Boundary Overlay */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none fixed inset-0 w-full h-full z-[420]"
        aria-hidden="true"
      />

      {/* Top-Center Liquid Glass "¿A dónde vas?" Search Bar */}
      <div
        className={`fixed ${
          topOffsetForBanner ? 'top-[102px] sm:top-[52px]' : 'top-[62px] sm:top-3.5'
        } left-3.5 right-3.5 sm:left-1/2 sm:-translate-x-1/2 sm:right-auto sm:w-[320px] md:w-[375px] z-[1100] pointer-events-none pt-safe transition-all`}
      >
        <div className="pointer-events-auto relative">
          <div className="h-11 rounded-full liquid-glass px-3.5 flex items-center gap-2.5">
            <Search className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" />
            <input
              type="text"
              value={destination ? destination.name : searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                if (destination) setDestination(null);
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="¿A dónde vas?"
              aria-label="Buscar destino para calcular ruta evitando la lluvia"
              className="w-full bg-transparent text-[14px] font-medium text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-300/80 focus:outline-none"
            />
            {(searchQuery || destination) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setDestination(null);
                  setSearchOpen(false);
                }}
                aria-label="Limpiar destino"
                className="w-6 h-6 rounded-full liquid-glass-chip flex items-center justify-center text-slate-600 dark:text-slate-200 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {searchOpen && !destination && (
            <div className="mt-2 rounded-[24px] liquid-glass-sheet p-2 max-h-72 overflow-y-auto space-y-0.5">
              {searchingRemote && (
                <div className="flex items-center gap-2 px-3 py-2 text-xs text-slate-500 dark:text-slate-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Buscando lugares...</span>
                </div>
              )}
              {allSuggestions.map((item) => (
                <button
                  key={`${item.name}-${item.lat}-${item.lng}`}
                  type="button"
                  onClick={() => {
                    setDestination(item);
                    setSearchQuery(item.name);
                    setSearchOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl text-left hover:bg-slate-900/6 dark:hover:bg-white/10 transition-colors"
                >
                  <span className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-sky-600 dark:text-sky-300 shrink-0">
                    <MapPin className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                      {item.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-300/80 truncate">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Route Summary Card when a destination is selected */}
      {destination && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[1100] w-[calc(100%-24px)] max-w-[400px] rounded-[28px] liquid-glass-sheet p-4 pb-safe">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Navigation className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                <p className="text-[16px] font-bold text-slate-900 dark:text-white truncate">
                  {routeLoading
                    ? 'Calculando ruta...'
                    : activeRoute && activeRoute.durationMillis > 0
                    ? formatDurationEs(activeRoute.durationMillis)
                    : destination.name}
                </p>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                {activeRoute && activeRoute.distanceMeters > 0
                  ? `${formatDistanceEs(activeRoute.distanceMeters)} · ${destination.name}`
                  : destination.subtitle}
              </p>
              {activeRoute && !routeLoading && (
                <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold">
                  {activeRoute.hasActiveRain ? (
                    <>
                      <CloudRain className="w-3.5 h-3.5 text-sky-500" />
                      <span className="text-sky-700 dark:text-sky-300">
                        Lluvia detectada cerca de la ruta ({activeRoute.rainZoneCount})
                      </span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      <span className="text-emerald-700 dark:text-emerald-300">
                        Ruta seca · Sin lluvia detectada
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setDestination(null);
                setSearchQuery('');
              }}
              className="h-10 px-4 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold shadow-sm transition-colors shrink-0"
            >
              Finalizar
            </button>
          </div>
        </div>
      )}

      {/* Minimal Floating Circular & Capsule Liquid Glass Controls (Right Edge) */}
      <div className="fixed right-3.5 sm:right-4 bottom-[86px] sm:bottom-10 z-[1100] flex flex-col gap-2.5">
        <div className="flex flex-col rounded-full liquid-glass overflow-hidden">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Acercar mapa"
            className="w-11 h-11 flex items-center justify-center text-slate-800 dark:text-slate-100 hover:bg-slate-900/6 dark:hover:bg-white/12 active:scale-90 border-b border-slate-900/10 dark:border-white/12 transition-all"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Alejar mapa"
            className="w-11 h-11 flex items-center justify-center text-slate-800 dark:text-slate-100 hover:bg-slate-900/6 dark:hover:bg-white/12 active:scale-90 transition-all"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleRecenter}
          aria-label={isBogota ? 'Centrar en toda Bogotá' : 'Centrar en mi ubicación'}
          title={isBogota ? 'Ver toda Bogotá' : 'Centrar'}
          className="w-11 h-11 rounded-full liquid-glass liquid-glass-interactive flex items-center justify-center text-slate-800 dark:text-slate-100"
        >
          <Crosshair className="w-4 h-4" />
        </button>
      </div>

      {/* Collapsible SAB Legend Button & Card (Bottom-Left) */}
      {!destination && (
        <div className="fixed left-3.5 sm:left-4 bottom-[86px] sm:bottom-9 z-[1100] flex flex-col items-start gap-2 pb-safe">
          {showLegend && (
            <div className="w-56 rounded-3xl liquid-glass p-3.5 text-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-slate-900 dark:text-white font-display">
                  Lluvia hoy (SAB)
                </p>
                <button
                  type="button"
                  onClick={() => setShowLegend(false)}
                  aria-label="Cerrar leyenda"
                  className="w-7 h-7 flex items-center justify-center rounded-full liquid-glass-chip text-slate-600 dark:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-1.5">
                {SAB_LEGEND_ITEMS.map((item, idx) => (
                  <div key={item.label} className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                    {idx === 0 ? (
                      <span
                        className="w-3 h-3 rounded-full border border-white dark:border-slate-800 shrink-0 shadow-xs"
                        style={{ backgroundColor: '#9CA3AF' }}
                        aria-hidden="true"
                      />
                    ) : (
                      <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                        <path
                          d={DROPLET_LEGEND_PATH}
                          fill={item.color}
                          stroke={item.stroke}
                          strokeWidth="1.6"
                          strokeLinejoin="round"
                        />
                        <ellipse
                          cx="9.4"
                          cy="14.2"
                          rx="1.6"
                          ry="2.6"
                          fill="#FFFFFF"
                          opacity="0.48"
                          transform="rotate(-20 9.4 14.2)"
                        />
                      </svg>
                    )}
                    <span className="text-[11px] leading-tight">{item.label}</span>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-900/10 dark:border-white/12 space-y-1">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Radar IDIGER (dBZ)
                </p>
                <div
                  className="h-2 rounded-full"
                  style={{
                    background:
                      'linear-gradient(90deg, #38bdf8 0%, #22c55e 35%, #facc15 65%, #f97316 82%, #dc2626 100%)',
                  }}
                />
                <div className="flex justify-between text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>Débil</span>
                  <span>Moderada</span>
                  <span>Fuerte</span>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowLegend((v) => !v)}
            aria-expanded={showLegend}
            aria-label="Ver escala de colores de lluvia"
            className="h-10 px-4 rounded-full liquid-glass liquid-glass-interactive inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <Info className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" />
            <span>Escala</span>
          </button>
        </div>
      )}

      {/* Liquid Glass "Capas del mapa" Floating Card (toggled via Dock -> Radar) */}
      {radarBarOpen && !destination && (
        <div className="fixed bottom-[86px] sm:bottom-[92px] left-1/2 -translate-x-1/2 z-[1100] w-[calc(100%-24px)] max-w-[390px] rounded-[28px] liquid-glass-sheet p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-bold text-slate-900 dark:text-white font-display tracking-tight">
              Capas del mapa
            </h3>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onRefreshRadar}
                aria-label="Actualizar radar"
                className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-700 dark:text-slate-200"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onCloseRadarBar}
                aria-label="Cerrar capas del mapa"
                className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-700 dark:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setShowRadar((v) => !v)}
              aria-pressed={showRadar}
              className={`relative flex items-center gap-2.5 p-2.5 rounded-[18px] text-left ${
                showRadar ? 'liquid-glass-tile-active' : 'liquid-glass-tile'
              }`}
            >
              <span
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  showRadar
                    ? 'liquid-glass-blue text-white'
                    : 'bg-white/85 dark:bg-white/12 text-slate-700 dark:text-slate-200 shadow-xs'
                }`}
              >
                <Radar className="w-4 h-4" />
              </span>
              <div className="min-w-0 pr-3">
                <p
                  className={`text-xs font-bold leading-tight truncate ${
                    showRadar ? 'text-[#007AFF] dark:text-[#60B8FF]' : 'text-slate-900 dark:text-white'
                  }`}
                >
                  Radar
                </p>
                <p className="text-[10px] text-slate-600 dark:text-slate-300/80 truncate mt-0.5">
                  {radarMode === 'idiger' && isBogota ? 'IDIGER en vivo' : 'RainViewer'}
                </p>
              </div>
              {showRadar && (
                <Check className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#60B8FF] absolute top-2.5 right-2.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowStations((v) => !v)}
              aria-pressed={showStations}
              className={`relative flex items-center gap-2.5 p-2.5 rounded-[18px] text-left ${
                showStations ? 'liquid-glass-tile-active' : 'liquid-glass-tile'
              }`}
            >
              <span
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  showStations
                    ? 'liquid-glass-blue text-white'
                    : 'bg-white/85 dark:bg-white/12 text-slate-700 dark:text-slate-200 shadow-xs'
                }`}
              >
                <Droplets className="w-4 h-4" />
              </span>
              <div className="min-w-0 pr-3">
                <p
                  className={`text-xs font-bold leading-tight truncate ${
                    showStations ? 'text-[#007AFF] dark:text-[#60B8FF]' : 'text-slate-900 dark:text-white'
                  }`}
                >
                  Estaciones
                </p>
                <p className="text-[10px] text-slate-600 dark:text-slate-300/80 truncate mt-0.5">
                  Gotas por estación
                </p>
              </div>
              {showStations && (
                <Check className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#60B8FF] absolute top-2.5 right-2.5" />
              )}
            </button>
          </div>

          {isBogota && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-full liquid-glass-chip text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setRadarMode('idiger');
                  setIsPlaying(false);
                  setShowRadar(true);
                }}
                className={`py-1.5 rounded-full transition-all ${
                  radarMode === 'idiger'
                    ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                IDIGER en vivo
              </button>
              <button
                type="button"
                onClick={() => {
                  setRadarMode('rainviewer');
                  setShowRadar(true);
                }}
                className={`py-1.5 rounded-full transition-all ${
                  radarMode === 'rainviewer'
                    ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Animar radar
              </button>
            </div>
          )}

          <label className="flex items-center gap-3">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
              Opacidad del radar
            </span>
            <input
              type="range"
              min={0.25}
              max={0.95}
              step={0.05}
              value={radarOpacity}
              onChange={(e) => setRadarOpacity(Number(e.target.value))}
              className="flex-1 h-1.5 accent-[#007AFF] dark:accent-[#38A8FF] cursor-pointer"
            />
          </label>

          {radarMode === 'rainviewer' && frames.length > 0 && (
            <div className="flex items-center gap-2.5 pt-2 border-t border-slate-900/10 dark:border-white/12">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Pausar animación' : 'Reproducir animación'}
                className="w-9 h-9 rounded-full liquid-glass-blue text-white flex items-center justify-center shrink-0"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={Math.max(0, frames.length - 1)}
                value={frameIndex}
                onChange={(e) => {
                  setIsPlaying(false);
                  setFrameIndex(Number(e.target.value));
                }}
                aria-label="Línea de tiempo del radar"
                className="flex-1 accent-[#007AFF] dark:accent-[#38A8FF]"
              />
              <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                {activeFrame
                  ? new Date(activeFrame.time * 1000).toLocaleTimeString('es-CO', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '--:--'}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
