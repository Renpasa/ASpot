import { useEffect, useRef } from 'react';
import type { PhotoSpot } from '../types';

interface Props {
  spots: PhotoSpot[];
  selectedSpot: PhotoSpot | null;
  onSelectSpot: (spot: PhotoSpot) => void;
  hoveredSpotId: number | null;
  onHoverSpot: (spotId: number | null) => void;
  markerScrollRequest: { spotId: number } | null;
}

export default function SpotList({ spots, selectedSpot, onSelectSpot, hoveredSpotId, onHoverSpot, markerScrollRequest }: Props) {
  const cardRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!markerScrollRequest) return;
    cardRefs.current[markerScrollRequest.spotId]?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  }, [markerScrollRequest]);
  if (spots.length === 0) {
    return <div className="bg-[#0e1013] p-8 text-center text-white/60">No photo spots available yet.</div>;
  }

  return (
    <div className="bg-[#0e1013]">
      {/* Photo-only feed: edge-to-edge photos at natural ratio, separated only
          by fixed 8px deep-ink seams (the dark page background shows through). */}
      <div className="columns-[190px] gap-[8px]" data-testid="photo-feed">
      {spots.map(spot => {
        const isSelected = selectedSpot?.id === spot.id;
        const isHovered = hoveredSpotId === spot.id;
        const imageUrl = spot.photo_url || `https://picsum.photos/seed/${spot.id}/600/400`;

        return (
          <button
            key={spot.id}
            type="button"
            aria-label={spot.title}
            ref={el => { cardRefs.current[spot.id] = el; }}
            onClick={() => onSelectSpot(spot)}
            onMouseEnter={() => onHoverSpot(spot.id)}
            onMouseLeave={() => onHoverSpot(null)}
            onFocus={() => onHoverSpot(spot.id)}
            onBlur={() => onHoverSpot(null)}
            className={`mb-[8px] block w-full break-inside-avoid cursor-pointer bg-transparent p-0 text-left transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80 ${
              isSelected ? 'ring-2 ring-inset ring-white/80' : isHovered ? 'opacity-90' : 'opacity-100 hover:opacity-90'
            }`}
          >
            <img
              src={imageUrl}
              alt=""
              className="block w-full h-auto"
              onError={(e) => {
                const image = e.currentTarget;
                if (image.dataset.fallbackAttempted === 'true') return;
                image.dataset.fallbackAttempted = 'true';
                image.src = `https://picsum.photos/seed/${spot.id}/600/400`;
              }}
            />
          </button>
        );
      })}
      </div>
    </div>
  );
}
