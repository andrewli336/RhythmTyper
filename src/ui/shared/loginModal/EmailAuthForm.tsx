import type { FormEventHandler, InputHTMLAttributes, ReactNode } from 'react';
import { MODES, type Mode } from './modes';
import styles from '../LoginModal.module.css';

// Keys typed here can't reach the screen behind the modal
interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'children'> {
  label: string;
  onChange: (value: string) => void;
  children?: ReactNode;
}

export const Field = ({ label, onChange, children, ...input }: FieldProps) => (
  <div className={styles.inputGroup}>
    <label className={styles.label}>{label}</label>
    <input
      {...input}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => e.stopPropagation()}
      className={styles.input}
    />
    {children}
  </div>
);

interface LinkButtonProps {
  onClick: () => void;
  disabled: boolean;
  children: ReactNode;
}

export const LinkButton = ({ onClick, disabled, children }: LinkButtonProps) => (
  <button type="button" className={styles.linkButton} onClick={onClick} disabled={disabled}>
    {children}
  </button>
);

interface EmailAuthFormProps {
  mode: Mode;
  email: string;
  setEmail: (value: string) => void;
  password: string;
  setPassword: (value: string) => void;
  confirmPassword: string;
  setConfirmPassword: (value: string) => void;
  loading: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  goTo: (mode: Mode) => void;
}

// The email sign-in and sign-up form, sign-up adding the confirm field
const EmailAuthForm = ({
  mode, email, setEmail, password, setPassword, confirmPassword, setConfirmPassword,
  loading, onSubmit, goTo
}: EmailAuthFormProps) => {
  const isSignUp = mode === MODES.EMAIL_SIGN_UP;
  const link = (to: Mode, label: string) => <LinkButton onClick={() => goTo(to)} disabled={loading}>{label}</LinkButton>;
  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <Field label="Email" type="email" value={email} onChange={setEmail}
        autoComplete="email" disabled={loading} autoFocus required />
      <Field label="Password" type="password" value={password} onChange={setPassword}
        autoComplete={isSignUp ? 'new-password' : 'current-password'} disabled={loading} required />
      {isSignUp && (
        <Field label="Confirm password" type="password" value={confirmPassword} onChange={setConfirmPassword}
          autoComplete="new-password" disabled={loading} required />
      )}

      <button type="submit" className={styles.submitButton} disabled={loading}>
        {isSignUp
          ? (loading ? 'Creating account...' : 'Create account')
          : (loading ? 'Signing in...' : 'Sign in')}
      </button>

      <div className={styles.switchRow}>
        {isSignUp ? (
          <>Already have an account?{' '}{link(MODES.EMAIL_SIGN_IN, 'Sign in')}</>
        ) : (
          <>{link(MODES.RESET_PASSWORD, 'Forgot password?')}{' · '}{link(MODES.EMAIL_SIGN_UP, 'Create an account')}</>
        )}
      </div>

      {link(MODES.CHOOSE, 'Back')}
    </form>
  );
};

export default EmailAuthForm;
