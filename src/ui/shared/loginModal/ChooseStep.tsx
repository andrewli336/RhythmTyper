import { MODES, type Mode } from './modes';
import styles from '../LoginModal.module.css';

// The first step: sign in with Google, or go on to the email forms
interface ChooseStepProps {
  loading: boolean;
  onGoogleLogin: () => void;
  goTo: (mode: Mode) => void;
}

const ChooseStep = ({ loading, onGoogleLogin, goTo }: ChooseStepProps) => (
  <>
    <button
      className={styles.providerButton}
      onClick={onGoogleLogin}
      disabled={loading}
    >
      {loading ? 'Signing in...' : 'Continue with Google'}
    </button>

    {/* Goes to sign-in, since returning players do that
       every time and the form links to "Create an account" */}
    <button
      className={styles.providerButton}
      onClick={() => goTo(MODES.EMAIL_SIGN_IN)}
      disabled={loading}
    >
      Continue with email
    </button>
  </>
);

export default ChooseStep;
