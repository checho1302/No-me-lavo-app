import React, { useState } from 'react';
import {
  Bike,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  X,
} from 'lucide-react';
import {
  COLOMBIAN_CITIES,
  createVehicleByPlate,
  validateColombianPlate,
  type ColombianCityCode,
  type GarageVehicleRecord,
} from '../../utils/garageLogic';
import type { VehicleType } from '../../utils/vehicleLogic';
import { ColombianPlateBadge } from './ColombianPlateBadge';

interface AddVehicleModalProps {
  open: boolean;
  existingPlates: string[];
  defaultCity?: ColombianCityCode;
  onClose: () => void;
  onCreateVehicle: (vehicle: GarageVehicleRecord) => void;
}

export const AddVehicleModal: React.FC<AddVehicleModalProps> = ({
  open,
  existingPlates,
  defaultCity = 'bogota',
  onClose,
  onCreateVehicle,
}) => {
  const [plateInput, setPlateInput] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('carro');
  const [typeManuallyChosen, setTypeManuallyChosen] = useState(false);
  const [city, setCity] = useState<ColombianCityCode>(defaultCity);
  const [powertrain, setPowertrain] = useState<'combustion' | 'hibrido' | 'electrico'>('combustion');
  const [showOptionalSpecs, setShowOptionalSpecs] = useState(false);

  // Optional specs (strictly entered by user; never fabricated)
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [line, setLine] = useState('');
  const [year, setYear] = useState('');
  const [color, setColor] = useState('');
  const [displacementCc, setDisplacementCc] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handlePlateChange = (raw: string) => {
    const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    setPlateInput(clean);
    setError(null);
    if (!typeManuallyChosen) {
      const check = validateColombianPlate(clean);
      if (check.detectedType) {
        setVehicleType(check.detectedType);
      }
    }
  };

  const resetAndClose = () => {
    setPlateInput('');
    setBrand('');
    setModel('');
    setLine('');
    setYear('');
    setColor('');
    setDisplacementCc('');
    setPowertrain('combustion');
    setShowOptionalSpecs(false);
    setTypeManuallyChosen(false);
    setError(null);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateColombianPlate(plateInput, vehicleType);
    if (!check.valid) {
      setError(check.error ?? 'Placa inválida.');
      return;
    }
    if (existingPlates.includes(check.normalized)) {
      setError(`La placa ${check.formatted} ya está registrada en tu garaje virtual.`);
      return;
    }

    const newVehicle = createVehicleByPlate({
      plate: check.normalized,
      type: vehicleType,
      city,
      brand,
      model,
      line,
      year,
      color,
      displacementCc,
      powertrain,
    });

    onCreateVehicle(newVehicle);
    resetAndClose();
  };

  const previewPlate = plateInput || (vehicleType === 'moto' ? 'ABC12D' : 'ABC123');

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/45 dark:bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-vehicle-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-slate-900/10 dark:border-white/12">
          <div>
            <h2
              id="add-vehicle-modal-title"
              className="text-base font-bold text-slate-900 dark:text-white font-display"
            >
              Registrar vehículo por placa
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300/80">
              Agrega tus carros y motocicletas a tu garaje virtual
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Cerrar registro de vehículo"
            className="w-10 h-10 rounded-full liquid-glass-chip flex items-center justify-center text-slate-700 dark:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          {/* Live Colombian Plate Preview */}
          <div className="flex flex-col items-center justify-center gap-3 py-3 rounded-2xl liquid-glass-panel">
            <ColombianPlateBadge plate={previewPlate} size="lg" />
            <div className="inline-flex rounded-full liquid-glass-chip p-1 gap-1">
              <button
                type="button"
                onClick={() => {
                  setVehicleType('carro');
                  setTypeManuallyChosen(true);
                }}
                className={`min-h-[36px] px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                  vehicleType === 'carro'
                    ? 'liquid-glass-blue text-white'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <Car className="w-3.5 h-3.5" />
                Carro
              </button>
              <button
                type="button"
                onClick={() => {
                  setVehicleType('moto');
                  setTypeManuallyChosen(true);
                }}
                className={`min-h-[36px] px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                  vehicleType === 'moto'
                    ? 'liquid-glass-blue text-white'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <Bike className="w-3.5 h-3.5" />
                Motocicleta
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="garage-add-plate"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1.5"
              >
                Placa colombiana
              </label>
              <input
                id="garage-add-plate"
                data-testid="garage-add-plate-input"
                type="text"
                autoFocus
                maxLength={7}
                value={plateInput}
                onChange={(e) => handlePlateChange(e.target.value)}
                placeholder={vehicleType === 'moto' ? 'Ej. MTR89G' : 'Ej. KLO456'}
                className="w-full h-11 px-3.5 rounded-xl liquid-glass-input text-base font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="garage-add-city"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1.5"
              >
                Ciudad de circulación
              </label>
              <select
                id="garage-add-city"
                value={city}
                onChange={(e) => setCity(e.target.value as ColombianCityCode)}
                className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
              >
                {COLOMBIAN_CITIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="garage-add-powertrain"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1.5"
              >
                Tecnología / Motorización (exenciones locales de Pico y Placa)
              </label>
              <select
                id="garage-add-powertrain"
                value={powertrain}
                onChange={(e) =>
                  setPowertrain(
                    e.target.value === 'electrico' || e.target.value === 'hibrido'
                      ? e.target.value
                      : 'combustion'
                  )
                }
                className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
              >
                <option value="combustion">Combustión (Gasolina / Diésel)</option>
                <option value="hibrido">Híbrido (HEV / PHEV)</option>
                <option value="electrico">100% Eléctrico (Ley 1964/2019)</option>
              </select>
            </div>
          </div>

          {/* Transparent anti-fabrication notice */}
          <div className="rounded-xl liquid-glass-tile p-3 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
            <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <p>
              <strong>Sin datos inventados:</strong> calculamos el <strong>Pico y Placa</strong> real según tu placa y ciudad. La ficha técnica, SOAT, Tecnomecánica, multas e impuestos quedan como <strong>Pendiente de consulta</strong> hasta que los verifiques en RUNT, SIMIT o Hacienda.
            </p>
          </div>

          {/* Optional property card fields */}
          <div>
            <button
              type="button"
              aria-expanded={showOptionalSpecs}
              onClick={() => setShowOptionalSpecs((prev) => !prev)}
              className="w-full min-h-[42px] px-3.5 rounded-xl liquid-glass-chip text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-between"
            >
              <span>Completar marca, modelo, línea, año y color (opcional)</span>
              {showOptionalSpecs ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>

            {showOptionalSpecs && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                <div>
                  <label htmlFor="add-veh-brand" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Marca
                  </label>
                  <input
                    id="add-veh-brand"
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder={vehicleType === 'moto' ? 'Ej. Yamaha, Bajaj' : 'Ej. Mazda, Renault'}
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="add-veh-model" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Modelo
                  </label>
                  <input
                    id="add-veh-model"
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder={vehicleType === 'moto' ? 'Ej. MT-03, Pulsar' : 'Ej. Mazda 3, Duster'}
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="add-veh-line" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Línea / Versión
                  </label>
                  <input
                    id="add-veh-line"
                    type="text"
                    value={line}
                    onChange={(e) => setLine(e.target.value)}
                    placeholder={vehicleType === 'moto' ? 'Ej. ABS FI' : 'Ej. Grand Touring'}
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="add-veh-year" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Año
                    </label>
                    <input
                      id="add-veh-year"
                      type="number"
                      inputMode="numeric"
                      min={1950}
                      max={2030}
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                      placeholder="Ej. 2023"
                      className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="add-veh-cc" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Cilindraje
                    </label>
                    <input
                      id="add-veh-cc"
                      type="number"
                      inputMode="numeric"
                      min={50}
                      max={8000}
                      value={displacementCc}
                      onChange={(e) => setDisplacementCc(e.target.value)}
                      placeholder={vehicleType === 'moto' ? '200' : '1600'}
                      className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none tabular-nums"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="add-veh-color" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Color
                  </label>
                  <input
                    id="add-veh-color"
                    type="text"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="Ej. Negro Nebulosa, Blanco Perla, Rojo"
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="pt-1 flex items-center gap-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="min-h-[44px] px-4 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Cancelar
            </button>
            <button
              type="submit"
              data-testid="garage-submit-vehicle-btn"
              className="flex-1 min-h-[44px] px-5 rounded-full liquid-glass-blue text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4" />
              Agregar al garaje
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
