import { LinkButton } from './EmailAuthForm';
import styles from '../LoginModal.module.css';

interface VerifyEmailStepProps {
  pendingEmail: string;
  resendCooldown: number;
  loading: boolean;
  onResend: () => void;
  onUseDifferentEmail: () => void;
}

// Waiting for the verification link, with resend or a way back to another address
const VerifyEmailStep = ({ pendingEmail, resendCooldown, loading, onResend, onUseDifferentEmail }: VerifyEmailStepProps) => (
  <div className={styles.form}>
    <p className={styles.verifyNotice}>
      A link has been sent to <strong>{pendingEmail}</strong>{' '}
      (check your spam folder if it doesn&apos;t appear)
    </p>

    <LinkButton onClick={onResend} disabled={loading || resendCooldown > 0}>
      {resendCooldown > 0 ? `Resend email (${resendCooldown}s)` : 'Resend email'}
    </LinkButton>

    <LinkButton onClick={onUseDifferentEmail} disabled={loading}>Use a different email</LinkButton>
  </div>
);

export default VerifyEmailStep;
