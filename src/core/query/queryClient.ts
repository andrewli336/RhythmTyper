// The one cache for server data
// It doesn't refetch when the window gets focus, since screens refresh on navigation and writes
// It doesn't retry either, since the API client already retries GETs that are safe to repeat
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});
