// The two keyboard modals the TopBar opens, plus their state, shared across the screens

import { useState } from 'react';
import type { ReactNode } from 'react';
import KeyColorPicker from '../../ui/shared/settings/KeyColorPicker';
import CustomLayoutCreator from '../../ui/shared/settings/CustomLayoutCreator';
import settingsManager from '../../core/managers/settingsManager';

// A custom layout opened for editing, the way the settings' keyboard section builds it
export interface LayoutEditData {
  id: string;
  name: string;
  inputKeys: string;
  displayKeys: string;
  numberKeys: string;
  numberDisplayKeys: string;
}

interface UseKeyboardCustomizationResult {
  openColorSkin: () => void;
  openCustomLayout: (layoutData: LayoutEditData | null) => void;
  isOpen: boolean;
  modals: ReactNode;
}

// The screen renders `modals` and uses `isOpen` to stop its own input while one is open
export function useKeyboardCustomization(): UseKeyboardCustomizationResult {
  const [showColorSkin, setShowColorSkin] = useState(false);
  const [showCustomLayout, setShowCustomLayout] = useState(false);
  const [editingLayoutData, setEditingLayoutData] = useState<LayoutEditData | null>(null);

  // Passing a layout object means edit
  const openCustomLayout = (layoutData: LayoutEditData | null) => {
    setEditingLayoutData(layoutData);
    setShowCustomLayout(true);
  };

  const closeCustomLayout = () => {
    setShowCustomLayout(false);
    setEditingLayoutData(null);
  };

  // Three arguments, because set('keyboard.layout', id) is silently rejected
  const selectLayout = (layoutId: string) => settingsManager.set('keyboard.layout', layoutId);

  const modals = (
    <div
      style={{ display: 'contents' }}
      onClick={e => e.stopPropagation()}
      onMouseMove={e => e.stopPropagation()}
      onContextMenu={e => e.stopPropagation()}
    >
      {showColorSkin && <KeyColorPicker onClose={() => setShowColorSkin(false)} />}
      {showCustomLayout && (
        <CustomLayoutCreator
          onClose={closeCustomLayout}
          onLayoutCreated={selectLayout}
          editingLayout={editingLayoutData}
        />
      )}
    </div>
  );

  return {
    openColorSkin: () => setShowColorSkin(true),
    openCustomLayout,
    isOpen: showColorSkin || showCustomLayout,
    modals,
  };
}
