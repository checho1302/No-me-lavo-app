import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CalendarDays,
  ChevronRight,
  CloudRain,
  MapPin,
  ShieldAlert,
  SlidersHorizontal,
  Vote,
  X,
} from 'lucide-react';
import {
  SUPERAPP_SERVICES,
  TERRITORY_INDICATORS,
} from '../../data/colombiaPoliticalData';
import type {
  CitizenProfileState,
  ElectionMilestone,
  PoliticalNewsItem,
  ServiceActionType,
  SuperappSection,
} from '../../types/political';
import type { NearbyWeatherResponse, UserPreferences } from '../../types/weather';
import {
  computeElectionCountdown,
  formatMilestoneDateEs,
  formatNumberEs,
  getNextMajorElection,
  getRecommendedServices,
  getTerritoryIndicators,
} from '../../utils/politicalLogic';
import { formatTemperature } from '../../utils/weatherLogic';
import { ServiceIcon } from './ServiceIcon';
import { DashboardSkeleton } from './SuperappSkeletons';

interface DashboardHomeViewProps {
  loading: boolean;
  citizenProfile: CitizenProfileState;
  milestones: ElectionMilestone[];
  news: PoliticalNewsItem[];
  activeLocality: string;
  activeCity: string;
  territoryKey: string;
  weather: NearbyWeatherResponse | null;
  preferences: UserPreferences;
  activeAlertsCount: number;
  sosCount: number;
  selectedNewsId?: string | null;
  onClearSelectedNews?: () => void;
  onNavigateSection: (section: SuperappSection) => void;
  onRunServiceAction: (action: ServiceActionType) => void;
  onOpenLocationSheet: () => void;
  onToggleBookmarkNews: (newsId: string) => void;
}

type NewsFilter = 'todas' | PoliticalNewsItem['category'];

export const DashboardHomeView: React.FC<DashboardHomeViewProps> = ({
  loading,
  citizenProfile,
  milestones,
  news,
  activeLocality,
  activeCity,
  territoryKey,
  weather,
  preferences,
  activeAlertsCount,
  sosCount,
  selectedNewsId = null,
  onClearSelectedNews,
  onNavigateSection,
  onRunServiceAction,
  onOpenLocationSheet,
  onToggleBookmarkNews,
}) => {
  const majorElections = useMemo(
    () => milestones.filter((m) => m.isMajorElection),
    [milestones]
  );

  const defaultElection = useMemo(() => getNextMajorElection(milestones), [milestones]);
  const [selectedElectionId, setSelectedElectionId] = useState<string>(defaultElection.id);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [indicatorScope, setIndicatorScope] = useState<'territorial' | 'nacional'>('territorial');
  const [selectedTerritoryKey, setSelectedTerritoryKey] = useState<string>(
    TERRITORY_INDICATORS[territoryKey] ? territoryKey : 'bogota'
  );
  const [newsFilter, setNewsFilter] = useState<NewsFilter>('todas');
  const [readingNews, setReadingNews] = useState<PoliticalNewsItem | null>(null);

  useEffect(() => {
    if (TERRITORY_INDICATORS[territoryKey] && territoryKey !== 'nacional') {
      setSelectedTerritoryKey(territoryKey);
    }
  }, [territoryKey]);

  useEffect(() => {
    if (!selectedNewsId) return;
    const found = news.find((n) => n.id === selectedNewsId);
    if (found) setReadingNews(found);
  }, [selectedNewsId, news]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeElection = useMemo(
    () => majorElections.find((m) => m.id === selectedElectionId) ?? defaultElection,
    [majorElections, selectedElectionId, defaultElection]
  );

  const countdown = useMemo(
    () => computeElectionCountdown(activeElection.dateIso, nowMs),
    [activeElection.dateIso, nowMs]
  );

  const quickServices = useMemo(() => {
    const map = new Map(SUPERAPP_SERVICES.map((s) => [s.id, s]));
    return citizenProfile.pinnedServiceIds
      .map((id) => map.get(id))
      .filter((s): s is (typeof SUPERAPP_SERVICES)[number] => Boolean(s))
      .slice(0, 4);
  }, [citizenProfile.pinnedServiceIds]);

  const recommendedServices = useMemo(
    () => getRecommendedServices(activeCity, citizenProfile.pinnedServiceIds),
    [activeCity, citizenProfile.pinnedServiceIds]
  );

  const activeIndicator = useMemo(
    () =>
      getTerritoryIndicators(
        indicatorScope === 'nacional' ? 'nacional' : selectedTerritoryKey
      ),
    [indicatorScope, selectedTerritoryKey]
  );

  const filteredNews = useMemo(
    () => (newsFilter === 'todas' ? news : news.filter((n) => n.category === newsFilter)),
    [news, newsFilter]
  );

  if (loading) {
    return <DashboardSkeleton />;
  }

  const tempDisplay =
    weather?.current.temperatureC !== null && weather?.current.temperatureC !== undefined
      ? formatTemperature(weather.current.temperatureC, preferences.tempUnit)
      : '—';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-8">
      {/* 1. Personalized Greeting Header */}
      <section aria-label="Bienvenida personalizada" className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
            {activeLocality}, {activeCity} · Plataforma ciudadana y electoral
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Hola, {citizenProfile.displayName}
          </h1>
        </div>
        <button
          type="button"
          onClick={onOpenLocationSheet}
          className="self-start sm:self-auto min-h-[40px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 hover:border-[#0B66FF]/50 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
        >
          <MapPin className="w-4 h-4 text-[#0B66FF] dark:text-[#60A5FA]" />
          <span>Cambiar territorio</span>
        </button>
      </section>

      {/* 2. Hero 2-Column Split: Electoral Countdown (Primary Focal Anchor) + Dynamic Territory Card */}
      <section
        aria-label="Resumen electoral y estado del territorio"
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
      >
        {/* Election Countdown Hero Card */}
        <div
          data-testid="election-countdown-card"
          className="lg:col-span-7 rounded-2xl bg-[#0F172A] dark:bg-[#111A2E] text-white border border-slate-800/80 p-5 sm:p-6 flex flex-col justify-between gap-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-sky-300">
                Cuenta regresiva electoral · {formatMilestoneDateEs(activeElection.dateIso)}
              </p>
              <h2 className="text-xl sm:text-2xl font-display font-bold mt-1 leading-snug">
                {activeElection.title}
              </h2>
            </div>

            {majorElections.length > 1 && (
              <div
                role="tablist"
                aria-label="Elegir próxima elección"
                className="flex items-center gap-1 p-1 rounded-xl bg-white/10"
              >
                {majorElections.map((m) => {
                  const active = m.id === activeElection.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedElectionId(m.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        active ? 'bg-white text-slate-950' : 'text-slate-200 hover:text-white'
                      }`}
                    >
                      {m.shortTitle.includes('2030') ? '2030' : '2027'}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live Ticking Tabular Countdown */}
          <div
            aria-live="off"
            className="grid grid-cols-4 gap-2.5 sm:gap-3"
          >
            {[
              { label: 'Días', value: String(countdown.days) },
              { label: 'Horas', value: String(countdown.hours).padStart(2, '0') },
              { label: 'Min', value: String(countdown.minutes).padStart(2, '0') },
              { label: 'Seg', value: String(countdown.seconds).padStart(2, '0') },
            ].map((unit) => (
              <div
                key={unit.label}
                className="rounded-xl bg-white/[0.07] border border-white/10 px-2.5 py-3 text-center"
              >
                <p className="text-2xl sm:text-3xl font-display font-bold font-mono tabular-nums leading-none">
                  {unit.value}
                </p>
                <p className="text-[11px] text-slate-300 mt-1.5 font-medium">{unit.label}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onRunServiceAction('modal_puesto')}
              className="min-h-[44px] px-4 rounded-xl bg-[#0B66FF] hover:bg-[#1D74FF] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Vote className="w-4 h-4" />
              <span>Consultar mi puesto</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection('calendario')}
              className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <CalendarDays className="w-4 h-4" />
              <span>Ver calendario</span>
            </button>
          </div>
        </div>

        {/* Dynamic Context Cards Column (R5 style: clean scannable operational snapshot) */}
        <div className="lg:col-span-5 grid grid-cols-1 gap-4">
          {/* Dynamic Card A: Live Territory Weather & Map */}
          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Territorio en vivo · {activeLocality}
                </p>
                <div className="flex items-baseline gap-2.5 mt-1">
                  <span className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {tempDisplay}
                  </span>
                  <span className="text-sm text-slate-600 dark:text-slate-300">
                    {weather?.current.conditionLabel || 'Consultando radar local'}
                  </span>
                </div>
              </div>
              <span className="w-10 h-10 rounded-xl bg-[#0B66FF]/10 text-[#0B66FF] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                <CloudRain className="w-5 h-5" />
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onNavigateSection('mapa')}
                className="min-h-[38px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-[#0B66FF] hover:text-white text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap"
              >
                Abrir mapa y rutas
              </button>
              <button
                type="button"
                onClick={() => onRunServiceAction('existing_pronostico')}
                className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-[#0B66FF] dark:text-[#60A5FA] hover:bg-[#0B66FF]/10 transition-colors whitespace-nowrap"
              >
                Radar de nubes
              </button>
            </div>
          </div>

          {/* Dynamic Card B: Voting Station & Citizen Alerts Status */}
          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {citizenProfile.savedPollingStation
                    ? 'Tu puesto guardado'
                    : 'Estado ciudadano y alertas'}
                </p>
                {citizenProfile.savedPollingStation ? (
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1 truncate">
                    {citizenProfile.savedPollingStation.stationName} · Mesa{' '}
                    {citizenProfile.savedPollingStation.tableNumber}
                  </p>
                ) : (
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                    {activeAlertsCount} alertas activas · {sosCount} reportes SOS
                  </p>
                )}
              </div>
              <span className="w-10 h-10 rounded-xl bg-red-600/10 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onRunServiceAction('existing_sos')}
                className="min-h-[38px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                SOS y 123
              </button>
              <button
                type="button"
                onClick={() => onRunServiceAction('modal_veeduria')}
                className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Radicar veeduría
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Quick Access Grid (R5 Style) */}
      <section aria-labelledby="quick-access-heading" className="space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2
              id="quick-access-heading"
              className="text-lg font-display font-bold text-slate-900 dark:text-white"
            >
              Accesos rápidos
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tus servicios más usados en un toque
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateSection('servicios')}
            className="min-h-[40px] px-3 rounded-xl text-xs sm:text-sm font-semibold text-[#0B66FF] dark:text-[#60A5FA] hover:bg-[#0B66FF]/10 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Personalizar</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {quickServices.map((srv) => (
            <button
              key={srv.id}
              type="button"
              data-testid={`quick-service-${srv.id}`}
              onClick={() => onRunServiceAction(srv.actionType)}
              className="group p-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 hover:border-[#0B66FF]/60 text-left flex flex-col justify-between gap-3 transition-all"
            >
              <span className="w-11 h-11 rounded-xl bg-[#0B66FF]/10 dark:bg-[#3B82F6]/15 text-[#0B66FF] dark:text-[#60A5FA] flex items-center justify-center group-hover:scale-105 transition-transform">
                <ServiceIcon name={srv.iconName} className="w-5 h-5" />
              </span>
              <div>
                <p className="text-sm font-display font-bold text-slate-900 dark:text-white leading-snug">
                  {srv.shortTitle}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                  {srv.categoryLabel} · {srv.estimatedTime}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 4. Electoral Indicators: National vs Territorial */}
      <section
        aria-labelledby="indicators-heading"
        className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2
              id="indicators-heading"
              className="text-lg font-display font-bold text-slate-900 dark:text-white"
            >
              Indicadores electorales
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {activeIndicator.label} · {activeIndicator.updatedLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Ámbito de indicadores electorales"
              className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-900"
            >
              <button
                type="button"
                role="tab"
                aria-selected={indicatorScope === 'territorial'}
                onClick={() => setIndicatorScope('territorial')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  indicatorScope === 'territorial'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Territorial
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={indicatorScope === 'nacional'}
                onClick={() => setIndicatorScope('nacional')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  indicatorScope === 'nacional'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Nacional
              </button>
            </div>

            {indicatorScope === 'territorial' && (
              <select
                aria-label="Seleccionar territorio para indicadores"
                value={selectedTerritoryKey}
                onChange={(e) => setSelectedTerritoryKey(e.target.value)}
                className="h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                {Object.values(TERRITORY_INDICATORS)
                  .filter((t) => t.scope === 'Territorial')
                  .map((t) => (
                    <option key={t.territoryKey} value={t.territoryKey}>
                      {t.label}
                    </option>
                  ))}
              </select>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60">
            <p className="text-xs text-slate-500 dark:text-slate-400">Censo habilitado</p>
            <p className="text-xl sm:text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {formatNumberEs(activeIndicator.censoHabilitado)}
            </p>
            <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
              +{activeIndicator.variacionCensoPct.toFixed(1)}% vs periodo anterior
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60">
            <p className="text-xs text-slate-500 dark:text-slate-400">Puestos de votación</p>
            <p className="text-xl sm:text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {formatNumberEs(activeIndicator.puestosVotacion)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {formatNumberEs(activeIndicator.mesasActivas)} mesas proyectadas
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60">
            <p className="text-xs text-slate-500 dark:text-slate-400">Participación histórica</p>
            <p className="text-xl sm:text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {activeIndicator.participacionHistoricaPct.toFixed(1)}%
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {formatNumberEs(activeIndicator.juradosRequeridos)} jurados requeridos
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60">
            <p className="text-xs text-slate-500 dark:text-slate-400">Ejecución presupuestal</p>
            <p className="text-xl sm:text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {activeIndicator.budgetExecutionPct.toFixed(1)}%
            </p>
            <button
              type="button"
              onClick={() => onRunServiceAction('modal_presupuesto')}
              className="text-xs font-semibold text-[#0B66FF] dark:text-[#60A5FA] hover:underline mt-1 inline-flex items-center gap-1"
            >
              <span>Ver sectores</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </section>

      {/* 5. Political & Electoral News Summary + Recommended Services (2-Column Desktop Balance) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Political & Electoral News Feed */}
        <section
          aria-labelledby="news-heading"
          className="lg:col-span-7 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h2
                id="news-heading"
                className="text-lg font-display font-bold text-slate-900 dark:text-white"
              >
                Novedades políticas y electorales
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Seguimiento verificado al calendario, Congreso y regiones
              </p>
            </div>
          </div>

          {/* Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filtrar novedades políticas"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
          >
            {(
              [
                { id: 'todas', label: 'Todas' },
                { id: 'electoral', label: 'Electoral' },
                { id: 'congreso', label: 'Congreso' },
                { id: 'territorial', label: 'Territorial' },
                { id: 'transparencia', label: 'Transparencia' },
              ] as const
            ).map((tab) => {
              const active = newsFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setNewsFilter(tab.id)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                      : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
            {filteredNews.map((item) => {
              const saved = citizenProfile.bookmarkedNewsIds.includes(item.id);
              return (
                <article key={item.id} className="p-4 sm:p-5 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setReadingNews(item)}
                    className="flex-1 text-left min-w-0 group"
                  >
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-[#0B66FF] dark:text-[#60A5FA]">
                        {item.categoryLabel}
                      </span>{' '}
                      · {item.territory} · {item.publishedAtLabel} · {item.readTimeMin} min
                    </p>
                    <h3 className="text-sm sm:text-base font-display font-bold text-slate-900 dark:text-white mt-1 group-hover:text-[#0B66FF] dark:group-hover:text-[#60A5FA] transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                      {item.summary}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleBookmarkNews(item.id)}
                    aria-label={saved ? `Quitar de guardados: ${item.title}` : `Guardar noticia: ${item.title}`}
                    aria-pressed={saved}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      saved
                        ? 'text-[#0B66FF] dark:text-[#60A5FA] bg-[#0B66FF]/10'
                        : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                  </button>
                </article>
              );
            })}
          </div>
        </section>

        {/* Recommended Services Column */}
        <section
          aria-labelledby="recommended-heading"
          className="lg:col-span-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id="recommended-heading"
                className="text-lg font-display font-bold text-slate-900 dark:text-white"
              >
                Servicios recomendados
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sugeridos para {activeCity} y tu calendario
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('servicios')}
              className="text-xs font-semibold text-[#0B66FF] dark:text-[#60A5FA] hover:underline whitespace-nowrap"
            >
              Ver todos
            </button>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
            {recommendedServices.map((srv) => (
              <button
                key={srv.id}
                type="button"
                onClick={() => onRunServiceAction(srv.actionType)}
                className="w-full min-h-[72px] p-4 text-left flex items-center gap-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
              >
                <span className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#0B66FF] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                  <ServiceIcon name={srv.iconName} className="w-5 h-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {srv.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                    {srv.entity} · {srv.estimatedTime}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Article Reader Modal */}
      {readingNews && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="news-reader-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setReadingNews(null);
              onClearSelectedNews?.();
            }
          }}
        >
          <div className="w-full max-w-2xl safe-sheet-shell bg-white dark:bg-[#0F1522] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-3 sm:hidden" />
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#0B66FF] dark:text-[#60A5FA]">
                  {readingNews.categoryLabel} · {readingNews.source} · {readingNews.publishedAtLabel}
                </p>
                <h2
                  id="news-reader-title"
                  className="text-lg sm:text-xl font-display font-bold text-slate-900 dark:text-white mt-1"
                >
                  {readingNews.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReadingNews(null);
                  onClearSelectedNews?.();
                }}
                aria-label="Cerrar lectura de noticia"
                className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto safe-scroll-y px-5 sm:px-6 py-5 space-y-4">
              <p className="text-sm sm:text-base font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                {readingNews.summary}
              </p>
              {readingNews.body.map((paragraph, index) => (
                <p
                  key={index}
                  className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
                >
                  {paragraph}
                </p>
              ))}
              {readingNews.keyFacts.length > 0 && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Puntos clave para ciudadanos
                  </p>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 list-disc pl-4">
                    {readingNews.keyFacts.map((fact, idx) => (
                      <li key={idx}>{fact}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
