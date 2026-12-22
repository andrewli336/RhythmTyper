import { useState, useEffect, useRef } from 'react';
import { checkUsername } from '../../core/services/auth';

// The profile step's live username check: debounced, one request every 2s, with a small cache
export type UsernameStatus = '' | 'available' | 'taken' | 'error';

export function useUsernameAvailability(username: string, isOpen: boolean) {
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>('');
  const [checkingUsername, setCheckingUsername] = useState(false);

  useEffect(() => {
    if (!isOpen) setUsernameStatus('');
  }, [isOpen]);

  const usernameCache = useRef(new Map<string, boolean>());
  const lastCheckTime = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const checkAvailability = async () => {
      if (!username || username.length < 3) {
        setUsernameStatus('');
        return;
      }

      if (usernameCache.current.has(username)) {
        setUsernameStatus(usernameCache.current.get(username) ? 'available' : 'taken');
        return;
      }

      // Unknown (which blocks submit) until this name is checked, once the rate limit allows
      setUsernameStatus('');
      const wait = lastCheckTime.current + 2000 - Date.now();
      if (wait > 0) {
        timer = setTimeout(checkAvailability, wait);
        return;
      }
      lastCheckTime.current = Date.now();

      setCheckingUsername(true);
      try {
        const result = await checkUsername(username);
        usernameCache.current.set(username, result.available);

        if (usernameCache.current.size > 50) {
          const firstKey = usernameCache.current.keys().next().value!;
          usernameCache.current.delete(firstKey);
        }
        // A reply for a name that's since been edited away shouldn't label the new one
        if (!cancelled) setUsernameStatus(result.available ? 'available' : 'taken');
      } catch {
        if (!cancelled) setUsernameStatus('error');
      } finally {
        if (!cancelled) setCheckingUsername(false);
      }
    };

    timer = setTimeout(checkAvailability, 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      setCheckingUsername(false);
    };
  }, [username]);

  return { usernameStatus, checkingUsername };
}
