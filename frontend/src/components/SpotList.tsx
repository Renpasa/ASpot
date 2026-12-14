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

export default function SpotList({ spots, selectedSpot, onSelectSpot, hoveredSpotId, onHoverSpot }: Props) {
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
    return <div className="p-8 text-center text-gray-500">No photo spots available yet.</div>;
  }

  return (
    <div className="p-4">
      <h2 className="text-2xl font-bold mb-4 text-gray-800 break-inside-avoid">Photo Spots</h2>
      {/* Column width, not viewport breakpoints: the sidebar is ~1/3 of the
          viewport, so xl:columns-3 produced ~138px cards at 1440x900. */}
      <div className="columns-[190px] gap-4">
      {spots.map(spot => {
        const isSelected = selectedSpot?.id === spot.id;
        const isHovered = hoveredSpotId === spot.id;
        const imageUrl = spot.photo_url || `https://picsum.photos/seed/${spot.id}/600/400`;

        return (
          <button
            key={spot.id}
            type="button"
            aria-label={spot.title}
            onClick={() => onSelectSpot(spot)}
              if (e.target !== e.currentTarget) return;
            onMouseEnter={() => onHoverSpot(spot.id)}
            onMouseLeave={() => onHoverSpot(null)}
            onFocus={() => onHoverSpot(spot.id)}
            onBlur={() => onHoverSpot(null)}
            className={`bg-white rounded-lg shadow-md overflow-hidden cursor-pointer transition-all duration-200 border-2 break-inside-avoid block w-full mb-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${
              isSelected
                ? 'border-blue-500 ring-2 ring-blue-200 transform scale-[1.02]'
                : isHovered
                  ? 'border-blue-300 shadow-lg scale-[1.01]'
                  : 'border-transparent hover:border-gray-300 hover:shadow-lg'
            }`}
          >
            <img
              src={imageUrl}
              alt=""
              className="block w-full h-auto"
              onError={(e) => {
                (e.target as HTMLImageElement).src = `https://picsum.photos/seed/${spot.id}/600/400`;
              }}
            />
          </button>
        );
      })}
      </div>
    </div>
  );
}
