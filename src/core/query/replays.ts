// A stored replay never changes once it's submitted, so one read lasts the whole session
import api from '../services/api';

// The score page reads the server's answer (core/systems/replays)
export const replayQuery = (replayHash: string) => ({
  queryKey: ['replay', replayHash] as const,
  staleTime: Infinity,
  queryFn: (): Promise<unknown> => api.get(`/getReplay/${replayHash}`),
});
