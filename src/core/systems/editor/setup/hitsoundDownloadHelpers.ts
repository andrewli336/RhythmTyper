import hitsoundManager from '../../../managers/hitsoundManager';
import { downloadFile } from '../../../../lib/utils/downloadFile';
import type { StateSetter } from '../editorDocument';

// The editor's text-input values, keyed by field
export type InputValues = Record<string, string>;

function setTemporaryMessage(setInputValues: StateSetter<InputValues>, message: string): void {
  setInputValues(prev => ({ ...prev, customHitsoundsMessage: message }));
  setTimeout(() => {
    setInputValues(prev => ({ ...prev, customHitsoundsMessage: '' }));
  }, 3000);
}

export async function downloadDefaultHitsounds(setInputValues: StateSetter<InputValues>): Promise<void> {
  try {
    downloadFile(await hitsoundManager.exportDefaultHitsoundsZip(), 'default-hitsounds.zip');
    setTemporaryMessage(setInputValues, 'Default hitsounds downloaded!');
  } catch (error) {
    console.error(error);
    setTemporaryMessage(setInputValues, 'Error downloading default hitsounds');
  }
}
