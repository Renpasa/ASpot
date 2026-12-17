import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  createSpotComment,
  deleteSpotComment,
  fetchSpotSocial,
  likeSpot,
  unlikeSpot,
} from '../api/client';
import type { SocialComment, SpotSocial } from '../types';

const COMMENT_MAX_LENGTH = 1000;

interface Props {
  spotId: number;
  onRequestAuth: () => void;
}

export default function SpotSocialPanel({ spotId, onRequestAuth }: Props) {
  const { user } = useAuth();
  const [social, setSocial] = useState<SpotSocial | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [isSavingLike, setIsSavingLike] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError(null);

    fetchSpotSocial(spotId)
      .then((data) => {
        if (active) setSocial(data);
      })
      .catch(() => {
        if (active) setLoadError('Unable to load likes and comments. Please try again.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [spotId, reloadVersion]);

  const clearActionFeedback = () => {
    setActionError(null);
    setActionStatus(null);
  };

  const handleLike = async () => {
    if (!user) {
      onRequestAuth();
      return;
    }
    if (!social || isSavingLike) return;

    clearActionFeedback();
    setIsSavingLike(true);
    try {
      const result = social.likedByMe ? await unlikeSpot(spotId) : await likeSpot(spotId);
      setSocial((current) => current && {
        ...current,
        likedByMe: result.liked,
        likeCount: result.likeCount,
      });
      setActionStatus(result.liked ? 'You liked this photo spot.' : 'You removed your like.');
    } catch {
      setActionError('Unable to update your like. Please try again.');
    } finally {
      setIsSavingLike(false);
    }
  };

  const handleCommentSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) {
      onRequestAuth();
      return;
    }
    if (isSubmittingComment) return;

    const content = commentText.trim();
    if (!content) {
      setActionStatus(null);
      setActionError('Write a comment before posting.');
      return;
    }
    if (content.length > COMMENT_MAX_LENGTH) {
      setActionStatus(null);
      setActionError(`Comments must be ${COMMENT_MAX_LENGTH} characters or fewer.`);
      return;
    }

    clearActionFeedback();
    setIsSubmittingComment(true);
    try {
      const comment = await createSpotComment(spotId, content);
      setSocial((current) => {
        if (!current) return current;
        const comments = [comment, ...current.comments];
        return { ...current, comments };
      });
      setCommentText('');
      setActionStatus('Comment posted.');
    } catch {
      setActionError('Unable to post your comment. Please try again.');
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleLoadMore = async () => {
    if (!social?.nextCursor || isLoadingMore) return;

    clearActionFeedback();
    setIsLoadingMore(true);
    try {
      const page = await fetchSpotSocial(spotId, social.nextCursor);
      setSocial((current) => current && ({
        ...current,
        likeCount: page.likeCount,
        likedByMe: page.likedByMe,
        comments: [...current.comments, ...page.comments],
        nextCursor: page.nextCursor,
      }));
    } catch {
      setActionError('Unable to load more comments. Please try again.');
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleDeleteComment = async (comment: SocialComment) => {
    if (!user || deletingCommentId !== null) return;

    clearActionFeedback();
    setDeletingCommentId(comment.id);
    try {
      await deleteSpotComment(spotId, comment.id);
      setSocial((current) => current && ({
        ...current,
        comments: current.comments.filter(({ id }) => id !== comment.id),
      }));
      setActionStatus('Comment deleted.');
    } catch {
      setActionError('Unable to delete this comment. Please try again.');
    } finally {
      setDeletingCommentId(null);
    }
  };

  return (
    <section aria-labelledby="social-panel-title" className="mt-5 border-t border-white/10 pt-5">
      <h3 id="social-panel-title" className="text-lg font-semibold text-white">Likes and comments</h3>

      {isLoading && <p role="status" className="mt-3 text-sm text-white/60">Loading likes and comments…</p>}

      {!isLoading && loadError && (
        <div className="mt-3">
          <p role="alert" className="text-sm text-red-300">{loadError}</p>
          <button
            type="button"
            onClick={() => setReloadVersion((version) => version + 1)}
            className="mt-2 min-h-12 rounded-md border border-white/25 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            Retry loading likes and comments
          </button>
        </div>
      )}

      {!isLoading && !loadError && social && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleLike}
              disabled={isSavingLike}
              aria-pressed={social.likedByMe}
              className={`min-h-12 rounded-full border px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-wait disabled:opacity-60 ${social.likedByMe ? 'border-white bg-white text-gray-900' : 'border-white/30 text-white hover:bg-white/10'}`}
            >
              {isSavingLike ? 'Saving…' : social.likedByMe ? 'Unlike' : 'Like'}
            </button>
            <p className="text-sm text-white/70" aria-live="polite">
              {social.likeCount} {social.likeCount === 1 ? 'like' : 'likes'}
            </p>
          </div>

          {user ? (
            <form onSubmit={handleCommentSubmit} className="mt-5 space-y-2" aria-labelledby="comment-form-title">
              <label id="comment-form-title" htmlFor="spot-comment" className="block text-sm font-semibold text-white">
                Add a comment
              </label>
              <p id="spot-comment-help" className="text-xs text-white/50">
                Comments are limited to {COMMENT_MAX_LENGTH} characters.
              </p>
              <textarea
                id="spot-comment"
                name="content"
                value={commentText}
                onChange={(event) => {
                  setCommentText(event.target.value);
                  clearActionFeedback();
                }}
                required
                maxLength={COMMENT_MAX_LENGTH}
                rows={3}
                placeholder="Add a field note or comment..."
                aria-describedby="spot-comment-help"
                className="block min-h-24 w-full resize-y rounded-md border border-white/20 bg-white/10 p-3 text-base text-white placeholder:text-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-white/50">{commentText.length}/{COMMENT_MAX_LENGTH}</p>
                <button
                  type="submit"
                  disabled={isSubmittingComment}
                  className="min-h-12 rounded-md bg-white px-4 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-wait disabled:opacity-60"
                >
                  {isSubmittingComment ? 'Posting…' : 'Post comment'}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={onRequestAuth}
              className="mt-5 min-h-12 rounded-md border border-white/25 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              Log in / register to comment
            </button>
          )}

          {actionError && <p role="alert" className="mt-3 text-sm text-red-300">{actionError}</p>}
          {actionStatus && <p role="status" className="mt-3 text-sm text-emerald-300">{actionStatus}</p>}

          <div className="mt-6">
            <h4 className="text-base font-semibold text-white">Comments</h4>
            {social.comments.length === 0 ? (
              <p className="mt-3 text-sm text-white/50">No comments yet.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {social.comments.map((comment) => (
                  <li key={comment.id} className="flex items-start justify-between gap-4 border-b border-white/10 pb-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">{comment.author.username}</p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-white/75">{comment.content}</p>
                    </div>
                    {user?.id === comment.author.id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(comment)}
                        disabled={deletingCommentId !== null}
                        aria-label={`Delete comment ${comment.id}`}
                        className="min-h-12 shrink-0 rounded-md px-3 py-2 text-sm font-semibold text-red-300 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-wait disabled:opacity-60"
                      >
                        {deletingCommentId === comment.id ? 'Deleting…' : 'Delete'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {social.nextCursor !== null && (
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={isLoadingMore}
                className="mt-4 min-h-12 rounded-md border border-white/25 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-wait disabled:opacity-60"
              >
                {isLoadingMore ? 'Loading comments…' : 'Load more comments'}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
