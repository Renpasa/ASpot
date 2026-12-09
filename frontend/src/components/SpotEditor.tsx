import { useState } from 'react';
import type { FormEvent } from 'react';
import type { PhotoSpot, UpdateSpotPayload } from '../types';
import { readApiError } from '../api/client';

interface SpotEditorProps {
  spot: PhotoSpot;
  onSave: (payload: UpdateSpotPayload) => Promise<void>;
  onCancel: () => void;
}

export default function SpotEditor({ spot, onSave, onCancel }: SpotEditorProps) {
  const [title, setTitle] = useState(spot.title ?? '');
  const [caption, setCaption] = useState(spot.caption ?? '');
  const [hashtags, setHashtags] = useState(spot.hashtags ?? '');
  const [bestTime, setBestTime] = useState(spot.best_time ?? '');
  const [compositionTips, setCompositionTips] = useState(spot.composition_tips ?? '');
  const [lat, setLat] = useState(spot.lat === null ? '' : String(spot.lat));
  const [lng, setLng] = useState(spot.lng === null ? '' : String(spot.lng));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const latEmpty = lat.trim() === '';
    const lngEmpty = lng.trim() === '';
    if (latEmpty !== lngEmpty) {
      setError('Enter both latitude and longitude, or clear both.');
      return;
    }

    const payload: UpdateSpotPayload = {
      title: title.trim() || null,
      caption: caption.trim() || null,
      hashtags: hashtags.trim() || null,
      best_time: bestTime.trim() || null,
      composition_tips: compositionTips.trim() || null,
    };

    if (latEmpty && lngEmpty) {
      payload.lat = null;
      payload.lng = null;
    } else {
      const parsedLat = Number(lat);
      const parsedLng = Number(lng);
      if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
        setError('Latitude must be between -90 and 90.');
        return;
      }
      if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
        setError('Longitude must be between -180 and 180.');
        return;
      }
      payload.lat = parsedLat;
      payload.lng = parsedLng;
    }

    setSaving(true);
    try {
      await onSave(payload);
    } catch (caught) {
      setError(readApiError(caught, 'Could not save changes.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="quiet-editor" onSubmit={handleSubmit}>
      <h4>Edit photo details</h4>
      {error && (
        <div className="journal-form-error" role="alert">
          {error}
        </div>
      )}
      <div className="quiet-field">
        <label htmlFor="edit-title">Title</label>
        <input
          id="edit-title"
          type="text"
          maxLength={120}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="journal-input"
          disabled={saving}
        />
      </div>
      <div className="quiet-field">
        <label htmlFor="edit-caption">Caption</label>
        <textarea
          id="edit-caption"
          rows={4}
          maxLength={1000}
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          className="journal-input"
          disabled={saving}
        />
      </div>
      <div className="quiet-field">
        <label htmlFor="edit-hashtags">Hashtags</label>
        <input
          id="edit-hashtags"
          type="text"
          value={hashtags}
          onChange={(event) => setHashtags(event.target.value)}
          className="journal-input"
          disabled={saving}
        />
      </div>
      <div className="quiet-field">
        <label htmlFor="edit-best-time">Best light / time</label>
        <input
          id="edit-best-time"
          type="text"
          maxLength={100}
          value={bestTime}
          onChange={(event) => setBestTime(event.target.value)}
          className="journal-input"
          disabled={saving}
        />
      </div>
      <div className="quiet-field">
        <label htmlFor="edit-tips">Field note</label>
        <textarea
          id="edit-tips"
          rows={3}
          maxLength={1000}
          value={compositionTips}
          onChange={(event) => setCompositionTips(event.target.value)}
          className="journal-input"
          disabled={saving}
        />
      </div>
      <div className="quiet-coordinate-fields">
        <div className="quiet-field">
          <label htmlFor="edit-lat">Latitude</label>
          <input
            id="edit-lat"
            type="number"
            step="any"
            min={-90}
            max={90}
            value={lat}
            onChange={(event) => setLat(event.target.value)}
            className="journal-input"
            disabled={saving}
          />
        </div>
        <div className="quiet-field">
          <label htmlFor="edit-lng">Longitude</label>
          <input
            id="edit-lng"
            type="number"
            step="any"
            min={-180}
            max={180}
            value={lng}
            onChange={(event) => setLng(event.target.value)}
            className="journal-input"
            disabled={saving}
          />
        </div>
      </div>
      <p className="quiet-picker-hint">
        Clear both coordinates to remove the location. No marker is invented for locationless
        photos.
      </p>
      <div className="quiet-editor-actions">
        <button
          type="button"
          className="journal-button journal-button-secondary"
          onClick={onCancel}
          disabled={saving}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="journal-button journal-button-primary"
          disabled={saving}
          data-testid="save-spot-edit"
        >
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}
