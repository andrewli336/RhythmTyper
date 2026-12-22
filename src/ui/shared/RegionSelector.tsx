import { useMemo, useEffect, useRef } from 'react';
import { getSubdivisionsForCountry } from '../../lib/utils/locations';

interface RegionSelectorProps {
  countryCode: string | null | undefined;
  value: string | null | undefined;
  onChange: (region: string) => void;
  disabled?: boolean;
  className?: string;
  onClose?: () => void;
}

const RegionSelector = ({
  countryCode, value, onChange, disabled = false, className = '', onClose
}: RegionSelectorProps) => {
  const selectRef = useRef<HTMLSelectElement>(null);
  const subdivisions = useMemo(() => {
    return getSubdivisionsForCountry(countryCode!);
  }, [countryCode]);

  const regionCountry = value ? value.split('-')[0] : null;
  const regionMismatch = Boolean(value && regionCountry !== countryCode);
  // Clearing the region is a write, so only once for each mismatched value
  const clearedValueRef = useRef<string | null>(null);
  useEffect(() => {
    if (regionMismatch && clearedValueRef.current !== value) {
      clearedValueRef.current = value ?? null;
      onChange('');
    }
  }, [regionMismatch, value, onChange]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (selectRef.current && !selectRef.current.contains(e.target as Node)) {
        onClose?.();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  if (!countryCode || countryCode === 'XX' || subdivisions.length === 0 || regionMismatch) {
    return null;
  }

  return (
    <select
      ref={selectRef}
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => onClose?.()}
      onKeyDown={(e) => e.stopPropagation()}
      className={className}
      disabled={disabled}
    >
      <option value="">None</option>
      {subdivisions.map(subdivision => (
        <option key={subdivision.code} value={subdivision.code}>
          {subdivision.name}
        </option>
      ))}
    </select>
  );
};

export default RegionSelector;
