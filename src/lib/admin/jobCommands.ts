// Watches and cleans up the recalculation jobs, which hold advisory locks (see adminDebug.ts)

import { adminRequest, hasArgs } from './adminCommon';

// A recalculation job the way /admin/jobs and /admin/listJobs send it
interface Job {
  id: string;
  type: string;
  status: string;
  createdAt?: string | null;
  progress?: { processed?: number; total?: number; failed?: number } | null;
  // A string like "42.0" while it runs
  progressPercent?: string | number | null;
  duration?: string | number | null;
  errors: { error: string }[];
}

const progressLine = ({ progress, progressPercent }: Pick<Job, 'progress' | 'progressPercent'>): string =>
  progress ? `${progress.processed || 0}/${progress.total || 0} (${progressPercent || 0}%)` : '-';

// With no jobId, it lists the recent jobs
async function checkJobStatus(jobId: string | null = null): Promise<Job | Job[]> {
  if (!jobId) return listRecentJobs();

  const job = await adminRequest<Job>(`/admin/jobs/${jobId}`);
  const failed = job.progress?.failed ? `, ${job.progress.failed} failed` : '';
  const duration = job.duration ? `, ${job.duration}` : '';
  console.log(`${job.type} ${job.status}: ${progressLine(job)}${failed}${duration}`);
  job.errors.forEach(({ error }) => console.error(error));
  if (job.status === 'pending' || job.status === 'failed') {
    console.log(`Delete it with adminDebug.deleteJob("${jobId}") and start it again`);
  }
  return job;
}

// type: 'pp_recalculation' | 'accuracy_recalculation' | 'star_recalculation'
async function listRecentJobs(type: string | null = null, limitCount = 10): Promise<Job[]> {
  const params = new URLSearchParams({ limit: String(limitCount) });
  if (type) params.set('type', type);
  const { jobs = [] } = await adminRequest<{ jobs?: Job[] }>(`/admin/listJobs?${params}`);
  if (jobs.length === 0) {
    console.log('No recalculation jobs found');
    return [];
  }
  console.table(jobs.map((job) => ({
    id: job.id, type: job.type, status: job.status,
    created: job.createdAt ? new Date(job.createdAt).toLocaleString() : '-',
    progress: progressLine(job),
  })));
  return jobs;
}

async function deleteJob(jobId: string): Promise<true | undefined> {
  if (!hasArgs('deleteJob("jobId")', jobId)) return;
  const { job } = await adminRequest<{ job: Job }>(`/admin/deleteJob/${jobId}`, { method: 'DELETE' });
  console.log(`Deleted ${job.status} ${job.type} job`);
  return true;
}

export { checkJobStatus, listRecentJobs, deleteJob };
