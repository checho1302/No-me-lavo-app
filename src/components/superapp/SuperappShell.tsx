import React from 'react';
import {
  Bell,
  CalendarDays,
  Home,
  LayoutGrid,
  MapPin,
  Moon,
  Search,
  Sun,
  User,
} from 'lucide-react';
import type { SuperappSection } from '../../types/political';

interface SuperappNavItem {
  id: SuperappSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const SUPERAPP_NAV_ITEMS: SuperappNavItem[] = [
  { id: 'inicio', label: 'Inicio', icon: Home },
  { id: 'mapa', label: 'Mapa', icon: MapPin },
  { id: 'calendario', label: 'Calendario', icon: CalendarDays },
  { id: 'servicios', label: 'Servicios', icon: LayoutGrid },
  { id: 'perfil', label: 'Perfil', icon: User },
];

interface SuperappShellProps {
  activeSection: SuperappSection;
  onSelectSection: (section: SuperappSection) => void;
  unreadNotifications: number;
  onOpenNotifications: () => void;
  onOpenSearch: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  activeLocalityLabel: string;
  onOpenLocationSheet: () => void;
  hideBottomNav?: boolean;
  children: React.ReactNode;
}

export const SuperappShell: React.FC<SuperappShellProps> = ({
  activeSection,
  onSelectSection,
  unreadNotifications,
  onOpenNotifications,
  onOpenSearch,
  theme,
  onToggleTheme,
  activeLocalityLabel,
  onOpenLocationSheet,
  hideBottomNav = false,
  children,
}) => {
  const isMapView = activeSection === 'mapa';

  return (
    <div className="min-h-[100dvh] bg-[#F6F8FB] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* WCAG 2.2 AA Skip Navigation Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-[#0B66FF] focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        Saltar al contenido principal
      </a>

      {/* Desktop Sidebar Navigation (1024px+) */}
      <aside
        aria-label="Navegación lateral principal"
        className="hidden lg:flex lg:flex-col lg:w-[244px] lg:shrink-0 lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 bg-white dark:bg-[#0F1522] border-r border-slate-200/80 dark:border-slate-800/90"
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => onSelectSection('inicio')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 rounded-lg py-1"
            aria-label="Ir al inicio de No Me Lavo"
          >
            <span className="w-8 h-8 rounded-xl bg-[#0B66FF] text-white font-display font-extrabold text-sm flex items-center justify-center shadow-sm">
              NM
            </span>
            <span className="font-display font-bold text-[17px] tracking-tight text-slate-900 dark:text-white">
              No Me Lavo
            </span>
          </button>
        </div>

        <nav aria-label="Secciones de la superapp" className="flex-1 px-3 py-4 space-y-1">
          {SUPERAPP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0B66FF]/10 dark:bg-[#3B82F6]/15 text-[#0B66FF] dark:text-[#60A5FA] font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-[19px] h-[19px] shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200/70 dark:border-slate-800/80 space-y-2.5">
          <button
            type="button"
            onClick={onOpenLocationSheet}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center gap-2.5 text-left transition-colors"
            aria-label={`Cambiar territorio activo: ${activeLocalityLabel}`}
          >
            <MapPin className="w-4 h-4 text-[#0B66FF] dark:text-[#60A5FA] shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                Territorio activo
              </span>
              <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                {activeLocalityLabel}
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
            aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
              <span>{theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}</span>
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {theme === 'dark' ? 'Oscuro' : 'Claro'}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[244px]">
        {/* Persistent Top Header for non-Map views (clean 3-zone contract, <= 56px height on mobile) */}
        {!isMapView && (
          <header
            className="sticky top-0 z-30 bg-white/90 dark:bg-[#0F1522]/90 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800/80"
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
          >
            <div className="max-w-6xl mx-auto h-14 px-4 sm:px-6 flex items-center justify-between gap-3">
              {/* Zone 1: Brand wordmark on mobile / Territory context on desktop */}
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectSection('inicio')}
                  className="lg:hidden flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg py-1"
                  aria-label="No Me Lavo inicio"
                >
                  <span className="w-7 h-7 rounded-lg bg-[#0B66FF] text-white font-display font-extrabold text-xs flex items-center justify-center">
                    NM
                  </span>
                  <span className="font-display font-bold text-[16px] tracking-tight text-slate-900 dark:text-white">
                    No Me Lavo
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onOpenLocationSheet}
                  className="hidden lg:inline-flex items-center gap-2 h-10 px-3 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap"
                  aria-label={`Cambiar territorio: ${activeLocalityLabel}`}
                >
                  <MapPin className="w-4 h-4 text-[#0B66FF] dark:text-[#60A5FA] shrink-0" />
                  <span className="truncate max-w-[220px]">{activeLocalityLabel}</span>
                </button>
              </div>

              {/* Zone 2: Global Intelligent Search Trigger */}
              <button
                type="button"
                onClick={onOpenSearch}
                data-testid="global-search-trigger"
                aria-label="Abrir buscador global inteligente"
                className="flex-1 max-w-md h-10 px-3.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-200/75 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 flex items-center gap-2.5 text-left text-sm text-slate-500 dark:text-slate-400 transition-colors min-w-0"
              >
                <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                <span className="truncate flex-1 text-xs sm:text-sm">
                  Buscar servicios, puestos, leyes o localidades…
                </span>
                <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded">
                  ⌘K
                </kbd>
              </button>

              {/* Zone 3: Theme (mobile) + Notification Center */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'}
                  className="lg:hidden w-11 h-11 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {theme === 'dark' ? (
                    <Sun className="w-[18px] h-[18px] text-amber-400" />
                  ) : (
                    <Moon className="w-[18px] h-[18px]" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onOpenNotifications}
                  data-testid="notifications-trigger"
                  aria-label={
                    unreadNotifications > 0
                      ? `Abrir centro de notificaciones, ${unreadNotifications} sin leer`
                      : 'Abrir centro de notificaciones'
                  }
                  className="relative w-11 h-11 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Bell className="w-[19px] h-[19px]" />
                  {unreadNotifications > 0 && (
                    <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono tabular-nums flex items-center justify-center">
                      {unreadNotifications > 9 ? '9+' : unreadNotifications}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </header>
        )}

        {/* Main Viewport Content */}
        <main
          id="main-content"
          className={
            isMapView
              ? 'relative flex-1 h-[100dvh] w-full overflow-hidden'
              : 'flex-1 w-full pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-12'
          }
        >
          {children}
        </main>
      </div>

      {/* Mobile & Tablet Fixed 5-Section Bottom Navigation Bar (< 1024px) */}
      {!hideBottomNav && (
        <nav
          aria-label="Navegación principal inferior"
          data-testid="superapp-bottom-nav"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/94 dark:bg-[#0F1522]/94 backdrop-blur-xl border-t border-slate-200/85 dark:border-slate-800/90"
          style={{
            paddingBottom: 'max(0.35rem, env(safe-area-inset-bottom, 0px))',
            paddingLeft: 'env(safe-area-inset-left, 0px)',
            paddingRight: 'env(safe-area-inset-right, 0px)',
          }}
        >
          <div className="max-w-xl mx-auto grid grid-cols-5 items-center h-[60px] px-1">
            {SUPERAPP_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`nav-tab-${item.id}`}
                  onClick={() => onSelectSection(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors whitespace-nowrap ${
                    active
                      ? 'text-[#0B66FF] dark:text-[#60A5FA]'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className={`w-[21px] h-[21px] ${active ? 'stroke-[2.3]' : 'stroke-[1.8]'}`} />
                  <span className={`text-[11px] leading-none tracking-tight ${active ? 'font-semibold' : 'font-medium'}`}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
};
