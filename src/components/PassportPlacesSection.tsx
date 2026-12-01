import React, { useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Compass,
  Edit3,
  LocateFixed,
  MapPin,
  Mountain,
  Navigation,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  addCustomPassportPlace,
  evaluateRiderRank,
  formatDistanceMetersEs,
  haversineDistanceMeters,
  PLACE_CATEGORY_LABELS,
  removePassportPlace,
  resetPlaceVisited,
  type MotoPassportState,
  type PassportPlace,
  type PlaceCategory,
  type RideDifficulty,
} from '../utils/passportLogic';
import {
  formatDecimalEs,
  formatShortDisplayDate,
  formatVehicleSummaryTitle,
  isVehicleRegistered,
  type VehicleProfileState,
} from '../utils/vehicleLogic';

type PlaceFilter = 'all' | 'pending' | 'visited';

export type RodadaGpsStatus = 'idle' | 'locating' | 'tracking' | 'error';

interface PassportPlacesSectionProps {
  passportState: MotoPassportState;
  vehicleState: VehicleProfileState;
  liveCoords: { lat: number; lng: number } | null;
  fallbackCoords: { lat: number; lng: number };
  gpsActive: boolean;
  rodadaGpsStatus: RodadaGpsStatus;
  rodadaGpsError: string | null;
  onChangePassport: (next: MotoPassportState) => void;
  onStartRodada: (options?: { title?: string; targetPlaceId?: string | null }) => void;
  onFinishRodada: () => void;
  onVerifyPlaceGps: (place: PassportPlace) => {
    checkedIn: boolean;
    message: string;
  };
  onGoToRodadasTab: () => void;
}

export const PassportPlacesSection: React.FC<PassportPlacesSectionProps> = ({
  passportState,
  vehicleState,
  liveCoords,
  fallbackCoords,
  gpsActive,
  rodadaGpsStatus,
  rodadaGpsError,
  onChangePassport,
  onStartRodada,
  onFinishRodada,
  onVerifyPlaceGps,
  onGoToRodadasTab,
}) => {
  const [filter, setFilter] = useState<PlaceFilter>('all');
  const [editingRider, setEditingRider] = useState(false);
  const [riderNameInput, setRiderNameInput] = useState(passportState.riderName);
  const [riderClubInput, setRiderClubInput] = useState(passportState.riderClub);

  // Add custom place form state
  const [showAddPlace, setShowAddPlace] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRegion, setNewRegion] = useState('');
  const [newCategory, setNewCategory] = useState<PlaceCategory>('mirador');
  const [newDifficulty, setNewDifficulty] = useState<RideDifficulty>('Suave');
  const [newLat, setNewLat] = useState('');
  const [newLng, setNewLng] = useState('');
  const [newAlt, setNewAlt] = useState('2600');
  const [newDesc, setNewDesc] = useState('');
  const [placeFormError, setPlaceFormError] = useState<string | null>(null);

  // Per-place GPS verification feedback
  const [checkFeedback, setCheckFeedback] = useState<{
    placeId: string;
    ok: boolean;
    message: string;
  } | null>(null);

  const refCoords = liveCoords ?? fallbackCoords;
  const activeRodada = passportState.activeRodada;
  const isRiding = Boolean(activeRodada?.active);

  const rank = useMemo(
    () =>
      evaluateRiderRank(
        passportState.places,
        passportState.rodadasHistory,
        passportState.activeRodada
      ),
    [passportState.places, passportState.rodadasHistory, passportState.activeRodada]
  );

  const placesWithDistance = useMemo(() => {
    return passportState.places
      .map((place) => ({
        place,
        distanceM: haversineDistanceMeters(
          refCoords.lat,
          refCoords.lng,
          place.latitude,
          place.longitude
        ),
      }))
      .sort((a, b) => {
        if (filter === 'all' && a.place.visited !== b.place.visited) {
          return a.place.visited ? 1 : -1;
        }
        return a.distanceM - b.distanceM;
      });
  }, [passportState.places, refCoords.lat, refCoords.lng, filter]);

  const filteredPlaces = useMemo(() => {
    if (filter === 'pending') return placesWithDistance.filter((item) => !item.place.visited);
    if (filter === 'visited') return placesWithDistance.filter((item) => item.place.visited);
    return placesWithDistance;
  }, [placesWithDistance, filter]);

  const nearestPending = useMemo(
    () => placesWithDistance.find((item) => !item.place.visited) ?? null,
    [placesWithDistance]
  );

  const vehicleRegistered = isVehicleRegistered(vehicleState.vehicle);
  const bikeSubtitle = vehicleRegistered
    ? formatVehicleSummaryTitle(vehicleState.vehicle)
    : 'Registra tu moto en Mi Garage';

  const handleSaveRiderIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = riderNameInput.trim() || 'Motero No me lavo';
    const cleanClub = riderClubInput.trim() || 'Bogotá · Colombia';
    onChangePassport({
      ...passportState,
      riderName: cleanName,
      riderClub: cleanClub,
    });
    setEditingRider(false);
  };

  const handleFillCurrentCoords = () => {
    const src = liveCoords ?? fallbackCoords;
    setNewLat(src.lat.toFixed(5));
    setNewLng(src.lng.toFixed(5));
  };

  const handleAddPlace = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (cleanName.length < 2) {
      setPlaceFormError('Escribe el nombre del lugar por visitar.');
      return;
    }
    const lat = Number(newLat.replace(',', '.'));
    const lng = Number(newLng.replace(',', '.'));
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      setPlaceFormError('Ingresa coordenadas válidas o toca "Usar mi GPS actual".');
      return;
    }

    const alt = Number(newAlt);
    const next = addCustomPassportPlace(passportState, {
      name: cleanName,
      region: newRegion.trim() || 'Cundinamarca',
      category: newCategory,
      difficulty: newDifficulty,
      latitude: lat,
      longitude: lng,
      altitudeM: Number.isFinite(alt) && alt > 0 ? alt : 2600,
      description: newDesc.trim() || undefined,
    });
    onChangePassport(next);
    setNewName('');
    setNewRegion('');
    setNewDesc('');
    setPlaceFormError(null);
    setShowAddPlace(false);
  };

  return (
    <div className="space-y-4">
      {/* 1. Pasaporte Motero Digital Booklet Header */}
      <section className="relative overflow-hidden rounded-[24px] p-4 sm:p-5 bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 dark:from-[#121826] dark:via-[#0f172a] dark:to-[#0c233c] border border-white/15 shadow-[0_14px_34px_rgba(15,23,42,0.34)] text-white space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] font-semibold tracking-wider text-sky-300/90">
              Pasaporte Motero · Nivel {rank.level}
            </p>
            <h3
              data-testid="passport-rider-name"
              className="text-lg font-extrabold font-display tracking-tight text-white truncate"
            >
              {passportState.riderName}
            </h3>
            <p className="text-xs text-slate-300/90 truncate">
              {rank.title} · {passportState.riderClub}
            </p>
            <p className="text-[11px] text-sky-200/80 truncate">{bikeSubtitle}</p>
          </div>

          <button
            type="button"
            onClick={() => {
              setRiderNameInput(passportState.riderName);
              setRiderClubInput(passportState.riderClub);
              setEditingRider((v) => !v);
            }}
            aria-label="Editar datos del pasaporte motero"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 flex items-center justify-center text-white/90 shrink-0 transition-colors"
          >
            {editingRider ? <X className="w-4 h-4" /> : <Edit3 className="w-4 h-4" />}
          </button>
        </div>

        {editingRider && (
          <form
            onSubmit={handleSaveRiderIdentity}
            className="rounded-2xl bg-white/10 border border-white/15 p-3 space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="passport-rider-name-input"
                  className="block text-[11px] font-medium text-sky-100 mb-1"
                >
                  Nombre o apodo motero
                </label>
                <input
                  id="passport-rider-name-input"
                  type="text"
                  maxLength={40}
                  value={riderNameInput}
                  onChange={(e) => setRiderNameInput(e.target.value)}
                  placeholder="Ej. Sergio · Rider"
                  className="w-full h-9 px-3 rounded-xl bg-slate-950/60 border border-white/20 text-xs text-white placeholder:text-slate-400 outline-none focus:border-sky-400"
                />
              </div>
              <div>
                <label
                  htmlFor="passport-rider-club-input"
                  className="block text-[11px] font-medium text-sky-100 mb-1"
                >
                  Ciudad o club
                </label>
                <input
                  id="passport-rider-club-input"
                  type="text"
                  maxLength={40}
                  value={riderClubInput}
                  onChange={(e) => setRiderClubInput(e.target.value)}
                  placeholder="Ej. Bogotá · Club Cerros"
                  className="w-full h-9 px-3 rounded-xl bg-slate-950/60 border border-white/20 text-xs text-white placeholder:text-slate-400 outline-none focus:border-sky-400"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full min-h-[36px] rounded-full liquid-glass-blue text-white text-xs font-semibold"
            >
              Guardar pasaporte
            </button>
          </form>
        )}

        {/* Passport Telemetry Strip (unboxed tabular metrics) */}
        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/12">
          <div>
            <p className="text-[11px] text-slate-300/80">Sellos GPS</p>
            <p
              data-testid="passport-stamps-count"
              className="text-lg font-extrabold font-display tabular-nums text-white leading-tight mt-0.5"
            >
              {rank.visitedCount}
              <span className="text-xs font-semibold text-slate-400">/{rank.totalPlaces}</span>
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-300/80">Km rodados</p>
            <p className="text-lg font-extrabold font-display tabular-nums text-white leading-tight mt-0.5">
              {formatDecimalEs(rank.totalRodadaKm, 1)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-300/80">Rodadas</p>
            <p className="text-lg font-extrabold font-display tabular-nums text-white leading-tight mt-0.5">
              {rank.totalRodadas}
            </p>
          </div>
        </div>

        {/* Stamp Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Award className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              {rank.nextTitle ? `Siguiente rango: ${rank.nextTitle}` : 'Rango máximo alcanzado'}
            </span>
            <span className="font-mono tabular-nums font-semibold text-emerald-300">
              {rank.completionPct}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/12 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${Math.max(rank.completionPct, rank.visitedCount > 0 ? 6 : 0)}%` }}
            />
          </div>
        </div>

        {/* Primary CTA: Salir de rodada (auto-checks places via GPS) */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {!isRiding ? (
            <button
              type="button"
              onClick={() => onStartRodada()}
              data-testid="start-rodada-btn"
              className="flex-1 min-h-[42px] px-4 rounded-full liquid-glass-emerald text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Navigation className="w-4 h-4 shrink-0" />
              Salir de rodada (Auto-chulito GPS)
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onGoToRodadasTab}
                className="flex-1 min-h-[42px] px-4 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                En rodada · {formatDecimalEs(activeRodada?.distanceKm ?? 0, 1)} km
              </button>
              <button
                type="button"
                onClick={onFinishRodada}
                className="min-h-[42px] px-4 rounded-full liquid-glass-red text-white text-xs font-bold whitespace-nowrap"
              >
                Finalizar
              </button>
            </>
          )}
        </div>

        {isRiding && (
          <p className="text-[11px] text-emerald-200/90 leading-snug">
            {rodadaGpsStatus === 'error' && rodadaGpsError
              ? rodadaGpsError
              : nearestPending
                ? `GPS escuchando · Al llegar a ${nearestPending.place.name} (${formatDistanceMetersEs(
                    nearestPending.distanceM
                  )}) se chulea automáticamente.`
                : 'GPS escuchando · Todos los destinos actuales ya están chuleados.'}
          </p>
        )}
      </section>

      {/* 2. Lugares por visitar */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
              Lugares por visitar
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-300/80">
              Se chulean solos por GPS al pasar en rodada
            </p>
          </div>
          <button
            type="button"
            aria-expanded={showAddPlace}
            onClick={() => {
              setPlaceFormError(null);
              if (!showAddPlace && !newLat && !newLng) {
                handleFillCurrentCoords();
              }
              setShowAddPlace((v) => !v);
            }}
            className="min-h-[36px] px-3 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {showAddPlace ? 'Cerrar' : 'Agregar lugar'}
          </button>
        </div>

        {/* Custom Place Form */}
        {showAddPlace && (
          <form
            onSubmit={handleAddPlace}
            className="rounded-2xl liquid-glass-panel p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Nuevo destino del pasaporte
              </p>
              <button
                type="button"
                onClick={handleFillCurrentCoords}
                className="min-h-[30px] px-2.5 rounded-full liquid-glass-chip text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <LocateFixed className="w-3 h-3" />
                Usar mi GPS actual
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="custom-place-name"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Nombre del lugar
                </label>
                <input
                  id="custom-place-name"
                  type="text"
                  maxLength={60}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Mirador El Paraíso"
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="custom-place-region"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Municipio / zona
                </label>
                <input
                  id="custom-place-region"
                  type="text"
                  maxLength={50}
                  value={newRegion}
                  onChange={(e) => setNewRegion(e.target.value)}
                  placeholder="Ej. Subachoque, Cund."
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="custom-place-cat"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Tipo de ruta
                </label>
                <select
                  id="custom-place-cat"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as PlaceCategory)}
                  className="w-full h-9 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                >
                  {Object.entries(PLACE_CATEGORY_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="custom-place-diff"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Dificultad
                </label>
                <select
                  id="custom-place-diff"
                  value={newDifficulty}
                  onChange={(e) => setNewDifficulty(e.target.value as RideDifficulty)}
                  className="w-full h-9 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                >
                  <option value="Suave">Suave</option>
                  <option value="Media">Media</option>
                  <option value="Exigente">Exigente</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="custom-place-lat"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Latitud
                </label>
                <input
                  id="custom-place-lat"
                  type="text"
                  inputMode="decimal"
                  value={newLat}
                  onChange={(e) => setNewLat(e.target.value)}
                  placeholder="4.6669"
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs font-mono tabular-nums text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="custom-place-lng"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Longitud
                </label>
                <input
                  id="custom-place-lng"
                  type="text"
                  inputMode="decimal"
                  value={newLng}
                  onChange={(e) => setNewLng(e.target.value)}
                  placeholder="-74.0114"
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs font-mono tabular-nums text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="custom-place-desc"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Nota o parada clave (opcional)
                </label>
                <input
                  id="custom-place-desc"
                  type="text"
                  maxLength={120}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Ej. Café artesanal y vista al valle"
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>
            </div>

            {placeFormError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {placeFormError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[38px] rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              Guardar lugar en pasaporte
            </button>
          </form>
        )}

        {/* Filter Segmented Control */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-full liquid-glass-chip">
          {(
            [
              { id: 'all', label: `Todos (${passportState.places.length})` },
              {
                id: 'pending',
                label: `Pendientes (${passportState.places.length - rank.visitedCount})`,
              },
              { id: 'visited', label: `Visitados (${rank.visitedCount})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`min-h-[34px] px-2 rounded-full text-[11px] font-semibold transition-all whitespace-nowrap ${
                filter === item.id
                  ? 'liquid-glass-segment-active text-slate-900 dark:text-white'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Places List */}
        {filteredPlaces.length === 0 ? (
          <div className="rounded-2xl liquid-glass-panel p-5 text-center space-y-1.5">
            <Compass className="w-6 h-6 text-sky-500 mx-auto" />
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              {filter === 'visited'
                ? 'Aún no tienes sellos chuleados por GPS'
                : '¡Ya completaste todos los lugares de tu lista!'}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300/80">
              {filter === 'visited'
                ? 'Activa "Salir de rodada" y al pasar cerca de cualquier destino se marcará automáticamente.'
                : 'Agrega nuevos destinos personalizados para seguir sumando sellos.'}
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredPlaces.map(({ place, distanceM }) => {
              const withinRadius = gpsActive && distanceM <= place.checkInRadiusM;
              const isTarget = activeRodada?.targetPlaceId === place.id;
              const feedbackForThis =
                checkFeedback?.placeId === place.id ? checkFeedback : null;

              return (
                <li
                  key={place.id}
                  data-testid={`passport-place-${place.id}`}
                  className="rounded-2xl liquid-glass-panel p-3.5 space-y-2.5"
                >
                  <div className="flex items-start gap-3">
                    {/* Stamp / Chulito Indicator */}
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        place.visited
                          ? 'liquid-glass-emerald text-white'
                          : withinRadius
                            ? 'liquid-glass-blue text-white'
                            : 'liquid-glass-chip text-slate-500 dark:text-slate-300'
                      }`}
                      aria-label={place.visited ? 'Lugar visitado' : 'Lugar pendiente'}
                    >
                      {place.visited ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <MapPin className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-white font-display leading-snug">
                          {place.name}
                        </p>
                        <span className="text-xs font-semibold font-mono tabular-nums text-sky-700 dark:text-sky-300 shrink-0">
                          {formatDistanceMetersEs(distanceM)}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-600 dark:text-slate-300/85 mt-0.5">
                        {place.region} · {PLACE_CATEGORY_LABELS[place.category]} ·{' '}
                        <span className="tabular-nums">{place.altitudeM} m</span> · {place.difficulty}
                      </p>

                      {place.description && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                          {place.description}
                        </p>
                      )}

                      {place.visited && (
                        <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-1.5 inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          Chuleado por GPS
                          {place.visitedAt
                            ? ` · ${formatShortDisplayDate(place.visitedAt.slice(0, 10))}`
                            : ''}
                          {place.visitCount > 1 ? ` · ${place.visitCount} visitas` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Interactive Actions Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {!place.visited && (
                        <button
                          type="button"
                          onClick={() => {
                            const result = onVerifyPlaceGps(place);
                            setCheckFeedback({
                              placeId: place.id,
                              ok: result.checkedIn,
                              message: result.message,
                            });
                          }}
                          className={`min-h-[34px] px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                            withinRadius
                              ? 'liquid-glass-emerald text-white'
                              : 'liquid-glass-chip text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          <LocateFixed className="w-3.5 h-3.5" />
                          {withinRadius ? 'Sellar llegada GPS' : 'Verificar por GPS'}
                        </button>
                      )}

                      {!isRiding && (
                        <button
                          type="button"
                          onClick={() =>
                            onStartRodada({
                              title: `Rodada a ${place.name}`,
                              targetPlaceId: place.id,
                            })
                          }
                          className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Mountain className="w-3.5 h-3.5" />
                          Rodar hacia acá
                        </button>
                      )}

                      {isRiding && isTarget && (
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Destino de esta rodada
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {place.visited && (
                        <button
                          type="button"
                          onClick={() => onChangePassport(resetPlaceVisited(passportState, place.id))}
                          aria-label={`Quitar sello de ${place.name}`}
                          title="Quitar sello"
                          className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {place.isCustom && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangePassport(removePassportPlace(passportState, place.id))
                          }
                          aria-label={`Eliminar lugar ${place.name}`}
                          className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {feedbackForThis && (
                    <p
                      role="status"
                      className={`text-[11px] font-medium ${
                        feedbackForThis.ok
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {feedbackForThis.message}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
