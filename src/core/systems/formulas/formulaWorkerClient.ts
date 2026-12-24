// Requests run one at a time, so each timeout only covers its own run
// A formula that throws gives 0
// A missing source, a timeout or a dead worker rejects, and the worker gets replaced
// The timeout is generous because the formulas take roughly quadratic time

// Inlined, since a separate file couldn't load offline or after a deploy replaced it
import FormulaWorker from './formula.worker?worker&inline';
import { getStarRatingFormulaSource, getPPFormulaSource } from './calculator';
import { withDeadline } from '../../../lib/utils/withDeadline';
import type { ModRef } from '../../../../shared/types';
import type { FormulaRequestKind, FormulaWorkerReply, FormulaWorkerRequest } from './formula.worker';
import type { FormulaDifficulty, FormulaMetadata, PPParams } from './ppScoreData';

interface QueuedRequest {
  id: number;
  kind: FormulaRequestKind;
  code: string | null;
  args: FormulaWorkerRequest['args'];
  resolve: (value: number) => void;
  reject: (error: Error) => void;
  timer?: ReturnType<typeof setTimeout>;
}

const SOURCE_DEADLINE_MS = 12000;
const RUN_TIMEOUT_MS = 120000;

let worker: Worker | null = null;
let nextId = 0;
const queue: QueuedRequest[] = [];
let running: QueuedRequest | null = null;

const finish = (settle: (request: QueuedRequest) => void): void => {
  const request = running!;
  running = null;
  clearTimeout(request.timer);
  settle(request);
  runNext();
};

// A timeout or a crash means that worker is done, and the next request gets a new one
const failRunning = (error: Error): void => {
  worker?.terminate();
  worker = null;
  if (running) finish(({ reject }) => reject(error));
};

const getWorker = (): Worker => {
  if (!worker) {
    worker = new FormulaWorker();
    worker.onmessage = ({ data }: MessageEvent<FormulaWorkerReply>) => {
      const { id, value, error } = data as { id: number; value?: number; error?: string };
      if (running?.id !== id) return;
      if (error) console.warn(error);
      finish(({ resolve }) => resolve(error || !Number.isFinite(value) ? 0 : value!));
    };
    worker.onerror = (event) => {
      console.error(event);
      failRunning(new Error('Formula worker failed'));
    };
  }
  return worker;
};

function runNext(): void {
  if (running || queue.length === 0) return;
  running = queue.shift()!;
  running.timer = setTimeout(() => failRunning(new Error(`Formula run exceeded ${RUN_TIMEOUT_MS}ms`)), RUN_TIMEOUT_MS);
  const { id, kind, code, args } = running;
  getWorker().postMessage({ id, kind, code, args } as FormulaWorkerRequest);
}

const request = (kind: FormulaRequestKind, code: string | null, args: FormulaWorkerRequest['args']): Promise<number> => new Promise((resolve, reject) => {
  queue.push({ id: nextId++, kind, code, args, resolve, reject });
  runNext();
});

// Pass only { notes, typingSections, overallDifficulty }, since anything more gets cloned for nothing
export async function calculateStarRatingOffThread(difficulty: FormulaDifficulty, metadata: FormulaMetadata, mods: readonly ModRef[] = []): Promise<number> {
  const { code } = await withDeadline(getStarRatingFormulaSource(), SOURCE_DEADLINE_MS, 'Star rating formula');
  return request('starRating', code, [difficulty, metadata, mods]);
}

export async function calculatePPOffThread(params: PPParams): Promise<number> {
  const { code } = await withDeadline(getPPFormulaSource(), SOURCE_DEADLINE_MS, 'PP formula');
  return request('pp', code, [params]);
}
