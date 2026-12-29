import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { PersistedPurchasePayment } from '../../utils/cloudPersistenceLogic';
import {
  describeOnePayStatus,
  formatOnePayMethodLabel,
  isValidSafeHttpsUrl,
  type OnePayPaymentStatus,
  type OnePayTransactionRecord,
} from '../../utils/onePayTypes';
import { formatHistoryDisplayDate } from '../../utils/premiumVehicleHistoryLogic';

export interface UnifiedOnePayPurchaseRow {
  transactionId: string;
  plate: string;
  amountCop: number;
  status: OnePayPaymentStatus;
  environment: 'sandbox' | 'production';
  paymentMethod: string;
  paymentLink: string | null;
  onepayPaymentId: string | null;
  receiptNumber: string | null;
  reportId: string | null;
  reportNumber: string | null;
  refundStatus: 'none' | 'requested' | 'completed' | 'unsupported';
  refundReason: string | null;
  paidAt: string | null;
  reconciledAt: string | null;
  createdAt: string;
  notes: string;
}

interface OnePayPurchasesHistoryCardProps {
  serverOrders: OnePayTransactionRecord[];
  cloudPurchases: PersistedPurchasePayment[];
  isAuthenticated: boolean;
  reconciling: boolean;
  busyTxId: string | null;
  feedback: string | null;
  onReconcile: () => Promise<void>;
  onVerifyStatus: (transactionId: string) => Promise<void>;
  onFulfillApproved: (row: UnifiedOnePayPurchaseRow) => Promise<void>;
  onCancelOrRefund: (transactionId: string) => Promise<void>;
  onOpenReportByNumberOrPlate: (reportNumber: string | null, plate: string) => void;
}

function formatCopCurrency(amount: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Math.max(0, Math.round(amount || 0)));
}

function statusPillClasses(tone: 'positive' | 'warning' | 'danger' | 'neutral'): string {
  switch (tone) {
    case 'positive':
      return 'bg-[#ECFCCB] dark:bg-[#B5ED33]/18 text-[#365314] dark:text-[#D9F99D]';
    case 'warning':
      return 'bg-[#FEF3C7] dark:bg-amber-500/20 text-[#92400E] dark:text-amber-200';
    case 'danger':
      return 'bg-[#FEE2E2] dark:bg-rose-500/20 text-[#991B1B] dark:text-rose-200';
    case 'neutral':
    default:
      return 'bg-[#F1F2F3] dark:bg-[#2C303A] text-[#5F646D] dark:text-[#CBD5E1]';
  }
}

function coerceCanonicalStatus(raw: string): OnePayPaymentStatus {
  if (
    raw === 'pendiente' ||
    raw === 'aprobado' ||
    raw === 'rechazado' ||
    raw === 'cancelado' ||
    raw === 'reembolsado'
  ) {
    return raw;
  }
  if (raw === 'completed' || raw === 'policy_verified') return 'aprobado';
  if (raw === 'cancelled') return 'cancelado';
  return 'pendiente';
}

function downloadTextReceipt(row: UnifiedOnePayPurchaseRow) {
  const statusInfo = describeOnePayStatus(row.status);
  const receiptId = row.receiptNumber || `REC-${row.transactionId.slice(-8).toUpperCase()}`;
  const lines = [
    '====================================================',
    '            TROPPA · COMPROBANTE DE PAGO            ',
    '====================================================',
    `Comprobante No:      ${receiptId}`,
    `Transacción Troppa:  ${row.transactionId}`,
    `ID One Pay:          ${row.onepayPaymentId || 'No reportado'}`,
    `Pasarela:            One Pay (${row.environment === 'production' ? 'Producción' : 'Sandbox / Pruebas'})`,
    `Estado:              ${statusInfo.label}`,
    '----------------------------------------------------',
    `Producto:            Historial Vehicular Premium Troppa`,
    `Placa:               ${row.plate}`,
    `Valor pagado:        ${formatCopCurrency(row.amountCop)} COP`,
    `Método de pago:      ${formatOnePayMethodLabel(row.paymentMethod)}`,
    `Fecha creación:      ${formatHistoryDisplayDate(row.createdAt)}`,
    `Fecha aprobación:    ${row.paidAt ? formatHistoryDisplayDate(row.paidAt) : 'Pendiente / No aplica'}`,
    `Informe asociado:    ${row.reportNumber || 'Pendiente de generación'}`,
    row.refundStatus !== 'none'
      ? `Devolución:          ${row.refundStatus} ${row.refundReason ? `(${row.refundReason})` : ''}`
      : '',
    '----------------------------------------------------',
    'Troppa nunca almacena números de tarjeta ni códigos CVV.',
    'Este documento respalda tu compra de informe privado en Troppa.',
    '====================================================',
  ].filter(Boolean);

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Troppa_Comprobante_${row.plate}_${receiptId}.txt`;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const OnePayPurchasesHistoryCard: React.FC<OnePayPurchasesHistoryCardProps> = ({
  serverOrders,
  cloudPurchases,
  isAuthenticated,
  reconciling,
  busyTxId,
  feedback,
  onReconcile,
  onVerifyStatus,
  onFulfillApproved,
  onCancelOrRefund,
  onOpenReportByNumberOrPlate,
}) => {
  const [receiptModalRow, setReceiptModalRow] = useState<UnifiedOnePayPurchaseRow | null>(null);

  const mergedRows = useMemo<UnifiedOnePayPurchaseRow[]>(() => {
    const byId = new Map<string, UnifiedOnePayPurchaseRow>();

    // 1. Seed from persistent Firestore cloud purchases (auto-recovered across devices)
    for (const p of cloudPurchases) {
      if (
        p.gateway !== 'onepay' &&
        p.providerId !== 'onepay' &&
        p.product !== 'historial_vehicular_premium'
      ) {
        continue;
      }
      const txId = p.transactionId || p.id;
      byId.set(txId, {
        transactionId: txId,
        plate: p.plate,
        amountCop: p.amountCop,
        status: coerceCanonicalStatus(p.status),
        environment: p.gatewayEnvironment === 'production' ? 'production' : 'sandbox',
        paymentMethod: p.paymentMethod || 'onepay_omnichannel',
        paymentLink: isValidSafeHttpsUrl(p.paymentLink) ? p.paymentLink : null,
        onepayPaymentId: p.onepayPaymentId || p.externalReference || null,
        receiptNumber: p.receiptNumber || null,
        reportId: p.reportId || null,
        reportNumber: p.reportNumber || null,
        refundStatus: p.refundStatus || 'none',
        refundReason: p.refundReason || null,
        paidAt: p.paidAt || null,
        reconciledAt: p.reconciledAt || null,
        createdAt: p.createdAt,
        notes: p.notes || '',
      });
    }

    // 2. Overlay authoritative server One Pay ledger records
    for (const tx of serverOrders) {
      byId.set(tx.transactionId, {
        transactionId: tx.transactionId,
        plate: tx.plate,
        amountCop: tx.amountCop,
        status: tx.status,
        environment: tx.environment,
        paymentMethod: tx.paymentMethod,
        paymentLink: isValidSafeHttpsUrl(tx.paymentLink) ? tx.paymentLink : null,
        onepayPaymentId: tx.onepayPaymentId,
        receiptNumber: tx.receiptNumber,
        reportId: tx.fulfilledReportId,
        reportNumber: tx.fulfilledReportNumber,
        refundStatus: tx.refundStatus,
        refundReason: tx.refundReason,
        paidAt: tx.paidAt,
        reconciledAt: tx.reconciledAt,
        createdAt: tx.createdAt,
        notes: tx.notes,
      });
    }

    return Array.from(byId.values()).sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
  }, [cloudPurchases, serverOrders]);

  return (
    <>
      <section
        data-testid="onepay-purchases-history-section"
        className="rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-3"
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] text-[#222222] dark:text-[#B5ED33] flex items-center justify-center shrink-0 mt-0.5">
              <Receipt className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[14.5px] font-display font-semibold text-[#1D1D1D] dark:text-white">
                Historial de compras y comprobantes
              </h3>
              <p className="text-[11px] text-[#7D828A] dark:text-[#9CA3AF] mt-0.5">
                Pasarela oficial One Pay · Tus informes adquiridos se descargan sin volver a pagar.
              </p>
            </div>
          </div>

          {isAuthenticated && (
            <button
              type="button"
              onClick={() => void onReconcile()}
              disabled={reconciling}
              className="min-h-[32px] px-3 rounded-full bg-[#F1F2F3] dark:bg-[#191C22] hover:bg-[#E7E9EC] dark:hover:bg-[#2C303A] text-[#222222] dark:text-white text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {reconciling ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Conciliar</span>
            </button>
          )}
        </div>

        {feedback && (
          <div className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] border border-[#E5E7EB] dark:border-white/[0.06] px-3 py-2 text-[11.5px] text-[#3A3E45] dark:text-[#D1D5DB] flex items-start gap-2">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#365314] dark:text-[#B5ED33]" />
            <span>{feedback}</span>
          </div>
        )}

        {mergedRows.length === 0 ? (
          <div className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#191C22] px-3.5 py-3 text-[12px] text-[#6B7079] dark:text-[#9CA3AF]">
            {isAuthenticated
              ? 'Aún no registras pagos de Historial Vehicular Premium en tu cuenta.'
              : 'Inicia sesión con tu cuenta de Google para consultar tu historial de compras y comprobantes en One Pay.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {mergedRows.map((row) => {
              const statusInfo = describeOnePayStatus(row.status);
              const isBusy = busyTxId === row.transactionId;
              return (
                <article
                  key={row.transactionId}
                  className="rounded-[16px] bg-[#F7F8F9] dark:bg-[#191C22] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#FACC15] text-[#111111] font-mono text-[11px] font-extrabold tracking-[0.06em] border border-[#111111]/20">
                          {row.plate}
                        </span>
                        <span className="text-[12.5px] font-semibold text-[#1D1D1D] dark:text-white tabular-nums">
                          {formatCopCurrency(row.amountCop)}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#23262E] text-[10px] font-medium text-[#5F646D] dark:text-[#9CA3AF]">
                          {row.environment === 'production' ? 'Producción' : 'Sandbox'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5F646D] dark:text-[#9CA3AF] break-all">
                        ID: <span className="font-mono">{row.transactionId}</span>
                      </p>
                      <p className="text-[11px] text-[#7D828A] dark:text-[#8A919E]">
                        {formatOnePayMethodLabel(row.paymentMethod)} ·{' '}
                        {formatHistoryDisplayDate(row.paidAt || row.createdAt)}
                      </p>
                      {row.receiptNumber && (
                        <p className="text-[11px] text-[#365314] dark:text-[#B5ED33] font-medium">
                          Comprobante: {row.receiptNumber}
                          {row.reportNumber ? ` · Informe ${row.reportNumber}` : ''}
                        </p>
                      )}
                      {row.refundStatus === 'requested' && (
                        <p className="text-[11px] text-[#B45309] dark:text-amber-300 font-medium">
                          Devolución solicitada en gestión comercial One Pay.
                        </p>
                      )}
                    </div>

                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${statusPillClasses(
                        statusInfo.tone
                      )}`}
                    >
                      {statusInfo.label}
                    </span>
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {row.status === 'pendiente' && row.paymentLink && (
                      <a
                        href={row.paymentLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[32px] px-3 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[11.5px] font-semibold inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Pagar en One Pay</span>
                      </a>
                    )}

                    {row.status === 'pendiente' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onVerifyStatus(row.transactionId)}
                        className="min-h-[32px] px-3 rounded-full bg-white dark:bg-[#23262E] hover:bg-[#ECEEF0] dark:hover:bg-[#2C303A] text-[#1D1D1D] dark:text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>Verificar pago</span>
                      </button>
                    )}

                    {row.status === 'aprobado' && !row.reportId && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onFulfillApproved(row)}
                        className="min-h-[32px] px-3 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[11.5px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Generar informe ahora</span>
                      </button>
                    )}

                    {row.status === 'aprobado' && (row.reportId || row.reportNumber) && (
                      <button
                        type="button"
                        onClick={() => onOpenReportByNumberOrPlate(row.reportNumber, row.plate)}
                        className="min-h-[32px] px-3 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Abrir informe (Sin costo)</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setReceiptModalRow(row)}
                      className="min-h-[32px] px-3 rounded-full bg-white dark:bg-[#23262E] hover:bg-[#ECEEF0] dark:hover:bg-[#2C303A] text-[#3A3E45] dark:text-[#E5E7EB] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Comprobante</span>
                    </button>

                    {(row.status === 'pendiente' ||
                      (row.status === 'aprobado' && !row.reportId && row.refundStatus === 'none')) && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void onCancelOrRefund(row.transactionId)}
                        className="min-h-[32px] px-3 rounded-full bg-white dark:bg-[#23262E] hover:bg-[#FEE2E2] dark:hover:bg-rose-500/20 text-[#6B7079] hover:text-[#991B1B] dark:text-[#9CA3AF] dark:hover:text-rose-200 text-[11.5px] font-medium inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>
                          {row.status === 'pendiente' ? 'Cancelar orden' : 'Solicitar devolución'}
                        </span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Inline Payment Receipt Modal (zero window.open) */}
      {receiptModalRow && (
        <div
          className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Comprobante de pago One Pay"
        >
          <div className="w-full max-w-md rounded-[24px] bg-white dark:bg-[#23262E] p-5 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-[12px] bg-[#B5ED33] text-[#1D2215] flex items-center justify-center shrink-0">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-[15px] font-display font-semibold text-[#1D1D1D] dark:text-white">
                    Comprobante de pago
                  </h4>
                  <p className="text-[11px] text-[#7D828A] dark:text-[#9CA3AF]">
                    Troppa · Pasarela One Pay
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModalRow(null)}
                aria-label="Cerrar comprobante"
                className="w-8 h-8 rounded-full bg-[#F1F2F3] dark:bg-[#191C22] flex items-center justify-center text-[#5F646D] dark:text-[#D1D5DB] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-[16px] bg-[#F7F8F9] dark:bg-[#191C22] p-3.5 space-y-2 text-[12px]">
              <div className="flex justify-between gap-2">
                <span className="text-[#7D828A] dark:text-[#9CA3AF]">Comprobante</span>
                <span className="font-mono font-semibold text-[#1D1D1D] dark:text-white">
                  {receiptModalRow.receiptNumber ||
                    `REC-${receiptModalRow.transactionId.slice(-8).toUpperCase()}`}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7D828A] dark:text-[#9CA3AF]">ID Transacción</span>
                <span className="font-mono text-[11px] font-semibold text-[#1D1D1D] dark:text-white text-right break-all">
                  {receiptModalRow.transactionId}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7D828A] dark:text-[#9CA3AF]">Vehículo (Placa)</span>
                <span className="font-semibold text-[#1D1D1D] dark:text-white">
                  {receiptModalRow.plate}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7D828A] dark:text-[#9CA3AF]">Valor</span>
                <span className="font-semibold text-[#1D1D1D] dark:text-white tabular-nums">
                  {formatCopCurrency(receiptModalRow.amountCop)} COP
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7D828A] dark:text-[#9CA3AF]">Estado</span>
                <span className="font-semibold text-[#1D1D1D] dark:text-white">
                  {describeOnePayStatus(receiptModalRow.status).label}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7D828A] dark:text-[#9CA3AF]">Método</span>
                <span className="font-medium text-[#1D1D1D] dark:text-white text-right">
                  {formatOnePayMethodLabel(receiptModalRow.paymentMethod)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7D828A] dark:text-[#9CA3AF]">Ambiente</span>
                <span className="font-medium text-[#1D1D1D] dark:text-white">
                  {receiptModalRow.environment === 'production' ? 'Producción' : 'Sandbox (Pruebas)'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7D828A] dark:text-[#9CA3AF]">Fecha</span>
                <span className="font-medium text-[#1D1D1D] dark:text-white text-right">
                  {formatHistoryDisplayDate(receiptModalRow.paidAt || receiptModalRow.createdAt)}
                </span>
              </div>
              {receiptModalRow.reportNumber && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#7D828A] dark:text-[#9CA3AF]">Informe PDF</span>
                  <span className="font-mono font-semibold text-[#365314] dark:text-[#B5ED33]">
                    {receiptModalRow.reportNumber}
                  </span>
                </div>
              )}
            </div>

            <p className="text-[11px] text-[#7D828A] dark:text-[#9CA3AF] leading-relaxed">
              Transacción procesada exclusivamente por One Pay. Troppa no captura ni almacena datos de tarjetas o claves bancarias.
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadTextReceipt(receiptModalRow)}
                className="flex-1 min-h-[42px] px-4 rounded-full bg-[#B5ED33] hover:bg-[#A6DF25] text-[#1D2215] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Descargar comprobante</span>
              </button>
              <button
                type="button"
                onClick={() => setReceiptModalRow(null)}
                className="min-h-[42px] px-4 rounded-full bg-[#F1F2F3] dark:bg-[#191C22] text-[#3A3E45] dark:text-[#E5E7EB] text-[12.5px] font-semibold cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
