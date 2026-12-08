import { useEffect, useRef, useState } from 'react';
import type { PhotoSpot } from '../types';
import { copyTextToClipboard } from '../utils/clipboard';

interface Props {
  spots: PhotoSpot[];
  selectedSpot: PhotoSpot | null;
  onSelectSpot: (spot: PhotoSpot, trigger?: HTMLElement | null) => void;
  hoveredSpotId: number | null;
  onHoverSpot: (spotId: number | null) => void;
}

const SPOT_QUERY_PARAM = 'spot';

function ShareIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 3.5v11" />
      <path d="m7.75 7.75 4.25-4.25 4.25 4.25" />
      <path d="M6 10.5H4.75A1.75 1.75 0 0 0 3 12.25v7A1.75 1.75 0 0 0 4.75 21h14.5A1.75 1.75 0 0 0 21 19.25v-7a1.75 1.75 0 0 0-1.75-1.75H18" />
    </svg>
  );
}

const initialOf = (username?: string): string => {
  const name = username?.trim().replace(/^@/, '');
  return name ? name.charAt(0).toUpperCase() : '?';
};

const handleOf = (username?: string): string => {
  const name = username?.trim().replace(/^@/, '');
  return name ? `@${name}` : 'Anonymous';
};

export default function SpotList({ spots, selectedSpot, onSelectSpot, hoveredSpotId, onHoverSpot }: Props) {
  const [failedImages, setFailedImages] = useState<Set<number>>(() => new Set());
  const [copyState, setCopyState] = useState<{ id: number; status: 'copied' | 'failed' } | null>(null);
  const copyTimeoutRef = useRef<number | undefined>(undefined);

  useEffect(() => () => clearTimeout(copyTimeoutRef.current), []);

  const handleCopyLink = async (spot: PhotoSpot) => {
    // Selecting a spot puts ?spot=<id> in the URL; copying builds the same
    // shareable deep link without changing the current entry.
    const url = new URL(window.location.href);
    url.searchParams.set(SPOT_QUERY_PARAM, String(spot.id));
    const copied = await copyTextToClipboard(url.href);
    setCopyState({ id: spot.id, status: copied ? 'copied' : 'failed' });
    clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = window.setTimeout(() => setCopyState(null), 2000);
  };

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
      <div className="quiet-feed-heading">
        <span className="journal-kicker">COMMUNITY FIELD NOTES</span>
        <span className="quiet-feed-count">
          {spots.length} {spots.length === 1 ? 'photo' : 'photos'}
        </span>
      </div>

      <div className="quiet-feed-stream">
        {spots.map((spot, index) => {
          const username = spot.user?.username;
          const handle = handleOf(username);
          const isSelected = selectedSpot?.id === spot.id;
          const isHovered = hoveredSpotId === spot.id;
          const status = copyState?.id === spot.id ? copyState.status : null;
          const imageUnavailable = !spot.photo_url || failedImages.has(spot.id);

          return (
            <article
              key={spot.id}
              className={`quiet-post${isSelected ? ' quiet-post-selected' : ''}${isHovered ? ' quiet-post-hovered' : ''}`}
              aria-labelledby={`quiet-post-title-${spot.id}`}
            >
              <header className="quiet-post-head">
                <span className="quiet-avatar" aria-hidden="true">{initialOf(username)}</span>
                <p className="quiet-post-byline" id={`quiet-post-title-${spot.id}`}>
                  <span className="quiet-handle">{handle}</span>
                  <span className="quiet-byline-sep" aria-hidden="true"> · </span>
                  <span className="quiet-place">{spot.title}</span>
                </p>
              </header>

              <button
                type="button"
                data-spot-card={spot.id}
                className="quiet-photo-button"
                aria-haspopup="dialog"
                aria-current={isSelected ? 'true' : undefined}
                aria-label={`Open photo: ${spot.title}${username ? ` by ${handle}` : ''}`}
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
                    aria-label={`Photo unavailable for ${spot.title}`}
                  >
                    Photo unavailable
                  </div>
                ) : (
                  <img
                    src={spot.photo_url}
                    alt={`${spot.title}${username ? ` — photo by ${handle}` : ''}`}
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

              <footer className="quiet-post-actions">
                <span className="quiet-action-status" role="status" aria-live="polite">
                  {status === 'copied' ? 'Link copied' : status === 'failed' ? 'Copy failed' : ''}
                </span>
                <button
                  type="button"
                  className="quiet-icon-button"
                  aria-label={`Copy link to ${spot.title}`}
                  onClick={() => handleCopyLink(spot)}
                >
                  <ShareIcon />
                </button>
              </footer>
            </article>
          );
        })}
      </div>
    </section>
  );
}
