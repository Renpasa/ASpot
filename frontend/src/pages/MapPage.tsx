import { useEffect, useState, useCallback, useRef } from 'react';
import { APIProvider, Map, AdvancedMarker, Pin, useMap } from '@vis.gl/react-google-maps';
import type { MapMouseEvent } from '@vis.gl/react-google-maps';
import SpotList from '../components/SpotList';
import SpotDetailDialog from '../components/SpotDetailDialog';
import { copyTextToClipboard } from '../utils/clipboard';
import Header from '../components/Header';
import AuthModal from '../components/AuthModal';
import CreateSpotForm from '../components/CreateSpotForm';
import LocationPicker from '../components/LocationPicker';
import MarkersWithClustering from '../components/MarkersWithClustering';
import type { PhotoSpot, CreateSpotPayload } from '../types';
import { fetchSpots, createSpot } from '../api/client';
import { useAuth } from '../context/AuthContext';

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

const MapInteractivity = ({ selectedSpot }: { selectedSpot: PhotoSpot | null }) => {
  const map = useMap();

  useEffect(() => {
    if (map && selectedSpot) {
      map.panTo({ lat: selectedSpot.lat, lng: selectedSpot.lng });
      map.setZoom(15);
    }
  }, [map, selectedSpot]);

  return null;
};

export default function MapPage() {
  const [spots, setSpots] = useState<PhotoSpot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSpot, setSelectedSpot] = useState<PhotoSpot | null>(null);
  const [markerScrollRequest, setMarkerScrollRequest] = useState<{ spotId: number } | null>(null);
  // The map is the core of ASpot (where each photo was taken), so show it by
  // default on desktop-sized viewports instead of hiding it behind a toggle.
  const [isMapVisible, setIsMapVisible] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1024);
  const [focusedSpot, setFocusedSpot] = useState<PhotoSpot | null>(null);
  const [hoveredSpotId, setHoveredSpotId] = useState<number | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  // Creation state
  const [isCreatingMode, setIsCreatingMode] = useState(false);
  const [newSpotLocation, setNewSpotLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [pendingAction, setPendingAction] = useState<'create' | null>(null);

  const { user } = useAuth();

  const selectSpot = useCallback((spot: PhotoSpot | null) => {
    setSelectedSpot(spot);
    if (spot) setFocusedSpot(spot);
    const current = readSpotParam();
    if (!spot) {
      if (current.present) writeSpotParam(null, 'replace');
      return;
    }
    writeSpotParam(spot.id, current.id === spot.id ? 'replace' : 'push');
  }, []);

  useEffect(() => {
    if (user && pendingAction === 'create') {
      setIsCreatingMode(true);
      setIsMapVisible(true);
      selectSpot(null);
      setNewSpotLocation(null);
      setPendingAction(null);
    }
  }, [user, pendingAction, selectSpot]);

  useEffect(() => {
    if (!user && isCreatingMode) {
      setIsCreatingMode(false);
      setIsMapVisible(false);
      setNewSpotLocation(null);
    }
  }, [user, isCreatingMode]);

  useEffect(() => {
    // If the modal was closed, but the user is still not logged in,
    // they must have dismissed it. Clear the pending intent.
    if (!isAuthModalOpen && !user && pendingAction) {
      setPendingAction(null);
    }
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

  // Deep link: apply ?spot=<id> once the spot list is available.
  useEffect(() => {
    if (loading || error) return;
    const { present, id } = readSpotParam();
    if (!present) return;
    const match = id === null ? undefined : spots.find((spot) => spot.id === id);
    if (match) {
      setSelectedSpot(match);
    } else {
      setSelectedSpot(null);
      writeSpotParam(null, 'replace');
    }
  }, [loading, error, spots]);

  // Browser back/forward: keep the selection in sync with the URL.
  useEffect(() => {
    const handlePopState = () => {
      const { present, id } = readSpotParam();
      if (!present) {
        setSelectedSpot(null);
        return;
      }
      if (id === null) {
        setSelectedSpot(null);
        writeSpotParam(null, 'replace');
        return;
      }
      if (!spotsLoadedRef.current) {
        return;
      }
      const match = spotsRef.current.find((spot) => spot.id === id);
      if (match) {
        setSelectedSpot(match);
      } else {
        setSelectedSpot(null);
        writeSpotParam(null, 'replace');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleMapClick = useCallback((e: MapMouseEvent) => {
    if (isCreatingMode && e.detail.latLng) {
      setNewSpotLocation({
        lat: e.detail.latLng.lat,
        lng: e.detail.latLng.lng,
      });
    } else {
      setMarkerScrollRequest(null);
      selectSpot(null);
    }
  }, [isCreatingMode, selectSpot]);

  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const toastTimeoutRef = useRef<number | undefined>(undefined);
  const [createdSpot, setCreatedSpot] = useState<PhotoSpot | null>(null);
  const [createdCopyState, setCreatedCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyTimeoutRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      clearTimeout(toastTimeoutRef.current);
      clearTimeout(copyTimeoutRef.current);
    };
  }, []);

  const handleCopyCreatedSpotLink = async () => {
    if (!createdSpot) return;
    const url = new URL(window.location.href);
    url.searchParams.set(SPOT_QUERY_PARAM, String(createdSpot.id));
    const ok = await copyTextToClipboard(url.href);
    setCreatedCopyState(ok ? 'copied' : 'failed');
    clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = window.setTimeout(() => setCreatedCopyState('idle'), 2000);
  };

  const toggleCreatingMode = () => {
    if (!user) {
      setPendingAction('create');
      setIsAuthModalOpen(true);
      return;
    }
    
    const enteringCreationMode = !isCreatingMode;
    setIsCreatingMode(enteringCreationMode);
    setIsMapVisible(enteringCreationMode);
    setMarkerScrollRequest(null);
    if (enteringCreationMode) {
      // Entering creation mode
      selectSpot(null);
      setNewSpotLocation(null);
    } else {
      // Exiting creation mode
      selectSpot(null);
      setNewSpotLocation(null);
    }
  };

  const handleCreateSpotSubmit = async (data: CreateSpotPayload) => {
    const newSpot = await createSpot(data);
    await loadSpots();
    setIsCreatingMode(false);
    setIsMapVisible(false);
    setNewSpotLocation(null);
    selectSpot(newSpot);
    setCreatedSpot(newSpot);
    setCreatedCopyState('idle');
    setShowSuccessToast(true);
    clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = window.setTimeout(() => setShowSuccessToast(false), 3000);
  };

  const handleMarkerClick = useCallback((spot: PhotoSpot) => {
    if (isCreatingMode) {
      setNewSpotLocation({ lat: spot.lat, lng: spot.lng });
    } else if (focusedSpot?.id === spot.id) {
      // Second click on the already map-focused spot opens its detail.
      setMarkerScrollRequest({ spotId: spot.id });
      selectSpot(spot);
    } else {
      // First click only focuses the map on this photo's location.
      setFocusedSpot(spot);
      setIsMapVisible(true);
      setMarkerScrollRequest({ spotId: spot.id });
      selectSpot(null);
    }
  }, [isCreatingMode, selectSpot, focusedSpot]);

  const handleCardSelect = useCallback((spot: PhotoSpot) => {
    setMarkerScrollRequest(null);
    if (focusedSpot?.id === spot.id) {
      // Second click on the already map-focused card opens the full photo.
      selectSpot(spot);
    } else {
      // First click jumps the map to this photo's location only.
      setFocusedSpot(spot);
      setIsMapVisible(true);
      selectSpot(null);
    }
  }, [selectSpot, focusedSpot]);

  const handleDetailClose = useCallback(() => {
    setMarkerScrollRequest(null);
    selectSpot(null);
  }, [selectSpot]);

  const handleSocialAuthRequest = useCallback(() => {
    handleDetailClose();
    setIsAuthModalOpen(true);
  }, [handleDetailClose]);

  const handleShowOnMap = useCallback((spot: PhotoSpot) => {
    setFocusedSpot(spot);
    setIsMapVisible(true);
  }, []);

  const centerSpot = selectedSpot ?? focusedSpot;
  const hasGoogleMapKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  const mapCenter = centerSpot ?? { lat: 25.033, lng: 121.5654 };
  // Without a JS API key, the keyless Google Maps embed still shows where the
  // selected photo was taken; with a key, the interactive map above is used.
  const mapEmbedUrl = `https://maps.google.com/maps?q=${mapCenter.lat},${mapCenter.lng}&z=15&output=embed`;

  return (
    <div className="flex flex-col h-screen w-full overflow-hidden">
      <style>{`
        @keyframes map-bounce {
          0% { transform: translateY(0); }
          100% { transform: translateY(-10px); }
        }
      `}</style>
      {showSuccessToast && (
        <div className="fixed top-20 left-1/2 transform -translate-x-1/2 z-50 bg-brand text-ink-deep px-6 py-3 rounded-full shadow-lg font-bold transition-opacity flex items-center gap-3">
          <span>Spot successfully created!</span>
          {createdSpot && (
            <button
              type="button"
              data-testid="share-created-spot"
              onClick={handleCopyCreatedSpotLink}
              className="px-3 py-1 rounded-full bg-ink-deep/15 hover:bg-ink-deep/25 text-sm font-bold transition-colors whitespace-nowrap"
            >
              {createdCopyState === 'copied' ? 'Link copied!' : createdCopyState === 'failed' ? 'Copy failed' : 'Copy link'}
            </button>
          )}
        </div>
      )}
      <Header
        onLoginClick={() => setIsAuthModalOpen(true)}
        onAddSpotClick={toggleCreatingMode}
        isCreatingMode={isCreatingMode}
      />

      <div className={`relative flex flex-1 min-h-0 ${isMapVisible ? 'flex-col-reverse md:flex-row' : ''}`}>
        <main className={isCreatingMode && user ? 'pointer-events-none absolute inset-0 z-20 flex items-end justify-center p-3 md:items-center md:justify-end md:p-6' : `min-h-0 bg-ink overflow-y-auto ${isMapVisible ? 'w-full h-1/2 md:h-auto md:w-1/3 md:min-w-[300px]' : 'w-full flex-1'}`}>
          {!isCreatingMode && (
            <div className="flex justify-end bg-ink px-4 pt-4">
              <button
                type="button"
                onClick={() => setIsMapVisible(visible => !visible)}
                aria-pressed={isMapVisible}
                className="rounded-md border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                {isMapVisible ? 'Hide map' : 'Show map'}
              </button>
            </div>
          )}
          {isCreatingMode && user ? (
            <CreateSpotForm
              initialLat={newSpotLocation?.lat}
              initialLng={newSpotLocation?.lng}
              onSubmit={handleCreateSpotSubmit}
              onCancel={toggleCreatingMode}
              hideLocationPicker={isMapVisible}
              onLocationPick={(loc) => setNewSpotLocation(loc)}
            />
          ) : (
            <>
              {loading && <div className="p-8 text-center text-white/60">Loading spots...</div>}
              {error && <div className="p-8 text-center text-red-300">{error}</div>}
              {!loading && !error && (
                <SpotList
                  spots={spots}
                  selectedSpot={centerSpot}
                  onSelectSpot={handleCardSelect}
                  hoveredSpotId={hoveredSpotId}
                  onHoverSpot={setHoveredSpotId}
                  markerScrollRequest={markerScrollRequest}
                />
              )}
            </>
          )}
        </main>
        {isMapVisible && (
        <div className={isCreatingMode ? 'absolute inset-0 z-0' : 'w-full h-1/2 min-w-0 md:h-auto md:w-2/3 md:flex-1 relative'}>
          {isCreatingMode && hasGoogleMapKey && (
            <div className="absolute top-4 left-1/2 transform -translate-x-1/2 z-10 bg-blue-600 text-white px-6 py-3 rounded-full shadow-lg font-medium pointer-events-none transition-all text-center">
              {newSpotLocation 
                ? "Location selected. Complete the form to create your spot."
                : "Click on the map to select a spot location"}
            </div>
          )}
          {hasGoogleMapKey ? (
          <APIProvider apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''}>
            <Map
              defaultCenter={{ lat: 25.0330, lng: 121.5654 }}
              defaultZoom={12}
              gestureHandling={'greedy'}
              disableDefaultUI={true}
              mapId="DEMO_MAP_ID"
              onClick={handleMapClick}
              style={{ cursor: isCreatingMode ? 'crosshair' : 'default' }}
            >
              <MapInteractivity selectedSpot={centerSpot} />

              <MarkersWithClustering
                spots={spots}
                selectedSpotId={selectedSpot?.id || null}
                hoveredSpotId={hoveredSpotId}
                onSelectSpot={handleMarkerClick}
              />

              {/* Temporary marker for creation */}
              {isCreatingMode && newSpotLocation && (
                <AdvancedMarker
                  position={{ lat: newSpotLocation.lat, lng: newSpotLocation.lng }}
                  title="New Spot Location"
                >
                  <Pin
                    background={'#ef4444'}
                    borderColor={'#b91c1c'}
                    glyphColor={'#ffffff'}
                  />
                </AdvancedMarker>
              )}
            </Map>
          </APIProvider>
          ) : (
            isCreatingMode ? (
              <div className="absolute inset-0">
                <LocationPicker flush value={newSpotLocation} onChange={setNewSpotLocation} />
              </div>
            ) : (
            <div className="flex h-full w-full flex-col bg-ink">
              <iframe
                title="Map showing where the selected photo was taken"
                className="min-h-0 w-full flex-1 border-0"
                src={mapEmbedUrl}
                loading="lazy"
              />
              <p className="px-4 py-2 text-sm text-white/70">
                {isCreatingMode
                  ? '在左邊的地圖上點一下選位置，圖釘可以拖動微調；不用 Google 金鑰也能完成。'
                  : centerSpot
                    ? `${centerSpot.title} · ${centerSpot.lat.toFixed(6)}, ${centerSpot.lng.toFixed(6)}`
                    : 'Select a photo to see where it was taken.'}
              </p>
            </div>
            )
          )}
        </div>
        )}
      </div>

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
      />
      <SpotDetailDialog
        spot={selectedSpot}
        spots={spots}
        onClose={handleDetailClose}
        onRequestAuth={handleSocialAuthRequest}
        onNavigateSpot={selectSpot}
        onShowOnMap={handleShowOnMap}
      />
    </div>
  );
}
