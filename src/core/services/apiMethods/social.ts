// Follows and comments, mixed into APIClient (see api.ts)
import { auth } from '../firebase';
import { invalidateUser, invalidateComments, invalidateAllComments } from "../../query/invalidate";
import type { APIClient } from '../api';

// A chat send: the message's push key
export interface ChatSendResponse {
  id: string | null;
}

export const socialMethods = {
  async toggleFollow(this: APIClient, targetUserId: string): Promise<{ following: boolean }> {
    const result = await this.post<{ following: boolean }>('/toggleFollow', { targetUserId });

    const currentUser = auth.currentUser;
    if (currentUser) {
      // Both players' counts changed, and the viewer's keys hold "do I follow them"
      invalidateUser(currentUser.uid);
      invalidateUser(targetUserId);
    }

    return result;
  },

  // Not retried, since a send that timed out might have posted, and a retry would post it twice
  async sendGlobalChatMessage(this: APIClient, text: string): Promise<ChatSendResponse> {
    return this.post<ChatSendResponse>('/v2/chat/global', { text });
  },

  async deleteGlobalChatMessage(this: APIClient, messageId: string): Promise<{ success: true }> {
    return this.delete<{ success: true }>(`/v2/chat/global/${encodeURIComponent(messageId)}`);
  },

  // The server censors it and handles "!roll", and it's not retried for the same reason
  async sendRoomChatMessage(this: APIClient, roomCode: string, text: string): Promise<ChatSendResponse> {
    return this.post<ChatSendResponse>(`/v2/multiplayer/${encodeURIComponent(roomCode)}/chat`, { text });
  },

  // The comments list is a query (core/query/mapInfo.ts), and each write refreshes it
  async addComment(this: APIClient, mapId: string, comment: string): Promise<{ success: true; commentId: string }> {
    const result = await this.post<{ success: true; commentId: string }>('/addComment', { mapId, comment });
    invalidateComments(mapId);
    return result;
  },

  async deleteComment(this: APIClient, commentId: string, mapId?: string | null): Promise<{ success: true }> {
    const result = await this.delete<{ success: true }>(`/deleteComment/${commentId}`);
    if (mapId) invalidateComments(mapId);
    return result;
  },

  async toggleCommentLike(this: APIClient, commentId: string): Promise<{ success: boolean; liked: boolean }> {
    const result = await this.post<{ success: boolean; liked: boolean }>('/toggleCommentLike', { commentId });
    // Every cached list holds this viewer's `liked` flags, and a stale one makes the next toggle unlike
    invalidateAllComments();
    return result;
  },
};
