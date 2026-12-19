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
      <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-black lg:flex-row">
        <h2 id="spot-detail-title" className="sr-only">{spot.title}</h2>
        <div className="relative min-h-0 flex-1">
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
            className="pointer-events-none block h-full w-full object-contain"
            onError={(e) => {
              const image = e.currentTarget;
              if (image.dataset.fallbackAttempted === 'true') return;
              image.dataset.fallbackAttempted = 'true';
              image.src = `https://picsum.photos/seed/${spot.id}/600/400`;
            }}
          />
        </button>

        {!chromeHidden && (previousSpot || nextSpot) && (
          <>
            <button
              type="button"
              onClick={() => navigateTo(previousSpot)}
              disabled={!previousSpot}
              aria-label={previousSpot ? `Previous photo: ${previousSpot.title}` : 'Previous photo'}
              data-testid="spot-detail-prev"
              className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full border border-white/25 bg-black/55 px-3 py-2 text-sm font-semibold text-white backdrop-blur hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:opacity-40"
            >
              ← Prev
            </button>
            <button
              type="button"
              onClick={() => navigateTo(nextSpot)}
              disabled={!nextSpot}
              aria-label={nextSpot ? `Next photo: ${nextSpot.title}` : 'Next photo'}
              data-testid="spot-detail-next"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full border border-white/25 bg-black/55 px-3 py-2 text-sm font-semibold text-white backdrop-blur hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:opacity-40"
            >
              Next →
            </button>
          </>
        )}
        </div>

        {!chromeHidden && (
          <section
            aria-label="Photo details"
            data-testid="spot-detail-rail"
            className="absolute inset-x-3 top-3 max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl border border-white/10 bg-[#11161f]/90 p-5 text-[#e8edf7] shadow-2xl backdrop-blur-xl lg:relative lg:inset-x-auto lg:top-auto lg:h-full lg:max-h-none lg:w-[380px] lg:shrink-0 lg:rounded-none lg:border-y-0 lg:border-l lg:border-white/10 lg:bg-[#11161f] lg:shadow-none"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-moon">Photo spot</p>
                <h2 className="mt-1 break-words font-display text-[26px] font-semibold leading-snug text-[#e8edf7]">
                  {spot.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="shrink-0 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-[#e8edf7] hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moon/70"
              >
                Back to photos
              </button>
            </div>

            <dl className="mt-4 grid gap-3 text-sm">
              {spot.user?.username && (
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#3b6fd9] to-moon text-sm font-bold text-white">
                    {spot.user.username.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <dt className="text-xs font-bold uppercase tracking-[0.14em] text-[#93a1b8]">Photographer</dt>
                    <dd className="truncate font-semibold text-[#e8edf7]">{spot.user.username}</dd>
                  </div>
                </div>
              )}
              {spot.best_time && (
                <div className="flex items-baseline justify-between gap-4 border-t border-white/10 pt-3">
                  <dt className="shrink-0 text-xs font-bold uppercase tracking-[0.14em] text-[#93a1b8]">Best time</dt>
                  <dd className="text-right text-[#e8edf7]/90">{spot.best_time}</dd>
                </div>
              )}
              {spot.composition_tips && (
                <div className="border-t border-white/10 pt-3">
                  <dt className="text-xs font-bold uppercase tracking-[0.14em] text-[#93a1b8]">Composition tips</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-[#e8edf7]/85">{spot.composition_tips}</dd>
                </div>
              )}
            </dl>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => navigateTo(previousSpot)}
                disabled={!previousSpot}
                className="flex-1 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-sm font-semibold text-[#e8edf7] hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moon/70 disabled:opacity-40"
              >
                ← Previous photo
              </button>
              <button
                type="button"
                onClick={() => navigateTo(nextSpot)}
                disabled={!nextSpot}
                className="flex-1 rounded-full border border-white/15 bg-white/5 px-3 py-2 text-sm font-semibold text-[#e8edf7] hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moon/70 disabled:opacity-40"
              >
                Next photo →
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#93a1b8]">Photo location</h3>
              <p className="mt-1 font-mono text-sm text-[#e8edf7]/85">{spot.lat.toFixed(6)}, {spot.lng.toFixed(6)}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => { onShowOnMap?.(spot); dialogRef.current?.close(); }}
                  className="rounded-full bg-moon px-4 py-2 text-sm font-bold text-[#0b1220] hover:bg-[#9fd4ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moon/70"
                >
                  Show on map
                </button>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-white/15 bg-transparent px-4 py-2 text-sm font-semibold text-[#e8edf7] hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-moon/70"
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
