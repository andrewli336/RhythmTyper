// Warns before leaving the editor with unsaved work, unless the map was just uploaded
// Never reset `uploadedSuccessfully` here, or leaving after an upload shows the warning
import { useEffect } from 'react';
import { setLeaveGuard, clearLeaveGuard } from '../../core/navigation/navigationGuard';

export function useEditorLeaveGuard(uploadedSuccessfully: boolean) {
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!uploadedSuccessfully) {
        event.preventDefault();
        // Set both, since some browsers read one and some read the other
        event.returnValue = '';
        return '';
      }
    };

    // The app-level popstate router checks this BEFORE it switches screens
    setLeaveGuard(
      () => uploadedSuccessfully ||
        confirm('Are you sure you want to leave the editor? Any unsaved changes will be lost.'));

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      clearLeaveGuard();
    };
  }, [uploadedSuccessfully]);
}
