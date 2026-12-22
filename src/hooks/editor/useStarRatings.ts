import { useState, useEffect, useRef } from 'react';
import { calculateStarRatingOffThread, calculatePPOffThread } from "../../core/systems/formulas/formulaWorkerClient";
import { countedNotes } from "../../core/systems/notes/blocks";
import { calculateDrainTime } from "../../core/systems/maps/mapLength";
import { playableLengthSeconds } from "../../../shared/mapLength";
import type { EditorDifficulty, EditorMapData } from "../../core/systems/editor/editorDocument";
import type { StarRatings } from "../../core/systems/editor/setup/difficultySortHelpers";

// Keyed by difficulty id, with no entry until a difficulty is rated
export type DifficultyValues = Record<string, number | undefined>;

interface RatedDifficulty {
  notes: EditorDifficulty['composedNotes'];
  typingSections: EditorDifficulty['typingSections'];
  bursts: EditorDifficulty['bursts'];
  overallDifficulty: EditorDifficulty['overallDifficulty'];
  result: { rating: number; maxPP: number; drainTime: number };
}

// Edits come in bursts, so re-rating waits for a pause (except the first rating after load)
const RERATE_DELAY_MS = 400;

// Re-rates only the difficulties whose notes, bursts, sections or OD are new objects
// It runs in a worker because the formulas slow down with roughly the square of the note count
export function useStarRatings(mapData: EditorMapData) {
  const [starRatings, setStarRatings] = useState<StarRatings>({});
  const [maxPPValues, setMaxPPValues] = useState<DifficultyValues>({});
  const [drainTimes, setDrainTimes] = useState<DifficultyValues>({});

  const ratedRef = useRef(new Map<string, RatedDifficulty>());

  useEffect(() => {
    const difficulties = Object.entries(mapData.difficulties || {});
    const rated = ratedRef.current;
    const isCurrent = (id: string, diff: EditorDifficulty) => {
      const entry = rated.get(id);
      return !!entry && entry.notes === diff.composedNotes && entry.typingSections === diff.typingSections &&
        entry.bursts === diff.bursts && entry.overallDifficulty === diff.overallDifficulty;
    };

    const publish = () => {
      const ratings: StarRatings = {}, pps: DifficultyValues = {}, drains: DifficultyValues = {};
      for (const [id] of difficulties) {
        const result = rated.get(id)?.result;
        if (!result) continue;
        ratings[id] = result.rating;
        pps[id] = result.maxPP;
        drains[id] = result.drainTime;
      }
      setStarRatings(ratings);
      setMaxPPValues(pps);
      setDrainTimes(drains);
    };

    const stale = difficulties.filter(([id, diff]) => !isCurrent(id, diff));
    if (stale.length === 0) {
      // A difficulty was removed or renamed, so drop it from what's shown
      publish();
      return;
    }

    let cancelled = false;
    const rate = async () => {
      for (const [id, diff] of stale) {
        if (cancelled) return;
        const notes = diff.composedNotes || [];
        const typingSections = diff.typingSections || [];
        // Only what the server's formulas get, since everything we send is structured-cloned
        const difficulty = { notes, typingSections, overallDifficulty: diff.overallDifficulty };
        // The formulas never see a burst, but the server's length (and so the duration
        // they get) runs from the first object to the last, bursts included
        const timed = [...notes, ...(diff.bursts || [])];
        const metadata = { duration: playableLengthSeconds(timed, typingSections, 1) };

        let rating = 0, maxPP = 0;
        try {
          rating = await calculateStarRatingOffThread(difficulty, metadata, []); // No mods in the editor
          if (cancelled) return;
          maxPP = await calculatePPOffThread({
            difficulty,
            metadata,
            accuracy: 100,
            judgments: { perfect: countedNotes(notes).length, good: 0, ok: 0, miss: 0 },
            mods: []
          });
        } catch (error) {
          console.error(error);
        }
        const drainTime = calculateDrainTime(timed, typingSections);

        rated.set(id, {
          notes: diff.composedNotes,
          typingSections: diff.typingSections,
          bursts: diff.bursts,
          overallDifficulty: diff.overallDifficulty,
          result: { rating, maxPP, drainTime }
        });
      }
      if (!cancelled) publish();
    };

    const timer = setTimeout(rate, rated.size === 0 ? 0 : RERATE_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mapData.difficulties]);

  return {
    starRatings, maxPPValues, drainTimes
  };
}
