// Shared because the submit path uses it to decide whether a score counts
// How each status looks is in src/constants/mapStatus.ts

// 'local' only exists on the client, it's never uploaded and never in the database
const MAP_STATUS = {
  RANKED: 'ranked',
  QUALIFIED: 'qualified',
  LOVED: 'loved',
  UNRANKED: 'unranked',
  CUSTOM: 'custom',
  LOCAL: 'local',
} as const;

export type MapStatus = typeof MAP_STATUS[keyof typeof MAP_STATUS];

// Other statuses have no board at all, which isn't the same as an empty one
const BOARD_STATUSES: readonly MapStatus[] = [
  MAP_STATUS.RANKED,
  MAP_STATUS.QUALIFIED,
  MAP_STATUS.LOVED,
];

const hasLeaderboard = (status: unknown): boolean => BOARD_STATUSES.includes(status as MapStatus);

// The status sync: the most maps one check takes, and the most changes one delta lists
// A delta that comes back full may have been cut off, so the client does a full check instead
const STATUS_CHECK_BATCH = 100;
const STATUS_CHANGES_LIMIT = 500;

export { MAP_STATUS, BOARD_STATUSES, hasLeaderboard, STATUS_CHECK_BATCH, STATUS_CHANGES_LIMIT };
