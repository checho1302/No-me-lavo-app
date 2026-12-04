import React, { useMemo, useState } from 'react';
import { ChevronRight, Droplet, Search, X } from 'lucide-react';
import type { WeatherStation } from '../types/weather';
import { classifySabDailyAccumulation } from '../utils/weatherLogic';

interface StationsListSheetProps {
  open: boolean;
  onClose: () => void;
  stations: WeatherStation[];
  onSelectStation: (station: WeatherStation) => void;
}

export const StationsListSheet: React.FC<StationsListSheetProps> = ({
  open,
  onClose,
  stations,
  onSelectStation,
}) => {
  const [query, setQuery] = useState('');
  const [onlyRaining, setOnlyRaining] = useState(false);

  const bogotaCount = useMemo(
    () => stations.filter((s) => s.city.toLowerCase().includes('bogot')).length,
    [stations]
  );

  const rainingCount = useMemo(
    () =>
      stations.filter(
        (s) =>
          (s.latestReading.accDayMm ?? 0) > 0 ||
          s.latestReading.isRainingNow ||
          (s.latestReading.rainfallMmH ?? 0) > 0
      ).length,
    [stations]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stations
      .filter((s) => {
        if (onlyRaining) {
          const hasRain =
            (s.latestReading.accDayMm ?? 0) > 0 ||
            s.latestReading.isRainingNow ||
            (s.latestReading.rainfallMmH ?? 0) > 0;
          if (!hasRain) return false;
        }
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.locality.toLowerCase().includes(q) ||
          s.city.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.latestReading.accDayMm ?? 0) - (a.latestReading.accDayMm ?? 0));
  }, [stations, query, onlyRaining]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/15 dark:bg-black/35 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stations-sheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[440px] safe-sheet-shell flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 sm:hidden" />

        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div>
            <h2 id="stations-sheet-title" className="text-lg font-bold text-slate-900 dark:text-white font-display leading-tight">
              Estaciones
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300/80 mt-0.5">
              {bogotaCount} estaciones SAB en Bogotá · {rainingCount} con lluvia hoy
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar estaciones"
            className="w-9 h-9 flex items-center justify-center rounded-full liquid-glass-chip text-slate-700 dark:text-white/85 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pb-3.5 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar barrio o estación"
              className="w-full min-h-[42px] pl-10 pr-3 rounded-full liquid-glass-input text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {/* 2-segment Liquid Glass pill toggle matching reference screenshot */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full liquid-glass-chip">
            <button
              type="button"
              onClick={() => setOnlyRaining(false)}
              className={`min-h-[34px] rounded-full text-xs font-semibold transition-all ${
                !onlyRaining
                  ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Todas ({stations.length})
            </button>
            <button
              type="button"
              onClick={() => setOnlyRaining(true)}
              className={`min-h-[34px] rounded-full text-xs font-semibold transition-all ${
                onlyRaining
                  ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Con lluvia ({rainingCount})
            </button>
          </div>
        </div>

        <div className="overflow-y-auto px-3 pb-4">
          <div className="rounded-[22px] liquid-glass-panel divide-y divide-slate-900/8 dark:divide-white/10 overflow-hidden">
            {filtered.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-600 dark:text-slate-300/80">
                No se encontraron estaciones con ese filtro.
              </p>
            ) : (
              filtered.map((st) => {
                const r = st.latestReading;
                const isMaint = st.status === 'maintenance' || r.qualityFlag === 'unavailable';
                const sabScale = classifySabDailyAccumulation(r.accDayMm ?? r.acc24hMm);
                const hasRain =
                  !isMaint &&
                  (Boolean(r.isRainingNow) || (r.accDayMm ?? 0) > 0 || (r.rainfallMmH ?? 0) > 0);
                const dropColor =
                  sabScale.tier === 'low' ? '#007AFF' : sabScale.tier === 'none' ? '#0EA5E9' : sabScale.stroke;

                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectStation(st);
                    }}
                    className="w-full min-h-[64px] px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-900/5 dark:hover:bg-white/[0.07] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          hasRain
                            ? 'bg-white/85 dark:bg-white/12 border border-sky-400/35 shadow-xs'
                            : 'bg-white/60 dark:bg-white/8 border border-slate-900/8 dark:border-white/12'
                        }`}
                        aria-hidden="true"
                      >
                        {hasRain ? (
                          <Droplet
                            className="w-4 h-4"
                            style={{ color: dropColor, fill: 'rgba(56, 189, 248, 0.25)' }}
                          />
                        ) : (
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: isMaint ? '#CBD5E1' : '#8E9EB2' }}
                          />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                          {st.name}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300/80 truncate mt-0.5">
                          {st.locality} · {st.city}
                          {r.isRainingNow ? ' · Lloviendo ahora' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="text-right">
                        <p className="text-[13px] font-bold font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                          {isMaint
                            ? 'Sin dato'
                            : r.accDayMm !== null && r.accDayMm !== undefined
                              ? `${r.accDayMm.toFixed(1)} mm`
                              : `${(r.rainfallMmH ?? 0).toFixed(1)} mm/h`}
                        </p>
                        <p className="text-[10px] text-slate-600 dark:text-slate-300/80 whitespace-nowrap">
                          {isMaint ? 'Mantenimiento' : sabScale.label}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
