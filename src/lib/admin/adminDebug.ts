/**
 * Admin console tools as window.adminDebug (dev builds), where changing data needs admin
 *
 * Formulas:
 * - checkCurrentFormulas(), listAllFormulas()
 * - setStarFormulaAndRecalculate(v), setPPFormulaAndRecalculate(v)
 * - setFormulasAndRecalculate(ppV, starV) - both, stars then pp
 * - createFormulaTemplate(type, v, name) - an empty 'pp' or 'starRating' formula
 * - recalculatePP(), recalculateAccuracy() - on the current formula
 *
 * Data (CSV downloads): getOnlineStats(), getTopPPScores(), getPPHistory()
 *
 * Moderation:
 * - banUser(uid), unbanUser(uid) - a soft ban
 * - deleteScore(scoreId), deleteMapComplete(mapsetId)
 * - grantRankManager(uid, "discordId"), revokeRankManager(uid), linkDiscordId(uid, "discordId")
 * - renameUser(uid, newName)
 * - deleteUser(uid, username) - everything theirs, for good
 * - recomputeStats({ dryRun }), repairFirstPlaces({ dryRun })
 * - listFlaggedPlayers({ status, limit }), reviewFlag(flagId, status), reviewUserFlags(uid, status)
 *
 * Jobs: checkJobStatus(jobId?), listRecentJobs(type?, limit?), deleteJob(jobId)
 */

import {
  checkCurrentFormulas, listAllFormulas,
  createFormulaTemplate, setStarFormulaAndRecalculate, setPPFormulaAndRecalculate,
  setFormulasAndRecalculate, recalculateAccuracy, recalculatePP
} from './formulaCommands';
import {
  getOnlineStats, getTopPPScores, getPPHistory
} from './dataCommands';
import {
  banUser, unbanUser, deleteScore, grantRankManager, revokeRankManager, linkDiscordId,
  renameUser, deleteUser, deleteMapComplete, recomputeStats, repairFirstPlaces,
  listFlaggedPlayers, reviewFlag, reviewUserFlags
} from './moderationCommands';
import { checkJobStatus, listRecentJobs, deleteJob } from './jobCommands';

const adminDebug = {
  checkCurrentFormulas, listAllFormulas, createFormulaTemplate,
  setStarFormulaAndRecalculate, setPPFormulaAndRecalculate, setFormulasAndRecalculate,
  recalculateAccuracy, recalculatePP,
  getOnlineStats, getTopPPScores, getPPHistory,
  banUser, unbanUser, deleteScore, deleteMapComplete, renameUser, deleteUser,
  grantRankManager, revokeRankManager, linkDiscordId, recomputeStats, repairFirstPlaces,
  listFlaggedPlayers, reviewFlag, reviewUserFlags,
  checkJobStatus, listRecentJobs, deleteJob,
};

declare global {
  interface Window {
    adminDebug?: typeof adminDebug;
  }
}

if (typeof window !== 'undefined' && __DEV__) {
  window.adminDebug = adminDebug;
}
