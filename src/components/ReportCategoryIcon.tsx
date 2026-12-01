import React from 'react';
import type { CitizenReportType } from '../types/weather';
import { resolveReportVisualCategory } from '../utils/reportCatalog';

interface ReportCategoryIconProps {
  type: CitizenReportType;
  className?: string;
}

const STROKE = '#18181B';

/**
 * Hand-crafted multi-color bold-outline cartoon vector icons matching the Waze "¿Qué ves?"
 * quick-reporting visual language so drivers and riders recognize every hazard in a split second.
 */
export const ReportCategoryIcon: React.FC<ReportCategoryIconProps> = ({
  type,
  className = 'w-12 h-12',
}) => {
  const category = resolveReportVisualCategory(type);

  switch (category) {
    case 'trafico':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Back yellow car */}
          <g transform="translate(10,-4)">
            <path
              d="M21 15h14l4 8H17l4-8Z"
              fill="#FDE047"
              stroke={STROKE}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <rect
              x="14"
              y="22"
              width="28"
              height="10"
              rx="3"
              fill="#FACC15"
              stroke={STROKE}
              strokeWidth="2.4"
            />
            <rect x="17" y="31" width="5" height="4" rx="1.5" fill={STROKE} />
            <rect x="34" y="31" width="5" height="4" rx="1.5" fill={STROKE} />
          </g>
          {/* Middle orange car */}
          <g transform="translate(2,4)">
            <path
              d="M19 16h15l4 8H15l4-8Z"
              fill="#FB923C"
              stroke={STROKE}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <rect
              x="12"
              y="23"
              width="29"
              height="10.5"
              rx="3"
              fill="#F97316"
              stroke={STROKE}
              strokeWidth="2.4"
            />
            <rect x="15" y="33" width="5.5" height="4" rx="1.5" fill={STROKE} />
            <rect x="33" y="33" width="5.5" height="4" rx="1.5" fill={STROKE} />
          </g>
          {/* Front red car */}
          <g transform="translate(-5,12)">
            <path
              d="M19 18h16l4 8H15l4-8Z"
              fill="#F87171"
              stroke={STROKE}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <rect
              x="12"
              y="25"
              width="30"
              height="12"
              rx="3.5"
              fill="#EF4444"
              stroke={STROKE}
              strokeWidth="2.5"
            />
            <circle cx="17.5" cy="31" r="2.2" fill="#FEF08A" stroke={STROKE} strokeWidth="1.6" />
            <circle cx="36.5" cy="31" r="2.2" fill="#FEF08A" stroke={STROKE} strokeWidth="1.6" />
            <rect x="15.5" y="36.5" width="5.5" height="4.5" rx="1.5" fill={STROKE} />
            <rect x="33" y="36.5" width="5.5" height="4.5" rx="1.5" fill={STROKE} />
          </g>
        </svg>
      );

    case 'policia':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Ears */}
          <circle cx="15.5" cy="36.5" r="4" fill="#D4A373" stroke={STROKE} strokeWidth="2.5" />
          <circle cx="48.5" cy="36.5" r="4" fill="#D4A373" stroke={STROKE} strokeWidth="2.5" />
          {/* Face */}
          <path
            d="M17 34c0 9.5 6.5 16.5 15 16.5S47 43.5 47 34v-3H17v3Z"
            fill="#E0AC7E"
            stroke={STROKE}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Blue Police Cap crown */}
          <path
            d="M13 24c0-7.5 8.5-12 19-12s19 4.5 19 12l-3 7H16l-3-7Z"
            fill="#2563EB"
            stroke={STROKE}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Cap band & shiny visor */}
          <path
            d="M15.5 29h33c1.5 5-4.5 9-16.5 9s-18-4-16.5-9Z"
            fill="#1F2937"
            stroke={STROKE}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* Gold badge on cap */}
          <path
            d="M32 15.5l4.2 2v4c0 2.5-1.8 4.2-4.2 5-2.4-.8-4.2-2.5-4.2-5v-4l4.2-2Z"
            fill="#FACC15"
            stroke={STROKE}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Friendly smile */}
          <path
            d="M27.5 42.5c1.3 1.7 3 2.5 4.5 2.5s3.2-.8 4.5-2.5"
            stroke={STROKE}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'accidente':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Left green car tilted */}
          <g transform="rotate(-12 20 34)">
            <path
              d="M9 28l3-6h12l3 6H9Z"
              fill="#4ADE80"
              stroke={STROKE}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <rect
              x="6"
              y="28"
              width="23"
              height="10.5"
              rx="3"
              fill="#22C55E"
              stroke={STROKE}
              strokeWidth="2.4"
            />
            <rect x="8.5" y="38.5" width="5" height="4" rx="1.5" fill={STROKE} />
            <rect x="21" y="38.5" width="5" height="4" rx="1.5" fill={STROKE} />
          </g>
          {/* Right blue car tilted */}
          <g transform="rotate(12 44 34)">
            <path
              d="M37 28l3-6h12l3 6H37Z"
              fill="#60A5FA"
              stroke={STROKE}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <rect
              x="35"
              y="28"
              width="23"
              height="10.5"
              rx="3"
              fill="#2563EB"
              stroke={STROKE}
              strokeWidth="2.4"
            />
            <rect x="38" y="38.5" width="5" height="4" rx="1.5" fill={STROKE} />
            <rect x="50.5" y="38.5" width="5" height="4" rx="1.5" fill={STROKE} />
          </g>
          {/* Comic crash burst */}
          <path
            d="M32 16l3.5 8 8.5-3-4 8 7.5 5-8.5 2 2 8.5-7.5-5-5.5 6.5-1-8.5-8.5-1.5 7-5.5-3.5-8 8 2.5L32 16Z"
            fill="#FB923C"
            stroke={STROKE}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <path
            d="M32 23l2 4.5 4.8-1.5-2.2 4.5 4.2 2.8-4.8 1.2 1 4.8-4.2-2.8-3 3.5-.6-4.8-4.7-.8 3.9-3.1-2-4.4 4.5 1.4L32 23Z"
            fill="#FFF7ED"
          />
        </svg>
      );

    case 'alerta_seguridad':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Face */}
          <circle cx="32" cy="36" r="15" fill="#E9C8A6" stroke={STROKE} strokeWidth="2.6" />
          {/* Striped knit beanie */}
          <path
            d="M16 31c0-10 7-17 16-17s16 7 16 17H16Z"
            fill="#64748B"
            stroke={STROKE}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <path d="M18.5 24h27" stroke="#CBD5E1" strokeWidth="3.2" strokeLinecap="round" />
          <rect
            x="14.5"
            y="27.5"
            width="35"
            height="6.5"
            rx="3"
            fill="#94A3B8"
            stroke={STROKE}
            strokeWidth="2.4"
          />
          {/* Domino mask */}
          <path
            d="M19 36.5c0-2.5 3.5-3.5 7.5-3.5 2.5 0 4 1 5.5 1s3-1 5.5-1c4 0 7.5 1 7.5 3.5S41.5 41 37.5 41c-2.5 0-4-1.2-5.5-1.2S29 41 26.5 41c-4 0-7.5-2-7.5-4.5Z"
            fill="#1E293B"
            stroke={STROKE}
            strokeWidth="2"
          />
          <circle cx="26" cy="37" r="2.1" fill="#FFFFFF" />
          <circle cx="38" cy="37" r="2.1" fill="#FFFFFF" />
          {/* Smirk */}
          <path
            d="M27 45.5c2 1.2 7.5 1.2 10-.5"
            stroke={STROKE}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'peligro':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          <path
            d="M28.6 14.5c1.5-2.7 5.3-2.7 6.8 0l17.4 31c1.5 2.6-.4 5.8-3.4 5.8H14.6c-3 0-4.9-3.2-3.4-5.8l17.4-31Z"
            fill="#FACC15"
            stroke={STROKE}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path
            d="M32 25.5v12"
            stroke={STROKE}
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <circle cx="32" cy="44" r="2.6" fill={STROKE} />
        </svg>
      );

    case 'carril_bloqueado':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Cone base */}
          <rect
            x="13"
            y="45"
            width="38"
            height="7"
            rx="2.8"
            fill="#F97316"
            stroke={STROKE}
            strokeWidth="2.6"
          />
          {/* Cone body */}
          <path
            d="M28 13h8l9 32H19l9-32Z"
            fill="#FB923C"
            stroke={STROKE}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* White reflective stripes */}
          <path
            d="M25.6 22h12.8l2 7H23.6l2-7Z"
            fill="#FFFFFF"
            stroke={STROKE}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M21.8 35h20.4l1.7 6H20.1l1.7-6Z"
            fill="#FFFFFF"
            stroke={STROKE}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'cierre':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Legs */}
          <rect x="19" y="33" width="6" height="18" rx="1.5" fill="#F8FAFC" stroke={STROKE} strokeWidth="2.5" />
          <rect x="39" y="33" width="6" height="18" rx="1.5" fill="#F8FAFC" stroke={STROKE} strokeWidth="2.5" />
          {/* Barricade plank */}
          <rect
            x="11"
            y="18"
            width="42"
            height="16"
            rx="3.5"
            fill="#FFFFFF"
            stroke={STROKE}
            strokeWidth="2.6"
          />
          {/* Red diagonal stripes */}
          <path d="M16 34l9-16h8l-9 16h-8Z" fill="#EF4444" />
          <path d="M33 34l9-16h8l-9 16h-8Z" fill="#EF4444" />
          <rect
            x="11"
            y="18"
            width="42"
            height="16"
            rx="3.5"
            stroke={STROKE}
            strokeWidth="2.6"
          />
        </svg>
      );

    case 'error_mapa':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Map grid square */}
          <rect
            x="13"
            y="22"
            width="32"
            height="28"
            rx="4"
            fill="#E2E8F0"
            stroke={STROKE}
            strokeWidth="2.6"
          />
          <path d="M13 33h32M25 22v28M15 47l18-17" stroke={STROKE} strokeWidth="2.2" />
          {/* Red exclamation map pin */}
          <path
            d="M42.5 11c-6.4 0-11.5 5-11.5 11.2 0 7.6 11.5 18.8 11.5 18.8S54 29.8 54 22.2C54 16 48.9 11 42.5 11Z"
            fill="#EF4444"
            stroke={STROKE}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <path d="M42.5 17.5v7.5" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="42.5" cy="29" r="1.8" fill="#FFFFFF" />
        </svg>
      );

    case 'animal':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Horns */}
          <path d="M21 20c-3-3-3-7 0-9 1.5 2 3.5 3.5 5.5 4" fill="#FDE68A" stroke={STROKE} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M43 20c3-3 3-7 0-9-1.5 2-3.5 3.5-5.5 4" fill="#FDE68A" stroke={STROKE} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          {/* Ears */}
          <ellipse cx="14" cy="26" rx="5.5" ry="3.5" transform="rotate(-22 14 26)" fill="#B45309" stroke={STROKE} strokeWidth="2.4" />
          <ellipse cx="50" cy="26" rx="5.5" ry="3.5" transform="rotate(22 50 26)" fill="#B45309" stroke={STROKE} strokeWidth="2.4" />
          {/* Cow head */}
          <rect x="17" y="16" width="30" height="28" rx="12" fill="#F5E6D3" stroke={STROKE} strokeWidth="2.6" />
          {/* Brown cow patch */}
          <path d="M18 22c4-5 12-5 14 0 1 3-2 7-7 8-5 1-8-3-7-8Z" fill="#92400E" />
          {/* Eyes */}
          <circle cx="25" cy="29.5" r="2.2" fill={STROKE} />
          <circle cx="39" cy="29.5" r="2.2" fill={STROKE} />
          {/* Pink snout */}
          <rect x="19" y="34.5" width="26" height="15.5" rx="7.5" fill="#F9A8D4" stroke={STROKE} strokeWidth="2.6" />
          <circle cx="27" cy="42" r="2" fill={STROKE} />
          <circle cx="37" cy="42" r="2" fill={STROKE} />
        </svg>
      );

    case 'mal_tiempo':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Rain streaks */}
          <path d="M35 44l-3 7M43 44l-3 7M49 41l-2.5 6" stroke="#93C5FD" strokeWidth="2.8" strokeLinecap="round" />
          {/* Storm cloud */}
          <path
            d="M20 39h26a9.5 9.5 0 0 0 1.4-18.9A13 13 0 0 0 22.8 18a9.5 9.5 0 0 0-2.8 21Z"
            fill="#94A3B8"
            stroke={STROKE}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Bright cyan lightning bolt */}
          <path
            d="M27 31l-6 12h6.5l-3.5 11 12.5-15H29l4.5-8H27Z"
            fill="#38BDF8"
            stroke={STROKE}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'combustible':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Hose */}
          <path
            d="M44 26h4a4 4 0 0 1 4 4v13a3 3 0 0 1-6 0v-6"
            stroke={STROKE}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Green dispenser body */}
          <rect
            x="22"
            y="14"
            width="22"
            height="35"
            rx="4"
            fill="#16A34A"
            stroke={STROKE}
            strokeWidth="2.6"
          />
          {/* Screen */}
          <rect x="26" y="19" width="14" height="8" rx="2" fill="#DCFCE7" stroke={STROKE} strokeWidth="2" />
          {/* Gold coin */}
          <circle cx="24" cy="41.5" r="10" fill="#FACC15" stroke={STROKE} strokeWidth="2.6" />
          <text
            x="24"
            y="46"
            textAnchor="middle"
            fill={STROKE}
            fontSize="13"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
          >
            $
          </text>
        </svg>
      );

    case 'asistencia_ruta':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Outer white lifebuoy */}
          <circle cx="32" cy="32" r="20" fill="#FFFFFF" stroke={STROKE} strokeWidth="2.8" />
          {/* 4 red wedges */}
          <path d="M25 13.3A20 20 0 0 1 39 13.3L36 22.8A10 10 0 0 0 28 22.8L25 13.3Z" fill="#EF4444" stroke={STROKE} strokeWidth="2" />
          <path d="M25 50.7A20 20 0 0 0 39 50.7L36 41.2A10 10 0 0 1 28 41.2L25 50.7Z" fill="#EF4444" stroke={STROKE} strokeWidth="2" />
          <path d="M13.3 25A20 20 0 0 0 13.3 39L22.8 36A10 10 0 0 1 22.8 28L13.3 25Z" fill="#EF4444" stroke={STROKE} strokeWidth="2" />
          <path d="M50.7 25A20 20 0 0 1 50.7 39L41.2 36A10 10 0 0 0 41.2 28L50.7 25Z" fill="#EF4444" stroke={STROKE} strokeWidth="2" />
          {/* Inner hole */}
          <circle cx="32" cy="32" r="9.5" fill="#F1F5F9" stroke={STROKE} strokeWidth="2.6" />
        </svg>
      );

    case 'lugar':
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Purple map pin */}
          <path
            d="M32 10c-10.5 0-19 8.4-19 18.8 0 12.2 19 25.2 19 25.2s19-13 19-25.2C51 18.4 42.5 10 32 10Z"
            fill="#9333EA"
            stroke={STROKE}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* White camera inside */}
          <rect x="21.5" y="21.5" width="21" height="15.5" rx="4" fill="#FFFFFF" stroke={STROKE} strokeWidth="2.2" />
          <circle cx="32" cy="29.3" r="4.3" fill="#E9D5FF" stroke={STROKE} strokeWidth="2.2" />
          <circle cx="38.5" cy="25" r="1.2" fill={STROKE} />
        </svg>
      );

    case 'depuracion':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
          {/* Wings */}
          <ellipse cx="24" cy="19" rx="7" ry="4.5" transform="rotate(-25 24 19)" fill="#BAE6FD" stroke={STROKE} strokeWidth="2.3" />
          <ellipse cx="38" cy="18" rx="6.5" ry="4" transform="rotate(20 38 18)" fill="#BAE6FD" stroke={STROKE} strokeWidth="2.3" />
          {/* Little wheels */}
          <circle cx="24" cy="48.5" r="3.5" fill={STROKE} />
          <circle cx="39" cy="48.5" r="3.5" fill={STROKE} />
          {/* Bee body */}
          <ellipse cx="32" cy="35" rx="17" ry="13.5" fill="#FBBF24" stroke={STROKE} strokeWidth="2.6" />
          {/* Stripes */}
          <path d="M24 23v24M31 21.8v26.4" stroke="#B45309" strokeWidth="3.5" strokeLinecap="round" opacity="0.55" />
          {/* Cute face */}
          <circle cx="40.5" cy="32.5" r="2" fill={STROKE} />
          <circle cx="46" cy="33.5" r="1.8" fill={STROKE} />
          <path d="M38.5 38.5c2 2.2 5.5 2.2 7.5 0" stroke={STROKE} strokeWidth="2.3" strokeLinecap="round" />
          {/* Antennae */}
          <path d="M43 22l4-5M48 25l5-2.5" stroke={STROKE} strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      );
  }
};

/**
 * Iconic yellow rounded-square warning-triangle "+" quick-report FAB icon matching the user's reference.
 */
export const QuickReportTriangleIcon: React.FC<{ className?: string }> = ({
  className = 'w-8 h-8',
}) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <path
      d="M20.9 8.6c1.4-2.5 4.8-2.5 6.2 0l13.9 24.8c1.3 2.4-.4 5.3-3.1 5.3H10.1c-2.7 0-4.4-2.9-3.1-5.3L20.9 8.6Z"
      fill="#FFE033"
      stroke="#111827"
      strokeWidth="3.4"
      strokeLinejoin="round"
    />
    <path
      d="M24 19.5v11.5M18.25 25.25h11.5"
      stroke="#111827"
      strokeWidth="3.6"
      strokeLinecap="round"
    />
  </svg>
);
