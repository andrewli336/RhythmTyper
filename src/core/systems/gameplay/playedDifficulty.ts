// The difficulty a finished play's pp is worked out on, rebuilt from its mods
// The server runs it in the headless bundle, so its pp matches the score screen's

import { createGameplayConfig } from './gameplayConfig';
import { buildGameplayNotes, buildTypingSections } from './mapDerivedData';
import { resolvePPInputs } from '../formulas/ppInputs';
import type { ModRef } from '../../../../shared/types';
import type { RecordedModSettings } from './gameplayConfig';
import type { RunDifficulty } from './mapDerivedData';

// difficulty: notes and typingSections in SECONDS
export function playedDifficulty({ difficulty, mods, modSettings = null }: {
  difficulty: RunDifficulty & { overallDifficulty?: number };
  mods: readonly ModRef[] | null | undefined;
  modSettings?: RecordedModSettings | null;
}): ReturnType<typeof resolvePPInputs> {
  const config = createGameplayConfig({ replayMetadata: { mods, modSettings } });
  return resolvePPInputs({
    modsManager: { getActiveMods: () => config.mods.map(shortName => ({ shortName })) },
    difficulty,
    notes: buildGameplayNotes({
      difficultyData: difficulty, difficulty, gameplayConfig: config, placementSeed: config.placementSeed,
    }),
    typingSections: buildTypingSections({ difficultyData: difficulty }),
    config,
  });
}
