import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminQuery } from '../../core/query/profile';
import { subscribeToAuth } from '../../core/services/auth';
import { presenceServiceRtdb as presenceService } from '../../core/services/presenceServiceRtdb';
import { eventBus, EVENTS } from '../../lib/utils/eventBus';
import api from '../../core/services/api';
import { useEmailVerificationWatcher } from './useEmailVerificationWatcher';
import type { AccountProfile, SessionUser } from '../../core/services/auth';
import type { EventPayloads } from '../../lib/utils/eventBus';

interface UseAuthStateResult {
  user: SessionUser | null;
  loading: boolean;
  isAdmin: boolean;
}

// Presence, filled from the topbar endpoint because the users row has no up-to-date globalRank
// isCurrent stops a fetch that lands after a sign-out from writing presence again
async function initPresence(authUser: SessionUser, isCurrent: () => boolean) {
  const topbar = await api.getUserTopBarData(authUser.uid);
  if (!isCurrent()) return;
  // 'XX' means no country
  const country = topbar?.country || authUser.profile?.country;
  await presenceService.initializePresence(
    authUser.uid,
    authUser.profile?.username,
    {
      country: country && country !== 'XX' ? country : null,
      globalRank: topbar?.globalRank || null,
      profilePictureUrl: topbar?.profilePictureUrl || authUser.profile?.profilePictureUrl || authUser.profilePictureUrl || null
    }
  );
}

export function useAuthState(): UseAuthStateResult {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let authEvent = 0;
    const unsubscribe = subscribeToAuth(async (user) => {
      const event = ++authEvent;
      setLoading(false);

      setUser(user);
      // Branch on the profile, never the provider: no profile or unverified counts as a guest
      const playable = user && (user.profile || user.isProfileRateLimited) && !user.needsEmailVerification;
      // Nothing awaits this callback, so a presence failure has to stop here
      try {
        if (playable) await initPresence(user, () => event === authEvent);
        else await presenceService.cleanup();
      } catch (error) {
        console.error(error);
      }
    });

    const handleProfileUpdate = (data: EventPayloads['profile_updated']) => {
      setUser(prevUser => {
        if (!prevUser || data.userId !== prevUser.uid || !data.profilePictureUrl) return prevUser;
        return {
          ...prevUser,
          profile: { ...prevUser.profile, profilePictureUrl: data.profilePictureUrl } as AccountProfile,
          profilePictureUrl: data.profilePictureUrl
        };
      });
    };

    const unsubscribeProfile = eventBus.on(EVENTS.PROFILE_UPDATED, handleProfileUpdate);

    return () => {
      unsubscribeProfile();
      unsubscribe();
    };
  }, []);

  // Upgrade the session if they verify in another tab or on their phone
  useEmailVerificationWatcher(!!user?.needsEmailVerification);

  // Waits for the profile, since without one there's no users row to hold the flag
  const { data: adminData } = useQuery({
    ...adminQuery(user?.uid),
    enabled: Boolean(user?.uid && user?.profile),
  });
  const isAdmin = Boolean(user?.profile && adminData?.isAdmin);

  return { user, loading, isAdmin };
}
