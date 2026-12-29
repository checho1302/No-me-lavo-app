import React from 'react';

/**
 * Exact Troppa account icon matching the user's reference:
 * Crisp circular head sitting directly above a closed horizontal oval/ellipse torso.
 */
export const TroppaAccountIcon: React.FC<{ className?: string }> = ({
  className = 'w-[22px] h-[22px]',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.05"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="7.1" r="3.1" />
    <ellipse cx="12" cy="16.4" rx="6.2" ry="4.0" />
  </svg>
);
