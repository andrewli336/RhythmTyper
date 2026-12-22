import { useEffect, useRef } from 'react';
import { authSession, refreshVerificationStatus, logout } from '../../core/services/auth';

// reload() uses a per-project quota, so poll slowly with a shared minimum gap between triggers
const POLL_MS = 5000;
const MIN_GAP_MS = 3000;

// At the app level, because people usually close LoginModal while they wait for the email
export function useEmailVerificationWatcher(enabled: boolean): void {
  const busy = useRef(false);
  const lastCheck = useRef(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;

    const check = async () => {
      if (busy.current || cancelled) return;
      if (Date.now() - lastCheck.current < MIN_GAP_MS) return;
      const user = authSession.currentUser;
      if (!user || user.emailVerified) return;

      busy.current = true;
      lastCheck.current = Date.now();
      try {
        await refreshVerificationStatus();
      } catch (error) {
        // Otherwise a deleted or disabled account would loop forever
        if ((['auth/user-token-expired', 'auth/user-not-found', 'auth/user-disabled'] as (string | undefined)[])
          .includes((error as { code?: string } | null)?.code)) {
          await logout();
        } else {
          console.error(error);
        }
      } finally {
        busy.current = false;
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') check().catch((error) => console.error(error));
    };

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    const timer = setInterval(check, POLL_MS);
    check().catch((error) => console.error(error));

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
      clearInterval(timer);
    };
  }, [enabled]);
}
