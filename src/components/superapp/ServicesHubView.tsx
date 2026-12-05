import React, { useMemo, useState } from 'react';
import { ChevronRight, Pin, Search, X } from 'lucide-react';
import {
  SERVICE_CATEGORIES,
  SUPERAPP_SERVICES,
} from '../../data/colombiaPoliticalData';
import type {
  ServiceActionType,
  ServiceCategoryId,
  SuperappService,
} from '../../types/political';
import { normalizeSearchText } from '../../utils/politicalLogic';
import { ServiceIcon } from './ServiceIcon';

interface ServicesHubViewProps {
  pinnedServiceIds: string[];
  onTogglePinService: (serviceId: string) => void;
  onRunServiceAction: (action: ServiceActionType) => void;
}

export const ServicesHubView: React.FC<ServicesHubViewProps> = ({
  pinnedServiceIds,
  onTogglePinService,
  onRunServiceAction,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | ServiceCategoryId>('all');
  const [filterText, setFilterText] = useState('');

  const filteredServices = useMemo(() => {
    const norm = normalizeSearchText(filterText);
    return SUPERAPP_SERVICES.filter((srv) => {
      if (selectedCategory !== 'all' && srv.category !== selectedCategory) return false;
      if (!norm) return true;
      const haystack = normalizeSearchText(
        `${srv.title} ${srv.description} ${srv.categoryLabel} ${srv.entity} ${srv.keywords.join(' ')}`
      );
      return haystack.includes(norm);
    });
  }, [selectedCategory, filterText]);

  const groupedByCategory = useMemo(() => {
    const cats = SERVICE_CATEGORIES.filter((c) => c.id !== 'all') as Array<{
      id: ServiceCategoryId;
      label: string;
      description: string;
    }>;
    return cats
      .map((cat) => ({
        ...cat,
        items: filteredServices.filter((s) => s.category === cat.id),
      }))
      .filter((group) => group.items.length > 0);
  }, [filteredServices]);

  const renderServiceCard = (srv: SuperappService) => {
    const isPinned = pinnedServiceIds.includes(srv.id);
    return (
      <article
        key={srv.id}
        data-testid={`service-card-${srv.id}`}
        className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 hover:border-[#0B66FF]/50 transition-colors p-4 flex flex-col justify-between gap-3.5"
      >
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => onRunServiceAction(srv.actionType)}
            className="flex items-start gap-3 text-left flex-1 min-w-0 group"
          >
            <span className="w-11 h-11 rounded-xl bg-[#0B66FF]/10 dark:bg-[#3B82F6]/15 text-[#0B66FF] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              <ServiceIcon name={srv.iconName} className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {srv.entity} · {srv.estimatedTime}
              </p>
              <h3 className="text-sm sm:text-base font-display font-bold text-slate-900 dark:text-white mt-0.5 group-hover:text-[#0B66FF] dark:group-hover:text-[#60A5FA] transition-colors">
                {srv.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                {srv.description}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onTogglePinService(srv.id)}
            aria-pressed={isPinned}
            aria-label={
              isPinned
                ? `Quitar ${srv.shortTitle} de accesos rápidos`
                : `Fijar ${srv.shortTitle} en accesos rápidos`
            }
            title={isPinned ? 'Fijado en Inicio' : 'Fijar en Inicio'}
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              isPinned
                ? 'bg-[#0B66FF]/12 text-[#0B66FF] dark:text-[#60A5FA]'
                : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            <Pin className={`w-4 h-4 ${isPinned ? 'fill-current' : ''}`} />
          </button>
        </div>

        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {isPinned ? 'Fijado en Inicio' : srv.categoryLabel}
          </span>
          <button
            type="button"
            onClick={() => onRunServiceAction(srv.actionType)}
            className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-[#0B66FF] dark:text-[#60A5FA] hover:bg-[#0B66FF]/10 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <span>Abrir servicio</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
            Directorio organizado · {SUPERAPP_SERVICES.length} herramientas activas
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Servicios ciudadanos y territoriales
          </h1>
        </div>

        {/* Inline Services Filter */}
        <div className="relative w-full md:w-80">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filtrar servicios…"
            aria-label="Filtrar servicios por nombre o palabra clave"
            className="w-full h-11 pl-10 pr-9 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              aria-label="Limpiar filtro de servicios"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white absolute right-1.5 top-1/2 -translate-y-1/2"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Category Tabs */}
      <div
        role="tablist"
        aria-label="Categorías de servicios"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
      >
        {SERVICE_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`services-cat-${cat.id}`}
              onClick={() => setSelectedCategory(cat.id)}
              className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                  : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Categorized Sections or Flat Filtered Grid */}
      {filteredServices.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No encontramos servicios que coincidan con “{filterText}”
          </p>
          <button
            type="button"
            onClick={() => {
              setFilterText('');
              setSelectedCategory('all');
            }}
            className="text-xs font-semibold text-[#0B66FF] dark:text-[#60A5FA] hover:underline"
          >
            Mostrar todos los servicios
          </button>
        </div>
      ) : selectedCategory === 'all' ? (
        <div className="space-y-8">
          {groupedByCategory.map((group) => (
            <section key={group.id} aria-labelledby={`cat-heading-${group.id}`} className="space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                <h2
                  id={`cat-heading-${group.id}`}
                  className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-white"
                >
                  {group.label}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {group.description}
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {group.items.map(renderServiceCard)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredServices.map(renderServiceCard)}
        </div>
      )}
    </div>
  );
};
