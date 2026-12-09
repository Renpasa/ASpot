import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import type { CreateSpotPayload, CreateSpotUrlPayload } from '../types';
import { isValidImageUrl } from '../utils/validation.util';
import { fileToBase64, validateImageFile } from '../utils/image';
import { readApiError } from '../api/client';

export type PublishSubmission =
  | { kind: 'upload'; data: CreateSpotPayload }
  | { kind: 'url'; data: CreateSpotUrlPayload };

interface CreateSpotFormProps {
  initialLat?: number;
  initialLng?: number;
  onClearLocation: () => void;
  onSubmit: (
    submission: PublishSubmission,
    onProgress?: (percent: number) => void,
  ) => Promise<void>;
  onCancel: () => void;
}

const coordinateText = (lat?: number, lng?: number): string | null =>
  typeof lat === 'number' && typeof lng === 'number'
    ? `${lat.toFixed(4)}, ${lng.toFixed(4)}`
    : null;

export default function CreateSpotForm({
  initialLat,
  initialLng,
  onClearLocation,
  onSubmit,
  onCancel,
}: CreateSpotFormProps) {
  const [mode, setMode] = useState<'file' | 'url'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [bestTime, setBestTime] = useState('');
  const [compositionTips, setCompositionTips] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const location = coordinateText(initialLat, initialLng);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!selected) return;
    const problem = await validateImageFile(selected);
    if (problem) {
      setError(problem);
      setFile(null);
      return;
    }
    setError('');
    setFile(selected);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setProgress(0);
    setIsSubmitting(true);
    try {
      if (mode === 'url') {
        if (!photoUrl.trim() || !isValidImageUrl(photoUrl.trim())) {
          throw new Error('Provide a valid http(s) image URL.');
        }
        if (!title.trim()) {
          throw new Error('Legacy URL spots need a title.');
        }
        if (typeof initialLat !== 'number' || typeof initialLng !== 'number') {
          throw new Error('Legacy URL spots need a location. Click the map to choose one.');
        }
        await onSubmit({
          kind: 'url',
          data: {
            photo_url: photoUrl.trim(),
            title: title.trim(),
            lat: initialLat,
            lng: initialLng,
            caption: caption.trim() || undefined,
            hashtags: hashtags.trim() || undefined,
            best_time: bestTime.trim() || undefined,
            composition_tips: compositionTips.trim() || undefined,
          },
        });
        return;
      }

      if (!file) throw new Error('Choose a photo first.');
      const photo_base64 = await fileToBase64(file);
      const data: CreateSpotPayload = {
        photo_base64,
        photo_mime: file.type,
        ...(caption.trim() ? { caption: caption.trim() } : {}),
        ...(title.trim() ? { title: title.trim() } : {}),
        ...(hashtags.trim() ? { hashtags: hashtags.trim() } : {}),
        ...(bestTime.trim() ? { best_time: bestTime.trim() } : {}),
        ...(compositionTips.trim() ? { composition_tips: compositionTips.trim() } : {}),
        ...(typeof initialLat === 'number' && typeof initialLng === 'number'
          ? { lat: initialLat, lng: initialLng }
          : {}),
      };
      await onSubmit({ kind: 'upload', data }, setProgress);
    } catch (caught) {
      setError(readApiError(caught, caught instanceof Error ? caught.message : 'Could not publish.'));
      setProgress(0);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="quiet-publish">
      <span className="journal-kicker">ADD A PHOTO</span>
      <h2 className="quiet-publish-title">Share one photograph</h2>
      <p className="quiet-publish-note">
        Choose a photo, add anything you want to remember, then publish. Title and location are
        optional.
      </p>

      <form onSubmit={handleSubmit} className="quiet-publish-form">
        {error && (
          <div className="journal-form-error" role="alert">
            {error}
          </div>
        )}

        {mode === 'file' ? (
          <div className="quiet-picker">
            <input
              ref={fileInputRef}
              id="photo-file"
              className="quiet-file-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Choose a photo"
              onChange={handleFileChange}
              disabled={isSubmitting}
            />
            <button
              type="button"
              className="quiet-action"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSubmitting}
              data-testid="choose-photo"
            >
              {file ? 'Replace photo' : 'Choose a photo'}
            </button>
            <p className="quiet-picker-hint">JPEG, PNG or WebP · up to 10 MiB · camera or gallery</p>
          </div>
        ) : (
          <div className="quiet-field">
            <label htmlFor="photoUrl">Image URL</label>
            <input
              id="photoUrl"
              type="url"
              value={photoUrl}
              onChange={(event) => setPhotoUrl(event.target.value)}
              className="journal-input"
              placeholder="https://example.com/photo.jpg"
              disabled={isSubmitting}
            />
            <label htmlFor="urlTitle">Title *</label>
            <input
              id="urlTitle"
              type="text"
              maxLength={120}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="journal-input"
              placeholder="Legacy URL entries need a title"
              disabled={isSubmitting}
            />
            <p className="quiet-picker-hint">
              Legacy URL entries need a title and location. New uploads do not.
            </p>
          </div>
        )}

        {mode === 'file' && previewUrl && (
          <figure className="quiet-preview">
            <img src={previewUrl} alt="Selected photo preview" data-testid="selected-preview" />
          </figure>
        )}

        <div className="quiet-field">
          <label htmlFor="caption">Caption</label>
          <textarea
            id="caption"
            rows={3}
            maxLength={1000}
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            className="journal-input"
            placeholder="Optional — what did you see?"
            disabled={isSubmitting}
          />
        </div>

        <div className="quiet-location-note">
          <span className="quiet-meta-label">Location</span>
          {location ? (
            <>
              <span>{location}</span>
              <button
                type="button"
                className="quiet-link-button"
                onClick={onClearLocation}
                disabled={isSubmitting}
              >
                Remove location
              </button>
            </>
          ) : (
            <span>Optional — click the map to attach a place, or publish without one.</span>
          )}
        </div>

        <details className="quiet-more">
          <summary>More details (optional)</summary>
          {mode === 'file' && (
            <div className="quiet-field">
              <label htmlFor="title">Title</label>
              <input
                id="title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="journal-input"
                disabled={isSubmitting}
              />
            </div>
          )}
          <div className="quiet-field">
            <label htmlFor="hashtags">Hashtags</label>
            <input
              id="hashtags"
              type="text"
              value={hashtags}
              onChange={(event) => setHashtags(event.target.value)}
              className="journal-input"
              placeholder="#fieldnotes #morning"
              disabled={isSubmitting}
            />
          </div>
          <div className="quiet-field">
            <label htmlFor="bestTime">Best light / time</label>
            <input
              id="bestTime"
              type="text"
              maxLength={100}
              value={bestTime}
              onChange={(event) => setBestTime(event.target.value)}
              className="journal-input"
              disabled={isSubmitting}
            />
          </div>
          <div className="quiet-field">
            <label htmlFor="compositionTips">Field note</label>
            <textarea
              id="compositionTips"
              rows={3}
              maxLength={1000}
              value={compositionTips}
              onChange={(event) => setCompositionTips(event.target.value)}
              className="journal-input"
              disabled={isSubmitting}
            />
          </div>
        </details>

        <button
          type="button"
          className="quiet-link-button quiet-mode-switch"
          onClick={() => {
            setMode(mode === 'file' ? 'url' : 'file');
            setError('');
          }}
          disabled={isSubmitting}
        >
          {mode === 'file' ? 'Use an image URL instead' : 'Upload a photo instead'}
        </button>

        {isSubmitting && (
          <div
            className="quiet-progress"
            role="progressbar"
            aria-label="Publishing progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            data-testid="publish-progress"
          >
            <span style={{ width: `${progress}%` }} />
            <b>{progress >= 100 ? 'Finishing…' : `${progress}%`}</b>
          </div>
        )}

        <div className="journal-form-actions quiet-publish-actions">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="journal-button journal-button-secondary"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting || (mode === 'file' && !file)}
            className="journal-button journal-button-primary"
            data-testid="publish-submit"
          >
            {isSubmitting ? 'Publishing…' : 'Publish photo'}
          </button>
        </div>
      </form>
    </div>
  );
}
