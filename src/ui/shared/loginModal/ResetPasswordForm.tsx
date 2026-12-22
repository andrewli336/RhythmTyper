import type { FormEventHandler } from 'react';
import { MODES, type Mode } from './modes';
import { Field, LinkButton } from './EmailAuthForm';
import styles from '../LoginModal.module.css';

interface ResetPasswordFormProps {
  email: string;
  setEmail: (value: string) => void;
  loading: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  goTo: (mode: Mode) => void;
}

// Asks for a password reset link
const ResetPasswordForm = ({ email, setEmail, loading, onSubmit, goTo }: ResetPasswordFormProps) => (
  <form onSubmit={onSubmit} className={styles.form}>
    <Field label="Email" type="email" value={email} onChange={setEmail}
      autoComplete="email" disabled={loading} autoFocus required />
    <button type="submit" className={styles.submitButton} disabled={loading}>
      {loading ? 'Sending...' : 'Send reset link'}
    </button>
    <LinkButton onClick={() => goTo(MODES.EMAIL_SIGN_IN)} disabled={loading}>Back to sign in</LinkButton>
  </form>
);

export default ResetPasswordForm;
