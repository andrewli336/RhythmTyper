// Requests go through api.fetchRaw (base URL, token, offline
// check) because the console prints the server's own refusal

import api from '../../core/services/api';

interface AdminRequestOptions {
  method?: string;
  body?: unknown;
}

// The parsed body, or it throws with the server's error
export async function adminRequest<T>(path: string, { method = 'GET', body }: AdminRequestOptions = {}): Promise<T> {
  const res: Response = await api.fetchRaw(path, body === undefined ? { method } : { method, body: JSON.stringify(body) });
  const result: unknown = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((result as { error?: string }).error || `HTTP ${res.status}`);
  return result as T;
}

export const adminPost = <T>(path: string, body: Record<string, unknown> = {}): Promise<T> =>
  adminRequest<T>(path, { method: 'POST', body });

// Logs the usage line and returns false if an argument is missing
export function hasArgs(usage: string, ...values: unknown[]): boolean {
  if (values.every((v) => v !== undefined && v !== null && v !== '')) return true;
  console.error(`Usage: adminDebug.${usage}`);
  return false;
}

// "v2.0.0" and "2.0.0" both mean version 2.0.0
export const bareVersion = (version: string): string => version.replace('v', '');

export function logJobStarted(label: string, jobId: string): void {
  console.log(`${label} started, follow it with adminDebug.checkJobStatus("${jobId}")`);
}
