// A lightweight copy of the maps for rendering (without the note arrays)

import { useMemo } from 'react';
import { sortDifficultiesByStarRating } from '../../core/systems/maps/mapSorting';
import type { DifficultyMeta } from '../../core/systems/maps/mapParts';
import type { SelectionMap } from './selectionScope';

export type RenderDifficulty = Pick<DifficultyMeta,
  'diffId' | 'name' | 'starRating' | 'starRatingNC' | 'starRatingHT' | 'overallDifficulty'
  | 'overallDifficultyNC' | 'overallDifficultyHT' | 'keyCount' | 'stats'>;

export type RenderMap = Pick<SelectionMap,
  'mapsetId' | 'songName' | 'artistName' | 'mapper' | 'duration' | 'previewTime' | 'bpm' | 'status'
  | 'tags' | 'hasVideo' | 'backgroundImage' | 'backgroundFiles' | 'downloadedAt'> & {
  difficulties: RenderDifficulty[];
};

export const useMapsForRender = (maps: readonly SelectionMap[]): RenderMap[] => {
  const mapsForRender = useMemo(() => {
    return maps.map((map): RenderMap => ({
      mapsetId: map.mapsetId,
      songName: map.songName,
      artistName: map.artistName,
      mapper: map.mapper,
      duration: map.duration,
      previewTime: map.previewTime,
      bpm: map.bpm,
      status: map.status,
      tags: map.tags,
      hasVideo: map.hasVideo,
      backgroundImage: map.backgroundImage,
      backgroundFiles: map.backgroundFiles,
      downloadedAt: map.downloadedAt,
      difficulties: (() => {
        const diffs = map.difficulties?.map((diff): RenderDifficulty => ({
          // The identity, so a row finds the real difficulty rather than trusting the order
          diffId: diff.diffId,
          name: diff.name,
          starRating: diff.starRating,
          starRatingNC: diff.starRatingNC,
          starRatingHT: diff.starRatingHT,
          // The loader's names (mapParts.ts), and the NC value works for DT too
          overallDifficulty: diff.overallDifficulty,
          overallDifficultyNC: diff.overallDifficultyNC,
          overallDifficultyHT: diff.overallDifficultyHT,
          keyCount: diff.keyCount,
          stats: diff.stats
        }));
        sortDifficultiesByStarRating(diffs);
        return diffs;
      })()
    }));
  }, [maps]);

  return mapsForRender;
};
