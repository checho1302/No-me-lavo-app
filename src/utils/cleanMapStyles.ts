/**
 * Flat, clean monochrome Google Maps style definitions (no terrain/hillshade texture,
 * zero commercial POI & transit clutter).
 *
 * Designed for use with raster `mapTypeId="roadmap"` (without `mapId`) so `styles`
 * are applied reliably by the Google Maps JavaScript API in both Dark & Light modes.
 */

const HIDE_POI_AND_TRANSIT_CLUTTER: google.maps.MapTypeStyle[] = [
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.attraction', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.government', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.medical', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.place_of_worship', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.school', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.sports_complex', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
];

export const DARK_MONOCHROME_CLEAN_STYLES: google.maps.MapTypeStyle[] = [
  ...HIDE_POI_AND_TRANSIT_CLUTTER,

  // Deep obsidian flat base canvas
  { elementType: 'geometry', stylers: [{ color: '#111419' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#9CA3AF' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0E1116' }, { weight: 3 }] },

  // Flat landscape without relief/mountain shading
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#0E1116' }] },
  { featureType: 'landscape.natural.terrain', stylers: [{ visibility: 'off' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry.fill', stylers: [{ color: '#171B22' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry.stroke', stylers: [{ color: '#1E242E' }] },

  // Subtle dark parks (flat, no green clutter)
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#141920' }] },

  // Clean locality & city typography (SUBA, ENGATIVÁ, KENNEDY, Bogotá, etc.)
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#E2E8F0' }],
  },
  {
    featureType: 'administrative.neighborhood',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#94A3B8' }],
  },
  {
    featureType: 'administrative.province',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#64748B' }],
  },
  {
    featureType: 'administrative',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#2B3340' }, { weight: 0.9 }],
  },

  // Clean monochrome road hierarchy
  { featureType: 'road', elementType: 'geometry.fill', stylers: [{ color: '#212731' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#161A21' }] },
  { featureType: 'road.local', elementType: 'geometry.fill', stylers: [{ color: '#1B2028' }] },
  { featureType: 'road.local', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'road.arterial', elementType: 'geometry.fill', stylers: [{ color: '#28303D' }] },
  { featureType: 'road.arterial', elementType: 'labels.text.fill', stylers: [{ color: '#6B7280' }] },
  { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: '#333D4D' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#1D232D' }] },
  { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#8B95A5' }] },

  // Deep flat water bodies
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#080B0F' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#475569' }] },
];

export const LIGHT_MONOCHROME_CLEAN_STYLES: google.maps.MapTypeStyle[] = [
  ...HIDE_POI_AND_TRANSIT_CLUTTER,

  // Soft cool silver-grey flat base (calmer and slightly darker than harsh pure white)
  { elementType: 'geometry', stylers: [{ color: '#E8ECEF' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#4B5563' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#F3F5F7' }, { weight: 3 }] },

  // Flat landscape without terrain relief texture
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#E5E9ED' }] },
  { featureType: 'landscape.natural.terrain', stylers: [{ visibility: 'off' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry.fill', stylers: [{ color: '#ECEFF2' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry.stroke', stylers: [{ color: '#DCE2E7' }] },

  // Subtle flat neutral-grey parks (no vibrant green clutter)
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#DDE3E7' }] },

  // Clean crisp charcoal locality & city labels
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#374151' }],
  },
  {
    featureType: 'administrative.neighborhood',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#64748B' }],
  },
  {
    featureType: 'administrative',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#94A3B8' }, { weight: 0.9 }],
  },

  // Clean silver monochrome road hierarchy
  { featureType: 'road', elementType: 'geometry.fill', stylers: [{ color: '#F8FAFC' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#D4DBE2' }] },
  { featureType: 'road.local', elementType: 'geometry.fill', stylers: [{ color: '#F5F7F9' }] },
  { featureType: 'road.local', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'road.arterial', elementType: 'geometry.fill', stylers: [{ color: '#FFFFFF' }] },
  { featureType: 'road.arterial', elementType: 'geometry.stroke', stylers: [{ color: '#C9D2DB' }] },
  { featureType: 'road.arterial', elementType: 'labels.text.fill', stylers: [{ color: '#64748B' }] },
  { featureType: 'road.highway', elementType: 'geometry.fill', stylers: [{ color: '#D2DAE2' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#B5C0CB' }] },
  { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#475569' }] },

  // Soft cool silver-blue water
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#D2DCE5' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#64748B' }] },
];
