import React, { useState } from 'react';
import {
  Calendar,
  Check,
  Heart,
  MapPin,
  Plus,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import {
  createCommunityRide,
  deleteCommunityRide,
  publishCommunityCheckIn,
  toggleCommunityPostLike,
  toggleCommunityRideJoin,
  type MotoPassportState,
  type RideDifficulty,
} from '../utils/passportLogic';
import {
  formatDecimalEs,
  formatVehicleSummaryTitle,
  isVehicleRegistered,
  type VehicleProfileState,
} from '../utils/vehicleLogic';

interface CommunitySectionProps {
  passportState: MotoPassportState;
  vehicleState: VehicleProfileState;
  onChangePassport: (next: MotoPassportState) => void;
}

export const CommunitySection: React.FC<CommunitySectionProps> = ({
  passportState,
  vehicleState,
  onChangePassport,
}) => {
  const [showCreateRide, setShowCreateRide] = useState(false);
  const [rideTitle, setRideTitle] = useState('');
  const [rideDate, setRideDate] = useState('Domingo');
  const [rideTime, setRideTime] = useState('7:00 a. m.');
  const [meetingPoint, setMeetingPoint] = useState('');
  const [destinationName, setDestinationName] = useState(
    passportState.places[0]?.name ?? 'Alto de Patios'
  );
  const [difficulty, setDifficulty] = useState<RideDifficulty>('Suave');
  const [rideNotes, setRideNotes] = useState('');
  const [rideError, setRideError] = useState<string | null>(null);

  // Quick share check-in post
  const [showShareForm, setShowShareForm] = useState(false);
  const [sharePlace, setSharePlace] = useState(
    passportState.places.find((p) => p.visited)?.name ?? passportState.places[0]?.name ?? 'Alto de Patios'
  );
  const [shareNote, setShareNote] = useState('');
  const [shareError, setShareError] = useState<string | null>(null);

  const bikeLabel = isVehicleRegistered(vehicleState.vehicle)
    ? formatVehicleSummaryTitle(vehicleState.vehicle)
    : 'Motocicleta';

  const handleCreateRide = (e: React.FormEvent) => {
    e.preventDefault();
    if (rideTitle.trim().length < 4) {
      setRideError('Escribe un título para la rodada grupal.');
      return;
    }
    if (meetingPoint.trim().length < 3) {
      setRideError('Indica el punto de encuentro.');
      return;
    }

    const next = createCommunityRide(passportState, {
      title: rideTitle,
      dateLabel: rideDate,
      timeLabel: rideTime,
      meetingPoint,
      destinationName,
      difficulty,
      notes: rideNotes,
    });
    onChangePassport(next);
    setRideTitle('');
    setMeetingPoint('');
    setRideNotes('');
    setRideError(null);
    setShowCreateRide(false);
  };

  const handlePublishCheckIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (shareNote.trim().length < 4) {
      setShareError('Cuéntale a la comunidad cómo está la vía o el clima.');
      return;
    }
    const lastRideKm = passportState.rodadasHistory[0]?.distanceKm ?? 24.5;
    const next = publishCommunityCheckIn(passportState, {
      placeName: sharePlace,
      note: shareNote,
      km: lastRideKm,
      bikeLabel,
    });
    onChangePassport(next);
    setShareNote('');
    setShareError(null);
    setShowShareForm(false);
  };

  return (
    <div className="space-y-5">
      {/* 1. Próximas rodadas grupales */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
              Rodadas de la comunidad
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-300/80">
              Súmate a un parche o convoca tu próxima salida
            </p>
          </div>
          <button
            type="button"
            aria-expanded={showCreateRide}
            onClick={() => {
              setRideError(null);
              setShowCreateRide((v) => !v);
            }}
            className="min-h-[36px] px-3 rounded-full liquid-glass-blue text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {showCreateRide ? 'Cerrar' : 'Convocar'}
          </button>
        </div>

        {showCreateRide && (
          <form
            onSubmit={handleCreateRide}
            className="rounded-2xl liquid-glass-panel p-3.5 space-y-2.5"
          >
            <div>
              <label
                htmlFor="comm-ride-title"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Nombre de la rodada
              </label>
              <input
                id="comm-ride-title"
                type="text"
                maxLength={70}
                value={rideTitle}
                onChange={(e) => setRideTitle(e.target.value)}
                placeholder="Ej. Café dominguero en Guatavita"
                className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="comm-ride-date"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Día
                </label>
                <input
                  id="comm-ride-date"
                  type="text"
                  maxLength={24}
                  value={rideDate}
                  onChange={(e) => setRideDate(e.target.value)}
                  placeholder="Ej. Domingo"
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="comm-ride-time"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Hora salida
                </label>
                <input
                  id="comm-ride-time"
                  type="text"
                  maxLength={18}
                  value={rideTime}
                  onChange={(e) => setRideTime(e.target.value)}
                  placeholder="Ej. 7:00 a. m."
                  className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="comm-ride-meeting"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Punto de encuentro
              </label>
              <input
                id="comm-ride-meeting"
                type="text"
                maxLength={70}
                value={meetingPoint}
                onChange={(e) => setMeetingPoint(e.target.value)}
                placeholder="Ej. Bomba Terpel Calle 85 con 7ª"
                className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="comm-ride-dest"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Destino
                </label>
                <select
                  id="comm-ride-dest"
                  value={destinationName}
                  onChange={(e) => setDestinationName(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                >
                  {passportState.places.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="comm-ride-diff"
                  className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
                >
                  Ritmo
                </label>
                <select
                  id="comm-ride-diff"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as RideDifficulty)}
                  className="w-full h-9 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                >
                  <option value="Suave">Suave</option>
                  <option value="Media">Media</option>
                  <option value="Exigente">Exigente</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="comm-ride-notes"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Recomendaciones (opcional)
              </label>
              <input
                id="comm-ride-notes"
                type="text"
                maxLength={120}
                value={rideNotes}
                onChange={(e) => setRideNotes(e.target.value)}
                placeholder="Ej. Todas las cilindradas, llevar impermeable"
                className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
              />
            </div>

            {rideError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {rideError}
              </p>
            )}

            <button
              type="submit"
              className="w-full min-h-[38px] rounded-full liquid-glass-blue text-white text-xs font-semibold"
            >
              Publicar rodada grupal
            </button>
          </form>
        )}

        <ul className="space-y-2.5">
          {passportState.communityRides.map((ride) => (
            <li
              key={ride.id}
              data-testid={`community-ride-${ride.id}`}
              className="rounded-2xl liquid-glass-panel p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white font-display leading-snug">
                    {ride.title}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300/85 mt-0.5">
                    {ride.organizer} · Ritmo {ride.difficulty}
                  </p>
                </div>
                {ride.isUserCreated && (
                  <button
                    type="button"
                    onClick={() => onChangePassport(deleteCommunityRide(passportState, ride.id))}
                    aria-label={`Eliminar convocatoria ${ride.title}`}
                    className="w-8 h-8 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
                <p className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <span>
                    {ride.dateLabel} · {ride.timeLabel}
                  </span>
                </p>
                <p className="flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  <span>
                    Encuentro: {ride.meetingPoint} · Destino: {ride.destinationName}
                  </span>
                </p>
              </div>

              {ride.notes && (
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {ride.notes}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 tabular-nums">
                  <Users className="w-3.5 h-3.5 text-sky-500" />
                  {ride.ridersCount} moteros confirmados
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangePassport(toggleCommunityRideJoin(passportState, ride.id))
                  }
                  aria-pressed={ride.joined}
                  className={`min-h-[34px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                    ride.joined
                      ? 'liquid-glass-emerald text-white'
                      : 'liquid-glass-chip text-slate-900 dark:text-white'
                  }`}
                >
                  {ride.joined ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Apuntado
                    </>
                  ) : (
                    'Me apunto'
                  )}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* 2. Bitácora motera de la comunidad */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
              Bitácora de moteros
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-300/80">
              Estado de las rutas y sellos recientes
            </p>
          </div>
          <button
            type="button"
            aria-expanded={showShareForm}
            onClick={() => {
              setShareError(null);
              setShowShareForm((v) => !v);
            }}
            className="min-h-[34px] px-3 rounded-full liquid-glass-chip text-xs font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            {showShareForm ? 'Cerrar' : 'Publicar'}
          </button>
        </div>

        {showShareForm && (
          <form
            onSubmit={handlePublishCheckIn}
            className="rounded-2xl liquid-glass-panel p-3.5 space-y-2.5"
          >
            <div>
              <label
                htmlFor="share-checkin-place"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Lugar visitado
              </label>
              <select
                id="share-checkin-place"
                value={sharePlace}
                onChange={(e) => setSharePlace(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
              >
                {passportState.places.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="share-checkin-note"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Reporte de vía o clima
              </label>
              <input
                id="share-checkin-note"
                type="text"
                maxLength={160}
                value={shareNote}
                onChange={(e) => setShareNote(e.target.value)}
                placeholder="Ej. Pavimento seco y buen ambiente en el mirador"
                className="w-full h-9 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
              />
            </div>
            {shareError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {shareError}
              </p>
            )}
            <button
              type="submit"
              className="w-full min-h-[36px] rounded-full liquid-glass-blue text-white text-xs font-semibold"
            >
              Compartir en bitácora
            </button>
          </form>
        )}

        <ul className="space-y-2.5">
          {passportState.communityFeed.map((post) => (
            <li
              key={post.id}
              className="rounded-2xl liquid-glass-panel p-3.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {post.riderName}{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      · {post.bikeLabel}
                    </span>
                  </p>
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    Sello en {post.placeName} · {formatDecimalEs(post.km, 1)} km · {post.timeLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangePassport(toggleCommunityPostLike(passportState, post.id))
                  }
                  aria-pressed={post.liked}
                  aria-label={`Apoyar publicación de ${post.riderName}`}
                  className={`min-h-[32px] px-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 tabular-nums shrink-0 ${
                    post.liked
                      ? 'bg-rose-500/18 text-rose-600 dark:text-rose-300 border border-rose-500/30'
                      : 'liquid-glass-chip text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${post.liked ? 'fill-current' : ''}`} />
                  {post.likes}
                </button>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                {post.note}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
