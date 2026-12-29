import React, { useEffect } from 'react';
import {
  AlertTriangle,
  Bike,
  Car,
  Home,
  Map as MapIcon,
  PhoneCall,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { SosQuickPreset } from './FunctionWheel';

export type TroppaNavTab = 'home' | 'map';

export interface TroppaBottomNavBarProps {
  activeTab: TroppaNavTab;
  onSelectHome: () => void;
  onSelectGarage: () => void;
  onSelectSos: () => void;
  onSelectServices: () => void;
  onSelectMap: () => void;
  /** Optional 4-circle radial SOS menu support (used on Map) */
  sosMenuOpen?: boolean;
  sosCount?: number;
  onCloseSosMenu?: () => void;
  onSelectSosQuickAction?: (preset: SosQuickPreset) => void;
  onCall123?: () => void;
}

/** Custom filled home icon matching the active Inicio pill in the bottom navigation bar */
const HomeSolidIcon: React.FC<{ className?: string }> = ({ className = 'w-[19px] h-[19px]' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M11.18 3.24a1.35 1.35 0 0 1 1.64 0l7.5 5.84A1.35 1.35 0 0 1 20.85 10.15v8.5a2.1 2.1 0 0 1-2.1 2.1h-4.1a.9.9 0 0 1-.9-.9v-4.2a1.75 1.75 0 0 0-3.5 0v4.2a.9.9 0 0 1-.9.9h-4.1a2.1 2.1 0 0 1-2.1-2.1v-8.5c0-.42.19-.81.53-1.07l7.5-5.84Z" />
  </svg>
);

/** Plump heavily rounded white triangle emblem with sleek vermilion SOS lettering matching reference */
const SosTriangleEmblem: React.FC = () => (
  <svg viewBox="0 0 48 48" className="w-[52px] h-[52px]" aria-hidden="true">
    <path
      d="M19.3 12.1 C21.5 8.1 26.5 8.1 28.7 12.1 L37.1 27.6 C39.6 32.2 36.6 37.5 31.3 37.5 L16.7 37.5 C11.4 37.5 8.4 32.2 10.9 27.6 Z"
      fill="#FFFFFF"
    />
    <text
      x="24"
      y="30.1"
      textAnchor="middle"
      fill="#E63312"
      fontSize="9.8"
      fontWeight="500"
      fontFamily="DM Sans, Inter, system-ui, sans-serif"
      letterSpacing="0.03em"
    >
      SOS
    </text>
  </svg>
);

const ACTIVE_TAB_CLASSES =
  'h-[50px] rounded-full bg-white dark:bg-[#323642] shadow-[0_2px_10px_rgba(0,0,0,0.08)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.35)] flex flex-col items-center justify-center gap-0.5 text-[#222222] dark:text-white transition-all cursor-pointer';

const INACTIVE_TAB_CLASSES =
  'h-[50px] rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex flex-col items-center justify-center gap-0.5 text-[#5A5E66] hover:text-[#222222] dark:text-[#9CA3AF] dark:hover:text-white transition-colors cursor-pointer';

export const TroppaBottomNavBar: React.FC<TroppaBottomNavBarProps> = ({
  activeTab,
  onSelectHome,
  onSelectGarage,
  onSelectSos,
  onSelectServices,
  onSelectMap,
  sosMenuOpen = false,
  sosCount = 0,
  onCloseSosMenu,
  onSelectSosQuickAction,
  onCall123,
}) => {
  const hasRadialSos = Boolean(onSelectSosQuickAction && onCloseSosMenu);

  useEffect(() => {
    if (!sosMenuOpen || !onCloseSosMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseSosMenu();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sosMenuOpen, onCloseSosMenu]);

  return (
    <>
      {/* Full-screen dimmed backdrop when the 4-circle SOS radial menu is open */}
      {hasRadialSos && sosMenuOpen && (
        <div
          data-testid="sos-backdrop"
          aria-hidden="true"
          onClick={onCloseSosMenu}
          className="fixed inset-0 z-40 bg-slate-950/60 dark:bg-black/72 backdrop-blur-[5px] transition-opacity duration-200"
        />
      )}

      <div
        className={`fixed bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[404px] ${
          sosMenuOpen ? 'z-50' : 'z-30'
        } pb-safe pointer-events-none`}
      >
        <nav
          aria-label="Navegación principal"
          data-testid="bottom-dock"
          className="pointer-events-auto relative h-[62px] rounded-full bg-white/75 dark:bg-[#1E2128]/88 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.22)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.5)] border border-white/85 dark:border-white/12 px-1.5 grid grid-cols-5 items-center transition-colors"
        >
          {/* Tab 1: Inicio */}
          <button
            type="button"
            data-testid="nav-home-btn"
            aria-current={activeTab === 'home' ? 'page' : undefined}
            onClick={onSelectHome}
            className={activeTab === 'home' ? ACTIVE_TAB_CLASSES : INACTIVE_TAB_CLASSES}
          >
            {activeTab === 'home' ? (
              <HomeSolidIcon className="w-[19px] h-[19px]" />
            ) : (
              <Home className="w-[19px] h-[19px] stroke-[1.6]" />
            )}
            <span
              className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
                activeTab === 'home' ? 'font-medium' : 'font-normal'
              }`}
            >
              Inicio
            </span>
          </button>

          {/* Tab 2: Garage */}
          <button
            type="button"
            data-testid="nav-garage-btn"
            onClick={onSelectGarage}
            className={INACTIVE_TAB_CLASSES}
          >
            <Car className="w-[19px] h-[19px] stroke-[1.55]" />
            <span className="text-[10px] font-normal leading-none tracking-tight whitespace-nowrap">
              Garage
            </span>
          </button>

          {/* Center Action: Vibrant Orange-Red Circular SOS Button + Optional 4-Circle Radial Menu */}
          <div className="relative flex items-center justify-center">
            {hasRadialSos && sosMenuOpen && onSelectSosQuickAction && onCloseSosMenu && (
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
                    className="pointer-events-auto absolute left-0 top-0 -translate-x-1/2 -translate-y-[clamp(268px,33.5dvh,298px)] px-3.5 py-1.5 rounded-full liquid-glass text-[11px] font-bold text-[#EF3B19] dark:text-red-300 whitespace-nowrap shadow-lg hover:scale-105 active:scale-95 transition-transform"
                  >
                    Ver solicitudes SOS ({sosCount})
                  </button>
                )}

                <button
                  type="button"
                  data-testid="sos-radial-varada"
                  aria-label="Pedir ayuda por varada"
                  onClick={() => onSelectSosQuickAction('varada')}
                  className="pointer-events-auto absolute left-0 top-0 -translate-x-1/2 -translate-y-[clamp(214px,26.5dvh,236px)] w-[66px] h-[66px] min-[420px]:w-[70px] min-[420px]:h-[70px] sm:w-[74px] sm:h-[74px] rounded-full flex flex-col items-center justify-center gap-0.5 text-white bg-gradient-to-b from-amber-400/95 to-orange-500/95 backdrop-blur-xl border border-amber-200/75 ring-2 ring-white/85 dark:ring-slate-900/90 shadow-[0_12px_28px_-4px_rgba(245,158,11,0.62)] hover:brightness-105 active:scale-95 transition-all will-change-transform"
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
                  className="pointer-events-auto absolute left-0 top-0 -translate-x-[calc(50%+clamp(92px,24.5vw,114px))] -translate-y-[clamp(100px,13.5dvh,114px)] w-[66px] h-[66px] min-[420px]:w-[70px] min-[420px]:h-[70px] sm:w-[74px] sm:h-[74px] rounded-full flex flex-col items-center justify-center gap-0.5 text-white bg-gradient-to-b from-[#FF5E3A] to-[#EF3B19] backdrop-blur-xl border border-orange-200/70 ring-2 ring-white/85 dark:ring-slate-900/90 shadow-[0_12px_28px_-4px_rgba(239,59,25,0.58)] hover:brightness-105 active:scale-95 transition-all will-change-transform"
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
                  className="pointer-events-auto absolute left-0 top-0 -translate-x-1/2 -translate-y-[clamp(128px,17dvh,144px)] w-[74px] h-[74px] min-[420px]:w-[78px] min-[420px]:h-[78px] sm:w-[82px] sm:h-[82px] rounded-full flex flex-col items-center justify-center gap-0.5 bg-[#EF3B19] hover:bg-[#DC3212] text-white ring-[3px] ring-white/95 dark:ring-slate-900/95 shadow-[0_14px_34px_-4px_rgba(239,59,25,0.72)] active:scale-95 transition-all will-change-transform"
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
                  className="pointer-events-auto absolute left-0 top-0 -translate-x-[calc(50%-clamp(92px,24.5vw,114px))] -translate-y-[clamp(100px,13.5dvh,114px)] w-[66px] h-[66px] min-[420px]:w-[70px] min-[420px]:h-[70px] sm:w-[74px] sm:h-[74px] rounded-full flex flex-col items-center justify-center gap-0.5 text-white bg-gradient-to-b from-rose-600/95 to-red-800/95 backdrop-blur-xl border border-rose-200/70 ring-2 ring-white/85 dark:ring-slate-900/90 shadow-[0_12px_28px_-4px_rgba(225,29,72,0.65)] hover:brightness-105 active:scale-95 transition-all will-change-transform"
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
              data-testid="nav-sos-btn"
              onClick={onSelectSos}
              aria-label={
                hasRadialSos && sosMenuOpen
                  ? 'Cerrar menú SOS'
                  : 'Abrir centro de emergencias SOS'
              }
              aria-expanded={hasRadialSos ? sosMenuOpen : undefined}
              className={`relative w-[52px] h-[52px] rounded-full bg-[#E63312] hover:bg-[#D62C0D] text-white shadow-[0_3px_10px_rgba(230,51,18,0.28)] flex items-center justify-center active:scale-95 transition-transform cursor-pointer ${
                hasRadialSos && sosMenuOpen ? 'scale-[1.04] ring-2 ring-white/90' : ''
              }`}
            >
              {hasRadialSos && sosMenuOpen ? (
                <X className="w-6 h-6 stroke-[2.5] text-white" />
              ) : (
                <SosTriangleEmblem />
              )}
              {hasRadialSos && !sosMenuOpen && sosCount > 0 && (
                <span className="absolute -top-1 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full bg-white text-[#EF3B19] border border-[#EF3B19]/25 text-[10px] font-extrabold font-mono tabular-nums leading-none flex items-center justify-center shadow-sm">
                  {sosCount > 99 ? '99' : sosCount}
                </span>
              )}
            </button>
          </div>

          {/* Tab 4: Servicios */}
          <button
            type="button"
            data-testid="nav-services-btn"
            onClick={onSelectServices}
            className={INACTIVE_TAB_CLASSES}
          >
            <Zap className="w-[19px] h-[19px] stroke-[1.55]" />
            <span className="text-[10px] font-normal leading-none tracking-tight whitespace-nowrap">
              Servicios
            </span>
          </button>

          {/* Tab 5: Mapa */}
          <button
            type="button"
            data-testid="nav-map-btn"
            aria-current={activeTab === 'map' ? 'page' : undefined}
            onClick={onSelectMap}
            className={activeTab === 'map' ? ACTIVE_TAB_CLASSES : INACTIVE_TAB_CLASSES}
          >
            <MapIcon
              className={`w-[19px] h-[19px] ${
                activeTab === 'map' ? 'stroke-[2.1]' : 'stroke-[1.55]'
              }`}
            />
            <span
              className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
                activeTab === 'map' ? 'font-medium' : 'font-normal'
              }`}
            >
              Mapa
            </span>
          </button>
        </nav>
      </div>
    </>
  );
};
