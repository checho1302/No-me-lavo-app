import React from 'react';
import type { ColombianCityCode, VirtualGarageState } from '../../utils/garageLogic';
import type { FuelGpsTrackingStatus } from '../VehicleExpensesSection';
import { GarageDashboard, type GarageDashboardTab } from './GarageDashboard';
import type { ObligationEditorSection } from './ObligationEditorModal';
import { TroppaSheetShell } from './TroppaSheetShell';

interface GarageSuperappSheetProps {
  open: boolean;
  onClose: () => void;
  garage: VirtualGarageState;
  onChangeGarage: (next: VirtualGarageState) => void;
  defaultCity?: ColombianCityCode;
  initialTab?: GarageDashboardTab;
  initialEditorSection?: ObligationEditorSection | null;
  fuelGpsStatus: FuelGpsTrackingStatus;
  fuelGpsError: string | null;
  onToggleFuelTracking: () => void;
  onResetFuelAnchor: () => void;
  onOpenSosForVehicle: () => void;
  onOpenMap?: () => void;
}

export const GarageSuperappSheet: React.FC<GarageSuperappSheetProps> = ({
  open,
  onClose,
  garage,
  onChangeGarage,
  defaultCity = 'bogota',
  initialTab = 'resumen',
  initialEditorSection = null,
  fuelGpsStatus,
  fuelGpsError,
  onToggleFuelTracking,
  onResetFuelAnchor,
  onOpenSosForVehicle,
  onOpenMap,
}) => {
  return (
    <TroppaSheetShell
      open={open}
      onClose={onClose}
      title="MI GARAJE"
      titleId="garage-superapp-title"
      closeLabel="Cerrar Mi Garaje"
      testId="garage-superapp-sheet"
      maxWidth="xl"
    >
      {/* Scrollable Dashboard Content */}
      <div className="flex-1 min-h-0 overflow-y-auto safe-scroll-y px-3.5 sm:px-5 py-3.5 sm:py-4">
        <GarageDashboard
          garage={garage}
          onChangeGarage={onChangeGarage}
          defaultCity={defaultCity}
          initialTab={initialTab}
          initialEditorSection={initialEditorSection}
          fuelGpsStatus={fuelGpsStatus}
          fuelGpsError={fuelGpsError}
          onToggleFuelTracking={onToggleFuelTracking}
          onResetFuelAnchor={onResetFuelAnchor}
          onOpenSosForVehicle={() => {
            onClose();
            onOpenSosForVehicle();
          }}
          onOpenRainMap={() => {
            onClose();
            onOpenMap?.();
          }}
        />
      </div>
    </TroppaSheetShell>
  );
};
