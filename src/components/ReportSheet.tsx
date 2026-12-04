import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  Send,
  Shield,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import type { CitizenReport, CitizenReportType, LocalityOption } from '../types/weather';
import { isSafeReportPhotoDataUrl, validateCitizenReportInput } from '../utils/weatherLogic';
import {
  QUICK_REPORT_CATEGORIES,
  buildQuickReportDescription,
  formatRelativeTimeEs,
  getReportCategoryConfig,
  getReportTypeLabel,
  type ReportCategoryConfig,
} from '../utils/reportCatalog';
import { ReportCategoryIcon } from './ReportCategoryIcon';

interface ReportSheetProps {
  open: boolean;
  onClose: () => void;
  reports: CitizenReport[];
  localities: LocalityOption[];
  activeLocality: LocalityOption;
  liveCoords?: { lat: number; lng: number } | null;
  onSubmitReport: (payload: {
    type: CitizenReportType;
    subtype?: string | null;
    description: string;
    locality: string;
    latitude: number;
    longitude: number;
    protectLocation: boolean;
    photoDataUrl: string | null;
  }) => Promise<void>;
  onConfirmReport?: (id: string) => Promise<void> | void;
  onDeleteReport?: (id: string) => Promise<void> | void;
}

type SheetStep = 'grid' | 'detail' | 'feed';

export const ReportSheet: React.FC<ReportSheetProps> = ({
  open,
  onClose,
  reports,
  localities,
  activeLocality,
  liveCoords,
  onSubmitReport,
  onConfirmReport,
  onDeleteReport,
}) => {
  const [step, setStep] = useState<SheetStep>('grid');
  const [selectedCategory, setSelectedCategory] = useState<ReportCategoryConfig | null>(null);
  const [selectedSubtypeId, setSelectedSubtypeId] = useState<string>('');
  const [localityId, setLocalityId] = useState<string>(activeLocality.id);
  const [customNote, setCustomNote] = useState('');
  const [protectLocation, setProtectLocation] = useState(true);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedIds, setConfirmedIds] = useState<Record<string, boolean>>({});

  // Keep active locality synced when sheet opens
  useEffect(() => {
    if (open) {
      setLocalityId(activeLocality.id);
      setError(null);
    } else {
      // Reset to the immediate "¿Qué ves?" grid next time it opens
      setStep('grid');
      setSelectedCategory(null);
      setCustomNote('');
      setPhotoDataUrl(null);
      setError(null);
    }
  }, [open, activeLocality.id]);

  const activeLocObj = useMemo(
    () => localities.find((l) => l.id === localityId) ?? activeLocality,
    [localities, localityId, activeLocality]
  );

  if (!open) return null;

  const handleSelectCategory = (cat: ReportCategoryConfig) => {
    setSelectedCategory(cat);
    setSelectedSubtypeId(cat.subtypes[0]?.id ?? '');
    setCustomNote('');
    setPhotoDataUrl(null);
    setError(null);
    setStep('detail');
  };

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

  const handleQuickSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedCategory || submitting) return;

    const chosenSubtype =
      selectedCategory.subtypes.find((s) => s.id === selectedSubtypeId) ??
      selectedCategory.subtypes[0];
    const effectiveType: CitizenReportType = chosenSubtype?.mappedType ?? selectedCategory.id;
    const finalDescription = buildQuickReportDescription({
      categoryId: selectedCategory.id,
      subtypeLabel: chosenSubtype?.label ?? null,
      locality: activeLocObj.name,
      customNote,
    });

    const validation = validateCitizenReportInput({
      type: effectiveType,
      description: finalDescription,
      locality: activeLocObj.name,
      photoDataUrl,
    });
    if (!validation.valid) {
      setError(validation.error ?? 'Revisa los datos del reporte.');
      return;
    }

    const useLiveGps = Boolean(liveCoords) && localityId === activeLocality.id;
    const lat = useLiveGps && liveCoords ? liveCoords.lat : activeLocObj.latitude;
    const lng = useLiveGps && liveCoords ? liveCoords.lng : activeLocObj.longitude;

    setError(null);
    setSubmitting(true);
    try {
      await onSubmitReport({
        type: effectiveType,
        subtype: chosenSubtype?.label ?? null,
        description: finalDescription,
        locality: activeLocObj.name,
        latitude: lat,
        longitude: lng,
        protectLocation,
        photoDataUrl,
      });
      setCustomNote('');
      setPhotoDataUrl(null);
      onClose();
    } catch {
      setError('No se pudo enviar el reporte. Intenta nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmClick = async (id: string) => {
    if (confirmedIds[id]) return;
    setConfirmedIds((prev) => ({ ...prev, [id]: true }));
    await onConfirmReport?.(id);
  };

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
      <div className="w-full max-w-[460px] safe-sheet-shell flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        {/* Top drag handle */}
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2.5 shrink-0">
          {step === 'detail' && selectedCategory ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setStep('grid');
                  setError(null);
                }}
                aria-label="Volver a categorías"
                className="w-9 h-9 rounded-full liquid-glass-chip text-slate-800 dark:text-white flex items-center justify-center shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h2
                  id="citizen-report-title"
                  className="text-[20px] leading-tight font-bold text-slate-900 dark:text-white font-display truncate"
                >
                  {selectedCategory.label}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300/80 truncate">
                  {activeLocObj.name}
                  {liveCoords && localityId === activeLocality.id ? ' · GPS activo' : ''}
                </p>
              </div>
            </div>
          ) : step === 'feed' ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setStep('grid')}
                aria-label="Volver a ¿Qué ves?"
                className="w-9 h-9 rounded-full liquid-glass-chip text-slate-800 dark:text-white flex items-center justify-center shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h2
                  id="citizen-report-title"
                  className="text-[20px] leading-tight font-bold text-slate-900 dark:text-white font-display truncate"
                >
                  Reportes recientes
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300/80">
                  {reports.length} activos en la comunidad
                </p>
              </div>
            </div>
          ) : (
            <h2
              id="citizen-report-title"
              className="text-[24px] leading-tight font-extrabold tracking-tight text-slate-900 dark:text-white font-display"
            >
              ¿Qué ves?
            </h2>
          )}

          <div className="flex items-center gap-2 shrink-0">
            {step === 'grid' && (
              <button
                type="button"
                onClick={() => setStep('feed')}
                data-testid="open-recent-reports-btn"
                className="h-9 px-3 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-white/90 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                <span>Recientes ({reports.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar reportes"
              className="w-9 h-9 flex items-center justify-center rounded-full liquid-glass-chip text-slate-700 dark:text-white/85 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* STEP 1: Iconic 3-Column Liquid Glass Circular "¿Qué ves?" Grid */}
        {step === 'grid' && (
          <div className="overflow-y-auto px-5 pt-2 pb-6">
            <div
              className="grid grid-cols-3 gap-x-3 sm:gap-x-5 gap-y-5 sm:gap-y-6"
              data-testid="quick-report-grid"
            >
              {QUICK_REPORT_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`report-cat-${cat.id}`}
                  onClick={() => handleSelectCategory(cat)}
                  className="group flex flex-col items-center gap-2 rounded-2xl py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] transition-transform active:scale-95"
                >
                  <span className="w-[76px] h-[76px] sm:w-[84px] sm:h-[84px] rounded-full liquid-glass-chip flex items-center justify-center transition-all group-hover:scale-[1.03]">
                    <ReportCategoryIcon
                      type={cat.id}
                      className="w-[50px] h-[50px] sm:w-[54px] sm:h-[54px] transition-transform duration-150 group-hover:scale-105"
                    />
                  </span>
                  <span className="text-[12.5px] sm:text-[13px] font-bold leading-tight text-slate-900 dark:text-white/95 text-center max-w-[108px]">
                    {cat.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* STEP 2: Ultra-Fast 1-Tap Subtype Selection + Instant Send in Liquid Glass */}
        {step === 'detail' && selectedCategory && (
          <form onSubmit={handleQuickSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="overflow-y-auto px-5 pt-2 pb-4 space-y-4">
              {/* Hero Icon Preview */}
              <div className="flex flex-col items-center pt-1 pb-1">
                <div className="w-[88px] h-[88px] rounded-full liquid-glass-chip flex items-center justify-center">
                  <ReportCategoryIcon type={selectedCategory.id} className="w-[58px] h-[58px]" />
                </div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300/80 mt-2">
                  Toca el detalle y envía en 1 toque
                </p>
              </div>

              {/* 1-Tap Liquid Glass Subtype Tiles */}
              <div
                className="grid grid-cols-2 gap-2.5"
                role="radiogroup"
                aria-label={`Detalle de ${selectedCategory.label}`}
              >
                {selectedCategory.subtypes.map((sub) => {
                  const active = selectedSubtypeId === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`report-subtype-${sub.id}`}
                      onClick={() => setSelectedSubtypeId(sub.id)}
                      className={`min-h-[58px] px-3.5 py-2.5 rounded-[18px] text-left transition-all active:scale-[0.98] flex items-center justify-between gap-2 ${
                        active ? 'liquid-glass-tile-active' : 'liquid-glass-tile'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-bold text-slate-900 dark:text-white leading-snug truncate">
                          {sub.label}
                        </p>
                        {sub.detailHint && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300/80 truncate mt-0.5">
                            {sub.detailHint}
                          </p>
                        )}
                      </div>
                      {active && (
                        <span className="w-5 h-5 rounded-full liquid-glass-blue text-white flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5 stroke-[2.6]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Optional 1-line comment (NOT required) */}
              <div>
                <label htmlFor="quick-report-note" className="sr-only">
                  Nota opcional
                </label>
                <input
                  id="quick-report-note"
                  type="text"
                  maxLength={240}
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder={`${selectedCategory.notePlaceholder} (opcional)`}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl liquid-glass-input text-sm text-slate-900 dark:text-white placeholder:text-slate-500/85 dark:placeholder:text-slate-300/70 focus:outline-none"
                />
              </div>

              {/* Compact Location + Photo + Privacy Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[155px]">
                  <MapPin className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    aria-label="Localidad del reporte"
                    value={localityId}
                    onChange={(e) => setLocalityId(e.target.value)}
                    className="w-full min-h-[40px] pl-8 pr-3 rounded-full liquid-glass-input text-xs font-semibold text-slate-800 dark:text-white focus:outline-none"
                  >
                    {localities.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.city})
                      </option>
                    ))}
                  </select>
                </div>

                <label
                  htmlFor="quick-report-photo"
                  className="min-h-[40px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{photoDataUrl ? 'Foto lista' : 'Foto'}</span>
                  <input
                    id="quick-report-photo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePhotoChange}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setProtectLocation((v) => !v)}
                  aria-pressed={protectLocation}
                  className={`min-h-[40px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                    protectLocation
                      ? 'liquid-glass-emerald text-white'
                      : 'liquid-glass-chip text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>{protectLocation ? 'GPS aprox.' : 'GPS exacto'}</span>
                </button>
              </div>

              {isSafeReportPhotoDataUrl(photoDataUrl) && (
                <div className="relative w-28 h-20 rounded-2xl overflow-hidden border border-slate-900/12 dark:border-white/15">
                  <img
                    src={photoDataUrl}
                    alt="Vista previa del reporte"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotoDataUrl(null)}
                    aria-label="Quitar fotografía"
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/80 text-white flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {error && (
                <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              )}
            </div>

            {/* Sticky Bottom 1-Tap Send Bar */}
            <div className="px-5 py-4 border-t border-slate-900/10 dark:border-white/12 flex items-center gap-2.5 shrink-0 pb-safe">
              <button
                type="button"
                onClick={() => setStep('grid')}
                className="min-h-[46px] px-4 rounded-full liquid-glass-chip text-sm font-semibold text-slate-800 dark:text-white whitespace-nowrap"
              >
                Cambiar
              </button>
              <button
                type="submit"
                disabled={submitting}
                data-testid="submit-quick-report-btn"
                className="flex-1 min-h-[46px] px-5 rounded-full liquid-glass-blue disabled:opacity-60 text-white text-[15px] font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Enviando...' : 'Enviar reporte'}</span>
              </button>
            </div>
          </form>
        )}

        {/* STEP 3: Recent Community Reports Feed in Liquid Glass */}
        {step === 'feed' && (
          <div className="flex flex-col flex-1 min-h-0">
            <div className="overflow-y-auto px-5 pt-2 pb-4 space-y-2.5">
              {reports.length === 0 ? (
                <div className="rounded-[22px] liquid-glass-panel py-10 px-4 text-center space-y-2">
                  <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto" />
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Sin incidentes reportados todavía
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300/80">
                    Toca “Nuevo reporte” para avisar a otros conductores y moteros.
                  </p>
                </div>
              ) : (
                reports.map((rep) => {
                  const cat = getReportCategoryConfig(rep.type);
                  const alreadyConfirmed = Boolean(confirmedIds[rep.id]);
                  return (
                    <article
                      key={rep.id}
                      data-testid="recent-report-item"
                      className="rounded-[22px] liquid-glass-panel p-3.5 flex items-start gap-3"
                    >
                      <div className="w-12 h-12 rounded-full liquid-glass-chip flex items-center justify-center shrink-0">
                        <ReportCategoryIcon type={rep.type} className="w-9 h-9" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-white leading-tight truncate">
                              {getReportTypeLabel(rep.type, rep.subtype)}
                            </p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300/80 mt-0.5">
                              {rep.locality} · {formatRelativeTimeEs(rep.createdAt)}
                            </p>
                          </div>
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
                            style={{ backgroundColor: cat.accentColor }}
                            aria-hidden="true"
                          />
                        </div>

                        <p className="text-[13px] text-slate-700 dark:text-slate-200 leading-snug">
                          {rep.description}
                        </p>

                        {isSafeReportPhotoDataUrl(rep.photoDataUrl) && (
                          <img
                            src={rep.photoDataUrl}
                            alt={`Evidencia de ${getReportTypeLabel(rep.type, rep.subtype)}`}
                            className="w-full max-h-40 object-cover rounded-xl border border-slate-900/10 dark:border-white/14"
                          />
                        )}

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleConfirmClick(rep.id)}
                            disabled={alreadyConfirmed}
                            className={`min-h-[34px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                              alreadyConfirmed
                                ? 'liquid-glass-blue text-white'
                                : 'liquid-glass-chip text-slate-800 dark:text-white/90'
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span>
                              {alreadyConfirmed ? 'Confirmado' : 'Sigue ahí'} ({rep.confirmations ?? 1})
                            </span>
                          </button>

                          {onDeleteReport && (
                            <button
                              type="button"
                              onClick={() => onDeleteReport(rep.id)}
                              aria-label={`Eliminar reporte ${getReportTypeLabel(rep.type, rep.subtype)}`}
                              className="min-h-[34px] px-2.5 rounded-full text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 inline-flex items-center gap-1 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Eliminar</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-900/10 dark:border-white/12 shrink-0 pb-safe">
              <button
                type="button"
                onClick={() => setStep('grid')}
                className="w-full min-h-[46px] rounded-full liquid-glass-blue text-white text-sm font-bold active:scale-[0.98] transition-all"
              >
                + Nuevo reporte rápido
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
