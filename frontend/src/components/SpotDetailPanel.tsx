import { useEffect, useRef, useState } from 'react';
import type { SyntheticEvent } from 'react';
import type { PhotoSpot } from '../types';
import { copyTextToClipboard } from '../utils/clipboard';
import SpotMap from './SpotMap';

interface Props {
  spot: PhotoSpot;
  spots: PhotoSpot[];
  isNewlyCreated?: boolean;
  isMapOpen: boolean;
  onToggleMap: () => void;
  onClear: () => void;
  hoveredSpotId: number | null;
  onSelectSpot: (spot: PhotoSpot) => void;
}

const COMMON_RATIOS: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [4, 5],
  [5, 4],
  [2, 3],
  [3, 2],
  [3, 4],
  [4, 3],
  [9, 16],
  [16, 9],
  [5, 7],
  [7, 5],
  [2, 1],
  [1, 2],
];

/**
 * Framing is derived from the loaded image's own natural dimensions, so it
 * reports the real shape of the photograph rather than an invented camera
 * angle, body, lens or capture time.
 */
const describeFraming = (width: number, height: number): string | null => {
  if (!width || !height) return null;
  const ratio = width / height;
  const orientation = Math.abs(ratio - 1) <= 0.015 ? 'Square' : ratio < 1 ? 'Portrait' : 'Landscape';
  const match = COMMON_RATIOS.find(([w, h]) => Math.abs(ratio - w / h) / (w / h) <= 0.02);
  const shape = match
    ? `${match[0]}:${match[1]}`
    : ratio >= 1
      ? `${ratio.toFixed(2)}:1`
      : `1:${(1 / ratio).toFixed(2)}`;
  return `${orientation} · ${shape} · uncropped`;
};

const initialOf = (username?: string): string => {
  const name = username?.trim().replace(/^@/, '');
  return name ? name.charAt(0).toUpperCase() : '?';
};

const handleOf = (username?: string): string => {
  const name = username?.trim().replace(/^@/, '');
  return name ? `@${name}` : 'Anonymous';
};

function BackIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M19 12H5" />
      <path d="m11 6-6 6 6 6" />
    </svg>
  );
}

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

function PinIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 21s6.5-5.4 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 15.6 12 21 12 21Z" />
      <circle cx="12" cy="10.5" r="2.4" />
    </svg>
  );
}

function HeartIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M20.8 5.8a5.2 5.2 0 0 0-7.4 0L12 7.2l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 22l8.8-8.8a5.2 5.2 0 0 0 0-7.4Z" />
    </svg>
  );
}

function CommentIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.4 9 9 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 1 1 16.1-3.8Z" />
    </svg>
  );
}

/**
 * Full-photo detail view for the currently selected spot. The photograph comes
 * first at its natural ratio; known metadata follows. The map only mounts when
 * the reader asks for it. Native dialog semantics provide focus containment and
 * Escape dismissal while MapPage keeps the existing scroll lock and focus
 * restoration.
 */
export default function SpotDetailPanel({
  spot,
  spots,
  isNewlyCreated = false,
  isMapOpen,
  onToggleMap,
  onClear,
  hoveredSpotId,
  onSelectSpot,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const mapRef = useRef<HTMLDivElement | null>(null);
  const copyTimeoutRef = useRef<number | undefined>(undefined);
  const [imageFailed, setImageFailed] = useState(false);
  const [framing, setFraming] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    closeRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    if (isMapOpen) mapRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isMapOpen]);

  useEffect(() => {
    return () => clearTimeout(copyTimeoutRef.current);
  }, []);

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    // Keep React in charge of unmounting so the ?spot= URL and focus return
    // follow the same path as the visible back button.
    event.preventDefault();
    onClear();
  };

  // Selection synchronously puts ?spot=<id> in the URL, so the current href is
  // the shareable deep link for this entry.
  const handleCopyLink = async () => {
    const copied = await copyTextToClipboard(window.location.href);
    setCopyState(copied ? 'copied' : 'failed');
    clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = window.setTimeout(() => setCopyState('idle'), 2000);
  };

  const username = spot.user?.username;
  const handle = handleOf(username);
  const imageUnavailable = !spot.photo_url || imageFailed;

  return (
    <dialog
      ref={dialogRef}
      className="quiet-detail"
      aria-labelledby="quiet-detail-title"
      data-testid="spot-detail-panel"
      onCancel={handleCancel}
    >
      <div className="quiet-detail-bar">
        <button
          ref={closeRef}
          type="button"
          onClick={onClear}
          data-testid="spot-detail-close"
          className="quiet-icon-button quiet-detail-back"
          aria-label="Back to feed"
        >
          <BackIcon />
          <span className="quiet-detail-back-label" aria-hidden="true">Back to feed</span>
        </button>
        <button
          type="button"
          onClick={handleCopyLink}
          className="quiet-icon-button"
          aria-label="Copy link to this spot"
        >
          <ShareIcon />
        </button>
      </div>

      <div className="quiet-detail-inner">
        <figure className="quiet-detail-figure">
          {imageUnavailable ? (
            <div
              className="quiet-photo-fallback quiet-detail-fallback"
              role="img"
              aria-label={`Photo unavailable for ${spot.title}`}
            >
              Photo unavailable
            </div>
          ) : (
            <img
              src={spot.photo_url}
              alt={`${spot.title}${username ? ` — photo by ${handle}` : ''}`}
              className="quiet-detail-photo"
              loading="eager"
              fetchPriority="high"
              decoding="async"
              onLoad={(event) =>
                setFraming(
                  describeFraming(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight),
                )
              }
              onError={() => setImageFailed(true)}
            />
          )}
        </figure>

        <div className="quiet-detail-copy">
          {isNewlyCreated && (
            <p className="quiet-detail-created" role="status">
              Spot successfully created! The link to this entry is ready to share.
            </p>
          )}
          <div>
            <h3 id="quiet-detail-title" data-testid="spot-detail-title" className="quiet-detail-title">
              {spot.title}
            </h3>
            {spot.best_time && (
              <p className="quiet-detail-sub">
                <span className="quiet-meta-label">Best light / time</span>
                {spot.best_time}
              </p>
            )}
          </div>

          <div className="quiet-detail-byline">
            <span className="quiet-avatar" aria-hidden="true">{initialOf(username)}</span>
            <span>{handle}</span>
          </div>

          {spot.composition_tips && (
            <section className="quiet-detail-note" aria-label="Photographer notes">
              <h4>Field note</h4>
              <p data-testid="spot-detail-tips">{spot.composition_tips}</p>
            </section>
          )}

          <div className="quiet-detail-facts">
            {framing && (
              <p className="quiet-detail-framing">
                <span className="quiet-meta-label">Framing</span>
                {framing}
              </p>
            )}
            <p className="quiet-detail-location" data-testid="spot-detail-coordinates">
              <span className="quiet-meta-label">Location</span>
              <a
                href={`https://www.google.com/maps?q=${spot.lat},${spot.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={`coords-spot-${spot.id}`}
                className="quiet-detail-coordinates"
                title="Open in Google Maps"
              >
                {spot.lat.toFixed(5)}, {spot.lng.toFixed(5)}
              </a>
            </p>
          </div>

          <div className="quiet-detail-social" aria-label="Social actions">
            <button type="button" className="quiet-action" disabled aria-disabled="true" data-testid="social-like" title="Likes arrive with the C2 social layer">
              <HeartIcon /> Like <span className="quiet-c2-label">C2</span>
            </button>
            <button type="button" className="quiet-action" disabled aria-disabled="true" data-testid="social-comment" title="Comments arrive with the C2 social layer">
              <CommentIcon /> Comment <span className="quiet-c2-label">C2</span>
            </button>
          </div>

          <div className="quiet-detail-actions">
            <button
              type="button"
              data-testid="spot-detail-map"
              aria-expanded={isMapOpen}
              aria-controls={isMapOpen ? 'quiet-detail-map' : undefined}
              onClick={onToggleMap}
              className="quiet-action"
            >
              <PinIcon />
              {isMapOpen ? 'Hide map' : 'View location / map'}
            </button>
            <button
              type="button"
              data-testid={`share-spot-${spot.id}`}
              onClick={handleCopyLink}
              className="quiet-action"
            >
              <ShareIcon />
              {copyState === 'copied' ? 'Link copied' : copyState === 'failed' ? 'Copy failed' : 'Share'}
            </button>
            <span className="quiet-action-status" role="status" aria-live="polite">
              {copyState === 'copied' ? 'Link copied' : copyState === 'failed' ? 'Copy failed' : ''}
            </span>
          </div>

          {isMapOpen && (
            <div ref={mapRef} id="quiet-detail-map" className="journal-detail-map quiet-detail-map">
              <p className="journal-map-unavailable">
                The map service may be unavailable; journal entries remain accessible.
              </p>
              <div className="journal-map-canvas">
                <SpotMap
                  spots={spots}
                  selectedSpot={spot}
                  hoveredSpotId={hoveredSpotId}
                  onSelectSpot={onSelectSpot}
                  initialCenter={{ lat: spot.lat, lng: spot.lng }}
                  initialZoom={15}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
