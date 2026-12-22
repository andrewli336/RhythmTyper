import { filterVisibleLayerObjects } from '../compose/layerHelpers';
import type { TimingPoint } from '../../../../types/notes';
import type { Layered } from '../compose/layerHelpers';
import type { EditorDifficulty } from '../editorDocument';

// What test-play gets: every timing point has a time signature
type TestPlayDifficulty<D extends EditorDifficulty> = D & {
  starRating: number;
  timingPoints: (TimingPoint & { timeSignature: [number, number] })[];
};

// The open difficulty the way test-play sees it: hidden layers left out, the
// editor's star rating, and a time signature on every timing point
export function testPlayDifficulty<D extends EditorDifficulty>(
  difficulty: D, hiddenLayerIds: ReadonlySet<string> | null | undefined, starRating: number | null | undefined, timingPoints: readonly TimingPoint[]
): TestPlayDifficulty<D> {
  const visible = <T extends Layered>(arr: readonly T[] | undefined): T[] => filterVisibleLayerObjects(arr || [], difficulty.layersEnabled, hiddenLayerIds);
  return {
    ...difficulty,
    composedNotes: visible(difficulty.composedNotes),
    typingSections: visible(difficulty.typingSections),
    bursts: visible(difficulty.bursts),
    starRating: starRating || 0,
    timingPoints: timingPoints.map(tp => ({
      ...tp,
      timeSignature: tp.timeSignature || [4, 4]
    }))
  } as TestPlayDifficulty<D>;
}
