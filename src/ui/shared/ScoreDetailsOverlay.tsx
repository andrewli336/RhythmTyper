import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { Judgments, ModRef } from '../../../shared/types';
import type { RecordedModSettings } from '../../core/systems/gameplay/gameplayConfig';
import type { MapAssetsSource } from '../../core/systems/maps/mapAssets';
import { sizeCanvas } from '../../core/rendering/simpleCanvasSetup';
import { getReplay } from "../../core/systems/database/localDatabase";
import { calculateRank } from "../../core/systems/scoring/rankingSystem";
import { calculatePPOffThread } from "../../core/systems/formulas/formulaWorkerClient";
import { loadDifficulty } from "../../core/systems/maps/mapAssets";
import { getFont } from '../../constants/fonts';
import { formatMods } from "../../core/systems/mods/modUtils";
import { useEscapeToClose } from '../../hooks/useModalDismiss';
import { s } from '../uiScaling';
import { isInsideElement } from '../../core/rendering/canvasUtility';
import { getModalRect, getButtonLayout, getExportIconRect, getUsernameLine, onUsername, buttonAt } from './scoreDetailsLayout';
import type { ModalButton } from './scoreDetailsLayout';
import { numericAccuracy, accuracyDisplayValue } from './scoreDetailsText';
import { playedDifficulty } from '../../core/systems/gameplay/playedDifficulty';

// A score as the overlay reads it, from a song select row, a multiplayer result or an
// imported play
// Some fields arrive already formatted
interface ScoreDetails {
  player?: string | null;
  userId?: string | null;
  score?: number | string;
  accuracy?: number | null;
  pp?: number | null;
  maxCombo?: number | null;
  grade?: string | null;
  date?: string | number | Date | null;
  mods?: readonly ModRef[] | null;
  modSettings?: RecordedModSettings | null;
  judgmentCounts?: Partial<Judgments> | null;
  replayId?: string | null;
}

type ScoreDetailsMap = MapAssetsSource & { songName?: string; artistName?: string };

interface ScoreDetailsDifficulty {
  name?: string;
  diffId?: string;
  starRating?: number | null;
  // Only there when the difficulty is already loaded
  notes?: readonly unknown[];
}

interface ScoreDetailsOverlayProps<S extends ScoreDetails> {
  score: S;
  onClose: () => void;
  onViewReplay?: (score: S) => void;
  onExportReplay?: (score: S) => void;
  map?: ScoreDetailsMap | null;
  difficulty?: ScoreDetailsDifficulty | null;
  onNavigateToProfile?: (userId: string) => void;
}

const drawExportIcon = (ctx: CanvasRenderingContext2D, icon: { x: number; y: number; size: number }, hovered: boolean) => {
  if (hovered) {
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.roundRect(icon.x, icon.y, icon.size, icon.size, s(6));
    ctx.fill();
  }

  const cx = icon.x + icon.size / 2;
  const cy = icon.y + icon.size / 2;
  const r = icon.size * 0.28; // half the arrow's size
  ctx.strokeStyle = hovered ? '#fff' : '#aaa';
  ctx.lineWidth = s(2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx, cy + r * 0.55);
  ctx.moveTo(cx - r * 0.7, cy - r * 0.1);
  ctx.lineTo(cx, cy + r * 0.55);
  ctx.lineTo(cx + r * 0.7, cy - r * 0.1);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r, cy + r);
  ctx.lineTo(cx + r, cy + r);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
};

const ScoreDetailsOverlay = <S extends ScoreDetails>({ score, onClose, onViewReplay, onExportReplay, map, difficulty, onNavigateToProfile }: ScoreDetailsOverlayProps<S>) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoveredButton, setHoveredButton] = useState<ModalButton | 'export' | null>(null);
  const [hoveredUsername, setHoveredUsername] = useState(false);
  const [hasReplay, setHasReplay] = useState(false);
  const [dimensions, setDimensions] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [calculatedPP, setCalculatedPP] = useState<number | null | undefined>(score.pp);
  // A screen without a replay handler (like a multiplayer room) shows neither button
  const canView = hasReplay && !!onViewReplay;
  const canExport = hasReplay && !!onExportReplay;
  // The mods as short names, for both the pp and the mods line
  const modNames = useMemo(() => (score.mods || [])
    .map(mod => (typeof mod === 'string' ? mod : mod?.shortName))
    .filter((name): name is string => !!name), [score.mods]);

  // Works out the pp when it's missing, since imported .rtr records have none
  // Without the notes, like in multiplayer, it shows nothing rather than a made-up number
  useEffect(() => {
    let cancelled = false;
    setCalculatedPP(score.pp);
    if (score.pp != null || !map || !difficulty) return;
    const accuracy = score.accuracy;
    if (accuracy == null) return;

    const calculatePPAsync = async () => {
      const playable = difficulty.notes ? difficulty : await loadDifficulty(map, difficulty);
      if (cancelled || !playable?.notes?.length) return;

      // The difficulty as it was played: custom rate and OD, and the random or mirrored layout
      const inputs = playedDifficulty({ difficulty: playable as Parameters<typeof playedDifficulty>[0]['difficulty'], mods: modNames, modSettings: score.modSettings });

      // Same shape as buildScoreResult, minus duration because elapsed time isn't stored
      const pp = await calculatePPOffThread({
        difficulty: inputs.difficulty,
        metadata: {},
        accuracy,
        judgments: score.judgmentCounts || {},
        mods: inputs.mods,
        rate: inputs.rate
      });
      if (!cancelled) setCalculatedPP(pp);
    };

    calculatePPAsync().catch(error => console.error(error));
    return () => { cancelled = true; };
  }, [score, modNames, map, difficulty]);

  // Only replayId matters here, since online scores (with a userId) always get the button
  useEffect(() => {
    let cancelled = false;
    if (!score?.replayId) setHasReplay(false);
    else if (score.userId) setHasReplay(true);
    // A lookup for an earlier score that lands late shouldn't set this one's button
    else {
      getReplay(score.replayId)
        .then(replay => { if (!cancelled) setHasReplay(!!replay); })
        .catch(error => { console.error(error); if (!cancelled) setHasReplay(false); });
    }
    return () => { cancelled = true; };
  }, [score?.replayId, score?.userId]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    sizeCanvas(canvas, rect.width, rect.height);
    setDimensions({ width: rect.width, height: rect.height });
  }, []);

  // Returns the pointer position on the canvas
  // No event may leak through, because the screens behind check bubbled events by position
  const pointerOf = (e: MouseEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const isOnUsername = ({ x, y }: { x: number; y: number }) =>
    onUsername(canvasRef.current!.getContext('2d')!, dimensions, score, onNavigateToProfile, x, y);

  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    const point = pointerOf(e);
    setHoveredButton(buttonAt(point, dimensions, canView, canExport));
    setHoveredUsername(isOnUsername(point));
  };

  const handleClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const point = pointerOf(e);
    const { modalX, modalY, modalWidth, modalHeight } = getModalRect(dimensions);
    if (!isInsideElement(point, { x: modalX, y: modalY, width: modalWidth, height: modalHeight })) {
      onClose();
      return;
    }
    if (isOnUsername(point)) {
      onNavigateToProfile!(score.userId!);
      return;
    }
    const clicked = buttonAt(point, dimensions, canView, canExport);
    if (clicked === 'close') onClose();
    else if (clicked === 'replay') onViewReplay!(score);
    else if (clicked === 'export') onExportReplay!(score);
  };

  useEffect(() => {
    const ctx = canvasRef.current!.getContext('2d')!;
    let animationId: number;

    const render = () => {
      ctx.clearRect(0, 0, dimensions.width, dimensions.height);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillRect(0, 0, dimensions.width, dimensions.height);

      const { modalX, modalY, modalWidth, modalHeight } = getModalRect(dimensions);

      ctx.save();

      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath();
      ctx.roundRect(modalX, modalY, modalWidth, modalHeight, s(12));
      ctx.fill();

      ctx.strokeStyle = '#333';
      ctx.lineWidth = s(2);
      ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = getFont(s(28), 'bold');
      ctx.textAlign = 'center';
      ctx.fillText('Score details', dimensions.width / 2, modalY + s(50));

      ctx.font = getFont(s(18));
      ctx.fillStyle = '#ccc';
      ctx.fillText(map?.songName || 'Unknown Song', dimensions.width / 2, modalY + s(90));
      ctx.font = getFont(s(14));
      ctx.fillText(`${map?.artistName || 'Unknown Artist'} - ${difficulty?.name || 'Unknown'}`, dimensions.width / 2, modalY + s(110));

      // Without judgment counts (older scores), only the accuracy thresholds count
      const rankInfo = calculateRank(numericAccuracy(score.accuracy), score.judgmentCounts);

      ctx.save();
      ctx.translate(dimensions.width / 2, modalY + s(200));
      ctx.fillStyle = rankInfo.color;
      ctx.font = getFont(s(80), 'bold');
      ctx.textAlign = 'center';
      ctx.fillText(rankInfo.rank, 0, 0);
      ctx.restore();

      const username = score.player || 'Unknown Player';
      const isUsernameClickable = onNavigateToProfile && score.userId;

      const line = getUsernameLine(ctx, dimensions, score);

      ctx.fillStyle = isUsernameClickable ? (hoveredUsername ? '#4CAF50' : '#66BB6A') : '#fff';
      ctx.font = getFont(line.fontSize, 'bold');
      ctx.textAlign = 'center';
      ctx.fillText(username, line.centerX, line.baselineY);

      if (isUsernameClickable && hoveredUsername) {
        ctx.strokeStyle = '#4CAF50';
        ctx.lineWidth = s(2);
        ctx.beginPath();
        ctx.moveTo(line.x, line.underlineY);
        ctx.lineTo(line.x + line.width, line.underlineY);
        ctx.stroke();
      }

      ctx.font = getFont(s(24), 'bold');
      // Some callers pass the score already formatted
      const scoreText = typeof score.score === 'number' ? score.score.toLocaleString() : score.score;
      ctx.fillText(scoreText as string, dimensions.width / 2, modalY + s(300));

      ctx.font = getFont(s(18));
      ctx.fillStyle = '#ccc';
      ctx.fillText(`Accuracy: ${accuracyDisplayValue(score.accuracy)}%`, dimensions.width / 2, modalY + s(330));

      ctx.font = getFont(s(16));
      ctx.fillStyle = '#818cf8';
      // Show nothing while it's calculating
      if (typeof calculatedPP === 'number') {
        ctx.fillText(`${Math.round(calculatedPP)}pp`, dimensions.width / 2, modalY + s(355));
      }

      const statsX = modalX + s(100);
      const statsY = modalY + s(390);
      const lineHeight = s(25);
      const counts = score.judgmentCounts;
      const count = (key: keyof Judgments) => (counts ? counts[key] : '-');
      const hasCatchNotes = (counts?.caught || 0) + (counts?.catch_miss || 0) > 0;
      // Canvas text takes a number just fine
      const columns: [number, [string, unknown][]][] = [
        [statsX, [['Max combo:', `${score.maxCombo}x`], ['Perfect:', count('perfect')], ['Good:', count('good')]]],
        [statsX + s(180), [
          hasCatchNotes ? ['Caught:', `${counts!.caught || 0}`] : ['Grade:', score.grade || rankInfo.rank],
          ['Ok:', count('ok')],
          ['Miss:', count('miss')],
        ]],
      ];

      ctx.font = getFont(s(14));
      for (const [x, rows] of columns) {
        rows.forEach(([label, value], i) => {
          const y = statsY + lineHeight * i;
          ctx.textAlign = 'left';
          ctx.fillStyle = '#888';
          ctx.fillText(label, x, y);
          ctx.textAlign = 'right';
          ctx.fillStyle = '#fff';
          ctx.fillText(value as string, x + s(120), y);
        });
      }

      ctx.fillStyle = '#666';
      ctx.font = getFont(s(12));
      ctx.textAlign = 'center';
      const dateStr = score.date ? new Date(score.date).toLocaleString() : 'Unknown date';
      ctx.fillText(`Played on ${dateStr}`, dimensions.width / 2, modalY + s(500));

      if (modNames.length > 0) {
        ctx.fillStyle = '#888';
        ctx.font = getFont(s(14));
        ctx.fillText('Mods: ' + formatMods(modNames, ', ', score.modSettings), dimensions.width / 2, modalY + s(520));
      }

      const buttons = getButtonLayout(dimensions, canView);
      const buttonStyles = {
        close: { fill: hoveredButton === 'close' ? '#444' : '#333', stroke: '#555', label: 'Close' },
        replay: { fill: hoveredButton === 'replay' ? '#2563eb' : '#1d4ed8', stroke: '#3b82f6', label: 'View replay' }
      };

      ctx.font = getFont(s(16), 'bold');
      ctx.textAlign = 'center';
      for (const [name, button] of Object.entries(buttons)) {
        const style = buttonStyles[name as ModalButton];
        ctx.fillStyle = style.fill;
        ctx.beginPath();
        ctx.roundRect(button!.x, button!.y, button!.width, button!.height, s(8));
        ctx.fill();
        ctx.strokeStyle = style.stroke;
        ctx.lineWidth = s(1);
        ctx.stroke();

        ctx.fillStyle = '#fff';
        ctx.fillText(style.label, button!.x + button!.width / 2, button!.y + button!.height / 2 + s(5));
      }

      if (canExport) {
        drawExportIcon(ctx, getExportIconRect(dimensions), hoveredButton === 'export');
      }

      ctx.restore();

      animationId = requestAnimationFrame(render);
    };

    render();

    return () => cancelAnimationFrame(animationId);
  }, [score, modNames, map, difficulty, hoveredButton, hoveredUsername, canView, canExport, dimensions, calculatedPP, onNavigateToProfile]);

  useEscapeToClose(true, onClose);

  return (
    <canvas
      ref={canvasRef}
      onMouseMove={handleMouseMove}
      onClick={handleClick}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 9999,
        cursor: (hoveredButton || hoveredUsername) ? 'pointer' : 'default'
      }}
    />
  );
};

export default ScoreDetailsOverlay;