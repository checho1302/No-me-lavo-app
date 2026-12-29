import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FolderPlus,
  Loader2,
  Mail,
  RefreshCw,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { GarageVehicleRecord } from '../../utils/garageLogic';
import type { StoredFileManifestRecord } from '../../utils/mediaStorageLogic';
import {
  canDownloadPremiumPdfReport,
  describePremiumPdfStatus,
  formatHistoryDisplayDate,
  formatHistoryShortDate,
  type MyVehicleReportItem,
  type PremiumPdfReportStatus,
} from '../../utils/premiumVehicleHistoryLogic';
import {
  extractVehicleVisualSpecFromGarage,
  resolveVehicleStudioPlan,
} from '../../utils/vehicleSideImageLogic';

const TROPPA_MOTO_IMG = '/assets/vehicles/moto_naked.jpg';
const TROPPA_CAR_IMG = '/assets/vehicles/sedan.jpg';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getStatusBadgeClasses(tone: 'positive' | 'warning' | 'neutral' | 'danger'): string {
  switch (tone) {
    case 'positive':
      return 'bg-[#ECFCCB] dark:bg-[#B5ED33]/18 text-[#365314] dark:text-[#D9F99D]';
    case 'danger':
      return 'bg-[#FEE2E2] dark:bg-rose-500/20 text-[#991B1B] dark:text-rose-200';
    case 'warning':
      return 'bg-[#FEF3C7] dark:bg-amber-500/20 text-[#92400E] dark:text-amber-200';
    case 'neutral':
    default:
      return 'bg-[#F1F2F3] dark:bg-[#2C303A] text-[#5F646D] dark:text-[#CBD5E1]';
  }
}

function formatFileSizeKb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'PDF';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export interface ReportPdfActionHandlers {
  onDownloadPdf: (item: MyVehicleReportItem) => Promise<void>;
  onPreviewPdf: (item: MyVehicleReportItem) => Promise<void>;
  onShareReport: (item: MyVehicleReportItem) => Promise<void>;
  onOpenEmailPanel: (item: MyVehicleReportItem) => void;
  onSaveToMyDocuments: (item: MyVehicleReportItem) => Promise<void>;
  onRetryPreparePdf?: (item: MyVehicleReportItem) => Promise<void>;
  onOpenFullReport?: (item: MyVehicleReportItem) => void;
}

/**
 * Compact ready banner rendered inside the Informe view when the report PDF is available
 * (or showing explicit pending/processing/failed state without enabling download until file exists).
 */
export interface PremiumReportReadyBannerProps {
  item: MyVehicleReportItem;
  busyAction: string | null;
  feedback: string | null;
  handlers: ReportPdfActionHandlers;
}

export const PremiumReportReadyBanner: React.FC<PremiumReportReadyBannerProps> = ({
  item,
  busyAction,
  feedback,
  handlers,
}) => {
  const statusInfo = describePremiumPdfStatus(item.status);
  const readyForActions = canDownloadPremiumPdfReport({
    status: item.status,
    fileExists: item.fileExists,
    expiresAt: item.expiresAt,
  });

  const isDownloading = busyAction === `download:${item.reportNumber}`;
  const isPreviewing = busyAction === `preview:${item.reportNumber}`;
  const isSharing = busyAction === `share:${item.reportNumber}`;
  const isSavingDocs = busyAction === `docs:${item.reportNumber}`;
  const isPreparing = busyAction === `prepare:${item.reportNumber}` || item.status === 'processing';

  return (
    <section
      data-testid="premium-report-ready-banner"
      className="rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
              readyForActions
                ? 'bg-[#ECFCCB] dark:bg-[#B5ED33]/18 text-[#365314] dark:text-[#B5ED33]'
                : item.status === 'failed'
                  ? 'bg-[#FEE2E2] dark:bg-rose-500/20 text-[#991B1B] dark:text-rose-200'
                  : 'bg-[#F1F2F3] dark:bg-[#2C303A] text-[#5F646D] dark:text-[#CBD5E1]'
            }`}
          >
            {isPreparing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : readyForActions ? (
              <FileCheck2 className="w-4 h-4" />
            ) : item.status === 'failed' ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <Clock className="w-4 h-4" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                data-testid="premium-report-ready-title"
                className="text-[14px] font-display font-semibold text-[#1D1D1D] dark:text-white"
              >
                {readyForActions
                  ? 'Tu historial vehicular está listo'
                  : item.status === 'processing'
                    ? 'Generando tu informe PDF...'
                    : item.status === 'failed'
                      ? 'No se pudo generar el archivo PDF'
                      : 'Informe PDF pendiente de generación'}
              </h3>
              <span
                data-testid="premium-report-status-badge"
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${getStatusBadgeClasses(
                  statusInfo.tone
                )}`}
              >
                {statusInfo.label}
              </span>
            </div>
            <p className="text-[11.5px] text-[#6B7079] dark:text-[#9CA3AF] mt-0.5">
              Reporte <span className="font-mono font-semibold text-[#222222] dark:text-white">{item.reportNumber}</span>
              {readyForActions && item.sizeBytes > 0 ? ` · ${formatFileSizeKb(item.sizeBytes)}` : ''}
              {' · '}Disponible hasta {formatHistoryShortDate(item.expiresAt)}
            </p>
          </div>
        </div>

        {!readyForActions && handlers.onRetryPreparePdf && (
          <button
            type="button"
            disabled={isPreparing}
            data-testid="premium-report-prepare-btn"
            onClick={() => void handlers.onRetryPreparePdf?.(item)}
            className="min-h-[34px] px-3.5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] disabled:opacity-60 text-[#1D2215] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            {isPreparing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {isPreparing ? 'Procesando...' : item.status === 'failed' ? 'Reintentar PDF' : 'Generar PDF'}
          </button>
        )}
      </div>

      {/* 5 Functional Actions — STRICTLY disabled until PDF file actually exists */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="report-action-download-pdf"
          disabled={!readyForActions || isDownloading}
          onClick={() => void handlers.onDownloadPdf(item)}
          className="min-h-[36px] px-3.5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] disabled:opacity-45 disabled:cursor-not-allowed text-[#1D2215] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          {isDownloading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          Descargar PDF
        </button>

        <button
          type="button"
          data-testid="report-action-view-pdf"
          disabled={!readyForActions || isPreviewing}
          onClick={() => void handlers.onPreviewPdf(item)}
          className="min-h-[36px] px-3 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] disabled:opacity-45 disabled:cursor-not-allowed text-[12px] font-medium text-[#222222] dark:text-white flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          {isPreviewing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Eye className="w-3.5 h-3.5 text-[#365314] dark:text-[#B5ED33]" />
          )}
          Visualizar informe
        </button>

        <button
          type="button"
          data-testid="report-action-share"
          disabled={!readyForActions || isSharing}
          onClick={() => void handlers.onShareReport(item)}
          className="min-h-[36px] px-3 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] disabled:opacity-45 disabled:cursor-not-allowed text-[12px] font-medium text-[#222222] dark:text-white flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          {isSharing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Share2 className="w-3.5 h-3.5 text-[#365314] dark:text-[#B5ED33]" />
          )}
          Compartir informe
        </button>

        <button
          type="button"
          data-testid="report-action-email"
          disabled={!readyForActions}
          onClick={() => handlers.onOpenEmailPanel(item)}
          className="min-h-[36px] px-3 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] disabled:opacity-45 disabled:cursor-not-allowed text-[12px] font-medium text-[#222222] dark:text-white flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Mail className="w-3.5 h-3.5 text-[#365314] dark:text-[#B5ED33]" />
          Enviar por correo electrónico
        </button>

        <button
          type="button"
          data-testid="report-action-save-documents"
          disabled={!readyForActions || isSavingDocs}
          onClick={() => void handlers.onSaveToMyDocuments(item)}
          className="min-h-[36px] px-3 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] disabled:opacity-45 disabled:cursor-not-allowed text-[12px] font-medium text-[#222222] dark:text-white flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          {isSavingDocs ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : item.savedToMyDocuments ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-[#365314] dark:text-[#B5ED33]" />
          ) : (
            <FolderPlus className="w-3.5 h-3.5 text-[#365314] dark:text-[#B5ED33]" />
          )}
          {item.savedToMyDocuments ? 'Guardado en mis documentos' : 'Guardar en mis documentos'}
        </button>
      </div>

      {!readyForActions && (
        <p className="text-[11px] text-[#7D828A] dark:text-[#9CA3AF]">
          La descarga y acciones del PDF se habilitan automáticamente una vez el archivo exista y sea verificado en el almacenamiento privado.
        </p>
      )}

      {feedback && (
        <div className="rounded-[14px] bg-[#F4FBE3] dark:bg-[#B5ED33]/12 px-3 py-2 text-[11.5px] text-[#2F4E0E] dark:text-[#D9F99D] flex items-start gap-2">
          <FileText className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}
    </section>
  );
};

// ============================================================================
// INDIVIDUAL REPORT CARD WITH SAVED VEHICLE IMAGE IN "MIS INFORMES"
// ============================================================================

interface MyReportCardProps {
  item: MyVehicleReportItem;
  isSelected: boolean;
  vehicles: GarageVehicleRecord[];
  filesManifest: StoredFileManifestRecord[];
  isAuthenticated: boolean;
  resolvePrivateFile: (params: {
    storagePath: string;
    storageBackend?: 'firebase_storage' | 'server_private_vault';
    sha256Hex?: string;
  }) => Promise<string | null>;
  busyAction: string | null;
  handlers: ReportPdfActionHandlers;
}

const MyReportCard: React.FC<MyReportCardProps> = ({
  item,
  isSelected,
  vehicles,
  filesManifest,
  isAuthenticated,
  resolvePrivateFile,
  busyAction,
  handlers,
}) => {
  const [imgSrc, setImgSrc] = useState<string | null>(item.sideImageUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setImgFailed(false);

    if (isAuthenticated && item.sideImageStoragePath) {
      const manifest = filesManifest.find((f) => f.storagePath === item.sideImageStoragePath);
      void (async () => {
        const url = await resolvePrivateFile({
          storagePath: item.sideImageStoragePath!,
          storageBackend: manifest?.storageBackend,
          sha256Hex: manifest?.sha256Hex,
        });
        if (active && url) {
          setImgSrc(url);
        }
      })();
      return () => {
        active = false;
      };
    }

    if (item.sideImageUrl) {
      setImgSrc(item.sideImageUrl);
      return () => {
        active = false;
      };
    }

    const matchedVeh = vehicles.find(
      (v) =>
        (item.vehicleId && v.id === item.vehicleId) ||
        v.plate.toUpperCase().replace(/[^A-Z0-9]/g, '') === item.plate
    );
    if (matchedVeh) {
      const spec = extractVehicleVisualSpecFromGarage(matchedVeh);
      const plan = resolveVehicleStudioPlan(spec);
      setImgSrc(plan.assetPath);
    } else {
      const plan = resolveVehicleStudioPlan({
        vehicleType: item.vehicleType,
        brand: item.brand,
        line: item.line,
        model: item.model,
        year: item.year,
        color: item.color,
        bodywork: '',
        version: item.model,
        vehicleClassLabel: '',
        displacementCc: '',
      });
      setImgSrc(plan.assetPath);
    }

    return () => {
      active = false;
    };
  }, [
    isAuthenticated,
    item.sideImageStoragePath,
    item.sideImageUrl,
    item.vehicleId,
    item.plate,
    item.vehicleType,
    item.brand,
    item.line,
    item.model,
    item.year,
    item.color,
    filesManifest,
    vehicles,
    resolvePrivateFile,
  ]);

  const fallbackImg = item.vehicleType === 'moto' ? TROPPA_MOTO_IMG : TROPPA_CAR_IMG;
  const resolvedSrc = !imgFailed && imgSrc ? imgSrc : fallbackImg;
  const statusInfo = describePremiumPdfStatus(item.status);
  const readyForActions = canDownloadPremiumPdfReport({
    status: item.status,
    fileExists: item.fileExists,
    expiresAt: item.expiresAt,
  });

  const isDownloading = busyAction === `download:${item.reportNumber}`;
  const isPreviewing = busyAction === `preview:${item.reportNumber}`;
  const isSharing = busyAction === `share:${item.reportNumber}`;
  const isSavingDocs = busyAction === `docs:${item.reportNumber}`;
  const isPreparing = busyAction === `prepare:${item.reportNumber}` || item.status === 'processing';

  return (
    <article
      data-testid={`my-report-card-${item.reportNumber}`}
      className={`rounded-[22px] bg-white dark:bg-[#23262E] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] border transition-colors space-y-3 ${
        isSelected
          ? 'border-[#B5ED33]'
          : 'border-transparent dark:border-white/[0.06]'
      }`}
    >
      {/* Top row: Saved vehicle image + plate + vehicle + report number + status */}
      <div className="flex items-center gap-3.5">
        <div className="w-[88px] h-[56px] rounded-[14px] bg-[#F7F8F9] dark:bg-[#1A1D24] flex items-center justify-center shrink-0 px-1.5">
          <img
            src={resolvedSrc}
            alt={`${item.vehicleLabel} ${item.plate}`}
            onError={() => setImgFailed(true)}
            className="max-h-[48px] max-w-full w-auto h-auto object-contain select-none"
          />
        </div>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded-[7px] bg-[#FACC15] text-[#111111] font-mono text-[11.5px] font-extrabold tracking-[0.06em] shrink-0">
                {item.plate}
              </span>
              <span className="text-[13.5px] font-semibold text-[#1F1F1F] dark:text-white truncate">
                {item.vehicleLabel}
              </span>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${getStatusBadgeClasses(
                statusInfo.tone
              )}`}
            >
              {statusInfo.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#6B7079] dark:text-[#9CA3AF]">
            <span className="font-mono font-medium text-[#3A3E45] dark:text-[#E5E7EB]">
              #{item.reportNumber}
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {formatHistoryDisplayDate(item.consultedAt)}
            </span>
          </div>
        </div>
      </div>

      {/* Retention + Zero-recharge assurance */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7D828A] dark:text-[#9CA3AF] pt-2 border-t border-[#ECEEF0] dark:border-white/[0.07]">
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-[#365314] dark:text-[#B5ED33]" />
          {readyForActions
            ? 'PDF adquirido · Descarga nuevamente sin costo adicional'
            : item.status === 'failed'
              ? 'Error al generar el PDF · Sin cobro adicional al reintentar'
              : 'PDF en preparación'}
        </span>
        <span>Vigente hasta {formatHistoryShortDate(item.expiresAt)}</span>
      </div>

      {/* Functional actions row */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={!readyForActions || isDownloading}
          onClick={() => void handlers.onDownloadPdf(item)}
          className="min-h-[34px] px-3 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] disabled:opacity-45 disabled:cursor-not-allowed text-[#1D2215] text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          {isDownloading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          Descargar PDF
        </button>

        <button
          type="button"
          disabled={!readyForActions || isPreviewing}
          onClick={() => void handlers.onPreviewPdf(item)}
          className="min-h-[34px] px-2.5 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] disabled:opacity-45 disabled:cursor-not-allowed text-[11.5px] font-medium text-[#222222] dark:text-white flex items-center gap-1 cursor-pointer"
        >
          {isPreviewing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Eye className="w-3.5 h-3.5" />
          )}
          Visualizar
        </button>

        <button
          type="button"
          disabled={!readyForActions || isSharing}
          onClick={() => void handlers.onShareReport(item)}
          className="min-h-[34px] px-2.5 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] disabled:opacity-45 disabled:cursor-not-allowed text-[11.5px] font-medium text-[#222222] dark:text-white flex items-center gap-1 cursor-pointer"
        >
          {isSharing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Share2 className="w-3.5 h-3.5" />
          )}
          Compartir
        </button>

        <button
          type="button"
          disabled={!readyForActions}
          onClick={() => handlers.onOpenEmailPanel(item)}
          className="min-h-[34px] px-2.5 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] disabled:opacity-45 disabled:cursor-not-allowed text-[11.5px] font-medium text-[#222222] dark:text-white flex items-center gap-1 cursor-pointer"
        >
          <Mail className="w-3.5 h-3.5" />
          Correo
        </button>

        <button
          type="button"
          disabled={!readyForActions || isSavingDocs}
          onClick={() => void handlers.onSaveToMyDocuments(item)}
          className="min-h-[34px] px-2.5 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] disabled:opacity-45 disabled:cursor-not-allowed text-[11.5px] font-medium text-[#222222] dark:text-white flex items-center gap-1 cursor-pointer"
        >
          {isSavingDocs ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : item.savedToMyDocuments ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-[#365314] dark:text-[#B5ED33]" />
          ) : (
            <FolderPlus className="w-3.5 h-3.5" />
          )}
          {item.savedToMyDocuments ? 'En documentos' : 'Guardar en docs'}
        </button>

        {!readyForActions && item.linkedReport && handlers.onRetryPreparePdf && (
          <button
            type="button"
            disabled={isPreparing}
            onClick={() => void handlers.onRetryPreparePdf?.(item)}
            className="min-h-[34px] px-2.5 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] text-[11.5px] font-semibold text-[#1D2215] dark:text-[#B5ED33] flex items-center gap-1 cursor-pointer"
          >
            {isPreparing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Generar PDF
          </button>
        )}

        {item.linkedReport && handlers.onOpenFullReport && (
          <button
            type="button"
            onClick={() => handlers.onOpenFullReport?.(item)}
            className="min-h-[34px] px-2.5 rounded-full text-[11.5px] font-medium text-[#5F646D] dark:text-[#9CA3AF] hover:text-[#1D1D1D] dark:hover:text-white cursor-pointer ml-auto"
          >
            Ver detalle
          </button>
        )}
      </div>
    </article>
  );
};

// ============================================================================
// "MIS INFORMES" FULL SECTION
// ============================================================================

export interface MyVehicleReportsSectionProps {
  reports: MyVehicleReportItem[];
  selectedReportId: string | null;
  vehicles: GarageVehicleRecord[];
  filesManifest: StoredFileManifestRecord[];
  isAuthenticated: boolean;
  resolvePrivateFile: (params: {
    storagePath: string;
    storageBackend?: 'firebase_storage' | 'server_private_vault';
    sha256Hex?: string;
  }) => Promise<string | null>;
  busyAction: string | null;
  feedback: string | null;
  handlers: ReportPdfActionHandlers;
  onStartNewQuery: () => void;
}

export const MyVehicleReportsSection: React.FC<MyVehicleReportsSectionProps> = ({
  reports,
  selectedReportId,
  vehicles,
  filesManifest,
  isAuthenticated,
  resolvePrivateFile,
  busyAction,
  feedback,
  handlers,
  onStartNewQuery,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | PremiumPdfReportStatus>('all');

  const filtered =
    statusFilter === 'all' ? reports : reports.filter((r) => r.status === statusFilter);

  return (
    <div className="space-y-3" data-testid="my-vehicle-reports-section">
      {/* Section Header */}
      <div className="rounded-[22px] bg-white dark:bg-[#23262E] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[14.5px] font-display font-semibold text-[#1D1D1D] dark:text-white">
              Mis informes
            </h3>
            <p className="text-[11.5px] text-[#6B7079] dark:text-[#9CA3AF]">
              {isAuthenticated
                ? 'Sincronizados automáticamente en tu cuenta privada. Vuelve a descargar tus PDFs adquiridos sin consultar ni pagar nuevamente.'
                : 'Informes guardados en este dispositivo. Inicia sesión para recuperarlos desde cualquier dispositivo.'}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] text-[11px] font-semibold text-[#3A3E45] dark:text-[#E5E7EB] shrink-0">
            {reports.length} {reports.length === 1 ? 'informe' : 'informes'}
          </span>
        </div>

        {/* Status Filter Pills */}
        {reports.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'completed', label: 'Completados' },
                { id: 'partial', label: 'Parciales' },
                { id: 'processing', label: 'Procesando' },
                { id: 'pending', label: 'Pendientes' },
                { id: 'failed', label: 'Error' },
              ] as Array<{ id: 'all' | PremiumPdfReportStatus; label: string }>
            ).map((opt) => {
              const active = statusFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1D1F24] dark:bg-[#B5ED33] text-white dark:text-[#1D2215]'
                      : 'bg-[#F1F2F3] dark:bg-[#2C303A] text-[#5F646D] dark:text-[#CBD5E1]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {feedback && (
          <div className="rounded-[14px] bg-[#F4FBE3] dark:bg-[#B5ED33]/12 px-3 py-2 text-[11.5px] text-[#2F4E0E] dark:text-[#D9F99D] flex items-start gap-2">
            <FileText className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{feedback}</span>
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[22px] bg-white dark:bg-[#23262E] p-6 text-center space-y-2.5 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
          <Archive className="w-8 h-8 mx-auto text-[#8A8F98]" />
          <h3 className="text-[14.5px] font-display font-semibold text-[#1D1D1D] dark:text-white">
            {reports.length === 0
              ? 'Aún no tienes informes en tu cuenta'
              : 'No hay informes en este estado'}
          </h3>
          <p className="text-[12px] text-[#6B7079] dark:text-[#9CA3AF] leading-relaxed">
            {reports.length === 0
              ? 'Cuando generes un Historial Vehicular Premium, el PDF privado se guardará automáticamente aquí para descargarlo nuevamente sin realizar otra consulta.'
              : 'Prueba cambiando el filtro para ver tus demás informes vehiculares.'}
          </p>
          {reports.length === 0 && (
            <button
              type="button"
              onClick={onStartNewQuery}
              className="min-h-[40px] px-4 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[12.5px] font-semibold cursor-pointer"
            >
              Generar mi primer informe
            </button>
          )}
        </div>
      ) : (
        filtered.map((item) => (
          <MyReportCard
            key={item.reportNumber}
            item={item}
            isSelected={selectedReportId === item.reportId}
            vehicles={vehicles}
            filesManifest={filesManifest}
            isAuthenticated={isAuthenticated}
            resolvePrivateFile={resolvePrivateFile}
            busyAction={busyAction}
            handlers={handlers}
          />
        ))
      )}

      {/* Provider retention & distribution legal notice */}
      <p className="text-[10.5px] text-[#8A8F98] dark:text-[#9CA3AF] px-1 leading-relaxed">
        Los informes PDF se almacenan de forma privada por usuario (UID) con enlaces temporales y vencimiento automático conforme a las condiciones de conservación y distribución de PlacAPI y Verifik. Uso privado; no constituye certificado oficial del RUNT.
      </p>
    </div>
  );
};

// ============================================================================
// INLINE PDF VIEWER PANEL (NO window.open)
// ============================================================================

export interface InlinePdfPreviewModalProps {
  open: boolean;
  item: MyVehicleReportItem | null;
  blobUrl: string | null;
  onClose: () => void;
  onDownload: () => void;
}

export const InlinePdfPreviewModal: React.FC<InlinePdfPreviewModalProps> = ({
  open,
  item,
  blobUrl,
  onClose,
  onDownload,
}) => {
  if (!open || !item || !blobUrl) return null;

  return (
    <div
      data-testid="inline-pdf-preview-modal"
      className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Visualizar informe ${item.reportNumber}`}
    >
      <div className="w-full max-w-[820px] h-[86vh] rounded-[24px] bg-white dark:bg-[#1E2128] shadow-2xl flex flex-col overflow-hidden border border-black/10 dark:border-white/10">
        <div className="px-4 py-3 border-b border-[#ECEEF0] dark:border-white/[0.08] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h4 className="text-[13.5px] font-display font-semibold text-[#1D1D1D] dark:text-white truncate">
              {item.fileName}
            </h4>
            <p className="text-[11px] text-[#6B7079] dark:text-[#9CA3AF]">
              Placa {item.plate} · Reporte #{item.reportNumber} · Informe privado de consulta
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDownload}
              className="min-h-[34px] px-3 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Descargar
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar vista previa PDF"
              className="w-8 h-8 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] text-[#3A3E45] dark:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 min-h-0 bg-[#F4F5F6] dark:bg-[#14171D]">
          <iframe
            src={blobUrl}
            title={`Vista previa ${item.fileName}`}
            className="w-full h-full border-0"
          />
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// INLINE EMAIL HANDOFF PANEL (NO window.open, ZERO PII EXPOSURE)
// ============================================================================

export interface InlineEmailReportModalProps {
  open: boolean;
  item: MyVehicleReportItem | null;
  defaultEmail?: string | null;
  onClose: () => void;
  onDownloadAttachment: (item: MyVehicleReportItem) => Promise<void>;
}

export const InlineEmailReportModal: React.FC<InlineEmailReportModalProps> = ({
  open,
  item,
  defaultEmail,
  onClose,
  onDownloadAttachment,
}) => {
  const [recipient, setRecipient] = useState(defaultEmail ?? '');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setRecipient(defaultEmail ?? '');
    setCopied(false);
  }, [defaultEmail, item?.reportNumber, open]);

  if (!open || !item) return null;

  const trimmedEmail = recipient.trim();
  const isValidEmail = EMAIL_REGEX.test(trimmedEmail);

  const subject = `Troppa · Historial Vehicular Premium · Placa ${item.plate} (${item.reportNumber})`;
  const verifyLine = item.verificationUrl
    ? `Verificación de autenticidad (sin datos personales): ${item.verificationUrl}\n`
    : '';
  const body =
    `Hola,\n\n` +
    `Comparto el resumen de consulta privada de Historial Vehicular Premium generado en Troppa:\n\n` +
    `- Placa: ${item.plate}\n` +
    `- Vehículo: ${item.vehicleLabel}\n` +
    `- Número de reporte: ${item.reportNumber}\n` +
    `- Fecha de consulta: ${formatHistoryDisplayDate(item.consultedAt)}\n` +
    `- Archivo PDF: ${item.fileName}\n` +
    verifyLine +
    `\nNota legal: Informe privado de consulta vehicular (no constituye certificado oficial del RUNT). Adjunta el archivo PDF descargado desde tu cuenta Troppa para conservar la confidencialidad.\n`;

  const mailtoHref = isValidEmail
    ? `mailto:${encodeURIComponent(trimmedEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    : '#';

  const handleCopyEmailText = async () => {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div
      data-testid="inline-email-report-modal"
      className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Enviar informe por correo electrónico"
    >
      <div className="w-full max-w-[440px] rounded-[24px] bg-white dark:bg-[#1E2128] p-5 shadow-2xl space-y-3.5 border border-black/10 dark:border-white/10">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-[15px] font-display font-semibold text-[#1D1D1D] dark:text-white">
              Enviar por correo electrónico
            </h4>
            <p className="text-[11.5px] text-[#6B7079] dark:text-[#9CA3AF]">
              Reporte #{item.reportNumber} · Placa {item.plate}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar envío por correo"
            className="w-8 h-8 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] text-[#3A3E45] dark:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="troppa-email-recipient"
            className="text-[11.5px] font-medium text-[#5F646D] dark:text-[#9CA3AF] block"
          >
            Correo destinatario
          </label>
          <input
            id="troppa-email-recipient"
            type="email"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            placeholder="ejemplo@correo.com"
            className="w-full min-h-[42px] px-3.5 rounded-[14px] bg-[#F4F5F6] dark:bg-[#2A2E38] text-[13px] text-[#1D1D1D] dark:text-white border border-transparent focus:border-[#B5ED33] outline-none"
          />
          {trimmedEmail.length > 0 && !isValidEmail && (
            <p className="text-[11px] text-[#B91C1C] dark:text-rose-300">
              Ingresa una dirección de correo válida.
            </p>
          )}
        </div>

        <p className="text-[11px] text-[#6B7079] dark:text-[#9CA3AF] leading-relaxed">
          Por seguridad privada y condiciones de los proveedores, el correo no incluye enlaces públicos de descarga directa. Descarga el PDF para adjuntarlo de forma segura en tu cliente de correo.
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <a
            href={mailtoHref}
            onClick={(e) => {
              if (!isValidEmail) e.preventDefault();
            }}
            aria-disabled={!isValidEmail}
            className={`flex-1 min-h-[40px] px-4 rounded-full text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              isValidEmail
                ? 'bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] cursor-pointer'
                : 'bg-[#E5E7EB] dark:bg-[#2C303A] text-[#9CA3AF] pointer-events-none'
            }`}
          >
            <Mail className="w-4 h-4" />
            Abrir correo
          </a>

          <button
            type="button"
            onClick={() => void onDownloadAttachment(item)}
            className="min-h-[40px] px-3.5 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] text-[12px] font-medium text-[#222222] dark:text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar PDF
          </button>

          <button
            type="button"
            onClick={() => void handleCopyEmailText()}
            className="min-h-[40px] px-3 rounded-full bg-[#F1F2F3] dark:bg-[#2C303A] hover:bg-[#E5E7EB] dark:hover:bg-[#383D49] text-[12px] font-medium text-[#222222] dark:text-white flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#365314] dark:text-[#B5ED33]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copiado' : 'Copiar texto'}
          </button>
        </div>
      </div>
    </div>
  );
};
