import { auth } from "./firebase";
import {
  signInWithPopup, signInWithCustomToken, GoogleAuthProvider, signOut, onAuthStateChanged,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, type Unsubscribe, type User
} from "firebase/auth";
import api from "./api";
import { desktop } from "./desktop";
import type { ApiError } from "./api";
import { queryClient } from "../query/queryClient";
import { keys } from "../query/keys";
import { USERNAME_REGEX } from "../../../shared/username";

// The signed-in player's users row (POST /getUser's `user`)
export interface AccountProfile {
  uid: string;
  username: string;
  country: string;
  region?: string;
  createdAt: string | null;
  isAdmin: boolean;
  profileDescription: string;
  profilePictureUrl: string | null;
}

// What spreading a Firebase User keeps: its own fields, not the methods on its prototype
type UserFields = Omit<User, 'delete' | 'getIdToken' | 'getIdTokenResult' | 'reload' | 'toJSON'>;

// The app-wide user object (toSessionUser)
export interface SessionUser extends UserFields {
  profile: AccountProfile | null;
  displayName: string;
  emailVerified: boolean;
  needsEmailVerification: boolean;
  profilePictureUrl: string | null;
  isProfileRateLimited?: boolean;
}

type AuthCallback = (user: SessionUser | null) => void;

// What a sign-in resolves to
export type SignInResult =
  | { user: User; profile: AccountProfile }
  | { user: User; needsProfileSetup: true; email: string | null }
  | { user: User; needsEmailVerification: true; email: string | null };

// POST /createOAuthUser
type CreateProfileResponse =
  | { success: true; username: string }
  | { success: true; user: AccountProfile; message: string };

// A Firebase Auth error, or anything else thrown during sign-in
interface AuthErrorLike {
  code?: string;
  message?: string;
}

// The live Firebase user for code fenced off from the SDK, shaped like its auth object
export const authSession = {
  get currentUser() { return auth.currentUser; },
};

export async function checkUsername(username: string): Promise<{ available: boolean }> {
  if (!USERNAME_REGEX.test(username || '')) return { available: false };

  try {
    return await api.post<{ available: boolean }>("/checkUsername", { username });
  } catch (error) {
    console.error(error);
    return { available: false };
  }
}

// Google won't show its sign-in page inside the desktop app, so there the player signs in
// in their own browser and the app trades the code it gets back for a sign-in
async function googleUser(): Promise<User> {
  if (desktop) {
    const { code, verifier } = await desktop.googleSignIn();
    const { token } = await api.post<{ token: string }>('/v2/desktop/redeem', { code, verifier });
    return (await signInWithCustomToken(auth, token)).user;
  }
  const provider = new GoogleAuthProvider();
  provider.addScope('profile');
  provider.addScope('email');
  return (await signInWithPopup(auth, provider)).user;
}

// The desktop app's sign-in page, in the player's own browser: signs in with Google and
// answers the one-time code the app trades for a sign-in
export async function desktopSignInCode(challenge: string): Promise<string> {
  await signInWithPopup(auth, new GoogleAuthProvider());
  const { code } = await api.post<{ code: string }>('/v2/desktop/sign-in-code', { challenge });
  return code;
}

export async function loginWithGoogle(): Promise<SignInResult> {
  try {
    const user = await googleUser();
    const profile = await getUserProfile(user.uid);
    if (!profile) return { user, needsProfileSetup: true, email: user.email || null };
    return { user, profile };
  } catch (error) {
    console.error(error);
    throw error;
  }
}

// The Firebase account is made straight away, but the database row only once the email is
// verified and the profile is set up
export async function signUpWithEmail(email: string, password: string): Promise<{ user: User; needsEmailVerification: true; email: string | null }> {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  try {
    await sendEmailVerification(cred.user);
  } catch (error) {
    // An unreachable account holds its address forever, so delete it here while the token's fresh
    try {
      await cred.user.delete();
    } catch (deleteError) {
      console.error(deleteError);
    }
    throw error;
  }
  return { user: cred.user, needsEmailVerification: true, email: cred.user.email };
}

// Returns the same shape as loginWithGoogle
export async function signInWithEmail(email: string, password: string): Promise<SignInResult> {
  const { user } = await signInWithEmailAndPassword(auth, email, password);

  // Stay signed in while unverified, since resending needs the session
  if (!user.emailVerified) {
    return { user, needsEmailVerification: true, email: user.email };
  }

  const profile = await getUserProfile(user.uid);
  if (!profile) return { user, needsProfileSetup: true, email: user.email };
  return { user, profile };
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) throw new Error("Not signed in");
  await sendEmailVerification(auth.currentUser);
}

// Upgrades the session once the email is verified, and every step here matters
// getIdToken(true) gets a fresh token instead of the one cached for 50 minutes
// onAuthStateChanged doesn't fire on reload(), so the user is refreshed by hand
export async function refreshVerificationStatus(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || user.emailVerified) return !!user?.emailVerified;

  await user.reload();
  if (!auth.currentUser?.emailVerified) return false;

  await auth.currentUser.getIdToken(true);
  api.clearTokenCache();

  forgetAccount(auth.currentUser.uid);
  await forceRefreshAuthUser();
  return true;
}

// Resolves even for unknown addresses, because of Firebase's enumeration protection
export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email);
}

export async function completeOAuthProfile(
  uid: string, username: string, country: string, profilePictureUrl: string | null = null, region: string | null = null,
): Promise<CreateProfileResponse> {
  if (!uid || !username || !country) {
    throw new Error("All fields are required");
  }

  try {
    // A "Profile already exists" response still counts as a success
    const result = await api.post<CreateProfileResponse>("/createOAuthUser", {
      uid,
      username,
      country,
      ...(profilePictureUrl && { profilePictureUrl }),
      ...(region && { region }),
    });

    // Picks up the new profile, which triggers navigation
    forgetAccount(uid);
    await forceRefreshAuthUser();

    return result;
  } catch (error) {
    console.error(error);
    throw error;
  }
}

export async function logout(): Promise<void> {
  const currentUser = auth.currentUser;

  if (currentUser) {
    const { presenceServiceRtdb: presenceService } = await import('./presenceServiceRtdb');
    await presenceService.cleanup();
  }

  await signOut(auth);

  if (currentUser?.uid) {
    const { rankCache } = await import('../query/rank');
    rankCache.clearUser(currentUser.uid);

    api.clearTokenCache();
  }
}

// The signed-in player's users row, under keys.user(uid) so invalidateUser marks it out of date
const CACHE_DURATION = 60000;

function forgetAccount(uid: string): void {
  queryClient.removeQueries({ queryKey: keys.account(uid) });
}

// The row, if it was read within CACHE_DURATION and nothing has invalidated it
function freshAccount(uid: string): AccountProfile | null | undefined {
  const state = queryClient.getQueryState<AccountProfile | null>(keys.account(uid));
  if (!state || state.data === undefined || state.isInvalidated) return undefined;
  return Date.now() - state.dataUpdatedAt < CACHE_DURATION ? state.data : undefined;
}

let currentAuthCallback: AuthCallback | null = null;

// A Firebase User's fields plus the profile
// `displayName` is OVERWRITTEN, so the sign-in provider's real name never shows as a player name
function toSessionUser(firebaseUser: User, profile: AccountProfile | null, extra: { isProfileRateLimited?: boolean } = {}): SessionUser {
  const signInProvider = firebaseUser.providerData?.[0]?.providerId;
  return {
    ...firebaseUser,
    profile,
    displayName: profile?.username || 'Guest',
    emailVerified: firebaseUser.emailVerified,
    // Only password accounts can be unverified, since OAuth providers vouch for the address
    needsEmailVerification: signInProvider === 'password' && !firebaseUser.emailVerified,
    profilePictureUrl: profile?.profilePictureUrl || null,
    ...extra
  };
}

export async function forceRefreshAuthUser(): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentAuthCallback) return;
  // Dropping the row first makes the read below go to the API
  forgetAccount(currentUser.uid);
  try {
    const profile = await getUserProfile(currentUser.uid);
    if (auth.currentUser?.uid !== currentUser.uid) return;
    currentAuthCallback(toSessionUser(currentUser, profile));
  } catch (error) {
    console.error(error);
  }
}

async function getUserProfile(uid: string): Promise<AccountProfile | null> {
  try {
    return await queryClient.fetchQuery<AccountProfile | null>({
      queryKey: keys.account(uid),
      staleTime: CACHE_DURATION,
      queryFn: async () => {
        try {
          return (await api.post<{ user: AccountProfile }>("/getUser", { uid })).user;
        } catch (error) {
          // No account yet (the server's 404), so cache that too
          if ((error as ApiError).status === 404) return null;
          throw error;
        }
      },
    });
  } catch (error) {
    if ((error as ApiError).status === 429) {
      // A failed fetch leaves the last row where it is
      const cached = queryClient.getQueryData<AccountProfile | null>(keys.account(uid));
      if (cached !== undefined) return cached;
      throw new Error("RATE_LIMITED");
    }
    // Any other API error, so don't assume the user doesn't exist
    console.error(error);
    throw error;
  }
}

export function subscribeToAuth(callback: AuthCallback): Unsubscribe {
  currentAuthCallback = callback;

  return onAuthStateChanged(auth, async (firebaseUser) => {
    if (!firebaseUser) {
      callback(null);
      return;
    }

    const cached = freshAccount(firebaseUser.uid);
    if (cached !== undefined) {
      callback(toSessionUser(firebaseUser, cached));
      return;
    }

    let profile: AccountProfile | null = null;
    let isProfileRateLimited = false;
    try {
      profile = await getUserProfile(firebaseUser.uid);
    } catch (error) {
      isProfileRateLimited = (error as Error).message === "RATE_LIMITED";
      if (isProfileRateLimited) profile = queryClient.getQueryData<AccountProfile | null>(keys.account(firebaseUser.uid)) || null;
      else console.error(error);
    }

    // A sign-out or another sign-in while the row loaded already reported its own user
    if (auth.currentUser?.uid !== firebaseUser.uid) return;
    callback(toSessionUser(firebaseUser, profile, { isProfileRateLimited }));
  });
}

// These map to ONE string on purpose, or the message would give away whether an account exists
const WRONG_LOGIN = 'Incorrect email or password';

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  'auth/popup-closed-by-user': 'Sign in cancelled',
  'auth/cancelled-popup-request': 'Another sign in is in progress',
  'auth/account-exists-with-different-credential': 'Account already exists with different sign in method',
  'auth/popup-blocked': 'Sign in popup was blocked',
  'auth/operation-not-allowed': 'Sign in is not enabled',
  'auth/unauthorized-domain': 'This domain is not authorized for OAuth operations',
  'auth/invalid-credential': WRONG_LOGIN,
  'auth/user-not-found': WRONG_LOGIN,
  'auth/wrong-password': WRONG_LOGIN,
  'auth/user-disabled': 'This account has been disabled',
  'auth/network-request-failed': 'Network error',
  'auth/invalid-email': 'That email address does not look right',
  'auth/missing-email': 'Enter an email address',
  'auth/missing-password': 'Enter a password',
  'auth/weak-password': 'Password must be at least 6 characters',
  'auth/email-already-in-use': 'An account already exists for that email',
  'auth/too-many-requests': 'Too many attempts. Wait a moment and try again',
  'auth/requires-recent-login': 'Please sign in again to continue',
  'auth/user-token-expired': 'Your session expired. Please sign in again',
  'auth/internal-error': 'Something went wrong. Please try again'
};

export function getAuthErrorMessage(error: AuthErrorLike): string {
  const known = error.code && AUTH_ERROR_MESSAGES[error.code];
  if (known) return known;
  // An unmapped code's message is literally "Firebase: Error (auth/xxx).", so never show it
  if (error.code?.startsWith('auth/')) return 'Something went wrong';
  return error.message || 'Something went wrong';
}
