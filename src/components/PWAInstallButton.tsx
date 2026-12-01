import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-full liquid-glass-chip text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0'
            : 'inline-flex items-center justify-center gap-2 min-h-[44px] w-full px-5 py-2.5 text-sm font-semibold rounded-full liquid-glass-blue text-white whitespace-nowrap'
        }
      >
        {isInstallable ? <Download className="w-4 h-4 shrink-0" /> : <Smartphone className="w-4 h-4 shrink-0" />}
        <span>{isInstallable ? 'Instalar app' : 'Instalar en móvil'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/15 dark:bg-black/35 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-sm rounded-[28px] liquid-glass-sheet p-6">
            <div className="flex items-start justify-between gap-4">
              <h3 id="pwa-guide-title" className="text-lg font-bold text-slate-900 dark:text-white font-display">
                Instalar No me lavo app en tu teléfono
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Cerrar guía de instalación"
                className="w-9 h-9 -mt-1 -mr-1 flex items-center justify-center rounded-full liquid-glass-chip text-slate-700 dark:text-white/85 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-2.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {isIOS
                ? 'En Safari (iPhone o iPad), pulsa el botón Compartir en la barra inferior y elige "Agregar a pantalla de inicio".'
                : 'Abre el menú de tu navegador móvil (Chrome, Edge o Safari) y selecciona "Instalar aplicación" o "Agregar a pantalla de inicio" para usar No me lavo app en pantalla completa.'}
            </p>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-full liquid-glass-blue text-white text-sm font-semibold"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-6 left-4 right-4 lg:left-auto lg:right-6 z-50 flex items-center gap-2.5 rounded-full liquid-glass-amber text-white px-4 py-3 text-xs font-medium max-w-sm"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Sin conexión a internet. Mostrando los últimos datos almacenados en caché.</span>
    </div>
  );
};
