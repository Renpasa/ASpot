import { useEffect, useRef, useState } from 'react';
import type { PhotoSpot } from '../types';
import { copyTextToClipboard } from '../utils/clipboard';
import SpotMap from './SpotMap';

interface Props {
  spot: PhotoSpot;
  spots: PhotoSpot[];
  isMapOpen: boolean;
  onToggleMap: () => void;
  onClear: () => void;
  hoveredSpotId: number | null;
  onSelectSpot: (spot: PhotoSpot) => void;
}

/**
 * Full-photo detail view for the currently selected spot. The photo is shown
 * complete before any metadata; the map only mounts when the reader asks for it.
 */
export default function SpotDetailPanel({
  spot,
  spots,
  isMapOpen,
  onToggleMap,
  onClear,
  hoveredSpotId,
  onSelectSpot,
}: Props) {
  const fallbackUrl = `https://picsum.photos/seed/${spot.id}/1200/800`;
  const [imageSrc, setImageSrc] = useState(spot.photo_url || fallbackUrl);
  const [imageFailed, setImageFailed] = useState(false);
  // One fallback attempt only: retrying a failing fallback would loop forever.
  const fallbackAttempted = useRef(false);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const mapRef = useRef<HTMLDivElement | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyTimeoutRef = useRef<number | undefined>(undefined);

  const entryIndex = spots.findIndex((item) => item.id === spot.id);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    if (isMapOpen) mapRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isMapOpen]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClear();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClear]);

  useEffect(() => {
    return () => clearTimeout(copyTimeoutRef.current);
  }, []);

  // Selection synchronously puts ?spot=<id> in the URL, so the current href is
  // the shareable deep link for this entry.
  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(window.location.href);
    setCopyState(ok ? 'copied' : 'failed');
    clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = window.setTimeout(() => setCopyState('idle'), 2000);
  };

  return (
    <section
      data-testid="spot-detail-panel"
      role="dialog"
      aria-label={`Selected spot: ${spot.title}`}
      className="journal-detail"
    >
      <button
        ref={closeRef}
        type="button"
        onClick={onClear}
        data-testid="spot-detail-close"
        className="journal-close journal-detail-close"
      >
        Close
      </button>

      {imageFailed ? <div className="journal-detail-fallback" role="img" aria-label={`Photo unavailable for ${spot.title}`}>Photo unavailable</div> : <img
        src={imageSrc}
        alt={spot.title}
        className="journal-detail-photo"
        onError={() => {
          if (!fallbackAttempted.current && imageSrc !== fallbackUrl) {
            fallbackAttempted.current = true;
            setImageSrc(fallbackUrl);
          } else {
            setImageFailed(true);
          }
        }}
      />}

      <div className="journal-detail-copy">
        <span className="journal-kicker">
          {entryIndex >= 0 ? `ENTRY ${String(entryIndex + 1).padStart(2, '0')}` : 'FIELD NOTE'}
        </span>
        <h3 data-testid="spot-detail-title" className="journal-detail-title">
          {spot.title}
        </h3>

        {spot.user?.username && (
          <p className="journal-detail-meta">
            <span>By</span> {spot.user.username}
          </p>
        )}
        {spot.best_time && (
          <p className="journal-detail-meta">
            <span>Best time</span> {spot.best_time}
          </p>
        )}

        <div className="journal-detail-location">
          <span className="journal-detail-meta"><span>Location</span></span>
          <p data-testid="spot-detail-coordinates" className="journal-detail-coordinates">
            <a
              href={`https://www.google.com/maps?q=${spot.lat},${spot.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`coords-spot-${spot.id}`}
              className="journal-coordinates"
              title="Open in Google Maps"
            >
              {spot.lat.toFixed(5)}, {spot.lng.toFixed(5)}
            </a>
          </p>
        </div>

        {spot.composition_tips && (
          <div className="journal-detail-note">
            <h4>Composition tips</h4>
            <p data-testid="spot-detail-tips">{spot.composition_tips}</p>
          </div>
        )}

        <div className="journal-detail-actions">
          <button
            type="button"
            data-testid="spot-detail-map"
            aria-expanded={isMapOpen}
            onClick={onToggleMap}
            className="journal-button journal-button-secondary"
          >
            {isMapOpen ? 'Hide map' : 'View map'}
          </button>
          <button
            type="button"
            data-testid={`share-spot-${spot.id}`}
            onClick={handleCopyLink}
            className="journal-share"
          >
            {copyState === 'copied' ? 'Link copied!' : copyState === 'failed' ? 'Copy failed' : 'Copy link'}
          </button>
        </div>

        {isMapOpen && (
          <div ref={mapRef} className="journal-detail-map">
            <span className="journal-map-stamp" aria-hidden="true">FIELD<br />MAP</span>
            <p className="journal-map-unavailable">The map service may be unavailable; journal entries remain accessible.</p>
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
    </section>
  );
}
