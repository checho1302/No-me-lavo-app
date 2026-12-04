import React, { useMemo } from 'react';
import { Cloud, CloudDrizzle, CloudLightning, CloudRain, Droplets, Sun, X } from 'lucide-react';
import type { ForecastResponse, RadarProductsResponse, UserPreferences } from '../types/weather';
import { formatTemperature } from '../utils/weatherLogic';
import { CloudRadarForecastMap } from './CloudRadarForecastMap';

interface ForecastSheetProps {
  open: boolean;
  onClose: () => void;
  forecast: ForecastResponse | null;
  radar: RadarProductsResponse | null;
  loading: boolean;
  preferences: UserPreferences;
  locationLabel: string;
  center: { latitude: number; longitude: number };
  onRefreshRadar?: () => void;
}

function SmallWeatherIcon({ code }: { code: number }) {
  if (code >= 95) return <CloudLightning className="w-5 h-5 text-amber-500" />;
  if (code >= 61 || (code >= 80 && code <= 82)) return <CloudRain className="w-5 h-5 text-sky-600 dark:text-sky-400" />;
  if (code >= 51 && code <= 55) return <CloudDrizzle className="w-5 h-5 text-sky-500" />;
  if (code <= 1) return <Sun className="w-5 h-5 text-amber-500" />;
  return <Cloud className="w-5 h-5 text-slate-400" />;
}

export const ForecastSheet: React.FC<ForecastSheetProps> = ({
  open,
  onClose,
  forecast,
  radar,
  loading,
  preferences,
  locationLabel,
  center,
  onRefreshRadar,
}) => {
  const dayHours = useMemo(() => {
    if (!forecast?.hourly?.length) return [];
    return forecast.hourly.slice(0, 18);
  }, [forecast?.hourly]);

  const todaySummary = useMemo(() => {
    if (!dayHours.length) return null;
    const todayDaily = forecast?.daily?.[0] ?? null;
    const temps = dayHours.map((h) => h.temperatureC);
    const maxTemp = todayDaily?.tempMaxC ?? Math.max(...temps);
    const minTemp = todayDaily?.tempMinC ?? Math.min(...temps);
    const peakHour = dayHours.reduce(
      (best, cur) => (cur.precipitationProbPct > best.precipitationProbPct ? cur : best),
      dayHours[0]
    );
    const totalMm =
      todayDaily?.precipitationSumMm ??
      dayHours.reduce((sum, h) => sum + (Number.isFinite(h.precipitationMm) ? h.precipitationMm : 0), 0);

    return {
      maxTemp,
      minTemp,
      peakProbPct: peakHour.precipitationProbPct,
      peakHourLabel: peakHour.time.slice(11, 16),
      totalMm,
    };
  }, [dayHours, forecast?.daily]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/15 dark:bg-black/35 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forecast-sheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[540px] safe-sheet-shell flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 sm:hidden" />

        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="min-w-0">
            <h2
              id="forecast-sheet-title"
              className="text-[19px] leading-tight font-bold text-slate-900 dark:text-white font-display"
            >
              Pronóstico del día y radar
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300/80 mt-0.5 truncate">
              {locationLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar pronóstico"
            className="w-9 h-9 flex items-center justify-center rounded-full liquid-glass-chip text-slate-700 dark:text-white/85 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto safe-scroll-y px-5 pb-5 space-y-5">
          {loading || !forecast ? (
            <div className="space-y-3">
              <div className="h-36 rounded-[22px] liquid-glass-panel animate-pulse" />
              <div className="h-72 rounded-[22px] liquid-glass-panel animate-pulse" />
            </div>
          ) : (
            <>
              {/* Pronóstico del día — Un solo cuadro extenso continuo */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/80">
                    Pronóstico del día
                  </h3>
                  {todaySummary && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300/85">
                      Máx {formatTemperature(todaySummary.maxTemp, preferences.tempUnit)} · Mín{' '}
                      {formatTemperature(todaySummary.minTemp, preferences.tempUnit)}
                    </span>
                  )}
                </div>

                <div
                  data-testid="daily-forecast-unified"
                  className="rounded-[22px] liquid-glass-panel overflow-hidden"
                >
                  {todaySummary && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-900/6 dark:border-white/8 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                        <Droplets className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38A8FF]" />
                        Pico de lluvia: {todaySummary.peakProbPct}% a las {todaySummary.peakHourLabel}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                        Acumulado: {todaySummary.totalMm.toFixed(1)} mm
                      </span>
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <div className="inline-flex min-w-full divide-x divide-slate-900/[0.06] dark:divide-white/[0.08]">
                      {dayHours.map((h, idx) => {
                        const rainHeight = Math.max(8, Math.min(100, h.precipitationProbPct));
                        return (
                          <div
                            key={h.time}
                            className={`flex-1 min-w-[66px] px-2.5 py-3 flex flex-col items-center gap-1.5 ${
                              idx === 0 ? 'bg-[#007AFF]/[0.06] dark:bg-[#38A8FF]/[0.09]' : ''
                            }`}
                          >
                            <span className="text-[11px] font-semibold font-mono tabular-nums text-slate-600 dark:text-slate-300/85">
                              {idx === 0 ? 'Ahora' : h.time.slice(11, 16)}
                            </span>
                            <SmallWeatherIcon code={h.weatherCode} />
                            <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                              {formatTemperature(h.temperatureC, preferences.tempUnit)}
                            </span>
                            <div className="w-full flex flex-col items-center gap-1 pt-0.5">
                              <div className="w-1.5 h-7 rounded-full bg-slate-900/[0.08] dark:bg-white/[0.1] overflow-hidden flex items-end">
                                <div
                                  className="w-full rounded-full bg-[#007AFF] dark:bg-[#38A8FF] transition-all"
                                  style={{ height: `${rainHeight}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-mono tabular-nums font-semibold text-[#007AFF] dark:text-[#38A8FF]">
                                {h.precipitationProbPct}%
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Mapa de pronóstico en radar de nubes con botón para correrlo */}
              <CloudRadarForecastMap
                radar={radar}
                center={center}
                locationLabel={locationLabel}
                theme={preferences.theme}
                onRefreshRadar={onRefreshRadar}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
