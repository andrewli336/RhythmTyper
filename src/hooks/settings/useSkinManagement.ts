import { useRef } from 'react';
import type { ChangeEvent, RefObject } from 'react';

interface UseSkinManagementResult {
  fileInputRef: RefObject<HTMLInputElement | null>;
  handleSkinFileUpload: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
}

export const useSkinManagement = (loadRtsSkin: (file: File) => Promise<boolean>): UseSkinManagementResult => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSkinFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files![0];
    if (!file) return;

    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith('.rts') && !fileName.endsWith('.zip')) {
      alert('Please select a valid .rts or .zip skin file');
      return;
    }

    const success = await loadRtsSkin(file);
    if (success) {
      event.target.value = '';
    } else {
      alert('Failed to load skin. Please make sure it\'s a valid skin file with skin.json');
    }
  };

  return { fileInputRef, handleSkinFileUpload };
};
