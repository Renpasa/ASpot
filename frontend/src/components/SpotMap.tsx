import { useEffect } from 'react';
import { APIProvider, Map, AdvancedMarker, Pin, useMap } from '@vis.gl/react-google-maps';
import type { MapMouseEvent } from '@vis.gl/react-google-maps';
import MarkersWithClustering from './MarkersWithClustering';
import type { PhotoSpot } from '../types';

const MapInteractivity = ({ selectedSpot }: { selectedSpot: PhotoSpot | null }) => {
  const map = useMap();
  useEffect(() => {
    if (map && selectedSpot && typeof selectedSpot.lat === 'number' && typeof selectedSpot.lng === 'number') {
      map.panTo({ lat: selectedSpot.lat, lng: selectedSpot.lng });
      map.setZoom(15);
    }
  }, [map, selectedSpot]);
  return null;
};

interface SpotMapProps {
  spots: PhotoSpot[];
  selectedSpot: PhotoSpot | null;
  hoveredSpotId: number | null;
  onSelectSpot: (spot: PhotoSpot) => void;
  isCreatingMode?: boolean;
  newSpotLocation?: { lat: number; lng: number } | null;
  onMapClick?: (event: MapMouseEvent) => void;
  initialCenter?: { lat: number; lng: number };
  initialZoom?: number;
}

export default function SpotMap({
  spots,
  selectedSpot,
  hoveredSpotId,
  onSelectSpot,
  isCreatingMode = false,
  newSpotLocation = null,
  onMapClick,
  initialCenter = { lat: 25.0330, lng: 121.5654 },
  initialZoom = 12,
}: SpotMapProps) {
  return (
    <APIProvider apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''}>
      <Map
        defaultCenter={initialCenter}
        defaultZoom={initialZoom}
        gestureHandling="greedy"
        disableDefaultUI
        mapId="DEMO_MAP_ID"
        onClick={onMapClick}
        style={{ cursor: isCreatingMode ? 'crosshair' : 'default' }}
      >
        <MapInteractivity selectedSpot={selectedSpot} />
        <MarkersWithClustering
          spots={spots}
          selectedSpotId={selectedSpot?.id || null}
          hoveredSpotId={hoveredSpotId}
          onSelectSpot={onSelectSpot}
        />
        {isCreatingMode && newSpotLocation && (
          <AdvancedMarker position={{ lat: newSpotLocation.lat, lng: newSpotLocation.lng }} title="New Spot Location">
            <Pin background="#ef4444" borderColor="#b91c1c" glyphColor="#ffffff" />
          </AdvancedMarker>
        )}
      </Map>
    </APIProvider>
  );
}
