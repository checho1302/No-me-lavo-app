import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { CustomAlertRule, LocalityOption, WeatherAlert } from '../types/weather';
import { validateAlertRuleInput } from '../utils/weatherLogic';
import { formatShortDisplayDate } from '../utils/vehicleLogic';
import {
  EXPIRATION_REMINDER_LEAD_DAYS,
  EXPIRATION_REMINDER_MODULES,
  EXPIRATION_REMINDER_MODULE_LABELS,
  type EvaluatedVehicleExpirationAlert,
  type ExpirationReminderLeadDay,
  type ExpirationReminderModuleId,
  type ReminderNotificationPreferences,
  type ScheduledReminderMilestone,
} from '../utils/dashboardLiveConnectionLogic';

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
  vehicleAlerts?: EvaluatedVehicleExpirationAlert[];
  upcomingMilestones?: ScheduledReminderMilestone[];
  reminderPrefs?: ReminderNotificationPreferences;
  isSignedIn?: boolean;
  onUpdateReminderPrefs?: (next: ReminderNotificationPreferences) => void;
  onMarkVehicleAlertRead?: (alertId: string) => void;
  onOpenVehicleModule?: (moduleId: ExpirationReminderModuleId, vehicleId?: string) => void;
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
  vehicleAlerts = [],
  upcomingMilestones = [],
  reminderPrefs,
  isSignedIn = false,
  onUpdateReminderPrefs,
  onMarkVehicleAlertRead,
  onOpenVehicleModule,
}) => {
  const [name, setName] = useState('');
  const [selectedLocId, setSelectedLocId] = useState(defaultLocality.id);
  const [radiusKm, setRadiusKm] = useState('5');
  const [thresholdMmH, setThresholdMmH] = useState('3.0');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleToggleLeadDay = (day: ExpirationReminderLeadDay) => {
    if (!reminderPrefs || !onUpdateReminderPrefs) return;
    const exists = reminderPrefs.reminderLeadDays.includes(day);
    const nextLeadDays = exists
      ? reminderPrefs.reminderLeadDays.filter((d) => d !== day)
      : [...reminderPrefs.reminderLeadDays, day].sort((a, b) => b - a);
    onUpdateReminderPrefs({
      ...reminderPrefs,
      reminderLeadDays: nextLeadDays,
    });
  };

  const handleToggleCategory = (moduleId: ExpirationReminderModuleId) => {
    if (!reminderPrefs || !onUpdateReminderPrefs) return;
    const exists = reminderPrefs.reminderCategories.includes(moduleId);
    const nextCategories = exists
      ? reminderPrefs.reminderCategories.filter((c) => c !== moduleId)
      : [...reminderPrefs.reminderCategories, moduleId];
    onUpdateReminderPrefs({
      ...reminderPrefs,
      reminderCategories: nextCategories,
    });
  };

  const handleTogglePushEnabled = () => {
    if (!reminderPrefs || !onUpdateReminderPrefs) return;
    onUpdateReminderPrefs({
      ...reminderPrefs,
      pushEnabled: !reminderPrefs.pushEnabled,
    });
  };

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

  const unreadVehicleAlertsCount = vehicleAlerts.filter((a) => !a.read).length;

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
              Vencimientos de tus vehículos, recordatorios y clima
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
          {/* 1. Vehicle Expiration & Obligation Alerts */}
          {reminderPrefs && (
            <section className="space-y-3" aria-labelledby="vehicle-alerts-heading">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#73A308] dark:text-[#B5ED33]" />
                  <h3
                    id="vehicle-alerts-heading"
                    className="text-sm font-bold text-slate-900 dark:text-white font-display"
                  >
                    Alertas de tus vehículos
                  </h3>
                </div>
                {unreadVehicleAlertsCount > 0 && (
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#B5ED33] text-[#1D2215] tabular-nums">
                    {unreadVehicleAlertsCount} {unreadVehicleAlertsCount === 1 ? 'nueva' : 'nuevas'}
                  </span>
                )}
              </div>

              {vehicleAlerts.length > 0 ? (
                <div className="space-y-2.5" data-testid="vehicle-expiration-alerts-list">
                  {vehicleAlerts.map((alert) => {
                    const toneBorder =
                      alert.severity === 'red'
                        ? 'border-rose-500/35 bg-rose-500/8 dark:bg-rose-500/12'
                        : alert.severity === 'yellow'
                          ? 'border-amber-500/35 bg-amber-500/8 dark:bg-amber-500/12'
                          : 'border-emerald-500/30 bg-emerald-500/8 dark:bg-emerald-500/10';
                    const toneDot =
                      alert.severity === 'red'
                        ? 'bg-rose-500'
                        : alert.severity === 'yellow'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500';
                    return (
                      <article
                        key={alert.id}
                        data-testid={`vehicle-alert-${alert.moduleId}`}
                        className={`rounded-[20px] border p-3.5 space-y-2 transition-opacity ${toneBorder} ${
                          alert.read ? 'opacity-70' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              aria-hidden="true"
                              className={`w-2 h-2 rounded-full shrink-0 ${toneDot}`}
                            />
                            <span className="text-[11px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-md bg-slate-900/8 dark:bg-white/10 text-slate-800 dark:text-slate-100 tabular-nums">
                              {alert.plate}
                            </span>
                            {alert.dueDate && (
                              <span className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums truncate">
                                Vence {formatShortDisplayDate(alert.dueDate)}
                              </span>
                            )}
                          </div>
                          {alert.leadDays > 0 && (
                            <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 shrink-0 tabular-nums">
                              Aviso {alert.leadDays}d
                            </span>
                          )}
                        </div>

                        <div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                            {alert.title}
                          </h4>
                          <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed mt-0.5">
                            {alert.body}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          {onOpenVehicleModule && (
                            <button
                              type="button"
                              onClick={() => onOpenVehicleModule(alert.moduleId, alert.vehicleId)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800 dark:text-[#B5ED33] hover:underline cursor-pointer"
                            >
                              <span>Revisar módulo</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {!alert.read && onMarkVehicleAlertRead ? (
                            <button
                              type="button"
                              onClick={() => onMarkVehicleAlertRead(alert.id)}
                              className="inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-full liquid-glass-chip text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>Marcar leída</span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Leída</span>
                            </span>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-[20px] liquid-glass-panel p-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  No hay vencimientos activos dentro de tus ventanas de aviso configuradas. Cuando
                  registres o consultes las fechas reales de SOAT, tecnomecánica, licencia, seguro,
                  impuestos o mantenimiento, Troppa calculará automáticamente los días restantes.
                </div>
              )}

              {/* 2. Configurable 30, 15, 7, 3, and 1-day Reminder Preferences */}
              <div
                className="rounded-[22px] liquid-glass-panel p-4 space-y-3.5"
                data-testid="vehicle-reminder-settings"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <SlidersHorizontal className="w-4 h-4 text-[#73A308] dark:text-[#B5ED33] shrink-0" />
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                        Recordatorios antes de cada vencimiento
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isSignedIn
                          ? 'Guardado en tu cuenta y sincronizado entre dispositivos.'
                          : 'Guardado en este dispositivo. Inicia sesión para sincronizar.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="reminder-push-toggle"
                    onClick={handleTogglePushEnabled}
                    aria-pressed={reminderPrefs.pushEnabled}
                    className={`min-h-[32px] px-3 rounded-full text-[11px] font-bold transition-all shrink-0 cursor-pointer ${
                      reminderPrefs.pushEnabled
                        ? 'bg-[#B5ED33] text-[#1D2215]'
                        : 'liquid-glass-chip text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {reminderPrefs.pushEnabled ? 'Activos' : 'Pausados'}
                  </button>
                </div>

                {/* 30, 15, 7, 3, 1 day lead toggles */}
                <div>
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-2">
                    Anticipación de alertas (días antes):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {EXPIRATION_REMINDER_LEAD_DAYS.map((day) => {
                      const active = reminderPrefs.reminderLeadDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          data-testid={`reminder-lead-${day}`}
                          aria-pressed={active}
                          onClick={() => handleToggleLeadDay(day)}
                          className={`min-h-[34px] px-3 rounded-full text-xs font-semibold tabular-nums transition-all cursor-pointer ${
                            active
                              ? 'bg-[#2B2B2B] dark:bg-[#B5ED33] text-white dark:text-[#1D2215]'
                              : 'liquid-glass-chip text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {day} {day === 1 ? 'día' : 'días'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Module toggles */}
                <div>
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-2">
                    Módulos monitoreados:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {EXPIRATION_REMINDER_MODULES.map((modId) => {
                      const active = reminderPrefs.reminderCategories.includes(modId);
                      return (
                        <button
                          key={modId}
                          type="button"
                          data-testid={`reminder-module-${modId}`}
                          aria-pressed={active}
                          onClick={() => handleToggleCategory(modId)}
                          className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                            active
                              ? 'bg-[#B5ED33]/30 dark:bg-[#B5ED33]/20 text-slate-900 dark:text-[#D8F983] border border-[#8AC516]/40'
                              : 'liquid-glass-chip text-slate-500 dark:text-slate-400 opacity-75'
                          }`}
                        >
                          {EXPIRATION_REMINDER_MODULE_LABELS[modId]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Upcoming scheduled reminder dates preview */}
                {upcomingMilestones.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-900/8 dark:border-white/10 space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Próximos recordatorios programados:
                    </p>
                    <div className="space-y-1">
                      {upcomingMilestones.slice(0, 5).map((m) => (
                        <div
                          key={`${m.vehicleId}_${m.moduleId}_${m.dueDate}_${m.leadDays}`}
                          className="flex items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-200"
                        >
                          <span className="truncate">
                            <strong className="font-semibold">{m.plate}</strong> · {m.moduleLabel}{' '}
                            ({m.leadDays}d antes)
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                            {formatShortDisplayDate(m.scheduledDate)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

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
