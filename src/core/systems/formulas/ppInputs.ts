// The pp inputs for both the score screen and the live counter, so the counter ends on the
// score screen's value

import { UNRANKED_MODS } from "../../../../shared/scoring/odCalculations";
import type { ModRef, Note, TypingSection } from '../../../../shared/types';
import type { GameplayConfig } from '../gameplay/gameplayConfig';
import type { ModsManager } from '../mods/modsSystem';
import type { PPParams } from './ppScoreData';

// The parts of the mods these read: a ModsManager, or a run's mods made to look like one (playedDifficulty)
interface ActiveMods {
  getActiveMods(): readonly ({ shortName: ModRef } | undefined)[];
}

// The pp params a play brings, to which the caller adds metadata, accuracy and judgments
type PPInputs = Required<Pick<PPParams, 'difficulty' | 'mods' | 'rate' | 'fixedOD'>>;

// Every mod that changes judging counts here, unranked ones too: Random and the mirrors through
// the notes, Custom OD as `fixedOD` and Custom Rate as `rate`
// Only ranked mods reach the formula itself
export function resolvePPInputs({ modsManager, difficulty, notes, typingSections, config = null }: {
  modsManager: ActiveMods;
  difficulty: { overallDifficulty?: number; typingSections?: TypingSection[] } | null | undefined;
  notes: Note[] | null | undefined;
  typingSections?: TypingSection[] | null;
  config?: Pick<GameplayConfig, 'customOD' | 'rateChangeEnabled' | 'customPlaybackRate'> | null;
}): PPInputs {
  const customOD = Number.isFinite(config?.customOD) ? config!.customOD : null;
  return {
    difficulty: {
      notes: notes || [],
      overallDifficulty: customOD ?? difficulty?.overallDifficulty,
      typingSections: typingSections || difficulty?.typingSections || []
    },
    mods: modsManager.getActiveMods().map(m => m!.shortName).filter(mod => !UNRANKED_MODS.includes(mod as string)),
    rate: config?.rateChangeEnabled ? config.customPlaybackRate : null,
    fixedOD: customOD,
  };
}

// A No Fail play that hit 0 HP doesn't get any pp
export function earnsNoPP({ modsManager, everFailed }: { modsManager: Pick<ModsManager, 'isModActive'>; everFailed: unknown }): boolean {
  return modsManager.isModActive('no-fail') && !!everFailed;
}
