// The room's chat, plus the round's live scores while the results are showing
import { useState, useEffect } from 'react';
import { multiplayerService } from '../../core/services/multiplayerService';
import type { LiveScore, RoomChatEntry, RoomStatus } from '../../core/services/multiplayer/roomData';

interface UseRoomFeedsOptions {
  roomCode: string | null | undefined;
  status: RoomStatus | null;
  showResults: boolean;
}

interface UseRoomFeedsResult {
  chatMessages: RoomChatEntry[];
  liveScores: Record<string, LiveScore>;
}

export function useRoomFeeds({ roomCode, status, showResults }: UseRoomFeedsOptions): UseRoomFeedsResult {
  const [chatMessages, setChatMessages] = useState<RoomChatEntry[]>([]);
  const [liveScores, setLiveScores] = useState<Record<string, LiveScore>>({});

  // Only whether the room has loaded, so a status change doesn't resubscribe
  const hasStatus = !!status;
  useEffect(() => {
    if (!roomCode || !hasStatus) return;
    const unsub = multiplayerService.subscribeToChat(setChatMessages);
    return () => unsub();
  }, [roomCode, hasStatus]);

  useEffect(() => {
    if (!roomCode || !showResults) return;
    const unsub = multiplayerService.subscribeToLiveScores((data) => {
      setLiveScores(data || {});
    });
    return () => unsub();
  }, [roomCode, showResults]);

  return { chatMessages, liveScores };
}
