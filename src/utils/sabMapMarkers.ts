import L from 'leaflet';
import type { WeatherStation } from '../types/weather';
import { classifySabDailyAccumulation, escapeHtml } from './weatherLogic';

const DROPLET_PATH =
  'M12 2.5C12 2.5 4.75 10.7 4.75 15.25a7.25 7.25 0 0 0 14.5 0C19.25 10.7 12 2.5 12 2.5Z';

function dropletSizeForTier(tier: string): number {
  switch (tier) {
    case 'very_high':
      return 30;
    case 'high':
      return 27;
    case 'moderate':
      return 24;
    default:
      return 21;
  }
}

export function createStationLeafletIcon(station: WeatherStation): L.DivIcon {
  const r = station.latestReading;
  const isMaint = station.status === 'maintenance' || r.qualityFlag === 'unavailable';
  const sab = classifySabDailyAccumulation(r.accDayMm ?? r.acc24hMm);
  const hasRain =
    !isMaint &&
    (Boolean(r.isRainingNow) || (r.accDayMm ?? 0) > 0 || (r.rainfallMmH ?? 0) > 0);
  const dropletFill = sab.tier === 'low' ? '#38BDF8' : sab.tier === 'none' ? '#38BDF8' : sab.color;

  if (hasRain) {
    const size = dropletSizeForTier(sab.tier);
    const ripple = r.isRainingNow
      ? `<svg style="position:absolute;left:50%;transform:translateX(-50%);bottom:${Math.round(
          -size * 0.25
        )}px;width:${Math.round(size * 1.85)}px;height:${Math.round(
          size * 0.78
        )}px;pointer-events:none;overflow:visible;" viewBox="0 0 40 16" aria-hidden="true">
          <ellipse cx="20" cy="8" rx="6" ry="2.4" fill="none" stroke="${dropletFill}" stroke-width="2">
            <animate attributeName="rx" from="6" to="19" dur="1.6s" repeatCount="indefinite"/>
            <animate attributeName="ry" from="2.4" to="7" dur="1.6s" repeatCount="indefinite"/>
            <animate attributeName="opacity" from="0.95" to="0" dur="1.6s" repeatCount="indefinite"/>
          </ellipse>
        </svg>`
      : '';
    const html = `<span style="position:relative;display:block;width:${size}px;height:${size}px;">
      ${ripple}
      <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="position:relative;display:block;filter:drop-shadow(0 2px 3px rgba(15,23,42,0.45));">
        <path d="${DROPLET_PATH}" fill="${dropletFill}" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round"/>
        <ellipse cx="9.4" cy="14.2" rx="1.6" ry="2.6" fill="#FFFFFF" opacity="0.48" transform="rotate(-20 9.4 14.2)"/>
      </svg>
    </span>`;
    return L.divIcon({
      className: 'nomelavo-station-droplet-icon',
      html,
      iconSize: [size, size],
      iconAnchor: [size / 2, size],
      tooltipAnchor: [0, -size + 2],
    });
  }

  // Dry or maintenance station: crisp minimal circle dot
  const dotFill = isMaint ? '#64748B' : '#9CA3AF';
  const html = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style="display:block;filter:drop-shadow(0 1px 2px rgba(15,23,42,0.28));">
    <circle cx="6" cy="6" r="4" fill="${dotFill}" stroke="#FFFFFF" stroke-width="1.5"/>
  </svg>`;
  return L.divIcon({
    className: 'nomelavo-station-circle-icon',
    html,
    iconSize: [12, 12],
    iconAnchor: [6, 6],
    tooltipAnchor: [0, -7],
  });
}

export function buildStationTooltipHtml(station: WeatherStation): string {
  const r = station.latestReading;
  const name = escapeHtml(station.name);
  const loc = escapeHtml(station.locality);
  const src = escapeHtml(station.source);
  const accVal =
    station.status === 'maintenance' || (r.accDayMm === null && r.acc24hMm === null)
      ? 'Sin lectura'
      : `${(r.accDayMm ?? r.acc24hMm ?? 0).toFixed(1)} mm hoy`;
  const activeTag = r.isRainingNow ? ' · Lloviendo ahora' : '';
  return `<div style="font-size:12px;line-height:1.35;"><strong>${name}</strong><br/><span style="color:#475569;">${src} · ${loc}</span><br/><strong style="color:#0369A1;">${accVal}${activeTag}</strong></div>`;
}
