import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Clock,
  MapPin,
  PhoneCall,
  Send,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type { LocalityOption } from '../types/weather';
import {
  getSosCategoryMeta,
  normalizePlate,
  validateSosAlertInput,
  type SosAlert,
  type SosAlertType,
} from '../utils/sosLogic';
import type { SosQuickPreset } from './FunctionWheel';

interface SosSheetProps {
  open: boolean;
  section: SosQuickPreset;
  onClose: () => void;
  alerts: SosAlert[];
  localities: LocalityOption[];
  activeLocality: LocalityOption;
  liveCoords?: { lat: number; lng: number } | null;
  defaultMotorcycle?: string;
  defaultPlate?: string;
  onCreateSos: (payload: {
    type: SosAlertType;
    locality: string;
    latitude: number;
    longitude: number;
    description: string;
    motorcycleModel: string | null;
    plate: string | null;
    contactPhone: string | null;
  }) => Promise<void>;
  onDeleteSos: (id: string) => Promise<void>;
}

interface SectionConfig {
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBgClass: string;
  submitBtnClass: string;
  submitLabel: string;
  descLabel: string;
  descPlaceholder: string;
  listTitle: string;
  emptyText: string;
  quickChips: string[];
}

const SECTION_CONFIG: Record<Exclude<SosQuickPreset, 'activas'>, SectionConfig> = {
  accidente: {
    title: 'SOS · Reportar Accidente',
    subtitle: 'Envía una alerta inmediata a moteros cercanos con tu ubicación',
    icon: AlertTriangle,
    iconBgClass:
      'bg-gradient-to-b from-orange-500 to-red-600 text-white shadow-[0_8px_20px_-4px_rgba(234,88,12,0.55)]',
    submitBtnClass:
      'bg-gradient-to-b from-orange-500 to-red-600 text-white border border-orange-300/50 shadow-[0_10px_24px_-4px_rgba(234,88,12,0.5)] hover:brightness-105',
    submitLabel: 'Enviar reporte de accidente',
    descLabel: 'Detalles del accidente y punto de referencia *',
    descPlaceholder: 'Ej. Caída en piso húmedo sobre la Carrera 7 con Calle 53, necesito apoyo...',
    listTitle: 'Reportes de accidente activos',
    emptyText: 'No hay reportes de accidente activos en este momento.',
    quickChips: [
      'Caída en vía',
      'Choque con vehículo',
      'Necesito ambulancia',
      'Necesito apoyo motero',
    ],
  },
  varada: {
    title: 'SOS · Reportar Varada',
    subtitle: 'Pide apoyo mecánico o combustible a la comunidad motera',
    icon: Wrench,
    iconBgClass:
      'bg-gradient-to-b from-amber-400 to-orange-500 text-white shadow-[0_8px_20px_-4px_rgba(245,158,11,0.55)]',
    submitBtnClass:
      'bg-gradient-to-b from-amber-500 to-orange-600 text-white border border-amber-200/60 shadow-[0_10px_24px_-4px_rgba(245,158,11,0.5)] hover:brightness-105',
    submitLabel: 'Enviar reporte de varada',
    descLabel: '¿Qué falla tiene tu moto y dónde estás? *',
    descPlaceholder: 'Ej. Llanta trasera pinchada en la Autopista Norte con Calle 127...',
    listTitle: 'Reportes de varada activos',
    emptyText: 'No hay reportes de varada activos en este momento.',
    quickChips: [
      'Pinchazo',
      'Sin gasolina',
      'Batería descargada',
      'Cadena rota',
      'Falla mecánica',
    ],
  },
  moto_robada: {
    title: 'SOS · Reportar Moto Robada',
    subtitle: 'Difunde el modelo y la placa de inmediato para alertar a otros moteros',
    icon: Bike,
    iconBgClass:
      'bg-gradient-to-b from-rose-600 to-red-800 text-white shadow-[0_8px_20px_-4px_rgba(225,29,72,0.6)]',
    submitBtnClass: 'liquid-glass-red text-white',
    submitLabel: 'Enviar alerta de moto robada',
    descLabel: 'Detalles del hurto y dirección de fuga *',
    descPlaceholder: 'Ej. Hurtada hace 5 min por Av. Boyacá sentido sur, tiene calcomanías blancas...',
    listTitle: 'Alertas de motos robadas activas',
    emptyText: 'No hay alertas de motos robadas activas en este momento.',
    quickChips: [
      'Hurtada estacionada',
      'Atraco en vía',
      'Huyeron hacia el sur',
      'Huyeron hacia el norte',
    ],
  },
};

function formatRelativeMinutes(iso: string): string {
  const diffMin = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (diffMin < 1) return 'Justo ahora';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const hrs = Math.round(diffMin / 60);
  return `Hace ${hrs} h`;
}

export const SosSheet: React.FC<SosSheetProps> = ({
  open,
  section,
  onClose,
  alerts,
  localities,
  activeLocality,
  liveCoords = null,
  defaultMotorcycle = '',
  defaultPlate = '',
  onCreateSos,
  onDeleteSos,
}) => {
  const [locality, setLocality] = useState(activeLocality.name);
  const [motorcycleModel, setMotorcycleModel] = useState(defaultMotorcycle);
  const [plate, setPlate] = useState(normalizePlate(defaultPlate));
  const [contactPhone, setContactPhone] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLocality(activeLocality.name);
    setDescription('');
    setError(null);
    if (defaultMotorcycle) {
      setMotorcycleModel(defaultMotorcycle);
    }
    if (defaultPlate) {
      setPlate(normalizePlate(defaultPlate));
    }
  }, [open, section, activeLocality.name, defaultMotorcycle, defaultPlate]);

  const filteredAlerts = useMemo(() => {
    if (section === 'activas') return alerts;
    return alerts.filter((a) => a.type === section);
  }, [alerts, section]);

  if (!open) return null;

  const isOverview = section === 'activas';
  const cfg = isOverview ? null : SECTION_CONFIG[section];
  const HeaderIcon = cfg ? cfg.icon : ShieldAlert;

  const selectedLocObj = localities.find((l) => l.name === locality) ?? activeLocality;
  const displayCoords = liveCoords ?? {
    lat: selectedLocObj.latitude,
    lng: selectedLocObj.longitude,
  };

  const handleQuickChip = (chipText: string) => {
    setError(null);
    setDescription((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return `${chipText} en ${locality}. `;
      if (trimmed.toLowerCase().includes(chipText.toLowerCase())) return prev;
      return `${trimmed} · ${chipText}`;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOverview) return;
    const resolvedType: SosAlertType = section;
    const check = validateSosAlertInput({
      type: resolvedType,
      locality,
      description,
      motorcycleModel,
      plate,
      contactPhone,
    });
    if (!check.valid) {
      setError(check.error ?? 'Revisa los datos de tu reporte SOS.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onCreateSos({
        type: resolvedType,
        locality: locality.trim(),
        latitude: displayCoords.lat,
        longitude: displayCoords.lng,
        description: description.trim(),
        motorcycleModel: motorcycleModel.trim() ? motorcycleModel.trim() : null,
        plate: section === 'moto_robada' ? normalizePlate(plate) || null : null,
        contactPhone: contactPhone.trim() ? contactPhone.trim() : null,
      });
      setDescription('');
      if (section === 'moto_robada') {
        setPlate('');
      }
    } catch {
      setError('No se pudo enviar el reporte SOS. Intenta nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 dark:bg-black/70 backdrop-blur-[4px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-sheet-title"
      data-testid={`sos-section-${section}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[500px] safe-sheet-shell flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 sm:hidden" />

        {/* Dedicated Independent Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                cfg ? cfg.iconBgClass : 'liquid-glass-red text-white shadow-md'
              }`}
            >
              <HeaderIcon className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="sos-sheet-title"
                className="text-[19px] leading-tight font-bold text-slate-900 dark:text-white font-display"
              >
                {cfg ? cfg.title : 'Mis solicitudes SOS activas'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300/80 mt-0.5 truncate">
                {cfg ? cfg.subtitle : `${locality} · ${displayCoords.lat.toFixed(4)}, ${displayCoords.lng.toFixed(4)}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar SOS"
            className="w-9 h-9 flex items-center justify-center rounded-full liquid-glass-chip text-slate-700 dark:text-white/85 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto safe-scroll-y px-5 pb-6 space-y-4">
          {/* Compact 123 emergency shortcut bar inside Accidente & Moto robada */}
          {(section === 'accidente' || section === 'moto_robada') && (
            <a
              href="tel:123"
              data-testid="sos-call-123"
              className="flex items-center justify-between gap-3 rounded-[20px] liquid-glass-red px-4 py-2.5 text-white shadow-md"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span className="text-xs font-bold truncate">
                  {section === 'accidente'
                    ? '¿Hay lesionados? Llama de inmediato al 123'
                    : '¿Acaba de ocurrir? Reporta a la Policía en el 123'}
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white text-red-600 text-[11px] font-extrabold shrink-0">
                Llamar 123
              </span>
            </a>
          )}

          {/* Dedicated Report Form for this specific SOS section */}
          {cfg && (
            <form onSubmit={handleSubmit} className="rounded-[22px] liquid-glass-panel p-4 space-y-3.5">
              {/* Quick one-tap chips tailored to this emergency */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/85">
                  Atajos rápidos
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {cfg.quickChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleQuickChip(chip)}
                      className="px-2.5 py-1 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:brightness-105 active:scale-95 transition-all"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>

              {/* Stolen Motorcycle dedicated Plate + Bike fields */}
              {section === 'moto_robada' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="sos-plate-input"
                      className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/85"
                    >
                      Placa de la moto *
                    </label>
                    <input
                      id="sos-plate-input"
                      type="text"
                      value={plate}
                      onChange={(e) => setPlate(normalizePlate(e.target.value))}
                      placeholder="Ej. ABC12D"
                      maxLength={8}
                      className="w-full h-10 px-3 rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-slate-900/12 dark:border-white/15 text-sm font-mono font-bold uppercase tracking-widest text-slate-900 dark:text-white placeholder:font-sans placeholder:font-normal placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-red-500/50"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="sos-moto-input"
                      className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/85"
                    >
                      Moto (marca, modelo y color) *
                    </label>
                    <input
                      id="sos-moto-input"
                      type="text"
                      value={motorcycleModel}
                      onChange={(e) => setMotorcycleModel(e.target.value)}
                      placeholder="Ej. Yamaha MT-07 Negra"
                      maxLength={80}
                      className="w-full h-10 px-3 rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-slate-900/12 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/50"
                    />
                  </div>
                </div>
              )}

              {/* Varada optional motorcycle field */}
              {section === 'varada' && (
                <div className="space-y-1">
                  <label
                    htmlFor="sos-moto-input"
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/85"
                  >
                    Tu moto (opcional)
                  </label>
                  <input
                    id="sos-moto-input"
                    type="text"
                    value={motorcycleModel}
                    onChange={(e) => setMotorcycleModel(e.target.value)}
                    placeholder="Ej. Suzuki V-Strom 250 Amarilla"
                    maxLength={80}
                    className="w-full h-10 px-3 rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-slate-900/12 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="sos-locality-select"
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/85"
                  >
                    Zona / Localidad
                  </label>
                  <select
                    id="sos-locality-select"
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    className="w-full h-10 px-3 rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-slate-900/12 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/50"
                  >
                    {localities.map((loc) => (
                      <option key={`${loc.city}-${loc.name}`} value={loc.name}>
                        {loc.name} ({loc.city})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="sos-phone-input"
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/85"
                  >
                    Contacto (opcional)
                  </label>
                  <input
                    id="sos-phone-input"
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="Ej. 300 123 4567"
                    maxLength={24}
                    className="w-full h-10 px-3 rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-slate-900/12 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/50"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="sos-desc-input"
                  className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/85"
                >
                  {cfg.descLabel}
                </label>
                <textarea
                  id="sos-desc-input"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={cfg.descPlaceholder}
                  maxLength={300}
                  className="w-full p-3 rounded-2xl bg-white/80 dark:bg-slate-900/60 border border-slate-900/12 dark:border-white/15 text-sm text-slate-900 dark:text-white resize-none focus:outline-none focus:ring-2 focus:ring-red-500/50"
                />
              </div>

              {error && (
                <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                data-testid="sos-submit-btn"
                className={`w-full h-11 rounded-full text-sm font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 ${cfg.submitBtnClass}`}
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Enviando reporte...' : cfg.submitLabel}</span>
              </button>
            </form>
          )}

          {/* Filtered Active SOS Reports List (with Delete button on every item) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300/80">
                {cfg ? cfg.listTitle : 'Todas las solicitudes activas'} ({filteredAlerts.length})
              </h3>
            </div>

            {filteredAlerts.length === 0 ? (
              <div className="rounded-[20px] liquid-glass-panel px-4 py-5 text-center">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300/80">
                  {cfg ? cfg.emptyText : 'No hay solicitudes SOS activas en este momento.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5" data-testid="sos-alerts-list">
                {filteredAlerts.map((alert) => {
                  const meta = getSosCategoryMeta(alert.type);
                  return (
                    <div
                      key={alert.id}
                      data-testid="sos-alert-item"
                      className="rounded-[20px] liquid-glass-panel p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${meta.badgeTone}`}
                          >
                            {meta.label}
                          </span>
                          {alert.plate && (
                            <span className="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-mono text-[11px] font-extrabold tracking-wider border border-amber-500/60">
                              {alert.plate}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteSos(alert.id)}
                          aria-label={`Eliminar solicitud SOS ${alert.plate ?? meta.shortLabel}`}
                          className="h-7 px-2.5 rounded-full liquid-glass-chip text-[11px] font-semibold text-red-600 dark:text-red-400 inline-flex items-center gap-1 shrink-0 hover:bg-red-500/10"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Eliminar</span>
                        </button>
                      </div>

                      {alert.motorcycleModel && (
                        <p className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                          <Bike className="w-3.5 h-3.5 text-red-500 shrink-0" />
                          <span>{alert.motorcycleModel}</span>
                        </p>
                      )}

                      <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        {alert.description}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {alert.locality}
                        </span>
                        <div className="flex items-center gap-2.5">
                          {alert.contactPhone && (
                            <a
                              href={`tel:${alert.contactPhone.replace(/[^\d+]/g, '')}`}
                              className="font-semibold text-[#007AFF] dark:text-[#38A8FF] hover:underline"
                            >
                              {alert.contactPhone}
                            </a>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatRelativeMinutes(alert.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
