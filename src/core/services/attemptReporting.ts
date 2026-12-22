// The attempt queue connected to real storage, the API and the signed-in player
// Gameplay loads it, so attempts left from a closed tab get sent at the next play
import { auth } from './firebase';
import api from './api';
import { createAttemptQueue, type AttemptQueue } from './attemptQueue';

export const attemptQueue: AttemptQueue = createAttemptQueue({
  storage: window.localStorage,
  send: (attempts) => api.reportAttempts(attempts),
  getUid: () => auth.currentUser?.uid ?? null,
  newId: () => crypto.randomUUID(),
});

// Auth might not have restored the user yet, so flush once it's had a moment
setTimeout(() => attemptQueue.flush(), 10_000);
