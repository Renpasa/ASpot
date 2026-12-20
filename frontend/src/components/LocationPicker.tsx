import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface PickedLocation {
  lat: number;
  lng: number;
}

interface LocationPickerProps {
  value: PickedLocation | null;
  onChange: (location: PickedLocation) => void;
  /** Full-bleed mode: fill the parent instead of the fixed-height framed picker. */
  flush?: boolean;
}

// Taipei 101 area; only used until the user taps the map.
const DEFAULT_CENTER: PickedLocation = { lat: 25.033, lng: 121.5654 };

const pinIcon = L.divIcon({
  className: 'aspot-location-pin',
  html: '<svg width="30" height="42" viewBox="0 0 30 42" xmlns="http://www.w3.org/2000/svg"><path d="M15 0C6.7 0 0 6.7 0 15c0 11.2 15 27 15 27s15-15.8 15-27C30 6.7 23.3 0 15 0z" fill="#dc2626" stroke="#ffffff" stroke-width="2"/><circle cx="15" cy="15" r="6" fill="#ffffff"/></svg>',
  iconSize: [30, 42],
  iconAnchor: [15, 42],
});

/**
 * Tap-to-place, drag-to-adjust location picker.
 *
 * Uses OpenStreetMap tiles via Leaflet so picking a location works
 * without a Google Maps API key (the interactive Google map in MapPage
 * only exists when VITE_GOOGLE_MAPS_API_KEY is configured).
 */
export default function LocationPicker({ value, onChange, flush = false }: LocationPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const initial = valueRef.current ?? DEFAULT_CENTER;
    const map = L.map(containerRef.current, {
      scrollWheelZoom: false,
      doubleClickZoom: true,
    }).setView([initial.lat, initial.lng], 15);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors',
    }).addTo(map);

    const placeMarker = (latlng: L.LatLng) => {
      if (markerRef.current) {
        markerRef.current.setLatLng(latlng);
      } else {
        markerRef.current = L.marker(latlng, { icon: pinIcon, draggable: true })
          .addTo(map)
          .on('dragend', (event) => {
            const pos = (event.target as L.Marker).getLatLng();
            onChangeRef.current({ lat: pos.lat, lng: pos.lng });
          });
      }
      onChangeRef.current({ lat: latlng.lat, lng: latlng.lng });
    };

    if (valueRef.current) {
      placeMarker(L.latLng(initial.lat, initial.lng));
    }

    map.on('click', (event: L.LeafletMouseEvent) => {
      placeMarker(event.latlng);
    });

    mapRef.current = map;
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 250);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Keep the pin in sync when a location arrives from outside
  // (e.g. a click on the main Google map in MapPage).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !value) {
      return;
    }
    const latlng = L.latLng(value.lat, value.lng);
    if (markerRef.current) {
      if (!markerRef.current.getLatLng().equals(latlng)) {
        markerRef.current.setLatLng(latlng);
        map.panTo(latlng);
      }
    } else {
      map.setView(latlng, map.getZoom());
    }
  }, [value]);

  return (
    <div className={flush ? 'h-full' : undefined}>
      <style>{'.aspot-location-pin{background:transparent;border:none}'}</style>
      <div
        ref={containerRef}
        data-testid="location-picker"
        role="application"
        aria-label="在地圖上點一下選擇照片拍攝位置"
        className={flush ? 'h-full w-full' : 'h-56 w-full rounded-xl border border-white/10'}
      />
    </div>
  );
}
