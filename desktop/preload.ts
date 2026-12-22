// The bridge the game sees as window.rhythmTyperDesktop
// Keep its shape the same as src/core/services/desktop.ts
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('rhythmTyperDesktop', {
  setActivity: (activity: { details: string; state: string } | null): void => {
    ipcRenderer.send('desktop:activity', activity);
  },
  googleSignIn: (): Promise<{ code: string; verifier: string }> => ipcRenderer.invoke('desktop:google-sign-in'),
});
