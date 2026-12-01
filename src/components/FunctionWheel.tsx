import React from 'react';
import {
  Bell,
  CalendarDays,
  Droplets,
  Megaphone,
  Radar,
} from 'lucide-react';

export type WheelActionId = 'radar' | 'estaciones' | 'pronostico' | 'alertas' | 'reportar';

interface FunctionWheelProps {
  open: boolean;
  radarBarOpen: boolean;
  activeTab?: WheelActionId | null;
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
  { id: 'estaciones', label: 'Estaciones', icon: Droplets },
  { id: 'pronostico', label: 'Pronóstico', icon: CalendarDays },
  { id: 'alertas', label: 'Alertas', icon: Bell },
  { id: 'reportar', label: 'Reportar', icon: Megaphone },
];

export const FunctionWheel: React.FC<FunctionWheelProps> = ({
  radarBarOpen,
  activeTab = null,
  alertCount,
  rainingStationsCount,
  onSelectAction,
}) => {
  return (
    <nav
      aria-label="Barra de funciones principales"
      className="fixed bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100vw-20px)] pb-safe pointer-events-none"
    >
      <div className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 p-1.5 rounded-full liquid-glass">
        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeTab !== null
              ? activeTab === item.id
              : item.id === 'radar' && radarBarOpen;
          const badge =
            item.id === 'estaciones' && rainingStationsCount > 0
              ? { count: rainingStationsCount, tone: 'liquid-glass-blue text-white' }
              : item.id === 'alertas' && alertCount > 0
                ? { count: alertCount, tone: 'liquid-glass-red text-white' }
                : null;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectAction(item.id)}
              aria-pressed={item.id === 'radar' ? radarBarOpen : isActive}
              className={`relative flex flex-col items-center justify-center min-w-[60px] sm:min-w-[74px] px-2.5 py-1.5 rounded-full transition-all duration-150 active:scale-95 ${
                isActive
                  ? 'bg-slate-900/[0.08] dark:bg-white/[0.15] text-[#007AFF] dark:text-[#38A8FF]'
                  : 'text-slate-900 dark:text-slate-100 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.09]'
              }`}
            >
              <span className="relative flex items-center justify-center w-6 h-6">
                <Icon
                  className={`w-[20px] h-[20px] stroke-[1.9] ${
                    isActive ? 'text-[#007AFF] dark:text-[#38A8FF]' : 'text-slate-900 dark:text-slate-100'
                  }`}
                />
                {badge && (
                  <span
                    className={`absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full ${badge.tone} text-[10px] font-bold font-mono tabular-nums leading-none flex items-center justify-center`}
                  >
                    {badge.count > 99 ? '99' : badge.count}
                  </span>
                )}
              </span>
              <span
                className={`mt-1 text-[10px] sm:text-[11px] font-semibold leading-none tracking-tight whitespace-nowrap ${
                  isActive ? 'text-[#007AFF] dark:text-[#38A8FF]' : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
