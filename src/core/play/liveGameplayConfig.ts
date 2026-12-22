// Builds the gameplay config from the player's settings and mods menu
// createGameplayConfig takes them as arguments, so the server's re-judge can build one without them

import settingsManager from '../managers/settingsManager';
import { modsManager } from '../systems/mods/modsSystem';
import { createGameplayConfig as createConfig, type GameplayConfig } from '../systems/gameplay/gameplayConfig';

type LiveConfigOptions = Omit<NonNullable<Parameters<typeof createConfig>[0]>, 'sm' | 'mods'>;

export function createGameplayConfig(opts: LiveConfigOptions = {}): GameplayConfig {
  return createConfig({ sm: settingsManager, mods: modsManager, ...opts });
}
