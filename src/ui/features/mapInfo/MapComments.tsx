import { formatRelativeTime } from '../../../lib/utils/ui/relativeTime';
import type { SessionUser } from '../../../core/services/auth';
import type { UseMapCommentsResult } from '../../../hooks/mapInfo/useMapComments';
import { Icon } from '../../shared/Icon';
import { COMMENT_MAX_LENGTH } from '../../../../shared/textLimits';
import styles from './MapComments.module.css';

interface MapCommentsProps extends Pick<UseMapCommentsResult,
  'comments' | 'loadingComments' | 'newComment' | 'setNewComment' | 'submittingComment'
  | 'submitComment' | 'toggleCommentLike' | 'deleteComment'> {
  user: SessionUser | null | undefined;
  isAdmin?: boolean;
  onUserClick?: (uid: string) => void;
}

function MapComments({
  user, isAdmin = false, onUserClick, comments, loadingComments, newComment,
  setNewComment, submittingComment, submitComment, toggleCommentLike, deleteComment
}: MapCommentsProps) {
  return (
    <div className={styles.commentsContent}>
      {user && (
        <div className={styles.commentInputSection}>
          <textarea
            value={newComment}
            onChange={(e) => setNewComment(e.target.value.slice(0, COMMENT_MAX_LENGTH))}
            placeholder="Comment text"
            className={styles.commentTextarea}
            rows={1}
            maxLength={COMMENT_MAX_LENGTH}
          />
          <div className={styles.commentActions}>
            <span className={styles.charCount}>{newComment.length}/{COMMENT_MAX_LENGTH}</span>
            <button
              onClick={submitComment}
              disabled={!newComment.trim() || submittingComment}
              className={styles.submitCommentButton}
              style={{ opacity: (!newComment.trim() || submittingComment) ? 0.5 : 1 }}
            >
              {submittingComment ? 'Posting...' : 'Post'}
            </button>
          </div>
        </div>
      )}

      {loadingComments ? (
        <div className={styles.loading}>Loading comments...</div>
      ) : comments.length > 0 ? (
        <div className={styles.commentsList}>
          {comments.map((comment) => {
            const isLiked = comment.liked;
            const canDelete = user && (comment.uid === user.uid || isAdmin);
            const goToProfile = () => comment.uid && onUserClick?.(comment.uid);

            return (
              <div key={comment.id} className={styles.commentItem}>
                <div className={styles.commentHeader}>
                  <div className={styles.commentUserInfo}>
                    {comment.profilePictureUrl ? (
                      <img
                        src={comment.profilePictureUrl}
                        alt=""
                        className={styles.commentAvatar}
                        onClick={goToProfile}
                      />
                    ) : (
                      <div className={styles.commentAvatarPlaceholder} onClick={goToProfile}>
                        {comment.username?.[0]?.toUpperCase() || '?'}
                      </div>
                    )}
                    <span className={styles.commentUsername} onClick={goToProfile}>{comment.username}</span>
                    <span className={styles.commentDate}>
                      {formatRelativeTime(comment.createdAt)}
                    </span>
                  </div>
                  {canDelete && (
                    <button
                      onClick={() => deleteComment(comment.id)}
                      className={styles.deleteCommentButton}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  )}
                </div>
                <div className={styles.commentContent}>{comment.comment}</div>
                <div className={styles.commentFooter}>
                  <button
                    onClick={() => toggleCommentLike(comment.id)}
                    className={styles.likeButton}
                    style={{ color: isLiked ? '#ef4444' : '#6b7280' }}
                    disabled={!user}
                  >
                    <span style={{ marginRight: '0.25rem', display: 'inline-flex' }}><Icon name="heart" size={16} /></span> {comment.likes}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export default MapComments;
