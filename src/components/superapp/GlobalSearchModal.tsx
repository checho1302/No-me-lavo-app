import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Clock, Search, X } from 'lucide-react';
import type { GlobalSearchResult } from '../../types/political';
import type { WeatherStation } from '../../types/weather';
import {
  loadRecentSearches,
  saveRecentSearches,
  searchSuperapp,
} from '../../utils/politicalLogic';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  stations: WeatherStation[];
  onSelectResult: (result: GlobalSearchResult) => void;
}

const SUGGESTED_QUERIES = [
  'Puesto de votación',
  'Jurados',
  'Congreso',
  'Bogotá',
  'SOS',
  'Pronóstico',
];

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  onClose,
  stations,
  onSelectResult,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recent, setRecent] = useState<string[]>(() => loadRecentSearches());
  const inputRef = useRef<HTMLInputElement | null>(null);

  const results = useMemo(() => searchSuperapp(query, { stations }), [query, stations]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((idx) => (results.length > 0 ? (idx + 1) % results.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((idx) =>
          results.length > 0 ? (idx - 1 + results.length) % results.length : 0
        );
      } else if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        handlePick(results[activeIndex]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, results, activeIndex, onClose]);

  const handlePick = (result: GlobalSearchResult) => {
    const clean = query.trim();
    if (clean.length >= 2) {
      const updated = [clean, ...recent.filter((r) => r.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        5
      );
      setRecent(updated);
      saveRecentSearches(updated);
    }
    onSelectResult(result);
    setQuery('');
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/45 dark:bg-black/65 backdrop-blur-sm p-3 sm:p-6 pt-[calc(1rem+env(safe-area-inset-top,0px))] sm:pt-16"
      role="dialog"
      aria-modal="true"
      aria-label="Buscador global inteligente"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82dvh]">
        {/* Search Input Row */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-5 h-5 text-[#0B66FF] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar puestos de votación, servicios, calendario, leyes o localidades…"
            aria-label="Escribir consulta en el buscador global"
            data-testid="global-search-input"
            className="flex-1 bg-transparent text-sm sm:text-base text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador global"
            className="px-3 h-9 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Cerrar
          </button>
        </div>

        {/* Suggested & Recent Filters */}
        {!query.trim() && (
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800/80 space-y-3">
            {recent.length > 0 && (
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  Búsquedas recientes
                </p>
                <div className="flex flex-wrap gap-2">
                  {recent.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setQuery(item)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>{item}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Sugerencias rápidas
              </p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTED_QUERIES.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setQuery(term)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-[#0B66FF]/10 hover:text-[#0B66FF] dark:hover:text-[#60A5FA] text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Live Search Results */}
        <div className="flex-1 overflow-y-auto safe-scroll-y divide-y divide-slate-100 dark:divide-slate-800/80">
          {results.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                No encontramos resultados para “{query}”
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Prueba con términos como puesto de votación, jurados, congreso, Bogotá o radar.
              </p>
            </div>
          ) : (
            results.map((item, idx) => {
              const highlighted = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`search-result-${item.id}`}
                  onClick={() => handlePick(item)}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`w-full min-h-[60px] px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                    highlighted
                      ? 'bg-[#0B66FF]/8 dark:bg-[#3B82F6]/15'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      {item.kindLabel}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                      {item.subtitle}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
