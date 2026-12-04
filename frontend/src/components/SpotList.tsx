import { useEffect, useRef, useState } from 'react';
import type { PhotoSpot } from '../types';
import { copyTextToClipboard } from '../utils/clipboard';

interface Props {
  spots: PhotoSpot[];
  selectedSpot: PhotoSpot | null;
  onSelectSpot: (spot: PhotoSpot) => void;
  hoveredSpotId: number | null;
  onHoverSpot: (spotId: number | null) => void;
}

export default function SpotList({ spots, selectedSpot, onSelectSpot, hoveredSpotId, onHoverSpot }: Props) {
  const [failedImages, setFailedImages] = useState<Set<number>>(() => new Set());
  const [copyStatus, setCopyStatus] = useState<{ id: number; ok: boolean } | null>(null);
  const copyTimeoutRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => clearTimeout(copyTimeoutRef.current);
  }, []);

  const handleCopyLink = async (e: React.MouseEvent, spot: PhotoSpot) => {
    e.stopPropagation();
    // Selection pushes ?spot=<id> onto the URL synchronously, so reading
    // window.location.href right after gives the shareable deep link.
    onSelectSpot(spot);
    const ok = await copyTextToClipboard(window.location.href);
    setCopyStatus({ id: spot.id, ok });
    clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = window.setTimeout(() => setCopyStatus(null), 2000);
  };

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
            onClick={() => onSelectSpot(spot)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectSpot(spot);
              }
            }}
            onMouseEnter={() => onHoverSpot(spot.id)}
            onMouseLeave={() => onHoverSpot(null)}
            onFocus={() => onHoverSpot(spot.id)}
            onBlur={() => onHoverSpot(null)}
            tabIndex={0}
            aria-label={`Entry ${String(index + 1).padStart(2, '0')}: ${spot.title}`}
            aria-pressed={isSelected}
            className={`journal-card ${isSelected ? 'journal-card-selected' : ''} ${isHovered ? 'journal-card-hovered' : ''}`}
          >
            {failedImages.has(spot.id) ? <div className="journal-image-fallback" role="img" aria-label={`Photo unavailable for ${spot.title}`}>Photo unavailable</div> : <img
              src={imageUrl}
              alt={spot.title}
              className="w-full object-cover max-h-60"
              onError={() => {
                setFailedImages((previous) => new Set(previous).add(spot.id));
              }}
            />}
            <div className="journal-card-copy">
              <span className="journal-entry-number">ENTRY {String(index + 1).padStart(2, '0')}</span>
              <h3>{spot.title}</h3>

              <div className="mt-2 space-y-1">
                {spot.user?.username && (
                  <p className="journal-meta">
                    <span>By:</span> {spot.user.username}
                  </p>
                )}

                {spot.best_time && (
                  <p className="journal-meta">
                    <span>Best light:</span> {spot.best_time}
                  </p>
                )}
              </div>

              {spot.composition_tips && (
                <div className="journal-note">
                  <h4>Field note</h4>
                  <p>{spot.composition_tips}</p>
                </div>
              )}

              <div className="journal-card-footer">
                <a
                  href={`https://www.google.com/maps?q=${spot.lat},${spot.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  data-testid={`coords-spot-${spot.id}`}
                  className="journal-coordinates"
                  title="Open in Google Maps"
                >
                  {spot.lat.toFixed(4)}, {spot.lng.toFixed(4)}
                </a>
                <button
                  type="button"
                  data-testid={`share-spot-${spot.id}`}
                  onClick={(e) => handleCopyLink(e, spot)}
                  className="journal-share"
                >
                  {copyStatus?.id === spot.id ? (copyStatus.ok ? 'Link copied!' : 'Copy failed') : 'Copy link'}
                </button>
              </div>
            </div>
          </div>
        );
      })}
      </div>
    </section>
  );
}
