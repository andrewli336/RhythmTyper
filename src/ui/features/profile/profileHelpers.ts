import { soundManager } from "../../../core/managers/soundManager";
import type { Dispatch, MouseEvent, SetStateAction } from 'react';
import type { NavigateTo } from '../../../hooks/navigation/useNavigation';

// What a play card needs so it can open its score
export interface ScoreCardNavigation {
  navigatingToScore: string | null;
  setNavigatingToScore: Dispatch<SetStateAction<string | null>>;
  displayUserId: string | null | undefined;
  onNavigate: NavigateTo;
  getScoreIdFromShortId: (shortId: string, userId: string | null | undefined) => Promise<string | null>;
}

export const handleScoreCardClick = async (e: MouseEvent, playSid: string, { navigatingToScore, setNavigatingToScore, displayUserId, onNavigate, getScoreIdFromShortId }: ScoreCardNavigation): Promise<void> => {
  if (navigatingToScore) return;
  if ((e.target as Element).closest('.song-title-link')) return;
  setNavigatingToScore(playSid);
  soundManager.playButtonsound();
  try {
    const scoreId = await getScoreIdFromShortId(playSid, displayUserId);
    if (scoreId) {
      onNavigate('scoreDetails', { scoreId, userId: displayUserId! });
    } else {
      setNavigatingToScore(null);
    }
  } catch (error) {
    console.error(error);
    setNavigatingToScore(null);
  }
};

export function decodeHTMLEntities(text: string): string {
  if (!text) return text;
  // DOMParser decodes entities without any XSS risk
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<!DOCTYPE html><body>${text}</body>`, 'text/html');
  return doc.body.textContent || '';
}
