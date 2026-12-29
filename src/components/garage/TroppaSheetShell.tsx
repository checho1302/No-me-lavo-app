import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface TroppaSheetShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  titleId: string;
  closeLabel: string;
  testId?: string;
  closeButtonTestId?: string;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl';
  /** Optional header strip inside the top of the inner white rounded sheet (e.g. segmented pill tabs) */
  topBar?: React.ReactNode;
  children: React.ReactNode;
}

const MAX_WIDTH_CLASS: Record<NonNullable<TroppaSheetShellProps['maxWidth']>, string> = {
  sm: 'max-w-[440px] sm:max-w-[468px]',
  md: 'max-w-[520px] sm:max-w-[660px]',
  lg: 'max-w-[540px] sm:max-w-[780px]',
  xl: 'max-w-[560px] sm:max-w-[960px]',
};

/**
 * Signature Troppa acid-lime curved modal shell matching the reference screens:
 * - Dimmed backdrop
 * - Floating circular acid-lime X button cradled inside a real transparent SVG concave scoop
 * - Solid #B5ED33 outer frame wrapping top, sides, and bottom with generous rounded-[34px] corners
 * - Centered uppercase geometric title in light/regular display weight
 * - Crisp inner rounded-[26px] sheet with optional pill tab strip
 */
export const TroppaSheetShell: React.FC<TroppaSheetShellProps> = ({
  open,
  onClose,
  title,
  titleId,
  closeLabel,
  testId,
  closeButtonTestId,
  maxWidth = 'md',
  topBar,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-end sm:justify-center bg-black/55 backdrop-blur-[2px] pt-8 px-1.5 pb-1.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid={testId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`relative w-full ${MAX_WIDTH_CLASS[maxWidth]} flex flex-col max-h-[92dvh]`}>
        {/* Floating Circular Acid-Lime Close Button nested cleanly inside the transparent concave scoop */}
        <div className="flex justify-center -mb-[14px] z-20 shrink-0 pointer-events-none">
          <button
            type="button"
            data-testid={closeButtonTestId}
            onClick={onClose}
            aria-label={closeLabel}
            className="pointer-events-auto min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer group"
          >
            <span className="w-9 h-9 rounded-full bg-[#B5ED33] group-hover:bg-[#A6DF24] text-[#1D2215] shadow-[0_6px_18px_rgba(0,0,0,0.22)] flex items-center justify-center group-active:scale-95 transition-transform">
              <X className="w-[18px] h-[18px] stroke-[1.9]" />
            </span>
          </button>
        </div>

        {/* Outer Acid-Lime Curved Shell with True Transparent Concave Top Scoop */}
        <div className="relative flex flex-col min-h-0 max-h-[calc(92dvh-30px)] drop-shadow-[0_24px_48px_rgba(0,0,0,0.34)]">
          {/* 3-Part Curved Lime Cap: Left Shoulder + True SVG Concave Cradle + Right Shoulder */}
          <div className="flex items-stretch h-[24px] shrink-0 select-none pointer-events-none" aria-hidden="true">
            <div className="flex-1 rounded-tl-[34px] bg-[#B5ED33]" />
            <svg
              viewBox="0 0 116 24"
              className="w-[116px] h-[24px] shrink-0 block -mx-[0.5px]"
              preserveAspectRatio="none"
            >
              <path
                d="M 0 0 C 26 0 36 14 58 14 C 80 14 90 0 116 0 L 116 24 L 0 24 Z"
                fill="#B5ED33"
              />
            </svg>
            <div className="flex-1 rounded-tr-[34px] bg-[#B5ED33]" />
          </div>

          {/* Solid Acid-Lime Body Wrapping All Sides + Bottom */}
          <div className="-mt-[1px] flex-1 min-h-0 flex flex-col rounded-b-[34px] bg-[#B5ED33] px-3.5 sm:px-4 pb-3.5 sm:pb-4 overflow-hidden">
            {/* Centered Uppercase Header Title (unclipped ascenders & Spanish accents) */}
            <h2
              id={titleId}
              className="text-center text-[16px] sm:text-[17.5px] font-light font-display leading-snug tracking-[0.03em] text-[#1D2215] uppercase pt-0.5 pb-3 px-4 truncate select-none shrink-0"
            >
              {title}
            </h2>

            {/* Inner Crisp Rounded Sheet Container (Light #F7F8F9 / Dark #17191E) */}
            <div className="flex-1 min-h-0 flex flex-col rounded-[25px] bg-[#F7F8F9] dark:bg-[#17191E] text-[#1F1F1F] dark:text-[#F3F4F6] overflow-hidden shadow-[0_6px_22px_rgba(0,0,0,0.06)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.45)] transition-colors">
              {topBar && (
                <div className="px-3.5 sm:px-4 pt-3.5 pb-2.5 bg-white dark:bg-[#21242C] dark:border-b dark:border-white/[0.06] shrink-0 transition-colors">
                  {topBar}
                </div>
              )}
              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
