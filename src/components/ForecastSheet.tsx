import React from 'react';
import { Cloud, CloudDrizzle, CloudLightning, CloudRain, Droplets, Sun, X } from 'lucide-react';
import type { ForecastResponse, UserPreferences } from '../types/weather';
import { formatTemperature } from '../utils/weatherLogic';

interface ForecastSheetProps {
  open: boolean;
  onClose: () => void;
  forecast: ForecastResponse | null;
  loading: boolean;
  preferences: UserPreferences;
  locationLabel: string;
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
  loading,
  preferences,
  locationLabel,
}) => {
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
      <div className="w-full max-w-[460px] max-h-[86vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 sm:hidden" />

        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div>
            <h2
              id="forecast-sheet-title"
              className="text-[19px] leading-tight font-bold text-slate-900 dark:text-white font-display"
            >
              Pronóstico de lluvia
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300/80 mt-0.5">{locationLabel}</p>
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

        <div className="overflow-y-auto px-5 pb-5 space-y-5">
          {loading || !forecast ? (
            <div className="space-y-3">
              <div className="h-24 rounded-[22px] liquid-glass-panel animate-pulse" />
              <div className="h-44 rounded-[22px] liquid-glass-panel animate-pulse" />
            </div>
          ) : (
            <>
              {/* Próximas horas */}
              <div className="space-y-2.5">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/80 px-0.5">
                  Próximas horas
                </h3>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {forecast.hourly.slice(0, 12).map((h) => (
                    <div
                      key={h.time}
                      className="min-w-[70px] rounded-2xl liquid-glass-panel p-2.5 flex flex-col items-center gap-1.5 shrink-0"
                    >
                      <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300/85">
                        {h.time.slice(11, 16)}
                      </span>
                      <SmallWeatherIcon code={h.weatherCode} />
                      <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatTemperature(h.temperatureC, preferences.tempUnit)}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-[#007AFF] dark:text-[#38A8FF] inline-flex items-center gap-0.5">
                        <Droplets className="w-3 h-3" />
                        {h.precipitationProbPct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Próximos 7 días */}
              <div className="space-y-2.5">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/80 px-0.5">
                  Próximos 7 días
                </h3>
                <div className="rounded-[22px] liquid-glass-panel divide-y divide-slate-900/8 dark:divide-white/10 px-4">
                  {forecast.daily.map((d) => {
                    const dayName = new Date(`${d.date}T12:00:00`).toLocaleDateString('es-CO', {
                      weekday: 'short',
                      day: 'numeric',
                    });
                    return (
                      <div key={d.date} className="py-3 flex items-center justify-between gap-3">
                        <span className="w-20 text-sm font-semibold capitalize text-slate-900 dark:text-white">
                          {dayName}
                        </span>
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <SmallWeatherIcon code={d.weatherCode} />
                          <span className="text-xs font-mono tabular-nums text-[#007AFF] dark:text-[#38A8FF]">
                            {d.precipitationProbMaxPct}% · {d.precipitationSumMm.toFixed(1)} mm
                          </span>
                        </div>
                        <span className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                          {formatTemperature(d.tempMaxC, preferences.tempUnit)} /{' '}
                          <span className="text-slate-500 dark:text-slate-400 font-normal">
                            {formatTemperature(d.tempMinC, preferences.tempUnit)}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
