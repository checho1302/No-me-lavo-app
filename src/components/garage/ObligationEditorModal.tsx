import React, { useEffect, useRef, useState } from 'react';
import {
  Bike,
  Camera,
  Car,
  Check,
  ExternalLink,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  COLOMBIAN_CITIES,
  OFFICIAL_VEHICLE_SOURCES,
  getCityOption,
  type ColombianCityCode,
  type FineRecord,
  type GarageVehicleRecord,
  type MaintenanceReminderItem,
  type TaxPaymentStatus,
} from '../../utils/garageLogic';
import {
  formatCop,
  formatShortDisplayDate,
  generateLocalId,
  getTodayIsoDate,
  type VehicleType,
} from '../../utils/vehicleLogic';
import {
  describeVehicleImageSource,
  isUserProvidedVehiclePhoto,
} from '../../utils/vehicleSideImageLogic';
import { useFirebaseAuth } from '../../contexts/FirebaseAuthContext';
import { optimizeImageToTransparentWebP } from '../../services/troppaStorageService';
import { ColombianPlateBadge } from './ColombianPlateBadge';

export type ObligationEditorSection =
  | 'specs'
  | 'soat'
  | 'rtm'
  | 'fines'
  | 'taxes'
  | 'reminder';

interface ObligationEditorModalProps {
  open: boolean;
  section: ObligationEditorSection | null;
  vehicle: GarageVehicleRecord | null;
  onClose: () => void;
  onSaveVehicle: (updated: GarageVehicleRecord) => void;
}

export const ObligationEditorModal: React.FC<ObligationEditorModalProps> = ({
  open,
  section,
  vehicle,
  onClose,
  onSaveVehicle,
}) => {
  const {
    user: firebaseUser,
    replaceVehicleWithUserPhoto,
    clearUserVehiclePhoto,
  } = useFirebaseAuth();
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoFeedback, setPhotoFeedback] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Specs state
  const [type, setType] = useState<VehicleType>('carro');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [line, setLine] = useState('');
  const [version, setVersion] = useState('');
  const [generation, setGeneration] = useState('');
  const [year, setYear] = useState('');
  const [color, setColor] = useState('');
  const [displacementCc, setDisplacementCc] = useState('');
  const [vehicleClassLabel, setVehicleClassLabel] = useState('');
  const [bodywork, setBodywork] = useState('');
  const [fuelType, setFuelType] = useState('');
  const [city, setCity] = useState<ColombianCityCode>('bogota');
  const [serviceType, setServiceType] = useState<'particular' | 'publico'>('particular');
  const [powertrain, setPowertrain] = useState<'combustion' | 'hibrido' | 'electrico'>('combustion');

  // SOAT / RTM state
  const [soatDate, setSoatDate] = useState('');
  const [soatInsurer, setSoatInsurer] = useState('');
  const [rtmDate, setRtmDate] = useState('');
  const [rtmCdaName, setRtmCdaName] = useState('');

  // Fines state
  const [finesItems, setFinesItems] = useState<FineRecord[]>([]);
  const [fineNumber, setFineNumber] = useState('');
  const [fineDate, setFineDate] = useState(getTodayIsoDate());
  const [fineReason, setFineReason] = useState('');
  const [fineAmount, setFineAmount] = useState('');
  const [fineDiscountDate, setFineDiscountDate] = useState('');
  const [fineStatus, setFineStatus] = useState<FineRecord['status']>('pendiente');
  const [fineError, setFineError] = useState<string | null>(null);

  // Taxes state
  const [taxYear, setTaxYear] = useState(String(new Date().getFullYear()));
  const [taxStatus, setTaxStatus] = useState<TaxPaymentStatus>('pending_query');
  const [taxDueDate, setTaxDueDate] = useState('');
  const [taxDiscountDate, setTaxDiscountDate] = useState('');
  const [taxAmount, setTaxAmount] = useState('');

  // Maintenance reminder state
  const [remTitle, setRemTitle] = useState('');
  const [remCategory, setRemCategory] = useState<MaintenanceReminderItem['category']>('frenos');
  const [remDueDate, setRemDueDate] = useState('');
  const [remDueKm, setRemDueKm] = useState('');
  const [remNotes, setRemNotes] = useState('');
  const [remError, setRemError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !vehicle) return;
    setType(vehicle.profile.vehicle.type);
    setBrand(vehicle.profile.vehicle.brand);
    setModel(vehicle.profile.vehicle.model);
    setLine(vehicle.meta.line);
    setVersion(vehicle.meta.version ?? '');
    setGeneration(vehicle.meta.generation ?? '');
    setYear(vehicle.profile.vehicle.year ?? '');
    setColor(vehicle.meta.color);
    setDisplacementCc(vehicle.profile.vehicle.displacementCc);
    setVehicleClassLabel(vehicle.meta.vehicleClassLabel ?? '');
    setBodywork(vehicle.meta.bodywork ?? '');
    setFuelType(vehicle.meta.fuelType ?? '');
    setCity(vehicle.meta.city);
    setServiceType(vehicle.meta.serviceType);
    setPowertrain(vehicle.meta.powertrain ?? 'combustion');

    setSoatDate(vehicle.profile.documents.soatExpiryDate ?? '');
    setSoatInsurer(vehicle.meta.soatInsurer);
    setRtmDate(vehicle.profile.documents.rtmExpiryDate ?? '');
    setRtmCdaName(vehicle.meta.rtmCdaName);

    setFinesItems(vehicle.meta.fines.items);
    setFineNumber('');
    setFineDate(getTodayIsoDate());
    setFineReason('');
    setFineAmount('');
    setFineDiscountDate('');
    setFineStatus('pendiente');
    setFineError(null);

    setTaxYear(String(vehicle.meta.taxes.year));
    setTaxStatus(vehicle.meta.taxes.status);
    setTaxDueDate(vehicle.meta.taxes.dueDate ?? '');
    setTaxDiscountDate(vehicle.meta.taxes.discountDueDate ?? '');
    setTaxAmount(vehicle.meta.taxes.amountCop ? String(vehicle.meta.taxes.amountCop) : '');

    setRemTitle('');
    setRemCategory('frenos');
    setRemDueDate('');
    setRemDueKm(
      vehicle.profile.odometer.currentKm > 0
        ? String(vehicle.profile.odometer.currentKm + 5000)
        : ''
    );
    setRemNotes('');
    setRemError(null);
    setPhotoFeedback(null);
    setPhotoError(null);
  }, [open, section, vehicle]);

  if (!open || !section || !vehicle) return null;

  const cityInfo = getCityOption(vehicle.meta.city);
  const runtUrl = OFFICIAL_VEHICLE_SOURCES.find((s) => s.id === 'runt')!.url;
  const simitUrl = OFFICIAL_VEHICLE_SOURCES.find((s) => s.id === 'simit')!.url;

  const headerMeta: Record<
    ObligationEditorSection,
    { title: string; subtitle: string; officialLabel?: string; officialUrl?: string }
  > = {
    specs: {
      title: 'Ficha técnica del vehículo',
      subtitle: 'Registra los datos de tu tarjeta de propiedad o consulta en RUNT',
      officialLabel: 'Consultar en RUNT',
      officialUrl: runtUrl,
    },
    soat: {
      title: 'Estado del SOAT',
      subtitle: 'Actualiza la fecha de vencimiento verificada en RUNT o en tu póliza',
      officialLabel: 'Consultar SOAT en RUNT',
      officialUrl: runtUrl,
    },
    rtm: {
      title: 'Revisión Tecnomecánica (RTM)',
      subtitle: 'Registra la vigencia de tu certificado del CDA verificado en RUNT',
      officialLabel: 'Consultar RTM en RUNT',
      officialUrl: runtUrl,
    },
    fines: {
      title: 'Multas y comparendos (SIMIT)',
      subtitle: 'Registra el resultado de tu consulta oficial en SIMIT',
      officialLabel: 'Abrir portal SIMIT',
      officialUrl: simitUrl,
    },
    taxes: {
      title: 'Impuestos vehiculares',
      subtitle: `Consulta vigencia en ${cityInfo.taxAuthority} y actualiza tu estado`,
      officialLabel: 'Abrir Secretaría de Hacienda',
      officialUrl: cityInfo.taxUrl,
    },
    reminder: {
      title: 'Nuevo recordatorio de mantenimiento',
      subtitle: 'Programa alertas por fecha o kilometraje para este vehículo',
    },
  };

  const currentHeader = headerMeta[section];
  const todayIso = getTodayIsoDate();

  const handleSaveSpecs = (e: React.FormEvent) => {
    e.preventDefault();
    const hasSpecs = Boolean(
      brand.trim() ||
        model.trim() ||
        line.trim() ||
        year.trim() ||
        color.trim() ||
        bodywork.trim() ||
        fuelType.trim()
    );
    const resolvedLine = line.trim() || model.trim();
    const resolvedModel = model.trim() || line.trim();
    onSaveVehicle({
      ...vehicle,
      profile: {
        ...vehicle.profile,
        vehicle: {
          ...vehicle.profile.vehicle,
          type,
          brand: brand.trim(),
          model: resolvedModel,
          year: year.trim().replace(/[^0-9]/g, '').slice(0, 4),
          displacementCc: displacementCc.trim().replace(/[^0-9]/g, ''),
        },
      },
      meta: {
        ...vehicle.meta,
        line: resolvedLine,
        version: version.trim() || undefined,
        generation: generation.trim() || undefined,
        color: color.trim(),
        vehicleClassLabel: vehicleClassLabel.trim() || vehicle.meta.vehicleClassLabel,
        bodywork: bodywork.trim(),
        fuelType: fuelType.trim(),
        city,
        serviceType,
        powertrain,
        specsStatus: hasSpecs ? 'verified' : 'pending',
        specsCheckedAt: hasSpecs ? todayIso : null,
      },
    });
    onClose();
  };

  const imageAttribution = describeVehicleImageSource(vehicle.meta.sideImageSource);
  const hasUserRealPhoto = isUserProvidedVehiclePhoto(
    vehicle.meta.sideImageSource,
    vehicle.meta.sideImageStoragePath
  );

  const handleUploadUserVehiclePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setPhotoError('Selecciona una imagen válida en formato PNG, JPG o WebP.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setPhotoError('La fotografía no debe superar los 10 MB.');
      return;
    }

    setPhotoUploading(true);
    setPhotoError(null);
    setPhotoFeedback(null);

    try {
      const nowIso = new Date().toISOString();
      if (firebaseUser) {
        const uploaded = await replaceVehicleWithUserPhoto({
          vehicleId: vehicle.id,
          plate: vehicle.plate,
          file,
          fileName: file.name,
          removeBackground: true,
          vehicleColorHint: vehicle.meta.color,
        });
        if (!uploaded) {
          throw new Error('No se pudo subir la fotografía en este momento.');
        }
        onSaveVehicle({
          ...vehicle,
          meta: {
            ...vehicle.meta,
            sideImageStoragePath: uploaded.storagePath,
            sideImageUrl: null,
            sideImageSource: 'user_photo',
            imageCreatedAt: nowIso,
            imageVerificationStatus: 'user_confirmed',
            imageIsRepresentative: false,
          },
        });
      } else {
        const optimized = await optimizeImageToTransparentWebP(file, {
          removeBackground: true,
          maxDimension: 960,
          quality: 0.88,
        });
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ''));
          reader.onerror = () => reject(new Error('No se pudo procesar la fotografía.'));
          reader.readAsDataURL(optimized.blob);
        });
        onSaveVehicle({
          ...vehicle,
          meta: {
            ...vehicle.meta,
            sideImageStoragePath: null,
            sideImageUrl: dataUrl,
            sideImageSource: 'user_photo',
            imageCreatedAt: nowIso,
            imageVerificationStatus: 'user_confirmed',
            imageIsRepresentative: false,
          },
        });
      }
      setPhotoFeedback('Fotografía real optimizada con fondo transparente y guardada correctamente.');
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'No se pudo guardar tu fotografía.'
      );
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleRestoreAutomaticImage = async () => {
    setPhotoUploading(true);
    setPhotoError(null);
    setPhotoFeedback(null);
    try {
      if (firebaseUser) {
        await clearUserVehiclePhoto({ vehicleId: vehicle.id });
      }
      onSaveVehicle({
        ...vehicle,
        meta: {
          ...vehicle.meta,
          sideImageStoragePath: null,
          sideImageUrl: null,
          sideImageSource: 'generic_silhouette',
          imageCreatedAt: null,
          imageVerificationStatus: 'pending',
          imageIsRepresentative: true,
        },
      });
      setPhotoFeedback('Imagen automática restablecida para este vehículo.');
    } catch {
      setPhotoError('No se pudo restablecer la imagen automática.');
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleSaveSoat = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveVehicle({
      ...vehicle,
      profile: {
        ...vehicle.profile,
        documents: {
          ...vehicle.profile.documents,
          soatExpiryDate: soatDate || null,
        },
      },
      meta: {
        ...vehicle.meta,
        soatInsurer: soatInsurer.trim(),
        soatCheckedAt: soatDate ? todayIso : null,
      },
    });
    onClose();
  };

  const handleSaveRtm = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveVehicle({
      ...vehicle,
      profile: {
        ...vehicle.profile,
        documents: {
          ...vehicle.profile.documents,
          rtmExpiryDate: rtmDate || null,
        },
      },
      meta: {
        ...vehicle.meta,
        rtmCdaName: rtmCdaName.trim(),
        rtmCheckedAt: rtmDate ? todayIso : null,
      },
    });
    onClose();
  };

  const handleAddFineItem = () => {
    const parsedAmount = Math.round(Number(fineAmount.replace(/[^0-9]/g, '')));
    if (!fineReason.trim()) {
      setFineError('Ingresa el código o motivo del comparendo.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFineError('Ingresa un valor en COP mayor a $0.');
      return;
    }
    setFineError(null);
    const nextItem: FineRecord = {
      id: generateLocalId('fine'),
      comparendoNumber: fineNumber.trim() || `SIMIT-${Date.now().toString().slice(-5)}`,
      date: fineDate || todayIso,
      reason: fineReason.trim(),
      amountCop: parsedAmount,
      discountDeadline: fineDiscountDate || null,
      status: fineStatus,
    };
    setFinesItems((prev) => [nextItem, ...prev]);
    setFineNumber('');
    setFineReason('');
    setFineAmount('');
    setFineDiscountDate('');
  };

  const handleSaveFines = (markNoFines = false) => {
    const itemsToSave = markNoFines ? [] : finesItems;
    onSaveVehicle({
      ...vehicle,
      meta: {
        ...vehicle.meta,
        fines: {
          consultationStatus: 'verified',
          lastCheckedAt: todayIso,
          sourceLabel: 'SIMIT Oficial',
          items: itemsToSave,
        },
      },
    });
    onClose();
  };

  const handleMarkFinesPending = () => {
    onSaveVehicle({
      ...vehicle,
      meta: {
        ...vehicle.meta,
        fines: {
          consultationStatus: 'pending',
          lastCheckedAt: null,
          sourceLabel: 'SIMIT (Pendiente de consulta)',
          items: [],
        },
      },
    });
    onClose();
  };

  const handleSaveTaxes = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedYear = Number(taxYear.replace(/[^0-9]/g, '')) || new Date().getFullYear();
    const parsedAmount = taxAmount.trim()
      ? Math.max(0, Math.round(Number(taxAmount.replace(/[^0-9]/g, '')) || 0))
      : null;

    onSaveVehicle({
      ...vehicle,
      meta: {
        ...vehicle.meta,
        taxes: {
          consultationStatus: taxStatus === 'pending_query' ? 'pending' : 'verified',
          year: parsedYear,
          status: taxStatus,
          dueDate: taxDueDate || null,
          discountDueDate: taxDiscountDate || null,
          amountCop: parsedAmount,
          lastCheckedAt: taxStatus === 'pending_query' ? null : todayIso,
          sourceLabel: cityInfo.taxAuthority,
        },
      },
    });
    onClose();
  };

  const handleSaveReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim()) {
      setRemError('Describe el mantenimiento a recordar (ej. Pastillas de freno).');
      return;
    }
    const parsedKm = remDueKm.trim()
      ? Math.max(0, Math.round(Number(remDueKm.replace(/[^0-9]/g, '')) || 0))
      : null;
    if (!remDueDate && (!parsedKm || parsedKm <= 0)) {
      setRemError('Define al menos una fecha límite o un kilometraje objetivo.');
      return;
    }
    setRemError(null);
    const newItem: MaintenanceReminderItem = {
      id: generateLocalId('rem'),
      title: remTitle.trim(),
      category: remCategory,
      dueDate: remDueDate || null,
      dueKm: parsedKm && parsedKm > 0 ? parsedKm : null,
      notes: remNotes.trim() || undefined,
      completedAt: null,
    };
    onSaveVehicle({
      ...vehicle,
      meta: {
        ...vehicle.meta,
        maintenanceReminders: [newItem, ...vehicle.meta.maintenanceReminders],
      },
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-slate-950/45 dark:bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="obligation-editor-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] liquid-glass-sheet overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-900/20 dark:bg-white/25 mx-auto mt-3 sm:hidden" />

        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-slate-900/10 dark:border-white/12">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <ColombianPlateBadge
                plate={vehicle.plate}
                serviceType={vehicle.meta.serviceType}
                size="xs"
              />
              <h2
                id="obligation-editor-title"
                className="text-base font-bold text-slate-900 dark:text-white font-display truncate"
              >
                {currentHeader.title}
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300/80">
              {currentHeader.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor"
            className="w-10 h-10 rounded-full liquid-glass-chip flex items-center justify-center text-slate-700 dark:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-4">
          {/* Direct Official Source Button */}
          {currentHeader.officialUrl && currentHeader.officialLabel && (
            <a
              href={currentHeader.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[42px] px-4 rounded-xl liquid-glass-tile flex items-center justify-between gap-2 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:brightness-105"
            >
              <span>{currentHeader.officialLabel} (fuente oficial autorizada)</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          )}

          {/* 1. SPECS EDITOR */}
          {section === 'specs' && (
            <form onSubmit={handleSaveSpecs} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full liquid-glass-chip">
                <button
                  type="button"
                  onClick={() => setType('carro')}
                  className={`min-h-[38px] rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    type === 'carro' ? 'liquid-glass-blue text-white' : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Car className="w-3.5 h-3.5" /> Carro
                </button>
                <button
                  type="button"
                  onClick={() => setType('moto')}
                  className={`min-h-[38px] rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    type === 'moto' ? 'liquid-glass-blue text-white' : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Bike className="w-3.5 h-3.5" /> Motocicleta
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="edit-brand" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Marca
                  </label>
                  <input
                    id="edit-brand"
                    type="text"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Ej. Mazda, Yamaha"
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-model" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Línea / referencia comercial
                  </label>
                  <input
                    id="edit-model"
                    type="text"
                    value={model || line}
                    onChange={(e) => {
                      setModel(e.target.value);
                      setLine(e.target.value);
                    }}
                    placeholder="Ej. Mazda 3, MT-03, Corolla"
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-version" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Versión
                  </label>
                  <input
                    id="edit-version"
                    type="text"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="Ej. XEI, Grand Touring, ABS FI"
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-generation" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Generación (opcional)
                  </label>
                  <input
                    id="edit-generation"
                    type="text"
                    value={generation}
                    onChange={(e) => setGeneration(e.target.value)}
                    placeholder="Ej. 2nd Gen, 4th Gen (BP)"
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-year" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Año del modelo
                  </label>
                  <input
                    id="edit-year"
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
                  <label htmlFor="edit-color" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Color
                  </label>
                  <input
                    id="edit-color"
                    type="text"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="Ej. Gris Máquina"
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-cc" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Cilindraje (cc)
                  </label>
                  <input
                    id="edit-cc"
                    type="number"
                    inputMode="numeric"
                    min={50}
                    max={8000}
                    value={displacementCc}
                    onChange={(e) => setDisplacementCc(e.target.value)}
                    placeholder="Ej. 2000"
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="edit-city" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Ciudad (Pico y Placa)
                  </label>
                  <select
                    id="edit-city"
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
                <div>
                  <label htmlFor="edit-service" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Tipo de servicio
                  </label>
                  <select
                    id="edit-service"
                    value={serviceType}
                    onChange={(e) =>
                      setServiceType(e.target.value === 'publico' ? 'publico' : 'particular')
                    }
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  >
                    <option value="particular">Particular (Placa amarilla)</option>
                    <option value="publico">Público (Placa blanca)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-class" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Clase de vehículo
                  </label>
                  <input
                    id="edit-class"
                    type="text"
                    value={vehicleClassLabel}
                    onChange={(e) => setVehicleClassLabel(e.target.value)}
                    placeholder={type === 'moto' ? 'Ej. Motocicleta' : 'Ej. Automóvil, Camioneta'}
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-bodywork" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Carrocería
                  </label>
                  <input
                    id="edit-bodywork"
                    type="text"
                    value={bodywork}
                    onChange={(e) => setBodywork(e.target.value)}
                    placeholder={type === 'moto' ? 'Ej. Naked, Scooter, Turismo' : 'Ej. Sedán, Hatchback, SUV'}
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-fuel" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Combustible
                  </label>
                  <select
                    id="edit-fuel"
                    value={fuelType}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFuelType(val);
                      if (val === 'Eléctrico') setPowertrain('electrico');
                      else if (val === 'Híbrido') setPowertrain('hibrido');
                      else if (val) setPowertrain('combustion');
                    }}
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  >
                    <option value="">Seleccionar combustible</option>
                    <option value="Gasolina">Gasolina</option>
                    <option value="Diésel">Diésel</option>
                    <option value="Híbrido">Híbrido</option>
                    <option value="Eléctrico">Eléctrico</option>
                    <option value="Gasolina / Gas">Gasolina / Gas (GNV)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-powertrain" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Tecnología / Motorización (Pico y Placa)
                  </label>
                  <select
                    id="edit-powertrain"
                    value={powertrain}
                    onChange={(e) =>
                      setPowertrain(
                        e.target.value === 'electrico' || e.target.value === 'hibrido'
                          ? e.target.value
                          : 'combustion'
                      )
                    }
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  >
                    <option value="combustion">Gasolina / Diésel (Combustión)</option>
                    <option value="hibrido">Híbrido (HEV / PHEV)</option>
                    <option value="electrico">100% Eléctrico</option>
                  </select>
                </div>
              </div>

              {/* Vehicle image attribution + owner photo replacement (Priority 1) */}
              <div className="rounded-2xl liquid-glass-tile p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-900 dark:text-white">
                      Imagen del vehículo · {imageAttribution.label}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300/85 leading-snug mt-0.5">
                      {imageAttribution.notice}
                    </p>
                  </div>
                </div>

                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadUserVehiclePhoto}
                  className="hidden"
                  aria-label="Subir fotografía real del vehículo"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="upload-user-vehicle-photo-btn"
                    disabled={photoUploading}
                    onClick={() => photoInputRef.current?.click()}
                    className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    {photoUploading
                      ? 'Optimizando WebP...'
                      : hasUserRealPhoto
                        ? 'Cambiar foto propia'
                        : 'Subir foto propia'}
                  </button>

                  {hasUserRealPhoto && (
                    <button
                      type="button"
                      data-testid="restore-auto-vehicle-image-btn"
                      disabled={photoUploading}
                      onClick={handleRestoreAutomaticImage}
                      className="min-h-[38px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Usar imagen automática
                    </button>
                  )}
                </div>

                {photoFeedback && (
                  <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    {photoFeedback}
                  </p>
                )}
                {photoError && (
                  <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {photoError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] px-4 rounded-full liquid-glass-blue text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" /> Guardar ficha técnica
              </button>
            </form>
          )}

          {/* 2. SOAT EDITOR */}
          {section === 'soat' && (
            <form onSubmit={handleSaveSoat} className="space-y-3.5">
              <div>
                <label htmlFor="edit-soat-date" className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1.5">
                  Fecha de vencimiento del SOAT
                </label>
                <input
                  id="edit-soat-date"
                  type="date"
                  value={soatDate}
                  onChange={(e) => setSoatDate(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                />
              </div>
              <div>
                <label htmlFor="edit-soat-insurer" className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1.5">
                  Aseguradora (opcional)
                </label>
                <input
                  id="edit-soat-insurer"
                  type="text"
                  value={soatInsurer}
                  onChange={(e) => setSoatInsurer(e.target.value)}
                  placeholder="Ej. SURA, Seguros Bolívar, Mundial, AXA Colpatria"
                  className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                {soatDate && (
                  <button
                    type="button"
                    onClick={() => setSoatDate('')}
                    className="min-h-[44px] px-4 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Dejar pendiente
                  </button>
                )}
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] px-4 rounded-full liquid-glass-blue text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                >
                  <Check className="w-4 h-4" /> Guardar estado SOAT
                </button>
              </div>
            </form>
          )}

          {/* 3. RTM EDITOR */}
          {section === 'rtm' && (
            <form onSubmit={handleSaveRtm} className="space-y-3.5">
              <div>
                <label htmlFor="edit-rtm-date" className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1.5">
                  Fecha de vencimiento Revisión Tecnomecánica
                </label>
                <input
                  id="edit-rtm-date"
                  type="date"
                  value={rtmDate}
                  onChange={(e) => setRtmDate(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                />
              </div>
              <div>
                <label htmlFor="edit-rtm-cda" className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1.5">
                  Centro de Diagnóstico (CDA) (opcional)
                </label>
                <input
                  id="edit-rtm-cda"
                  type="text"
                  value={rtmCdaName}
                  onChange={(e) => setRtmCdaName(e.target.value)}
                  placeholder="Ej. CDA Autopista Norte"
                  className="w-full h-11 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                {rtmDate && (
                  <button
                    type="button"
                    onClick={() => setRtmDate('')}
                    className="min-h-[44px] px-4 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Dejar pendiente
                  </button>
                )}
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] px-4 rounded-full liquid-glass-blue text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                >
                  <Check className="w-4 h-4" /> Guardar Tecnomecánica
                </button>
              </div>
            </form>
          )}

          {/* 4. FINES / SIMIT EDITOR */}
          {section === 'fines' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveFines(true)}
                  className="flex-1 min-h-[42px] px-3.5 rounded-full liquid-glass-emerald text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  Confirmar: Sin multas en SIMIT
                </button>
                <button
                  type="button"
                  onClick={handleMarkFinesPending}
                  className="min-h-[42px] px-3.5 rounded-full liquid-glass-chip text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Marcar pendiente
                </button>
              </div>

              <div className="rounded-2xl liquid-glass-panel p-3.5 space-y-2.5">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  Registrar comparendo o fotomulta encontrada en SIMIT
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="fine-number" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      N.° Comparendo
                    </label>
                    <input
                      id="fine-number"
                      type="text"
                      value={fineNumber}
                      onChange={(e) => setFineNumber(e.target.value)}
                      placeholder="Ej. 1100100000123"
                      className="w-full h-10 px-3 rounded-xl liquid-glass-input text-xs font-mono text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="fine-amount" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Valor (COP)
                    </label>
                    <input
                      id="fine-amount"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={fineAmount}
                      onChange={(e) => setFineAmount(e.target.value)}
                      placeholder="Ej. 572600"
                      className="w-full h-10 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="fine-reason" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Infracción / Descripción
                    </label>
                    <input
                      id="fine-reason"
                      type="text"
                      value={fineReason}
                      onChange={(e) => setFineReason(e.target.value)}
                      placeholder="Ej. C29 · Exceso de velocidad / C14 · Pico y Placa"
                      className="w-full h-10 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="fine-discount" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Límite descuento (opcional)
                    </label>
                    <input
                      id="fine-discount"
                      type="date"
                      value={fineDiscountDate}
                      onChange={(e) => setFineDiscountDate(e.target.value)}
                      className="w-full h-10 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="fine-status" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      Estado
                    </label>
                    <select
                      id="fine-status"
                      value={fineStatus}
                      onChange={(e) => setFineStatus(e.target.value as FineRecord['status'])}
                      className="w-full h-10 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                    >
                      <option value="pendiente">Pendiente de pago</option>
                      <option value="acuerdo_pago">Acuerdo de pago</option>
                      <option value="pagado">Pagado</option>
                    </select>
                  </div>
                </div>

                {fineError && (
                  <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {fineError}
                  </p>
                )}

                <button
                  type="button"
                  onClick={handleAddFineItem}
                  className="w-full min-h-[40px] px-4 rounded-full liquid-glass-chip text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" /> Añadir comparendo a la lista
                </button>
              </div>

              {finesItems.length > 0 && (
                <ul className="space-y-2">
                  {finesItems.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 p-3 rounded-xl liquid-glass-tile"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {item.reason}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                          {item.comparendoNumber} · {formatCop(item.amountCop)}
                          {item.discountDeadline ? ` · Desc. ${formatShortDisplayDate(item.discountDeadline)}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFinesItems((prev) => prev.filter((f) => f.id !== item.id))}
                        aria-label={`Eliminar comparendo ${item.comparendoNumber}`}
                        className="w-9 h-9 rounded-full liquid-glass-chip flex items-center justify-center text-slate-500 hover:text-rose-500 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <button
                type="button"
                onClick={() => handleSaveFines(false)}
                className="w-full min-h-[44px] px-4 rounded-full liquid-glass-blue text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" /> Guardar consulta SIMIT
              </button>
            </div>
          )}

          {/* 5. TAXES EDITOR */}
          {section === 'taxes' && (
            <form onSubmit={handleSaveTaxes} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="tax-year" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Vigencia (Año)
                  </label>
                  <input
                    id="tax-year"
                    type="number"
                    inputMode="numeric"
                    min={2020}
                    max={2035}
                    value={taxYear}
                    onChange={(e) => setTaxYear(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="tax-status" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Estado del impuesto
                  </label>
                  <select
                    id="tax-status"
                    value={taxStatus}
                    onChange={(e) => setTaxStatus(e.target.value as TaxPaymentStatus)}
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                  >
                    <option value="pending_query">Pendiente de consulta</option>
                    <option value="paid">Pagado al día (Verde)</option>
                    <option value="due_soon">Por pagar / próximo vencimiento (Amarillo)</option>
                    <option value="overdue">Vencido / en mora (Rojo)</option>
                    <option value="exempt">Exento (ej. moto ≤ 125 cc)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tax-due-date" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Fecha límite sin sanción
                  </label>
                  <input
                    id="tax-due-date"
                    type="date"
                    value={taxDueDate}
                    onChange={(e) => setTaxDueDate(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="tax-discount-date" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Fecha límite con 10% descuento
                  </label>
                  <input
                    id="tax-discount-date"
                    type="date"
                    value={taxDiscountDate}
                    onChange={(e) => setTaxDiscountDate(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="tax-amount" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Valor liquidado (COP, opcional)
                  </label>
                  <input
                    id="tax-amount"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={taxAmount}
                    onChange={(e) => setTaxAmount(e.target.value)}
                    placeholder="Ej. 890000"
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none tabular-nums"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] px-4 rounded-full liquid-glass-blue text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" /> Guardar impuestos vehiculares
              </button>
            </form>
          )}

          {/* 6. CUSTOM MAINTENANCE REMINDER */}
          {section === 'reminder' && (
            <form onSubmit={handleSaveReminder} className="space-y-3.5">
              <div>
                <label htmlFor="rem-title" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Mantenimiento a recordar
                </label>
                <input
                  id="rem-title"
                  type="text"
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  placeholder="Ej. Cambio de pastillas delanteras, Rotación de llantas"
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="rem-category" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Categoría
                  </label>
                  <select
                    id="rem-category"
                    value={remCategory}
                    onChange={(e) =>
                      setRemCategory(e.target.value as MaintenanceReminderItem['category'])
                    }
                    className="w-full h-10 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                  >
                    <option value="frenos">Frenos</option>
                    <option value="llantas">Llantas</option>
                    <option value="bateria">Batería</option>
                    <option value="cadena_correa">Cadena / Correa</option>
                    <option value="filtros">Filtros / Sincro</option>
                    <option value="general">Revisión general</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="rem-date" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Fecha objetivo
                  </label>
                  <input
                    id="rem-date"
                    type="date"
                    value={remDueDate}
                    onChange={(e) => setRemDueDate(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="rem-km" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Kilometraje meta
                  </label>
                  <input
                    id="rem-km"
                    type="number"
                    inputMode="numeric"
                    min={100}
                    value={remDueKm}
                    onChange={(e) => setRemDueKm(e.target.value)}
                    placeholder="Ej. 25000"
                    className="w-full h-10 px-3 rounded-xl liquid-glass-input text-xs text-slate-900 dark:text-white outline-none tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="rem-notes" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Notas (opcional)
                </label>
                <input
                  id="rem-notes"
                  type="text"
                  value={remNotes}
                  onChange={(e) => setRemNotes(e.target.value)}
                  placeholder="Ej. Revisar líquido de frenos DOT 4"
                  className="w-full h-10 px-3 rounded-xl liquid-glass-input text-sm text-slate-900 dark:text-white outline-none"
                />
              </div>

              {remError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {remError}
                </p>
              )}

              <button
                type="submit"
                className="w-full min-h-[44px] px-4 rounded-full liquid-glass-blue text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" /> Guardar recordatorio
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
