import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Bike,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Compass,
  Crosshair,
  Droplets,
  Footprints,
  Info,
  List,
  Maximize2,
  Minus,
  Navigation,
  Plus,
  Radar,
  RefreshCw,
  ShieldCheck,
  TrafficCone,
  X,
} from 'lucide-react';
import type { FavoriteLocation, RadarProductsResponse, WeatherStation } from '../types/weather';
import { classifySabDailyAccumulation } from '../utils/weatherLogic';
import {
  computeBearingDeg,
  computeRelativeArrowRotation,
  computeRemainingTripMetrics,
  findCurrentStepIndexForGps,
  findNearestPointIndex,
  formatArrivalTimeEs,
  formatDistanceEs,
  formatDurationEs,
  offsetCenterAhead,
  shouldRecalculateRouteOrigin,
  type LatLngPoint,
} from '../utils/routeWeatherLogic';
import {
  getMapDetailLevel,
  getReferenceMapBackgroundColor,
  getReferenceMapStyles,
  getReferenceMapTypeId,
} from '../utils/cleanMapStyles';
import {
  createViewportTransform,
  drawBogotaLocalitiesCanvas,
  parseBogotaLocalitiesGeoJson,
  projectBogotaAreas,
  type ParsedBogotaAreas,
} from '../utils/bogotaCanvasOverlay';
import {
  DestinationSearchBar,
  type RouteDestination,
} from './DestinationSearchBar';
import { LiveSpeedometer } from './LiveSpeedometer';
import { MapPinOverlay } from './MapPinOverlay';
import { TurnManeuverIcon } from './TurnManeuverIcon';
import {
  WazeRouteController,
  type ComputedNavRoute,
  type NavTravelMode,
} from './WazeRouteController';

type CameraMode = 'follow' | 'overview' | 'free';

export interface LiveGpsFix {
  lat: number;
  lng: number;
  heading: number | null;
  accuracyM: number | null;
  speedKmh: number;
  timestampMs: number;
}

interface WazeGoogleMapProps {
  apiKey: string;
  center: {
    latitude: number;
    longitude: number;
    locality: string;
    city: string;
    isGps?: boolean;
  };
  liveGps: LiveGpsFix | null;
  gpsStatus: 'locating' | 'active' | 'denied' | 'manual';
  onRequestGps: () => void;
  stations: WeatherStation[];
  radar: RadarProductsResponse | null;
  bogotaGeoJson: unknown | null;
  favorites: FavoriteLocation[];
  theme: 'light' | 'dark';
  radarBarOpen: boolean;
  onCloseRadarBar: () => void;
  onRefreshRadar: () => void;
  onSelectStation: (station: WeatherStation) => void;
  onRouteActiveChange: (active: boolean) => void;
  onNavigatingChange?: (navigating: boolean) => void;
}

const SAB_LEGEND_ITEMS = [
  { label: 'Sin lluvias (0.0)', color: '#9CA3AF', stroke: '#374151' },
  { label: 'Bajos (0–10 mm)', color: '#22D3EE', stroke: '#0E7490' },
  { label: 'Moderados (10.1–30 mm)', color: '#84CC16', stroke: '#3F6212' },
  { label: 'Altos (30.1–50 mm)', color: '#F97316', stroke: '#9A3412' },
  { label: 'Muy altos (>50.1 mm)', color: '#9333EA', stroke: '#581C87' },
];

const TRAVEL_MODES: Array<{
  id: NavTravelMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'DRIVING', label: 'Carro', icon: Car },
  { id: 'TWO_WHEELER', label: 'Moto', icon: Navigation },
  { id: 'BICYCLING', label: 'Bici', icon: Bike },
  { id: 'WALKING', label: 'A pie', icon: Footprints },
];

const DROPLET_SVG_PATH =
  'M12 2.5C12 2.5 4.75 10.7 4.75 15.25a7.25 7.25 0 0 0 14.5 0C19.25 10.7 12 2.5 12 2.5Z';

function getDropletPixelSize(tier: string): number {
  switch (tier) {
    case 'very_high':
      return 30;
    case 'high':
      return 27;
    case 'moderate':
      return 24;
    default:
      return 21;
  }
}

/**
 * Crisp 2D Canvas Google Maps OverlayView rendering Bogotá's hairline internal locality
 * borders, dotted outer urban boundary (excluding Sumapaz), and collision-checked labels.
 */
const BogotaLocalitiesCanvasOverlay: React.FC<{
  areas: ParsedBogotaAreas | null;
  theme: 'light' | 'dark';
  showLabels: boolean;
}> = ({ areas, theme, showLabels }) => {
  const map = useMap();
  const propsRef = useRef({ areas, theme, showLabels });
  propsRef.current = { areas, theme, showLabels };
  const redrawRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!map) return;
    const activeMap = map;

    const OVERSCAN_RATIO = 0.5;

    class LocalitiesOverlay extends google.maps.OverlayView {
      canvas: HTMLCanvasElement;
      frameId = 0;
      listeners: google.maps.MapsEventListener[] = [];
      covered: { x0: number; y0: number; x1: number; y1: number; zoom: number } | null = null;

      constructor() {
        super();
        this.canvas = document.createElement('canvas');
      }

      onAdd() {
        const s = this.canvas.style;
        s.position = 'absolute';
        s.pointerEvents = 'none';
        s.willChange = 'transform';
        this.getPanes()?.overlayLayer.appendChild(this.canvas);
        this.listeners.push(activeMap.addListener('idle', () => this.schedule(true)));
      }

      onRemove() {
        cancelAnimationFrame(this.frameId);
        this.listeners.forEach((l) => l.remove());
        this.listeners = [];
        this.canvas.remove();
      }

      draw() {
        this.schedule(false);
      }

      schedule(force: boolean) {
        if (force) this.covered = null;
        if (!this.frameId) {
          this.frameId = requestAnimationFrame(() => {
            this.frameId = 0;
            this.renderIfNeeded();
          });
        }
      }

      renderIfNeeded() {
        const projection = this.getProjection();
        const bounds = activeMap.getBounds();
        if (!projection || !bounds) return;

        const zoom = activeMap.getZoom() ?? 12;
        const ne = projection.fromLatLngToDivPixel(bounds.getNorthEast());
        const sw = projection.fromLatLngToDivPixel(bounds.getSouthWest());
        if (!ne || !sw) return;

        const view = { x0: sw.x, y0: ne.y, x1: ne.x, y1: sw.y };
        const cov = this.covered;
        if (
          cov &&
          cov.zoom === zoom &&
          view.x0 >= cov.x0 &&
          view.y0 >= cov.y0 &&
          view.x1 <= cov.x1 &&
          view.y1 <= cov.y1
        ) {
          return;
        }

        const vw = view.x1 - view.x0;
        const vh = view.y1 - view.y0;
        const padX = Math.round(vw * OVERSCAN_RATIO);
        const padY = Math.round(vh * OVERSCAN_RATIO);
        const cw = Math.round(vw + padX * 2);
        const ch = Math.round(vh + padY * 2);
        const left = view.x0 - padX;
        const top = view.y0 - padY;
        const dpr = Math.min(2, window.devicePixelRatio || 1);

        const targetW = Math.round(cw * dpr);
        const targetH = Math.round(ch * dpr);
        if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
          this.canvas.width = targetW;
          this.canvas.height = targetH;
          this.canvas.style.width = `${cw}px`;
          this.canvas.style.height = `${ch}px`;
        }
        this.canvas.style.left = `${left}px`;
        this.canvas.style.top = `${top}px`;

        const ctx = this.canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const cur = propsRef.current;
        const mapCenter = activeMap.getCenter();
        const centerPx = mapCenter ? projection.fromLatLngToDivPixel(mapCenter) : null;
        if (!mapCenter || !centerPx) return;

        const transform = createViewportTransform(
          mapCenter.lat(),
          mapCenter.lng(),
          { x: centerPx.x - left, y: centerPx.y - top },
          zoom
        );

        drawBogotaLocalitiesCanvas(
          ctx,
          cw,
          ch,
          transform,
          cur.areas ? projectBogotaAreas(cur.areas) : null,
          { theme: cur.theme, zoom, showLabels: cur.showLabels }
        );
        this.covered = { x0: left, y0: top, x1: left + cw, y1: top + ch, zoom };
      }
    }

    const overlay = new LocalitiesOverlay();
    overlay.setMap(activeMap);
    redrawRef.current = () => overlay.schedule(true);

    return () => {
      overlay.setMap(null);
      redrawRef.current = () => {};
    };
  }, [map]);

  useEffect(() => {
    redrawRef.current();
  }, [areas, theme, showLabels]);

  return null;
};

/**
 * Imperative Google Maps layers & Waze-style follow-me camera controller:
 * Zoom-adaptive reference monochrome styles, TrafficLayer, live IDIGER 1399BOG Weather Radar
 * GroundOverlay, close-up driver follow camera, and overview fitBounds toggle.
 */
const MapOverlaysAndCamera: React.FC<{
  center: { latitude: number; longitude: number; city: string; isGps?: boolean };
  driverPosition: LatLngPoint;
  headingDeg: number;
  activeRoute: ComputedNavRoute | null;
  isNavigating: boolean;
  cameraMode: CameraMode;
  onUserDragMap: () => void;
  onMapHeadingChange: (heading: number) => void;
  radar: RadarProductsResponse | null;
  bogotaGeoJson: unknown | null;
  showTraffic: boolean;
  showRadar: boolean;
  radarOpacity: number;
  theme: 'light' | 'dark';
  recenterNonce: number;
  zoomDelta: { seq: number; delta: number };
}> = ({
  center,
  driverPosition,
  headingDeg,
  activeRoute,
  isNavigating,
  cameraMode,
  onUserDragMap,
  onMapHeadingChange,
  radar,
  bogotaGeoJson,
  showTraffic,
  showRadar,
  radarOpacity,
  theme,
  recenterNonce,
  zoomDelta,
}) => {
  const map = useMap();
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);
  const groundOverlayRef = useRef<google.maps.GroundOverlay | null>(null);
  const dataLoadedRef = useRef(false);
  const lastCityKeyRef = useRef('');

  const [renderingTypeKey, setRenderingTypeKey] = useState<string>('UNINITIALIZED');

  // Pause auto-follow cleanly if the user drags the map manually & sync actual map heading/rendering type
  useEffect(() => {
    if (!map) return;
    const syncType = () => {
      const rt = map.getRenderingType?.();
      if (rt) setRenderingTypeKey(String(rt));
    };
    syncType();
    const dragListener = map.addListener('dragstart', () => {
      onUserDragMap();
    });
    const headingListener = map.addListener('heading_changed', () => {
      onMapHeadingChange(map.getHeading() ?? 0);
    });
    const rtListener = map.addListener('renderingtype_changed', syncType);
    return () => {
      dragListener.remove();
      headingListener.remove();
      rtListener.remove();
    };
  }, [map, onUserDragMap, onMapHeadingChange]);

  // Apply zoom-adaptive reference monochrome styles & terrain/roadmap mapTypeId reactively
  useEffect(() => {
    if (!map) return;
    let lastKey = '';
    const forceRoadmap = Boolean(activeRoute);
    const applyStyle = () => {
      const z = map.getZoom() ?? 12;
      const mapTypeId = getReferenceMapTypeId(theme, z, forceRoadmap);
      const nextKey = `${theme}:${getMapDetailLevel(z)}:${mapTypeId}`;
      if (nextKey === lastKey) return;
      lastKey = nextKey;
      map.setOptions({
        mapTypeId,
        styles: getReferenceMapStyles(theme, z),
        backgroundColor: getReferenceMapBackgroundColor(theme),
      });
    };
    applyStyle();
    const zoomListener = map.addListener('zoom_changed', applyStyle);
    return () => {
      zoomListener.remove();
    };
  }, [map, theme, activeRoute]);

  // Live Google Traffic Layer
  useEffect(() => {
    if (!map) return;
    if (!trafficLayerRef.current) {
      trafficLayerRef.current = new google.maps.TrafficLayer();
    }
    trafficLayerRef.current.setMap(showTraffic ? map : null);
    return () => {
      trafficLayerRef.current?.setMap(null);
    };
  }, [map, showTraffic]);

  // Keep map.data unused (urban Bogotá localities & dotted outline render via crisp BogotaLocalitiesCanvasOverlay)
  useEffect(() => {
    if (!map || !dataLoadedRef.current) return;
    map.data.setStyle({ visible: false });
    void bogotaGeoJson;
  }, [map, bogotaGeoJson, theme, activeRoute]);

  // Live IDIGER 1399BOG Radar Reflectivity GroundOverlay
  useEffect(() => {
    if (groundOverlayRef.current) {
      groundOverlayRef.current.setMap(null);
      groundOverlayRef.current = null;
    }
    if (!map || !showRadar || !radar?.idigerRadar?.available) return;

    const { north, south, east, west } = radar.idigerRadar.bounds;
    const cacheKey = radar.idigerRadar.observedAt ?? radar.generatedAt;
    const imageUrl = `${radar.idigerRadar.imageUrl}?t=${encodeURIComponent(cacheKey)}`;

    const overlay = new google.maps.GroundOverlay(
      imageUrl,
      { north, south, east, west },
      { opacity: radarOpacity, clickable: false }
    );
    overlay.setMap(map);
    groundOverlayRef.current = overlay;

    return () => {
      overlay.setMap(null);
    };
  }, [map, showRadar, radar, radarOpacity]);

  // Waze Lower-Third Centered Follow Camera:
  // - On Vector maps (WebGL): true 3D tilted heading-up view (tilt 55°, heading = route bearing) looking ahead along route
  // - On Raster fallback maps: clean north-up close-up offset purely north so the chevron stays dead-center horizontally right above the street pill
  useEffect(() => {
    if (!map || !activeRoute) return;
    const isVector = map.getRenderingType?.() === google.maps.RenderingType.VECTOR;

    if (cameraMode === 'follow') {
      if (isNavigating) {
        if (isVector) {
          const lookAheadCenter = offsetCenterAhead(driverPosition, headingDeg, 78);
          map.moveCamera({
            center: lookAheadCenter,
            zoom: 18.2,
            tilt: 55,
            heading: headingDeg,
          });
          onMapHeadingChange(map.getHeading() ?? headingDeg);
        } else {
          // Raster map stays north-up (heading=0): offset center purely north (~100m at zoom 18)
          // so the navigation chevron sits dead-center horizontally directly above the street pill
          const centeredAbovePill = offsetCenterAhead(driverPosition, 0, 100);
          map.moveCamera({
            center: centeredAbovePill,
            zoom: 18,
          });
          onMapHeadingChange(0);
        }
      } else {
        // Route preview: center user cleanly in the upper half above the bottom route preview card
        const previewCenter = offsetCenterAhead(driverPosition, 180, 95);
        if (isVector) {
          map.moveCamera({
            center: previewCenter,
            zoom: 16.5,
            tilt: 0,
            heading: 0,
          });
        } else {
          map.moveCamera({
            center: previewCenter,
            zoom: 16.5,
          });
        }
        onMapHeadingChange(0);
      }
      return;
    }

    if (cameraMode === 'overview') {
      if (isVector) {
        map.moveCamera({ tilt: 0, heading: 0 });
      }
      onMapHeadingChange(0);
      // Frame the entire route only when user explicitly taps "Ver toda la ruta"
      if (activeRoute.path.length > 1) {
        const bounds = new google.maps.LatLngBounds();
        activeRoute.path.forEach((pt) => bounds.extend(pt));
        map.fitBounds(bounds, { top: 135, bottom: 265, left: 36, right: 36 });
      } else if (activeRoute.viewport) {
        map.fitBounds(activeRoute.viewport);
      }
    }
  }, [
    map,
    activeRoute?.id,
    cameraMode,
    isNavigating,
    driverPosition.lat,
    driverPosition.lng,
    headingDeg,
    recenterNonce,
    renderingTypeKey,
    onMapHeadingChange,
  ]);

  // Reset tilt & heading back to flat north-up whenever route is cleared
  useEffect(() => {
    if (!map || activeRoute) return;
    if (map.getRenderingType?.() === google.maps.RenderingType.VECTOR) {
      map.moveCamera({ tilt: 0, heading: 0 });
    }
    onMapHeadingChange(0);
  }, [map, activeRoute, onMapHeadingChange]);

  // Recenter cleanly when GPS locks or city/location changes and no route is active
  useEffect(() => {
    if (!map || activeRoute) return;
    const key = `${center.isGps ? 'gps' : 'manual'}:${center.city}:${center.latitude.toFixed(3)}:${center.longitude.toFixed(3)}`;
    if (lastCityKeyRef.current === key) return;
    lastCityKeyRef.current = key;
    if (center.isGps) {
      map.panTo({ lat: center.latitude, lng: center.longitude });
      map.setZoom(14);
      return;
    }
    const isBogota = center.city.toLowerCase().includes('bogot');
    const target = isBogota
      ? { lat: 4.635, lng: -74.085 }
      : { lat: center.latitude, lng: center.longitude };
    map.panTo(target);
    map.setZoom(12);
  }, [map, center.latitude, center.longitude, center.city, center.isGps, activeRoute]);

  // Manual recenter button when no route is active
  useEffect(() => {
    if (!map || recenterNonce === 0 || activeRoute) return;
    map.panTo(driverPosition);
    map.setZoom(15);
  }, [map, recenterNonce, activeRoute, driverPosition.lat, driverPosition.lng]);

  // Manual zoom buttons
  useEffect(() => {
    if (!map || zoomDelta.seq === 0) return;
    const currentZoom = map.getZoom() ?? 12;
    map.setZoom(Math.max(5, Math.min(20, currentZoom + zoomDelta.delta)));
  }, [map, zoomDelta]);

  return null;
};

export const WazeGoogleMap: React.FC<WazeGoogleMapProps> = ({
  apiKey,
  center,
  liveGps,
  gpsStatus,
  onRequestGps,
  stations,
  radar,
  bogotaGeoJson,
  favorites,
  theme,
  radarBarOpen,
  onCloseRadarBar,
  onRefreshRadar,
  onSelectStation,
  onRouteActiveChange,
  onNavigatingChange,
}) => {
  const [showTraffic, setShowTraffic] = useState(false);
  const [showRadar, setShowRadar] = useState(true);
  const [showStations, setShowStations] = useState(true);
  const [radarOpacity, setRadarOpacity] = useState(0.68);
  const [showLegend, setShowLegend] = useState(false);

  const [destination, setDestination] = useState<RouteDestination | null>(null);
  const [travelMode, setTravelMode] = useState<NavTravelMode>('DRIVING');
  const [avoidRain, setAvoidRain] = useState(true);
  const [routes, setRoutes] = useState<ComputedNavRoute[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [showStepsList, setShowStepsList] = useState(false);
  const manualStepPreviewRef = useRef(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('follow');
  const [mapHeadingDeg, setMapHeadingDeg] = useState(0);

  const [recenterNonce, setRecenterNonce] = useState(0);
  const [zoomDelta, setZoomDelta] = useState({ seq: 0, delta: 0 });
  const [trafficRefreshNonce, setTrafficRefreshNonce] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Keep arrival clock ("Llegas 8:28 p. m.") and stale speed decay current
  useEffect(() => {
    if (!destination) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), isNavigating ? 5_000 : 30_000);
    return () => window.clearInterval(id);
  }, [destination, isNavigating]);

  // Live speed in km/h (decays smoothly to 0 km/h if stationary > 12s with no fresh movement)
  const displayedSpeedKmh = useMemo(() => {
    if (gpsStatus !== 'active' || !liveGps) return 0;
    if (nowMs - liveGps.timestampMs > 12_000) return 0;
    return liveGps.speedKmh;
  }, [gpsStatus, liveGps, nowMs]);

  // Always prefer the real mobile device GPS position when available (unless user manually picked another city)
  const currentUserPoint: LatLngPoint = useMemo(() => {
    if (gpsStatus === 'active' && liveGps) {
      return { lat: liveGps.lat, lng: liveGps.lng };
    }
    return { lat: center.latitude, lng: center.longitude };
  }, [gpsStatus, liveGps?.lat, liveGps?.lng, center.latitude, center.longitude]);

  // Debounced/thresholded route origin so real GPS fixes immediately start routes from the user's location
  // without re-calling Google Routes API on tiny 5-meter GPS jitter.
  const [routeOrigin, setRouteOrigin] = useState<LatLngPoint>(currentUserPoint);

  useEffect(() => {
    if (shouldRecalculateRouteOrigin(routeOrigin, currentUserPoint, 100)) {
      setRouteOrigin(currentUserPoint);
    }
  }, [currentUserPoint.lat, currentUserPoint.lng]);

  const activeRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null,
    [routes, selectedRouteId]
  );

  useEffect(() => {
    onRouteActiveChange(Boolean(destination));
  }, [destination, onRouteActiveChange]);

  useEffect(() => {
    onNavigatingChange?.(isNavigating);
  }, [isNavigating, onNavigatingChange]);

  // Determine the exact live driver position & compass heading along the route
  const { driverPosition, headingDeg } = useMemo(() => {
    const livePos = gpsStatus === 'active' && liveGps ? { lat: liveGps.lat, lng: liveGps.lng } : null;
    const liveHeading = gpsStatus === 'active' && liveGps ? liveGps.heading : null;

    // 1. Active turn-by-turn step preview when user explicitly steps forward/back
    if (isNavigating && activeStepIdx > 0 && activeRoute?.steps[activeStepIdx]?.startLocation) {
      const stepPos = activeRoute.steps[activeStepIdx].startLocation!;
      const nextStepPos =
        activeRoute.steps[activeStepIdx + 1]?.startLocation ??
        activeRoute.path[activeRoute.path.length - 1] ??
        stepPos;
      const brng =
        nextStepPos.lat !== stepPos.lat || nextStepPos.lng !== stepPos.lng
          ? computeBearingDeg(stepPos, nextStepPos)
          : 0;
      return { driverPosition: stepPos, headingDeg: brng };
    }

    // 2. Real-time mobile GPS position ALWAYS takes priority for the user's puck
    if (livePos) {
      let heading = liveHeading ?? 0;
      if (activeRoute && activeRoute.path.length > 1) {
        const nearestIdx = findNearestPointIndex(livePos, activeRoute.path);
        const anchorPt = activeRoute.path[nearestIdx];
        const lookAhead =
          activeRoute.path[Math.min(nearestIdx + 3, activeRoute.path.length - 1)] ?? anchorPt;
        if (lookAhead && (lookAhead.lat !== anchorPt.lat || lookAhead.lng !== anchorPt.lng)) {
          heading = liveHeading ?? computeBearingDeg(anchorPt, lookAhead);
        }
      }
      return { driverPosition: livePos, headingDeg: heading };
    }

    // 3. Starting corridor position oriented along the first stretch of the computed route
    if (activeRoute && activeRoute.path.length > 1) {
      const startPt = activeRoute.path[0];
      const lookAheadPt = activeRoute.path[Math.min(3, activeRoute.path.length - 1)];
      return {
        driverPosition: startPt,
        headingDeg: computeBearingDeg(startPt, lookAheadPt),
      };
    }

    return { driverPosition: currentUserPoint, headingDeg: 0 };
  }, [isNavigating, gpsStatus, liveGps, activeRoute, activeStepIdx, currentUserPoint]);

  const handleRoutesComputed = useCallback(
    (computed: ComputedNavRoute[], bestId: string | null, isBackgroundRefresh = false) => {
      setRoutes(computed);
      setSelectedRouteId(bestId);
      setNowMs(Date.now());
      if (!isBackgroundRefresh) {
        setActiveStepIdx(0);
        // Immediately center close-up on the user's position along the route (Waze-style)
        if (computed.length > 0) {
          setCameraMode('follow');
          setRecenterNonce((n) => n + 1);
        }
      }
    },
    []
  );

  const handleUserDragMap = useCallback(() => {
    setCameraMode((prev) => (prev === 'follow' ? 'free' : prev));
  }, []);

  const handleClearRoute = () => {
    setDestination(null);
    setRoutes([]);
    setSelectedRouteId(null);
    setRouteError(null);
    setIsNavigating(false);
    setShowStepsList(false);
    setActiveStepIdx(0);
    manualStepPreviewRef.current = false;
    setCameraMode('follow');
  };

  // Automatically advance the current street & upcoming turn based on live mobile GPS while driving
  useEffect(() => {
    if (
      !isNavigating ||
      manualStepPreviewRef.current ||
      gpsStatus !== 'active' ||
      !liveGps ||
      !activeRoute ||
      activeRoute.steps.length === 0
    ) {
      return;
    }
    const matchedIdx = findCurrentStepIndexForGps(
      { lat: liveGps.lat, lng: liveGps.lng },
      activeRoute.steps
    );
    setActiveStepIdx((prev) => (matchedIdx > prev ? matchedIdx : prev));
  }, [isNavigating, gpsStatus, liveGps?.lat, liveGps?.lng, activeRoute?.id]);

  const activeStep = activeRoute?.steps[activeStepIdx] ?? null;
  const nextStep = activeRoute?.steps[activeStepIdx + 1] ?? null;
  const currentRoadLabel =
    activeStep?.currentRoad || activeRoute?.description || center.locality;

  const navMetrics = useMemo(() => {
    if (!activeRoute) return null;
    return computeRemainingTripMetrics(
      activeRoute.durationMillis,
      activeRoute.distanceMeters,
      activeRoute.steps,
      isNavigating ? activeStepIdx : 0
    );
  }, [activeRoute, isNavigating, activeStepIdx]);

  const activeMapStyles = useMemo(
    () => getReferenceMapStyles(theme, 12),
    [theme]
  );

  const parsedBogotaAreas = useMemo(
    () => parseBogotaLocalitiesGeoJson(bogotaGeoJson),
    [bogotaGeoJson]
  );

  return (
    <APIProvider
      apiKey={apiKey}
      language="es"
      region="CO"
      libraries={['places', 'routes']}
    >
      <div className="fixed inset-0 z-0 overflow-hidden bg-[#f3f3f1] dark:bg-[#0a0c10]">
        {/* Full-Screen Zoom-Adaptive Reference Monochrome Google Map */}
        <GoogleMap
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          mapTypeId={getReferenceMapTypeId(theme, 12, Boolean(activeRoute))}
          styles={activeMapStyles}
          backgroundColor={getReferenceMapBackgroundColor(theme)}
          defaultCenter={{ lat: 4.635, lng: -74.085 }}
          defaultZoom={12}
          gestureHandling="greedy"
          disableDefaultUI={true}
          clickableIcons={false}
          className="w-full h-full"
        >
          <BogotaLocalitiesCanvasOverlay
            areas={parsedBogotaAreas}
            theme={theme}
            showLabels={!activeRoute}
          />
          <MapOverlaysAndCamera
            center={{
              latitude: center.latitude,
              longitude: center.longitude,
              city: center.city,
              isGps: center.isGps,
            }}
            driverPosition={driverPosition}
            headingDeg={headingDeg}
            activeRoute={activeRoute}
            isNavigating={isNavigating}
            cameraMode={cameraMode}
            onUserDragMap={handleUserDragMap}
            onMapHeadingChange={setMapHeadingDeg}
            radar={radar}
            bogotaGeoJson={bogotaGeoJson}
            showTraffic={showTraffic}
            showRadar={showRadar}
            radarOpacity={radarOpacity}
            theme={theme}
            recenterNonce={recenterNonce}
            zoomDelta={zoomDelta}
          />

          {/* Live Traffic-Aware & Rain-Avoiding Route Engine using Real Mobile GPS Origin */}
          <WazeRouteController
            origin={routeOrigin}
            destination={destination ? { lat: destination.lat, lng: destination.lng } : null}
            travelMode={travelMode}
            avoidRain={avoidRain}
            showTraffic={showTraffic}
            stations={stations}
            selectedRouteId={selectedRouteId}
            trafficRefreshNonce={trafficRefreshNonce}
            onRoutesComputed={handleRoutesComputed}
            onRouteLoading={setRouteLoading}
            onRouteError={setRouteError}
            onSelectRoute={setSelectedRouteId}
          />

          {/* Driver Position Marker: Waze 3D Navigation Chevron or Clean Blue GPS Dot */}
          <MapPinOverlay
            position={driverPosition}
            title={gpsStatus === 'active' ? 'Tu ubicación GPS en vivo' : `Tu posición · ${center.locality}`}
            zIndex={50}
          >
            {activeRoute ? (
              <div className="relative flex items-center justify-center w-16 h-16">
                {/* Soft Waze-style circular guidance halo */}
                <div className="absolute inset-1 rounded-full bg-slate-900/12 dark:bg-sky-400/20 border border-white/50 shadow-inner" />
                <div
                  style={{
                    transform: `rotate(${Math.round(
                      computeRelativeArrowRotation(headingDeg, mapHeadingDeg)
                    )}deg)`,
                  }}
                  className="relative flex items-center justify-center transition-transform duration-300"
                >
                  <svg
                    viewBox="0 0 48 48"
                    className="w-11 h-11 drop-shadow-[0_6px_10px_rgba(15,23,42,0.42)]"
                    aria-hidden="true"
                  >
                    {/* 3D bottom lip */}
                    <path
                      d="M24 8 L40 37.5 Q40.8 39.2 39 39.8 L24 34.8 L9 39.8 Q7.2 39.2 8 37.5 Z"
                      fill="#0E7490"
                    />
                    {/* Crisp Waze cyan navigation chevron with thick white rim */}
                    <path
                      d="M24 5.5 L39.5 34.5 Q40.3 36.2 38.5 36.8 L24 32 L9.5 36.8 Q7.7 36.2 8.5 34.5 Z"
                      fill="#06B6D4"
                      stroke="#FFFFFF"
                      strokeWidth="3"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </div>
            ) : (
              <div className="relative flex items-center justify-center w-9 h-9">
                <div
                  className={`absolute inset-0 rounded-full ${
                    gpsStatus === 'active'
                      ? 'bg-[#1A73E8]/30 animate-ping'
                      : 'bg-[#1A73E8]/28'
                  }`}
                />
                <div className="relative w-4 h-4 rounded-full bg-[#1A73E8] border-[2.5px] border-white shadow-[0_2px_8px_rgba(26,115,232,0.55)]" />
              </div>
            )}
          </MapPinOverlay>

          {/* Unmistakable Destination Marker ("a dónde va a ir") */}
          {destination && (
            <MapPinOverlay
              position={{ lat: destination.lat, lng: destination.lng }}
              title={`Destino: ${destination.name}`}
              zIndex={48}
            >
              <div className="flex flex-col items-center -translate-y-4">
                <div className="px-3 py-1 rounded-full liquid-glass-blue text-white text-[11px] font-bold max-w-[175px] truncate mb-1">
                  {destination.name}
                </div>
                <svg viewBox="0 0 32 40" className="w-8 h-10 drop-shadow-md" aria-hidden="true">
                  <path
                    d="M16 2C8.82 2 3 7.82 3 15c0 9.75 13 23 13 23s13-13.25 13-23C29 7.82 23.18 2 16 2z"
                    fill="#E11D48"
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                  />
                  <circle cx="16" cy="15" r="5" fill="#FFFFFF" />
                </svg>
              </div>
            </MapPinOverlay>
          )}

          {/* Live Radar & Weather Station Pins: pure standalone water droplets wherever rain is detected (zero circle badge), subtle dots for dry stations when Estaciones layer is active */}
          {(showStations || showRadar) &&
            !isNavigating &&
            stations.map((st) => {
              const r = st.latestReading;
              const isMaint = st.status === 'maintenance' || r.qualityFlag === 'unavailable';
              const sab = classifySabDailyAccumulation(r.accDayMm ?? r.acc24hMm);
              const hasRain =
                !isMaint &&
                (Boolean(r.isRainingNow) || (r.accDayMm ?? 0) > 0 || (r.rainfallMmH ?? 0) > 0);
              if (!hasRain && !showStations) return null;

              const isRainingNow = Boolean(r.isRainingNow);
              const dropletFill =
                sab.tier === 'low' ? '#38BDF8' : sab.tier === 'none' ? '#38BDF8' : sab.color;
              const size = getDropletPixelSize(sab.tier);

              return (
                <MapPinOverlay
                  key={st.id}
                  position={{ lat: st.latitude, lng: st.longitude }}
                  title={`${st.name} · ${(r.accDayMm ?? 0).toFixed(1)} mm hoy${
                    isRainingNow ? ' · lloviendo ahora' : ''
                  }`}
                  zIndex={hasRain ? (isRainingNow ? 40 : 30) : 15}
                  interactive={true}
                  onClick={() => onSelectStation(st)}
                >
                  {hasRain ? (
                    <button
                      type="button"
                      aria-label={`Estación con lluvia ${st.name}`}
                      className="relative block p-0 bg-transparent border-0 cursor-pointer transition-transform duration-150 hover:scale-125 origin-bottom focus:outline-none"
                      style={{ width: size, height: size }}
                    >
                      {isRainingNow && (
                        <svg
                          className="absolute left-1/2 -translate-x-1/2 pointer-events-none overflow-visible"
                          style={{
                            bottom: -size * 0.25,
                            width: size * 1.9,
                            height: size * 0.8,
                          }}
                          viewBox="0 0 40 16"
                          aria-hidden="true"
                        >
                          <ellipse
                            cx="20"
                            cy="8"
                            rx="6"
                            ry="2.4"
                            fill="none"
                            stroke={dropletFill}
                            strokeWidth="2"
                          >
                            <animate attributeName="rx" from="6" to="19" dur="1.6s" repeatCount="indefinite" />
                            <animate attributeName="ry" from="2.4" to="7" dur="1.6s" repeatCount="indefinite" />
                            <animate attributeName="opacity" from="0.95" to="0" dur="1.6s" repeatCount="indefinite" />
                          </ellipse>
                        </svg>
                      )}
                      <svg
                        width={size}
                        height={size}
                        viewBox="0 0 24 24"
                        className="relative block"
                        style={{ filter: 'drop-shadow(0 1.5px 2.5px rgba(15,23,42,0.45))' }}
                        aria-hidden="true"
                      >
                        <path
                          d={DROPLET_SVG_PATH}
                          fill={dropletFill}
                          stroke="#FFFFFF"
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
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Estación ${st.name}`}
                      className="block p-1 cursor-pointer hover:scale-150 transition-transform focus:outline-none"
                    >
                      <span
                        className="block w-2.5 h-2.5 rounded-full border-[1.5px] border-white/90 shadow-sm"
                        style={{
                          backgroundColor: isMaint ? '#64748B' : '#9CA3AF',
                          opacity: isMaint ? 0.5 : 0.85,
                        }}
                      />
                    </button>
                  )}
                </MapPinOverlay>
              );
            })}
        </GoogleMap>

        {/* Top-Center Frosted Pill "¿A dónde vas?" Search Bar */}
        {!isNavigating && (
          <div className="fixed top-[62px] sm:top-3.5 left-3.5 right-3.5 sm:left-1/2 sm:-translate-x-1/2 sm:right-auto sm:w-[320px] md:w-[375px] z-20 pointer-events-none pt-safe">
            <DestinationSearchBar
              destination={destination}
              originCenter={currentUserPoint}
              favorites={favorites}
              onSelectDestination={(dest) => {
                setDestination(dest);
                setIsNavigating(false);
                setCameraMode('follow');
                setRouteOrigin(currentUserPoint);
                if (gpsStatus !== 'active' && gpsStatus !== 'manual') {
                  onRequestGps();
                }
              }}
              onClearDestination={handleClearRoute}
            />
          </div>
        )}

        {/* Liquid Glass Active Turn-by-Turn Top Card + "Luego" Next-Turn Sub-Pill */}
        {isNavigating && activeRoute && (
          <div className="fixed top-3 left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-[440px] z-30 pointer-events-none pt-safe">
            {/* Primary Liquid Glass Turn Card (matching reference Liquid Glass UI) */}
            <div className="pointer-events-auto rounded-[28px] liquid-glass px-4 py-3.5 text-slate-900 dark:text-white">
              <div className="flex items-start gap-3">
                {/* Luminous Emerald Liquid Glass Maneuver Circle */}
                <div className="w-11 h-11 rounded-full liquid-glass-emerald text-white flex items-center justify-center shrink-0 mt-0.5">
                  <TurnManeuverIcon
                    maneuver={activeStep?.maneuver ?? 'STRAIGHT'}
                    className="w-6 h-6 text-white"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold tracking-wide uppercase font-mono tabular-nums text-sky-600 dark:text-sky-400 leading-tight">
                    Paso {Math.min(activeStepIdx + 1, Math.max(1, activeRoute.steps.length))} de{' '}
                    {Math.max(1, activeRoute.steps.length)} ·{' '}
                    {activeStep
                      ? formatDistanceEs(activeStep.distanceMeters)
                      : formatDistanceEs(activeRoute.distanceMeters)}
                  </p>
                  <p className="text-[15px] sm:text-[16px] font-bold font-display leading-snug text-slate-900 dark:text-white line-clamp-2 mt-0.5">
                    {activeStep?.instruction ||
                      `${activeStep?.bannerPrefix ?? 'Hacia'} ${activeStep?.primaryRoad ?? destination?.name}`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleClearRoute}
                  aria-label="Cerrar navegación"
                  title="Cerrar navegación"
                  className="w-8 h-8 rounded-full liquid-glass-chip text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Bottom Step Controls & Rain Status Row */}
              <div className="mt-3 pt-2.5 border-t border-slate-900/8 dark:border-white/10 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={activeStepIdx === 0}
                  onClick={() => {
                    manualStepPreviewRef.current = activeStepIdx - 1 > 0;
                    setActiveStepIdx((i) => Math.max(0, i - 1));
                    setCameraMode('follow');
                  }}
                  aria-label="Giro anterior"
                  className="h-8 px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-35 inline-flex items-center gap-1 shrink-0"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Anterior
                </button>

                <span
                  className={`text-[11px] font-semibold truncate text-center ${
                    activeRoute.weather.isDry
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {activeRoute.weather.isDry
                    ? 'Ruta seca · Sin lluvia detectada'
                    : `${activeRoute.weather.wetPercentage}% en lluvia`}
                </span>

                <button
                  type="button"
                  disabled={activeStepIdx >= activeRoute.steps.length - 1}
                  onClick={() => {
                    manualStepPreviewRef.current = true;
                    setActiveStepIdx((i) => Math.min(activeRoute.steps.length - 1, i + 1));
                    setCameraMode('follow');
                  }}
                  aria-label="Siguiente giro"
                  className="h-8 px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-35 inline-flex items-center gap-1 shrink-0"
                >
                  Siguiente
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Attached "Luego [arrow]" Liquid Glass Next-Turn Sub-Pill */}
            {nextStep && (
              <div className="pointer-events-auto inline-flex items-center gap-2 ml-4 mt-1.5 px-3.5 py-1.5 rounded-full liquid-glass text-slate-900 dark:text-white max-w-[85%]">
                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                  Luego
                </span>
                <TurnManeuverIcon
                  maneuver={nextStep.maneuver}
                  className="w-4 h-4 text-slate-800 dark:text-white shrink-0"
                />
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {nextStep.primaryRoad}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Waze-Style Live Circular Speedometer (km/h) at bottom-left during active navigation */}
        {isNavigating && activeRoute && !showStepsList && (
          <div className="fixed bottom-[102px] left-3.5 z-30 pointer-events-none">
            <LiveSpeedometer speedKmh={displayedSpeedKmh} />
          </div>
        )}

        {/* Floating Current Street / Road Liquid Glass Pill ("por qué vía va") */}
        {isNavigating && activeRoute && !showStepsList && currentRoadLabel && (
          <div className="fixed bottom-[108px] left-1/2 -translate-x-1/2 z-30 pointer-events-none">
            <div className="px-4 py-2 rounded-full liquid-glass text-slate-900 dark:text-white text-xs font-extrabold tracking-tight max-w-[180px] sm:max-w-[240px] truncate">
              {currentRoadLabel}
            </div>
          </div>
        )}

        {/* Quick Floating Sapphire Liquid Glass "Centrar en mí" Re-Lock Pill */}
        {activeRoute && cameraMode !== 'follow' && !showStepsList && (
          <div
            className={`fixed left-3.5 sm:left-4 z-20 ${
              isNavigating ? 'bottom-[178px] sm:bottom-44' : 'bottom-[332px] sm:bottom-72'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                manualStepPreviewRef.current = false;
                setCameraMode('follow');
                setRecenterNonce((n) => n + 1);
              }}
              className="min-h-[42px] px-4 rounded-full liquid-glass-blue text-white text-xs font-bold inline-flex items-center gap-2"
            >
              <Compass className="w-4 h-4" />
              Centrar en mí
            </button>
          </div>
        )}

        {/* Right Edge Minimal Circular & Capsule Liquid Glass Map Controls */}
        <div
          className={`fixed right-3.5 sm:right-4 z-20 flex flex-col gap-2.5 transition-all ${
            destination
              ? isNavigating
                ? 'bottom-[142px] sm:bottom-36'
                : 'bottom-[332px] sm:bottom-72'
              : 'bottom-[86px] sm:bottom-10'
          }`}
        >
          {activeRoute && (
            <button
              type="button"
              onClick={() => {
                setCameraMode((m) => (m === 'overview' ? 'follow' : 'overview'));
                setRecenterNonce((n) => n + 1);
              }}
              aria-label={cameraMode === 'overview' ? 'Volver a vista cercana' : 'Ver toda la ruta'}
              title={cameraMode === 'overview' ? 'Vista cercana' : 'Ver ruta completa'}
              className={`w-11 h-11 rounded-full flex items-center justify-center ${
                cameraMode === 'overview'
                  ? 'liquid-glass-blue text-white'
                  : 'liquid-glass liquid-glass-interactive text-slate-800 dark:text-slate-100'
              }`}
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowTraffic((v) => !v)}
            aria-pressed={showTraffic}
            aria-label={showTraffic ? 'Ocultar tráfico en vivo' : 'Mostrar tráfico en vivo'}
            title={showTraffic ? 'Tráfico activo' : 'Activar tráfico'}
            className={`w-11 h-11 rounded-full flex items-center justify-center ${
              showTraffic
                ? 'liquid-glass-blue text-white'
                : 'liquid-glass liquid-glass-interactive text-slate-800 dark:text-slate-100'
            }`}
          >
            <TrafficCone className="w-4 h-4" />
          </button>

          <div className="flex flex-col rounded-full liquid-glass overflow-hidden">
            <button
              type="button"
              onClick={() => setZoomDelta((z) => ({ seq: z.seq + 1, delta: 1 }))}
              aria-label="Acercar mapa"
              className="w-11 h-11 flex items-center justify-center text-slate-800 dark:text-slate-100 hover:bg-slate-900/6 dark:hover:bg-white/12 active:scale-90 border-b border-slate-900/10 dark:border-white/12 transition-all"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoomDelta((z) => ({ seq: z.seq + 1, delta: -1 }))}
              aria-label="Alejar mapa"
              className="w-11 h-11 flex items-center justify-center text-slate-800 dark:text-slate-100 hover:bg-slate-900/6 dark:hover:bg-white/12 active:scale-90 transition-all"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (gpsStatus !== 'active') {
                onRequestGps();
              }
              if (activeRoute) setCameraMode('follow');
              setRecenterNonce((n) => n + 1);
            }}
            aria-label="Centrar en mi ubicación GPS"
            title={gpsStatus === 'active' ? 'Centrar en mi GPS' : 'Activar mi GPS'}
            className={`w-11 h-11 rounded-full liquid-glass liquid-glass-interactive flex items-center justify-center ${
              gpsStatus === 'active'
                ? 'text-sky-600 dark:text-sky-400'
                : 'text-slate-800 dark:text-slate-100'
            }`}
          >
            <Crosshair className={`w-4 h-4 ${gpsStatus === 'locating' ? 'animate-pulse text-sky-400' : ''}`} />
          </button>
        </div>

        {/* Bottom-Left Compact Liquid Glass "Escala" Pill & Legend Popover */}
        {!destination && (
          <div className="fixed left-3.5 sm:left-4 bottom-[86px] sm:bottom-9 z-20 flex flex-col items-start gap-2 pb-safe">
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
                          style={{ backgroundColor: '#8E9EB2' }}
                          aria-hidden="true"
                        />
                      ) : (
                        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
                          <path
                            d="M8 1.5 C8 1.5 3.5 7 3.5 10 A4.5 4.5 0 0 0 12.5 10 C12.5 7 8 1.5 8 1.5 Z"
                            fill={idx === 1 ? '#60A5FA' : item.color}
                            stroke={idx === 1 ? '#2563EB' : item.stroke}
                            strokeWidth="1.1"
                          />
                        </svg>
                      )}
                      <span className="text-[11px] leading-tight">{item.label}</span>
                    </div>
                  ))}
                </div>
                <div className="pt-2 border-t border-slate-900/10 dark:border-white/12 space-y-1">
                  <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Radar IDIGER + Tráfico vivo
                  </p>
                  <div
                    className="h-2 rounded-full"
                    style={{
                      background:
                        'linear-gradient(90deg, #38bdf8 0%, #22c55e 35%, #facc15 65%, #f97316 82%, #dc2626 100%)',
                    }}
                  />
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

        {/* Liquid Glass "Capas del mapa" Floating Card (when toggled from Bottom Dock -> Radar) */}
        {radarBarOpen && !destination && (
          <div className="fixed bottom-[86px] sm:bottom-[92px] left-1/2 -translate-x-1/2 z-20 w-[calc(100%-24px)] max-w-[390px] rounded-[28px] liquid-glass-sheet p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-white font-display tracking-tight">
                Capas del mapa
              </h3>
              <div className="flex items-center gap-1.5">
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
              {/* Radar Tile */}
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
                      showRadar
                        ? 'text-[#007AFF] dark:text-[#60B8FF]'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    Radar
                  </p>
                  <p className="text-[10px] text-slate-600 dark:text-slate-300/80 truncate mt-0.5">
                    IDIGER en vivo
                  </p>
                </div>
                {showRadar && (
                  <Check className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#60B8FF] absolute top-2.5 right-2.5" />
                )}
              </button>

              {/* Estaciones Tile */}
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
                      showStations
                        ? 'text-[#007AFF] dark:text-[#60B8FF]'
                        : 'text-slate-900 dark:text-white'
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

              {/* Tráfico Tile */}
              <button
                type="button"
                onClick={() => setShowTraffic((v) => !v)}
                aria-pressed={showTraffic}
                className={`relative flex items-center gap-2.5 p-2.5 rounded-[18px] text-left ${
                  showTraffic ? 'liquid-glass-tile-active' : 'liquid-glass-tile'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                    showTraffic
                      ? 'liquid-glass-blue text-white'
                      : 'bg-white/85 dark:bg-white/12 text-slate-700 dark:text-slate-200 shadow-xs'
                  }`}
                >
                  <TrafficCone className="w-4 h-4" />
                </span>
                <div className="min-w-0 pr-3">
                  <p
                    className={`text-xs font-bold leading-tight truncate ${
                      showTraffic
                        ? 'text-[#007AFF] dark:text-[#60B8FF]'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    Tráfico
                  </p>
                  <p className="text-[10px] text-slate-600 dark:text-slate-300/80 truncate mt-0.5">
                    Google en vivo
                  </p>
                </div>
                {showTraffic && (
                  <Check className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#60B8FF] absolute top-2.5 right-2.5" />
                )}
              </button>
            </div>

            <label className="flex items-center gap-3 pt-1">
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
          </div>
        )}

        {/* Expandable Turn-by-Turn Directions Drawer (All Steps & Roads along Route) */}
        {showStepsList && activeRoute && (
          <div className="fixed inset-x-3 bottom-4 sm:left-1/2 sm:-translate-x-1/2 sm:w-[440px] z-40 max-h-[70vh] flex flex-col rounded-[28px] liquid-glass-sheet overflow-hidden pb-safe">
            <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-slate-900/10 dark:border-white/12 text-slate-900 dark:text-white">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-sky-600 dark:text-sky-400 uppercase tracking-wider">
                  Vía {activeRoute.description} · {activeRoute.steps.length} giros
                </p>
                <p className="text-sm font-extrabold font-display truncate mt-0.5">
                  {formatDurationEs(
                    isNavigating && navMetrics
                      ? navMetrics.remainingDurationMillis
                      : activeRoute.durationMillis
                  )}{' '}
                  · Llegada{' '}
                  {formatArrivalTimeEs(
                    isNavigating && navMetrics
                      ? navMetrics.remainingDurationMillis
                      : activeRoute.durationMillis,
                    nowMs
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStepsList(false)}
                aria-label="Cerrar lista de giros"
                className="w-9 h-9 rounded-full liquid-glass-chip text-slate-700 dark:text-slate-100 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-slate-900/8 dark:divide-white/10">
              {activeRoute.steps.map((st, idx) => {
                const isCurrent = isNavigating && idx === activeStepIdx;
                return (
                  <button
                    key={`${idx}-${st.instruction.slice(0, 18)}`}
                    type="button"
                    onClick={() => {
                      manualStepPreviewRef.current = idx > 0;
                      setActiveStepIdx(idx);
                      setIsNavigating(true);
                      setCameraMode('follow');
                      setShowStepsList(false);
                    }}
                    className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors ${
                      isCurrent
                        ? 'bg-emerald-500/12 dark:bg-emerald-500/18'
                        : 'hover:bg-slate-900/5 dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                        isCurrent
                          ? 'liquid-glass-emerald text-white'
                          : 'liquid-glass-chip text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <TurnManeuverIcon maneuver={st.maneuver} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                        {st.instruction}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300/80 mt-0.5 truncate">
                        Vía: {st.currentRoad} · {formatDistanceEs(st.distanceMeters)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Liquid Glass Bottom Route Summary & Active Navigation ETA Capsule */}
        {destination && !showStepsList && (
          <div
            className={`fixed bottom-4 left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-[440px] z-30 rounded-[28px] liquid-glass pb-safe ${
              isNavigating && activeRoute && navMetrics
                ? 'px-4 py-3 text-slate-900 dark:text-white'
                : 'p-4 space-y-3'
            }`}
          >
            {isNavigating && activeRoute && navMetrics ? (
              /* Liquid Glass Bottom ETA & Coral-Red "Finalizar" Bar (matching reference screenshot) */
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1 pl-1">
                  <div className="inline-flex items-center gap-1.5">
                    <p
                      className={`text-2xl font-extrabold font-display tabular-nums leading-none ${
                        activeRoute.traffic.severity === 'heavy'
                          ? 'text-amber-500 dark:text-amber-400'
                          : activeRoute.traffic.severity === 'moderate'
                            ? 'text-amber-500 dark:text-amber-300'
                            : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {formatDurationEs(navMetrics.remainingDurationMillis)}
                    </p>
                    {activeRoute.weather.isDry && (
                      <ShieldCheck
                        className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0"
                        aria-label="Ruta sin lluvia"
                      />
                    )}
                  </div>
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums mt-1 truncate">
                    {formatDistanceEs(navMetrics.remainingDistanceMeters)} ·{' '}
                    {formatArrivalTimeEs(navMetrics.remainingDurationMillis, nowMs)}
                    {activeRoute.traffic.shortLabel ? ` · ${activeRoute.traffic.shortLabel}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowStepsList(true)}
                    aria-label="Ver lista de giros"
                    title="Ver todos los giros"
                    className="w-10 h-10 rounded-full liquid-glass-chip text-slate-800 dark:text-white flex items-center justify-center"
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrafficRefreshNonce((n) => n + 1)}
                    aria-label="Actualizar tráfico en vivo"
                    title="Actualizar tráfico en vivo"
                    className="w-10 h-10 rounded-full liquid-glass-chip text-slate-700 dark:text-slate-200 flex items-center justify-center"
                  >
                    <RefreshCw className={`w-4 h-4 ${routeLoading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={handleClearRoute}
                    className="min-h-[44px] px-5 rounded-full liquid-glass-red text-white text-sm font-bold shrink-0"
                  >
                    Finalizar
                  </button>
                </div>
              </div>
            ) : (
              /* Route preview & rain-avoidance selector */
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          gpsStatus === 'active'
                            ? 'bg-emerald-500'
                            : gpsStatus === 'locating'
                              ? 'bg-sky-500 animate-pulse'
                              : 'bg-amber-500'
                        }`}
                      />
                      <span className="truncate">
                        {gpsStatus === 'active'
                          ? `Desde tu ubicación GPS (${center.locality})`
                          : gpsStatus === 'locating'
                            ? 'Obteniendo tu ubicación GPS...'
                            : `Desde ${center.locality}`}
                      </span>
                      {gpsStatus !== 'active' && (
                        <button
                          type="button"
                          onClick={onRequestGps}
                          className="ml-1 text-[11px] font-bold text-sky-600 dark:text-sky-400 underline shrink-0"
                        >
                          Usar mi GPS
                        </button>
                      )}
                    </div>
                    <h2 className="text-base font-extrabold font-display text-slate-900 dark:text-white truncate mt-0.5">
                      {destination.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearRoute}
                    aria-label="Cerrar ruta"
                    className="w-9 h-9 rounded-full liquid-glass-chip flex items-center justify-center text-slate-600 dark:text-slate-200 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Mode selector + Evitar lluvia toggle */}
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex rounded-full liquid-glass-chip p-1 gap-0.5">
                    {TRAVEL_MODES.map((m) => {
                      const Icon = m.icon;
                      const active = travelMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setTravelMode(m.id)}
                          aria-label={m.label}
                          className={`min-h-[34px] px-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 transition-all ${
                            active
                              ? 'liquid-glass-blue text-white'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-white/10'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span className="hidden xs:inline sm:inline">{m.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setAvoidRain((v) => !v)}
                    aria-pressed={avoidRain}
                    className={`min-h-[38px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                      avoidRain
                        ? 'liquid-glass-emerald text-white'
                        : 'liquid-glass-chip text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Evitar lluvia
                  </button>
                </div>

                {/* Route Loading / Error / Alternatives */}
                {routeLoading ? (
                  <div className="py-3 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                    <CloudRain className="w-4 h-4 text-sky-600 animate-bounce" />
                    <span>Calculando ruta con tráfico y evitando zonas con lluvia...</span>
                  </div>
                ) : routeError ? (
                  <p className="text-xs text-amber-700 dark:text-amber-400 py-1">{routeError}</p>
                ) : activeRoute ? (
                  <div className="space-y-3">
                    {/* Alternative Route Chips when > 1 option exists */}
                    {routes.length > 1 && (
                      <div className="flex gap-2 overflow-x-auto pb-0.5">
                        {routes.map((rt, i) => {
                          const isSelected = rt.id === activeRoute.id;
                          return (
                            <button
                              key={rt.id}
                              type="button"
                              onClick={() => setSelectedRouteId(rt.id)}
                              className={`shrink-0 px-3 py-2 rounded-2xl border text-left transition-colors ${
                                isSelected
                                  ? 'border-violet-600 bg-violet-50/85 dark:bg-violet-950/50 dark:border-violet-400'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60'
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <p className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                                  {formatDurationEs(rt.durationMillis)} · {formatDistanceEs(rt.distanceMeters)}
                                </p>
                                {rt.traffic.severity !== 'fluid' && (
                                  <span
                                    className={`text-[10px] font-bold ${
                                      rt.traffic.severity === 'heavy'
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                    }`}
                                  >
                                    · {rt.traffic.shortLabel}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate max-w-[180px] mt-0.5">
                                Por {rt.description}
                              </p>
                              <p
                                className={`text-[10px] font-semibold mt-0.5 ${
                                  rt.weather.isDry
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {rt.isBypassDetour
                                  ? 'Desvío seco'
                                  : rt.weather.isDry
                                    ? 'Ruta seca'
                                    : `${rt.weather.wetPercentage}% en lluvia`}
                                {i === 0 ? ' · Recomendada' : ''}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Primary Real-Time ETA + Arrival Clock + Via Road + Traffic + Turns + Start CTA */}
                    <div className="flex items-center justify-between gap-2.5 pt-0.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-2xl font-extrabold font-display tabular-nums text-slate-900 dark:text-white leading-none shrink-0">
                            {formatDurationEs(activeRoute.durationMillis)}
                          </span>
                          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                            · {formatDistanceEs(activeRoute.distanceMeters)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 text-xs min-w-0">
                          <span className="font-bold text-[#046458] dark:text-emerald-400 tabular-nums shrink-0">
                            Llegas {formatArrivalTimeEs(activeRoute.durationMillis, nowMs)}
                          </span>
                          <span className="text-slate-400 shrink-0">·</span>
                          <span
                            className={`font-bold truncate ${
                              activeRoute.traffic.severity === 'heavy'
                                ? 'text-rose-600 dark:text-rose-400'
                                : activeRoute.traffic.severity === 'moderate'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {activeRoute.traffic.shortLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => setTrafficRefreshNonce((n) => n + 1)}
                            aria-label="Actualizar tráfico en vivo"
                            title="Actualizar tráfico en vivo"
                            className="p-1 -my-1 rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${routeLoading ? 'animate-spin' : ''}`} />
                          </button>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                          Por {activeRoute.description} ·{' '}
                          <span
                            className={
                              activeRoute.weather.isDry
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {activeRoute.weather.isDry
                              ? 'Sin lluvia'
                              : `${activeRoute.weather.wetPercentage}% lluvia`}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {activeRoute.steps.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowStepsList(true)}
                            aria-label="Ver giros de la ruta"
                            title="Ver todos los giros"
                            className="w-11 h-11 rounded-full liquid-glass-chip text-slate-700 dark:text-slate-100 flex items-center justify-center"
                          >
                            <List className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            manualStepPreviewRef.current = false;
                            setActiveStepIdx(0);
                            setCameraMode('follow');
                            setIsNavigating(true);
                            setRecenterNonce((n) => n + 1);
                          }}
                          className="min-h-[44px] px-5 rounded-full liquid-glass-emerald text-white text-sm font-bold inline-flex items-center gap-1.5"
                        >
                          <Navigation className="w-4 h-4" />
                          Iniciar
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        )}
      </div>
    </APIProvider>
  );
};
