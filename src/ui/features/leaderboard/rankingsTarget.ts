// The rankings page a clicked rank is on, scrolled to the player
// The board stops at 500, so a rank past that, or no rank, opens the first page

const RANKINGS_PAGE_SIZE = 50;
const RANKINGS_MAX_RANK = 500;

function rankingsPageOf(rank: number | null | undefined): number | null {
  if (!Number.isInteger(rank) || rank! < 1 || rank! > RANKINGS_MAX_RANK) return null;
  return Math.ceil(rank! / RANKINGS_PAGE_SIZE);
}

// focusAt tells clicks apart, so clicking the same rank again scrolls to it again while the
// rankings are open
interface RankingsTargetArgs {
  rank: number | null | undefined;
  userId: string | null | undefined;
  country?: string | null;
  now?: number;
}

// A type alias so it fits NavigationParams' index signature
type RankingsTarget = {
  country?: string;
  page?: number;
  focusUserId?: string;
  focusAt?: number;
};

export function rankingsTarget({ rank, userId, country = null, now = Date.now() }: RankingsTargetArgs): RankingsTarget {
  const params: RankingsTarget = country && country !== 'all' ? { country } : {};
  const page = rankingsPageOf(rank);
  if (page === null || !userId) return params;
  return { ...params, page, focusUserId: userId, focusAt: now };
}
