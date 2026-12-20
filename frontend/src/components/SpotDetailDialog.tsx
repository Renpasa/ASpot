import { useCallback, useEffect, useRef, useState } from 'react';
import type { PhotoSpot } from '../types';
import SpotSocialPanel from './SpotSocialPanel';
import { copyTextToClipboard } from '../utils/clipboard';

interface Props {
  spot: PhotoSpot | null;
  spots?: PhotoSpot[];
  onClose: () => void;
  onRequestAuth: () => void;
  onNavigateSpot?: (spot: PhotoSpot) => void;
  onShowOnMap?: (spot: PhotoSpot) => void;
}

export default function SpotDetailDialog({ spot, spots = [], onClose, onRequestAuth, onNavigateSpot, onShowOnMap }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [shareStatus, setShareStatus] = useState<{ spotId: number; copied: boolean } | null>(null);
  // Chrome visibility is scoped to the open photo, so a newly opened photo
  // always starts with its controls visible without an effect reset.
  const [chromeState, setChromeState] = useState<{ spotId: number | null; hidden: boolean }>({ spotId: null, hidden: false });
  const chromeHidden = spot !== null && chromeState.spotId === spot.id ? chromeState.hidden : false;

  const handleShare = async () => {
    if (!spot) return;
    const url = new URL(window.location.href);
    url.searchParams.set('spot', String(spot.id));
    const copied = await copyTextToClipboard(url.href);
    setShareStatus({ spotId: spot.id, copied });
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (spot && !dialog.open) {
      dialog.showModal();
    } else if (!spot && dialog.open) {
      dialog.close();
    }
  }, [spot]);

  const requestAuthentication = () => {
    dialogRef.current?.close();
    onRequestAuth();
  };

  const spotIndex = spot ? spots.findIndex((item) => item.id === spot.id) : -1;
  const previousSpot = spots.length > 0 && spotIndex >= 0 ? spots[(spotIndex - 1 + spots.length) % spots.length] : null;
  const nextSpot = spots.length > 0 && spotIndex >= 0 ? spots[(spotIndex + 1) % spots.length] : null;

  const navigateTo = useCallback((target: PhotoSpot | null) => {
    if (target) onNavigateSpot?.(target);
  }, [onNavigateSpot]);

  useEffect(() => {
    if (!spot) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.key === 'ArrowLeft') navigateTo(previousSpot);
      if (event.key === 'ArrowRight') navigateTo(nextSpot);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [spot, previousSpot, nextSpot, navigateTo]);

  const handlePhotoAreaClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (!spot) return;
    // The img box fills the stage; with object-contain the visible photo is
    // letterboxed inside it, so compute the rendered content rect from the
    // natural aspect ratio instead of using the element box.
    const box = imageRef.current?.getBoundingClientRect();
    const naturalWidth = imageRef.current?.naturalWidth ?? 0;
    const naturalHeight = imageRef.current?.naturalHeight ?? 0;
    let insidePhoto = false;
    if (box && naturalWidth > 0 && naturalHeight > 0) {
      const scale = Math.min(box.width / naturalWidth, box.height / naturalHeight);
      const renderedWidth = naturalWidth * scale;
      const renderedHeight = naturalHeight * scale;
      const left = box.left + (box.width - renderedWidth) / 2;
      const top = box.top + (box.height - renderedHeight) / 2;
      insidePhoto = event.clientX >= left && event.clientX <= left + renderedWidth
        && event.clientY >= top && event.clientY <= top + renderedHeight;
    }
    if (insidePhoto) {
      setChromeState({ spotId: spot.id, hidden: !chromeHidden });
    } else {
      // Clicking the black letterbox area exits back to the feed.
      dialogRef.current?.close();
    }
  };

  if (!spot) {
    return <dialog ref={dialogRef} aria-labelledby="spot-detail-title" />;
  }

  const imageUrl = spot.photo_url || `https://picsum.photos/seed/${spot.id}/600/400`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="spot-detail-title"
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-black p-0 text-white backdrop:bg-black"
    >
      <div className="relative h-dvh w-full overflow-hidden bg-black">
        <h2 id="spot-detail-title" className="sr-only">{spot.title}</h2>
        <div className="absolute inset-0">
        <button
          type="button"
          onClick={handlePhotoAreaClick}
          aria-expanded={!chromeHidden}
          aria-label={chromeHidden ? `Show controls for ${spot.title}` : `Hide controls for ${spot.title}`}
          data-testid="spot-detail-photo-toggle"
          className="absolute inset-0 h-full w-full cursor-pointer bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/80"
        >
          <img
            ref={imageRef}
            src={imageUrl}
            alt=""
            className="pointer-events-none block h-full w-full object-cover"
            onError={(e) => {
              const image = e.currentTarget;
              if (image.dataset.fallbackAttempted === 'true') return;
              image.dataset.fallbackAttempted = 'true';
              image.src = `https://picsum.photos/seed/${spot.id}/600/400`;
            }}
          />
        </button>

        {!chromeHidden && (previousSpot || nextSpot) && (
          <div className="absolute bottom-4 left-4 z-10 flex gap-2 sm:bottom-6 sm:left-6">
            <button
              type="button"
              onClick={() => navigateTo(previousSpot)}
              disabled={!previousSpot}
              aria-label={previousSpot ? `Previous photo: ${previousSpot.title}` : 'Previous photo'}
              data-testid="spot-detail-prev"
              className="rounded-full border border-white/20 bg-black/55 px-4 py-2 text-sm font-semibold text-white backdrop-blur hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/80 disabled:opacity-40"
            >
              ← Prev
            </button>
            <button
              type="button"
              onClick={() => navigateTo(nextSpot)}
              disabled={!nextSpot}
              aria-label={nextSpot ? `Next photo: ${nextSpot.title}` : 'Next photo'}
              data-testid="spot-detail-next"
              className="rounded-full border border-white/20 bg-black/55 px-4 py-2 text-sm font-semibold text-white backdrop-blur hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/80 disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        )}
        </div>

        {!chromeHidden && (
          <section
            aria-label="Photo details"
            data-testid="spot-detail-rail"
            className="absolute right-3 top-3 w-[min(320px,calc(100%-1.5rem))] max-h-[55dvh] overflow-y-auto rounded-[18px] border border-white/10 bg-black/65 p-4 text-cream shadow-2xl backdrop-blur-xl sm:right-6 sm:top-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand">Photo spot</p>
                <h2 className="mt-1 break-words font-display text-[22px] font-semibold leading-tight text-cream">
                  {spot.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="shrink-0 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-cream hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/70"
              >
                Back to photos
              </button>
            </div>

            <dl className="mt-3 grid gap-2.5 text-sm">
              {spot.user?.username && (
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand to-[#b07f2e] text-sm font-bold text-ink-deep">
                    {spot.user.username.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <dt className="text-xs font-bold uppercase tracking-[0.14em] text-taupe">Photographer</dt>
                    <dd className="truncate font-semibold text-cream">{spot.user.username}</dd>
                  </div>
                </div>
              )}
              {spot.best_time && (
                <div className="flex items-baseline justify-between gap-4 border-t border-white/10 pt-2">
                  <dt className="shrink-0 text-xs font-bold uppercase tracking-[0.14em] text-taupe">Best time</dt>
                  <dd className="text-right text-cream/90">{spot.best_time}</dd>
                </div>
              )}
              {spot.composition_tips && (
                <div className="border-t border-white/10 pt-2">
                  <dt className="text-xs font-bold uppercase tracking-[0.14em] text-taupe">Composition tips</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-cream/85">{spot.composition_tips}</dd>
                </div>
              )}
            </dl>

            <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-taupe">Photo location</h3>
              <p className="mt-1 font-mono text-sm text-cream/85">{spot.lat.toFixed(6)}, {spot.lng.toFixed(6)}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => { onShowOnMap?.(spot); dialogRef.current?.close(); }}
                  className="rounded-full bg-brand px-3.5 py-1.5 text-[13px] font-bold text-ink-deep hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/70"
                >
                  Show on map
                </button>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-white/15 bg-transparent px-3.5 py-1.5 text-[13px] font-semibold text-cream hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/70"
                >
                  Open in Google Maps ↗
                </a>
              </div>
            </div>

            <button
              type="button"
              onClick={handleShare}
              aria-label="Share photo link"
              className="mt-4 w-full rounded-md border border-white/25 bg-white/5 px-3 py-2 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              {shareStatus?.spotId === spot.id ? (shareStatus.copied ? 'Link copied!' : 'Copy failed') : 'Share photo link'}
            </button>

            <SpotSocialPanel key={spot.id} spotId={spot.id} onRequestAuth={requestAuthentication} />
          </section>
        )}
      </div>
    </dialog>
  );
}
