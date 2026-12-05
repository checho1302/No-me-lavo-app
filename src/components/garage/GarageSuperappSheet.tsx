import React, { useEffect } from 'react';
import { CarFront, X } from 'lucide-react';
import type { ColombianCityCode, VirtualGarageState } from '../../utils/garageLogic';
import type { FuelGpsTrackingStatus } from '../VehicleExpensesSection';
import { GarageDashboard } from './GarageDashboard';

interface GarageSuperappSheetProps {
  open: boolean;
  onClose: () => void;
  garage: VirtualGarageState;
  onChangeGarage: (next: VirtualGarageState) => void;
  defaultCity?: ColombianCityCode;
  fuelGpsStatus: FuelGpsTrackingStatus;
  fuelGpsError: string | null;
  onToggleFuelTracking: () => void;
  onResetFuelAnchor: () => void;
  onOpenSosForVehicle: () => void;
}

export const GarageSuperappSheet: React.FC<GarageSuperappSheetProps> = ({
  open,
  onClose,
  garage,
  onChangeGarage,
  defaultCity = 'bogota',
  fuelGpsStatus,
  fuelGpsError,
  onToggleFuelTracking,
  onResetFuelAnchor,
  onOpenSosForVehicle,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/25 dark:bg-black/48 backdrop-blur-[4px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="garage-superapp-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl safe-sheet-shell flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 sm:hidden" />

        {/* Clean Top Sheet Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 pt-4 pb-3 border-b border-slate-900/10 dark:border-white/12 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full liquid-glass-blue text-white flex items-center justify-center shrink-0">
              <CarFront className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="garage-superapp-title"
                className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-display truncate"
              >
                Mi Garaje · No Me Lavo
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300/80 truncate">
                Gestión vehicular, obligaciones, Pico y Placa y servicios
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar Mi Garaje"
            className="w-10 h-10 flex items-center justify-center rounded-full liquid-glass-chip text-slate-700 dark:text-white/90 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Dashboard Content */}
        <div className="overflow-y-auto safe-scroll-y px-4 sm:px-6 py-4 sm:py-5">
          <GarageDashboard
            garage={garage}
            onChangeGarage={onChangeGarage}
            defaultCity={defaultCity}
            fuelGpsStatus={fuelGpsStatus}
            fuelGpsError={fuelGpsError}
            onToggleFuelTracking={onToggleFuelTracking}
            onResetFuelAnchor={onResetFuelAnchor}
            onOpenSosForVehicle={() => {
              onClose();
              onOpenSosForVehicle();
            }}
            onOpenRainMap={onClose}
          />
        </div>
      </div>
    </div>
  );
};
