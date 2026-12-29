import React from 'react';

/**
 * Crisp white-stroke upside-down tilted car over a horizontal road line,
 * matching the exact "Accidentes Ocultos" lime badge icon in the mockup.
 */
export const OverturnedCarIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 28 28"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    {/* Horizontal ground / road line */}
    <path d="M4.5 22H23.5" />
    {/* Tilted upside-down car chassis, cabin roof resting near ground, and wheels facing up-right */}
    <g transform="translate(14 13.2) rotate(38) translate(-14 -13.2)">
      <rect x="4.5" y="10.2" width="19" height="4.4" rx="1.6" />
      <path d="M7.6 14.6L9.8 19.2C10.1 19.8 10.7 20.1 11.4 20.1H16.6C17.3 20.1 17.9 19.8 18.2 19.2L20.4 14.6" />
      <circle cx="8.6" cy="9.1" r="1.9" />
      <circle cx="19.4" cy="9.1" r="1.9" />
    </g>
  </svg>
);

export interface TroppaNotchedFeatureCardProps {
  icon: React.FC<{ className?: string }>;
  line1: string;
  line2Lime?: string;
  /** Optional inline accent highlight for cases like "Costos Anuales" */
  accentInLine1?: string;
  description: string;
  onClick?: () => void;
  testId?: string;
}

/**
 * Pixel-faithful Troppa dark charcoal consultation feature card traced from the reference:
 * - Exact asymmetric organic pebble SVG path (viewBox 138x156, aspect 0.885)
 * - Floating acid-lime (#B5ED33) rounded square icon badge with crisp dark border overlapping the sweeping arch
 * - Bold, ultra-clean white + acid-lime two-tone heading with tight description right underneath
 */
export const TroppaNotchedFeatureCard: React.FC<TroppaNotchedFeatureCardProps> = ({
  icon: Icon,
  line1,
  line2Lime,
  accentInLine1,
  description,
  onClick,
  testId,
}) => {
  const innerContent = (
    <>
      {/* Exact pixel-traced organic pebble silhouette (138x156 proportions) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 138 156"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full"
      >
        <path
          d="M 101 0 C 122 0 138 14 138 36 L 138 122 C 138 142 124 156 105 156 L 31 156 C 13 156 0 142 0 122 L 0 103 C 0 58 38 0 101 0 Z"
          className="fill-[#474747] group-hover:fill-[#515151] transition-colors"
        />
      </svg>

      {/* Floating Acid-Lime Rounded Square Icon Badge overlapping the top-left sweeping arch */}
      <span className="absolute top-[5.8%] left-[10.8%] z-10 w-[45px] h-[45px] sm:w-[50px] sm:h-[50px] rounded-[11px] sm:rounded-[12px] bg-[#B5ED33] text-white border-[1.5px] border-[#1D1D1D] shadow-[0_3px_10px_rgba(0,0,0,0.34)] flex items-center justify-center">
        <Icon className="w-[26px] h-[26px] sm:w-[29px] sm:h-[29px] stroke-[1.8]" />
      </span>

      {/* Card Typography aligned tightly underneath the lime icon */}
      <div className="relative z-10 flex flex-col justify-start flex-1">
        <h4 className="text-[17px] sm:text-[18.5px] font-display font-light leading-[1.04] tracking-[-0.028em] text-white">
          {accentInLine1 ? (
            <>
              {line1.replace(accentInLine1, '')}
              <span className="font-normal text-[#B5ED33]">{accentInLine1}</span>
            </>
          ) : (
            line1
          )}
          {line2Lime && (
            <>
              <br />
              <span className="font-normal text-[#B5ED33]">{line2Lime}</span>
            </>
          )}
        </h4>

        <p className="text-[10.5px] sm:text-[11.5px] leading-[1.26] tracking-[-0.005em] text-[#B8BCC2] mt-2.5">
          {description}
        </p>
      </div>
    </>
  );

  const sharedClasses =
    'group relative w-full aspect-[138/156] min-h-[192px] sm:min-h-[214px] text-left pt-[44%] pl-[13%] pr-[10%] pb-[12%] flex flex-col justify-start active:scale-[0.985] transition-transform';

  if (onClick) {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={onClick}
        className={`${sharedClasses} cursor-pointer`}
      >
        {innerContent}
      </button>
    );
  }

  return (
    <div data-testid={testId} className={sharedClasses}>
      {innerContent}
    </div>
  );
};
