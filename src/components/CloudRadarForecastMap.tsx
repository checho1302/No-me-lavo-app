import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Cloud,
  CloudRain,
  Crosshair,
  ExternalLink,
  Layers,
  Pause,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type { RadarFrame, RadarProductsResponse } from '../types/weather';

type RadarLayerMode = 'both' | 'clouds' | 'rain';

interface CloudRadarForecastMapProps {
  radar: RadarProductsResponse | null;
  center: { latitude: number; longitude: number };
  locationLabel: string;
  theme: 'light' | 'dark';
  onRefreshRadar?: () => void;
}

const ACCUWEATHER_BOGOTA_RADAR_URL =
  'https://www.accuweather.com/es/co/bogota/107487/weather-radar/107487';

function findClosestFrame(frames: RadarFrame[], targetUnix: number): RadarFrame | null {
  if (!frames.length) return null;
  let best = frames[0];
  let bestDiff = Math.abs(frames[0].time - targetUnix);
  for (let i = 1; i < frames.length; i += 1) {
    const diff = Math.abs(frames[i].time - targetUnix);
    if (diff < bestDiff) {
      best = frames[i];
      bestDiff = diff;
    }
  }
  return best;
}

export const CloudRadarForecastMap: React.FC<CloudRadarForecastMapProps> = ({
  radar,
  center,
  locationLabel,
  theme,
  onRefreshRadar,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const cloudLayerRef = useRef<L.TileLayer | null>(null);
  const rainLayerRef = useRef<L.TileLayer | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);

  const cloudFrames = useMemo(() => radar?.cloudFrames ?? [], [radar?.cloudFrames]);
  const rainFrames = useMemo(() => radar?.frames ?? [], [radar?.frames]);

  const [layerMode, setLayerMode] = useState<RadarLayerMode>('both');
  const [isPlaying, setIsPlaying] = useState(false);

  // Primary timeline drives the scrubber & Play button (prefers GOES-19 cloud frames when viewing clouds)
  const timelineFrames = useMemo(() => {
    if (layerMode === 'rain') {
      return rainFrames.length ? rainFrames : cloudFrames;
    }
    return cloudFrames.length ? cloudFrames : rainFrames;
  }, [layerMode, cloudFrames, rainFrames]);

  const [frameIndex, setFrameIndex] = useState(0);

  // Default to the latest frame whenever the frame array refreshes
  useEffect(() => {
    if (timelineFrames.length > 0) {
      setFrameIndex((prev) => {
        if (prev >= 0 && prev < timelineFrames.length) return prev;
        return timelineFrames.length - 1;
      });
    } else {
      setFrameIndex(0);
    }
  }, [timelineFrames.length]);

  // Snap to latest frame on initial load of frames
  const initializedRef = useRef(false);
  useEffect(() => {
    if (!initializedRef.current && timelineFrames.length > 0) {
      initializedRef.current = true;
      setFrameIndex(timelineFrames.length - 1);
    }
  }, [timelineFrames.length]);

  const safeIndex = timelineFrames.length
    ? Math.min(Math.max(0, frameIndex), timelineFrames.length - 1)
    : 0;
  const activeTimelineFrame = timelineFrames[safeIndex] ?? null;

  const activeCloudFrame = useMemo(() => {
    if (layerMode === 'rain' || !cloudFrames.length) return null;
    if (timelineFrames === cloudFrames) return cloudFrames[safeIndex] ?? null;
    if (activeTimelineFrame) return findClosestFrame(cloudFrames, activeTimelineFrame.time);
    return cloudFrames[cloudFrames.length - 1] ?? null;
  }, [layerMode, cloudFrames, timelineFrames, safeIndex, activeTimelineFrame]);

  const activeRainFrame = useMemo(() => {
    if (layerMode === 'clouds' || !rainFrames.length) return null;
    if (timelineFrames === rainFrames) return rainFrames[safeIndex] ?? null;
    if (activeTimelineFrame) return findClosestFrame(rainFrames, activeTimelineFrame.time);
    return rainFrames[rainFrames.length - 1] ?? null;
  }, [layerMode, rainFrames, timelineFrames, safeIndex, activeTimelineFrame]);

  // Playback interval ("Correr" animation loop)
  useEffect(() => {
    if (!isPlaying || timelineFrames.length <= 1) return;
    const timer = window.setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % timelineFrames.length);
    }, 650);
    return () => window.clearInterval(timer);
  }, [isPlaying, timelineFrames.length]);

  // Mount Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [center.latitude, center.longitude],
      zoom: 7,
      minZoom: 4,
      maxZoom: 12,
      zoomControl: false,
      attributionControl: false,
    });

    const baseLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      className: theme === 'dark' ? 'monochrome-osm-dark' : 'monochrome-osm-light',
    }).addTo(map);

    const marker = L.circleMarker([center.latitude, center.longitude], {
      radius: 6,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#007AFF',
      fillOpacity: 1,
    }).addTo(map);

    mapRef.current = map;
    baseLayerRef.current = baseLayer;
    markerRef.current = marker;

    const invalidateTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        map.invalidateSize();
      });
      observer.observe(mapContainerRef.current);
    }

    return () => {
      window.clearTimeout(invalidateTimer);
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      cloudLayerRef.current = null;
      rainLayerRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update theme class on base map tiles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) {
      baseLayerRef.current.remove();
    }
    baseLayerRef.current = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      className: theme === 'dark' ? 'monochrome-osm-dark' : 'monochrome-osm-light',
    })
      .addTo(map)
      .bringToBack();
  }, [theme]);

  // Update center marker when selected location changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([center.latitude, center.longitude], map.getZoom(), { animate: false });
    markerRef.current?.setLatLng([center.latitude, center.longitude]);
  }, [center.latitude, center.longitude]);

  // Sync GOES-19 satellite cloud tile overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!activeCloudFrame) {
      if (cloudLayerRef.current) {
        cloudLayerRef.current.remove();
        cloudLayerRef.current = null;
      }
      return;
    }

    const desiredOpacity = layerMode === 'clouds' ? 0.78 : 0.64;
    if (!cloudLayerRef.current) {
      cloudLayerRef.current = L.tileLayer(activeCloudFrame.tileUrlTemplate, {
        opacity: desiredOpacity,
        maxNativeZoom: 8,
        maxZoom: 12,
        zIndex: 250,
      }).addTo(map);
    } else {
      cloudLayerRef.current.setOpacity(desiredOpacity);
      cloudLayerRef.current.setUrl(activeCloudFrame.tileUrlTemplate);
    }
  }, [activeCloudFrame, layerMode]);

  // Sync RainViewer precipitation radar overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!activeRainFrame) {
      if (rainLayerRef.current) {
        rainLayerRef.current.remove();
        rainLayerRef.current = null;
      }
      return;
    }

    const desiredOpacity = layerMode === 'rain' ? 0.72 : 0.56;
    if (!rainLayerRef.current) {
      rainLayerRef.current = L.tileLayer(activeRainFrame.tileUrlTemplate, {
        opacity: desiredOpacity,
        maxNativeZoom: 7,
        maxZoom: 12,
        zIndex: 300,
      }).addTo(map);
    } else {
      rainLayerRef.current.setOpacity(desiredOpacity);
      rainLayerRef.current.setUrl(activeRainFrame.tileUrlTemplate);
    }
  }, [activeRainFrame, layerMode]);

  const handleRecenter = () => {
    mapRef.current?.setView([center.latitude, center.longitude], 7, { animate: true });
  };

  const handleTogglePlay = () => {
    if (timelineFrames.length <= 1) return;
    setIsPlaying((prev) => {
      if (!prev && safeIndex >= timelineFrames.length - 1) {
        setFrameIndex(0);
      }
      return !prev;
    });
  };

  const handleStep = (delta: -1 | 1) => {
    if (timelineFrames.length <= 1) return;
    setIsPlaying(false);
    setFrameIndex((prev) => (prev + delta + timelineFrames.length) % timelineFrames.length);
  };

  const activeModeLabel =
    layerMode === 'both'
      ? 'Nubes GOES-19 + Lluvia'
      : layerMode === 'clouds'
        ? 'Radar de nubes GOES-19'
        : 'Radar de precipitación';

  return (
    <div className="space-y-2.5" data-testid="cloud-radar-section">
      {/* Header row with title + AccuWeather reference link */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/80">
            Mapa de pronóstico · Radar de nubes
          </h3>
        </div>
        <a
          href={ACCUWEATHER_BOGOTA_RADAR_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#007AFF] dark:text-[#38A8FF] hover:underline shrink-0"
        >
          <span>AccuWeather Bogotá</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* Unified Liquid Glass Radar Card */}
      <div className="rounded-[22px] liquid-glass-panel overflow-hidden">
        {/* Layer selector strip */}
        <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-2.5 border-b border-slate-900/6 dark:border-white/8">
          <div
            className="inline-flex items-center rounded-full p-0.5 bg-slate-900/[0.06] dark:bg-white/[0.08]"
            role="group"
            aria-label="Capas del radar de nubes"
          >
            {(
              [
                { id: 'both', label: 'Nubes + Lluvia', icon: Layers },
                { id: 'clouds', label: 'Nubes', icon: Cloud },
                { id: 'rain', label: 'Lluvia', icon: CloudRain },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const selected = layerMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLayerMode(id)}
                  aria-pressed={selected}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all ${
                    selected
                      ? 'liquid-glass-blue text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRecenter}
              aria-label={`Centrar radar en ${locationLabel}`}
              title="Centrar mapa"
              className="w-7 h-7 rounded-full liquid-glass-chip flex items-center justify-center text-slate-700 dark:text-white/85"
            >
              <Crosshair className="w-3.5 h-3.5" />
            </button>
            {onRefreshRadar && (
              <button
                type="button"
                onClick={onRefreshRadar}
                aria-label="Actualizar radar de nubes"
                title="Actualizar radar"
                className="w-7 h-7 rounded-full liquid-glass-chip flex items-center justify-center text-slate-700 dark:text-white/85"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Live Interactive Leaflet Cloud Radar Canvas */}
        <div className="relative h-[260px] sm:h-[290px] w-full bg-slate-200/60 dark:bg-slate-900/70">
          <div
            ref={mapContainerRef}
            data-testid="cloud-radar-map"
            className="h-full w-full z-0"
          />

          {/* Top-left floating live timestamp & mode badge */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 z-[400] flex items-center gap-2 rounded-full liquid-glass-chip px-3 py-1">
            <span
              className={`w-2 h-2 rounded-full ${
                isPlaying ? 'bg-emerald-500 animate-pulse' : 'bg-[#007AFF]'
              }`}
            />
            <span
              data-testid="cloud-radar-frame-label"
              data-frame-index={safeIndex}
              className="text-[11px] font-bold font-mono tabular-nums text-slate-900 dark:text-white"
            >
              {activeTimelineFrame ? activeTimelineFrame.label : 'Cargando...'}
            </span>
            <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
              · {activeModeLabel}
            </span>
          </div>

          {/* Bottom-left subtle legend */}
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-[400] rounded-full liquid-glass-chip px-2.5 py-1 flex items-center gap-2">
            <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
              Nubes
            </span>
            <span
              className="h-1.5 w-14 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, rgba(148,163,184,0.65) 0%, rgba(226,232,240,0.95) 45%, #38bdf8 72%, #2563eb 100%)',
              }}
            />
            <span className="text-[10px] font-semibold text-[#007AFF] dark:text-[#38A8FF]">
              Lluvia
            </span>
          </div>
        </div>

        {/* Interactive Player Controls ("Correr" / Play + Timeline Scrubber) */}
        <div className="px-3.5 py-3 space-y-2 border-t border-slate-900/6 dark:border-white/8">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              data-testid="cloud-radar-play-btn"
              onClick={handleTogglePlay}
              disabled={timelineFrames.length <= 1}
              aria-label={isPlaying ? 'Pausar radar de nubes' : 'Reproducir radar de nubes'}
              className="h-9 px-3.5 rounded-full liquid-glass-blue text-white inline-flex items-center gap-1.5 text-xs font-bold shadow-sm disabled:opacity-45 shrink-0"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Pausar</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Correr</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleStep(-1)}
                disabled={timelineFrames.length <= 1}
                aria-label="Fotograma anterior"
                className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-700 dark:text-white/85 disabled:opacity-40"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleStep(1)}
                disabled={timelineFrames.length <= 1}
                aria-label="Siguiente fotograma"
                className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-700 dark:text-white/85 disabled:opacity-40"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 min-w-0 flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={Math.max(0, timelineFrames.length - 1)}
                value={safeIndex}
                disabled={timelineFrames.length <= 1}
                onChange={(e) => {
                  setIsPlaying(false);
                  setFrameIndex(Number(e.target.value));
                }}
                aria-label="Línea de tiempo del radar de nubes"
                className="w-full accent-[#007AFF] cursor-pointer"
              />
              <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                {timelineFrames.length ? `${safeIndex + 1}/${timelineFrames.length}` : '0/0'}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
            <span>
              {timelineFrames.length > 0
                ? `${timelineFrames[0].label} → ${timelineFrames[timelineFrames.length - 1].label} (hora Colombia)`
                : 'Obteniendo fotogramas satelitales en vivo...'}
            </span>
            <span className="font-medium">Satélite GOES-19 · RainViewer</span>
          </div>
        </div>
      </div>
    </div>
  );
};
