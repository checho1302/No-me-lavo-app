import React from 'react';
import { AlertOctagon, CheckCircle2, Clock, HelpCircle } from 'lucide-react';
import type { TrafficLightTone } from '../../utils/garageLogic';
import type { DashboardIndicatorTone } from '../../utils/vehicleLookupLogic';

export type ExtendedIndicatorTone = TrafficLightTone | DashboardIndicatorTone;

interface TrafficLightStatusProps {
  tone: ExtendedIndicatorTone;
  label: string;
  compact?: boolean;
  className?: string;
}

export const TRAFFIC_LIGHT_STYLES: Record<
  ExtendedIndicatorTone,
  {
    textClass: string;
    surfaceClass: string;
    barClass: string;
    ringClass: string;
    ariaPrefix: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  green: {
    textClass: 'text-emerald-700 dark:text-emerald-300',
    surfaceClass: 'bg-emerald-500/14 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200',
    barClass: 'bg-emerald-500',
    ringClass: 'ring-emerald-500/30',
    ariaPrefix: 'Estado verde',
    icon: CheckCircle2,
  },
  yellow: {
    textClass: 'text-amber-700 dark:text-amber-300',
    surfaceClass: 'bg-amber-500/16 border border-amber-500/35 text-amber-900 dark:text-amber-200',
    barClass: 'bg-amber-500',
    ringClass: 'ring-amber-500/30',
    ariaPrefix: 'Estado amarillo',
    icon: Clock,
  },
  red: {
    textClass: 'text-rose-700 dark:text-rose-300',
    surfaceClass: 'bg-rose-500/16 border border-rose-500/35 text-rose-800 dark:text-rose-200',
    barClass: 'bg-rose-500',
    ringClass: 'ring-rose-500/30',
    ariaPrefix: 'Estado rojo',
    icon: AlertOctagon,
  },
  gray: {
    textClass: 'text-slate-600 dark:text-slate-300',
    surfaceClass: 'bg-slate-500/12 border border-slate-500/25 text-slate-800 dark:text-slate-200',
    barClass: 'bg-slate-400',
    ringClass: 'ring-slate-400/30',
    ariaPrefix: 'Estado gris',
    icon: HelpCircle,
  },
};

export const TrafficLightStatus: React.FC<TrafficLightStatusProps> = ({
  tone,
  label,
  compact = false,
  className = '',
}) => {
  const meta = TRAFFIC_LIGHT_STYLES[tone];
  const Icon = meta.icon;

  return (
    <span
      aria-label={`${meta.ariaPrefix}: ${label}`}
      className={`inline-flex items-center gap-1.5 font-semibold leading-tight max-w-full ${
        compact ? 'text-[11px]' : 'text-xs'
      } ${meta.textClass} ${className}`}
    >
      <Icon className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
      <span className="truncate">{label}</span>
    </span>
  );
};

export const TrafficLightTriad: React.FC<{
  activeTone: ExtendedIndicatorTone;
  size?: 'sm' | 'md';
  showGrayDot?: boolean;
}> = ({ activeTone, size = 'md', showGrayDot = false }) => {
  const dotSize = size === 'sm' ? 'w-2 h-2' : 'w-2.5 h-2.5';
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-full bg-slate-900/8 dark:bg-white/10 shrink-0"
    >
      <span
        className={`${dotSize} rounded-full transition-opacity ${
          activeTone === 'green'
            ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.75)]'
            : 'bg-emerald-500/20'
        }`}
      />
      <span
        className={`${dotSize} rounded-full transition-opacity ${
          activeTone === 'yellow'
            ? 'bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.75)]'
            : 'bg-amber-400/20'
        }`}
      />
      <span
        className={`${dotSize} rounded-full transition-opacity ${
          activeTone === 'red'
            ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.8)]'
            : 'bg-rose-500/20'
        }`}
      />
      {(showGrayDot || activeTone === 'gray') && (
        <span
          className={`${dotSize} rounded-full transition-opacity ${
            activeTone === 'gray'
              ? 'bg-slate-400 shadow-[0_0_8px_rgba(148,163,184,0.7)]'
              : 'bg-slate-400/25'
          }`}
        />
      )}
    </span>
  );
};
