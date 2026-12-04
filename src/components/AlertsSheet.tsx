import React, { useState } from 'react';
import { AlertTriangle, Bell, Plus, ShieldAlert, Trash2, X } from 'lucide-react';
import type { CustomAlertRule, LocalityOption, WeatherAlert } from '../types/weather';
import { validateAlertRuleInput } from '../utils/weatherLogic';

interface AlertsSheetProps {
  open: boolean;
  onClose: () => void;
  officialAlerts: WeatherAlert[];
  userRuleAlerts: WeatherAlert[];
  rules: CustomAlertRule[];
  localities: LocalityOption[];
  defaultLocality: LocalityOption;
  onCreateRule: (input: {
    name: string;
    locality: string;
    latitude: number;
    longitude: number;
    radiusKm: number;
    thresholdMmH: number;
  }) => Promise<void>;
  onToggleRule: (id: string, enabled: boolean) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
}

export const AlertsSheet: React.FC<AlertsSheetProps> = ({
  open,
  onClose,
  officialAlerts,
  userRuleAlerts,
  rules,
  localities,
  defaultLocality,
  onCreateRule,
  onToggleRule,
  onDeleteRule,
}) => {
  const [name, setName] = useState('');
  const [selectedLocId, setSelectedLocId] = useState(defaultLocality.id);
  const [radiusKm, setRadiusKm] = useState('5');
  const [thresholdMmH, setThresholdMmH] = useState('3.0');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const loc = localities.find((l) => l.id === selectedLocId) ?? defaultLocality;
    const check = validateAlertRuleInput({
      name,
      locality: loc.name,
      radiusKm: Number(radiusKm),
      thresholdMmH: Number(thresholdMmH),
    });
    if (!check.valid) {
      setFormError(check.error ?? 'Revisa los campos de la regla.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      await onCreateRule({
        name: name.trim(),
        locality: loc.name,
        latitude: loc.latitude,
        longitude: loc.longitude,
        radiusKm: Number(radiusKm),
        thresholdMmH: Number(thresholdMmH),
      });
      setName('');
    } catch {
      setFormError('No se pudo guardar la regla en este momento.');
    } finally {
      setSubmitting(false);
    }
  };

  const severityLabel = (sev: WeatherAlert['severity']) => {
    switch (sev) {
      case 'warning':
        return 'Advertencia alta';
      case 'watch':
        return 'Vigilancia activa';
      case 'advisory':
        return 'Aviso preventivo';
      default:
        return 'Informativo';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/15 dark:bg-black/35 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alerts-center-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[520px] safe-sheet-shell flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 sm:hidden" />

        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div>
            <h2
              id="alerts-center-title"
              className="text-[19px] leading-tight font-bold text-slate-900 dark:text-white font-display"
            >
              Centro de alertas
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300/80 mt-0.5">
              Avisos oficiales y reglas personales por zona
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar centro de alertas"
            className="w-9 h-9 flex items-center justify-center rounded-full liquid-glass-chip text-slate-700 dark:text-white/85 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 pb-5 space-y-5">
          {/* Official / Preventative Alerts Section */}
          <section className="space-y-2.5" aria-labelledby="official-alerts-heading">
            <div className="flex items-center gap-2 px-0.5">
              <ShieldAlert className="w-4 h-4 text-[#007AFF] dark:text-[#38A8FF]" />
              <h3 id="official-alerts-heading" className="text-sm font-bold text-slate-900 dark:text-white font-display">
                Avisos oficiales y preventivos
              </h3>
            </div>
            <div className="space-y-2.5">
              {officialAlerts.map((alert) => (
                <article
                  key={alert.id}
                  className="rounded-[22px] liquid-glass-panel p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300/80">
                    <span className="font-semibold text-[#007AFF] dark:text-[#38A8FF]">{severityLabel(alert.severity)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{alert.locality}</span>
                    <span aria-hidden="true">·</span>
                    <span>{alert.source}</span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{alert.title}</h4>
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{alert.description}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-900/8 dark:border-white/10">
                    {alert.disclaimer}
                  </p>
                </article>
              ))}
            </div>
          </section>

          {/* Triggered User Rules */}
          {userRuleAlerts.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center gap-2 px-0.5">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                  Reglas propias activadas ahora
                </h3>
              </div>
              {userRuleAlerts.map((ev) => (
                <article
                  key={ev.id}
                  className="rounded-[22px] border border-amber-400/45 bg-amber-500/12 dark:bg-amber-500/15 backdrop-blur-md p-4 space-y-1.5"
                >
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                    Regla personal · No es una alerta oficial
                  </p>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{ev.title}</h4>
                  <p className="text-xs text-slate-700 dark:text-slate-200">{ev.description}</p>
                </article>
              ))}
            </section>
          )}

          {/* Custom Alert Rules Manager */}
          <section className="space-y-3 pt-1" aria-labelledby="custom-rules-heading">
            <div className="flex items-center gap-2 px-0.5">
              <Bell className="w-4 h-4 text-slate-700 dark:text-slate-300" />
              <h3 id="custom-rules-heading" className="text-sm font-bold text-slate-900 dark:text-white font-display">
                Mis reglas por zona y radio ({rules.length})
              </h3>
            </div>

            <form onSubmit={handleSubmit} noValidate className="rounded-[22px] liquid-glass-panel p-4 space-y-3.5">
              <p className="text-xs text-slate-600 dark:text-slate-300/85 leading-relaxed">
                Crea una regla personalizada. Las reglas propias son avisos informativos y no garantizan seguridad ni sustituyen a IDEAM o IDIGER.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rule-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Nombre de la regla
                  </label>
                  <input
                    id="rule-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Lluvia fuerte camino a casa"
                    className="w-full min-h-[42px] px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white placeholder:text-slate-500/80 dark:placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="rule-locality" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Localidad / Zona
                  </label>
                  <select
                    id="rule-locality"
                    value={selectedLocId}
                    onChange={(e) => setSelectedLocId(e.target.value)}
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
                  <label htmlFor="rule-radius" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Radio de vigilancia (km)
                  </label>
                  <input
                    id="rule-radius"
                    type="number"
                    min="1"
                    max="50"
                    step="1"
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl liquid-glass-input text-sm font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="rule-threshold" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Umbral de lluvia (mm/h)
                  </label>
                  <input
                    id="rule-threshold"
                    type="number"
                    min="0.2"
                    max="100"
                    step="0.1"
                    value={thresholdMmH}
                    onChange={(e) => setThresholdMmH(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl liquid-glass-input text-sm font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              {formError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-full liquid-glass-blue disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{submitting ? 'Guardando...' : 'Agregar regla de alerta'}</span>
              </button>
            </form>

            {/* Saved Rules List */}
            <div className="divide-y divide-slate-900/8 dark:divide-white/10 rounded-[22px] liquid-glass-panel overflow-hidden">
              {rules.map((rule) => (
                <div key={rule.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{rule.name}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300/80 font-mono tabular-nums">
                      {rule.locality} · Radio {rule.radiusKm} km · &ge; {rule.thresholdMmH.toFixed(1)} mm/h
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleRule(rule.id, !rule.enabled)}
                      aria-label={rule.enabled ? `Desactivar regla ${rule.name}` : `Activar regla ${rule.name}`}
                      className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                        rule.enabled
                          ? 'liquid-glass-blue text-white'
                          : 'liquid-glass-chip text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {rule.enabled ? 'Activa' : 'Pausada'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRule(rule.id)}
                      aria-label={`Eliminar regla ${rule.name}`}
                      className="w-9 h-9 flex items-center justify-center rounded-full liquid-glass-chip text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              {rules.length === 0 && (
                <p className="p-4 text-xs text-slate-600 dark:text-slate-300/80 text-center">
                  Aún no has creado reglas personalizadas.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
