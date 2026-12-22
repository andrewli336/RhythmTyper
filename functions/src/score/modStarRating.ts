// The star rating a play gets recorded with
import { speedModsOf } from "../../../shared/scoring/odCalculations";

interface StarRatings {
  starRating?: number | null;
  starRatingNC?: number | null;
  starRatingHT?: number | null;
}

// profile/recommendedLevel.ts picks the rating the same way in SQL
function getModAdjustedStarRating(difficultyData: StarRatings, mods: unknown): number {
  const { fast, slow } = speedModsOf(Array.isArray(mods) ? mods : []);

  if (fast && difficultyData.starRatingNC) {
    return difficultyData.starRatingNC;
  }
  if (slow && difficultyData.starRatingHT) {
    return difficultyData.starRatingHT;
  }
  return difficultyData.starRating || 1;
}

export { getModAdjustedStarRating };
