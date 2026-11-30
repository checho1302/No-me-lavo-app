import React from 'react';
import {
  Bell,
  CalendarDays,
  CloudRain,
  Megaphone,
  Radar,
} from 'lucide-react';

export type WheelActionId = 'radar' | 'estaciones' | 'pronostico' | 'alertas' | 'reportar';

interface FunctionWheelProps {
  open: boolean;
  radarBarOpen: boolean;
  alertCount: number;
  rainingStationsCount: number;
  onToggleOpen: () => void;
  onClose: () => void;
  onSelectAction: (action: WheelActionId) => void;
}

interface DockItem {
  id: WheelActionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DOCK_ITEMS: DockItem[] = [
  { id: 'radar', label: 'Radar', icon: Radar },
  { id: 'estaciones', label: 'Estaciones', icon: CloudRain },
  { id: 'pronostico', label: 'Pronóstico', icon: CalendarDays },
  { id: 'alertas', label: 'Alertas', icon: Bell },
  { id: 'reportar', label: 'Reportar', icon: Megaphone },
];

export const FunctionWheel: React.FC<FunctionWheelProps> = ({
  radarBarOpen,
  alertCount,
  rainingStationsCount,
  onSelectAction,
}) => {
  return (
    <nav
      aria-label="Barra de funciones principales"
      className="fixed bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100vw-20px)] pb-safe pointer-events-none"
    >
      <div className="pointer-events-auto flex items-center gap-0.5 sm:gap-1.5 px-2.5 sm:px-4 py-1.5 rounded-full bg-white/90 dark:bg-[#141820]/90 backdrop-blur-xl border border-slate-200/80 dark:border-white/12 shadow-[0_10px_32px_rgba(15,23,42,0.14)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.58)]">
        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === 'radar' && radarBarOpen;
          const badge =
            item.id === 'estaciones' && rainingStationsCount > 0
              ? { count: rainingStationsCount, tone: 'bg-sky-500 text-white' }
              : item.id === 'alertas' && alertCount > 0
                ? { count: alertCount, tone: 'bg-rose-500 text-white' }
                : null;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectAction(item.id)}
              aria-pressed={item.id === 'radar' ? radarBarOpen : undefined}
              className={`relative flex flex-col items-center justify-center min-w-[56px] sm:min-w-[68px] px-2 py-1.5 rounded-full transition-all active:scale-95 ${
                isActive
                  ? 'bg-slate-900/10 dark:bg-white/12 text-slate-950 dark:text-white'
                  : 'text-slate-800 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/8'
              }`}
            >
              <span className="relative flex items-center justify-center w-6 h-6">
                <Icon
                  className={`w-[19px] h-[19px] stroke-[1.9] ${
                    isActive ? 'text-sky-600 dark:text-sky-400' : 'text-slate-800 dark:text-slate-100'
                  }`}
                />
                {badge && (
                  <span
                    className={`absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full ${badge.tone} text-[10px] font-bold font-mono tabular-nums leading-none flex items-center justify-center shadow-sm`}
                  >
                    {badge.count > 99 ? '99' : badge.count}
                  </span>
                )}
              </span>
              <span className="mt-1 text-[10px] sm:text-[11px] font-semibold leading-none tracking-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
