import React, { useEffect } from 'react';
import {
  AlertTriangle,
  Bike,
  PhoneCall,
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

/** Troppa SOS rounded white triangle emblem with bold #EF3B19 SOS text (matching Home Hub) */
const MapSosTriangleEmblem: React.FC = () => (
  <svg viewBox="0 0 40 36" className="w-[33px] h-[29px] sm:w-[36px] sm:h-[32px]" aria-hidden="true">
    <path
      d="M17.1 3.6c1.3-2.2 4.5-2.2 5.8 0l13.4 23.1c1.3 2.2-.3 5-2.9 5H6.6c-2.6 0-4.2-2.8-2.9-5L17.1 3.6Z"
      fill="#FFFFFF"
    />
    <text
      x="20"
      y="24.5"
      textAnchor="middle"
      fill="#EF3B19"
      fontSize="10.2"
      fontWeight="800"
      fontFamily="Plus Jakarta Sans, sans-serif"
      letterSpacing="-0.02em"
    >
      SOS
    </text>
  </svg>
);

export const FunctionWheel: React.FC<FunctionWheelProps> = ({
  sosMenuOpen,
  activeTab = null,
  sosCount = 0,
  onCloseSosMenu,
  onSelectAction,
  onSelectSosQuickAction,
  onCall123,
  elevateAboveSuperappNav = false,
}) => {
  const isSosActive = activeTab === 'sos';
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
          {/* Standalone Matte Troppa Floating Circular SOS Button */}
          <div
            data-testid="bottom-dock"
            className="pointer-events-auto relative flex items-center justify-center p-1.5 rounded-full bg-white/95 dark:bg-[#22252A]/95 shadow-[0_10px_28px_rgba(0,0,0,0.16)] border border-black/[0.06] dark:border-white/10"
          >
            {/* 4-Circle Radial SOS Quick Menu anchored directly above the SOS button */}
            {sosMenuOpen && (
                      <div
                        role="group"
                        aria-label="Opciones rápidas SOS"
                        data-testid="sos-radial-menu"
                        className="pointer-events-none absolute left-1/2 bottom-1/2 -translate-x-1/2 z-40"
                      >
                        {sosCount > 0 && (
                          <button
                            type="button"
                            data-testid="sos-radial-activas"
                            onClick={() => onSelectSosQuickAction('activas')}
                            style={{ transform: 'translate(-50%, calc(-1 * clamp(244px, 31dvh, 274px)))' }}
                            className="pointer-events-auto absolute left-0 top-0 px-3.5 py-1.5 rounded-full liquid-glass text-[11px] font-bold text-[#EF3B19] dark:text-red-300 whitespace-nowrap shadow-lg hover:scale-105 active:scale-95 transition-transform"
                          >
                            Ver solicitudes SOS ({sosCount})
                          </button>
                        )}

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

                        <button
                          type="button"
                          data-testid="sos-radial-accidente"
                          aria-label="Reportar accidente"
                          onClick={() => onSelectSosQuickAction('accidente')}
                          style={{
                            transform:
                              'translate(calc(-50% - clamp(90px, 24vw, 112px)), calc(-1 * clamp(68px, 10dvh, 78px)))',
                          }}
                          className="pointer-events-auto absolute left-0 top-0 w-[66px] h-[66px] min-[420px]:w-[70px] min-[420px]:h-[70px] sm:w-[74px] sm:h-[74px] rounded-full flex flex-col items-center justify-center gap-0.5 text-white bg-gradient-to-b from-[#FF5E3A] to-[#EF3B19] backdrop-blur-xl border border-orange-200/70 ring-2 ring-white/85 dark:ring-slate-900/90 shadow-[0_12px_28px_-4px_rgba(239,59,25,0.58)] hover:brightness-105 active:scale-95 transition-all will-change-transform"
                        >
                          <AlertTriangle className="w-5 h-5 stroke-[2.2]" />
                          <span className="text-[10px] font-extrabold leading-none tracking-tight">
                            Accidente
                          </span>
                        </button>

                        <a
                          href="tel:123"
                          data-testid="sos-radial-123"
                          aria-label="Llamar al 123"
                          onClick={() => {
                            onCall123?.();
                            window.setTimeout(() => onCloseSosMenu(), 220);
                          }}
                          style={{ transform: 'translate(-50%, calc(-1 * clamp(106px, 14.5dvh, 120px)))' }}
                          className="pointer-events-auto absolute left-0 top-0 w-[74px] h-[74px] min-[420px]:w-[78px] min-[420px]:h-[78px] sm:w-[82px] sm:h-[82px] rounded-full flex flex-col items-center justify-center gap-0.5 bg-[#EF3B19] hover:bg-[#DC3212] text-white ring-[3px] ring-white/95 dark:ring-slate-900/95 shadow-[0_14px_34px_-4px_rgba(239,59,25,0.72)] active:scale-95 transition-all will-change-transform"
                        >
                          <PhoneCall className="w-5 h-5 stroke-[2.3]" />
                          <span className="text-sm font-black leading-none tracking-tight">123</span>
                          <span className="text-[9px] font-bold leading-none text-white/90">Llamar</span>
                        </a>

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

            <button
              type="button"
              data-testid="dock-sos-btn"
              onClick={() => onSelectAction('sos')}
              aria-label={sosMenuOpen ? 'Cerrar menú SOS' : 'SOS Emergencia'}
              aria-expanded={sosMenuOpen}
              aria-pressed={sosMenuOpen || isSosActive}
              className={`relative flex items-center justify-center w-[56px] h-[56px] sm:w-[60px] sm:h-[60px] rounded-full shrink-0 bg-[#EF3B19] hover:bg-[#DC3212] text-white shadow-[0_6px_18px_rgba(239,59,25,0.44)] transition-transform duration-150 hover:scale-[1.03] active:scale-95 cursor-pointer ${
                sosMenuOpen || isSosActive ? 'scale-[1.04] ring-2 ring-white/90' : ''
              }`}
            >
              {sosMenuOpen ? (
                <X className="w-6 h-6 stroke-[2.5] text-white" />
              ) : (
                <MapSosTriangleEmblem />
              )}
              {!sosMenuOpen && sosCount > 0 && (
                <span className="absolute -top-1 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full bg-white text-[#EF3B19] border border-[#EF3B19]/25 text-[10px] font-extrabold font-mono tabular-nums leading-none flex items-center justify-center shadow-sm">
                  {sosCount > 99 ? '99' : sosCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </nav>
    </>
  );
};
