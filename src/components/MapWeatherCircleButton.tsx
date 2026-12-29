import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Cloud,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSun,
  Droplets,
  MapPin,
  Moon,
  Sun,
  Wind,
  X,
} from 'lucide-react';
import type { NearbyWeatherResponse } from '../types/weather';
import { formatTemperature, formatWind } from '../utils/weatherLogic';

export interface MapWeatherCircleButtonProps {
  weather: NearbyWeatherResponse | null;
  tempUnit: 'C' | 'F';
  windUnit: 'km/h' | 'm/s';
  localityName: string;
  cityName: string;
  weatherSummaryLine: string;
  rainProbPct: number | null;
  onOpenLocation: () => void;
  onOpenForecast: () => void;
}

function getConditionIcon(
  weather: NearbyWeatherResponse | null,
  rainProbPct: number | null
): { Icon: React.FC<{ className?: string }>; accentClass: string } {
  const cond = (weather?.current.conditionLabel ?? '').toLowerCase();
  const code = weather?.current.weatherCode ?? null;
  const isDay = weather?.current.isDay ?? true;
  const isRaining =
    (weather?.rainfall.level && weather.rainfall.level !== 'none') ||
    (weather?.rainfall.value !== null && weather?.rainfall.value !== undefined && weather.rainfall.value > 0) ||
    cond.includes('lluv') ||
    cond.includes('aguacero') ||
    cond.includes('llovizna');

  if ((code !== null && code >= 95) || cond.includes('tormenta')) {
    return { Icon: CloudLightning, accentClass: 'text-amber-500 dark:text-amber-300' };
  }
  if (isRaining || (rainProbPct !== null && rainProbPct >= 45)) {
    return { Icon: CloudRain, accentClass: 'text-sky-600 dark:text-sky-400' };
  }
  if (cond.includes('despejado') || cond.includes('soleado')) {
    return isDay
      ? { Icon: Sun, accentClass: 'text-amber-500 dark:text-amber-300' }
      : { Icon: Moon, accentClass: 'text-indigo-500 dark:text-indigo-300' };
  }
  if (cond.includes('parcialmente')) {
    return isDay
      ? { Icon: CloudSun, accentClass: 'text-amber-500 dark:text-amber-300' }
      : { Icon: CloudMoon, accentClass: 'text-sky-500 dark:text-sky-300' };
  }
  return { Icon: Cloud, accentClass: 'text-slate-700 dark:text-slate-200' };
}

export const MapWeatherCircleButton: React.FC<MapWeatherCircleButtonProps> = ({
  weather,
  tempUnit,
  windUnit,
  localityName,
  cityName,
  weatherSummaryLine,
  rainProbPct,
  onOpenLocation,
  onOpenForecast,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const tempC = weather?.current.temperatureC ?? null;
  const compactTemp =
    tempC !== null && Number.isFinite(tempC)
      ? formatTemperature(tempC, tempUnit).replace(/[CF]$/, '')
      : null;
  const fullTemp =
    tempC !== null && Number.isFinite(tempC) ? formatTemperature(tempC, tempUnit) : '--°';
  const feelsLike =
    weather?.current.feelsLikeC !== null && weather?.current.feelsLikeC !== undefined
      ? formatTemperature(weather.current.feelsLikeC, tempUnit).replace(/[CF]$/, '')
      : null;

  const humidityLabel =
    weather?.current.humidityPct !== null && weather?.current.humidityPct !== undefined
      ? `${Math.round(weather.current.humidityPct)}%`
      : '--';

  const windLabel =
    weather?.current.windKmh !== null && weather?.current.windKmh !== undefined
      ? formatWind(weather.current.windKmh, windUnit)
      : '--';

  const rainMetric =
    weather?.rainfall.value !== null &&
    weather?.rainfall.value !== undefined &&
    weather.rainfall.value > 0
      ? `${weather.rainfall.value.toFixed(1)} mm/h`
      : rainProbPct !== null
        ? `${rainProbPct}%`
        : '0%';

  const { Icon: WeatherIcon, accentClass } = getConditionIcon(weather, rainProbPct);

  return (
    <div ref={containerRef} className={`relative shrink-0 pointer-events-auto ${open ? 'z-30' : 'z-10'}`}>
      <button
        type="button"
        data-testid="map-weather-circle-btn"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={`Clima en ${localityName}: ${compactTemp ?? ''} ${weatherSummaryLine}. Toca para ver detalles`}
        title={`Clima en ${localityName}`}
        className={`w-11 h-11 rounded-full flex flex-col items-center justify-center gap-[1px] transition-all active:scale-95 cursor-pointer ${
          open
            ? 'bg-[#B5ED33] text-[#1D2215] shadow-[0_6px_18px_rgba(181,237,51,0.42)]'
            : 'liquid-glass liquid-glass-interactive text-[#222222] dark:text-white'
        }`}
      >
        <WeatherIcon
          className={`w-[15px] h-[15px] stroke-[2.1] shrink-0 ${
            open ? 'text-[#1D2215]' : accentClass
          }`}
        />
        {compactTemp && (
          <span className="text-[10px] font-extrabold font-display leading-none tracking-tight tabular-nums">
            {compactTemp}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`Detalle del clima en ${localityName}`}
          data-testid="map-weather-popover"
          className="absolute right-0 top-[calc(100%+8px)] w-[min(calc(100vw-28px),332px)] rounded-[26px] liquid-glass-sheet p-4 z-40 space-y-3.5 shadow-[0_18px_42px_rgba(0,0,0,0.28)]"
        >
          {/* Top Summary Header */}
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-[#2B2B2B] dark:bg-white text-white dark:text-[#222222] flex items-center justify-center shrink-0 shadow-sm">
                <WeatherIcon className="w-5 h-5 stroke-[2]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="text-[24px] font-extrabold font-display tracking-tight tabular-nums text-[#222222] dark:text-white leading-none">
                    {fullTemp}
                  </span>
                  {feelsLike && (
                    <span className="text-[11px] font-medium text-[#6B7280] dark:text-slate-300/80 tabular-nums">
                      Sensación {feelsLike}
                    </span>
                  )}
                </div>
                <p className="text-[13px] font-bold text-[#222222] dark:text-white leading-tight truncate mt-1">
                  {localityName}, {cityName}
                </p>
                <p className="text-[11.5px] font-medium text-[#6B7280] dark:text-slate-300/85 leading-snug truncate">
                  {weatherSummaryLine}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar detalle del clima"
              className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 3 Live Weather Metrics */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.07] px-2.5 py-2 text-center">
              <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#6B7280] dark:text-slate-400">
                <CloudRain className="w-3 h-3 text-sky-500" />
                <span>Lluvia</span>
              </div>
              <p className="text-[12.5px] font-bold text-[#222222] dark:text-white tabular-nums mt-0.5 truncate">
                {rainMetric}
              </p>
            </div>

            <div className="rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.07] px-2.5 py-2 text-center">
              <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#6B7280] dark:text-slate-400">
                <Droplets className="w-3 h-3 text-cyan-500" />
                <span>Humedad</span>
              </div>
              <p className="text-[12.5px] font-bold text-[#222222] dark:text-white tabular-nums mt-0.5 truncate">
                {humidityLabel}
              </p>
            </div>

            <div className="rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.07] px-2.5 py-2 text-center">
              <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#6B7280] dark:text-slate-400">
                <Wind className="w-3 h-3 text-emerald-500" />
                <span>Viento</span>
              </div>
              <p className="text-[12.5px] font-bold text-[#222222] dark:text-white tabular-nums mt-0.5 truncate">
                {windLabel}
              </p>
            </div>
          </div>

          {/* Quick Actions: Change Location + Full Forecast */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="map-weather-change-location-btn"
              onClick={() => {
                setOpen(false);
                onOpenLocation();
              }}
              className="h-10 px-3 rounded-2xl bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#222222] dark:text-white text-[12px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Ubicación</span>
            </button>

            <button
              type="button"
              data-testid="map-weather-open-forecast-btn"
              onClick={() => {
                setOpen(false);
                onOpenForecast();
              }}
              className="h-10 px-3 rounded-2xl bg-[#B5ED33] hover:bg-[#AAE425] text-[#1D2215] text-[12px] font-bold inline-flex items-center justify-center gap-1.5 shadow-[0_4px_14px_rgba(181,237,51,0.3)] transition-colors cursor-pointer"
            >
              <CalendarDays className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Pronóstico</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
