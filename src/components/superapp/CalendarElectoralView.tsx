import React, { useMemo, useState } from 'react';
import { Bell, BellRing, CalendarDays, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import type { ElectionMilestone } from '../../types/political';
import {
  computeElectionCountdown,
  formatMilestoneDateEs,
} from '../../utils/politicalLogic';

interface CalendarElectoralViewProps {
  milestones: ElectionMilestone[];
  reminderEventIds: string[];
  highlightedEventId?: string | null;
  onToggleReminder: (eventId: string) => void;
  onOpenPollingLookup: () => void;
}

type CategoryFilter = 'todos' | ElectionMilestone['category'];
type ScopeFilter = 'todos' | 'Nacional' | 'Territorial';

export const CalendarElectoralView: React.FC<CalendarElectoralViewProps> = ({
  milestones,
  reminderEventIds,
  highlightedEventId = null,
  onToggleReminder,
  onOpenPollingLookup,
}) => {
  const [category, setCategory] = useState<CategoryFilter>('todos');
  const [scope, setScope] = useState<ScopeFilter>('todos');
  const [expandedId, setExpandedId] = useState<string | null>(
    highlightedEventId ?? milestones[0]?.id ?? null
  );

  const sortedFiltered = useMemo(() => {
    return milestones
      .filter((m) => (category === 'todos' ? true : m.category === category))
      .filter((m) => (scope === 'todos' ? true : m.scope === scope))
      .sort((a, b) => Date.parse(a.dateIso) - Date.parse(b.dateIso));
  }, [milestones, category, scope]);

  const activeReminderCount = reminderEventIds.length;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
            Colombia · Ruta democrática 2027 – 2030
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Calendario electoral y ciudadano
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenPollingLookup}
            className="min-h-[42px] px-4 rounded-xl bg-[#0B66FF] hover:bg-[#0955D9] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Consultar mi puesto
          </button>
        </div>
      </div>

      {/* Summary & Filters Row */}
      <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-300">
            <span className="w-10 h-10 rounded-xl bg-[#0B66FF]/10 text-[#0B66FF] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </span>
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">
                {sortedFiltered.length} hitos programados · {activeReminderCount} recordatorios activos
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Los recordatorios se sincronizan automáticamente con tu Centro de notificaciones.
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filtrar por alcance territorial"
            className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-900 self-start md:self-auto"
          >
            {(['todos', 'Nacional', 'Territorial'] as const).map((sc) => {
              const active = scope === sc;
              return (
                <button
                  key={sc}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setScope(sc)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {sc === 'todos' ? 'Todos' : sc}
                </button>
              );
            })}
          </div>
        </div>

        {/* Category Segmented Filters */}
        <div
          role="tablist"
          aria-label="Filtrar hitos por categoría"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1"
        >
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'electoral', label: 'Electoral' },
              { id: 'censo', label: 'Censo y cédula' },
              { id: 'jurados', label: 'Jurados' },
              { id: 'debates', label: 'Debates' },
              { id: 'control', label: 'Control ciudadano' },
            ] as const
          ).map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(cat.id)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Milestones List */}
      {sortedFiltered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No hay hitos para esta combinación de filtros
          </p>
          <button
            type="button"
            onClick={() => {
              setCategory('todos');
              setScope('todos');
            }}
            className="text-xs font-semibold text-[#0B66FF] dark:text-[#60A5FA] hover:underline"
          >
            Restablecer filtros
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {sortedFiltered.map((item) => {
            const isReminded = reminderEventIds.includes(item.id);
            const isExpanded = expandedId === item.id;
            const cd = computeElectionCountdown(item.dateIso);

            return (
              <article
                key={item.id}
                data-testid={`calendar-event-${item.id}`}
                className={`rounded-2xl bg-white dark:bg-[#111827] border transition-colors ${
                  highlightedEventId === item.id || item.isMajorElection
                    ? 'border-[#0B66FF]/45 dark:border-[#3B82F6]/45'
                    : 'border-slate-200/80 dark:border-slate-800'
                }`}
              >
                <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatMilestoneDateEs(item.dateIso)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#0B66FF] dark:text-[#60A5FA]">
                        {item.categoryLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.scope}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {cd.isPast ? 'Finalizado' : `Faltan ${cd.days} días`}
                      </span>
                    </div>

                    <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-white mt-1">
                      {item.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {item.summary}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`reminder-toggle-${item.id}`}
                      onClick={() => onToggleReminder(item.id)}
                      aria-pressed={isReminded}
                      className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                        isReminded
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {isReminded ? (
                        <>
                          <BellRing className="w-4 h-4" />
                          <span>Recordatorio activo</span>
                        </>
                      ) : (
                        <>
                          <Bell className="w-4 h-4" />
                          <span>Recordarme</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? `Ocultar requisitos de ${item.shortTitle}` : `Ver requisitos de ${item.shortTitle}`}
                      className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Qué debes tener en cuenta · {item.entity}
                    </p>
                    <ul className="space-y-2">
                      {item.requirements.map((req, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>{req}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
