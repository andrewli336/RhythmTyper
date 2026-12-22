import { authSession } from '../../../core/services/auth';

// The steps go choose, then emailSignIn or emailSignUp, then verifyEmail, then profileSetup
// Google sign-in goes straight to profileSetup, or closes for an existing user
export const MODES = {
  CHOOSE: 'choose',
  EMAIL_SIGN_IN: 'emailSignIn',
  EMAIL_SIGN_UP: 'emailSignUp',
  VERIFY_EMAIL: 'verifyEmail',
  PROFILE_SETUP: 'profileSetup',
  RESET_PASSWORD: 'resetPassword'
} as const;

export type Mode = typeof MODES[keyof typeof MODES];

export const TITLES: Record<Mode, string> = {
  [MODES.CHOOSE]: 'Sign in',
  [MODES.EMAIL_SIGN_IN]: 'Sign in',
  [MODES.EMAIL_SIGN_UP]: 'Create an account',
  [MODES.VERIFY_EMAIL]: 'Verify your email',
  [MODES.PROFILE_SETUP]: 'Complete your profile',
  [MODES.RESET_PASSWORD]: 'Reset password'
};

export const RESEND_COOLDOWN_SECONDS = 30;
export const MIN_PASSWORD_LENGTH = 6; // Firebase's own minimum

// Reopening at CHOOSE would leave a half-registered user stuck, so go by the live session
export function initialModeForCurrentUser(): Mode {
  const user = authSession.currentUser;
  if (!user) return MODES.CHOOSE;
  if (user.providerData?.[0]?.providerId === 'password' && !user.emailVerified) {
    return MODES.VERIFY_EMAIL;
  }
  return MODES.CHOOSE;
}
