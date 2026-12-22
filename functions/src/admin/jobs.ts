// recalculation_jobs rows, shaped for adminDebug's checkJobStatus/listRecentJobs
import type { PoolClient } from "pg";
import { pool } from "../db/pool";
import { iso } from "../http/iso";

type JobStatus = "pending" | "running" | "completed" | "failed";

export interface JobProgress {
  total?: number;
  processed?: number;
  [field: string]: unknown;
}

interface JobRow {
  id: string;
  type: string;
  status: JobStatus;
  config: Record<string, unknown> | null;
  progress: JobProgress | null;
  error: string | null;
  created_by: string | null;
  created_at: Date | null;
  completed_at: Date | null;
}

interface JobFields {
  status?: JobStatus;
  progress?: JobProgress;
  error?: string | null;
  completed?: boolean;
}

async function createJob(id: string, type: string, createdBy: string, config: object = {}): Promise<string> {
  await pool.query(
    `INSERT INTO recalculation_jobs (id, type, status, config, progress, created_by)
     VALUES ($1, $2, 'pending', $3, '{}', $4)`,
    [id, type, JSON.stringify(config), createdBy]);
  return id;
}

async function updateJob(id: string, fields: JobFields): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [id];
  if (fields.status) { params.push(fields.status); sets.push(`status = $${params.length}`); }
  if (fields.progress) { params.push(JSON.stringify(fields.progress)); sets.push(`progress = $${params.length}`); }
  if (fields.error !== undefined) { params.push(fields.error); sets.push(`error = $${params.length}`); }
  if (fields.completed) sets.push(`completed_at = now()`);
  if (!sets.length) return;
  await pool.query(`UPDATE recalculation_jobs SET ${sets.join(", ")} WHERE id = $1`, params);
}

function toFrontend(row: JobRow) {
  const progress: JobProgress = row.progress || {};
  const created = row.created_at;
  const completed = row.completed_at;
  const pct = progress.total
    ? Math.min(100, (progress.processed! / progress.total) * 100).toFixed(1)
    : (row.status === "completed" ? "100.0" : 0);
  let duration: string | null = null;
  if (created) {
    const end = completed || new Date();
    duration = `${Math.round((end.getTime() - created.getTime()) / 1000)}s`;
  }
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    createdAt: iso(created),
    completedAt: iso(completed),
    config: row.config || {},
    progress,
    progressPercent: pct,
    duration,
    errors: row.error ? [{ error: row.error }] : [],
  };
}

type JobView = ReturnType<typeof toFrontend>;

async function getJob(id: string): Promise<JobView | null> {
  const { rows } = await pool.query<JobRow>(`SELECT * FROM recalculation_jobs WHERE id = $1`, [id]);
  return rows.length ? toFrontend(rows[0]) : null;
}

async function listJobs(type: string | null | undefined, limit: number): Promise<JobView[]> {
  const params: unknown[] = [];
  let where = "";
  if (type) { params.push(type); where = `WHERE type = $1`; }
  params.push(limit);
  const { rows } = await pool.query<JobRow>(
    `SELECT * FROM recalculation_jobs ${where}
     ORDER BY created_at DESC LIMIT $${params.length}`, params);
  return rows.map(toFrontend);
}

async function deleteJob(id: string): Promise<Pick<JobRow, "id" | "type" | "status"> | null> {
  const { rows } = await pool.query<Pick<JobRow, "id" | "type" | "status">>(
    `DELETE FROM recalculation_jobs WHERE id = $1 RETURNING id, type, status`, [id]);
  return rows[0] || null;
}

// A pooled connection holding the recalc lock, or null if something else has it
async function tryRecalcLock(): Promise<PoolClient | null> {
  const client = await pool.connect();
  try {
    const { rows } = await client.query<{ ok: boolean }>(
      `SELECT pg_try_advisory_lock(hashtext('admin-recalc')) AS ok`);
    if (rows[0].ok) return client;
    client.release();
    return null;
  } catch (error) {
    client.release(error as Error);
    throw error;
  }
}

// Only one recalc runs at a time, using a session advisory lock
// A connection that fails to unlock is destroyed, not returned to the pool
// The background part must never reject unhandled, because that exits Node
async function runJob(id: string, fn: () => Promise<unknown>): Promise<boolean> {
  const client = await tryRecalcLock();
  if (!client) {
    await updateJob(id, { status: "failed", error: "Another recalculation is already running", completed: true });
    return false;
  }
  (async () => {
    try {
      await updateJob(id, { status: "running" });
      await fn();
      await updateJob(id, { status: "completed", completed: true });
    } catch (error) {
      console.error(error);
      await updateJob(id, { status: "failed", error: (error as Error).message, completed: true })
        .catch((e: unknown) => console.error(e));
    } finally {
      try {
        await client.query(`SELECT pg_advisory_unlock(hashtext('admin-recalc'))`);
        client.release();
      } catch (error) {
        console.error(error);
        client.release(error as Error);
      }
    }
  })().catch((error: unknown) => console.error(error));
  return true;
}

// At boot, fails rows a restart left 'running', but only while nothing holds the recalc lock
async function failInterruptedJobs(): Promise<number | null | undefined> {
  const { locked, result } = await withRecalcLock(async () => (await pool.query(
    `UPDATE recalculation_jobs
     SET status = 'failed', error = 'Interrupted by a server restart', completed_at = now()
     WHERE status IN ('pending', 'running')`)).rowCount);
  return locked ? result : 0;
}

// Runs fn inline under runJob's lock, with the same connection rule
async function withRecalcLock<T>(fn: () => Promise<T>): Promise<{ locked: false; result?: undefined } | { locked: true; result: T }> {
  const client = await tryRecalcLock();
  if (!client) {
    return { locked: false };
  }
  try {
    return { locked: true, result: await fn() };
  } finally {
    try {
      await client.query(`SELECT pg_advisory_unlock(hashtext('admin-recalc'))`);
      client.release();
    } catch (error) {
      console.error(error);
      client.release(error as Error);
    }
  }
}

export {
  createJob, updateJob, getJob, listJobs, deleteJob, runJob, failInterruptedJobs, withRecalcLock,
};
