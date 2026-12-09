import { useState } from 'react';
import type { PhotoSpot } from '../types';
import { resolveMediaUrl } from '../api/client';

interface Props {
  spots: PhotoSpot[];
  selectedSpot: PhotoSpot | null;
  onSelectSpot: (spot: PhotoSpot, trigger?: HTMLElement | null) => void;
  hoveredSpotId: number | null;
  onHoverSpot: (spotId: number | null) => void;
}

const handleOf = (username?: string): string => {
  const name = username?.trim().replace(/^@/, '');
  return name ? `@${name}` : 'Anonymous';
};

/**
 * C1 final correction: the first surface is photographs only. No byline,
 * caption, hashtag, social count or action row competes with the image.
 * Author/caption/metadata and actions live in the detail dialog.
 */
export default function SpotList({ spots, selectedSpot, onSelectSpot, hoveredSpotId, onHoverSpot }: Props) {
  const [failedImages, setFailedImages] = useState<Set<number>>(() => new Set());

  if (spots.length === 0) {
    return (
      <div className="journal-state quiet-empty">
        <span className="journal-kicker">A QUIET PAGE</span>
        <p>No photo spots available yet.</p>
      </div>
    );
  }

  return (
    <section className="quiet-feed" aria-label="Photo spots">
      <h2 className="quiet-visually-hidden">Photo inspiration</h2>
      <div className="quiet-feed-stream">
        {spots.map((spot, index) => {
          const username = spot.user?.username;
          const handle = handleOf(username);
          const isSelected = selectedSpot?.id === spot.id;
          const isHovered = hoveredSpotId === spot.id;
          const imageUnavailable = !spot.photo_url || failedImages.has(spot.id);
          const title = spot.title?.trim() || 'Untitled photo';

          return (
            <article
              key={spot.id}
              className={`quiet-post${isSelected ? ' quiet-post-selected' : ''}${isHovered ? ' quiet-post-hovered' : ''}`}
            >
              <button
                type="button"
                data-spot-card={spot.id}
                className="quiet-photo-button"
                aria-haspopup="dialog"
                aria-current={isSelected ? 'true' : undefined}
                aria-label={`Open photo${username ? ` by ${handle}` : ''}: ${title}`}
                onClick={(event) => onSelectSpot(spot, event.currentTarget)}
                onMouseEnter={() => onHoverSpot(spot.id)}
                onMouseLeave={() => onHoverSpot(null)}
                onFocus={() => onHoverSpot(spot.id)}
                onBlur={() => onHoverSpot(null)}
              >
                {imageUnavailable ? (
                  <div
                    className="quiet-photo-fallback quiet-feed-fallback"
                    role="img"
                    aria-label={`Photo unavailable${username ? ` for ${handle}` : ''}`}
                  >
                    Photo unavailable
                  </div>
                ) : (
                  <img
                    src={resolveMediaUrl(spot.photo_url)}
                    alt={`${title}${username ? ` — photo by ${handle}` : ''}`}
                    className="quiet-photo"
                    loading={index === 0 ? 'eager' : 'lazy'}
                    fetchPriority={index === 0 ? 'high' : undefined}
                    decoding="async"
                    onError={() => {
                      setFailedImages((previous) => new Set(previous).add(spot.id));
                    }}
                  />
                )}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
