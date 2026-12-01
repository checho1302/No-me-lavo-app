import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flag,
  Gauge,
  MapPin,
  Navigation,
  Route,
  Square,
  Trash2,
} from 'lucide-react';
import type { MotoPassportState } from '../utils/passportLogic';
import { formatDecimalEs, formatShortDisplayDate } from '../utils/vehicleLogic';
import type { RodadaGpsStatus } from './PassportPlacesSection';

interface RodadasSectionProps {
  passportState: MotoPassportState;
  rodadaGpsStatus: RodadaGpsStatus;
  rodadaGpsError: string | null;
  liveSpeedKmh: number;
  onStartRodada: (options?: { title?: string; targetPlaceId?: string | null }) => void;
  onFinishRodada: (saveToHistory?: boolean) => void;
  onDeleteRodada: (id: string) => void;
}

function formatElapsedTime(startedAtIso: string, nowMs: number): string {
  const startMs = Date.parse(startedAtIso);
  if (!Number.isFinite(startMs) || nowMs <= startMs) return '00:00';
  const totalSec = Math.floor((nowMs - startMs) / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const RodadasSection: React.FC<RodadasSectionProps> = ({
  passportState,
  rodadaGpsStatus,
  rodadaGpsError,
  liveSpeedKmh,
  onStartRodada,
  onFinishRodada,
  onDeleteRodada,
}) => {
  const activeRodada = passportState.activeRodada;
  const isRiding = Boolean(activeRodada?.active);

  const [titleInput, setTitleInput] = useState('');
  const [targetPlaceId, setTargetPlaceId] = useState<string>('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isRiding) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isRiding]);

  const checkedInPlacesThisRide = activeRodada
    ? activeRodada.checkedInPlaceIds
        .map((id) => passportState.places.find((p) => p.id === id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
    : [];

  const pendingPlaces = passportState.places.filter((p) => !p.visited);

  const handleSubmitStart = (e: React.FormEvent) => {
    e.preventDefault();
    onStartRodada({
      title: titleInput.trim() || undefined,
      targetPlaceId: targetPlaceId || null,
    });
    setTitleInput('');
  };

  return (
    <div className="space-y-4">
      {/* 1. Active Rodada Live Cockpit OR Start Rodada Panel */}
      {isRiding && activeRodada ? (
        <section
          data-testid="active-rodada-panel"
          className="rounded-2xl liquid-glass-panel p-4 space-y-3.5 border border-emerald-500/30"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Rodada GPS en curso
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white font-display truncate mt-0.5">
                {activeRodada.title}
              </h3>
            </div>
            <span className="text-xs font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
              {formatElapsedTime(activeRodada.startedAt, nowMs)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl liquid-glass-tile p-2.5 text-center">
              <p className="text-[11px] text-slate-600 dark:text-slate-300">Recorrido</p>
              <p className="text-base font-extrabold font-display tabular-nums text-slate-900 dark:text-white mt-0.5">
                {formatDecimalEs(activeRodada.distanceKm, 1)} km
              </p>
            </div>
            <div className="rounded-xl liquid-glass-tile p-2.5 text-center">
              <p className="text-[11px] text-slate-600 dark:text-slate-300">Velocidad</p>
              <p className="text-base font-extrabold font-display tabular-nums text-slate-900 dark:text-white mt-0.5">
                {Math.round(liveSpeedKmh)} km/h
              </p>
            </div>
            <div className="rounded-xl liquid-glass-tile p-2.5 text-center">
              <p className="text-[11px] text-slate-600 dark:text-slate-300">Sellos hoy</p>
              <p className="text-base font-extrabold font-display tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                {checkedInPlacesThisRide.length}
              </p>
            </div>
          </div>

          {rodadaGpsStatus === 'error' && rodadaGpsError && (
            <p role="alert" className="text-xs font-medium text-amber-700 dark:text-amber-300">
              {rodadaGpsError}
            </p>
          )}

          {checkedInPlacesThisRide.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Lugares chuleados por GPS en esta rodada:
              </p>
              <ul className="space-y-1">
                {checkedInPlacesThisRide.map((place) => (
                  <li
                    key={place.id}
                    className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{place.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-[11px] text-slate-600 dark:text-slate-300/85 leading-relaxed">
              Puedes cerrar este panel y usar el mapa de lluvia normalmente. Cuando pases por cualquier destino de tu Pasaporte Motero, se chuleará automáticamente por GPS.
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onFinishRodada(true)}
              data-testid="finish-save-rodada-btn"
              className="flex-1 min-h-[40px] px-4 rounded-full liquid-glass-emerald text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Flag className="w-3.5 h-3.5" />
              Finalizar y guardar rodada
            </button>
            <button
              type="button"
              onClick={() => onFinishRodada(false)}
              aria-label="Descartar rodada actual"
              className="min-h-[40px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Square className="w-3 h-3" />
              Descartar
            </button>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl liquid-glass-panel p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Route className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                Iniciar nueva rodada
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300/80">
                Mide distancia, tiempo y chulea tus destinos automáticamente con GPS
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmitStart} className="space-y-2.5">
            <div>
              <label
                htmlFor="rodada-title-input"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Nombre de la rodada (opcional)
              </label>
              <input
                id="rodada-title-input"
                type="text"
                maxLength={60}
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="Ej. Café dominguero en La Calera"
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="rodada-target-place"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Destino objetivo del pasaporte
              </label>
              <select
                id="rodada-target-place"
                value={targetPlaceId}
                onChange={(e) => setTargetPlaceId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
              >
                <option value="">Rodada libre (detecta todos los destinos)</option>
                {pendingPlaces.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.name} · {place.region}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              data-testid="rodadas-tab-start-btn"
              className="w-full min-h-[42px] px-4 rounded-full liquid-glass-emerald text-white text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <Navigation className="w-4 h-4" />
              Salir de rodada con GPS
            </button>
          </form>
        </section>
      )}

      {/* 2. Historial de Rodadas */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
            Historial de rodadas
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {passportState.rodadasHistory.length} registradas
          </span>
        </div>

        {passportState.rodadasHistory.length === 0 ? (
          <div className="rounded-2xl liquid-glass-panel p-4 text-center space-y-1">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Aún no has guardado rodadas
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300/80">
              Inicia una rodada con GPS y al finalizar quedará registrada aquí con tus kilómetros y sellos.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {passportState.rodadasHistory.map((item) => (
              <li
                key={item.id}
                data-testid="rodada-history-item"
                className="rounded-2xl liquid-glass-panel p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white font-display truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300/80 mt-0.5">
                      {formatShortDisplayDate(item.date)}
                      {item.vehicleLabel ? ` · ${item.vehicleLabel}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteRodada(item.id)}
                    aria-label={`Eliminar rodada ${item.title}`}
                    className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Route className="w-3.5 h-3.5 text-sky-500" />
                    {formatDecimalEs(item.distanceKm, 1)} km
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {item.durationMinutes} min
                  </span>
                  {item.avgSpeedKmh > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Gauge className="w-3.5 h-3.5 text-slate-400" />
                      {formatDecimalEs(item.avgSpeedKmh, 1)} km/h
                    </span>
                  )}
                </div>

                {item.visitedPlaceNames.length > 0 && (
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    Sellos GPS: {item.visitedPlaceNames.join(', ')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
