// Worker threads for work that must never block the server
// A timeout or a crashed worker rejects with `ErrorClass`
// The job's own errors are plain Errors
import { Worker, parentPort, type ResourceLimits } from "worker_threads";

// Running from source, in development or jest, a worker needs tsx's loader
// The compiled deploy doesn't
const TS_LOADER = __filename.endsWith(".ts") ? ["--require", "tsx/cjs"] : [];

interface Job<T> {
  message: unknown;
  timeoutMs: number;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

interface Slot<T> {
  worker: Worker;
  job: Job<T> | null;
  error: Error | null;
}

type WorkerReply<T> = { ok: true; value: T } | { ok: false; error: { message: string; stack?: string } };

interface WorkerPoolOptions {
  workerPath: string;
  size: number;
  timeoutMs: number;
  resourceLimits?: ResourceLimits;
  ErrorClass: new (message: string) => Error;
  name: string;
}

interface WorkerPool<T> {
  run(message: unknown, options?: { timeoutMs?: number }): Promise<T>;
  waiting(): number;
}

function createWorkerPool<T = unknown>({
  workerPath, size, timeoutMs: defaultTimeoutMs, resourceLimits, ErrorClass, name,
}: WorkerPoolOptions): WorkerPool<T> {
  const slots: Slot<T>[] = []; // job is the one that's running, or null
  const queue: Job<T>[] = []; // jobs waiting for a worker to free up

  // Settles the job exactly once, whichever of reply, timeout or exit comes first
  function settle(slot: Slot<T>, fn: (job: Job<T>) => void): void {
    const job = slot.job;
    if (!job) return;
    slot.job = null;
    if (job.timer) clearTimeout(job.timer);
    slot.worker.unref();
    fn(job);
  }

  function retire(slot: Slot<T>): void {
    const i = slots.indexOf(slot);
    if (i !== -1) slots.splice(i, 1);
  }

  function spawn(): Slot<T> {
    const worker = new Worker(workerPath, { resourceLimits, execArgv: [...process.execArgv, ...TS_LOADER] });
    const slot: Slot<T> = { worker, job: null, error: null };
    worker.on("message", (msg: WorkerReply<T>) => {
      settle(slot, (job) => {
        if (msg.ok) return job.resolve(msg.value);
        const error = new Error(msg.error.message);
        if (msg.error.stack) error.stack = msg.error.stack;
        job.reject(error);
      });
      dispatch();
    });
    // "error" always comes before "exit", and the job gets rejected there
    worker.on("error", (error: Error) => { slot.error = error; });
    worker.on("exit", (code: number) => {
      retire(slot);
      settle(slot, (job) => job.reject(new ErrorClass(
        `${name} worker died: ${slot.error ? slot.error.message : `exit code ${code}`}`)));
      dispatch();
    });
    // Idle workers shouldn't keep the process running, such as in scripts or jest
    worker.unref();
    slots.push(slot);
    return slot;
  }

  function dispatch(): void {
    while (queue.length) {
      const slot = slots.find((s) => !s.job) || (slots.length < size ? spawn() : null);
      if (!slot) return;
      const job = queue.shift()!;
      slot.job = job;
      slot.worker.ref();
      job.timer = setTimeout(() => {
        retire(slot);
        settle(slot, (j) => j.reject(new ErrorClass(
          `${name} timed out after ${job.timeoutMs}ms`)));
        void slot.worker.terminate();
        dispatch();
      }, job.timeoutMs);
      slot.worker.postMessage(job.message);
    }
  }

  function run(message: unknown, { timeoutMs = defaultTimeoutMs }: { timeoutMs?: number } = {}): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push({ message, timeoutMs, resolve, reject, timer: null });
      dispatch();
    });
  }

  return { run, waiting: () => queue.length };
}

// The worker's side, whose errors can be anything
// Formula code can throw things that aren't Errors
function serveJobs<M>(handle: (message: M) => unknown): void {
  parentPort!.on("message", (message: M) => {
    let reply: WorkerReply<unknown>;
    try {
      reply = { ok: true, value: handle(message) };
    } catch (error) {
      const e = error as { message?: unknown; stack?: string } | null | undefined;
      reply = { ok: false, error: { message: String(e && e.message !== undefined ? e.message : error), stack: e?.stack } };
    }
    parentPort!.postMessage(reply);
  });
}

export { createWorkerPool, serveJobs };
