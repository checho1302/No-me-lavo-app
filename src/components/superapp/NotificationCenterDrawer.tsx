import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck, ChevronRight, X } from 'lucide-react';
import type { SuperappNotification } from '../../types/political';

interface NotificationCenterDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: SuperappNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onOpenNotification: (notification: SuperappNotification) => void;
}

type FilterId = 'todas' | 'electoral' | 'clima' | 'ciudadania';

export const NotificationCenterDrawer: React.FC<NotificationCenterDrawerProps> = ({
  open,
  onClose,
  notifications,
  onMarkRead,
  onMarkAllRead,
  onOpenNotification,
}) => {
  const [filter, setFilter] = useState<FilterId>('todas');

  const filtered = useMemo(() => {
    if (filter === 'todas') return notifications;
    if (filter === 'electoral') {
      return notifications.filter(
        (n) => n.category === 'electoral' || n.category === 'recordatorio'
      );
    }
    return notifications.filter((n) => n.category === filter);
  }, [notifications, filter]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 dark:bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-md h-full bg-white dark:bg-[#0F1522] border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col"
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h2
              id="notifications-drawer-title"
              className="text-lg font-display font-bold text-slate-900 dark:text-white"
            >
              Centro de notificaciones
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {unreadCount > 0 ? `${unreadCount} sin leer` : 'Todo al día'} · {notifications.length} totales
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-[#0B66FF] dark:text-[#60A5FA] hover:bg-[#0B66FF]/10 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Leer todas</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar centro de notificaciones"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800/80">
          <div
            role="tablist"
            aria-label="Filtrar notificaciones por categoría"
            className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900"
          >
            {(
              [
                { id: 'todas', label: 'Todas' },
                { id: 'electoral', label: 'Electoral' },
                { id: 'clima', label: 'Clima' },
                { id: 'ciudadania', label: 'Ciudadanía' },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[36px] px-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto safe-scroll-y divide-y divide-slate-100 dark:divide-slate-800/80">
          {filtered.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <Bell className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Sin notificaciones en esta categoría
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Activa recordatorios en el Calendario Electoral o alertas climáticas en el Mapa.
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                className={`px-5 py-4 transition-colors ${
                  item.read
                    ? 'bg-transparent'
                    : 'bg-[#0B66FF]/[0.04] dark:bg-[#3B82F6]/[0.08]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onMarkRead(item.id);
                      onOpenNotification(item);
                      onClose();
                    }}
                    className="flex-1 text-left min-w-0 group"
                  >
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span
                        className={
                          item.priority === 'alta'
                            ? 'font-semibold text-red-600 dark:text-red-400'
                            : 'font-medium text-slate-600 dark:text-slate-300'
                        }
                      >
                        {item.categoryLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.createdAtLabel}</span>
                      {!item.read && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#0B66FF] dark:text-[#60A5FA]">
                            Nueva
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1 group-hover:text-[#0B66FF] dark:group-hover:text-[#60A5FA] transition-colors">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {item.message}
                    </p>
                  </button>

                  <ChevronRight className="w-4 h-4 text-slate-400 mt-1 shrink-0" aria-hidden="true" />
                </div>

                {!item.read && (
                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={() => onMarkRead(item.id)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white underline underline-offset-2"
                    >
                      Marcar como leída
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
