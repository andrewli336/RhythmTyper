// A score submission
// Locks go in this order: the player's own stats, then maps, then difficulties, then the rest
// The map and difficulty locks make races for #1 take turns, so board reads come after them
import { withTxn } from "../../db/txn";
import { newDocId, newShortId } from "../../db/ids";
import { validateReplayData, type ReplayData } from "../replayValidation";
import { scheduleReplayCheck, judgeRankedReplay, recordReplayCheck, type ReplayCheckRow } from "../replayCheck";
import { playRateOf, insertCompletedAttempt } from "../../db/attempts";
import { parseSubmittedScore, parseSubmittedMods, parseModSettings } from "../scoreValidation";
import { prependActivity, type Activity } from "../../db/activity";
import { eraScope } from "../../db/boardScope";
import { getModAdjustedStarRating } from "../modStarRating";
import { loadPlayDifficulty, checkPlay, playPP, uploadReplay, type PlayDifficulty } from "./playChecks";
import { lockOwnStats, lockMapForPlay, priorBests } from "./priorState";
import { previousFirstOf, maintainFirstPlaces } from "./firstPlaces";
import { insertScoreRow, recomputeTotals, updatePlayerStats } from "./playWrites";
import { parseInputFlags } from "../inputFlags";
import { insertScoreFlags } from "../../db/playerFlags";

import { httpError } from "../../http/appError";
import { hasLeaderboard } from "../../../../shared/mapStatus";
import { countJudgments } from "../../../../shared/noteKinds";
import { hasUnrankedMod } from "../../../../shared/scoring/odCalculations";
import { calculateGrade } from "../../../../shared/scoring/grades";

// A submit's body, untrusted until each part is parsed below
export interface ScoreSubmission {
  mapId?: unknown;
  difficultyName?: unknown;
  mods?: unknown;
  modSettings?: unknown;
  score?: unknown;
  maxCombo?: unknown;
  judgments?: unknown;
  replayData?: unknown;
  inputFlags?: unknown;
}

// The most inputs a replay of this difficulty is allowed to have
function maxReplayInputs(d: PlayDifficulty): number {
  const judgments = countJudgments(d.notes || [], d.typing_sections || []);
  return 5000 + 10 * judgments + 10 * Math.ceil(d.length_seconds || 0);
}

async function submitScore(
  scoreData: ScoreSubmission, userRow: { id: string; username: string; country: string | null },
): Promise<{ success: true; scoreId: string; isRanked: boolean }> {
  const {
    mapId, difficultyName, mods: rawMods = [],
  } = scoreData;
  // The difficulty lookup takes these as query parameters, so anything else would be a 500
  if (typeof mapId !== "string" || !mapId || typeof difficultyName !== "string" || !difficultyName) {
    throw httpError(400, "Invalid score submission");
  }
  // Accuracy comes from the rebuilt judgments, never the client, and on a ranked map
  // the replay's judged result replaces them below
  let { score, maxCombo, judgments, accuracy } = parseSubmittedScore(scoreData);
  // In standard form, checked, and with no repeats, since the ceilings below multiply once per mod
  const mods = parseSubmittedMods(rawMods);
  // An unranked-mod play is treated like a play on a map without a board
  // It gets no board, #1 or ranked total, but it keeps its pp and counters
  const unranked = hasUnrankedMod(mods);
  const modSettings = parseModSettings(scoreData.modSettings, mods);
  const inputFlags = parseInputFlags(scoreData.inputFlags);
  const userId = userRow.id;
  const username = userRow.username;

  // isFailed must come from the original replay object, because sanitizing drops it
  // On a ranked map the judge's answer replaces it below
  let isFailed = !!(scoreData.replayData as { metadata?: { isFailed?: unknown } } | null | undefined)?.metadata?.isFailed;
  if (scoreData.replayData) {
    const sanitized = validateReplayData(scoreData.replayData);
    if (!sanitized) throw httpError(400, "Invalid replay data format");
    // The unranked mods' checked values, which a replay needs to play back
    if (modSettings) sanitized.metadata.modSettings = modSettings;
    scoreData.replayData = sanitized;
  }
  // If it's set, it got sanitized above
  const replayData = scoreData.replayData as ReplayData | null | undefined;

  if (accuracy >= 100 && score === 0) {
    throw httpError(400, "Invalid score: Cannot have 100% accuracy with 0 score");
  }

  // --- Map and difficulty, where the server's status is the one that counts ---
  const d = await loadPlayDifficulty(mapId, difficultyName);

  // These describe the play, not the map, so an unranked-mod play on a ranked map isn't ranked
  const isRanked = d.status === "ranked" && !unranked;
  // First places also update on loved maps, so isLoved is needed on its own
  const isLoved = d.status === "loved" && !unranked;
  // The same "which statuses have a board" check the client and db/boardScope use
  const hasBoard = hasLeaderboard(d.status) && !unranked;
  // Every board query below is limited to the current status
  const statusSince = d.status_since;
  const actualOD = d.overall_difficulty ?? 5;

  // Capped by the difficulty, not just the body limit, so a replay of millions of inputs
  // can't be used to make the judge fail
  if (replayData && replayData.inputs.length > maxReplayInputs(d)) {
    throw httpError(400, "Replay has more inputs than this map can take");
  }

  // --- Ranked: the replay is the play --------------------------------------
  // We store what the judge says, correcting a mismatch rather than refusing it
  // A play the judge can't answer for is refused, or breaking the judge would let any numbers in
  let rankedCheck: ReplayCheckRow | null = null;
  if (isRanked && replayData) {
    const { play, everFailed, unchecked, check } = await judgeRankedReplay({
      difficulty: { notes: d.notes, typingSections: d.typing_sections, overallDifficulty: actualOD },
      mods, replayData,
      submitted: { judgments, maxCombo, score },
      clientVersion: replayData.metadata?.clientVersion ?? null,
    });
    if (unchecked) {
      console.error({
        refused: "ranked replay not judged", userId, mapId, difficultyName, status: check!.status, error: check!.error,
      });
      throw httpError(503, "This play's replay couldn't be checked, so it wasn't submitted");
    }
    rankedCheck = check;
    if (play) ({ score, maxCombo, judgments, accuracy } = play);
    // A failed No Fail play gets no pp, so whether it failed can't be the client's word
    if (everFailed !== null) isFailed = everFailed;
  }

  // --- Anti-cheat, on every map with a board, and a failure blocks the submit ---
  checkPlay({
    d, mods, score, maxCombo, judgments, hasBoard, isRanked, replayData,
    userId, mapId, difficultyName,
  });

  // --- PP -------------------------------------------------------------------
  const { calculatedPP, ppVersion } = await playPP({
    d, actualOD, mods, modSettings, unranked, hasBoard, accuracy, judgments, isFailed,
  });

  const grade = calculateGrade(accuracy, judgments);
  const starRating = getModAdjustedStarRating({
    starRating: d.star_rating, starRatingNC: d.star_rating_nc, starRatingHT: d.star_rating_ht,
  }, mods);
  const scoreId = newDocId();
  const shortId = newShortId();

  // --- Replay upload, before the transaction, and every replay is kept ---
  const replayId = await uploadReplay({ replayData, userId, mapId, difficultyName });

  // --- The transaction -----------------------------------------------------
  // Set inside the transaction's callback, which TypeScript's narrowing can't see
  let lostFirstPlaceActivity = null as { loserId: string; activity: Activity } | null;

  await withTxn(async (c) => {
    // T1: the player's own player_stats row
    const stats = await lockOwnStats(c, userId);
    const oldTotalPP = stats.total_pp;

    // T2a: the map and difficulty locks, which refuse the play if the status changed
    await lockMapForPlay(c, { mapId, d, statusSince });

    // T2: the state from before the insert, and the previous #1
    const { rankedScoreDelta, isNewBestScore, gradeDeltas } = await priorBests(c, {
      isRanked, isLoved, userId, mapId, difficultyName, statusSince, score, grade,
    });
    const boardEra = eraScope(isRanked, [mapId, difficultyName], statusSince);
    const previousFirst = (isRanked || isLoved)
      ? await previousFirstOf(c, boardEra)
      : null;

    // T3: the score row
    await insertScoreRow(c, {
      scoreId, shortId, userId, mapId, d, difficultyName,
      score, accuracy, calculatedPP, maxCombo, grade, judgments,
      mods, isRanked, starRating, actualOD, ppVersion, replayId, isFailed, unranked, modSettings,
    });
    await insertScoreFlags(c, {
      userId, scoreId, mapsetId: mapId, difficultyName, flags: inputFlags,
    });

    // Playtime is counted from the play's attempt
    const playtimeMs = await insertCompletedAttempt(c, {
      userId, mapsetId: mapId, difficultyName, lengthSeconds: d.length_seconds,
      rate: playRateOf(mods, modSettings), scoreId,
    });

    // T6: the ranked totals from top plays
    const totals = await recomputeTotals(c, { isRanked, userId, userRow, oldTotalPP });

    // T7: keep first places up to date
    let achievedActivity: Activity | null = null;
    if ((isRanked || isLoved) && isNewBestScore) {
      ({ achievedActivity, lostFirstPlaceActivity } = await maintainFirstPlaces(c, {
        boardEra, previousFirst, userId, username, mapId, difficultyName, scoreId,
        calculatedPP, d,
      }));
    }

    // T8: the one stats update
    await updatePlayerStats(c, {
      userId, stats, achievedActivity, score, playtimeMs, rankedScoreDelta, gradeDeltas, totals,
    });
  });

  // Not awaited
  // For a ranked play it records the check, now that the replay key is known
  // For a loved or qualified play it judges the replay again, only to measure agreement
  if (rankedCheck) {
    recordReplayCheck(scoreId, { ...rankedCheck, replayKey: replayId ? `replays/${replayId}.json.gz` : null });
  } else if (hasBoard && !isRanked && replayData) {
    scheduleReplayCheck({
      scoreId, replayId, mods, replayData,
      difficulty: { notes: d.notes, typingSections: d.typing_sections, overallDifficulty: actualOD },
      submitted: { judgments, maxCombo, score },
      clientVersion: replayData.metadata?.clientVersion ?? null,
    });
  }

  // Awaited so tests are deterministic, and prependActivity swallows errors so it
  // never fails the submission
  if (lostFirstPlaceActivity) {
    await prependActivity(lostFirstPlaceActivity.loserId, lostFirstPlaceActivity.activity);
  }

  return { success: true, scoreId, isRanked };
}

export { submitScore };
