import React, { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useMap } from '@vis.gl/react-google-maps';

interface MapPinOverlayProps {
  position: google.maps.LatLngLiteral;
  zIndex?: number;
  title?: string;
  interactive?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
}

/**
 * Lightweight React portal overlay backed by `google.maps.OverlayView`.
 * Allows rendering rich interactive React markers on custom-styled raster maps
 * without requiring a `mapId` (preserving custom `MapOptions.styles`) and without
 * using the deprecated `google.maps.Marker` class.
 */
export const MapPinOverlay: React.FC<MapPinOverlayProps> = ({
  position,
  zIndex = 20,
  title,
  interactive = false,
  onClick,
  children,
}) => {
  const map = useMap();

  const container = useMemo(() => {
    const el = document.createElement('div');
    el.style.position = 'absolute';
    el.style.transform = 'translate(-50%, -50%)';
    el.style.willChange = 'left, top';
    return el;
  }, []);

  const positionRef = useRef(position);
  positionRef.current = position;

  const overlayRef = useRef<google.maps.OverlayView | null>(null);

  useEffect(() => {
    container.style.zIndex = String(zIndex);
    container.style.pointerEvents = interactive || onClick ? 'auto' : 'none';
    if (title) {
      container.title = title;
    } else {
      container.removeAttribute('title');
    }
  }, [container, zIndex, interactive, onClick, title]);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.OverlayView) return;

    class ReactPinOverlayView extends google.maps.OverlayView {
      onAdd() {
        const panes = this.getPanes();
        const targetPane = interactive || onClick ? panes?.overlayMouseTarget : panes?.overlayLayer;
        targetPane?.appendChild(container);
      }

      draw() {
        const projection = this.getProjection();
        if (!projection) return;
        const pos = positionRef.current;
        const pt = projection.fromLatLngToDivPixel(new google.maps.LatLng(pos.lat, pos.lng));
        if (!pt) return;
        container.style.left = `${pt.x}px`;
        container.style.top = `${pt.y}px`;
      }

      onRemove() {
        if (container.parentNode) {
          container.parentNode.removeChild(container);
        }
      }
    }

    const overlay = new ReactPinOverlayView();
    overlay.setMap(map);
    overlayRef.current = overlay;

    return () => {
      overlay.setMap(null);
      overlayRef.current = null;
    };
  }, [map, container, interactive, Boolean(onClick)]);

  // Reposition smoothly whenever lat/lng changes without tearing down the overlay
  useEffect(() => {
    overlayRef.current?.draw();
  }, [position.lat, position.lng]);

  const content = onClick ? (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {children}
    </div>
  ) : (
    children
  );

  return createPortal(content, container);
};
