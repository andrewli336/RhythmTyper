// A last-resort time limit for promises that have no timeout of their own
// It can't cancel the work, so prefer a real timeout such as fetch's AbortSignal

// Rejects if `promise` hasn't settled within `ms`
export function withDeadline<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => reject(new Error(`${label} exceeded ${ms}ms`)), ms);
  });
  // Clear it either way, otherwise a pending timer keeps the rejection alive
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timerId));
}
