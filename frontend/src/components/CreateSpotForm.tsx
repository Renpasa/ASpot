import { useEffect, useRef, useState } from 'react';
import type { CreateSpotPayload } from '../types';
import { isValidPhotoSource } from '../utils/validation.util';
import LocationPicker, { type PickedLocation } from './LocationPicker';
import api from '../api/client';

interface CreateSpotFormProps {
  initialLat?: number;
  initialLng?: number;
  onSubmit: (data: CreateSpotPayload) => Promise<void>;
  onCancel: () => void;
  /** When the page background map handles picking, show only the location status row. */
  hideLocationPicker?: boolean;
  /** Mirror an externally chosen location (search/locate) back to the page map. */
  onLocationPick?: (location: PickedLocation) => void;
}

const MAX_PHOTO_DIMENSION = 1600;

/**
 * Re-encode the chosen photo at a sane size before upload. Besides keeping
 * payloads small, drawing to canvas strips EXIF metadata (including the
 * phone's GPS trail) instead of publishing it with the photo.
 */
async function fileToDownscaledDataUrl(file: File): Promise<string> {
  let width = 0;
  let height = 0;
  let draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void = () => undefined;

  try {
    const bitmap = await createImageBitmap(file);
    width = bitmap.width;
    height = bitmap.height;
    draw = (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h);
  } catch {
    const objectUrl = URL.createObjectURL(file);
    try {
      const { promise: imageLoaded, resolve, reject } = Promise.withResolvers<HTMLImageElement>();
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('unreadable image'));
      el.src = objectUrl;
      const img = await imageLoaded;
      width = img.naturalWidth;
      height = img.naturalHeight;
      draw = (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  if (!width || !height) {
    throw new Error('unreadable image');
  }

  const scale = Math.min(1, MAX_PHOTO_DIMENSION / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('unreadable image');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  draw(ctx, w, h);
  return canvas.toDataURL('image/jpeg', 0.85);
}

function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
}

export default function CreateSpotForm({
  initialLat,
  initialLng,
  onSubmit,
  onCancel,
  hideLocationPicker = false,
  onLocationPick,
}: CreateSpotFormProps) {
  const [location, setLocation] = useState<PickedLocation | null>(
    initialLat !== undefined && initialLng !== undefined
      ? { lat: initialLat, lng: initialLng }
      : null,
  );
  const [title, setTitle] = useState('');
  const [photoSource, setPhotoSource] = useState('');
  const [localPreview, setLocalPreview] = useState('');
  const [fileName, setFileName] = useState('');
  const [bestTime, setBestTime] = useState('');
  const [compositionTips, setCompositionTips] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<Array<{ lat: number; lng: number; label: string }>>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [placeHint, setPlaceHint] = useState('');


  // A click on the main Google map (MapPage) can also seed the location.
  useEffect(() => {
    if (initialLat !== undefined && initialLng !== undefined) {
      setLocation({ lat: initialLat, lng: initialLng });
    }
  }, [initialLat, initialLng]);

  // Revoke the temporary preview URL on unmount.
  useEffect(() => {
    return () => {
      if (localPreview) {
        URL.revokeObjectURL(localPreview);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePhotoFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    setError('');
    const previewUrl = URL.createObjectURL(file);
    setLocalPreview(previewUrl);
    setFileName(file.name);
    setIsUploading(true);
    try {
      const dataUrl = await fileToDownscaledDataUrl(file);
      const response = await api.post<{ url: string }>('/uploads', { dataUrl });
      setPhotoSource(response.data.url);
    } catch {
      setLocalPreview('');
      setFileName('');
      setPhotoSource('');
      setError('照片上傳失敗，請換一張 JPG / PNG 照片再試一次。');
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemovePhoto = () => {
    if (localPreview) {
      URL.revokeObjectURL(localPreview);
    }
    setLocalPreview('');
    setFileName('');
    setPhotoSource('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const pickLocation = (loc: PickedLocation) => {
    setLocation(loc);
    onLocationPick?.(loc);
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setPlaceHint('此瀏覽器不支援定位，請改用點地圖或搜尋景點。');
      return;
    }
    setIsLocating(true);
    setPlaceHint('定位中…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        pickLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setIsLocating(false);
        setPlaceHint('已用你的位置，圖釘可以拖動微調。');
      },
      () => {
        setIsLocating(false);
        setPlaceHint('無法取得你的定位（權限或訊號問題），請改用點地圖或搜尋景點。');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handlePlaceSearch = async () => {
    const q = placeQuery.trim();
    if (!q) {
      return;
    }
    setIsSearchingPlaces(true);
    setPlaceHint('');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=zh-TW&q=${encodeURIComponent(q)}`,
      );
      const data = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
      if (!Array.isArray(data) || data.length === 0) {
        setPlaceResults([]);
        setPlaceHint('找不到這個地點，試試其他關鍵字（例如城市名或景點名）。');
      } else {
        setPlaceResults(data.map((d) => ({ lat: Number(d.lat), lng: Number(d.lon), label: d.display_name })));
      }
    } catch {
      setPlaceResults([]);
      setPlaceHint('搜尋暫時失敗，請再試一次或直接點地圖。');
    } finally {
      setIsSearchingPlaces(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!location) {
      setError('先在地圖上點一下，告訴我們這張照片是在哪裡拍的。');
      return;
    }

    const strippedTitle = title.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    const finalTitle = strippedTitle || titleFromFileName(fileName);
    if (!finalTitle) {
      setError('幫這張照片取個名字，或先選一張照片（會自動用檔名）。');
      return;
    }

    if (!photoSource.trim()) {
      setError('請選擇一張照片，或在下方的進階選項貼上圖片網址。');
      return;
    }

    if (!isValidPhotoSource(photoSource)) {
      setError('照片網址看起來不完整，請重新選擇照片或檢查網址。');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        lat: location.lat,
        lng: location.lng,
        title: finalTitle,
        photo_url: photoSource,
        best_time: bestTime || undefined,
        composition_tips: compositionTips || undefined,
      });
    } catch (err: unknown) {
      const submitError = err as { response?: { data?: { error?: string } } };
      setError(submitError.response?.data?.error || '建立失敗，請再試一次。');
      setIsSubmitting(false);
    }
  };

  const previewSrc = localPreview || photoSource;
  const busy = isSubmitting || isUploading;

  return (
    <div className="pointer-events-auto flex max-h-[62dvh] w-full flex-col overflow-hidden rounded-[18px] border border-white/10 bg-black/65 p-5 text-cream shadow-2xl backdrop-blur-xl md:max-h-full md:w-[380px]">
      <p className="text-xs font-bold uppercase tracking-[0.22em] text-brand">Add photo spot</p>
      <h2 className="font-display text-[26px] font-semibold mt-1 mb-5 text-cream">新增拍攝地點</h2>

      {error && (
        <div className="bg-red-500/10 border border-red-400/30 text-red-200 p-3 rounded-xl mb-4 text-sm" role="alert">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col gap-5 overflow-y-auto">
        <div>
          <span className="block text-xs font-bold uppercase tracking-[0.12em] text-taupe mb-2">
            照片是在哪裡拍的？在地圖上點一下（圖釘可以拖動微調）
          </span>
          <div className="flex gap-2">
            <input
              id="placeSearch"
              type="text"
              value={placeQuery}
              onChange={(e) => setPlaceQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handlePlaceSearch();
                }
              }}
              className="min-w-0 flex-1 px-4 py-2.5 bg-ink-soft border border-white/10 rounded-xl text-cream placeholder:text-taupe/60 focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25"
              placeholder="搜尋景點或城市，例如：日月潭"
            />
            <button
              type="button"
              onClick={() => void handlePlaceSearch()}
              disabled={isSearchingPlaces || !placeQuery.trim()}
              className="shrink-0 rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-cream/85 hover:bg-white/5 disabled:opacity-50"
            >
              {isSearchingPlaces ? '搜尋中…' : '搜尋'}
            </button>
          </div>
          {placeResults.length > 0 && (
            <ul className="mt-2 overflow-hidden rounded-xl border border-white/10">
              {placeResults.map((r) => (
                <li key={`${r.lat},${r.lng}`}>
                  <button
                    type="button"
                    onClick={() => {
                      pickLocation({ lat: r.lat, lng: r.lng });
                      setPlaceResults([]);
                      setPlaceHint('已選好搜尋的景點，圖釘可拖動微調。');
                    }}
                    className="w-full truncate border-b border-white/5 bg-white/[0.03] px-3 py-2.5 text-left text-sm text-cream/90 last:border-b-0 hover:bg-white/10"
                    title={r.label}
                  >
                    {r.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={isLocating}
            className="mt-2 w-full rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-cream/85 hover:bg-white/5 disabled:opacity-50"
          >
            {isLocating ? '定位中…' : '📍 用我的位置選地點'}
          </button>
          {placeHint && <p className="mt-2 text-sm text-taupe">{placeHint}</p>}
          {hideLocationPicker ? (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="font-mono text-sm text-cream">
                {location ? `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}` : '點地圖選位置'}
              </p>
              <p className="mt-1 text-sm text-taupe">
                {location ? '位置已選好，圖釘可以拖動微調。' : '還沒選位置——在地圖上點一下就好，不用打任何數字。'}
              </p>
            </div>
          ) : (
            <>
              <LocationPicker value={location} onChange={pickLocation} />
              <p className={`text-sm mt-2 ${location ? 'text-taupe' : 'text-cream font-medium'}`}>
                {location
                  ? `位置已選好：${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`
                  : '還沒選位置——在地圖上點一下就好，不用打任何數字。'}
              </p>
            </>
          )}
        </div>

        <div>
          <span className="block text-xs font-bold uppercase tracking-[0.12em] text-taupe mb-2">照片</span>
          <input
            ref={fileInputRef}
            id="spotPhotoFile"
            data-testid="spot-photo-file"
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              void handlePhotoFile(e.target.files?.[0]);
            }}
          />
          {!photoSource && !localPreview ? (
            <label
              htmlFor="spotPhotoFile"
              className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.03] px-4 py-6 text-cream/80 hover:border-brand/60 hover:text-brand"
            >
              <span aria-hidden="true" className="text-xl">📷</span>
              <span>{isUploading ? '上傳中…' : '從相機 / 相簿選擇照片'}</span>
            </label>
          ) : (
            <div className="flex items-start gap-3">
              {previewSrc && (
                <img
                  data-testid="spot-photo-preview"
                  src={previewSrc}
                  alt="選好的照片預覽"
                  className="h-24 w-24 rounded-xl object-cover border border-white/10"
                />
              )}
              <div className="flex flex-col gap-2">
                <span className="text-sm text-taupe">
                  {isUploading ? '上傳中…' : fileName || '照片已選好'}
                </span>
                <div className="flex gap-2">
                  <label
                    htmlFor="spotPhotoFile"
                    className="cursor-pointer rounded-full border border-white/15 px-3 py-1.5 text-sm text-cream/80 hover:bg-white/5"
                  >
                    換一張
                  </label>
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="rounded-full border border-white/15 px-3 py-1.5 text-sm text-cream/80 hover:bg-white/5"
                  >
                    移除
                  </button>
                </div>
              </div>
            </div>
          )}
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-taupe">
              進階：貼上圖片網址
            </summary>
            <input
              id="photoUrl"
              type="url"
              value={photoSource.startsWith('/uploads/') ? '' : photoSource}
              onChange={(e) => {
                setPhotoSource(e.target.value);
                setFileName('');
                if (localPreview) {
                  URL.revokeObjectURL(localPreview);
                  setLocalPreview('');
                }
              }}
              className="mt-2 w-full px-4 py-2.5 bg-ink-soft border border-white/10 rounded-xl text-cream placeholder:text-taupe/60 focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25"
              placeholder="https://example.com/photo.jpg"
            />
          </details>
        </div>

        <div>
          <label htmlFor="title" className="block text-xs font-bold uppercase tracking-[0.12em] text-taupe mb-2">
            名稱（沒填會自動用照片檔名）
          </label>
          <input
            id="title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-4 py-2.5 bg-ink-soft border border-white/10 rounded-xl text-cream placeholder:text-taupe/60 focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25"
            placeholder="例：台北 101 日落"
          />
        </div>

        <div>
          <label htmlFor="bestTime" className="block text-xs font-bold uppercase tracking-[0.12em] text-taupe mb-2">
            最佳拍攝時間（可以不填）
          </label>
          <input
            id="bestTime"
            type="text"
            value={bestTime}
            onChange={(e) => setBestTime(e.target.value)}
            className="w-full px-4 py-2.5 bg-ink-soft border border-white/10 rounded-xl text-cream placeholder:text-taupe/60 focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25"
            placeholder="例：黃金時刻、清晨"
          />
        </div>

        <div>
          <label htmlFor="compositionTips" className="block text-xs font-bold uppercase tracking-[0.12em] text-taupe mb-2">
            拍攝小技巧（可以不填）
          </label>
          <textarea
            id="compositionTips"
            rows={3}
            value={compositionTips}
            onChange={(e) => setCompositionTips(e.target.value)}
            className="w-full px-4 py-2.5 bg-ink-soft border border-white/10 rounded-xl text-cream placeholder:text-taupe/60 focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25 resize-none"
            placeholder="例：把地平線放在下三分之一…"
          />
        </div>

        <div className="mt-auto pt-4 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="flex-1 px-4 py-2.5 border border-white/15 text-cream/80 rounded-full hover:bg-white/5 transition-colors disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={busy || !location || !photoSource}
            className="flex-1 px-4 py-2.5 bg-brand text-ink-deep font-bold rounded-full hover:bg-brand-hover transition-colors disabled:opacity-50 flex justify-center items-center"
          >
            {isSubmitting ? '儲存中…' : isUploading ? '上傳中…' : '儲存這個地點'}
          </button>
        </div>
      </form>
    </div>
  );
}
