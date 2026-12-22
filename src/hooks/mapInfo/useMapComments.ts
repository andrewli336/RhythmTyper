import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { offlineDetector } from "../../core/services/offlineDetector";
import api from "../../core/services/api";
import { mapCommentsQuery } from "../../core/query/mapInfo";
import { updateComments } from "../../core/query/mapWrites";
import type { Dispatch, SetStateAction } from 'react';
import type { MapComment } from '../../core/query/mapWrites';
import type { MapInfoMap } from './useMapInfoData';

export interface UseMapCommentsResult {
  comments: MapComment[];
  commentsLoaded: boolean;
  newComment: string;
  setNewComment: Dispatch<SetStateAction<string>>;
  loadingComments: boolean;
  submittingComment: boolean;
  submitComment: () => Promise<void>;
  toggleCommentLike: (commentId: string) => Promise<void>;
  deleteComment: (commentId: string) => Promise<void>;
}

const withLike = (comment: MapComment, liked: boolean): MapComment => ({
  ...comment,
  liked,
  likes: liked ? (comment.likes || 0) + 1 : Math.max(0, (comment.likes || 0) - 1),
});

// Loaded as soon as we know the map, so the tab title can show a count
export const useMapComments = (map: MapInfoMap | null | undefined, user: unknown): UseMapCommentsResult => {
  const mapsetId = map?.mapsetId;
  const [newComment, setNewComment] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  const query = useQuery({
    ...mapCommentsQuery(mapsetId),
    enabled: Boolean(mapsetId) && !offlineDetector.isOffline(),
  });
  // A failed load shows no comments, but still counts as loaded for the tab title
  const comments = query.data ?? [];
  const loadingComments = query.isLoading;
  const commentsLoaded = query.isSuccess || query.isError;

  const submitComment = async () => {
    if (!newComment.trim() || !user) return;

    if (offlineDetector.isOffline()) {
      alert('Cannot submit comments while offline');
      return;
    }

    setSubmittingComment(true);
    try {
      await api.addComment(mapsetId!, newComment.trim());
      setNewComment('');
    } catch {
      alert('Failed to submit comment');
    } finally {
      setSubmittingComment(false);
    }
  };

  const toggleCommentLike = async (commentId: string) => {
    if (!user || offlineDetector.isOffline()) return;

    const targetComment = comments.find(c => c.id === commentId);
    if (!targetComment) return;

    const wasAlreadyLiked = !!targetComment.liked;
    const setLiked = (liked: boolean) => updateComments(mapsetId, list =>
      list.map(comment => (comment.id === commentId ? withLike(comment, liked) : comment)));

    // Optimistic, and reverted if there's an error
    await setLiked(!wasAlreadyLiked);
    try {
      await api.toggleCommentLike(commentId);
    } catch {
      await setLiked(wasAlreadyLiked);
    }
  };

  const deleteComment = async (commentId: string) => {
    if (!user || !confirm('Are you sure you want to delete this comment?')) return;

    try {
      await api.deleteComment(commentId, mapsetId);
      // It's gone now, and the refetch the delete started confirms it
      await updateComments(mapsetId, list => list.filter(comment => comment.id !== commentId), { cancel: false });
    } catch {
      alert('Failed to delete comment');
    }
  };

  return {
    comments, commentsLoaded, newComment, setNewComment, loadingComments,
    submittingComment, submitComment, toggleCommentLike, deleteComment
  };
};
