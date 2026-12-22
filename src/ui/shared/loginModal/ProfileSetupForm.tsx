import type { FormEventHandler } from 'react';
import type { UsernameStatus } from '../../../hooks/auth/useUsernameAvailability';
import { COUNTRIES, POPULAR_COUNTRIES } from "../../../lib/utils/locations";
import RegionSelector from '../RegionSelector';
import { Icon } from '../Icon';
import { Field } from './EmailAuthForm';
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH } from '../../../../shared/username';
import styles from '../LoginModal.module.css';

// The last step: a username (checked as you type), a country, and an optional region
interface ProfileSetupFormProps {
  username: string;
  setUsername: (value: string) => void;
  usernameStatus: UsernameStatus;
  checkingUsername: boolean;
  country: string;
  setCountry: (value: string) => void;
  region: string;
  setRegion: (value: string) => void;
  loading: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
}

const ProfileSetupForm = ({
  username, setUsername, usernameStatus, checkingUsername, country, setCountry, region,
  setRegion, loading, onSubmit
}: ProfileSetupFormProps) => (
  <form onSubmit={onSubmit} className={styles.form}>
    <Field label="Username" type="text" value={username} onChange={setUsername}
      maxLength={USERNAME_MAX_LENGTH} disabled={loading} autoFocus>
      <div className={styles.usernameStatus}>
        {checkingUsername && <span>Checking...</span>}
        {!checkingUsername && usernameStatus === 'available' && (
          <span className={styles.statusAvailable}><Icon name="check" size={14} /> Available</span>
        )}
        {!checkingUsername && usernameStatus === 'taken' && (
          <span className={styles.statusTaken}><Icon name="close" size={14} /> Already taken</span>
        )}
        {username && username.length < USERNAME_MIN_LENGTH && (
          <span className={styles.statusWarning}>Must be at least {USERNAME_MIN_LENGTH} characters</span>
        )}
      </div>
    </Field>

    <div className={styles.inputGroup}>
      <label className={styles.label}>Country</label>
      <select
        value={country}
        onChange={(e) => setCountry(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
        className={styles.select}
        disabled={loading}
      >
        <option value="">Select your country...</option>
        <optgroup label="Popular Countries">
          {POPULAR_COUNTRIES.map(code => (
            <option key={code} value={code}>{COUNTRIES.find(c => c.code === code)?.name}</option>
          ))}
        </optgroup>
        <optgroup label="All Countries">
          {COUNTRIES.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
        </optgroup>
      </select>
    </div>

    {country && (
      <div className={styles.inputGroup}>
        <label className={styles.label}>Region (Optional)</label>
        <RegionSelector
          countryCode={country}
          value={region}
          onChange={setRegion}
          disabled={loading}
          className={styles.select}
        />
      </div>
    )}

    <button
      type="submit"
      className={styles.submitButton}
      disabled={loading || usernameStatus !== 'available' || !country}
    >
      {loading ? 'Creating profile...' : 'Complete setup'}
    </button>
  </form>
);

export default ProfileSetupForm;
