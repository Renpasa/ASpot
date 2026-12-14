import { useEffect, useRef, useState } from 'react';
import type { PhotoSpot } from '../types';
import SpotSocialPanel from './SpotSocialPanel';
import { copyTextToClipboard } from '../utils/clipboard';

interface Props {
  spot: PhotoSpot | null;
  onClose: () => void;
  onRequestAuth: () => void;
}

export default function SpotDetailDialog({ spot, onClose, onRequestAuth }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [shareStatus, setShareStatus] = useState<{ spotId: number; copied: boolean } | null>(null);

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

  if (!spot) {
    return <dialog ref={dialogRef} aria-labelledby="spot-detail-title" />;
  }

  const imageUrl = spot.photo_url || `https://picsum.photos/seed/${spot.id}/600/400`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="spot-detail-title"
      onClose={onClose}
      className="w-[calc(100%_-_2rem)] max-w-4xl max-h-[calc(100dvh_-_2rem)] rounded-xl border-0 p-0 shadow-2xl backdrop:bg-black/60"
    >
      <div className="max-h-[calc(100dvh_-_2rem)] overflow-y-auto bg-white">
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="min-w-0">
            <p className="text-sm font-medium uppercase tracking-wide text-gray-500">Photo spot</p>
            <h2 id="spot-detail-title" className="mt-1 break-words text-2xl font-bold text-gray-900">
              {spot.title}
            </h2>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleShare}
              aria-label="Share photo link"
              className="rounded-md border border-blue-700 px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {shareStatus?.spotId === spot.id ? (shareStatus.copied ? 'Link copied!' : 'Copy failed') : 'Share photo link'}
            </button>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-md border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Back to photos
            </button>
          </div>
        </div>

        <div className="bg-black">
          <img
            src={imageUrl}
            alt={spot.title}
            className="mx-auto block max-h-[65dvh] max-w-full h-auto w-auto object-contain"
            onError={(e) => {
              const image = e.currentTarget;
              if (image.dataset.fallbackAttempted === 'true') return;
              image.dataset.fallbackAttempted = 'true';
              image.src = `https://picsum.photos/seed/${spot.id}/600/400`;
            }}
          />
        </div>

        <dl className="grid gap-4 p-4 sm:p-6">
          {spot.user?.username && (
            <div>
              <dt className="text-sm font-semibold text-gray-700">By</dt>
              <dd className="mt-1 text-gray-600">{spot.user.username}</dd>
            </div>
          )}
          {spot.best_time && (
            <div>
              <dt className="text-sm font-semibold text-gray-700">Best time</dt>
              <dd className="mt-1 text-gray-600">{spot.best_time}</dd>
            </div>
          )}
          {spot.composition_tips && (
            <div>
              <dt className="text-sm font-semibold text-gray-700">Composition tips</dt>
              <dd className="mt-1 whitespace-pre-wrap text-gray-600">{spot.composition_tips}</dd>
            </div>
          )}
        </dl>
        <SpotSocialPanel key={spot.id} spotId={spot.id} onRequestAuth={requestAuthentication} />
      </div>
    </dialog>
  );
}
