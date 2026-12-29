import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Info, Lock, Search } from 'lucide-react';
import {
  COLOMBIAN_CITIES,
  createVehicleByPlate,
  validateColombianPlate,
  type ColombianCityCode,
  type GarageVehicleRecord,
} from '../../utils/garageLogic';
import {
  TROPPA_BIKE_CATEGORIES,
  TROPPA_MICROMOBILITY_BRANDS,
  TROPPA_OWNER_DOC_TYPES,
  TROPPA_SCOOTER_CATEGORIES,
  TROPPA_VEHICLE_CATEGORIES,
  buildVehicleModelYears,
  hashOwnerDocumentDigest,
  maskOwnerDocumentNumber,
  validateTroppaAddVehicleForm,
  type TroppaMobilityTab,
  type TroppaOwnerDocType,
} from '../../utils/troppaVehicleFormLogic';
import {
  COLOMBIAN_STANDARD_BODYWORKS_CAR,
  COLOMBIAN_STANDARD_BODYWORKS_MOTO,
  COLOMBIAN_STANDARD_COLORS,
  COLOMBIAN_STANDARD_FUEL_TYPES,
  COLOMBIAN_STANDARD_TRANSMISSIONS_CAR,
  COLOMBIAN_STANDARD_TRANSMISSIONS_MOTO,
  getCatalogBrandsByCategory,
  getCatalogCategoryById,
  getCatalogLinesByCategoryAndBrand,
  getCatalogModelDetails,
  type CatalogSearchMatch,
} from '../../utils/vehicleCatalogData';
import { searchVehicleCatalogRemote } from '../../services/vehicleCatalogClient';
import { TroppaSheetShell } from './TroppaSheetShell';
import {
  VehicleRegistrationPreviewCard,
  type VehiclePreviewConfirmedPayload,
} from './VehicleRegistrationPreviewCard';

const OWNER_DOC_META_KEY = 'troppa_owner_doc_hashes_v1';
const MANUAL_OPTION_VALUE = '__manual__';

interface TroppaAddVehicleSheetProps {
  open: boolean;
  existingPlates: string[];
  defaultCity?: ColombianCityCode;
  onClose: () => void;
  onCreateVehicle: (vehicle: GarageVehicleRecord) => void;
}

function saveMaskedOwnerDocHash(plate: string, docType: TroppaOwnerDocType, docNumber: string): void {
  const cleanDoc = docNumber.replace(/\D/g, '');
  if (!cleanDoc) return;
  try {
    const raw = localStorage.getItem(OWNER_DOC_META_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    parsed[plate] = {
      docType,
      masked: maskOwnerDocumentNumber(cleanDoc),
      digest: hashOwnerDocumentDigest(docType, cleanDoc),
      consentAt: new Date().toISOString(),
    };
    localStorage.setItem(OWNER_DOC_META_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota errors
  }
}

export const TroppaAddVehicleSheet: React.FC<TroppaAddVehicleSheetProps> = ({
  open,
  existingPlates,
  defaultCity = 'bogota',
  onClose,
  onCreateVehicle,
}) => {
  const [mobilityTab, setMobilityTab] = useState<TroppaMobilityTab>('carro_moto');
  const [plate, setPlate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('');
  const [customBrand, setCustomBrand] = useState('');
  const [line, setLine] = useState('');
  const [customLine, setCustomLine] = useState('');
  const [modelYear, setModelYear] = useState('');
  const [generation, setGeneration] = useState('');
  const [version, setVersion] = useState('');
  const [customVersion, setCustomVersion] = useState('');
  const [engineSpec, setEngineSpec] = useState('');
  const [customEngineSpec, setCustomEngineSpec] = useState('');
  const [displacementCc, setDisplacementCc] = useState('');
  const [customDisplacementCc, setCustomDisplacementCc] = useState('');
  const [batteryCapacityKwh, setBatteryCapacityKwh] = useState('');
  const [customBatteryCapacityKwh, setCustomBatteryCapacityKwh] = useState('');
  const [transmission, setTransmission] = useState('');
  const [customTransmission, setCustomTransmission] = useState('');
  const [fuelType, setFuelType] = useState('');
  const [bodywork, setBodywork] = useState('');
  const [color, setColor] = useState('');
  const [customColor, setCustomColor] = useState('');
  const [quickSearch, setQuickSearch] = useState('');
  const [quickSearchResults, setQuickSearchResults] = useState<CatalogSearchMatch[]>([]);
  const [quickSearchSettled, setQuickSearchSettled] = useState(false);
  const [previewPayload, setPreviewPayload] = useState<VehiclePreviewConfirmedPayload>({
    confirmed: false,
  });
  const [city, setCity] = useState<ColombianCityCode | ''>('');
  const [docType, setDocType] = useState<TroppaOwnerDocType>('CC');
  const [docNumber, setDocNumber] = useState('');
  const [acceptedHabeasData, setAcceptedHabeasData] = useState(false);
  const [confirmedOwnership, setConfirmedOwnership] = useState(false);
  const [showPrivacyNotice, setShowPrivacyNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const versionSelectRef = useRef<HTMLSelectElement | null>(null);
  const colorSelectRef = useRef<HTMLSelectElement | null>(null);

  const fallbackYears = useMemo(() => buildVehicleModelYears(), []);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setShowPrivacyNotice(false);
  }, [open]);

  // Quick commercial reference search across local + optional external catalog
  useEffect(() => {
    const cleanQ = quickSearch.trim();
    if (mobilityTab !== 'carro_moto' || cleanQ.length < 2) {
      setQuickSearchResults([]);
      setQuickSearchSettled(false);
      return;
    }
    const controller = new AbortController();
    setQuickSearchSettled(false);
    const timer = window.setTimeout(() => {
      void searchVehicleCatalogRemote(cleanQ, {
        signal: controller.signal,
      }).then((matches) => {
        if (!controller.signal.aborted) {
          setQuickSearchResults(matches.slice(0, 8));
          setQuickSearchSettled(true);
        }
      });
    }, 110);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mobilityTab, quickSearch]);

  const isManualReference =
    brand === MANUAL_OPTION_VALUE || line === MANUAL_OPTION_VALUE;
  const effectiveBrand = brand === MANUAL_OPTION_VALUE ? customBrand.trim() : brand;
  const effectiveLine = line === MANUAL_OPTION_VALUE ? customLine.trim() : line;
  const effectiveVersion = version === MANUAL_OPTION_VALUE ? customVersion.trim() : version;
  const effectiveEngineSpec =
    engineSpec === MANUAL_OPTION_VALUE ? customEngineSpec.trim() : engineSpec;
  const effectiveTransmission =
    transmission === MANUAL_OPTION_VALUE ? customTransmission.trim() : transmission;
  const effectiveBatteryCapacityKwh =
    batteryCapacityKwh === MANUAL_OPTION_VALUE
      ? customBatteryCapacityKwh.trim()
      : batteryCapacityKwh;
  const effectiveColor = color === MANUAL_OPTION_VALUE ? customColor.trim() : color;

  const isMotoSelected = categoryId === 'motocicleta';
  const brandOptions = useMemo(() => {
    if (mobilityTab !== 'carro_moto') {
      return [...TROPPA_MICROMOBILITY_BRANDS];
    }
    return getCatalogBrandsByCategory(categoryId || null);
  }, [mobilityTab, categoryId]);

  const lineOptions = useMemo(() => {
    if (mobilityTab !== 'carro_moto' || !effectiveBrand || brand === MANUAL_OPTION_VALUE) {
      return [];
    }
    return getCatalogLinesByCategoryAndBrand(categoryId || null, effectiveBrand);
  }, [mobilityTab, categoryId, effectiveBrand, brand]);

  const modelDetails = useMemo(() => {
    if (
      mobilityTab !== 'carro_moto' ||
      !effectiveBrand ||
      !effectiveLine ||
      isManualReference
    ) {
      return getCatalogModelDetails({ categoryId: categoryId || null });
    }
    return getCatalogModelDetails({
      categoryId: categoryId || null,
      brand: effectiveBrand,
      line: effectiveLine,
      year: modelYear || null,
      generation: generation || null,
      version: effectiveVersion || null,
    });
  }, [
    mobilityTab,
    categoryId,
    effectiveBrand,
    effectiveLine,
    isManualReference,
    modelYear,
    generation,
    effectiveVersion,
  ]);

  const yearOptions = useMemo(() => {
    if (mobilityTab !== 'carro_moto') return fallbackYears;
    return modelDetails.years.length > 0 ? modelDetails.years : fallbackYears;
  }, [mobilityTab, modelDetails.years, fallbackYears]);

  const isElectricSelected =
    categoryId === 'electrico' ||
    fuelType.toLowerCase().includes('eléctrico') ||
    fuelType.toLowerCase().includes('electrico');

  const showBatteryField =
    isElectricSelected || modelDetails.batteryCapacitiesKwh.length > 0;

  const engineSpecOptions = modelDetails.engineSpecs;
  const displacementOptions = modelDetails.displacementsCc;
  const batteryOptions = modelDetails.batteryCapacitiesKwh;
  const transmissionOptions =
    modelDetails.transmissions.length > 0
      ? modelDetails.transmissions
      : isMotoSelected
        ? [...COLOMBIAN_STANDARD_TRANSMISSIONS_MOTO]
        : [...COLOMBIAN_STANDARD_TRANSMISSIONS_CAR];
  const fuelOptions =
    modelDetails.fuelTypes.length > 0
      ? modelDetails.fuelTypes
      : [...COLOMBIAN_STANDARD_FUEL_TYPES];
  const bodyworkOptions =
    modelDetails.bodyworks.length > 0
      ? modelDetails.bodyworks
      : isMotoSelected
        ? [...COLOMBIAN_STANDARD_BODYWORKS_MOTO]
        : [...COLOMBIAN_STANDARD_BODYWORKS_CAR];
  const colorOptions =
    modelDetails.colors.length > 0 ? modelDetails.colors : [...COLOMBIAN_STANDARD_COLORS];

  const effectiveDisplacementCc = isElectricSelected
    ? ''
    : displacementCc === MANUAL_OPTION_VALUE
      ? customDisplacementCc.replace(/\D/g, '')
      : displacementCc;

  const effectiveBodywork = bodywork || modelDetails.bodywork || '';

  // Keep generation auto-synced when model + year resolve to a single known generation
  useEffect(() => {
    if (mobilityTab !== 'carro_moto' || isManualReference) return;
    if (modelDetails.generations.length === 1) {
      if (generation !== modelDetails.generations[0].label) {
        setGeneration(modelDetails.generations[0].label);
      }
    } else if (
      generation &&
      modelDetails.generations.length > 0 &&
      !modelDetails.generations.some((g) => g.label === generation)
    ) {
      setGeneration(modelDetails.generations[0].label);
    } else if (modelDetails.generations.length === 0 && generation) {
      setGeneration('');
    }
  }, [mobilityTab, isManualReference, modelDetails.generations, generation]);

  // Block impossible combinations: prune selected version if year/generation changed and version is no longer valid
  useEffect(() => {
    if (mobilityTab !== 'carro_moto' || isManualReference) return;
    if (
      version &&
      version !== MANUAL_OPTION_VALUE &&
      modelDetails.versions.length > 0 &&
      !modelDetails.versions.some((v) => v.name === version)
    ) {
      setVersion('');
      setEngineSpec('');
      setDisplacementCc('');
      setBatteryCapacityKwh('');
      setTransmission('');
    }
  }, [mobilityTab, isManualReference, modelDetails.versions, version]);

  const clearTechnicalFields = () => {
    setEngineSpec('');
    setCustomEngineSpec('');
    setDisplacementCc('');
    setCustomDisplacementCc('');
    setBatteryCapacityKwh('');
    setCustomBatteryCapacityKwh('');
    setTransmission('');
    setCustomTransmission('');
    setFuelType('');
    setBodywork('');
    setPreviewPayload({ confirmed: false });
  };

  const clearDependentAfterCategory = () => {
    setBrand('');
    setCustomBrand('');
    setLine('');
    setCustomLine('');
    setModelYear('');
    setGeneration('');
    setVersion('');
    setCustomVersion('');
    clearTechnicalFields();
  };

  const clearDependentAfterBrand = () => {
    setLine('');
    setCustomLine('');
    setModelYear('');
    setGeneration('');
    setVersion('');
    setCustomVersion('');
    clearTechnicalFields();
  };

  const applyVersionDetails = (
    nextCategoryId: string,
    nextBrand: string,
    nextLine: string,
    nextYear: string,
    nextGen: string,
    nextVersion: string
  ) => {
    const details = getCatalogModelDetails({
      categoryId: nextCategoryId || null,
      brand: nextBrand,
      line: nextLine,
      year: nextYear || null,
      generation: nextGen || null,
      version: nextVersion || null,
    });
    if (details.engineSpecs.length === 1) {
      setEngineSpec(details.engineSpecs[0]);
      setCustomEngineSpec('');
    } else if (engineSpec && !details.engineSpecs.includes(engineSpec)) {
      setEngineSpec('');
    }
    if (details.displacementsCc.length === 1) {
      setDisplacementCc(details.displacementsCc[0]);
      setCustomDisplacementCc('');
    }
    if (details.batteryCapacitiesKwh.length === 1) {
      setBatteryCapacityKwh(details.batteryCapacitiesKwh[0]);
      setCustomBatteryCapacityKwh('');
    } else if (details.batteryCapacitiesKwh.length === 0) {
      setBatteryCapacityKwh('');
    }
    if (details.transmissions.length === 1) {
      setTransmission(details.transmissions[0]);
      setCustomTransmission('');
    }
    if (details.fuelTypes.length === 1) {
      setFuelType(details.fuelTypes[0]);
    }
    if (details.bodywork) {
      setBodywork(details.bodywork);
    }
  };

  const applyModelSelection = (match: CatalogSearchMatch) => {
    const nextCat = match.primaryCategoryId;
    const nextBrand = match.model.brand;
    const nextLine = match.model.line;
    const nextVer = match.matchedVersion || '';

    const details = getCatalogModelDetails({
      categoryId: nextCat,
      brand: nextBrand,
      line: nextLine,
      version: nextVer || null,
    });

    setCategoryId(nextCat);
    setBrand(nextBrand);
    setCustomBrand('');
    setLine(nextLine);
    setCustomLine('');
    setVersion(nextVer);
    setCustomVersion('');
    setModelYear('');
    setGeneration(details.generations.length === 1 ? details.generations[0].label : '');
    setEngineSpec(
      match.matchedEngineSpec ||
        (details.engineSpecs.length === 1 ? details.engineSpecs[0] : '')
    );
    setCustomEngineSpec('');
    setDisplacementCc(
      match.matchedDisplacementCc ||
        (details.displacementsCc.length === 1 ? details.displacementsCc[0] : '')
    );
    setCustomDisplacementCc('');
    setBatteryCapacityKwh(
      match.matchedBatteryCapacityKwh ||
        (details.batteryCapacitiesKwh.length === 1 ? details.batteryCapacitiesKwh[0] : '')
    );
    setCustomBatteryCapacityKwh('');
    setTransmission(
      match.matchedTransmission ||
        (details.transmissions.length === 1 ? details.transmissions[0] : '')
    );
    setCustomTransmission('');
    setFuelType(
      match.matchedFuelType || (details.fuelTypes.length === 1 ? details.fuelTypes[0] : '')
    );
    setBodywork(match.matchedBodywork || details.bodywork || '');
    setPreviewPayload({ confirmed: false });
    setQuickSearch('');
    setQuickSearchResults([]);
    setQuickSearchSettled(false);
    setError(null);
  };

  const activateManualFallbackFromSearch = () => {
    const clean = quickSearch.trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    const guessedBrand = parts[0] ?? '';
    const guessedLine = parts.slice(1).join(' ') || clean;
    if (!categoryId) {
      setCategoryId('automovil');
    }
    setBrand(MANUAL_OPTION_VALUE);
    setCustomBrand(guessedBrand);
    setLine(MANUAL_OPTION_VALUE);
    setCustomLine(guessedLine);
    setModelYear('');
    setGeneration('');
    setVersion('');
    setCustomVersion('');
    clearTechnicalFields();
    setQuickSearch('');
    setQuickSearchResults([]);
    setQuickSearchSettled(false);
    setError(null);
  };

  const handleRequestCorrection = useCallback(() => {
    setPreviewPayload((prev) => ({ ...prev, confirmed: false }));
    const target = versionSelectRef.current ?? colorSelectRef.current;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.focus();
    }
  }, []);

  const resetAndClose = () => {
    setMobilityTab('carro_moto');
    setPlate('');
    setCategoryId('');
    setBrand('');
    setCustomBrand('');
    setLine('');
    setCustomLine('');
    setModelYear('');
    setGeneration('');
    setVersion('');
    setCustomVersion('');
    clearTechnicalFields();
    setColor('');
    setCustomColor('');
    setQuickSearch('');
    setQuickSearchResults([]);
    setQuickSearchSettled(false);
    setCity('');
    setDocType('CC');
    setDocNumber('');
    setAcceptedHabeasData(false);
    setConfirmedOwnership(false);
    setShowPrivacyNotice(false);
    setError(null);
    onClose();
  };

  const handlePlateChange = (raw: string) => {
    const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    setPlate(clean);
    setError(null);
    if (mobilityTab === 'carro_moto' && !categoryId && clean.length >= 5) {
      const check = validateColombianPlate(clean);
      if (check.detectedType === 'moto') {
        setCategoryId('motocicleta');
      } else if (check.detectedType === 'carro') {
        setCategoryId('automovil');
      }
    }
  };

  const catMeta = getCatalogCategoryById(categoryId);
  const categoryLabel =
    mobilityTab === 'carro_moto'
      ? catMeta?.label ?? TROPPA_VEHICLE_CATEGORIES.find((c) => c.id === categoryId)?.label ?? ''
      : categoryId;

  const fuelLower = fuelType.toLowerCase();
  const inferredPowertrain: 'combustion' | 'hibrido' | 'electrico' =
    categoryId === 'electrico' || fuelLower.includes('eléctrico') || fuelLower.includes('electrico')
      ? 'electrico'
      : categoryId === 'hibrido' || fuelLower.includes('híbrido') || fuelLower.includes('hibrido')
        ? 'hibrido'
        : catMeta?.defaultPowertrain ?? 'combustion';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateTroppaAddVehicleForm(
      {
        mobilityTab,
        plate,
        categoryId,
        catalogId: !isManualReference ? modelDetails.model?.id : undefined,
        modelYear,
        brand: effectiveBrand,
        line: mobilityTab === 'carro_moto' ? effectiveLine : categoryId,
        version: effectiveVersion,
        generation,
        engineSpec: effectiveEngineSpec,
        displacementCc: effectiveDisplacementCc,
        batteryCapacityKwh: showBatteryField ? effectiveBatteryCapacityKwh : undefined,
        transmission: effectiveTransmission,
        fuelType,
        color: effectiveColor,
        bodywork: effectiveBodywork,
        isManualLine: isManualReference,
        city: city || defaultCity,
        docType,
        docNumber,
        acceptedHabeasData,
        confirmedOwnership,
      },
      existingPlates
    );

    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    const resolvedFuel =
      fuelType ||
      (inferredPowertrain === 'electrico'
        ? 'Eléctrico'
        : inferredPowertrain === 'hibrido'
          ? 'Híbrido'
          : undefined);

    const cleanDocDigits = docNumber.replace(/\D/g, '');
    const maskedOwnerDoc = cleanDocDigits
      ? `${docType} ${maskOwnerDocumentNumber(cleanDocDigits)}`
      : undefined;

    const catalogValidationStatus =
      mobilityTab !== 'carro_moto'
        ? undefined
        : isManualReference
          ? 'pending_validation'
          : previewPayload.confirmed
            ? 'user_confirmed'
            : 'catalog_verified';

    const catalogProvider =
      mobilityTab !== 'carro_moto'
        ? 'manual'
        : isManualReference
          ? 'manual'
          : previewPayload.carImagesRef
            ? 'carimages_api'
            : 'troppa_catalog_co';

    const newVehicle = createVehicleByPlate({
      plate: validation.normalizedPlate,
      type: validation.resolvedVehicleType,
      city: validation.resolvedCity,
      catalogId:
        mobilityTab === 'carro_moto' && !isManualReference
          ? modelDetails.model?.id
          : undefined,
      brand: effectiveBrand && effectiveBrand !== 'Otra' ? effectiveBrand : '',
      model: mobilityTab === 'carro_moto' ? effectiveLine : categoryLabel,
      line:
        mobilityTab === 'carro_moto'
          ? effectiveLine
          : mobilityTab === 'bicicleta'
            ? 'Bicicleta'
            : 'Patineta',
      version: mobilityTab === 'carro_moto' ? effectiveVersion || undefined : undefined,
      trimLevel: mobilityTab === 'carro_moto' ? effectiveVersion || undefined : undefined,
      generation: mobilityTab === 'carro_moto' ? generation || undefined : undefined,
      engineSpec: mobilityTab === 'carro_moto' ? effectiveEngineSpec || undefined : undefined,
      transmission: mobilityTab === 'carro_moto' ? effectiveTransmission || undefined : undefined,
      batteryCapacityKwh:
        mobilityTab === 'carro_moto' && showBatteryField
          ? effectiveBatteryCapacityKwh || undefined
          : undefined,
      catalogProvider,
      catalogValidationStatus,
      year: modelYear,
      color: effectiveColor || undefined,
      displacementCc: effectiveDisplacementCc || undefined,
      bodywork: effectiveBodywork || catMeta?.defaultBodywork || undefined,
      vehicleClassLabel: categoryLabel || undefined,
      powertrain: inferredPowertrain,
      fuelType: resolvedFuel,
      maskedOwnerDoc,
      sideImageSource: previewPayload.confirmed ? previewPayload.sideImageSource : undefined,
      imageVerificationStatus: previewPayload.confirmed
        ? previewPayload.imageVerificationStatus
        : undefined,
      imageTransparentVerified: previewPayload.confirmed
        ? previewPayload.imageTransparentVerified
        : undefined,
      imageRequiresUserConfirmation: previewPayload.confirmed
        ? false
        : undefined,
      carImagesRef: previewPayload.confirmed ? previewPayload.carImagesRef ?? null : undefined,
    });

    if (docNumber.trim()) {
      saveMaskedOwnerDocHash(validation.normalizedPlate, docType, docNumber);
    }

    onCreateVehicle(newVehicle);
    resetAndClose();
  };

  const segmentedTabs = (
    <div
      role="tablist"
      aria-label="Tipo de vehículo"
      className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#FAFAFA] dark:bg-[#15181E] border border-black/[0.04] dark:border-white/[0.06]"
    >
      {(
        [
          { id: 'carro_moto', label: 'Carro o Moto' },
          { id: 'bicicleta', label: 'Bicicleta' },
          { id: 'patineta', label: 'Patineta' },
        ] as const
      ).map((tab) => {
        const active = mobilityTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={`add-vehicle-tab-${tab.id}`}
            onClick={() => {
              setMobilityTab(tab.id);
              setCategoryId('');
              clearDependentAfterCategory();
              setColor('');
              setCustomColor('');
              setQuickSearch('');
              setQuickSearchResults([]);
              setQuickSearchSettled(false);
              setError(null);
            }}
            className={`min-h-[38px] px-2 rounded-full text-[12.5px] sm:text-[13px] transition-all whitespace-nowrap cursor-pointer ${
              active
                ? 'bg-white dark:bg-[#2E323D] text-[#222222] dark:text-white font-normal shadow-[0_2px_10px_rgba(0,0,0,0.08)]'
                : 'text-[#B2B6BE] dark:text-[#9CA3AF] hover:text-[#52565E] dark:hover:text-white font-light'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );

  // Reusable field blocks so motorcycles & EVs prioritize the most relevant fields without duplicating logic
  const renderDisplacementOrBatteryField = () => (
    <div>
      <label
        htmlFor={isElectricSelected ? 'troppa-add-battery' : 'troppa-add-cc'}
        className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
      >
        {isElectricSelected ? 'Batería (kWh)' : 'Cilindraje (cc)'}
      </label>
      {isElectricSelected ? (
        batteryOptions.length > 0 ? (
          <div className="relative">
            <select
              id="troppa-add-battery"
              data-testid="troppa-add-battery-select"
              value={batteryCapacityKwh}
              onChange={(e) => {
                setBatteryCapacityKwh(e.target.value);
                setCustomBatteryCapacityKwh('');
              }}
              className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                batteryCapacityKwh
                  ? 'text-[#222222] dark:text-white font-medium'
                  : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
              }`}
            >
              <option value="">Opcional</option>
              {batteryOptions.map((bat) => (
                <option key={bat} value={bat}>
                  {bat}
                </option>
              ))}
              <option value={MANUAL_OPTION_VALUE}>Otra capacidad (manual)</option>
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
            />
          </div>
        ) : (
          <input
            id="troppa-add-battery"
            data-testid="troppa-add-battery-input"
            type="text"
            maxLength={32}
            value={
              batteryCapacityKwh === MANUAL_OPTION_VALUE
                ? customBatteryCapacityKwh
                : batteryCapacityKwh
            }
            onChange={(e) => {
              setBatteryCapacityKwh(e.target.value);
              setCustomBatteryCapacityKwh(e.target.value);
            }}
            placeholder="Ej. 45.1 kWh"
            className="w-full h-[40px] px-3 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] text-[#222222] dark:text-white placeholder:text-[#B4B8BF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
          />
        )
      ) : displacementOptions.length > 0 ? (
        <div className="relative">
          <select
            id="troppa-add-cc"
            data-testid="troppa-add-cc-select"
            value={displacementCc}
            onChange={(e) => {
              setDisplacementCc(e.target.value);
              setCustomDisplacementCc('');
            }}
            className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none tabular-nums focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
              displacementCc
                ? 'text-[#222222] dark:text-white font-medium'
                : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
            }`}
          >
            <option value="">Elija cc</option>
            {displacementOptions.map((cc) => (
              <option key={cc} value={cc}>
                {cc} cc
              </option>
            ))}
            <option value={MANUAL_OPTION_VALUE}>Otro (manual)</option>
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
          />
        </div>
      ) : (
        <input
          id="troppa-add-cc"
          data-testid="troppa-add-cc-input"
          type="text"
          inputMode="numeric"
          maxLength={5}
          value={displacementCc === MANUAL_OPTION_VALUE ? customDisplacementCc : displacementCc}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 5);
            setDisplacementCc(digits);
            setCustomDisplacementCc(digits);
          }}
          placeholder={isMotoSelected ? 'Ej. 199, 321' : 'Ej. 1600, 2000'}
          className="w-full h-[40px] px-3 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] tabular-nums text-[#222222] dark:text-white placeholder:text-[#B4B8BF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
        />
      )}
    </div>
  );

  const renderEngineSpecField = () => (
    <div>
      <label
        htmlFor="troppa-add-engine"
        className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
      >
        {isElectricSelected ? 'Motorización eléctrica' : 'Motorización'}
      </label>
      {engineSpecOptions.length > 0 ? (
        <div className="relative">
          <select
            id="troppa-add-engine"
            data-testid="troppa-add-engine-select"
            value={engineSpec}
            onChange={(e) => {
              setEngineSpec(e.target.value);
              setCustomEngineSpec('');
            }}
            className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
              engineSpec
                ? 'text-[#222222] dark:text-white font-medium'
                : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
            }`}
          >
            <option value="">Opcional</option>
            {engineSpecOptions.map((eng) => (
              <option key={eng} value={eng}>
                {eng}
              </option>
            ))}
            <option value={MANUAL_OPTION_VALUE}>Otra motorización (manual)</option>
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
          />
        </div>
      ) : (
        <input
          id="troppa-add-engine"
          data-testid="troppa-add-engine-input"
          type="text"
          maxLength={60}
          value={engineSpec === MANUAL_OPTION_VALUE ? customEngineSpec : engineSpec}
          onChange={(e) => {
            setEngineSpec(e.target.value);
            setCustomEngineSpec(e.target.value);
          }}
          placeholder={
            isElectricSelected
              ? 'Ej. Eléctrico 130 kW'
              : isMotoSelected
                ? 'Ej. 4T FI DOHC'
                : 'Ej. 2.0 Skyactiv-G, 1.0 Turbo'
          }
          className="w-full h-[40px] px-3 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] text-[#222222] dark:text-white placeholder:text-[#B4B8BF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
        />
      )}
    </div>
  );

  const renderColorField = () => (
    <div>
      <label
        htmlFor="troppa-add-color"
        className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
      >
        Color
      </label>
      <div className="relative">
        <select
          ref={colorSelectRef}
          id="troppa-add-color"
          data-testid="troppa-add-color-select"
          value={color}
          onChange={(e) => {
            setColor(e.target.value);
            setCustomColor('');
          }}
          className={`w-full h-[40px] pl-4 pr-9 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
            color
              ? 'text-[#222222] dark:text-white font-medium'
              : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
          }`}
        >
          <option value="">Elija color</option>
          {colorOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value={MANUAL_OPTION_VALUE}>Otro color (manual)</option>
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-3 top-1/2 -translate-y-1/2"
        />
      </div>
    </div>
  );

  return (
    <TroppaSheetShell
      open={open}
      onClose={resetAndClose}
      title="AGREGAR VEHÍCULO"
      titleId="troppa-add-vehicle-title"
      closeLabel="Cerrar agregar vehículo"
      testId="troppa-add-vehicle-sheet"
      closeButtonTestId="troppa-add-vehicle-close-btn"
      maxWidth="sm"
      topBar={segmentedTabs}
    >
      <form
        onSubmit={handleSubmit}
        className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#F7F8F9] dark:bg-[#17191E]"
      >
        {/* Scrollable Form Cards */}
        <div className="flex-1 overflow-y-auto safe-scroll-y px-3.5 py-3.5 space-y-3.5">
          {/* Card 1: Datos del vehículo */}
          <section className="rounded-[22px] bg-white dark:bg-[#23262E] p-4 shadow-[0_3px_14px_rgba(0,0,0,0.03)] border border-black/[0.02] dark:border-white/[0.06] space-y-3.5">
            <h3 className="text-[15.5px] font-display font-light text-[#2B2B2B] dark:text-[#E5E7EB] tracking-[-0.015em]">
              Datos del <strong className="font-bold text-[#1D1D1D] dark:text-white">vehículo</strong>
            </h3>

            {/* Placa / Referencia */}
            <div>
              <label
                htmlFor="troppa-add-plate"
                className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
              >
                {mobilityTab === 'carro_moto' ? 'Placa' : 'Serial o referencia'}
              </label>
              <input
                id="troppa-add-plate"
                data-testid="troppa-add-plate-input"
                type="text"
                maxLength={7}
                value={plate}
                onChange={(e) => handlePlateChange(e.target.value)}
                placeholder={
                  mobilityTab === 'carro_moto'
                    ? 'EJ. ABC123'
                    : mobilityTab === 'bicicleta'
                      ? 'EJ. BICI01'
                      : 'EJ. PAT01'
                }
                className="w-full h-[40px] px-4 rounded-full bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[13px] font-medium uppercase tracking-wide text-[#222222] dark:text-white placeholder:text-[#B4B8BF] dark:placeholder:text-[#6B7280] placeholder:font-light focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
              />
            </div>

            {/* Quick intelligent catalog search (carro_moto) */}
            {mobilityTab === 'carro_moto' && (
              <div className="relative">
                <label
                  htmlFor="troppa-add-quick-search"
                  className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                >
                  Búsqueda rápida por nombre comercial
                </label>
                <div className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none w-3.5 h-3.5 text-[#9AA0A8] absolute left-3.5 top-1/2 -translate-y-1/2"
                  />
                  <input
                    id="troppa-add-quick-search"
                    data-testid="troppa-add-quick-search-input"
                    type="text"
                    value={quickSearch}
                    onChange={(e) => setQuickSearch(e.target.value)}
                    placeholder="Ej. Mazda CX-30 Grand Touring, Onix Turbo, NS 200, NKD 125..."
                    className="w-full h-[38px] pl-9 pr-3.5 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12px] text-[#222222] dark:text-white placeholder:text-[#B4B8BF] dark:placeholder:text-[#6B7280] placeholder:font-light focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                  />
                </div>
                {quickSearch.trim().length >= 2 && (quickSearchResults.length > 0 || quickSearchSettled) && (
                  <ul
                    data-testid="troppa-add-quick-search-results"
                    className="mt-1.5 rounded-[12px] bg-[#FAFAFA] dark:bg-[#191C22] border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.04] dark:divide-white/[0.06] max-h-48 overflow-y-auto"
                  >
                    {quickSearchResults.map((match) => (
                      <li key={`${match.model.id}-${match.primaryCategoryId}-${match.matchedVersion ?? ''}`}>
                        <button
                          type="button"
                          onClick={() => applyModelSelection(match)}
                          className="w-full text-left px-3 py-2 text-[12px] text-[#222222] dark:text-white hover:bg-[#EFEFEF] dark:hover:bg-[#23262E] flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <span className="font-medium block truncate">
                              {match.model.brand} {match.model.line}
                              {match.matchedVersion ? ` · ${match.matchedVersion}` : ''}
                            </span>
                            {(match.matchedEngineSpec || match.matchedBatteryCapacityKwh || match.matchedDisplacementCc) && (
                              <span className="text-[10px] text-[#848992] dark:text-[#9CA3AF] block truncate">
                                {[
                                  match.matchedEngineSpec,
                                  match.matchedBatteryCapacityKwh,
                                  !match.matchedEngineSpec && match.matchedDisplacementCc
                                    ? `${match.matchedDisplacementCc} cc`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            )}
                          </div>
                          <span className="text-[10.5px] text-[#848992] dark:text-[#9CA3AF] shrink-0">
                            {getCatalogCategoryById(match.primaryCategoryId)?.label ?? match.primaryCategoryId}
                          </span>
                        </button>
                      </li>
                    ))}
                    {quickSearchSettled && quickSearchResults.length === 0 && (
                      <li>
                        <button
                          type="button"
                          data-testid="troppa-add-search-manual-fallback-btn"
                          onClick={activateManualFallbackFromSearch}
                          className="w-full text-left px-3 py-2.5 text-[11.5px] text-[#222222] dark:text-white hover:bg-[#EFEFEF] dark:hover:bg-[#23262E] cursor-pointer"
                        >
                          <span className="font-medium block">
                            No aparece en el catálogo: registrar «{quickSearch.trim()}» manualmente
                          </span>
                          <span className="text-[10px] text-[#848992] dark:text-[#9CA3AF]">
                            Se marcará como pendiente de validación
                          </span>
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </div>
            )}

            {/* Tipo de vehículo / Categoría */}
            <div>
              <label
                htmlFor="troppa-add-category"
                className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
              >
                {mobilityTab === 'carro_moto' ? 'Tipo de vehículo' : 'Categoría'}
              </label>
              <div className="relative">
                <select
                  id="troppa-add-category"
                  data-testid="troppa-add-category-select"
                  value={categoryId}
                  onChange={(e) => {
                    const nextCat = e.target.value;
                    setCategoryId(nextCat);
                    if (mobilityTab === 'carro_moto') {
                      clearDependentAfterCategory();
                    }
                    setError(null);
                  }}
                  className={`w-full h-[40px] pl-4 pr-9 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                    categoryId
                      ? 'text-[#222222] dark:text-white font-medium'
                      : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                  }`}
                >
                  <option value="">Elija una opción</option>
                  {mobilityTab === 'carro_moto' &&
                    TROPPA_VEHICLE_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  {mobilityTab === 'bicicleta' &&
                    TROPPA_BIKE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  {mobilityTab === 'patineta' &&
                    TROPPA_SCOOTER_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-3 top-1/2 -translate-y-1/2"
                />
              </div>
            </div>

            {mobilityTab === 'carro_moto' ? (
              <>
                {/* Marca & Línea comercial */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="troppa-add-brand"
                      className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                    >
                      Marca
                    </label>
                    <div className="relative">
                      <select
                        id="troppa-add-brand"
                        data-testid="troppa-add-brand-select"
                        value={brand}
                        disabled={!categoryId}
                        onChange={(e) => {
                          setBrand(e.target.value);
                          setCustomBrand('');
                          clearDependentAfterBrand();
                          setError(null);
                        }}
                        className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer disabled:opacity-55 ${
                          brand
                            ? 'text-[#222222] dark:text-white font-medium'
                            : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                        }`}
                      >
                        <option value="">{categoryId ? 'Elija marca' : 'Elija tipo primero'}</option>
                        {brandOptions.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                        {categoryId && <option value={MANUAL_OPTION_VALUE}>Otra marca (manual)</option>}
                      </select>
                      <ChevronDown
                        aria-hidden="true"
                        className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="troppa-add-line"
                      className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                    >
                      {isMotoSelected ? 'Referencia / línea' : 'Línea comercial'}
                    </label>
                    <div className="relative">
                      <select
                        id="troppa-add-line"
                        data-testid="troppa-add-line-select"
                        value={brand === MANUAL_OPTION_VALUE ? MANUAL_OPTION_VALUE : line}
                        disabled={!brand}
                        onChange={(e) => {
                          const nextLine = e.target.value;
                          setLine(nextLine);
                          setCustomLine('');
                          setModelYear('');
                          setGeneration('');
                          setVersion('');
                          setCustomVersion('');
                          clearTechnicalFields();
                          if (nextLine && nextLine !== MANUAL_OPTION_VALUE) {
                            applyVersionDetails(categoryId, effectiveBrand, nextLine, '', '', '');
                          }
                          setError(null);
                        }}
                        className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer disabled:opacity-55 ${
                          line || brand === MANUAL_OPTION_VALUE
                            ? 'text-[#222222] dark:text-white font-medium'
                            : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                        }`}
                      >
                        <option value="">{brand ? 'Elija línea' : 'Elija marca primero'}</option>
                        {lineOptions.map((item) => (
                          <option key={item.id} value={item.line}>
                            {item.line}
                          </option>
                        ))}
                        {brand && <option value={MANUAL_OPTION_VALUE}>Otra línea (manual)</option>}
                      </select>
                      <ChevronDown
                        aria-hidden="true"
                        className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
                      />
                    </div>
                  </div>
                </div>

                {/* Manual brand / line fallback inputs + pending_validation indicator */}
                {isManualReference && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {brand === MANUAL_OPTION_VALUE && (
                        <div>
                          <label
                            htmlFor="troppa-add-custom-brand"
                            className="block text-[11px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1"
                          >
                            Escribe la marca
                          </label>
                          <input
                            id="troppa-add-custom-brand"
                            data-testid="troppa-add-custom-brand-input"
                            type="text"
                            value={customBrand}
                            onChange={(e) => {
                              setCustomBrand(e.target.value);
                              setError(null);
                            }}
                            placeholder="Ej. Triumph, Chery..."
                            className="w-full h-[38px] px-3 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] text-[#222222] dark:text-white placeholder:text-[#B4B8BF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                          />
                        </div>
                      )}
                      <div className={brand === MANUAL_OPTION_VALUE ? '' : 'sm:col-span-2'}>
                        <label
                          htmlFor="troppa-add-custom-line"
                          className="block text-[11px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1"
                        >
                          Escribe la línea o referencia comercial
                        </label>
                        <input
                          id="troppa-add-custom-line"
                          data-testid="troppa-add-custom-line-input"
                          type="text"
                          value={customLine}
                          onChange={(e) => {
                            setCustomLine(e.target.value);
                            setError(null);
                          }}
                          placeholder="Ej. Street Triple 765, Tiggo 8 Pro..."
                          className="w-full h-[38px] px-3 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] text-[#222222] dark:text-white placeholder:text-[#B4B8BF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                        />
                      </div>
                    </div>
                    <div
                      data-testid="troppa-manual-pending-validation-notice"
                      className="flex items-start gap-2 rounded-[11px] bg-[#F7F8F9] dark:bg-[#191C22] border border-black/[0.05] dark:border-white/[0.08] px-3 py-2 text-[10.5px] text-[#6B7078] dark:text-[#9CA3AF]"
                    >
                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#848992]" />
                      <span>
                        Referencia manual: se guardará como{' '}
                        <strong className="font-semibold text-[#222222] dark:text-white">
                          Pendiente de validación
                        </strong>{' '}
                        hasta contrastarla con el RUNT o el catálogo oficial.
                      </span>
                    </div>
                  </div>
                )}

                {/* Año del modelo & Generación (or Cilindraje prioritized for motos) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="troppa-add-model"
                      className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                    >
                      Año del modelo
                    </label>
                    <div className="relative">
                      <select
                        id="troppa-add-model"
                        data-testid="troppa-add-model-select"
                        value={modelYear}
                        onChange={(e) => {
                          setModelYear(e.target.value);
                          setError(null);
                        }}
                        className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none tabular-nums focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                          modelYear
                            ? 'text-[#222222] dark:text-white font-medium'
                            : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                        }`}
                      >
                        <option value="">Elija año</option>
                        {yearOptions.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        aria-hidden="true"
                        className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="troppa-add-version"
                      className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                    >
                      Versión comercial
                    </label>
                    <div className="relative">
                      <select
                        ref={versionSelectRef}
                        id="troppa-add-version"
                        data-testid="troppa-add-version-select"
                        value={version}
                        disabled={!effectiveLine}
                        onChange={(e) => {
                          const nextVer = e.target.value;
                          setVersion(nextVer);
                          setCustomVersion('');
                          if (nextVer && nextVer !== MANUAL_OPTION_VALUE && !isManualReference) {
                            applyVersionDetails(
                              categoryId,
                              effectiveBrand,
                              effectiveLine,
                              modelYear,
                              generation,
                              nextVer
                            );
                          }
                        }}
                        className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer disabled:opacity-55 ${
                          version
                            ? 'text-[#222222] dark:text-white font-medium'
                            : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                        }`}
                      >
                        <option value="">Opcional</option>
                        {modelDetails.versions.map((v) => (
                          <option key={v.name} value={v.name}>
                            {v.name}
                          </option>
                        ))}
                        {effectiveLine && (
                          <option value={MANUAL_OPTION_VALUE}>Otra versión (manual)</option>
                        )}
                      </select>
                      <ChevronDown
                        aria-hidden="true"
                        className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
                      />
                    </div>
                  </div>
                </div>

                {version === MANUAL_OPTION_VALUE && (
                  <div>
                    <label
                      htmlFor="troppa-add-custom-version"
                      className="block text-[11px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1"
                    >
                      Escribe la versión comercial
                    </label>
                    <input
                      id="troppa-add-custom-version"
                      data-testid="troppa-add-custom-version-input"
                      type="text"
                      value={customVersion}
                      onChange={(e) => setCustomVersion(e.target.value)}
                      placeholder="Ej. Grand Touring, Intens, FI ABS..."
                      className="w-full h-[38px] px-3 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] text-[#222222] dark:text-white placeholder:text-[#B4B8BF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                    />
                  </div>
                )}

                {/* Generación */}
                {modelDetails.generations.length > 0 && (
                  <div>
                    <label
                      htmlFor="troppa-add-generation"
                      className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                    >
                      Generación
                    </label>
                    <div className="relative">
                      <select
                        id="troppa-add-generation"
                        data-testid="troppa-add-generation-select"
                        value={generation}
                        onChange={(e) => setGeneration(e.target.value)}
                        className={`w-full h-[40px] pl-4 pr-9 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                          generation
                            ? 'text-[#222222] dark:text-white font-medium'
                            : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                        }`}
                      >
                        <option value="">Automática según año</option>
                        {modelDetails.generations.map((g) => (
                          <option key={g.id} value={g.label}>
                            {g.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        aria-hidden="true"
                        className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-3 top-1/2 -translate-y-1/2"
                      />
                    </div>
                  </div>
                )}

                {/* Motocicletas: prioritize Cilindraje + Color right after Año/Versión */}
                {isMotoSelected ? (
                  <>
                    <div className="grid grid-cols-2 gap-2.5">
                      {renderDisplacementOrBatteryField()}
                      {renderColorField()}
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {renderEngineSpecField()}
                      <div>
                        <label
                          htmlFor="troppa-add-transmission"
                          className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                        >
                          Transmisión
                        </label>
                        <div className="relative">
                          <select
                            id="troppa-add-transmission"
                            data-testid="troppa-add-transmission-select"
                            value={transmission}
                            onChange={(e) => {
                              setTransmission(e.target.value);
                              setCustomTransmission('');
                            }}
                            className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                              transmission
                                ? 'text-[#222222] dark:text-white font-medium'
                                : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                            }`}
                          >
                            <option value="">Elija caja</option>
                            {transmissionOptions.map((tr) => (
                              <option key={tr} value={tr}>
                                {tr}
                              </option>
                            ))}
                            <option value={MANUAL_OPTION_VALUE}>Otra (manual)</option>
                          </select>
                          <ChevronDown
                            aria-hidden="true"
                            className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
                          />
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  /* Automóviles, SUV, Eléctricos, Híbridos, Comerciales */
                  <>
                    <div className="grid grid-cols-2 gap-2.5">
                      {renderEngineSpecField()}
                      {renderDisplacementOrBatteryField()}
                    </div>

                    {/* Optional PHEV battery capacity when hybrid has battery data */}
                    {!isElectricSelected && batteryOptions.length > 0 && (
                      <div>
                        <label
                          htmlFor="troppa-add-battery"
                          className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                        >
                          Capacidad de batería (kWh)
                        </label>
                        <div className="relative">
                          <select
                            id="troppa-add-battery"
                            data-testid="troppa-add-battery-select"
                            value={batteryCapacityKwh}
                            onChange={(e) => {
                              setBatteryCapacityKwh(e.target.value);
                              setCustomBatteryCapacityKwh('');
                            }}
                            className={`w-full h-[40px] pl-4 pr-9 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                              batteryCapacityKwh
                                ? 'text-[#222222] dark:text-white font-medium'
                                : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                            }`}
                          >
                            <option value="">Opcional</option>
                            {batteryOptions.map((bat) => (
                              <option key={bat} value={bat}>
                                {bat}
                              </option>
                            ))}
                            <option value={MANUAL_OPTION_VALUE}>Otra capacidad (manual)</option>
                          </select>
                          <ChevronDown
                            aria-hidden="true"
                            className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-3 top-1/2 -translate-y-1/2"
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Manual fallbacks for engine / cc / battery / transmission */}
                {engineSpec === MANUAL_OPTION_VALUE && (
                  <div>
                    <label
                      htmlFor="troppa-add-custom-engine"
                      className="block text-[11px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1"
                    >
                      Escribe la motorización
                    </label>
                    <input
                      id="troppa-add-custom-engine"
                      type="text"
                      maxLength={60}
                      value={customEngineSpec}
                      onChange={(e) => setCustomEngineSpec(e.target.value)}
                      placeholder="Ej. 1.5 Turbo 160 HP, Eléctrico 150 kW"
                      className="w-full h-[38px] px-3 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] text-[#222222] dark:text-white placeholder:text-[#B4B8BF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                    />
                  </div>
                )}

                {!isElectricSelected && displacementCc === MANUAL_OPTION_VALUE && (
                  <div>
                    <label
                      htmlFor="troppa-add-custom-cc"
                      className="block text-[11px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1"
                    >
                      Cilindraje exacto (cc)
                    </label>
                    <input
                      id="troppa-add-custom-cc"
                      type="text"
                      inputMode="numeric"
                      maxLength={5}
                      value={customDisplacementCc}
                      onChange={(e) =>
                        setCustomDisplacementCc(e.target.value.replace(/\D/g, '').slice(0, 5))
                      }
                      placeholder="Ej. 321"
                      className="w-full h-[38px] px-3 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] tabular-nums text-[#222222] dark:text-white placeholder:text-[#B4B8BF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                    />
                  </div>
                )}

                {showBatteryField && batteryCapacityKwh === MANUAL_OPTION_VALUE && (
                  <div>
                    <label
                      htmlFor="troppa-add-custom-battery"
                      className="block text-[11px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1"
                    >
                      Capacidad de batería exacta
                    </label>
                    <input
                      id="troppa-add-custom-battery"
                      type="text"
                      maxLength={32}
                      value={customBatteryCapacityKwh}
                      onChange={(e) => setCustomBatteryCapacityKwh(e.target.value)}
                      placeholder="Ej. 60.5 kWh"
                      className="w-full h-[38px] px-3 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] text-[#222222] dark:text-white placeholder:text-[#B4B8BF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                    />
                  </div>
                )}

                {/* Combustible & Transmisión (for non-motos) or Combustible & Carrocería (for motos) */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="troppa-add-fuel"
                      className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                    >
                      Combustible
                    </label>
                    <div className="relative">
                      <select
                        id="troppa-add-fuel"
                        data-testid="troppa-add-fuel-select"
                        value={fuelType}
                        onChange={(e) => setFuelType(e.target.value)}
                        className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                          fuelType
                            ? 'text-[#222222] dark:text-white font-medium'
                            : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                        }`}
                      >
                        <option value="">Elija tipo</option>
                        {fuelOptions.map((fuel) => (
                          <option key={fuel} value={fuel}>
                            {fuel}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        aria-hidden="true"
                        className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
                      />
                    </div>
                  </div>

                  {!isMotoSelected ? (
                    <div>
                      <label
                        htmlFor="troppa-add-transmission"
                        className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                      >
                        Transmisión
                      </label>
                      <div className="relative">
                        <select
                          id="troppa-add-transmission"
                          data-testid="troppa-add-transmission-select"
                          value={transmission}
                          onChange={(e) => {
                            setTransmission(e.target.value);
                            setCustomTransmission('');
                          }}
                          className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                            transmission
                              ? 'text-[#222222] dark:text-white font-medium'
                              : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                          }`}
                        >
                          <option value="">Elija caja</option>
                          {transmissionOptions.map((tr) => (
                            <option key={tr} value={tr}>
                              {tr}
                            </option>
                          ))}
                          <option value={MANUAL_OPTION_VALUE}>Otra (manual)</option>
                        </select>
                        <ChevronDown
                          aria-hidden="true"
                          className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="troppa-add-bodywork"
                        className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                      >
                        Carrocería / estilo
                      </label>
                      <div className="relative">
                        <select
                          id="troppa-add-bodywork"
                          data-testid="troppa-add-bodywork-select"
                          value={effectiveBodywork}
                          onChange={(e) => setBodywork(e.target.value)}
                          className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                            effectiveBodywork
                              ? 'text-[#222222] dark:text-white font-medium'
                              : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                          }`}
                        >
                          <option value="">Elija estilo</option>
                          {bodyworkOptions.map((bw) => (
                            <option key={bw} value={bw}>
                              {bw}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          aria-hidden="true"
                          className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {transmission === MANUAL_OPTION_VALUE && (
                  <div>
                    <label
                      htmlFor="troppa-add-custom-transmission"
                      className="block text-[11px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1"
                    >
                      Escribe la transmisión
                    </label>
                    <input
                      id="troppa-add-custom-transmission"
                      type="text"
                      maxLength={48}
                      value={customTransmission}
                      onChange={(e) => setCustomTransmission(e.target.value)}
                      placeholder="Ej. Automática 8 vel., DSG 7 vel."
                      className="w-full h-[38px] px-3 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] text-[#222222] dark:text-white placeholder:text-[#B4B8BF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                    />
                  </div>
                )}

                {/* Carrocería & Color (for non-motos) */}
                {!isMotoSelected && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="troppa-add-bodywork"
                        className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                      >
                        Carrocería
                      </label>
                      <div className="relative">
                        <select
                          id="troppa-add-bodywork"
                          data-testid="troppa-add-bodywork-select"
                          value={effectiveBodywork}
                          onChange={(e) => setBodywork(e.target.value)}
                          className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                            effectiveBodywork
                              ? 'text-[#222222] dark:text-white font-medium'
                              : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                          }`}
                        >
                          <option value="">Elija carrocería</option>
                          {bodyworkOptions.map((bw) => (
                            <option key={bw} value={bw}>
                              {bw}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          aria-hidden="true"
                          className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
                        />
                      </div>
                    </div>

                    {renderColorField()}
                  </div>
                )}

                {color === MANUAL_OPTION_VALUE && (
                  <div>
                    <label
                      htmlFor="troppa-add-custom-color"
                      className="block text-[11px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1"
                    >
                      Escribe el color exacto
                    </label>
                    <input
                      id="troppa-add-custom-color"
                      type="text"
                      value={customColor}
                      onChange={(e) => setCustomColor(e.target.value)}
                      placeholder="Ej. Negro Mate, Rojo Alma Cristal"
                      className="w-full h-[38px] px-3 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] text-[#222222] dark:text-white placeholder:text-[#B4B8BF] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                    />
                  </div>
                )}

                {/* Transparent Vehicle Preview Before Confirmation */}
                <VehicleRegistrationPreviewCard
                  vehicleType={isMotoSelected ? 'moto' : 'carro'}
                  categoryLabel={categoryLabel}
                  brand={effectiveBrand}
                  line={effectiveLine}
                  year={modelYear}
                  generation={generation}
                  version={effectiveVersion}
                  engineSpec={effectiveEngineSpec}
                  displacementCc={effectiveDisplacementCc}
                  bodywork={effectiveBodywork}
                  color={effectiveColor}
                  powertrain={inferredPowertrain}
                  isManualReference={isManualReference}
                  confirmed={previewPayload.confirmed}
                  onConfirmChange={setPreviewPayload}
                  onRequestCorrection={handleRequestCorrection}
                  variant="sheet"
                />
              </>
            ) : (
              /* Bicicleta / Patineta: Año & Marca */
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="troppa-add-model"
                    className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                  >
                    Año del modelo
                  </label>
                  <div className="relative">
                    <select
                      id="troppa-add-model"
                      data-testid="troppa-add-model-select"
                      value={modelYear}
                      onChange={(e) => setModelYear(e.target.value)}
                      className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none tabular-nums focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                        modelYear
                          ? 'text-[#222222] dark:text-white font-medium'
                          : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                      }`}
                    >
                      <option value="">Elija año</option>
                      {fallbackYears.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="troppa-add-brand"
                    className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
                  >
                    Marca
                  </label>
                  <div className="relative">
                    <select
                      id="troppa-add-brand"
                      data-testid="troppa-add-brand-select"
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      className={`w-full h-[40px] pl-3 pr-7 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                        brand
                          ? 'text-[#222222] dark:text-white font-medium'
                          : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                      }`}
                    >
                      <option value="">Elija marca</option>
                      {brandOptions.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-2.5 top-1/2 -translate-y-1/2"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Ciudad */}
            <div>
              <label
                htmlFor="troppa-add-city"
                className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
              >
                Ciudad
              </label>
              <div className="relative">
                <select
                  id="troppa-add-city"
                  data-testid="troppa-add-city-select"
                  value={city}
                  onChange={(e) => setCity(e.target.value as ColombianCityCode | '')}
                  className={`w-full h-[40px] pl-4 pr-9 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer ${
                    city
                      ? 'text-[#222222] dark:text-white font-medium'
                      : 'text-[#B4B8BF] dark:text-[#8E95A2] font-light'
                  }`}
                >
                  <option value="">Elija una opción</option>
                  {COLOMBIAN_CITIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-3 top-1/2 -translate-y-1/2"
                />
              </div>
            </div>
          </section>

          {/* Card 2: Datos del propietario */}
          <section className="rounded-[22px] bg-white dark:bg-[#23262E] p-4 shadow-[0_3px_14px_rgba(0,0,0,0.03)] border border-black/[0.02] dark:border-white/[0.06] space-y-3.5">
            <h3 className="text-[15.5px] font-display font-light text-[#2B2B2B] dark:text-[#E5E7EB] tracking-[-0.015em]">
              Datos del <strong className="font-bold text-[#1D1D1D] dark:text-white">propietario</strong>
            </h3>

            {/* Tipo de documento */}
            <div>
              <label
                htmlFor="troppa-add-doc-type"
                className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
              >
                Tipo de documento
              </label>
              <div className="relative">
                <select
                  id="troppa-add-doc-type"
                  data-testid="troppa-add-doc-type-select"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as TroppaOwnerDocType)}
                  className="w-full h-[40px] pl-4 pr-9 rounded-[11px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] text-[#7D828A] dark:text-[#E5E7EB] font-light appearance-none focus:outline-none focus:ring-2 focus:ring-[#B5ED33] cursor-pointer"
                >
                  {TROPPA_OWNER_DOC_TYPES.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none w-4 h-4 text-[#2B2B2B] dark:text-[#D1D5DB] stroke-[1.8] absolute right-3 top-1/2 -translate-y-1/2"
                />
              </div>
            </div>

            {/* Número de documento */}
            <div>
              <label
                htmlFor="troppa-add-doc-number"
                className="block text-[11.5px] font-light text-[#848992] dark:text-[#9CA3AF] mb-1.5"
              >
                Número de documento
              </label>
              <input
                id="troppa-add-doc-number"
                data-testid="troppa-add-doc-number-input"
                type="text"
                inputMode="numeric"
                maxLength={12}
                value={docNumber}
                onChange={(e) => {
                  setDocNumber(e.target.value.replace(/\D/g, '').slice(0, 12));
                  setError(null);
                }}
                placeholder="6 a 10 dígitos numéricos"
                className="w-full h-[40px] px-4 rounded-full bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] text-[12.5px] text-[#222222] dark:text-white placeholder:text-[#B4B8BF] dark:placeholder:text-[#6B7280] placeholder:font-light tabular-nums focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
              />
            </div>

            {/* Privacy Lock Notice (Ley 1581 de 2012) */}
            <div className="flex items-start gap-2 pt-0.5 text-[10px] leading-[1.35] text-[#A2A7B0] dark:text-[#9CA3AF] font-light">
              <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#A2A7B0] dark:text-[#9CA3AF] stroke-[1.6]" aria-hidden="true" />
              <p>
                Nunca almacenamos tu documento completo en texto plano; solo se conserva
                enmascarado y con hash criptográfico (Ley 1581 de 2012).
              </p>
            </div>
          </section>

          {/* Legal Checkboxes (Habeas Data Colombia + Ownership Confirmation) */}
          <div className="px-1.5 space-y-3 pt-1">
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <span className="relative flex items-center justify-center mt-0.5 shrink-0">
                <input
                  type="checkbox"
                  data-testid="troppa-consent-habeas"
                  checked={acceptedHabeasData}
                  onChange={(e) => {
                    setAcceptedHabeasData(e.target.checked);
                    setError(null);
                  }}
                  className="peer sr-only"
                />
                <span className="w-5 h-5 rounded-[6px] border border-[#DCDEE3] dark:border-white/20 bg-white dark:bg-[#23262E] shadow-[0_1px_3px_rgba(0,0,0,0.05)] peer-checked:bg-[#B5ED33] peer-checked:border-[#94CC16] flex items-center justify-center transition-colors">
                  {acceptedHabeasData && (
                    <Check className="w-3.5 h-3.5 text-[#1D2215] stroke-[3]" />
                  )}
                </span>
              </span>
              <span className="text-[11.5px] font-light leading-[1.4] text-[#848992] dark:text-[#9CA3AF]">
                Autorizo el tratamiento de mis datos personales para consultar información
                vehicular y enviar recordatorios conforme a la ley 1581 de 2012 (Habeas Data
                Colombia).{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    setShowPrivacyNotice((prev) => !prev);
                  }}
                  className="text-[#4AA3DF] hover:text-[#2B87C5] dark:text-[#60A5FA] dark:hover:text-[#93C5FD] underline font-normal cursor-pointer"
                >
                  Ver aviso de privacidad
                </button>
              </span>
            </label>

            {showPrivacyNotice && (
              <div className="rounded-2xl bg-white dark:bg-[#23262E] border border-black/[0.06] dark:border-white/[0.08] p-3 text-[11px] leading-relaxed text-[#52565E] dark:text-[#CBD0D8]">
                <p className="font-semibold text-[#222222] dark:text-white mb-1">
                  Aviso de privacidad · Ley 1581 de 2012
                </p>
                <p>
                  Troppa utiliza la placa y el documento autorizado únicamente para organizar
                  las vigencias de tu vehículo (Pico y Placa, SOAT, Tecnomecánica, multas e
                  impuestos) y generar recordatorios. Tu número de documento nunca se guarda en
                  texto plano en el dispositivo: solo se conserva enmascarado y mediante hash.
                </p>
              </div>
            )}

            <label className="flex items-start gap-3 cursor-pointer select-none">
              <span className="relative flex items-center justify-center mt-0.5 shrink-0">
                <input
                  type="checkbox"
                  data-testid="troppa-consent-owner"
                  checked={confirmedOwnership}
                  onChange={(e) => {
                    setConfirmedOwnership(e.target.checked);
                    setError(null);
                  }}
                  className="peer sr-only"
                />
                <span className="w-5 h-5 rounded-[6px] border border-[#DCDEE3] dark:border-white/20 bg-white dark:bg-[#23262E] shadow-[0_1px_3px_rgba(0,0,0,0.05)] peer-checked:bg-[#B5ED33] peer-checked:border-[#94CC16] flex items-center justify-center transition-colors">
                  {confirmedOwnership && (
                    <Check className="w-3.5 h-3.5 text-[#1D2215] stroke-[3]" />
                  )}
                </span>
              </span>
              <span className="text-[11.5px] font-light leading-[1.4] text-[#848992] dark:text-[#9CA3AF]">
                Confirmo que soy el propietario o cuento con autorización expresa del titular
                para consultar este vehículo.
              </span>
            </label>

            {/* Semáforo de 4 colores Legend */}
            <div className="pt-1.5 space-y-1.5">
              <p className="text-[10px] font-light text-[#A2A7B0] dark:text-[#9CA3AF]">Semáforo de 4 colores:</p>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[9.5px] font-light text-[#9A9FA6] dark:text-[#9CA3AF]">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full bg-[#8CE024] shrink-0"
                  />
                  Verde (Vigente)
                </span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full bg-[#F5D020] shrink-0"
                  />
                  Amarillo (Próximo a vencer)
                </span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full bg-[#E52620] shrink-0"
                  />
                  Rojo (Vencido)
                </span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full bg-[#B5B9C0] shrink-0"
                  />
                  Gris (Sin verificar)
                </span>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                data-testid="troppa-add-vehicle-error"
                className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 px-3 py-2 text-[11.5px] font-semibold text-rose-700 dark:text-rose-200"
              >
                {error}
              </p>
            )}
          </div>

          {/* Primary Acid-Lime Pill CTA Button */}
          <div className="pt-1 pb-2.5 px-3">
            <button
              type="submit"
              data-testid="troppa-add-vehicle-submit-btn"
              className="w-full h-[46px] rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2215] text-[15px] font-bold font-display tracking-[0.02em] uppercase shadow-[0_8px_20px_rgba(181,237,51,0.36)] active:scale-[0.985] transition-all cursor-pointer"
            >
              AGREGAR VEHÍCULO
            </button>
          </div>
        </div>
      </form>
    </TroppaSheetShell>
  );
};
