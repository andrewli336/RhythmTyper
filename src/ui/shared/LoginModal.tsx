import { useState, useEffect, useRef, type FormEvent } from 'react';
import {
  loginWithGoogle, signUpWithEmail, signInWithEmail, resendVerificationEmail,
  sendPasswordReset, logout, completeOAuthProfile, getAuthErrorMessage, authSession,
  type SignInResult
} from '../../core/services/auth';
import { audioManager } from "../../core/managers/audioManager";
import { generateAvatar } from "../../core/rendering/avatarGenerator";
import { Icon } from './Icon';
import {
  type Mode, MODES, TITLES, RESEND_COOLDOWN_SECONDS, MIN_PASSWORD_LENGTH, initialModeForCurrentUser
} from './loginModal/modes';
import { useUsernameAvailability } from '../../hooks/auth/useUsernameAvailability';
import { useModalDismiss } from '../../hooks/useModalDismiss';
import ChooseStep from './loginModal/ChooseStep';
import EmailAuthForm from './loginModal/EmailAuthForm';
import VerifyEmailStep from './loginModal/VerifyEmailStep';
import ResetPasswordForm from './loginModal/ResetPasswordForm';
import ProfileSetupForm from './loginModal/ProfileSetupForm';
import styles from './LoginModal.module.css';

// The platform layer's user type, which the firebase-adapter fence keeps us from importing
type AuthUser = SignInResult['user'];
// Every field a sign-in result might have, so we can read them without narrowing
type SignInFields = SignInResult & { needsProfileSetup?: true; needsEmailVerification?: true; email?: string | null };
// A Firebase Auth error that was thrown, or anything else
type AuthError = { code?: string; message?: string } | null | undefined;

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const LoginModal = ({ isOpen, onClose }: LoginModalProps) => {
  const [mode, setMode] = useState<Mode>(MODES.CHOOSE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [oauthUser, setOauthUser] = useState<AuthUser | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  const [username, setUsername] = useState('');
  const [country, setCountry] = useState('');
  const [region, setRegion] = useState('');

  const clearMessages = () => {
    setError('');
    setSuccess('');
  };

  useEffect(() => {
    if (!isOpen) {
      setMode(MODES.CHOOSE);
      clearMessages();
      setOauthUser(null);
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setPendingEmail('');
      setResendCooldown(0);
      setUsername('');
      setCountry('');
      setRegion('');
    } else {
      setMode(initialModeForCurrentUser());
      setPendingEmail(authSession.currentUser?.email || '');
    }
  }, [isOpen]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => setResendCooldown((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  // useEmailVerificationWatcher updates authSession.currentUser, so this only moves the modal on
  useEffect(() => {
    if (!isOpen || mode !== MODES.VERIFY_EMAIL) return undefined;
    const timer = setInterval(() => {
      if (authSession.currentUser?.emailVerified) {
        setOauthUser(authSession.currentUser);
        clearMessages();
        setMode(MODES.PROFILE_SETUP);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen, mode]);

  const { usernameStatus, checkingUsername } = useUsernameAvailability(username, isOpen);

  const goTo = (next: Mode) => {
    audioManager.playButtonsound();
    clearMessages();
    setMode(next);
  };

  // Shows the message for half a second, then moves on, unless the modal has closed by then
  const finishTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (finishTimer.current) clearTimeout(finishTimer.current); }, []);
  const finish = (message: string, then: () => void) => {
    setSuccess(message);
    if (finishTimer.current) clearTimeout(finishTimer.current);
    finishTimer.current = setTimeout(then, 500);
  };

  // `onError` returns true when the caller handled a failure itself
  const runAuthAction = async (
    action: () => Promise<void>,
    { onError }: { onError?: (err: AuthError) => boolean } = {},
  ) => {
    setLoading(true);
    setError('');
    try {
      audioManager.playButtonsound();
      await action();
    } catch (err) {
      if (!onError?.(err as AuthError)) setError(getAuthErrorMessage(err as NonNullable<AuthError>));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = () => runAuthAction(async () => {
    const result: SignInFields = await loginWithGoogle();

    if (result.needsProfileSetup) {
      setOauthUser(result.user);
      setMode(MODES.PROFILE_SETUP);
    } else {
      // A hard reload is the reliable way to clear every cache
      finish('Login successful!', () => window.location.reload());
    }
  });

  const handleEmailSignUp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
      return;
    }

    return runAuthAction(async () => {
      const result = await signUpWithEmail(email.trim(), password);
      setPendingEmail(result.email || email.trim());
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setMode(MODES.VERIFY_EMAIL);
    }, {
      onError: (err: AuthError) => {
        // An abandoned signup keeps the address forever, so send them to sign-in with it filled in
        if (err?.code !== 'auth/email-already-in-use') return false;
        setPassword('');
        setConfirmPassword('');
        setMode(MODES.EMAIL_SIGN_IN);
        setError('An account already exists for that email. Sign in instead.');
        return true;
      }
    });
  };

  const handleEmailSignIn = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    return runAuthAction(async () => {
      const result: SignInFields = await signInWithEmail(email.trim(), password);

      if (result.needsEmailVerification) {
        setPendingEmail(result.email || email.trim());
        setMode(MODES.VERIFY_EMAIL);
      } else if (result.needsProfileSetup) {
        setOauthUser(result.user);
        setMode(MODES.PROFILE_SETUP);
      } else {
        finish('Login successful!', onClose);
      }
    });
  };

  const handleResend = () => {
    if (resendCooldown > 0) return;
    return runAuthAction(async () => {
      await resendVerificationEmail();
      setSuccess('Verification email sent');
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
    });
  };

  // Without this, the verify step is a trap, because you can't change an address you can't verify
  // A user without a profile has no sign-out button anywhere else
  const handleUseDifferentEmail = () => runAuthAction(async () => {
    const user = authSession.currentUser;
    if (user) {
      try {
        // Deleted rather than signed out, because an abandoned account keeps its address forever
        await user.delete();
      } catch (err) {
        // Firebase won't delete on an old session, but signing out still gets them out
        if ((err as AuthError)?.code !== 'auth/requires-recent-login') throw err;
      }
    }
    await logout();
    // logout() skips clearing the token cache when currentUser is already null, as it is after delete()
    (await import('../../core/services/api')).default.clearTokenCache();
    setPendingEmail('');
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setMode(MODES.CHOOSE);
  });

  const handlePasswordReset = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    return runAuthAction(async () => {
      try {
        await sendPasswordReset(email.trim());
      } catch (err) {
        // Enumeration protection succeeds for unknown addresses too, so only real errors end up here
        if ((err as AuthError)?.code === 'auth/invalid-email' || (err as AuthError)?.code === 'auth/too-many-requests') throw err;
        console.error(err);
      }
      // We always show this, or it would give away which addresses are registered
      setSuccess('A reset link has been sent');
    });
  };

  const handleProfileSetup = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (usernameStatus !== 'available' || !country) {
      setError('Please fill in all fields correctly');
      return;
    }
    return runAuthAction(async () => {
      const avatarDataUrl = await generateAvatar(username);
      await completeOAuthProfile(oauthUser!.uid, username, country, avatarDataUrl, region || null);
      // No reload needed, forceRefreshAuthUser() already updated the auth state
      finish('Profile created successfully!', onClose);
    });
  };

  // Closing during verification is fine, but once you reach the profile form you have to finish it
  const canDismiss = !loading && mode !== MODES.PROFILE_SETUP;
  const backdrop = useModalDismiss(isOpen, onClose, canDismiss);

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} {...backdrop}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        {canDismiss && (
          <button
            className={styles.closeButton}
            onClick={() => {
              audioManager.playButtonsound();
              onClose();
            }}
            disabled={loading}
          >
            <Icon name="close" />
          </button>
        )}

        <h2 className={styles.title}>{TITLES[mode]}</h2>

        {error && <div className={styles.error}>{error}</div>}
        {success && <div className={styles.success}>{success}</div>}

        <div className={styles.content}>
          {mode === MODES.CHOOSE && (
            <ChooseStep loading={loading} onGoogleLogin={handleGoogleLogin} goTo={goTo} />
          )}

          {(mode === MODES.EMAIL_SIGN_IN || mode === MODES.EMAIL_SIGN_UP) && (
            <EmailAuthForm
              mode={mode}
              email={email}
              setEmail={setEmail}
              password={password}
              setPassword={setPassword}
              confirmPassword={confirmPassword}
              setConfirmPassword={setConfirmPassword}
              loading={loading}
              onSubmit={mode === MODES.EMAIL_SIGN_UP ? handleEmailSignUp : handleEmailSignIn}
              goTo={goTo}
            />
          )}

          {mode === MODES.VERIFY_EMAIL && (
            <VerifyEmailStep
              pendingEmail={pendingEmail}
              resendCooldown={resendCooldown}
              loading={loading}
              onResend={handleResend}
              onUseDifferentEmail={handleUseDifferentEmail}
            />
          )}

          {mode === MODES.RESET_PASSWORD && (
            <ResetPasswordForm
              email={email}
              setEmail={setEmail}
              loading={loading}
              onSubmit={handlePasswordReset}
              goTo={goTo}
            />
          )}

          {mode === MODES.PROFILE_SETUP && (
            <ProfileSetupForm
              username={username}
              setUsername={setUsername}
              usernameStatus={usernameStatus}
              checkingUsername={checkingUsername}
              country={country}
              setCountry={setCountry}
              region={region}
              setRegion={setRegion}
              loading={loading}
              onSubmit={handleProfileSetup}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default LoginModal;
