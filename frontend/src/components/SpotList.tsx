import { useState } from 'react';
import type { PhotoSpot } from '../types';

interface Props {
  spots: PhotoSpot[];
  selectedSpot: PhotoSpot | null;
  onSelectSpot: (spot: PhotoSpot, trigger?: HTMLElement | null) => void;
  hoveredSpotId: number | null;
  onHoverSpot: (spotId: number | null) => void;
}

export default function SpotList({ spots, selectedSpot, onSelectSpot, hoveredSpotId, onHoverSpot }: Props) {
  const [failedImages, setFailedImages] = useState<Set<number>>(() => new Set());

  if (spots.length === 0) {
    return <div className="journal-state"><span className="journal-kicker">A QUIET PAGE</span><p>No photo spots available yet.</p></div>;
  }

  return (
    <section className="journal-feed">
      <div className="journal-feed-heading">
        <div><span className="journal-kicker">FIELD NOTES · COMMUNITY COLLECTION</span><h2>Photo Spots</h2></div>
        <span className="journal-count">{spots.length} {spots.length === 1 ? 'entry' : 'entries'}</span>
      </div>
      <div className="journal-grid">
      {spots.map((spot, index) => {
        const isSelected = selectedSpot?.id === spot.id;
        const isHovered = hoveredSpotId === spot.id;
        const imageUrl = spot.photo_url || `https://picsum.photos/seed/${spot.id}/600/400`;

        return (
          <div
            key={spot.id}
            data-spot-card={spot.id}
            onClick={(e) => onSelectSpot(spot, e.currentTarget)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectSpot(spot, e.currentTarget);
              }
            }}
            onMouseEnter={() => onHoverSpot(spot.id)}
            onMouseLeave={() => onHoverSpot(null)}
            onFocus={() => onHoverSpot(spot.id)}
            onBlur={() => onHoverSpot(null)}
            tabIndex={0}
            role="button"
            aria-label={`View entry ${String(index + 1).padStart(2, '0')}: ${spot.title}`}
            aria-pressed={isSelected}
            className={`journal-card ${isSelected ? 'journal-card-selected' : ''} ${isHovered ? 'journal-card-hovered' : ''}`}
          >
            {failedImages.has(spot.id) ? <div className="journal-image-fallback" role="img" aria-label={`Photo unavailable for ${spot.title}`}>Photo unavailable</div> : <img
              src={imageUrl}
              alt={spot.title}
              className="journal-card-photo"
              onError={() => {
                setFailedImages((previous) => new Set(previous).add(spot.id));
              }}
            />}
            <div className="journal-card-copy">
              <span className="journal-entry-number">ENTRY {String(index + 1).padStart(2, '0')}</span>
              <h3>{spot.title}</h3>
            </div>
          </div>
        );
      })}
      </div>
    </section>
  );
}
