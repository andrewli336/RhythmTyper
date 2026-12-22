// Opened in the player's own browser by the desktop app, at /desktop-sign-in?challenge=..&state=..
// Signs in with Google here, where Google allows it, then hands a one-time code back to the app
import { useState } from 'react';
import { desktopSignInCode } from '../../core/services/auth';
import styles from './DesktopSignInScreen.module.css';

type Step = 'ready' | 'working' | 'done' | 'failed';

const params = new URLSearchParams(window.location.search);
const challenge = params.get('challenge');
const state = params.get('state');

function DesktopSignInScreen() {
  const [step, setStep] = useState<Step>(challenge && state ? 'ready' : 'failed');

  // A click starts it, since browsers block a popup nobody asked for
  const signIn = async () => {
    setStep('working');
    try {
      const code = await desktopSignInCode(challenge!);
      window.location.href = `rhythmtyper://sign-in?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state!)}`;
      setStep('done');
    } catch (error) {
      console.error(error);
      setStep('failed');
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <h1 className={styles.title}>Sign in to the Rhythm Typer app</h1>
        {step === 'ready' && (
          <button className={styles.button} onClick={() => void signIn()}>Sign in with Google</button>
        )}
        {step === 'working' && <p className={styles.text}>Signing in…</p>}
        {step === 'done' && (
          <p className={styles.text}>Sign in successful!</p>
        )}
        {step === 'failed' && (
          <p className={styles.text}>That didn't work. Start again from the app's sign-in button.</p>
        )}
      </div>
    </div>
  );
}

export default DesktopSignInScreen;
