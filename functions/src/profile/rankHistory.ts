// The daily snapshots plus a live point for today, so the graph ends on what the header shows

// A row already dated today (only a hand-run snapshot writes one) is replaced by the live one
interface RankPoint {
  date: string;
  rank: number | null;
  pp: number;
}

function withLivePoint<R extends { date: string }>(
  history: R[], { rank, pp, now = new Date() }: { rank: number | null; pp: number; now?: Date },
): (R | RankPoint)[] {
  const today = now.toISOString().slice(0, 10);
  const past = history.filter((row) => row.date < today);
  return [...past, { date: today, rank, pp }];
}

export { withLivePoint };
