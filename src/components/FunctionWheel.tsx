import React, { useEffect } from 'react';
import {
  AlertTriangle,
  Bell,
  Bike,
  CalendarDays,
  Megaphone,
  PhoneCall,
  Radar,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';

export type WheelActionId = 'radar' | 'pronostico' | 'sos' | 'alertas' | 'reportar';
export type SosQuickPreset = 'accidente' | 'varada' | 'moto_robada' | 'activas';

interface FunctionWheelProps {
  open: boolean;
  radarBarOpen: boolean;
  sosMenuOpen: boolean;
  activeTab?: WheelActionId | null;
  alertCount: number;
  sosCount?: number;
  onToggleOpen: () => void;
  onClose: () => void;
  onCloseSosMenu: () => void;
  onSelectAction: (action: WheelActionId) => void;
  onSelectSosQuickAction: (preset: SosQuickPreset) => void;
  onCall123?: () => void;
  elevateAboveSuperappNav?: boolean;
}

interface DockItem {
  id: WheelActionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isCenterSos?: boolean;
}

const DOCK_ITEMS: DockItem[] = [
  { id: 'radar', label: 'Radar', icon: Radar },
  { id: 'pronostico', label: 'Pronóstico', icon: CalendarDays },
  { id: 'sos', label: 'SOS', icon: ShieldAlert, isCenterSos: true },
  { id: 'alertas', label: 'Alertas', icon: Bell },
  { id: 'reportar', label: 'Reportar', icon: Megaphone },
];

export const FunctionWheel: React.FC<FunctionWheelProps> = ({
  radarBarOpen,
  sosMenuOpen,
  activeTab = null,
  alertCount,
  sosCount = 0,
  onCloseSosMenu,
  onSelectAction,
  onSelectSosQuickAction,
  onCall123,
  elevateAboveSuperappNav = false,
}) => {
  useEffect(() => {
    if (!sosMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseSosMenu();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sosMenuOpen, onCloseSosMenu]);

  return (
    <>
      {/* Full-screen dimmed backdrop when the 4-circle SOS radial menu is open */}
      {sosMenuOpen && (
        <div
          data-testid="sos-backdrop"
          aria-hidden="true"
          onClick={onCloseSosMenu}
          className="fixed inset-0 z-40 bg-slate-950/60 dark:bg-black/72 backdrop-blur-[5px] transition-opacity duration-200"
        />
      )}

      <nav
        aria-label="Barra de herramientas del mapa"
        className={`fixed ${
          elevateAboveSuperappNav
            ? 'bottom-[calc(4.65rem+env(safe-area-inset-bottom,0px))] lg:bottom-5 left-1/2 lg:left-[calc(50%+122px)]'
            : 'safe-dock-bottom left-1/2'
        } -translate-x-1/2 ${
          sosMenuOpen ? 'z-50' : 'z-30'
        } max-w-[calc(100vw-16px)] pointer-events-none`}
      >
        <div className="relative flex items-center justify-center">
          {/* 4-Circle Radial SOS Quick Menu */}
          {sosMenuOpen && (
            <div
              role="group"
              aria-label="Opciones rápidas SOS"
              data-testid="sos-radial-menu"
              className="pointer-events-none absolute left-1/2 bottom-1/2 -translate-x-1/2 z-40"
            >
              {/* Active SOS counter shortcut pill above the radial crown (only when alerts exist) */}
              {sosCount > 0 && (
                <button
                  type="button"
                  data-testid="sos-radial-activas"
                  onClick={() => onSelectSosQuickAction('activas')}
                  style={{ transform: 'translate(-50%, calc(-1 * clamp(244px, 31dvh, 274px)))' }}
                  className="pointer-events-auto absolute left-0 top-0 px-3.5 py-1.5 rounded-full liquid-glass text-[11px] font-bold text-red-600 dark:text-red-300 whitespace-nowrap shadow-lg hover:scale-105 active:scale-95 transition-transform"
                >
                  Ver solicitudes SOS ({sosCount})
                </button>
              )}

              {/* 4th Circle (Top-Center): Varada */}
              <button
                type="button"
                data-testid="sos-radial-varada"
                aria-label="Pedir ayuda por varada"
                onClick={() => onSelectSosQuickAction('varada')}
                style={{ transform: 'translate(-50%, calc(-1 * clamp(192px, 24dvh, 212px)))' }}
                className="pointer-events-auto absolute left-0 top-0 w-[66px] h-[66px] min-[420px]:w-[70px] min-[420px]:h-[70px] sm:w-[74px] sm:h-[74px] rounded-full flex flex-col items-center justify-center gap-0.5 text-white bg-gradient-to-b from-amber-400/95 to-orange-500/95 backdrop-blur-xl border border-amber-200/75 ring-2 ring-white/85 dark:ring-slate-900/90 shadow-[0_12px_28px_-4px_rgba(245,158,11,0.62)] hover:brightness-105 active:scale-95 transition-all will-change-transform"
              >
                <Wrench className="w-5 h-5 stroke-[2.2]" />
                <span className="text-[10px] font-extrabold leading-none tracking-tight">
                  Varada
                </span>
              </button>

              {/* Left Circle: Accidente */}
              <button
                type="button"
                data-testid="sos-radial-accidente"
                aria-label="Reportar accidente"
                onClick={() => onSelectSosQuickAction('accidente')}
                style={{
                  transform:
                    'translate(calc(-50% - clamp(90px, 24vw, 112px)), calc(-1 * clamp(68px, 10dvh, 78px)))',
                }}
                className="pointer-events-auto absolute left-0 top-0 w-[66px] h-[66px] min-[420px]:w-[70px] min-[420px]:h-[70px] sm:w-[74px] sm:h-[74px] rounded-full flex flex-col items-center justify-center gap-0.5 text-white bg-gradient-to-b from-orange-500/95 to-red-600/95 backdrop-blur-xl border border-orange-200/70 ring-2 ring-white/85 dark:ring-slate-900/90 shadow-[0_12px_28px_-4px_rgba(234,88,12,0.62)] hover:brightness-105 active:scale-95 transition-all will-change-transform"
              >
                <AlertTriangle className="w-5 h-5 stroke-[2.2]" />
                <span className="text-[10px] font-extrabold leading-none tracking-tight">
                  Accidente
                </span>
              </button>

              {/* Center Circle (Primary Hero): Llamar al 123 */}
              <a
                href="tel:123"
                data-testid="sos-radial-123"
                aria-label="Llamar al 123"
                onClick={() => {
                  onCall123?.();
                  window.setTimeout(() => onCloseSosMenu(), 220);
                }}
                style={{ transform: 'translate(-50%, calc(-1 * clamp(106px, 14.5dvh, 120px)))' }}
                className="pointer-events-auto absolute left-0 top-0 w-[74px] h-[74px] min-[420px]:w-[78px] min-[420px]:h-[78px] sm:w-[82px] sm:h-[82px] rounded-full flex flex-col items-center justify-center gap-0.5 liquid-glass-red text-white ring-[3px] ring-white/95 dark:ring-slate-900/95 shadow-[0_14px_34px_-4px_rgba(239,68,68,0.75)] hover:brightness-105 active:scale-95 transition-all will-change-transform"
              >
                <PhoneCall className="w-5 h-5 stroke-[2.3]" />
                <span className="text-sm font-black leading-none tracking-tight">123</span>
                <span className="text-[9px] font-bold leading-none text-white/90">Llamar</span>
              </a>

              {/* Right Circle: Moto robada */}
              <button
                type="button"
                data-testid="sos-radial-robo"
                aria-label="Reportar moto robada"
                onClick={() => onSelectSosQuickAction('moto_robada')}
                style={{
                  transform:
                    'translate(calc(-50% + clamp(90px, 24vw, 112px)), calc(-1 * clamp(68px, 10dvh, 78px)))',
                }}
                className="pointer-events-auto absolute left-0 top-0 w-[66px] h-[66px] min-[420px]:w-[70px] min-[420px]:h-[70px] sm:w-[74px] sm:h-[74px] rounded-full flex flex-col items-center justify-center gap-0.5 text-white bg-gradient-to-b from-rose-600/95 to-red-800/95 backdrop-blur-xl border border-rose-200/70 ring-2 ring-white/85 dark:ring-slate-900/90 shadow-[0_12px_28px_-4px_rgba(225,29,72,0.65)] hover:brightness-105 active:scale-95 transition-all will-change-transform"
              >
                <Bike className="w-5 h-5 stroke-[2.2]" />
                <span className="text-[9.5px] font-extrabold leading-[1.05] text-center tracking-tight px-1">
                  Moto robada
                </span>
              </button>
            </div>
          )}

          {/* Main Liquid Glass Bottom Dock */}
          <div
            data-testid="bottom-dock"
            className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-1.5 rounded-full liquid-glass"
          >
            {DOCK_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                activeTab !== null
                  ? activeTab === item.id
                  : item.id === 'radar' && radarBarOpen;

              if (item.isCenterSos) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid="dock-sos-btn"
                    onClick={() => onSelectAction(item.id)}
                    aria-label={sosMenuOpen ? 'Cerrar menú SOS' : 'SOS Emergencia'}
                    aria-expanded={sosMenuOpen}
                    aria-pressed={sosMenuOpen || isActive}
                    className={`relative flex flex-col items-center justify-center w-[62px] h-[62px] sm:w-[68px] sm:h-[68px] -my-3 mx-0.5 sm:mx-1 rounded-full shrink-0 liquid-glass-red text-white ring-[3px] ring-white/85 dark:ring-slate-900/90 shadow-[0_10px_26px_-4px_rgba(239,68,68,0.65)] transition-transform duration-150 hover:scale-[1.04] active:scale-95 ${
                      sosMenuOpen || isActive ? 'ring-red-200 dark:ring-red-400/70 scale-[1.04]' : ''
                    }`}
                  >
                    {sosMenuOpen ? (
                      <X className="w-6 h-6 stroke-[2.5] text-white" />
                    ) : (
                      <>
                        <Icon className="w-[22px] h-[22px] sm:w-[24px] sm:h-[24px] stroke-[2.2] text-white" />
                        <span className="mt-0.5 text-[11px] sm:text-xs font-extrabold leading-none tracking-wider text-white">
                          SOS
                        </span>
                      </>
                    )}
                    {!sosMenuOpen && sosCount > 0 && (
                      <span className="absolute -top-1 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full bg-white text-red-600 border border-red-200 text-[10px] font-extrabold font-mono tabular-nums leading-none flex items-center justify-center shadow-sm">
                        {sosCount > 99 ? '99' : sosCount}
                      </span>
                    )}
                  </button>
                );
              }

              const badge =
                item.id === 'alertas' && alertCount > 0
                  ? { count: alertCount, tone: 'liquid-glass-red text-white' }
                  : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectAction(item.id)}
                  aria-pressed={item.id === 'radar' ? radarBarOpen : isActive}
                  className={`relative flex flex-col items-center justify-center min-w-[54px] min-[390px]:min-w-[60px] min-[420px]:min-w-[68px] sm:min-w-[76px] px-1.5 min-[390px]:px-2 sm:px-2.5 py-1.5 rounded-full transition-all duration-150 active:scale-95 ${
                    sosMenuOpen ? 'opacity-45' : ''
                  } ${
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
        </div>
      </nav>
    </>
  );
};
