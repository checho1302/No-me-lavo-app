import React from 'react';
import { formatPlateDisplay } from '../../utils/garageLogic';

interface ColombianPlateBadgeProps {
  plate: string;
  serviceType?: 'particular' | 'publico';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export const ColombianPlateBadge: React.FC<ColombianPlateBadgeProps> = ({
  plate,
  serviceType = 'particular',
  size = 'md',
  className = '',
}) => {
  const formatted = formatPlateDisplay(plate || 'SINPLACA');
  const isPublic = serviceType === 'publico';

  const sizeStyles = {
    xs: 'px-1.5 py-0.5 text-[10px] rounded-md border-[1.5px] leading-none',
    sm: 'px-2 py-0.5 text-[11px] rounded-lg border-[1.5px] leading-tight',
    md: 'px-3 py-1 text-sm rounded-lg border-2 leading-tight',
    lg: 'px-4 py-1.5 text-lg rounded-xl border-2 leading-tight',
  }[size];

  const surfaceStyles = isPublic
    ? 'bg-white text-slate-950 border-slate-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_2px_6px_rgba(15,23,42,0.16)]'
    : 'bg-gradient-to-b from-[#FFDA3D] to-[#F4BC12] text-slate-950 border-slate-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_2px_8px_rgba(15,23,42,0.2)]';

  return (
    <span
      className={`inline-flex flex-col items-center justify-center font-mono font-extrabold tracking-wider tabular-nums select-none shrink-0 ${sizeStyles} ${surfaceStyles} ${className}`}
    >
      <span>{formatted}</span>
      {size === 'lg' && (
        <span className="text-[7px] font-sans font-extrabold tracking-[0.22em] text-slate-900/80 uppercase mt-0.5 leading-none">
          COLOMBIA
        </span>
      )}
    </span>
  );
};
