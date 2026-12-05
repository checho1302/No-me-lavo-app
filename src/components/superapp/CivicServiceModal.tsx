import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  MapPin,
  Search,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import {
  CANDIDATE_COMPARISON_ITEMS,
  CEDULA_CHECKLIST_STEPS,
  LEGISLATIVE_BILLS,
  TERRITORY_INDICATORS,
} from '../../data/colombiaPoliticalData';
import type {
  CitizenProfileState,
  CivicVeeduriaReport,
  SavedPollingStation,
  ServiceActionType,
} from '../../types/political';
import {
  checkJuradoStatus,
  formatNumberEs,
  lookupPollingStation,
} from '../../utils/politicalLogic';

export type CivicModalTool = Extract<
  ServiceActionType,
  | 'modal_puesto'
  | 'modal_jurado'
  | 'modal_comparador'
  | 'modal_congreso'
  | 'modal_presupuesto'
  | 'modal_tramites'
  | 'modal_veeduria'
>;

interface CivicServiceModalProps {
  tool: CivicModalTool | null;
  onClose: () => void;
  activeLocality: string;
  activeCity: string;
  territoryKey: string;
  citizenProfile: CitizenProfileState;
  civicReports: CivicVeeduriaReport[];
  onSavePollingStation: (station: SavedPollingStation) => void;
  onOpenPollingStationOnMap: (station: SavedPollingStation) => void;
  onToggleChecklistStep: (stepId: string) => void;
  onVoteBill: (billId: string, vote: 'favor' | 'contra') => void;
  onSubmitVeeduria: (payload: {
    category: CivicVeeduriaReport['category'];
    locality: string;
    description: string;
    anonymous: boolean;
  }) => Promise<void>;
  onDeleteVeeduria: (id: string) => Promise<void>;
}

const MODAL_TITLES: Record<CivicModalTool, { title: string; subtitle: string }> = {
  modal_puesto: {
    title: 'Consultar puesto de votación',
    subtitle: 'Registraduría Nacional · Consulta territorial por documento',
  },
  modal_jurado: {
    title: 'Verificar jurado de votación',
    subtitle: 'Censo de jurados y derechos de compensatorio laboral',
  },
  modal_comparador: {
    title: 'Comparador programático',
    subtitle: 'Contrasta propuestas por eje temático e impacto fiscal',
  },
  modal_congreso: {
    title: 'Seguimiento al Congreso',
    subtitle: 'Proyectos de ley activos en Senado y Cámara',
  },
  modal_presupuesto: {
    title: 'Presupuesto y ejecución territorial',
    subtitle: 'Distribución sectorial de inversión pública',
  },
  modal_tramites: {
    title: 'Guía de cédula y censo electoral',
    subtitle: 'Lista interactiva de preparación para votar',
  },
  modal_veeduria: {
    title: 'Veeduría y reporte electoral',
    subtitle: 'Control ciudadano y registro de hallazgos territoriales',
  },
};

const VEEDURIA_LABELS: Record<CivicVeeduriaReport['category'], string> = {
  irregularidad_electoral: 'Irregularidad electoral',
  publicidad_indebida: 'Publicidad indebida',
  infraestructura_puesto: 'Accesibilidad en puesto',
  transparencia_contrato: 'Transparencia contractual',
};

export const CivicServiceModal: React.FC<CivicServiceModalProps> = ({
  tool,
  onClose,
  activeLocality,
  activeCity,
  territoryKey,
  citizenProfile,
  civicReports,
  onSavePollingStation,
  onOpenPollingStationOnMap,
  onToggleChecklistStep,
  onVoteBill,
  onSubmitVeeduria,
  onDeleteVeeduria,
}) => {
  // Polling station & Jurado form state
  const [cedula, setCedula] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [foundStation, setFoundStation] = useState<SavedPollingStation | null>(
    citizenProfile.savedPollingStation
  );
  const [juradoResult, setJuradoResult] = useState<ReturnType<typeof checkJuradoStatus> | null>(null);

  // Comparador axis state
  const axes = useMemo(
    () => Array.from(new Set(CANDIDATE_COMPARISON_ITEMS.map((c) => c.axis))),
    []
  );
  const [selectedAxis, setSelectedAxis] = useState<string>(axes[0]);

  // Budget territory selector
  const [budgetTerritory, setBudgetTerritory] = useState<string>(
    TERRITORY_INDICATORS[territoryKey] ? territoryKey : 'bogota'
  );

  // Veeduria form state
  const [veeduriaCategory, setVeeduriaCategory] =
    useState<CivicVeeduriaReport['category']>('irregularidad_electoral');
  const [veeduriaLocality, setVeeduriaLocality] = useState(activeLocality);
  const [veeduriaDesc, setVeeduriaDesc] = useState('');
  const [veeduriaAnonymous, setVeeduriaAnonymous] = useState(true);
  const [veeduriaError, setVeeduriaError] = useState<string | null>(null);
  const [veeduriaSubmitting, setVeeduriaSubmitting] = useState(false);

  if (!tool) return null;

  const meta = MODAL_TITLES[tool];

  const handleLookupPuesto = (e: React.FormEvent) => {
    e.preventDefault();
    const res = lookupPollingStation(cedula, activeLocality, activeCity);
    if (!res.ok) {
      setLookupError(res.error);
      return;
    }
    setLookupError(null);
    setFoundStation(res.station);
  };

  const handleLookupJurado = (e: React.FormEvent) => {
    e.preventDefault();
    const res = checkJuradoStatus(cedula);
    if (!res.ok) {
      setLookupError(res.error);
      setJuradoResult(null);
      return;
    }
    setLookupError(null);
    setJuradoResult(res);
  };

  const handleCreateVeeduria = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = veeduriaDesc.trim();
    if (trimmed.length < 10) {
      setVeeduriaError('Describe el hallazgo con al menos 10 caracteres.');
      return;
    }
    setVeeduriaError(null);
    setVeeduriaSubmitting(true);
    try {
      await onSubmitVeeduria({
        category: veeduriaCategory,
        locality: veeduriaLocality.trim() || activeLocality,
        description: trimmed,
        anonymous: veeduriaAnonymous,
      });
      setVeeduriaDesc('');
    } finally {
      setVeeduriaSubmitting(false);
    }
  };

  const budgetData = TERRITORY_INDICATORS[budgetTerritory] ?? TERRITORY_INDICATORS.bogota;
  const completedCount = CEDULA_CHECKLIST_STEPS.filter((s) =>
    citizenProfile.completedChecklistIds.includes(s.id)
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="civic-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl safe-sheet-shell bg-white dark:bg-[#0F1522] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-3 sm:hidden" />

        {/* Header */}
        <div className="px-5 sm:px-6 pt-4 pb-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="civic-modal-title"
              className="text-lg sm:text-xl font-display font-bold text-slate-900 dark:text-white"
            >
              {meta.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {meta.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar herramienta"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto safe-scroll-y px-5 sm:px-6 py-5 space-y-5">
          {tool === 'modal_puesto' && (
            <>
              <form onSubmit={handleLookupPuesto} className="space-y-3">
                <label
                  htmlFor="cedula-puesto-input"
                  className="block text-sm font-semibold text-slate-900 dark:text-white"
                >
                  Número de cédula de ciudadanía
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="cedula-puesto-input"
                    type="text"
                    inputMode="numeric"
                    value={cedula}
                    onChange={(e) => setCedula(e.target.value)}
                    placeholder="Ej. 1020456789"
                    data-testid="puesto-cedula-input"
                    className="flex-1 h-12 px-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400"
                  />
                  <button
                    type="submit"
                    data-testid="puesto-submit-btn"
                    className="h-12 px-5 rounded-xl bg-[#0B66FF] hover:bg-[#0955D9] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Search className="w-4 h-4" />
                    <span>Consultar puesto</span>
                  </button>
                </div>
                {lookupError && (
                  <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                    {lookupError}
                  </p>
                )}
              </form>

              {foundStation && (
                <div
                  data-testid="puesto-result-card"
                  className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-4"
                >
                  <div>
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Censo activo · Documento terminado en {foundStation.documentLast4}
                    </p>
                    <h3 className="text-base font-display font-bold text-slate-900 dark:text-white mt-1">
                      {foundStation.stationName}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                      {foundStation.address}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Mesa</p>
                      <p className="text-lg font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {foundStation.tableNumber}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Localidad</p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                        {foundStation.locality}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Municipio</p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                        {foundStation.municipality}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      data-testid="puesto-save-btn"
                      onClick={() => onSavePollingStation(foundStation)}
                      className="min-h-[44px] px-4 rounded-xl bg-[#0B66FF] hover:bg-[#0955D9] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Guardar en mi perfil</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenPollingStationOnMap(foundStation);
                        onClose();
                      }}
                      className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      <MapPin className="w-4 h-4" />
                      <span>Ver zona en el mapa</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {tool === 'modal_jurado' && (
            <>
              <form onSubmit={handleLookupJurado} className="space-y-3">
                <label
                  htmlFor="cedula-jurado-input"
                  className="block text-sm font-semibold text-slate-900 dark:text-white"
                >
                  Verifica tu número de cédula
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="cedula-jurado-input"
                    type="text"
                    inputMode="numeric"
                    value={cedula}
                    onChange={(e) => setCedula(e.target.value)}
                    placeholder="Ej. 10203040"
                    className="flex-1 h-12 px-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="h-12 px-5 rounded-xl bg-[#0B66FF] hover:bg-[#0955D9] text-white text-sm font-semibold whitespace-nowrap transition-colors"
                  >
                    Verificar designación
                  </button>
                </div>
                {lookupError && (
                  <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                    {lookupError}
                  </p>
                )}
              </form>

              {juradoResult && juradoResult.ok && (
                <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-2.5">
                  <p
                    className={`text-xs font-semibold ${
                      juradoResult.designated
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {juradoResult.designated ? 'Designación preliminar' : 'Sin designación activa'} · Cédula ····
                    {juradoResult.documentLast4}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {juradoResult.summary}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Capacitación: {juradoResult.trainingDateLabel}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {juradoResult.compensationInfo}
                  </p>
                </div>
              )}
            </>
          )}

          {tool === 'modal_comparador' && (
            <div className="space-y-4">
              <div
                role="tablist"
                aria-label="Ejes temáticos de comparación"
                className="flex flex-wrap gap-2"
              >
                {axes.map((axis) => {
                  const active = axis === selectedAxis;
                  return (
                    <button
                      key={axis}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedAxis(axis)}
                      className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#0B66FF] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {axis}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {CANDIDATE_COMPARISON_ITEMS.filter((c) => c.axis === selectedAxis).map((item) => (
                  <article
                    key={item.id}
                    className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 space-y-2.5"
                  >
                    <p className="text-xs font-semibold text-[#0B66FF] dark:text-[#60A5FA]">
                      {item.blocoLabel}
                    </p>
                    <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                      {item.headline}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.proposal}
                    </p>
                    <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <p>Impacto fiscal: {item.fiscalImpact}</p>
                      <p>Horizonte: {item.timeline}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {tool === 'modal_congreso' && (
            <div className="space-y-4">
              {LEGISLATIVE_BILLS.map((bill) => {
                const userVote = citizenProfile.billVotes[bill.id];
                const favor = bill.supportCount + (userVote === 'favor' ? 1 : 0);
                const contra = bill.opposeCount + (userVote === 'contra' ? 1 : 0);
                const total = favor + contra;
                const favorPct = total > 0 ? Math.round((favor / total) * 100) : 50;

                return (
                  <article
                    key={bill.id}
                    className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {bill.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{bill.chamber}</span>
                      <span aria-hidden="true">·</span>
                      <span>{bill.stage}</span>
                    </div>

                    <h3 className="text-sm sm:text-base font-display font-bold text-slate-900 dark:text-white">
                      {bill.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {bill.summary}
                    </p>

                    {/* Legislative Progress */}
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                        <span>Trámite legislativo</span>
                        <span className="font-mono tabular-nums">
                          Debate {bill.stageStep}/{bill.totalSteps}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0B66FF]"
                          style={{ width: `${(bill.stageStep / bill.totalSteps) * 100}%` }}
                        />
                      </div>
                    </div>

                    {/* Interactive Citizen Stance Poll */}
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        Pulso ciudadano: {favorPct}% a favor ({formatNumberEs(total)} votos)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onVoteBill(bill.id, 'favor')}
                          aria-pressed={userVote === 'favor'}
                          className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                            userVote === 'favor'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span>A favor</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onVoteBill(bill.id, 'contra')}
                          aria-pressed={userVote === 'contra'}
                          className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                            userVote === 'contra'
                              ? 'bg-red-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-red-50 dark:hover:bg-red-950/40'
                          }`}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                          <span>En contra</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {tool === 'modal_presupuesto' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {Object.values(TERRITORY_INDICATORS).map((ind) => {
                  const active = ind.territoryKey === budgetTerritory;
                  return (
                    <button
                      key={ind.territoryKey}
                      type="button"
                      onClick={() => setBudgetTerritory(ind.territoryKey)}
                      className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#0B66FF] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {ind.label}
                    </button>
                  );
                })}
              </div>

              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ejecución presupuestal comprometida
                  </p>
                  <p className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {budgetData.budgetExecutionPct.toFixed(1)}%
                  </p>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 text-right">
                  {budgetData.updatedLabel}
                </p>
              </div>

              <div className="space-y-3">
                {budgetData.sectorBreakdown.map((row) => (
                  <div key={row.sector} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {row.sector}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        ${row.amountBillionsCop.toFixed(1)} B · {row.sharePct}%
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0B66FF]"
                        style={{ width: `${row.sharePct * 2.6}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tool === 'modal_tramites' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Progreso de preparación electoral
                </span>
                <span className="font-mono tabular-nums text-[#0B66FF] dark:text-[#60A5FA] font-semibold">
                  {completedCount}/{CEDULA_CHECKLIST_STEPS.length} listos
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${(completedCount / CEDULA_CHECKLIST_STEPS.length) * 100}%` }}
                />
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                {CEDULA_CHECKLIST_STEPS.map((step) => {
                  const checked = citizenProfile.completedChecklistIds.includes(step.id);
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => onToggleChecklistStep(step.id)}
                      aria-pressed={checked}
                      className="w-full min-h-[60px] px-4 py-3.5 text-left flex items-start gap-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <span
                        className={`mt-0.5 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                          checked
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                        }`}
                      >
                        {checked && <Check className="w-4 h-4 stroke-[2.5]" />}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold ${
                            checked
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {step.title}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                          {step.detail}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tool === 'modal_veeduria' && (
            <div className="space-y-5">
              <form onSubmit={handleCreateVeeduria} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="veeduria-cat"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Tipo de reporte
                    </label>
                    <select
                      id="veeduria-cat"
                      value={veeduriaCategory}
                      onChange={(e) =>
                        setVeeduriaCategory(e.target.value as CivicVeeduriaReport['category'])
                      }
                      className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                    >
                      {Object.entries(VEEDURIA_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="veeduria-loc"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Localidad o municipio
                    </label>
                    <input
                      id="veeduria-loc"
                      type="text"
                      value={veeduriaLocality}
                      onChange={(e) => setVeeduriaLocality(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="veeduria-desc"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Detalle del hallazgo ciudadano
                  </label>
                  <textarea
                    id="veeduria-desc"
                    rows={3}
                    value={veeduriaDesc}
                    onChange={(e) => setVeeduriaDesc(e.target.value)}
                    placeholder="Indica lugar, fecha aproximada y situación observada…"
                    className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={veeduriaAnonymous}
                    onChange={(e) => setVeeduriaAnonymous(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#0B66FF]"
                  />
                  <span>Radicar con protección de identidad (reporte anónimo)</span>
                </label>

                {veeduriaError && (
                  <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                    {veeduriaError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={veeduriaSubmitting}
                  className="min-h-[44px] px-5 rounded-xl bg-[#0B66FF] hover:bg-[#0955D9] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                >
                  {veeduriaSubmitting ? 'Radicando…' : 'Radicar reporte de veeduría'}
                </button>
              </form>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                  Reportes recientes ({civicReports.length})
                </h3>
                {civicReports.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Aún no hay reportes de veeduría registrados.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {civicReports.map((rep) => (
                      <div
                        key={rep.id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {VEEDURIA_LABELS[rep.category]} · {rep.locality} ·{' '}
                            {rep.status === 'radicado' ? 'Radicado' : 'En revisión'}
                          </p>
                          <p className="text-sm text-slate-800 dark:text-slate-200 mt-1">
                            {rep.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteVeeduria(rep.id)}
                          aria-label={`Eliminar reporte ${rep.id}`}
                          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
