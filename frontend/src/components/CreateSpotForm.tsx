import { useState } from 'react';
import type { CreateSpotPayload } from '../types';
import { isValidImageUrl } from '../utils/validation.util';

interface CreateSpotFormProps {
  initialLat?: number;
  initialLng?: number;
  onSubmit: (data: CreateSpotPayload) => Promise<void>;
  onCancel: () => void;
}

export default function CreateSpotForm({ initialLat, initialLng, onSubmit, onCancel }: CreateSpotFormProps) {
  const [title, setTitle] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [bestTime, setBestTime] = useState('');
  const [compositionTips, setCompositionTips] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (initialLat === undefined || initialLng === undefined) {
      setError('Please select a location on the map first.');
      return;
    }
    const strippedTitle = title.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    if (!strippedTitle) { setError('Title cannot be empty.'); return; }
    if (!photoUrl.trim()) { setError('Photo URL is required.'); return; }
    if (!isValidImageUrl(photoUrl)) { setError('Please provide a valid image URL.'); return; }
    setIsSubmitting(true);
    try {
      await onSubmit({ title: strippedTitle, photo_url: photoUrl, best_time: bestTime, composition_tips: compositionTips, lat: initialLat, lng: initialLng });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create spot.');
    } finally { setIsSubmitting(false); }
  };

  return (
    <div className="journal-create-form">
      <span className="journal-kicker">ADD A PAGE TO THE JOURNAL</span>
      <h2 className="journal-form-title">Add New Spot</h2>
      <p className="journal-form-note">This page sends a new entry to the configured service; it is not saved locally.</p>
      {error && <div className="journal-form-error" role="alert">{error}</div>}
      <form onSubmit={handleSubmit} className="journal-form-fields">
        <div>
          <label className="journal-label">Location (Coordinates)</label>
          <div className="journal-coordinate-fields">
            <input aria-label="Latitude" type="text" readOnly value={initialLat !== undefined ? initialLat.toFixed(6) : ''} className="journal-input" placeholder="Latitude" />
            <input aria-label="Longitude" type="text" readOnly value={initialLng !== undefined ? initialLng.toFixed(6) : ''} className="journal-input" placeholder="Longitude" />
          </div>
          {initialLat === undefined || initialLng === undefined
            ? <p className="journal-form-hint journal-form-error-text">Please click on the map to select a location.</p>
            : <p className="journal-form-hint">Click on the map to change location.</p>}
        </div>
        <div><label htmlFor="title" className="journal-label">Title *</label><input id="title" type="text" required value={title} onChange={e => setTitle(e.target.value)} className="journal-input" placeholder="E.g., Taipei 101 Sunset" /></div>
        <div><label htmlFor="photoUrl" className="journal-label">Photo URL *</label><input id="photoUrl" type="url" required value={photoUrl} onChange={e => setPhotoUrl(e.target.value)} className="journal-input" placeholder="https://example.com/photo.jpg" /></div>
        <div><label htmlFor="bestTime" className="journal-label">Best Time to Visit</label><input id="bestTime" type="text" value={bestTime} onChange={e => setBestTime(e.target.value)} className="journal-input" placeholder="E.g., Golden hour, early morning" /></div>
        <div><label htmlFor="compositionTips" className="journal-label">Composition Tips</label><textarea id="compositionTips" rows={4} value={compositionTips} onChange={e => setCompositionTips(e.target.value)} className="journal-input resize-none" placeholder="E.g., Use the leading lines of the road..." /></div>
        <div className="journal-form-actions">
          <button type="button" onClick={onCancel} disabled={isSubmitting} className="journal-button journal-button-secondary flex-1 disabled:opacity-50">Cancel</button>
          <button type="submit" disabled={isSubmitting || initialLat === undefined || initialLng === undefined} className="journal-button journal-button-primary flex-1 disabled:opacity-50">{isSubmitting ? 'Saving…' : 'Save Spot'}</button>
        </div>
      </form>
    </div>
  );
}
