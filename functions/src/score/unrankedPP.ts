// The pp of a play with an unranked mod, worked out by the client's own playedDifficulty
// in the replay bundle, never a copy of its rules here
// Without the bundle, the play stores no pp
import { loadJudge, toJudgeDifficulty, type StoredDifficulty } from "./replayJudge";
import type { ModSettings } from "./scoreValidation";
import type { ModRef } from "../../../shared/types";

// Takes the stored difficulty in ms and returns seconds, or null if the bundle isn't built
function unrankedPPParams({ notes, typingSections, overallDifficulty, mods, modSettings }: StoredDifficulty & {
  mods: readonly ModRef[];
  modSettings: ModSettings | null | undefined;
}) {
  const bundle = loadJudge();
  if (!bundle) return null;
  const { judge } = bundle;
  const played = judge.playedDifficulty({
    difficulty: toJudgeDifficulty(judge, { notes, typingSections, overallDifficulty }),
    mods,
    modSettings,
  });
  return {
    notes: played.difficulty.notes,
    typingSections: played.difficulty.typingSections,
    // The played difficulty's OD, which the bundle always sets from the file's own
    overallDifficulty: played.difficulty.overallDifficulty!,
    mods: played.mods,
    rate: played.rate,
    // Custom OD, which no rate changes
    fixedOD: played.fixedOD,
    inSeconds: true,
  };
}

export { unrankedPPParams };
