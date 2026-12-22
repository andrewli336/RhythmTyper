import { useState } from 'react';
import type { SetupMode } from '../../core/systems/editor/setup/setupTabLayout';

// Whether the editor shows the first choice screen or the editor itself
export function useSetupMode() {
  const [setupMode, setSetupMode] = useState<SetupMode>('choice');

  const [isEditMode, setIsEditMode] = useState(false);
  const [editMapsetId, setEditMapsetId] = useState<string | null>(null);

  return {
    setupMode, setSetupMode, isEditMode, setIsEditMode, editMapsetId, setEditMapsetId
  };
}

export type EditorSetup = ReturnType<typeof useSetupMode>;
