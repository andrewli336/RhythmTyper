import { useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { scoreIdByShortIdQuery } from '../../core/query/profile';
import { soundManager } from '../../core/managers/soundManager';
import { useEntryState } from '../navigation/useEntryState';
import { useEscapeToBack } from '../navigation/useEscapeToBack';
import type { Dispatch, SetStateAction } from 'react';
import type { NavigateTo } from '../navigation/useNavigation';
import type { ScoreCardNavigation } from '../../ui/features/profile/profileHelpers';

interface UseProfileStateOptions {
  goBack: () => void;
  displayUserId: string | null | undefined;
  onNavigate: NavigateTo;
}

interface UseProfileStateResult {
  activeTab: string;
  setActiveTab: Dispatch<SetStateAction<string>>;
  handleTabChange: (tab: string) => void;
  handleBack: () => void;
  scoreNav: ScoreCardNavigation;
}

// The active tab lives on the stack entry, so Back reopens the tab you left
export function useProfileState({ goBack, displayUserId, onNavigate }: UseProfileStateOptions): UseProfileStateResult {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useEntryState('tab', 'overview');
  const [navigatingToScore, setNavigatingToScore] = useState<string | null>(null);

  const getScoreIdFromShortId = useCallback(async (shortId: string, userId: string | null | undefined) => {
    try {
      return await queryClient.fetchQuery(scoreIdByShortIdQuery(shortId, userId));
    } catch {
      return null;
    }
  }, [queryClient]);

  const handleBack = useCallback(() => {
    soundManager.playButtonsound();
    goBack();
  }, [goBack]);

  useEscapeToBack(handleBack);

  const handleTabChange = useCallback((tab: string) => {
    soundManager.playButtonsound();
    setActiveTab(tab);
  }, [setActiveTab]);

  return {
    activeTab, setActiveTab, handleTabChange, handleBack,
    scoreNav: { navigatingToScore, setNavigatingToScore, displayUserId, onNavigate, getScoreIdFromShortId },
  };
}
