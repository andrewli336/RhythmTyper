// Admin moderation commands (bans, roles, Discord links, deletes, stat repairs), see adminDebug.ts

import api from '../../core/services/api';
import { isValidDiscordId } from '../../../shared/ids';
import { adminRequest, adminPost, hasArgs } from './adminCommon';

// Only the fields the console prints are typed here
interface BanResult {
  message: string;
  summary: { scoresRetained: number; firstPlacesReassigned: number };
}

interface RoleResult {
  username: string;
  discordId?: string;
}

interface DeleteScoreResult {
  summary: {
    scoreId: string;
    userId: string;
    mapId: string;
    difficulty: string;
    pp: number;
    score: number;
    newTotalPP?: number;
  };
  [key: string]: unknown;
}

interface RecomputeStatsResult {
  stats: { grades?: { samples?: unknown[] } } & Record<string, unknown>;
}

interface RepairFirstPlacesResult {
  stats: {
    total: number;
    dryRun: boolean;
    byVerdict: unknown;
    deleted?: number;
    retied?: number;
    filled?: number;
    rows?: unknown[];
    samples?: unknown[];
  };
}

interface RenameResult {
  oldUsername: string;
  username: string;
  mapsUpdated: number;
}

interface DeleteUserResult {
  username: string;
  userId: string;
  deleted: unknown;
  followUp: unknown;
}

type ReviewStatus = 'cleared' | 'confirmed';

interface FlaggedPlayerFlag {
  id: number;
  kind: string;
  details: unknown;
  mapsetId: string;
  difficultyName: string;
  scoreId: string | null;
  createdAt: string;
}

interface FlaggedPlayer {
  userId: string;
  username: string;
  flagCount: number;
  flags: FlaggedPlayerFlag[];
}

interface FlaggedPlayersResult {
  players: FlaggedPlayer[];
}

interface ReviewFlagsResult {
  updated: number;
}

// Soft ban: hidden everywhere, but the data's kept, and unbanUser undoes it
async function banUser(userId: string): Promise<BanResult | undefined> {
  if (!hasArgs('banUser("firebaseUid")', userId)) return;
  const result = await adminPost<BanResult>('/admin/banUser', { userId });
  console.log(`${result.message} (${result.summary.scoresRetained} scores hidden, ${result.summary.firstPlacesReassigned} #1s passed on)`);
  return result;
}

async function unbanUser(userId: string): Promise<BanResult | undefined> {
  if (!hasArgs('unbanUser("firebaseUid")', userId)) return;
  const result = await adminPost<BanResult>('/admin/unbanUser', { userId });
  console.log(`${result.message} (${result.summary.scoresRetained} scores back, ${result.summary.firstPlacesReassigned} #1s recomputed)`);
  return result;
}

// discordId must be a quoted string, because an unquoted
// number loses precision and breaks the bot's lookup
function validDiscordArgs(command: string, userId: string, discordId: unknown): boolean {
  const usage = `${command}("firebaseUid", "discordId")`;
  if (!hasArgs(usage, userId, discordId)) return false;
  if (isValidDiscordId(discordId)) return true;
  console.error(`discordId must be a quoted string: adminDebug.${usage}`);
  return false;
}

// RMs get isNominator too
async function grantRankManager(userId: string, discordId: string): Promise<RoleResult | undefined> {
  if (!validDiscordArgs('grantRankManager', userId, discordId)) return;
  const result = await adminPost<RoleResult>('/admin/grantRankManager', { userId, discordId });
  console.log(`${result.username} is now a Rank Manager`);
  return result;
}

// Keeps isNominator, whereas /revokerankperms removes everything
async function revokeRankManager(userId: string): Promise<RoleResult | undefined> {
  if (!hasArgs('revokeRankManager("firebaseUid")', userId)) return;
  const result = await adminPost<RoleResult>('/admin/revokeRankManager', { userId });
  console.log(`${result.username} is no longer a Rank Manager`);
  return result;
}

// Turns on Discord bot permissions for BNs/RMs who don't have a linked Discord
async function linkDiscordId(userId: string, discordId: string): Promise<RoleResult | undefined> {
  if (!validDiscordArgs('linkDiscordId', userId, discordId)) return;
  const result = await adminPost<RoleResult>('/admin/linkDiscordId', { userId, discordId });
  console.log(`Linked Discord ID ${result.discordId} to ${result.username}`);
  return result;
}

// Removes the mapset with its difficulties, scores and files
// Only admins or the map's creator can do this
async function deleteMapComplete(mapsetId: string): Promise<unknown> {
  if (!hasArgs('deleteMapComplete("mapsetId")', mapsetId)) return;
  const result = await api.deleteMap(mapsetId);
  console.log(`Deleted map ${mapsetId}`);
  return result;
}

// Removes one play and recomputes the player's bests
async function deleteScore(scoreId: string): Promise<DeleteScoreResult | undefined> {
  if (!hasArgs('deleteScore("scoreId")', scoreId)) return;
  const { summary, ...result } = await adminPost<DeleteScoreResult>('/admin/deleteScore', { scoreId });
  const total = summary.newTotalPP !== undefined ? `, their total is now ${summary.newTotalPP}pp` : '';
  console.log(`Deleted score ${summary.scoreId} (${summary.pp}pp${total})`);
  return { summary, ...result };
}

// Recomputes all the derived stats from the scores table
async function recomputeStats({ dryRun = false }: { dryRun?: boolean } = {}): Promise<RecomputeStatsResult> {
  const result = await adminPost<RecomputeStatsResult>('/admin/recomputeStats', { dryRun });
  console.log(result.stats);
  if (result.stats.grades?.samples?.length) console.table(result.stats.grades.samples);
  return result;
}

// Checks first_places against the live boards, and only reports unless given { dryRun: false }
// It never rewrites a real row's achieved_at, and never empties the table partway through
async function repairFirstPlaces({ dryRun = true }: { dryRun?: boolean } = {}): Promise<RepairFirstPlacesResult> {
  const result = await adminPost<RepairFirstPlacesResult>('/admin/repairFirstPlaces', { dryRun });
  const s = result.stats;
  const changes = s.dryRun ? 'dry run' : `${s.deleted} deleted, ${s.retied} re-tied, ${s.filled} filled`;
  console.log(`${s.total} rows checked (${changes})`, s.byVerdict);
  const samples = s.rows ?? s.samples ?? [];
  if (samples.length) console.table(samples);
  return result;
}

// Renames a player, keeping the old name reserved and marking
// their maps changed so clients pick up the new mapper name
async function renameUser(userId: string, newUsername: string): Promise<RenameResult | undefined> {
  if (!hasArgs('renameUser("firebaseUid", "NewName")', userId, newUsername)) return;
  const result = await adminPost<RenameResult>('/admin/renameUser', { userId, newUsername });
  console.log(`Renamed ${result.oldUsername} to ${result.username} (${result.mapsUpdated} maps)`);
  return result;
}

// Deletes a player's account and everything that's theirs, and it can't be undone
// The username must match exactly, as a check that the uid is right
// The server refuses while they hold a role, a live map or a nomination
async function deleteUser(userId: string, username: string): Promise<DeleteUserResult | undefined> {
  if (!hasArgs('deleteUser("firebaseUid", "TheirUsername")', userId, username)) return;
  if (!window.confirm(`Delete ${username} and all their data for good?`)) {
    console.log('Cancelled');
    return;
  }
  const result = await adminPost<DeleteUserResult>('/admin/deleteUser', { userId, confirmUsername: username });
  console.log(`Deleted ${result.username}, finish any follow-up with an error by hand`);
  console.table(result.deleted);
  console.table(result.followUp);
  return result;
}

// lists accounts with flags in the requested status
async function listFlaggedPlayers({
  status = 'pending', limit = 50
}: { status?: string; limit?: number } = {}): Promise<FlaggedPlayersResult> {
  const result = await adminRequest<FlaggedPlayersResult>(
    `/admin/flaggedPlayers?status=${encodeURIComponent(status)}&limit=${encodeURIComponent(String(limit))}`);
  const rows = result.players.flatMap(player => player.flags.map(flag => ({
    userId: player.userId, username: player.username, flagCount: player.flagCount,
    flagId: flag.id, kind: flag.kind, scoreId: flag.scoreId ?? '-', mapId: flag.mapsetId,
    difficulty: flag.difficultyName, createdAt: flag.createdAt, details: JSON.stringify(flag.details),
  })));
  if (rows.length) console.table(rows);
  else console.log(`No ${status} flags`);
  return result;
}

function validStatus(command: string, status: unknown): status is ReviewStatus {
  if (status === 'cleared' || status === 'confirmed') return true;
  console.error(`status must be "cleared" or "confirmed": adminDebug.${command}(...)`);
  return false;
}

// confirming only records the verdict; deletion stays in deleteScore
async function reviewFlag(flagId: number, status: string): Promise<ReviewFlagsResult | undefined> {
  if (!hasArgs('reviewFlag(flagId, "confirmed")', flagId, status)) return;
  if (!validStatus('reviewFlag', status)) return;
  const result = await adminPost<ReviewFlagsResult>('/admin/reviewPlayerFlags', { flagId, status });
  console.log(`Reviewed ${result.updated} flag${result.updated === 1 ? '' : 's'}`);
  return result;
}

async function reviewUserFlags(userId: string, status: string): Promise<ReviewFlagsResult | undefined> {
  if (!hasArgs('reviewUserFlags("firebaseUid", "confirmed")', userId, status)) return;
  if (!validStatus('reviewUserFlags', status)) return;
  const result = await adminPost<ReviewFlagsResult>('/admin/reviewPlayerFlags', { userId, status });
  console.log(`Reviewed ${result.updated} flag${result.updated === 1 ? '' : 's'} for ${userId}`);
  return result;
}

export {
  banUser, unbanUser, deleteScore, grantRankManager, revokeRankManager, linkDiscordId,
  renameUser, deleteUser, deleteMapComplete, recomputeStats, repairFirstPlaces,
  listFlaggedPlayers, reviewFlag, reviewUserFlags
};
