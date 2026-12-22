// For the seeded 10-note map (max score 3014), so judgment counts must add up to 10
import type { ScoreSubmission } from "../src/score/submission/submitScore";

interface MinimalReplay {
  inputs: { type: string; key: string; timestamp: number }[];
  metadata: Record<string, unknown>;
}

const minimalReplay = (extraMeta: Record<string, unknown> = {}): MinimalReplay => ({
  inputs: [{ type: "keydown", key: "a", timestamp: 1000 }],
  // The submit path reads metadata.isFailed from the ORIGINAL replayData, before it's cleaned up
  metadata: { version: 1, ...extraMeta },
});

// A submit body as the client sends it, where a test can override any part, even with bad values
interface FixtureScore extends ScoreSubmission {
  userId: string;
  username: string;
  accuracy: number;
}

const ssScore = (over: Partial<FixtureScore> = {}): FixtureScore => ({
  userId: "user1",
  username: "tester",
  mapId: "bm1",
  difficultyName: "Normal",
  score: 3000,
  accuracy: 100,
  maxCombo: 10,
  judgments: { perfect: 10, good: 0, ok: 0, miss: 0 },
  mods: [],
  replayData: minimalReplay(),
  ...over,
});

const bScore = (over: Partial<FixtureScore> = {}): FixtureScore =>
  ssScore({
    score: 2000,
    accuracy: 70,
    judgments: { perfect: 6, good: 3, ok: 0, miss: 1 },
    maxCombo: 6,
    ...over,
  });

export { minimalReplay, ssScore, bScore };
