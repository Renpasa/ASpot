import type { AreaAnchor } from '../discovery/ordering';
import { formatDistanceKm, isSparseNearby } from '../discovery/ordering';
import type { DiscoveryMode, NearbyLocationState } from '../types';

interface DiscoveryBarProps {
  mode: DiscoveryMode;
  onModeChange: (mode: DiscoveryMode) => void;
  nearbyState: NearbyLocationState;
  nearestKm: number | null;
  anchors: AreaAnchor[];
  selectedAreaKey: string | null;
  onUseLocation: () => void;
  onSelectArea: (key: string) => void;
  onClearLocation: () => void;
  onRefresh: () => void;
  isFallback: boolean;
  fixtureCount: number;
}

export default function DiscoveryBar({
  mode,
  onModeChange,
  nearbyState,
  nearestKm,
  anchors,
  selectedAreaKey,
  onUseLocation,
  onSelectArea,
  onClearLocation,
  onRefresh,
  isFallback,
  fixtureCount,
}: DiscoveryBarProps) {
  const hasAnchor = nearbyState === 'located' || nearbyState === 'manual';
  const sparse = isSparseNearby(nearestKm);
  const selectedAnchor = anchors.find((anchor) => anchor.key === selectedAreaKey);

  let status = '';
  if (mode === 'inspiration') {
    status = `Inspiration — shuffled across ${anchors.length} known ${
      anchors.length === 1 ? 'area' : 'areas'
    } with this session's seed.`;
  } else if (hasAnchor) {
    const origin = selectedAnchor
      ? `from ${selectedAnchor.label}`
      : 'from your rounded location';
    status = `Nearby — nearest first ${origin}. ${
      nearestKm === null ? 'No located photos yet.' : `Nearest is ${formatDistanceKm(nearestKm)}.`
    } Coordinates stay in this tab and are never sent to the server.`;
  } else if (nearbyState === 'locating') {
    status = 'Nearby — waiting for your location choice…';
  } else if (nearbyState === 'denied') {
    status = 'Location permission was denied. Showing the labelled Inspiration fallback.';
  } else if (nearbyState === 'unavailable') {
    status = 'Location is unavailable here. Showing the labelled Inspiration fallback.';
  } else {
    status = 'Nearby is the default intent. Share your location only when you choose; until then this is the Inspiration fallback.';
  }

  return (
    <section className="quiet-discovery" aria-label="Discovery mode">
      <div className="quiet-discovery-top">
        <div className="quiet-discovery-modes" role="group" aria-label="Discovery approach">
          <button
            type="button"
            className="quiet-discovery-mode"
            aria-pressed={mode === 'nearby'}
            onClick={() => onModeChange('nearby')}
          >
            Nearby
          </button>
          <button
            type="button"
            className="quiet-discovery-mode"
            aria-pressed={mode === 'inspiration'}
            onClick={() => onModeChange('inspiration')}
          >
            Inspiration
          </button>
        </div>
        <p className="quiet-discovery-status" role="status">
          {status}
          {isFallback && mode === 'nearby' ? ' Showing Inspiration photos.' : ''}
          {sparse ? ' Sparse nearby — farther photos are shown honestly.' : ''}
        </p>
      </div>

      <div className="quiet-discovery-actions">
        {mode === 'nearby' && (
          <>
            <button
              type="button"
              className="quiet-action quiet-discovery-locate"
              onClick={onUseLocation}
              disabled={nearbyState === 'locating'}
            >
              {nearbyState === 'locating'
                ? 'Locating…'
                : hasAnchor && nearbyState === 'located'
                  ? 'Update my location'
                  : 'Use my location'}
            </button>
            <label className="quiet-discovery-area">
              <span>Known area</span>
              <select
                value={selectedAreaKey ?? ''}
                onChange={(event) => {
                  if (event.target.value) onSelectArea(event.target.value);
                }}
              >
                <option value="">Choose an area from the photos</option>
                {anchors.map((anchor) => (
                  <option key={anchor.key} value={anchor.key}>
                    {anchor.label}
                  </option>
                ))}
              </select>
            </label>
            {hasAnchor && (
              <button type="button" className="quiet-action quiet-action-quiet" onClick={onClearLocation}>
                Clear location
              </button>
            )}
          </>
        )}
        {mode === 'inspiration' && (
          <button type="button" className="quiet-action quiet-action-quiet" onClick={onRefresh}>
            Refresh order
          </button>
        )}
        {mode === 'nearby' && isFallback && (
          <button type="button" className="quiet-action quiet-action-quiet" onClick={onRefresh}>
            Refresh fallback order
          </button>
        )}
      </div>

      {fixtureCount > 0 && (
        <p className="quiet-demo-note">
          Demo dataset — {fixtureCount} synthetic fixture{' '}
          {fixtureCount === 1 ? 'post' : 'posts'} plus rights-verified photos; attribution appears
          in each photo's detail.
        </p>
      )}
    </section>
  );
}
