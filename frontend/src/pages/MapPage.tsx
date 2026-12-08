import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import type { MapMouseEvent } from '@vis.gl/react-google-maps';
import SpotList from '../components/SpotList';
import SpotDetailPanel from '../components/SpotDetailPanel';
import SpotMap from '../components/SpotMap';
import DiscoveryBar from '../components/DiscoveryBar';
import { copyTextToClipboard } from '../utils/clipboard';
import Header from '../components/Header';
import AuthModal from '../components/AuthModal';
import CreateSpotForm from '../components/CreateSpotForm';
import type { PublishSubmission } from '../components/CreateSpotForm';
import type { DiscoveryMode, NearbyLocationState, PhotoSpot } from '../types';
import { fetchSpots, createSpot, createSpotFromUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  buildAreaAnchors,
  createSeed,
  haversineKm,
  orderInspiration,
  orderNearby,
  roundViewerCoords,
  type AreaAnchor,
  type GeoPoint,
} from '../discovery/ordering';

const SPOT_QUERY_PARAM = 'spot';

const readSpotParam = (): { present: boolean; id: number | null } => {
  const raw = new URLSearchParams(window.location.search).get(SPOT_QUERY_PARAM);
  if (raw === null) return { present: false, id: null };
  const id = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  return { present: true, id: Number.isSafeInteger(id) && id > 0 ? id : null };
};

const writeSpotParam = (id: number | null, mode: 'push' | 'replace') => {
  const url = new URL(window.location.href);
  if (id === null) url.searchParams.delete(SPOT_QUERY_PARAM);
  else url.searchParams.set(SPOT_QUERY_PARAM, String(id));
  if (url.href === window.location.href) return;
  if (mode === 'push') window.history.pushState(null, '', url.href);
  else window.history.replaceState(null, '', url.href);
};

export default function MapPage() {
  const [spots, setSpots] = useState<PhotoSpot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSpot, setSelectedSpot] = useState<PhotoSpot | null>(null);
  const [hoveredSpotId, setHoveredSpotId] = useState<number | null>(null);
  const [isDetailMapOpen, setIsDetailMapOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isCreatingMode, setIsCreatingMode] = useState(false);
  const [newSpotLocation, setNewSpotLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [pendingAction, setPendingAction] = useState<'create' | null>(null);
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);
  const { user } = useAuth();
  const detailTriggerRef = useRef<HTMLElement | null>(null);
  const selectedSpotRef = useRef<PhotoSpot | null>(null);

  // Discovery session state. Viewer coordinates live only in this component
  // state: no localStorage, no request payload and no console output.
  const [mode, setMode] = useState<DiscoveryMode>('nearby');
  const [seed, setSeed] = useState<number>(() => createSeed());
  const [viewer, setViewer] = useState<GeoPoint | null>(null);
  const [manualAnchor, setManualAnchor] = useState<AreaAnchor | null>(null);
  const [nearbyState, setNearbyState] = useState<NearbyLocationState>('idle');

  const anchors = useMemo(() => buildAreaAnchors(spots), [spots]);
  const fixtureCount = useMemo(() => spots.filter((spot) => spot.is_fixture).length, [spots]);
  const anchor = viewer ?? manualAnchor;

  const rankedNearby = useMemo(
    () => (mode === 'nearby' && anchor ? orderNearby(spots, anchor) : []),
    [mode, anchor, spots],
  );
  const nearestKm = rankedNearby[0]?.distanceKm ?? null;
  const isFallback = mode === 'nearby' && !anchor;
  const displayedSpots = useMemo(() => {
    if (mode === 'nearby' && anchor) return rankedNearby.map((entry) => entry.spot);
    return orderInspiration(spots, seed);
  }, [mode, anchor, rankedNearby, spots, seed]);
  const selectedNearbyDistanceKm =
    mode === 'nearby' &&
    anchor &&
    selectedSpot &&
    typeof selectedSpot.lat === 'number' &&
    typeof selectedSpot.lng === 'number'
      ? haversineKm(anchor, { lat: selectedSpot.lat, lng: selectedSpot.lng })
      : null;

  const selectSpot = useCallback((spot: PhotoSpot | null) => {
    selectedSpotRef.current = spot;
    setSelectedSpot(spot);
    if (spot) setDeepLinkNotice(null);
    const current = readSpotParam();
    if (!spot) {
      if (current.present) writeSpotParam(null, 'replace');
      return;
    }
    writeSpotParam(spot.id, current.id === spot.id ? 'replace' : 'push');
  }, []);

  const selectSpotFromCard = useCallback(
    (spot: PhotoSpot, trigger?: HTMLElement | null) => {
      detailTriggerRef.current = trigger ?? null;
      selectSpot(spot);
    },
    [selectSpot],
  );

  const selectSpotFromMap = useCallback(
    (spot: PhotoSpot) => {
      detailTriggerRef.current = null;
      selectSpot(spot);
    },
    [selectSpot],
  );

  const closeDetail = useCallback(() => {
    const closingId = selectedSpot?.id ?? null;
    const trigger = detailTriggerRef.current;
    detailTriggerRef.current = null;
    selectSpot(null);
    requestAnimationFrame(() => {
      if (trigger?.isConnected) {
        trigger.focus({ preventScroll: true });
        return;
      }
      if (closingId !== null) {
        document.querySelector<HTMLElement>(`[data-spot-card="${closingId}"]`)?.focus({ preventScroll: true });
      }
    });
  }, [selectedSpot, selectSpot]);

  useEffect(() => {
    if (user && pendingAction === 'create') {
      setIsCreatingMode(true);
      selectSpot(null);
      setNewSpotLocation(null);
      setPendingAction(null);
    }
  }, [user, pendingAction, selectSpot]);
  useEffect(() => {
    if (!user && isCreatingMode) {
      setIsCreatingMode(false);
      setNewSpotLocation(null);
    }
  }, [user, isCreatingMode]);
  useEffect(() => {
    if (!isAuthModalOpen && !user && pendingAction) setPendingAction(null);
  }, [isAuthModalOpen, user, pendingAction]);

  const spotsRef = useRef<PhotoSpot[]>([]);
  const spotsLoadedRef = useRef(false);
  const loadSpots = useCallback(async () => {
    try {
      setLoading(true);
      spotsLoadedRef.current = false;
      const data = await fetchSpots();
      spotsRef.current = data;
      spotsLoadedRef.current = true;
      setSpots(data);
      setError(null);
    } catch (err) {
      console.error('Failed to load spots:', err);
      spotsLoadedRef.current = false;
      setError('Failed to load spots. Please try again later.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    loadSpots();
  }, [loadSpots]);

  useEffect(() => {
    if (loading || error) return;
    const { present, id } = readSpotParam();
    if (!present) return;
    const match = id === null ? undefined : spots.find((spot) => spot.id === id);
    if (match) {
      selectedSpotRef.current = match;
      setSelectedSpot(match);
    } else {
      selectedSpotRef.current = null;
      setSelectedSpot(null);
      setDeepLinkNotice('That photo is no longer available. It may have been deleted.');
      writeSpotParam(null, 'replace');
    }
  }, [loading, error, spots]);

  useEffect(() => {
    const handlePopState = () => {
      const trigger = detailTriggerRef.current;
      const closingId = selectedSpotRef.current?.id ?? null;
      detailTriggerRef.current = null;
      const { present, id } = readSpotParam();
      const restoreFocus = () =>
        requestAnimationFrame(() => {
          if (trigger?.isConnected) {
            trigger.focus({ preventScroll: true });
            return;
          }
          if (closingId !== null) {
            document.querySelector<HTMLElement>(`[data-spot-card="${closingId}"]`)?.focus({ preventScroll: true });
          }
        });
      if (!present) {
        selectedSpotRef.current = null;
        setSelectedSpot(null);
        restoreFocus();
        return;
      }
      if (id === null) {
        selectedSpotRef.current = null;
        setSelectedSpot(null);
        writeSpotParam(null, 'replace');
        restoreFocus();
        return;
      }
      if (!spotsLoadedRef.current) return;
      const match = spotsRef.current.find((spot) => spot.id === id);
      if (match) {
        selectedSpotRef.current = match;
        setSelectedSpot(match);
      } else {
        selectedSpotRef.current = null;
        setSelectedSpot(null);
        setDeepLinkNotice('That photo is no longer available. It may have been deleted.');
        writeSpotParam(null, 'replace');
        restoreFocus();
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleMapClick = useCallback(
    (event: MapMouseEvent) => {
      if (isCreatingMode && event.detail.latLng) {
        setNewSpotLocation({ lat: event.detail.latLng.lat, lng: event.detail.latLng.lng });
      } else {
        selectSpot(null);
      }
    },
    [isCreatingMode, selectSpot],
  );

  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const toastTimeoutRef = useRef<number | undefined>(undefined);
  const [createdSpot, setCreatedSpot] = useState<PhotoSpot | null>(null);
  const [createdCopyState, setCreatedCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyTimeoutRef = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(toastTimeoutRef.current);
      clearTimeout(copyTimeoutRef.current);
    },
    [],
  );

  const handleCopyCreatedSpotLink = async () => {
    if (!createdSpot) return;
    const url = new URL(window.location.href);
    url.searchParams.set(SPOT_QUERY_PARAM, String(createdSpot.id));
    const ok = await copyTextToClipboard(url.href);
    setCreatedCopyState(ok ? 'copied' : 'failed');
    clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = window.setTimeout(() => setCreatedCopyState('idle'), 2500);
  };

  const toggleCreatingMode = () => {
    if (!user) {
      setPendingAction('create');
      setIsAuthModalOpen(true);
      return;
    }
    setIsCreatingMode(!isCreatingMode);
    selectSpot(null);
    setNewSpotLocation(null);
  };

  const showToast = () => {
    setShowSuccessToast(true);
    clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = window.setTimeout(() => setShowSuccessToast(false), 4000);
  };

  const handlePublish = async (
    submission: PublishSubmission,
    onProgress?: (percent: number) => void,
  ) => {
    const newSpot =
      submission.kind === 'upload'
        ? await createSpot(submission.data, onProgress)
        : await createSpotFromUrl(submission.data);
    setSpots((previous) => [...previous, newSpot]);
    setIsCreatingMode(false);
    setNewSpotLocation(null);
    selectSpot(newSpot);
    setCreatedSpot(newSpot);
    setCreatedCopyState('idle');
    showToast();
  };

  const handleSpotUpdated = useCallback((updated: PhotoSpot) => {
    setSpots((previous) => previous.map((spot) => (spot.id === updated.id ? updated : spot)));
    selectedSpotRef.current = updated;
    setSelectedSpot(updated);
  }, []);

  const handleSpotDeleted = useCallback((deletedId: number) => {
    setSpots((previous) => previous.filter((spot) => spot.id !== deletedId));
    selectedSpotRef.current = null;
    setSelectedSpot(null);
    writeSpotParam(null, 'replace');
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('.quiet-photo-button')?.focus({ preventScroll: true });
    });
  }, []);

  const handleMarkerClick = useCallback(
    (spot: PhotoSpot) => {
      if (isCreatingMode) {
        if (typeof spot.lat === 'number' && typeof spot.lng === 'number') {
          setNewSpotLocation({ lat: spot.lat, lng: spot.lng });
        }
      } else {
        selectSpot(spot);
      }
    },
    [isCreatingMode, selectSpot],
  );

  const requestViewerLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setNearbyState('unavailable');
      return;
    }
    setNearbyState('locating');
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setViewer(
            roundViewerCoords({
              lat: position.coords.latitude,
              lng: position.coords.longitude,
            }),
          );
          setManualAnchor(null);
          setNearbyState('located');
          setMode('nearby');
        },
        (locationError) => {
          setViewer(null);
          setNearbyState(locationError.code === 1 ? 'denied' : 'unavailable');
        },
        { enableHighAccuracy: false, timeout: 10_000, maximumAge: 0 },
      );
    } catch {
      setNearbyState('unavailable');
    }
  };

  const selectManualArea = (key: string) => {
    const next = anchors.find((entry) => entry.key === key);
    if (!next) return;
    setViewer(null);
    setManualAnchor(next);
    setNearbyState('manual');
    setMode('nearby');
  };

  const clearDiscoveryLocation = () => {
    setViewer(null);
    setManualAnchor(null);
    setNearbyState('idle');
  };

  const refreshOrder = () => setSeed(createSeed());

  const isDetailOpen = selectedSpot !== null && !isCreatingMode;
  useEffect(() => {
    if (!isDetailOpen) return;
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
      window.scrollTo(scrollX, scrollY);
    };
  }, [isDetailOpen]);

  useEffect(() => {
    if (!selectedSpot) setIsDetailMapOpen(false);
  }, [selectedSpot]);

  return (
    <div className="journal-app">
      <h1 className="quiet-visually-hidden">ASpot — photo inspiration</h1>
      <style>{`@keyframes map-bounce{0%{transform:translateY(0)}100%{transform:translateY(-10px)}}`}</style>
      {showSuccessToast && (
        <div className="journal-success-toast" role="status">
          <span>Photo published.</span>
          {createdSpot && (
            <button
              type="button"
              data-testid="share-created-spot"
              onClick={handleCopyCreatedSpotLink}
              className="journal-share"
            >
              {createdCopyState === 'copied'
                ? 'Link copied!'
                : createdCopyState === 'failed'
                  ? 'Copy failed'
                  : 'Copy link'}
            </button>
          )}
        </div>
      )}
      <Header
        onLoginClick={() => setIsAuthModalOpen(true)}
        onAddSpotClick={toggleCreatingMode}
        isCreatingMode={isCreatingMode}
      />
      <main className={`journal-layout${isCreatingMode ? ' journal-layout-with-map' : ''}`}>
        <section className="journal-sidebar" aria-label="Field journal entries">
          {isCreatingMode && user ? (
            <CreateSpotForm
              initialLat={newSpotLocation?.lat}
              initialLng={newSpotLocation?.lng}
              onClearLocation={() => setNewSpotLocation(null)}
              onSubmit={handlePublish}
              onCancel={toggleCreatingMode}
            />
          ) : (
            <>
              {!isCreatingMode && (
                <DiscoveryBar
                  mode={mode}
                  onModeChange={setMode}
                  nearbyState={nearbyState}
                  nearestKm={nearestKm}
                  anchors={anchors}
                  selectedAreaKey={manualAnchor?.key ?? null}
                  onUseLocation={requestViewerLocation}
                  onSelectArea={selectManualArea}
                  onClearLocation={clearDiscoveryLocation}
                  onRefresh={refreshOrder}
                  isFallback={isFallback}
                  fixtureCount={fixtureCount}
                />
              )}
              {deepLinkNotice && (
                <div className="quiet-deep-link-notice" role="status">
                  <span>{deepLinkNotice}</span>
                  <button
                    type="button"
                    className="quiet-link-button"
                    onClick={() => setDeepLinkNotice(null)}
                  >
                    Dismiss
                  </button>
                </div>
              )}
              {loading && (
                <div className="journal-state" role="status">
                  <span className="journal-kicker">FIELD NOTES</span>
                  <p>Turning the pages…</p>
                </div>
              )}
              {error && (
                <div className="journal-state journal-error" role="alert">
                  <span className="journal-kicker">CONNECTION INTERRUPTED</span>
                  <p>{error}</p>
                  <button type="button" className="journal-button journal-button-primary" onClick={loadSpots}>
                    Try again
                  </button>
                </div>
              )}
              {!loading && !error && (
                <SpotList
                  spots={displayedSpots}
                  selectedSpot={selectedSpot}
                  onSelectSpot={selectSpotFromCard}
                  hoveredSpotId={hoveredSpotId}
                  onHoverSpot={setHoveredSpotId}
                />
              )}
            </>
          )}
        </section>
        {isCreatingMode && (
          <aside className="journal-map-frame" aria-label="Postcard map and locations">
            <span className="journal-map-stamp" aria-hidden="true">
              FIELD
              <br />
              MAP
            </span>
            <p className="journal-map-unavailable">
              The map service may be unavailable; journal entries remain accessible.
            </p>
            <div className="journal-map-canvas">
              <div className="journal-map-prompt">
                {newSpotLocation
                  ? 'Location selected. Complete the form to publish, or publish without it.'
                  : 'Click the map to attach an optional location'}
              </div>
              <SpotMap
                spots={spots}
                selectedSpot={selectedSpot}
                hoveredSpotId={hoveredSpotId}
                onSelectSpot={handleMarkerClick}
                isCreatingMode={isCreatingMode}
                newSpotLocation={newSpotLocation}
                onMapClick={handleMapClick}
              />
            </div>
          </aside>
        )}
      </main>
      {selectedSpot && !isCreatingMode && (
        <SpotDetailPanel
          key={selectedSpot.id}
          spot={selectedSpot}
          spots={spots}
          isNewlyCreated={showSuccessToast && createdSpot?.id === selectedSpot.id}
          isMapOpen={isDetailMapOpen}
          onToggleMap={() => setIsDetailMapOpen((open) => !open)}
          onClear={closeDetail}
          hoveredSpotId={hoveredSpotId}
          onSelectSpot={selectSpotFromMap}
          nearbyDistanceKm={selectedNearbyDistanceKm}
          onSpotUpdated={handleSpotUpdated}
          onSpotDeleted={handleSpotDeleted}
          onRequireAuth={() => setIsAuthModalOpen(true)}
          isAuthModalOpen={isAuthModalOpen}
          onCloseAuth={() => setIsAuthModalOpen(false)}
        />
      )}
      {!isDetailOpen && (
        <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
      )}
    </div>
  );
}
