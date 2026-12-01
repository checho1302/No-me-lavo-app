import React, { useState } from 'react';
import { Camera, CheckCircle2, CloudRain, Shield, X } from 'lucide-react';
import type { CitizenReport, LocalityOption } from '../types/weather';
import { isSafeReportPhotoDataUrl, validateCitizenReportInput } from '../utils/weatherLogic';

interface ReportSheetProps {
  open: boolean;
  onClose: () => void;
  reports: CitizenReport[];
  localities: LocalityOption[];
  activeLocality: LocalityOption;
  onSubmitReport: (payload: {
    type: CitizenReport['type'];
    description: string;
    locality: string;
    latitude: number;
    longitude: number;
    protectLocation: boolean;
    photoDataUrl: string | null;
  }) => Promise<void>;
}

const REPORT_TYPES: Array<{ value: CitizenReport['type']; label: string }> = [
  { value: 'lluvia_ligera', label: 'Lluvia ligera' },
  { value: 'lluvia_fuerte', label: 'Lluvia fuerte' },
  { value: 'granizo', label: 'Granizo' },
  { value: 'encharcamiento', label: 'Encharcamiento' },
  { value: 'tormenta', label: 'Tormenta eléctrica' },
];

export const ReportSheet: React.FC<ReportSheetProps> = ({
  open,
  onClose,
  reports,
  localities,
  activeLocality,
  onSubmitReport,
}) => {
  const [type, setType] = useState<CitizenReport['type']>('lluvia_fuerte');
  const [localityId, setLocalityId] = useState(activeLocality.id);
  const [description, setDescription] = useState('');
  const [protectLocation, setProtectLocation] = useState(true);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setPhotoDataUrl(null);
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Solo se admiten imágenes PNG, JPG o WEBP.');
      return;
    }
    if (file.size > 1_200_000) {
      setError('La imagen no puede superar 1.2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (isSafeReportPhotoDataUrl(reader.result)) {
        setPhotoDataUrl(reader.result);
        setError(null);
      } else {
        setPhotoDataUrl(null);
        setError('Solo se admiten imágenes PNG, JPG o WEBP válidas.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const loc = localities.find((l) => l.id === localityId) ?? activeLocality;
    const validation = validateCitizenReportInput({
      type,
      description,
      locality: loc.name,
      photoDataUrl,
    });
    if (!validation.valid) {
      setError(validation.error ?? 'Revisa los datos del reporte.');
      setSuccessMsg(null);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmitReport({
        type,
        description: description.trim(),
        locality: loc.name,
        latitude: loc.latitude,
        longitude: loc.longitude,
        protectLocation,
        photoDataUrl,
      });
      setDescription('');
      setPhotoDataUrl(null);
      setSuccessMsg('Reporte enviado a moderación con protección de ubicación.');
    } catch {
      setError('No se pudo enviar el reporte. Intenta nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const labelForType = (t: CitizenReport['type']) =>
    REPORT_TYPES.find((r) => r.value === t)?.label ?? t;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/15 dark:bg-black/35 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="citizen-report-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[460px] max-h-[88vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div>
            <h2
              id="citizen-report-title"
              className="text-[19px] leading-tight font-bold text-slate-900 dark:text-white font-display"
            >
              Reportar el clima
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300/80 mt-0.5">
              Cuéntanos qué ves donde estás
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar reportes ciudadanos"
            className="w-9 h-9 flex items-center justify-center rounded-full liquid-glass-chip text-slate-700 dark:text-white/85 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 pb-5 space-y-5">
          <form onSubmit={handleSubmit} className="rounded-[22px] liquid-glass-panel p-4 space-y-4">
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                ¿Qué observas en este momento?
              </span>
              <div className="flex flex-wrap gap-2">
                {REPORT_TYPES.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setType(item.value)}
                    className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                      type === item.value
                        ? 'liquid-glass-blue text-white'
                        : 'bg-white/75 dark:bg-white/10 border border-slate-900/8 dark:border-white/14 text-slate-800 dark:text-slate-100 hover:bg-white/95 dark:hover:bg-white/16'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="report-locality"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Localidad o sector
                </label>
                <select
                  id="report-locality"
                  value={localityId}
                  onChange={(e) => setLocalityId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white focus:outline-none"
                >
                  {localities.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.city})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="report-photo"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Foto opcional (PNG/JPG)
                </label>
                <label
                  htmlFor="report-photo"
                  className="min-h-[42px] px-3 rounded-xl border border-dashed border-slate-900/20 dark:border-white/22 bg-white/45 dark:bg-white/[0.06] flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer hover:border-sky-500/70 transition-colors"
                >
                  <Camera className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
                  <span className="truncate">{photoDataUrl ? 'Imagen adjunta lista' : 'Adjuntar evidencia'}</span>
                  <input
                    id="report-photo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePhotoChange}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            {isSafeReportPhotoDataUrl(photoDataUrl) && (
              <div className="relative w-32 h-24 rounded-2xl overflow-hidden border border-slate-900/12 dark:border-white/15 shadow-sm">
                <img src={photoDataUrl} alt="Vista previa de reporte ciudadano" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl(null)}
                  aria-label="Quitar fotografía"
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/80 text-white flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div>
              <label
                htmlFor="report-description"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Descripción breve
              </label>
              <textarea
                id="report-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Lluvia fuerte con visibilidad reducida cerca de la Calle 72..."
                className="w-full p-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white placeholder:text-slate-500/80 dark:placeholder:text-slate-400 focus:outline-none"
              />
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={protectLocation}
                onChange={(e) => setProtectLocation(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-400/60 accent-[#007AFF]"
              />
              <span className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                <strong className="text-slate-900 dark:text-white font-semibold">Proteger ubicación exacta:</strong>{' '}
                redondear coordenadas a una cuadrícula aproximada (~1 km) antes de publicar.
              </span>
            </label>

            {error && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
            {successMsg && (
              <p role="status" className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-full liquid-glass-blue disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap"
            >
              {submitting ? 'Enviando...' : 'Publicar reporte'}
            </button>
          </form>

          {/* Feed */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display px-0.5">
              Reportes recientes de la comunidad ({reports.length})
            </h3>
            <div className="divide-y divide-slate-900/8 dark:divide-white/10 rounded-[22px] liquid-glass-panel overflow-hidden">
              {reports.map((rep) => (
                <article key={rep.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300/80">
                    <div className="flex items-center gap-1.5">
                      <CloudRain className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38A8FF]" />
                      <span className="font-semibold text-slate-900 dark:text-white">{labelForType(rep.type)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{rep.locality}</span>
                    </div>
                    <span className="font-mono tabular-nums text-[11px]">
                      {rep.moderationStatus === 'verificado' ? 'Verificado' : 'En revisión'} ·{' '}
                      {new Date(rep.createdAt).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed">{rep.description}</p>
                  {isSafeReportPhotoDataUrl(rep.photoDataUrl) && (
                    <img
                      src={rep.photoDataUrl}
                      alt={`Evidencia de ${labelForType(rep.type)} en ${rep.locality}`}
                      className="w-full max-h-48 object-cover rounded-xl border border-slate-900/10 dark:border-white/14"
                    />
                  )}
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <Shield className="w-3 h-3 shrink-0" />
                    <span>
                      {rep.locationProtected ? 'Ubicación aproximada' : 'Ubicación reportada'}: {rep.latitude.toFixed(2)}, {rep.longitude.toFixed(2)}
                    </span>
                  </p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
