import React from 'react';

export const DashboardSkeleton: React.FC = () => (
  <div
    aria-label="Cargando tablero ciudadano"
    role="status"
    className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-pulse"
  >
    <div className="space-y-2">
      <div className="h-4 w-44 rounded bg-slate-200 dark:bg-slate-800" />
      <div className="h-8 w-72 rounded bg-slate-200 dark:bg-slate-800" />
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 h-52 rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
      <div className="lg:col-span-5 h-52 rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
    </div>

    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="h-28 rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
      ))}
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-40 rounded-2xl bg-slate-200/80 dark:bg-slate-800/80" />
      ))}
    </div>
  </div>
);
