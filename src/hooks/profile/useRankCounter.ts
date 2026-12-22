// The TopBar's rank and PP counters, which count from the last value shown for each player
// So a score submitted during gameplay, when there's no TopBar, animates once it comes back

import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { rankQuery } from '../../core/query/rank';
import { animateValue } from '../../lib/utils/ui/animateValue';

interface ShownRank {
  rank: number | null;
  totalPP: number | null;
}

interface UseRankCounterResult {
  displayRank: number | null;
  displayPP: number | null;
  rankAnimationClass: string;
  ppAnimationClass: string;
}

const COUNTER_ANIMATION_MS = 1600;
// Long enough to read the old rank before it starts moving
const ANIMATION_DELAY_MS = 400;

// uid -> the { rank, totalPP } last shown, at module level so it outlives a TopBar unmount
const lastShown = new Map<string, ShownRank>();

export function useRankCounter(user: { uid: string } | null | undefined): UseRankCounterResult {
  const uid = user?.uid ?? null;
  const { data } = useQuery(rankQuery(uid));

  const [displayRank, setDisplayRank] = useState<number | null>(null);
  const [displayPP, setDisplayPP] = useState<number | null>(null);
  const [rankAnimationClass, setRankAnimationClass] = useState('');
  const [ppAnimationClass, setPPAnimationClass] = useState('');

  const rank = data?.rank ?? null;
  const totalPP = data?.totalPP ?? null;

  useEffect(() => {
    if (!uid) {
      setDisplayRank(null);
      setDisplayPP(null);
      return undefined;
    }

    const seen = lastShown.get(uid);
    const show = (value: ShownRank) => {
      setDisplayRank(value.rank);
      setDisplayPP(value.totalPP);
    };

    // Nothing has loaded yet, so show whatever was last shown, if anything
    if (!data) {
      if (seen) show(seen);
      return undefined;
    }

    const next: ShownRank = { rank, totalPP };
    const rankChanged = seen && seen.rank !== rank;
    const ppChanged = seen && seen.totalPP !== totalPP;
    if (!rankChanged && !ppChanged) {
      lastShown.set(uid, next);
      show(next);
      return undefined;
    }

    // lastShown moves only once the count starts, so a TopBar unmounted meanwhile animates next time
    show(seen!);
    const animateRank = rankChanged && seen!.rank && rank;
    const animatePP = ppChanged && seen!.totalPP && totalPP;
    let cancelCount: (() => void) | null = null;
    let clearClasses: (() => void) | null = null;

    const timer = setTimeout(() => {
      lastShown.set(uid, next);
      if (!animateRank && !animatePP) {
        show(next);
        return;
      }
      if (animateRank) setRankAnimationClass(rank! < seen!.rank! ? 'rank-up' : 'rank-down');
      if (animatePP) setPPAnimationClass(totalPP! > seen!.totalPP! ? 'pp-up' : 'pp-down');
      // A counter that changed from or to 0/null doesn't animate, so just show its value now
      if (!animateRank) setDisplayRank(rank);
      if (!animatePP) setDisplayPP(totalPP);

      const from = (animateRank ? seen!.rank : seen!.totalPP) as number;
      const to = (animateRank ? rank : totalPP) as number;
      cancelCount = animateValue({
        from,
        to,
        duration: COUNTER_ANIMATION_MS,
        onStep: (value: number) => {
          if (animateRank) {
            setDisplayRank(Math.round(value));
            // PP uses the same progress, so the two counters stay in step
            if (animatePP) {
              const progress = (value - from) / (to - from || 1);
              setDisplayPP(seen!.totalPP! + (totalPP! - seen!.totalPP!) * progress);
            }
          } else {
            setDisplayPP(value);
          }
        },
        onDone: () => {
          show(next);
          const t = setTimeout(() => {
            setRankAnimationClass('');
            setPPAnimationClass('');
          }, 200);
          clearClasses = () => clearTimeout(t);
        },
      });
    }, ANIMATION_DELAY_MS);

    return () => {
      clearTimeout(timer);
      cancelCount?.();
      clearClasses?.();
    };
    // data is only read for presence, and rank and totalPP are what actually change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, rank, totalPP, Boolean(data)]);

  return { displayRank, displayPP, rankAnimationClass, ppAnimationClass };
}
