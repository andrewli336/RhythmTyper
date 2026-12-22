// A round: readiness, the map, countdown, results and live scores, mixed into MultiplayerService
import { rtdb, auth } from '../firebase';
import { ref, set, get, update, remove, serverTimestamp } from 'firebase/database';
import { COUNTDOWN_MS } from '../multiplayerCountdown';
import { rollPlacementSeed } from '../../systems/gameplay/gameplayConfig';
import type { MultiplayerService } from '../multiplayerService';
import type { LiveScore, PlayerStatus, RoomMap, RoomResultInput, RoomStatus } from './roomData';

export const roundMethods = {
  async setReady(this: MultiplayerService, ready: boolean): Promise<void> {
    if (!this.currentRoomCode || !auth.currentUser) return;
    await update(this._myPlayerRef(), {
      ready,
      status: ready ? 'ready' : 'waiting',
    });
  },

  // Called as this player goes into the round that starts at `gameStartAt`
  async enterRound(this: MultiplayerService, gameStartAt: number): Promise<void> {
    this._playingRoundAt = gameStartAt;
    await this.setPlayerStatus('playing');
  },

  async setPlayerStatus(this: MultiplayerService, status: PlayerStatus): Promise<void> {
    if (!this.currentRoomCode || !auth.currentUser) return;
    const updates: { status: PlayerStatus; ready?: boolean } = { status };
    if (status === 'waiting') updates.ready = false;
    await update(this._myPlayerRef(), updates);
  },

  async selectMap(this: MultiplayerService, mapData: RoomMap): Promise<void> {
    if (!this.currentRoomCode) return;
    const code = this.currentRoomCode;
    await set(ref(rtdb, `rooms/${code}/map`), mapData);
    // One write per player, since the rules refuse a write to a player who just left and one
    // refusal would sink everyone's reset
    const playersSnap = await get(ref(rtdb, `rooms/${code}/players`));
    if (playersSnap.exists()) {
      await Promise.all(Object.keys(playersSnap.val() as object).map(uid =>
        update(ref(rtdb, `rooms/${code}/players/${uid}`), {
          ready: false, status: 'waiting', freeplay: null, freemod: null,
        }).catch(err => console.warn(err))));
    }
  },

  async startCountdown(this: MultiplayerService): Promise<void> {
    if (!this.currentRoomCode) return;
    const code = this.currentRoomCode;
    const gameStartAt = this.getServerTime() + COUNTDOWN_MS;
    // The new round goes in before the old one's results and live scores are cleared, so a
    // player still finishing the old round sees it's over and can't write into the new one
    await update(ref(rtdb, `rooms/${code}`), {
      status: 'countdown',
      'countdown/gameStartAt': gameStartAt,
      // The round's Random seed, so every player gets the same layout
      'countdown/seed': rollPlacementSeed(),
    });
    // Only the results and live scores, keeping player states
    await remove(ref(rtdb, `rooms/${code}/results`));
    await this.clearLiveScores();
  },

  // Back to waiting, with ready states kept
  async cancelCountdown(this: MultiplayerService): Promise<void> {
    if (!this.currentRoomCode) return;
    await update(ref(rtdb, `rooms/${this.currentRoomCode}`), {
      status: 'waiting',
      countdown: null,
    });
  },

  async setRoomStatus(this: MultiplayerService, status: RoomStatus): Promise<void> {
    if (!this.currentRoomCode) return;
    await set(ref(rtdb, `rooms/${this.currentRoomCode}/status`), status);
  },

  async submitResult(this: MultiplayerService, resultData: RoomResultInput): Promise<void> {
    if (!this.currentRoomCode || !auth.currentUser || !this._inRoomRound()) return;
    await set(ref(rtdb, `rooms/${this.currentRoomCode}/results/${auth.currentUser.uid}`), {
      ...resultData,
      finishedAt: serverTimestamp(),
    });
    await update(this._myPlayerRef(), {
      status: 'finished',
    });
  },

  publishLiveScore(this: MultiplayerService, score: number, maxCombo: number, accuracy: number, scoreV2 = 0): void {
    if (!this.currentRoomCode || !auth.currentUser || !this.username || !this._inRoomRound()) return;
    const now = Date.now();
    if (this._lastLiveScoreTime && now - this._lastLiveScoreTime < 1000) return;
    this._lastLiveScoreTime = now;
    set(ref(rtdb, `rooms/${this.currentRoomCode}/liveScores/${auth.currentUser.uid}`), {
      score,
      maxCombo,
      accuracy,
      scoreV2,
      username: this.username,
    } satisfies LiveScore).catch(error => console.warn(error));
  },

  async clearLiveScores(this: MultiplayerService): Promise<void> {
    if (!this.currentRoomCode) return;
    await remove(ref(rtdb, `rooms/${this.currentRoomCode}/liveScores`));
  },
};
