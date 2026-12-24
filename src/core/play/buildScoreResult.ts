// Turns the engine state at the end of a game into a ScoreResult
// It has no side effects, since submitting is scoreSubmissionService's job

import { calculatePPOffThread } from "../systems/formulas/formulaWorkerClient";
import { earnsNoPP, resolvePPInputs } from "../systems/formulas/ppInputs";
import { modSettingsOf } from "../systems/gameplay/gameplayConfig";
import { summarizeScore } from "../systems/scoring/rankingSystem";
import { computeExpectedTotalJudgments } from "../systems/gameplay/mapDerivedData";
import { getReleaseLatencyMs } from "./onlineOffset";
import { copyFlags, type CheatFlag } from "../../../shared/inputFlags";
import type { ModSettings } from "../systems/gameplay/gameplayConfig";
import type { ModsManager } from "../systems/mods/modsSystem";
import type { EngineRef } from "../systems/gameplay/engineState";
import type { ScoringState } from "../systems/gameplay/scoringSystem";
import type { RecordedInput } from "../systems/gameplay/inputHandlers";
import type { Grade } from "../../../shared/types";
import type { MapNote, MapTypingSection } from "../../types/notes";

// The play's pp. `display` is null while it's calculating, and -1 if it failed
interface ScorePP {
  client: number;
  display: number | null;
  formulaVersion: string;
  failedWithNoFail: boolean;
  promise: Promise<ScorePP> | null;
}

export interface ScoreResultJudgments {
  perfect: number;
  good: number;
  ok: number;
  miss: number;
  caught: number;
  catch_miss: number;
}

export interface ScoreResult {
  score: number;
  scoreV2: number;
  accuracy: number;
  maxCombo: number;
  grade: Grade | '';
  isFullCombo: boolean;
  judgments: ScoreResultJudgments;
  mods: { shortNames: string[]; fullNames: string[]; scoreMultiplier: number };
  modSettings: ModSettings | null;
  pp: ScorePP;
  autoplay: boolean;
  unranked: boolean;
  inputFlags: CheatFlag[];
  replay: { inputs: RecordedInput[]; everFailed: boolean; releaseOffset: number };
  scoringState: ScoringState;
  elapsedTime: number;
  timestamp: number;
}

// This HAS to stay synchronous, since any wait would hold up the broadcast, the save and the submit
// So pp comes back as `pp.promise`, which always settles
// elapsedTime is in plain seconds and might be 0 or missing
export function buildScoreResult({
  engineRef, modsManager, difficulty, notes, typingSections, elapsedTime
}: {
  engineRef: EngineRef;
  modsManager: Pick<ModsManager, 'isModActive' | 'getActiveMods' | 'getScoreMultiplier'>;
  difficulty: Parameters<typeof resolvePPInputs>[0]['difficulty'];
  notes: MapNote[] | null | undefined;
  typingSections: MapTypingSection[] | null | undefined;
  elapsedTime: number;
}): ScoreResult {
  const state = engineRef.current.state;
  const scoringState = state.scoringState;
  const autoplay = modsManager.isModActive('autoplay');
  const unranked = !!state.gameplayConfig?.unranked;
  // The values the play's unranked mods ran at, which its replay needs
  const modSettings = state.gameplayConfig ? modSettingsOf(state.gameplayConfig, state.placementSeed) : null;

  const activeMods = modsManager.getActiveMods();
  const shortNames = activeMods.map(m => m!.shortName || m!.id);
  // The mods' own names (modsSystem.ts), which the submit sends and the server works out
  const fullNames = activeMods.map(m => m!.name || m!.shortName);

  const failedWithNoFail = modsManager.isModActive('no-fail') && state.everFailed;

  // A no-fail play that hit 0 HP gets nothing
  const earnsNothing = earnsNoPP({ modsManager, everFailed: state.everFailed });

  // display stays null until `promise` settles ("Calculating..."), and -1 means "PP Failed"
  const pp: ScorePP = {
    client: 0,
    display: earnsNothing ? 0 : null,
    formulaVersion: 'unknown',
    failedWithNoFail,
    promise: null
  };

  if (earnsNothing) {
    pp.promise = Promise.resolve(pp);
  } else {
    const { difficulty: ppDifficulty, mods: modNames, rate, fixedOD } =
      resolvePPInputs({ modsManager, difficulty, notes, typingSections, config: state.gameplayConfig });
    const ppParams = {
      rate,
      fixedOD,
      difficulty: ppDifficulty,
      metadata: {
        duration: elapsedTime || 60
      },
      accuracy: scoringState.accuracy,
      judgments: scoringState.judgmentCounts,
      mods: modNames
    };
    // Never rejects, so anything can safely await it
    pp.promise = calculatePPOffThread(ppParams).then(value => {
      pp.client = value;
      pp.display = value;
      return pp;
    }).catch(error => {
      console.error(error);
      pp.client = 0;
      pp.display = -1;
      return pp;
    });
  }

  const scoreMultiplier = modsManager.getScoreMultiplier();
  const summary = summarizeScore(scoringState, scoreMultiplier);
  const { judgmentCounts, totalJudgments } = summary;

  const expectedJudgments = computeExpectedTotalJudgments(notes || [], typingSections || []);

  // The server rejects the play if these don't match, and this log is the client's only trace
  if (totalJudgments !== expectedJudgments) {
    console.error(new Error(
      `Judgment count ${totalJudgments} does not match expected ${expectedJudgments} ` +
      `(${(notes || []).length} notes, ${(typingSections || []).length} typing sections)`
    ));
  }

  return {
    score: summary.score,
    scoreV2: summary.scoreV2,
    accuracy: summary.accuracy,
    maxCombo: summary.maxCombo,
    grade: summary.rank.rank || '',
    isFullCombo: summary.isFullCombo,
    judgments: {
      perfect: judgmentCounts.perfect || 0,
      good: judgmentCounts.good || 0,
      ok: judgmentCounts.ok || 0,
      miss: judgmentCounts.miss || 0,
      caught: judgmentCounts.caught || 0,
      catch_miss: judgmentCounts.catch_miss || 0
    },
    mods: { shortNames, fullNames, scoreMultiplier },
    modSettings,
    pp,
    autoplay,
    unranked,
    inputFlags: copyFlags(state.inputFlags),
    replay: {
      inputs: state.inputHistory || [],
      everFailed: state.everFailed,
      // In ms, how long after its timestamp a replay plays each release
      releaseOffset: getReleaseLatencyMs()
    },
    // Saved exactly as it is in the local save
    scoringState,
    elapsedTime,
    timestamp: Date.now()
  };
}
