// Kept out of EditorDialog.tsx so that file only exports a component and fast refresh works
import type { CSSProperties } from 'react';

export const DIALOG_INPUT_STYLE: CSSProperties = {
  width: '100%',
  padding: '8px 12px',
  fontSize: '14px',
  border: '1px solid var(--border-primary)',
  borderRadius: '4px',
  background: 'var(--bg-primary)',
  color: 'var(--text-primary)',
  marginBottom: '16px',
};
