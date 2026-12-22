// The worker thread that judges replays, one at a time
import { serveJobs } from "../workerPool";
import { loadJudge, judgeStoredReplay, type StoredReplayJob } from "./replayJudge";

serveJobs((job: StoredReplayJob) => {
  const loaded = loadJudge();
  if (!loaded) throw new Error("the headless judge bundle is not built");
  const started = performance.now();
  const result = judgeStoredReplay(loaded.judge, job);
  return { ...result, version: loaded.version, durationMs: Math.round(performance.now() - started) };
});
