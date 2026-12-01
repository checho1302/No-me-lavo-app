/**
 * Clean monochrome Google Maps roadmap styles matching the app's original
 * Light (`#f3f3f1`) and pitch-dark obsidian (`#0a0c10`) editorial palettes,
 * with zero POI/transit clutter and automatic street-level label reveal at zoom >= 14.
 */

export interface MapThemePalette {
  land: string;
  manMade: string;
  water: string;
  highway: string;
  arterial: string;
  local: string;
  text: string;
  textStrong: string;
  halo: string;
}

export const LIGHT_MAP_PALETTE: MapThemePalette = {
  land: '#f3f3f1',
  manMade: '#ececeb',
  water: '#dde3ea',
  highway: '#cfcfcf',
  arterial: '#dedede',
  local: '#e9e9e8',
  text: '#7c7c82',
  textStrong: '#525258',
  halo: '#f5f5f4',
};

export const DARK_MAP_PALETTE: MapThemePalette = {
  land: '#0a0c10',
  manMade: '#161a21',
  water: '#05070a',
  highway: '#282e37',
  arterial: '#1e232b',
  local: '#151920',
  text: '#8b949e',
  textStrong: '#d0d7de',
  halo: '#0a0c10',
};

export function getMapDetailLevel(zoom: number): 'city' | 'street' {
  return zoom >= 14 ? 'street' : 'city';
}

export function getReferenceMapTypeId(
  _theme: 'light' | 'dark',
  _zoom: number,
  _forceRoadmap: boolean
): 'roadmap' {
  return 'roadmap';
}

export function getReferenceMapBackgroundColor(theme: 'light' | 'dark'): string {
  return theme === 'dark' ? DARK_MAP_PALETTE.land : LIGHT_MAP_PALETTE.land;
}

export function getReferenceMapStyles(
  theme: 'light' | 'dark',
  zoom: number = 12
): google.maps.MapTypeStyle[] {
  const p = theme === 'dark' ? DARK_MAP_PALETTE : LIGHT_MAP_PALETTE;
  const isStreet = zoom >= 14;

  return [
    { elementType: 'geometry', stylers: [{ color: p.land }] },
    { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: p.text }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: p.halo }, { weight: 3 }] },
    { featureType: 'administrative', elementType: 'geometry', stylers: [{ visibility: 'off' }] },
    { featureType: 'administrative.country', elementType: 'labels', stylers: [{ visibility: 'off' }] },
    { featureType: 'administrative.province', elementType: 'labels', stylers: [{ visibility: 'off' }] },
    {
      featureType: 'administrative.neighborhood',
      stylers: [{ visibility: isStreet ? 'simplified' : 'off' }],
    },
    { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
    {
      featureType: 'administrative.locality',
      elementType: 'labels.text.fill',
      stylers: [{ color: p.textStrong }],
    },
    { featureType: 'poi', stylers: [{ visibility: 'off' }] },
    { featureType: 'transit', stylers: [{ visibility: 'off' }] },
    {
      featureType: 'landscape.natural',
      elementType: 'geometry',
      stylers: [{ color: p.land }],
    },
    {
      featureType: 'landscape.man_made',
      elementType: 'geometry',
      stylers: [{ color: p.manMade }],
    },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: p.water }] },
    { featureType: 'water', elementType: 'labels', stylers: [{ visibility: 'off' }] },
    { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ visibility: 'off' }] },
    { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: p.highway }] },
    { featureType: 'road.arterial', elementType: 'geometry.fill', stylers: [{ color: p.arterial }] },
    { featureType: 'road.local', elementType: 'geometry.fill', stylers: [{ color: p.local }] },
    { featureType: 'road', elementType: 'labels', stylers: [{ visibility: isStreet ? 'on' : 'off' }] },
    { featureType: 'road.highway', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  ];
}

export const DARK_MONOCHROME_CLEAN_STYLES: google.maps.MapTypeStyle[] =
  getReferenceMapStyles('dark', 12);

export const LIGHT_MONOCHROME_CLEAN_STYLES: google.maps.MapTypeStyle[] =
  getReferenceMapStyles('light', 12);
