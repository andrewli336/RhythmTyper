// The in-game leaderboard, showing a window of rows that each animate into their slot

import { useCallback, useEffect, useRef } from 'react';
import { hexToRgb } from "../../../core/rendering/colorUtils";
import { useCanvasDrawSlot } from '../../../hooks/gameplay/useCanvasDrawSlot';
import { getFont } from '../../../constants/fonts';
import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../../../constants/uiConstants';
import { modsManager } from "../../../core/systems/mods/modsSystem";
import { getThemeColor } from "../../../core/rendering/themeColors";
import { computeLiveScoreV2, scoreV2ToDisplay } from "../../../core/systems/scoring/scoreV2";
import type { RefObject } from 'react';
import type { EngineRef } from '../../../core/systems/gameplay/engineState';
import type { GameCanvasContext } from '../../../core/rendering/simpleCanvasSetup';
import type { GameplaySession } from '../../../core/services/gameplaySession';
import type { ReplayData } from '../../../core/navigation/startReplay';
import type { BoardRow } from './retryBoard';

type Rgb = [number, number, number];

// All the board needs from a replay is whose score it is
interface RaceReplay {
  replayHash?: string;
  userId?: string;
  score?: { userId?: string; player?: string } | null;
}

// Only a multiplayer opponent's row has a `uid`
interface RaceEntry {
  uid?: string;
  player: string;
  rawScore: number;
  maxCombo: number | null | undefined;
  scoreV2?: number;
  isPlayer: boolean;
  animOffset: number;
  prevSlot: number;
}

interface RaceState {
  entries: RaceEntry[];
  initialized: boolean;
  lastFrameTime: number;
}

interface GameLeaderboardProps {
  show: boolean;
  leaderboardScores: readonly BoardRow[] | null | undefined;
  engineRef: EngineRef;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  retryCount: number;
  session: GameplaySession;
  expectedTotalJudgments: number;
  replayData?: ReplayData | null;
}

// Unparseable colours become mid-grey rather than NaNs in the gradient maths
function toRgbArray(hex: string): Rgb {
  const rgb = hexToRgb(hex) || { r: 128, g: 128, b: 128 };
  return [rgb.r, rgb.g, rgb.b];
}

function lighten([r, g, b]: Rgb, factor: number): Rgb {
  return [
    Math.round(r + (255 - r) * factor),
    Math.round(g + (255 - g) * factor),
    Math.round(b + (255 - b) * factor)
  ];
}

const DECAY_RATE = 0.003;
const SNAP_THRESHOLD = 0.5;
const SLIDE_SPEED = 10;

function isSameScore(row: BoardRow, replayData: RaceReplay): boolean {
  if (replayData.replayHash && row.replayId) return row.replayId === replayData.replayHash;
  const replayUserId = replayData.score?.userId || replayData.userId;
  return !!replayUserId && row.userId === replayUserId;
}

export function GameLeaderboard({ show, leaderboardScores, engineRef, canvasRef, retryCount, session, expectedTotalJudgments, replayData = null }: GameLeaderboardProps) {
  const leaderboardRef = useRef<RaceState>({ entries: [], initialized: false, lastFrameTime: 0 });
  const visibilityRef = useRef(show ? 1 : 0);
  const hasShownRef = useRef(false);

  useEffect(() => {
    // In a replay the live row belongs to whoever set the score, not the watcher
    const replay = replayData as RaceReplay | null;

    const entries: RaceEntry[] = session.live ? [] : (leaderboardScores || [])
      // Drops the replayed player's finished row so they only show once, on the live row
      .filter((s) => !replay || !isSameScore(s, replay))
      .map((s): RaceEntry => ({
        player: s.player,
        rawScore: s.rawScore,
        maxCombo: s.maxCombo,
        isPlayer: false,
        animOffset: 0,
        prevSlot: -1
      }))
      // Song select may hand over a pp-sorted board, but this is a race on score
      .sort((a, b) => b.rawScore - a.rawScore);

    entries.push({
      player: replay?.score?.player || session.playerName || 'Guest',
      rawScore: 0,
      maxCombo: 0,
      isPlayer: true,
      animOffset: 0,
      prevSlot: -1
    });

    leaderboardRef.current = { entries, initialized: true, lastFrameTime: 0 };
  }, [leaderboardScores, retryCount, session, replayData]);

  useEffect(() => {
    if (!session.live) return;
    const unsub = session.live.subscribe((data) => {
      const currentUid = session.selfUid;
      const state = leaderboardRef.current;
      if (!state.initialized) return;

      Object.entries(data).forEach(([uid, scoreData]) => {
        if (uid === currentUid) return; // Skip yourself
        const existing = state.entries.find(e => e.uid === uid);
        if (existing) {
          existing.rawScore = scoreData.score || 0;
          existing.maxCombo = scoreData.maxCombo || 0;
          existing.scoreV2 = scoreData.scoreV2 || 0;
        } else {
          state.entries.push({
            uid,
            player: scoreData.username || 'Player',
            rawScore: scoreData.score || 0,
            maxCombo: scoreData.maxCombo || 0,
            scoreV2: scoreData.scoreV2 || 0,
            isPlayer: false,
            animOffset: 0,
            prevSlot: -1,
          });
        }
      });
    });
    return () => unsub();
  }, [session]);

  const drawLeaderboard = useCallback((ctx: GameCanvasContext) => {
    const state = leaderboardRef.current;
    if (!state.initialized) return;
    const entries = state.entries;
    if (entries.length === 0) return;

    const target = show ? 1 : 0;
    const now0 = performance.now();
    const dt = state.lastFrameTime ? Math.min((now0 - state.lastFrameTime) / 1000, 0.05) : 0.016;
    state.lastFrameTime = now0;

    // No slide-in on first show, when the game starts with the board already on
    if (target === 1 && !hasShownRef.current) {
      visibilityRef.current = 1;
      hasShownRef.current = true;
    } else {
      if (target === 1) hasShownRef.current = true;
      if (visibilityRef.current < target) {
        visibilityRef.current = Math.min(1, visibilityRef.current + SLIDE_SPEED * dt);
      } else if (visibilityRef.current > target) {
        visibilityRef.current = Math.max(0, visibilityRef.current - SLIDE_SPEED * dt);
      }
    }
    const vis = visibilityRef.current;
    if (vis <= 0) return;

    ctx.save();
    ctx.globalAlpha = vis;

    const accentHex = getThemeColor('--accent-primary') || '#6366f1';
    const accentRgb = toRgbArray(accentHex);
    const accentLight = lighten(accentRgb, 0.5);
    const accentLighter = lighten(accentRgb, 0.7);

    const realWidth = ctx._canvasWidth || window.innerWidth;
    const scaleX = realWidth / CANVAS_WIDTH;
    const scaleY = (ctx._canvasHeight || window.innerHeight) / CANVAS_HEIGHT;
    const scale = Math.min(scaleX, scaleY);
    const offsetX = (realWidth - CANVAS_WIDTH * scale) / 2;
    const panelWidth = 300;
    const slideOffset = (1 - vis) * -panelWidth;
    const panelX = -offsetX / scale + slideOffset;
    const entrySpacing = 6;
    const entryHeight = 60;
    const step = entryHeight + entrySpacing;

    const scoreV2Enabled = session.live?.scoreV2Enabled || false;
    const scoringState = engineRef.current.state.scoringState;
    const scoreMultiplier = modsManager.getScoreMultiplier();
    const liveScore = Math.round(scoringState.score * scoreMultiplier);
    const liveMaxCombo = scoringState.maxCombo;
    const liveScoreV2 = computeLiveScoreV2(scoringState, expectedTotalJudgments);

    let playerIdx = entries.findIndex(e => e.isPlayer);
    if (playerIdx >= 0) {
      entries[playerIdx].rawScore = liveScore;
      entries[playerIdx].maxCombo = liveMaxCombo;
      entries[playerIdx].scoreV2 = liveScoreV2;
    }

    if (session.live) {
      entries.sort((a, b) => scoreV2Enabled
        ? (b.scoreV2 || 0) - (a.scoreV2 || 0)
        : b.rawScore - a.rawScore);
      playerIdx = entries.findIndex(e => e.isPlayer);
    } else {
      // In single-player only the player's score changes, so just move it up the board
      while (playerIdx > 0 && liveScore > entries[playerIdx - 1].rawScore) {
        const temp = entries[playerIdx - 1];
        entries[playerIdx - 1] = entries[playerIdx];
        entries[playerIdx] = temp;
        playerIdx--;
      }
    }

    const drawIndices: number[] = [];
    if (entries.length === 1) {
      drawIndices.push(0);
    } else if (playerIdx === 0) {
      for (let i = 0; i < Math.min(6, entries.length); i++) drawIndices.push(i);
    } else if (playerIdx <= 5) {
      for (let i = 0; i <= playerIdx; i++) drawIndices.push(i);
      for (let i = playerIdx + 1; i < entries.length && drawIndices.length < 6; i++) {
        drawIndices.push(i);
      }
    } else {
      drawIndices.push(0);
      for (let i = playerIdx - 4; i <= playerIdx; i++) {
        if (i > 0) drawIndices.push(i);
      }
    }

    const inWindow = new Set(drawIndices);

    for (let slot = 0; slot < drawIndices.length; slot++) {
      const entry = entries[drawIndices[slot]];
      if (entry.prevSlot >= 0 && entry.prevSlot !== slot) {
        entry.animOffset += (entry.prevSlot - slot) * step;
      }
      entry.prevSlot = slot;
    }

    for (let i = 0; i < entries.length; i++) {
      if (!inWindow.has(i)) {
        entries[i].prevSlot = -1;
      }
    }

    const decayFactor = Math.pow(DECAY_RATE, dt);

    for (let i = 0; i < entries.length; i++) {
      if (entries[i].animOffset !== 0) {
        entries[i].animOffset *= decayFactor;
        if (Math.abs(entries[i].animOffset) < SNAP_THRESHOLD) {
          entries[i].animOffset = 0;
        }
      }
    }

    const slotCount = drawIndices.length;
    const totalHeight = slotCount * entryHeight + (slotCount - 1) * entrySpacing;
    const startY = (CANVAS_HEIGHT - totalHeight) / 2;

    for (let slot = 0; slot < drawIndices.length; slot++) {
      const entry = entries[drawIndices[slot]];
      const y = startY + slot * step + entry.animOffset;
      const isPlayer = entry.isPlayer;

      ctx.fillStyle = isPlayer
        ? `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.4)`
        : 'rgba(0, 0, 0, 0.25)';
      ctx.beginPath();
      ctx.roundRect(panelX, y, panelWidth, entryHeight, 8);
      ctx.fill();

      if (isPlayer) {
        ctx.strokeStyle = `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.8)`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(panelX, y, panelWidth, entryHeight, 8);
        ctx.stroke();
      }

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = getFont(17, isPlayer ? 'bold' : 'normal');
      ctx.fillStyle = isPlayer ? `rgb(${accentLight[0]}, ${accentLight[1]}, ${accentLight[2]})` : '#d1d5db';
      const nameMaxWidth = panelWidth - 90;
      let displayName = entry.player;
      while (ctx.measureText(displayName).width > nameMaxWidth && displayName.length > 3) {
        displayName = displayName.slice(0, -1);
      }
      if (displayName !== entry.player) displayName += '..';
      ctx.fillText(displayName, panelX + 14, y + entryHeight * 0.32);

      ctx.font = getFont(15);
      ctx.fillStyle = isPlayer ? `rgb(${accentLighter[0]}, ${accentLighter[1]}, ${accentLighter[2]})` : '#9ca3af';
      const scoreText = scoreV2Enabled ? scoreV2ToDisplay(entry.scoreV2 || 0) : entry.rawScore.toLocaleString();
      ctx.fillText(scoreText, panelX + 14, y + entryHeight * 0.72);

      ctx.textAlign = 'right';
      ctx.font = getFont(14);
      ctx.fillStyle = '#9ca3af';
      ctx.fillText(`${entry.maxCombo}x`, panelX + panelWidth - 14, y + entryHeight * 0.52);
    }

    ctx.restore();
  }, [engineRef, session, show, expectedTotalJudgments]);

  useCanvasDrawSlot(canvasRef, '_drawGameLeaderboard', drawLeaderboard, true, { requireShow: false });

  return null;
}
