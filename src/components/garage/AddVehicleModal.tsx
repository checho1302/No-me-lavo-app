import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bike,
  Car,
  Check,
  Info,
  Search,
  X,
} from 'lucide-react';
import {
  COLOMBIAN_CITIES,
  createVehicleByPlate,
  normalizePlateKey,
  validateColombianPlate,
  type ColombianCityCode,
  type GarageVehicleRecord,
} from '../../utils/garageLogic';
import type { VehicleType } from '../../utils/vehicleLogic';
import {
  COLOMBIAN_STANDARD_BODYWORKS_CAR,
  COLOMBIAN_STANDARD_BODYWORKS_MOTO,
  COLOMBIAN_STANDARD_COLORS,
  COLOMBIAN_STANDARD_FUEL_TYPES,
  COLOMBIAN_STANDARD_TRANSMISSIONS_CAR,
  COLOMBIAN_STANDARD_TRANSMISSIONS_MOTO,
  COLOMBIAN_VEHICLE_CATEGORIES,
  getCatalogBrandsByCategory,
  getCatalogCategoryById,
  getCatalogLinesByCategoryAndBrand,
  getCatalogModelDetails,
  validateCatalogCombination,
  type CatalogSearchMatch,
  type VehicleCatalogCategoryId,
} from '../../utils/vehicleCatalogData';
import { searchVehicleCatalogRemote } from '../../services/vehicleCatalogClient';
import { ColombianPlateBadge } from './ColombianPlateBadge';
import {
  VehicleRegistrationPreviewCard,
  type VehiclePreviewConfirmedPayload,
} from './VehicleRegistrationPreviewCard';

const MANUAL_OPTION = '__manual__';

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
  const [categoryId, setCategoryId] = useState<VehicleCatalogCategoryId>('automovil');
  const [typeManuallyChosen, setTypeManuallyChosen] = useState(false);
  const [city, setCity] = useState<ColombianCityCode>(defaultCity);

  const [quickSearch, setQuickSearch] = useState('');
  const [quickSearchResults, setQuickSearchResults] = useState<CatalogSearchMatch[]>([]);
  const [quickSearchSettled, setQuickSearchSettled] = useState(false);

  const [brand, setBrand] = useState('');
  const [customBrand, setCustomBrand] = useState('');
  const [line, setLine] = useState('');
  const [customLine, setCustomLine] = useState('');
  const [year, setYear] = useState('');
  const [generation, setGeneration] = useState('');
  const [version, setVersion] = useState('');
  const [customVersion, setCustomVersion] = useState('');
  const [engineSpec, setEngineSpec] = useState('');
  const [displacementCc, setDisplacementCc] = useState('');
  const [batteryCapacityKwh, setBatteryCapacityKwh] = useState('');
  const [transmission, setTransmission] = useState('');
  const [color, setColor] = useState('');
  const [bodywork, setBodywork] = useState('');
  const [fuelType, setFuelType] = useState('');
  const [previewPayload, setPreviewPayload] = useState<VehiclePreviewConfirmedPayload>({
    confirmed: false,
  });
  const [error, setError] = useState<string | null>(null);

  const versionRef = useRef<HTMLSelectElement | null>(null);

  const categoryMeta = getCatalogCategoryById(categoryId) ?? COLOMBIAN_VEHICLE_CATEGORIES[0];
  const vehicleType: VehicleType = categoryMeta.vehicleType;
  const isMotoSelected = vehicleType === 'moto';
  const isManualReference = brand === MANUAL_OPTION || line === MANUAL_OPTION;
  const effectiveBrand = brand === MANUAL_OPTION ? customBrand.trim() : brand;
  const effectiveLine = line === MANUAL_OPTION ? customLine.trim() : line;
  const effectiveVersion = version === MANUAL_OPTION ? customVersion.trim() : version;

  useEffect(() => {
    const cleanQ = quickSearch.trim();
    if (cleanQ.length < 2) {
      setQuickSearchResults([]);
      setQuickSearchSettled(false);
      return;
    }
    const controller = new AbortController();
    setQuickSearchSettled(false);
    const timer = window.setTimeout(() => {
      void searchVehicleCatalogRemote(cleanQ, { signal: controller.signal }).then((matches) => {
        if (!controller.signal.aborted) {
          setQuickSearchResults(matches.slice(0, 6));
          setQuickSearchSettled(true);
        }
      });
    }, 110);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [quickSearch]);

  const brandOptions = useMemo(() => getCatalogBrandsByCategory(categoryId), [categoryId]);
  const lineOptions = useMemo(
    () =>
      effectiveBrand && brand !== MANUAL_OPTION
        ? getCatalogLinesByCategoryAndBrand(categoryId, effectiveBrand)
        : [],
    [categoryId, effectiveBrand, brand]
  );
  const modelDetails = useMemo(
    () =>
      getCatalogModelDetails({
        categoryId,
        brand: effectiveBrand || null,
        line: effectiveLine && !isManualReference ? effectiveLine : null,
        year: year || null,
        generation: generation || null,
        version: effectiveVersion || null,
      }),
    [categoryId, effectiveBrand, effectiveLine, isManualReference, year, generation, effectiveVersion]
  );

  const isElectricSelected =
    categoryId === 'electrico' ||
    fuelType.toLowerCase().includes('eléctrico') ||
    fuelType.toLowerCase().includes('electrico');
  const showBatteryField = isElectricSelected || modelDetails.batteryCapacitiesKwh.length > 0;

  // Keep generation and version valid when year changes
  useEffect(() => {
    if (isManualReference) return;
    if (modelDetails.generations.length === 1 && generation !== modelDetails.generations[0].label) {
      setGeneration(modelDetails.generations[0].label);
    } else if (
      generation &&
      modelDetails.generations.length > 0 &&
      !modelDetails.generations.some((g) => g.label === generation)
    ) {
      setGeneration(modelDetails.generations[0].label);
    }
    if (
      version &&
      version !== MANUAL_OPTION &&
      modelDetails.versions.length > 0 &&
      !modelDetails.versions.some((v) => v.name === version)
    ) {
      setVersion('');
    }
  }, [isManualReference, modelDetails.generations, modelDetails.versions, generation, version]);

  const handleRequestCorrection = useCallback(() => {
    setPreviewPayload((prev) => ({ ...prev, confirmed: false }));
    versionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    versionRef.current?.focus();
  }, []);

  if (!open) return null;

  const clearAfterCategory = () => {
    setBrand('');
    setCustomBrand('');
    setLine('');
    setCustomLine('');
    setYear('');
    setGeneration('');
    setVersion('');
    setCustomVersion('');
    setEngineSpec('');
    setDisplacementCc('');
    setBatteryCapacityKwh('');
    setTransmission('');
    setFuelType('');
    setBodywork('');
    setPreviewPayload({ confirmed: false });
  };

  const applySearchMatch = (match: CatalogSearchMatch) => {
    const details = getCatalogModelDetails({
      categoryId: match.primaryCategoryId,
      brand: match.model.brand,
      line: match.model.line,
      version: match.matchedVersion || null,
    });
    setCategoryId(match.primaryCategoryId);
    setTypeManuallyChosen(true);
    setBrand(match.model.brand);
    setCustomBrand('');
    setLine(match.model.line);
    setCustomLine('');
    setYear('');
    setGeneration(details.generations.length === 1 ? details.generations[0].label : '');
    setVersion(match.matchedVersion || '');
    setCustomVersion('');
    setEngineSpec(
      match.matchedEngineSpec || (details.engineSpecs.length === 1 ? details.engineSpecs[0] : '')
    );
    setDisplacementCc(
      match.matchedDisplacementCc ||
        (details.displacementsCc.length === 1 ? details.displacementsCc[0] : '')
    );
    setBatteryCapacityKwh(
      match.matchedBatteryCapacityKwh ||
        (details.batteryCapacitiesKwh.length === 1 ? details.batteryCapacitiesKwh[0] : '')
    );
    setTransmission(
      match.matchedTransmission ||
        (details.transmissions.length === 1 ? details.transmissions[0] : '')
    );
    setFuelType(
      match.matchedFuelType || (details.fuelTypes.length === 1 ? details.fuelTypes[0] : '')
    );
    setBodywork(match.matchedBodywork || details.bodywork || '');
    setQuickSearch('');
    setQuickSearchResults([]);
    setQuickSearchSettled(false);
    setPreviewPayload({ confirmed: false });
    setError(null);
  };

  const handlePlateChange = (raw: string) => {
    const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    setPlateInput(clean);
    setError(null);
    if (!typeManuallyChosen) {
      const check = validateColombianPlate(clean);
      if (check.detectedType === 'moto' && categoryId !== 'motocicleta') {
        setCategoryId('motocicleta');
        clearAfterCategory();
      } else if (check.detectedType === 'carro' && categoryId === 'motocicleta') {
        setCategoryId('automovil');
        clearAfterCategory();
      }
    }
  };

  const resetAndClose = () => {
    setPlateInput('');
    setCategoryId('automovil');
    clearAfterCategory();
    setColor('');
    setQuickSearch('');
    setQuickSearchResults([]);
    setQuickSearchSettled(false);
    setTypeManuallyChosen(false);
    setError(null);
    onClose();
  };

  const fuelLower = (fuelType || '').toLowerCase();
  const inferredPowertrain: 'combustion' | 'hibrido' | 'electrico' =
    categoryId === 'electrico' || fuelLower.includes('eléctrico') || fuelLower.includes('electrico')
      ? 'electrico'
      : categoryId === 'hibrido' || fuelLower.includes('híbrido') || fuelLower.includes('hibrido')
        ? 'hibrido'
        : categoryMeta.defaultPowertrain;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateColombianPlate(plateInput, vehicleType);
    if (!check.valid) {
      setError(check.error ?? 'Placa inválida.');
      return;
    }
    const normalizedExisting = new Set(existingPlates.map((p) => normalizePlateKey(p)));
    if (normalizedExisting.has(check.normalized)) {
      setError(`La placa ${check.formatted} ya está registrada en tu garaje virtual.`);
      return;
    }
    if (!effectiveBrand) {
      setError('Selecciona o escribe la marca de tu vehículo.');
      return;
    }
    if (!effectiveLine) {
      setError(
        'Selecciona o escribe la línea o referencia comercial (no es posible identificar el vehículo solo por su marca).'
      );
      return;
    }
    if (!year || year.length !== 4) {
      setError('Selecciona el año del modelo de tu vehículo.');
      return;
    }

    if (!isManualReference) {
      const comboCheck = validateCatalogCombination({
        categoryId,
        brand: effectiveBrand,
        line: effectiveLine,
        year,
        generation,
        version: effectiveVersion,
      });
      if (!comboCheck.valid) {
        setError(comboCheck.reason ?? 'Combinación de vehículo inválida.');
        return;
      }
    }

    const newVehicle = createVehicleByPlate({
      plate: check.normalized,
      type: vehicleType,
      city,
      catalogId: !isManualReference ? modelDetails.model?.id : undefined,
      brand: effectiveBrand,
      model: effectiveLine,
      line: effectiveLine,
      version: effectiveVersion || undefined,
      trimLevel: effectiveVersion || undefined,
      generation:
        generation ||
        (modelDetails.generations.length === 1 ? modelDetails.generations[0].label : undefined),
      engineSpec: engineSpec || undefined,
      transmission: transmission || undefined,
      batteryCapacityKwh: showBatteryField ? batteryCapacityKwh || undefined : undefined,
      catalogProvider: isManualReference
        ? 'manual'
        : previewPayload.carImagesRef
          ? 'carimages_api'
          : 'troppa_catalog_co',
      catalogValidationStatus: isManualReference
        ? 'pending_validation'
        : previewPayload.confirmed
          ? 'user_confirmed'
          : 'catalog_verified',
      year,
      color,
      displacementCc: inferredPowertrain === 'electrico' ? '' : displacementCc,
      vehicleClassLabel: categoryMeta.label,
      bodywork: bodywork || modelDetails.bodywork || categoryMeta.defaultBodywork,
      fuelType:
        fuelType ||
        (inferredPowertrain === 'electrico'
          ? 'Eléctrico'
          : inferredPowertrain === 'hibrido'
            ? 'Híbrido'
            : ''),
      powertrain: inferredPowertrain,
      sideImageSource: previewPayload.confirmed ? previewPayload.sideImageSource : undefined,
      imageVerificationStatus: previewPayload.confirmed
        ? previewPayload.imageVerificationStatus
        : undefined,
      imageTransparentVerified: previewPayload.confirmed
        ? previewPayload.imageTransparentVerified
        : undefined,
      imageRequiresUserConfirmation: previewPayload.confirmed ? false : undefined,
      carImagesRef: previewPayload.confirmed ? previewPayload.carImagesRef ?? null : undefined,
    });

    onCreateVehicle(newVehicle);
    resetAndClose();
  };

  const previewPlate = plateInput || (vehicleType === 'moto' ? 'ABC12D' : 'ABC123');
  const fuelOptions =
    modelDetails.fuelTypes.length > 0 ? modelDetails.fuelTypes : [...COLOMBIAN_STANDARD_FUEL_TYPES];
  const colorOptions =
    modelDetails.colors.length > 0 ? modelDetails.colors : [...COLOMBIAN_STANDARD_COLORS];
  const transmissionOptions =
    modelDetails.transmissions.length > 0
      ? modelDetails.transmissions
      : isMotoSelected
        ? [...COLOMBIAN_STANDARD_TRANSMISSIONS_MOTO]
        : [...COLOMBIAN_STANDARD_TRANSMISSIONS_CAR];
  const bodyworkOptions =
    modelDetails.bodyworks.length > 0
      ? modelDetails.bodyworks
      : isMotoSelected
        ? [...COLOMBIAN_STANDARD_BODYWORKS_MOTO]
        : [...COLOMBIAN_STANDARD_BODYWORKS_CAR];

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
              Selecciona tipo, marca, línea comercial, año y versión exacta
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

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-3.5">
          {/* Live Colombian Plate Preview */}
          <div className="flex flex-col items-center justify-center gap-3 py-3 rounded-2xl liquid-glass-panel">
            <ColombianPlateBadge plate={previewPlate} size="lg" />
            <div className="inline-flex rounded-full liquid-glass-chip p-1 gap-1">
              <button
                type="button"
                onClick={() => {
                  setCategoryId('automovil');
                  clearAfterCategory();
                  setTypeManuallyChosen(true);
                }}
                className={`min-h-[36px] px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                  vehicleType === 'carro'
                    ? 'liquid-glass-blue text-white'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <Car className="w-3.5 h-3.5" />
                Carro / SUV
              </button>
              <button
                type="button"
                onClick={() => {
                  setCategoryId('motocicleta');
                  clearAfterCategory();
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

          {/* Smart search */}
          <div className="relative">
            <label
              htmlFor="modal-veh-search"
              className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Búsqueda rápida por nombre comercial
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="modal-veh-search"
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Ej. Mazda CX-30 Grand Touring, BYD Yuan Up GS, NS 200..."
                className="w-full h-10 pl-9 pr-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
              />
            </div>
            {quickSearch.trim().length >= 2 && (quickSearchResults.length > 0 || quickSearchSettled) && (
              <ul className="mt-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 divide-y divide-slate-100 dark:divide-white/10 max-h-40 overflow-y-auto">
                {quickSearchResults.map((match) => (
                  <li key={`${match.model.id}-${match.primaryCategoryId}-${match.matchedVersion ?? ''}`}>
                    <button
                      type="button"
                      onClick={() => applySearchMatch(match)}
                      className="w-full text-left px-3 py-2 text-xs text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold truncate">
                        {match.model.brand} {match.model.line}
                        {match.matchedVersion ? ` · ${match.matchedVersion}` : ''}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                        {getCatalogCategoryById(match.primaryCategoryId)?.label ?? match.primaryCategoryId}
                      </span>
                    </button>
                  </li>
                ))}
                {quickSearchSettled && quickSearchResults.length === 0 && (
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        const parts = quickSearch.trim().split(/\s+/);
                        setBrand(MANUAL_OPTION);
                        setCustomBrand(parts[0] ?? '');
                        setLine(MANUAL_OPTION);
                        setCustomLine(parts.slice(1).join(' ') || quickSearch.trim());
                        setQuickSearch('');
                        setQuickSearchResults([]);
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
                    >
                      Registrar «{quickSearch.trim()}» manualmente (pendiente de validación)
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="garage-add-plate"
                className="block text-[11px] font-semibold text-slate-800 dark:text-slate-100 mb-1"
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
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="garage-add-category"
                className="block text-[11px] font-semibold text-slate-800 dark:text-slate-100 mb-1"
              >
                Tipo de vehículo
              </label>
              <select
                id="garage-add-category"
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value as VehicleCatalogCategoryId);
                  setTypeManuallyChosen(true);
                  clearAfterCategory();
                }}
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
              >
                {COLOMBIAN_VEHICLE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="add-veh-brand"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Marca
              </label>
              <select
                id="add-veh-brand"
                value={brand}
                onChange={(e) => {
                  setBrand(e.target.value);
                  setCustomBrand('');
                  setLine('');
                  setCustomLine('');
                  setYear('');
                  setGeneration('');
                  setVersion('');
                  setEngineSpec('');
                  setDisplacementCc('');
                  setBatteryCapacityKwh('');
                  setTransmission('');
                  setFuelType('');
                  setBodywork('');
                }}
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
              >
                <option value="">Seleccionar marca</option>
                {brandOptions.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
                <option value={MANUAL_OPTION}>Otra marca (manual)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="add-veh-line"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1"
              >
                Línea / referencia comercial
              </label>
              <select
                id="add-veh-line"
                value={brand === MANUAL_OPTION ? MANUAL_OPTION : line}
                disabled={!brand}
                onChange={(e) => {
                  const nextLine = e.target.value;
                  setLine(nextLine);
                  setCustomLine('');
                  setYear('');
                  setGeneration('');
                  setVersion('');
                  setEngineSpec('');
                  setDisplacementCc('');
                  setBatteryCapacityKwh('');
                  setTransmission('');
                  setFuelType('');
                  setBodywork('');
                  if (nextLine && nextLine !== MANUAL_OPTION) {
                    const details = getCatalogModelDetails({
                      categoryId,
                      brand: effectiveBrand,
                      line: nextLine,
                    });
                    if (details.engineSpecs.length === 1) setEngineSpec(details.engineSpecs[0]);
                    if (details.displacementsCc.length === 1)
                      setDisplacementCc(details.displacementsCc[0]);
                    if (details.batteryCapacitiesKwh.length === 1)
                      setBatteryCapacityKwh(details.batteryCapacitiesKwh[0]);
                    if (details.transmissions.length === 1)
                      setTransmission(details.transmissions[0]);
                    if (details.fuelTypes.length === 1) setFuelType(details.fuelTypes[0]);
                    setBodywork(details.bodywork);
                  }
                }}
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none disabled:opacity-55"
              >
                <option value="">Seleccionar línea</option>
                {lineOptions.map((m) => (
                  <option key={m.id} value={m.line}>
                    {m.line}
                  </option>
                ))}
                {brand && <option value={MANUAL_OPTION}>Otra línea (manual)</option>}
              </select>
            </div>

            {brand === MANUAL_OPTION && (
              <div>
                <label htmlFor="add-veh-custom-brand" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Marca (manual)
                </label>
                <input
                  id="add-veh-custom-brand"
                  type="text"
                  value={customBrand}
                  onChange={(e) => setCustomBrand(e.target.value)}
                  placeholder="Ej. Triumph, Chery"
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                />
              </div>
            )}

            {(brand === MANUAL_OPTION || line === MANUAL_OPTION) && (
              <div>
                <label htmlFor="add-veh-custom-line" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Línea / referencia (manual)
                </label>
                <input
                  id="add-veh-custom-line"
                  type="text"
                  value={customLine}
                  onChange={(e) => setCustomLine(e.target.value)}
                  placeholder="Ej. MT-03, Corolla, Tiggo 7"
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="add-veh-year" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Año del modelo
              </label>
              <select
                id="add-veh-year"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none tabular-nums"
              >
                <option value="">Seleccionar año</option>
                {modelDetails.years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="add-veh-version" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Versión comercial
              </label>
              <select
                ref={versionRef}
                id="add-veh-version"
                value={version}
                disabled={!effectiveLine}
                onChange={(e) => {
                  const nextVer = e.target.value;
                  setVersion(nextVer);
                  setCustomVersion('');
                  if (nextVer && nextVer !== MANUAL_OPTION && !isManualReference) {
                    const details = getCatalogModelDetails({
                      categoryId,
                      brand: effectiveBrand,
                      line: effectiveLine,
                      year: year || null,
                      generation: generation || null,
                      version: nextVer,
                    });
                    if (details.engineSpecs.length === 1) setEngineSpec(details.engineSpecs[0]);
                    if (details.displacementsCc.length === 1)
                      setDisplacementCc(details.displacementsCc[0]);
                    if (details.batteryCapacitiesKwh.length === 1)
                      setBatteryCapacityKwh(details.batteryCapacitiesKwh[0]);
                    if (details.transmissions.length === 1)
                      setTransmission(details.transmissions[0]);
                    if (details.fuelTypes.length === 1) setFuelType(details.fuelTypes[0]);
                    if (details.bodywork) setBodywork(details.bodywork);
                  }
                }}
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none disabled:opacity-55"
              >
                <option value="">Seleccionar versión</option>
                {modelDetails.versions.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name}
                  </option>
                ))}
                {effectiveLine && <option value={MANUAL_OPTION}>Otra versión (manual)</option>}
              </select>
            </div>

            {version === MANUAL_OPTION && (
              <div className="sm:col-span-2">
                <label htmlFor="add-veh-custom-ver" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Versión (manual)
                </label>
                <input
                  id="add-veh-custom-ver"
                  type="text"
                  value={customVersion}
                  onChange={(e) => setCustomVersion(e.target.value)}
                  placeholder="Ej. XEI, Grand Touring, ABS FI"
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                />
              </div>
            )}

            {modelDetails.generations.length > 0 && (
              <div className="sm:col-span-2">
                <label htmlFor="add-veh-gen" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Generación
                </label>
                <select
                  id="add-veh-gen"
                  value={generation}
                  onChange={(e) => setGeneration(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                >
                  <option value="">Automática según año</option>
                  {modelDetails.generations.map((g) => (
                    <option key={g.id} value={g.label}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="add-veh-engine" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                {isElectricSelected ? 'Motorización eléctrica' : 'Motorización'}
              </label>
              {modelDetails.engineSpecs.length > 0 ? (
                <select
                  id="add-veh-engine"
                  value={engineSpec}
                  onChange={(e) => setEngineSpec(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                >
                  <option value="">Opcional</option>
                  {modelDetails.engineSpecs.map((eng) => (
                    <option key={eng} value={eng}>
                      {eng}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="add-veh-engine"
                  type="text"
                  maxLength={60}
                  value={engineSpec}
                  onChange={(e) => setEngineSpec(e.target.value)}
                  placeholder={isElectricSelected ? 'Ej. 130 kW' : 'Ej. 2.0 Skyactiv-G'}
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                />
              )}
            </div>

            {isElectricSelected ? (
              <div>
                <label htmlFor="add-veh-battery" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Batería (kWh)
                </label>
                {modelDetails.batteryCapacitiesKwh.length > 0 ? (
                  <select
                    id="add-veh-battery"
                    value={batteryCapacityKwh}
                    onChange={(e) => setBatteryCapacityKwh(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  >
                    <option value="">Opcional</option>
                    {modelDetails.batteryCapacitiesKwh.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="add-veh-battery"
                    type="text"
                    maxLength={32}
                    value={batteryCapacityKwh}
                    onChange={(e) => setBatteryCapacityKwh(e.target.value)}
                    placeholder="Ej. 45.1 kWh"
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                )}
              </div>
            ) : (
              <div>
                <label htmlFor="add-veh-cc" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Cilindraje (cc)
                </label>
                <input
                  id="add-veh-cc"
                  type="number"
                  inputMode="numeric"
                  min={50}
                  max={16000}
                  value={displacementCc}
                  onChange={(e) => setDisplacementCc(e.target.value)}
                  placeholder={vehicleType === 'moto' ? 'Ej. 321' : 'Ej. 1800'}
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none tabular-nums"
                />
              </div>
            )}

            <div>
              <label htmlFor="add-veh-fuel" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Combustible
              </label>
              <select
                id="add-veh-fuel"
                value={fuelType}
                onChange={(e) => setFuelType(e.target.value)}
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
              >
                <option value="">Seleccionar combustible</option>
                {fuelOptions.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="add-veh-transmission" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Transmisión
              </label>
              <select
                id="add-veh-transmission"
                value={transmission}
                onChange={(e) => setTransmission(e.target.value)}
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
              >
                <option value="">Seleccionar transmisión</option>
                {transmissionOptions.map((tr) => (
                  <option key={tr} value={tr}>
                    {tr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="add-veh-bodywork" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Carrocería
              </label>
              <select
                id="add-veh-bodywork"
                value={bodywork || modelDetails.bodywork}
                onChange={(e) => setBodywork(e.target.value)}
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
              >
                <option value="">Seleccionar carrocería</option>
                {bodyworkOptions.map((bw) => (
                  <option key={bw} value={bw}>
                    {bw}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="add-veh-color" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Color
              </label>
              <select
                id="add-veh-color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
              >
                <option value="">Seleccionar color</option>
                {colorOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="garage-add-city"
                className="block text-[11px] font-semibold text-slate-800 dark:text-slate-100 mb-1"
              >
                Ciudad de circulación
              </label>
              <select
                id="garage-add-city"
                value={city}
                onChange={(e) => setCity(e.target.value as ColombianCityCode)}
                className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
              >
                {COLOMBIAN_CITIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <VehicleRegistrationPreviewCard
            vehicleType={vehicleType}
            categoryLabel={categoryMeta.label}
            brand={effectiveBrand}
            line={effectiveLine}
            year={year}
            generation={generation}
            version={effectiveVersion}
            engineSpec={engineSpec}
            displacementCc={displacementCc}
            bodywork={bodywork || modelDetails.bodywork}
            color={color}
            powertrain={inferredPowertrain}
            isManualReference={isManualReference}
            confirmed={previewPayload.confirmed}
            onConfirmChange={setPreviewPayload}
            onRequestCorrection={handleRequestCorrection}
            variant="modal"
          />

          {/* Transparent anti-fabrication notice */}
          <div className="rounded-xl liquid-glass-tile p-3 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
            <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <p>
              <strong>Sin datos inventados:</strong> calculamos el <strong>Pico y Placa</strong> real según tu placa y ciudad. SOAT, Tecnomecánica, multas e impuestos quedan como <strong>Pendiente de consulta</strong> hasta verificarlos en RUNT, SIMIT o Hacienda.
            </p>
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
