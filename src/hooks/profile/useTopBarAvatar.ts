import { useState, useEffect } from 'react';
import { generateAvatar } from "../../core/rendering/avatarGenerator";
import { eventBus, EVENTS, type EventPayloads } from "../../lib/utils/eventBus";
import type { SessionUser } from '../../core/services/auth';

// The TopBar's profile picture: the uploaded one, or an avatar generated from the username
export function useTopBarAvatar(user: SessionUser | null | undefined): string | null {
  const [generatedAvatar, setGeneratedAvatar] = useState<string | null>(null);
  const [profilePictureUrl, setProfilePictureUrl] = useState<string | null>(
    user?.profilePictureUrl || null
  );

  useEffect(() => {
    // Only the profile username, since the Firebase Auth fallbacks mean offline or no profile
    const username = user?.profile?.username;
    if (!username || profilePictureUrl || user.profilePictureUrl) {
      setGeneratedAvatar(null);
      return;
    }
    // An avatar for an earlier username that lands late shouldn't replace this one
    let cancelled = false;
    generateAvatar(username, 32).then(
      (avatar) => { if (!cancelled) setGeneratedAvatar(avatar); },
      (err) => console.error(err));
    return () => { cancelled = true; };
  }, [user, user?.profilePictureUrl, profilePictureUrl]);

  useEffect(() => {
    if (user?.profilePictureUrl) {
      setProfilePictureUrl(user.profilePictureUrl);
    } else if (!user) {
      setProfilePictureUrl(null);
    }
  }, [user, user?.profilePictureUrl]);

  useEffect(() => {
    const handleProfileUpdate = (data: EventPayloads['profile_updated']) => {
      if (user && data.userId === user.uid && data.profilePictureUrl) {
        setProfilePictureUrl(data.profilePictureUrl);
        setGeneratedAvatar(null);
      }
    };

    const unsubscribe = eventBus.on(EVENTS.PROFILE_UPDATED, handleProfileUpdate);
    return () => unsubscribe();
  }, [user]);

  // The event-bus update wins over the user prop, and a generated avatar is the fallback
  return profilePictureUrl || user?.profilePictureUrl || generatedAvatar;
}
