import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { SyntheticEvent } from 'react';
import type { PhotoSpot, SpotComment, UpdateSpotPayload } from '../types';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  createComment,
  deleteComment,
  deleteSpot,
  fetchComments,
  fetchSpot,
  likeSpot,
  readApiError,
  resolveMediaUrl,
  unlikeSpot,
  updateSpot,
} from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDistanceKm } from '../discovery/ordering';
import SpotMap from './SpotMap';
import SpotEditor from './SpotEditor';
import AuthModal from './AuthModal';

interface Props {
  spot: PhotoSpot;
  spots: PhotoSpot[];
  isNewlyCreated?: boolean;
  isMapOpen: boolean;
  onToggleMap: () => void;
  onClear: () => void;
  hoveredSpotId: number | null;
  nearbyDistanceKm: number | null;
  onSelectSpot: (spot: PhotoSpot) => void;
  onSpotUpdated: (spot: PhotoSpot) => void;
  onSpotDeleted: (spotId: number) => void;
  onRequireAuth: () => void;
  isAuthModalOpen: boolean;
  onCloseAuth: () => void;
}

const COMMON_RATIOS: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [4, 5],
  [5, 4],
  [2, 3],
  [3, 2],
  [3, 4],
  [4, 3],
  [9, 16],
  [16, 9],
  [5, 7],
  [7, 5],
  [2, 1],
  [1, 2],
];

/**
 * Framing is derived from the loaded image's own natural dimensions, so it
 * reports the real shape of the photograph rather than an invented camera
 * angle, body, lens or capture time.
 */
const describeFraming = (width: number, height: number): string | null => {
  if (!width || !height) return null;
  const ratio = width / height;
  const orientation = Math.abs(ratio - 1) <= 0.015 ? 'Square' : ratio < 1 ? 'Portrait' : 'Landscape';
  const match = COMMON_RATIOS.find(([w, h]) => Math.abs(ratio - w / h) / (w / h) <= 0.02);
  const shape = match
    ? `${match[0]}:${match[1]}`
    : ratio >= 1
      ? `${ratio.toFixed(2)}:1`
      : `1:${(1 / ratio).toFixed(2)}`;
  return `${orientation} · ${shape} · uncropped`;
};

const initialOf = (username?: string): string => {
  const name = username?.trim().replace(/^@/, '');
  return name ? name.charAt(0).toUpperCase() : '?';
};

const handleOf = (username?: string): string => {
  const name = username?.trim().replace(/^@/, '');
  return name ? `@${name}` : 'Anonymous';
};

const formatDate = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

function BackIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M19 12H5" />
      <path d="m11 6-6 6 6 6" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 3.5v11" />
      <path d="m7.75 7.75 4.25-4.25 4.25 4.25" />
      <path d="M6 10.5H4.75A1.75 1.75 0 0 0 3 12.25v7A1.75 1.75 0 0 0 4.75 21h14.5A1.75 1.75 0 0 0 21 19.25v-7a1.75 1.75 0 0 0-1.75-1.75H18" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 21s6.5-5.4 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 15.6 12 21 12 21Z" />
      <circle cx="12" cy="10.5" r="2.4" />
    </svg>
  );
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M20.8 5.8a5.2 5.2 0 0 0-7.4 0L12 7.2l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 22l8.8-8.8a5.2 5.2 0 0 0 0-7.4Z" />
    </svg>
  );
}

function CommentIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.4 9 9 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 1 1 16.1-3.8Z" />
    </svg>
  );
}

export default function SpotDetailPanel({
  spot,
  spots,
  isNewlyCreated = false,
  isMapOpen,
  onToggleMap,
  onClear,
  hoveredSpotId,
  nearbyDistanceKm,
  onSelectSpot,
  onSpotUpdated,
  onSpotDeleted,
  onRequireAuth,
  isAuthModalOpen,
  onCloseAuth,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const mapRef = useRef<HTMLDivElement | null>(null);
  const copyTimeoutRef = useRef<number | undefined>(undefined);
  const { user } = useAuth();
  const userKey = user?.id ?? null;

  const [current, setCurrent] = useState<PhotoSpot>(spot);
  const [imageFailed, setImageFailed] = useState(false);
  const [framing, setFraming] = useState<string | null>(null);
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'shared' | 'failed'>('idle');
  const [likeCount, setLikeCount] = useState(spot.likeCount);
  const [likedByMe, setLikedByMe] = useState(spot.likedByMe);
  const [likePending, setLikePending] = useState(false);
  const [socialError, setSocialError] = useState('');
  const [comments, setComments] = useState<SpotComment[]>([]);
  const [commentCount, setCommentCount] = useState(spot.commentCount);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentsLoadingMore, setCommentsLoadingMore] = useState(false);
  const [commentsError, setCommentsError] = useState('');
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [commentBody, setCommentBody] = useState('');
  const [commentPending, setCommentPending] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [deletingCommentId, setDeletingCommentId] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [ownerError, setOwnerError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletePending, setDeletePending] = useState(false);

  useEffect(() => {
    setCurrent(spot);
    setLikeCount(spot.likeCount);
    setLikedByMe(spot.likedByMe);
    setCommentCount(spot.commentCount);
  }, [spot]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    closeRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    if (isMapOpen) mapRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isMapOpen]);

  useEffect(() => {
    return () => clearTimeout(copyTimeoutRef.current);
  }, []);

  useEffect(() => {
    setImageFailed(false);
    setFraming(null);
  }, [current.photo_url]);

  useEffect(() => {
    let cancelled = false;
    fetchSpot(spot.id)
      .then((fresh) => {
        if (cancelled) return;
        setCurrent(fresh);
        setLikeCount(fresh.likeCount);
        setLikedByMe(fresh.likedByMe);
        setCommentCount(fresh.commentCount);
      })
      .catch(() => {
        // The comments request below surfaces a deleted/missing photo honestly.
      });
    return () => {
      cancelled = true;
    };
  }, [spot.id, userKey]);

  useEffect(() => {
    let cancelled = false;
    setCommentsLoading(true);
    setCommentsError('');
    fetchComments(spot.id)
      .then((page) => {
        if (cancelled) return;
        setComments(page.comments);
        setNextCursor(page.nextCursor);
        setCommentCount(page.total);
      })
      .catch((error) => {
        if (!cancelled) setCommentsError(readApiError(error, 'Comments could not be loaded.'));
      })
      .finally(() => {
        if (!cancelled) setCommentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [spot.id, userKey]);

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    // AuthModal is rendered inside this modal dialog so it stays interactive.
    // Escape dismisses the auth layer first instead of closing the photo too.
    if (isAuthModalOpen) {
      onCloseAuth();
      return;
    }
    onClear();
  };

  const shareUrl = (() => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('spot', String(spot.id));
      return url.href;
    } catch {
      return window.location.href;
    }
  })();

  const handleShare = async () => {
    setShareState('idle');
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: current.title || 'ASpot photo',
          text: current.caption || undefined,
          url: shareUrl,
        });
        setShareState('shared');
        return;
      } catch (error) {
        if ((error as DOMException).name === 'AbortError') return;
      }
    }
    const copied = await copyTextToClipboard(shareUrl);
    setShareState(copied ? 'copied' : 'failed');
    clearTimeout(copyTimeoutRef.current);
    copyTimeoutRef.current = window.setTimeout(() => setShareState('idle'), 2500);
  };

  const handleLike = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setLikePending(true);
    setSocialError('');
    try {
      const result = likedByMe ? await unlikeSpot(spot.id) : await likeSpot(spot.id);
      setLikedByMe(result.liked);
      setLikeCount(result.likeCount);
      const updated = { ...current, likeCount: result.likeCount, likedByMe: result.liked };
      setCurrent(updated);
      onSpotUpdated(updated);
    } catch (error) {
      const message = readApiError(error, 'That like did not go through. Try again.');
      setSocialError(message);
      if (message.toLowerCase().includes('authentication') || message.toLowerCase().includes('token')) {
        onRequireAuth();
      }
    } finally {
      setLikePending(false);
    }
  };

  const handleCommentSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const body = commentBody.trim();
    if (!body) {
      setCommentError('Write a comment first.');
      return;
    }
    if (body.length > 500) {
      setCommentError('Comments are limited to 500 characters.');
      return;
    }
    setCommentPending(true);
    setCommentError('');
    try {
      const created = await createComment(spot.id, body);
      setComments((previous) =>
        previous.some((comment) => comment.id === created.id)
          ? previous
          : [...previous, created],
      );
      const nextCount = commentCount + 1;
      setCommentCount(nextCount);
      setCommentBody('');
      const updated = { ...current, commentCount: nextCount };
      setCurrent(updated);
      onSpotUpdated(updated);
    } catch (error) {
      setCommentError(readApiError(error, 'Your comment was not posted. Try again.'));
    } finally {
      setCommentPending(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    setDeletingCommentId(commentId);
    setCommentError('');
    try {
      await deleteComment(spot.id, commentId);
      setComments((previous) => previous.filter((comment) => comment.id !== commentId));
      const nextCount = Math.max(0, commentCount - 1);
      setCommentCount(nextCount);
      const updated = { ...current, commentCount: nextCount };
      setCurrent(updated);
      onSpotUpdated(updated);
    } catch (error) {
      setCommentError(readApiError(error, 'That comment was not deleted.'));
    } finally {
      setDeletingCommentId(null);
    }
  };

  const loadMoreComments = async () => {
    if (!nextCursor || commentsLoadingMore) return;
    setCommentsLoadingMore(true);
    setCommentsError('');
    try {
      const page = await fetchComments(spot.id, nextCursor);
      setComments((previous) => {
        return [
          ...previous,
          ...page.comments.filter(
            (comment) => !previous.some((item) => item.id === comment.id),
          ),
        ];
      });
      setNextCursor(page.nextCursor);
      setCommentCount(page.total);
    } catch (error) {
      setCommentsError(readApiError(error, 'More comments could not be loaded.'));
    } finally {
      setCommentsLoadingMore(false);
    }
  };

  const handleSaveEdit = async (payload: UpdateSpotPayload) => {
    const updated = await updateSpot(spot.id, payload);
    setCurrent(updated);
    setEditing(false);
    setOwnerError('');
    onSpotUpdated(updated);
  };

  const handleDeleteSpot = async () => {
    setDeletePending(true);
    setOwnerError('');
    try {
      await deleteSpot(spot.id);
      onSpotDeleted(spot.id);
    } catch (error) {
      setOwnerError(readApiError(error, 'That photo was not deleted.'));
      setDeletePending(false);
      setConfirmDelete(false);
    }
  };

  const username = current.user?.username;
  const handle = handleOf(username);
  const canManage = user !== null && user.id === current.user_id;
  const displayLiked = user !== null && likedByMe;
  const displayTitle = current.title?.trim() || 'Untitled photo';
  const imageUnavailable = !current.photo_url || imageFailed;
  const location =
    typeof current.lat === 'number' && typeof current.lng === 'number'
      ? { lat: current.lat, lng: current.lng }
      : null;
  const hashtags = current.hashtags?.split(/\s+/).filter(Boolean) ?? [];
  const published = formatDate(current.created_at);

  useEffect(() => {
    if (!canManage) {
      setEditing(false);
      setConfirmDelete(false);
    }
  }, [canManage]);

  return (
    <dialog
      ref={dialogRef}
      className="quiet-detail"
      aria-labelledby="quiet-detail-title"
      data-testid="spot-detail-panel"
      onCancel={handleCancel}
      onKeyDown={(event) => {
        // The native dialog would consume Escape and close the photo while the
        // auth layer is open. Dismiss only the auth layer in that case.
        if (isAuthModalOpen && event.key === 'Escape') {
          event.preventDefault();
          onCloseAuth();
        }
      }}
    >
      <div className="quiet-detail-bar">
        <button
          ref={closeRef}
          type="button"
          onClick={onClear}
          data-testid="spot-detail-close"
          className="quiet-icon-button quiet-detail-back"
          aria-label="Back to feed"
        >
          <BackIcon />
          <span className="quiet-detail-back-label" aria-hidden="true">
            Back to feed
          </span>
        </button>
        <button
          type="button"
          onClick={handleShare}
          className="quiet-icon-button"
          aria-label="Share this photo"
        >
          <ShareIcon />
        </button>
      </div>

      <div className="quiet-detail-inner">
        <figure className="quiet-detail-figure">
          {imageUnavailable ? (
            <div
              className="quiet-photo-fallback quiet-detail-fallback"
              role="img"
              aria-label={`Photo unavailable for ${displayTitle}`}
            >
              Photo unavailable
            </div>
          ) : (
            <img
              src={resolveMediaUrl(current.photo_url)}
              alt={`${displayTitle}${username ? ` — photo by ${handle}` : ''}`}
              className="quiet-detail-photo"
              loading="eager"
              fetchPriority="high"
              decoding="async"
              onLoad={(event) =>
                setFraming(
                  describeFraming(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight),
                )
              }
              onError={() => setImageFailed(true)}
            />
          )}
        </figure>

        <div className="quiet-detail-copy">
          {isNewlyCreated && (
            <p className="quiet-detail-created" role="status">
              Photo published. The share link is ready.
            </p>
          )}

          <div>
            <h3 id="quiet-detail-title" data-testid="spot-detail-title" className="quiet-detail-title">
              {displayTitle}
            </h3>
            <div className="quiet-detail-byline">
              <span className="quiet-avatar" aria-hidden="true">
                {initialOf(username)}
              </span>
              <span>{handle}</span>
              {published && (
                <span className="quiet-detail-published" data-testid="spot-detail-published">
                  {published}
                </span>
              )}
            </div>
            {current.is_fixture && (
              <p className="quiet-fixture-badge" data-testid="fixture-notice">
                Synthetic fixture — not a real place or photographer.
              </p>
            )}
          </div>

          {editing && canManage ? (
            <SpotEditor
              spot={current}
              onSave={handleSaveEdit}
              onCancel={() => {
                setEditing(false);
                setOwnerError('');
              }}
            />
          ) : (
            <>
              {current.caption && (
                <section className="quiet-detail-note" aria-label="Caption">
                  <h4>Caption</h4>
                  <p data-testid="spot-detail-caption">{current.caption}</p>
                </section>
              )}

              {hashtags.length > 0 && (
                <ul className="quiet-hashtags" aria-label="Hashtags">
                  {hashtags.map((tag) => (
                    <li key={tag}>{tag}</li>
                  ))}
                </ul>
              )}

              {current.best_time && (
                <p className="quiet-detail-sub">
                  <span className="quiet-meta-label">Best light / time</span>
                  {current.best_time}
                </p>
              )}

              {current.composition_tips && (
                <section className="quiet-detail-note" aria-label="Photographer notes">
                  <h4>Field note</h4>
                  <p data-testid="spot-detail-tips">{current.composition_tips}</p>
                </section>
              )}

              <div className="quiet-detail-facts">
                {framing && (
                  <p className="quiet-detail-framing">
                    <span className="quiet-meta-label">Framing</span>
                    {framing}
                  </p>
                )}
                {nearbyDistanceKm !== null && (
                  <p className="quiet-detail-distance" data-testid="spot-detail-distance">
                    <span className="quiet-meta-label">Distance</span>
                    {formatDistanceKm(nearbyDistanceKm)} from the active Nearby area
                  </p>
                )}
                <p className="quiet-detail-location" data-testid="spot-detail-coordinates">
                  <span className="quiet-meta-label">Location</span>
                  {location ? (
                    <a
                      href={`https://www.google.com/maps?q=${location.lat},${location.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`coords-spot-${spot.id}`}
                      className="quiet-detail-coordinates"
                      title="Open in Google Maps"
                    >
                      {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
                    </a>
                  ) : (
                    <span className="quiet-detail-no-location">No location attached</span>
                  )}
                </p>
              </div>

              <div className="quiet-detail-social" aria-label="Social actions">
                <button
                  type="button"
                  className="quiet-action quiet-social-button"
                  data-testid="social-like"
                  aria-pressed={displayLiked}
                  aria-label={displayLiked ? 'Unlike this photo' : 'Like this photo'}
                  onClick={handleLike}
                  disabled={likePending}
                >
                  <HeartIcon filled={likedByMe} />
                  <span>{displayLiked ? 'Liked' : 'Like'}</span>
                  <span className="quiet-social-count" data-testid="like-count">
                    {likeCount}
                  </span>
                </button>
                <button
                  type="button"
                  className="quiet-action quiet-social-button"
                  data-testid="social-comment"
                  aria-label={`Comments, ${commentCount}`}
                  onClick={() => {
                    document.getElementById('quiet-comments')?.scrollIntoView({ block: 'start' });
                  }}
                >
                  <CommentIcon />
                  <span>Comment</span>
                  <span className="quiet-social-count" data-testid="comment-count">
                    {commentCount}
                  </span>
                </button>
              </div>
              {socialError && (
                <p className="quiet-social-error" role="alert">
                  {socialError}
                </p>
              )}

              <div className="quiet-detail-actions">
                {location && (
                  <button
                    type="button"
                    data-testid="spot-detail-map"
                    aria-expanded={isMapOpen}
                    aria-controls={isMapOpen ? 'quiet-detail-map' : undefined}
                    onClick={onToggleMap}
                    className="quiet-action"
                  >
                    <PinIcon />
                    {isMapOpen ? 'Hide map' : 'View location / map'}
                  </button>
                )}
                <button
                  type="button"
                  data-testid={`share-spot-${spot.id}`}
                  onClick={handleShare}
                  className="quiet-action"
                >
                  <ShareIcon />
                  {shareState === 'copied'
                    ? 'Link copied'
                    : shareState === 'shared'
                      ? 'Shared'
                      : shareState === 'failed'
                        ? 'Copy failed'
                        : 'Share'}
                </button>
                {canManage && (
                  <>
                    <button
                      type="button"
                      className="quiet-action quiet-action-quiet"
                      data-testid="edit-spot"
                      onClick={() => {
                        setEditing(true);
                        setOwnerError('');
                      }}
                    >
                      Edit
                    </button>
                    {!confirmDelete ? (
                      <button
                        type="button"
                        className="quiet-action quiet-action-danger"
                        data-testid="delete-spot"
                        onClick={() => setConfirmDelete(true)}
                      >
                        Delete
                      </button>
                    ) : (
                      <span className="quiet-delete-confirm" role="group" aria-label="Confirm delete">
                        <span>Delete this photo?</span>
                        <button
                          type="button"
                          className="quiet-action quiet-action-danger"
                          data-testid="confirm-delete-spot"
                          onClick={handleDeleteSpot}
                          disabled={deletePending}
                        >
                          {deletePending ? 'Deleting…' : 'Delete permanently'}
                        </button>
                        <button
                          type="button"
                          className="quiet-link-button"
                          onClick={() => setConfirmDelete(false)}
                          disabled={deletePending}
                        >
                          Cancel
                        </button>
                      </span>
                    )}
                  </>
                )}
                <span className="quiet-action-status" role="status" aria-live="polite">
                  {shareState === 'copied' ? 'Link copied' : shareState === 'failed' ? 'Copy failed' : ''}
                </span>
              </div>
              {ownerError && (
                <p className="quiet-social-error" role="alert">
                  {ownerError}
                </p>
              )}

              <section className="quiet-comments" id="quiet-comments" aria-label="Comments">
                <h4>Comments ({commentCount})</h4>
                {commentsLoading && <p className="quiet-comments-status">Loading comments…</p>}
                {commentsError && (
                  <p className="quiet-social-error" role="alert">
                    {commentsError}
                  </p>
                )}
                {!commentsLoading && comments.length === 0 && !commentsError && (
                  <p className="quiet-comments-status">No comments yet.</p>
                )}
                {comments.length > 0 && (
                  <ul className="quiet-comment-list">
                    {comments.map((comment) => (
                      <li key={comment.id} className="quiet-comment">
                        <div className="quiet-comment-head">
                          <span className="quiet-handle">{handleOf(comment.user?.username)}</span>
                          <time dateTime={comment.created_at}>{formatDate(comment.created_at)}</time>
                        </div>
                        <p className="quiet-comment-body">{comment.body}</p>
                        {comment.isMine && (
                          <button
                            type="button"
                            className="quiet-link-button"
                            onClick={() => handleDeleteComment(comment.id)}
                            disabled={deletingCommentId === comment.id}
                          >
                            {deletingCommentId === comment.id ? 'Deleting…' : 'Delete comment'}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {nextCursor !== null && (
                  <button
                    type="button"
                    className="quiet-action quiet-action-quiet"
                    onClick={loadMoreComments}
                    disabled={commentsLoadingMore}
                  >
                    {commentsLoadingMore ? 'Loading…' : 'Load more comments'}
                  </button>
                )}

                {user ? (
                  <form className="quiet-comment-form" onSubmit={handleCommentSubmit}>
                    <label htmlFor="comment-body" className="quiet-visually-hidden">
                      Write a comment
                    </label>
                    <textarea
                      id="comment-body"
                      rows={3}
                      maxLength={500}
                      value={commentBody}
                      onChange={(event) => setCommentBody(event.target.value)}
                      className="journal-input"
                      data-testid="comment-input"
                      placeholder="Add a plain-text comment"
                      disabled={commentPending}
                    />
                    <div className="quiet-comment-form-actions">
                      <span className="quiet-picker-hint">{commentBody.length}/500</span>
                      <button
                        type="submit"
                        className="journal-button journal-button-primary"
                        data-testid="post-comment"
                        disabled={commentPending || commentBody.trim().length === 0}
                      >
                        {commentPending ? 'Posting…' : 'Post comment'}
                      </button>
                    </div>
                    {commentError && (
                      <p className="quiet-social-error" role="alert">
                        {commentError}
                      </p>
                    )}
                  </form>
                ) : (
                  <div className="quiet-comment-signin">
                    <p>Sign in to like or comment. Reading and sharing stay open.</p>
                    <button type="button" className="quiet-action" onClick={onRequireAuth}>
                      Sign in to join in
                    </button>
                  </div>
                )}
              </section>

              {isMapOpen && location && (
                <div ref={mapRef} id="quiet-detail-map" className="journal-detail-map quiet-detail-map">
                  <p className="journal-map-unavailable">
                    The map service may be unavailable; journal entries remain accessible.
                  </p>
                  <div className="journal-map-canvas">
                    <SpotMap
                      spots={spots}
                      selectedSpot={current}
                      hoveredSpotId={hoveredSpotId}
                      onSelectSpot={onSelectSpot}
                      initialCenter={location}
                      initialZoom={15}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <AuthModal isOpen={isAuthModalOpen} onClose={onCloseAuth} />
    </dialog>
  );
}
