// Draws the gameplay loading screen on the canvas
import { getFont } from '../../constants/fonts';
import { drawStarRatingPill, measureStarRatingPill } from './canvasStars';
import { truncateText } from './textFit';

interface LoadingMetadata {
  songName: string;
  artistName: string;
  difficultyName: string;
  starRating?: number | null;
}

export const drawLoadingSpinner = (ctx: CanvasRenderingContext2D, centerX: number, centerY: number, radius = 20, progress = 0) => {
  ctx.save();

  const time = Date.now() * 0.002; // How fast it spins

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'butt';  // Flat ends avoid artifacts
  ctx.beginPath();
  const startAngle = time;
  const endAngle = startAngle + Math.PI * 1.5;
  ctx.arc(centerX, centerY, radius, startAngle, endAngle);
  ctx.stroke();

  if (progress > 0) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius - 6, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * progress));
    ctx.stroke();
  }

  ctx.restore();
};

export const drawCenteredMetadata = (ctx: CanvasRenderingContext2D, metadata: LoadingMetadata, centerX: number, centerY: number, canvasWidth: number) => {
  const { songName, artistName, difficultyName, starRating } = metadata;

  ctx.save();
  ctx.textAlign = 'center';

  ctx.font = getFont(48, 'bold');
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';

  const maxWidth = canvasWidth * 0.8;
  const songText = truncateText(ctx, songName, maxWidth, getFont(48, 'bold'));
  ctx.fillText(songText, centerX, centerY - 60);

  ctx.font = getFont(28);
  ctx.fillStyle = '#e5e7eb';
  const artistText = truncateText(ctx, `by ${artistName}`, maxWidth, getFont(28));
  ctx.fillText(artistText, centerX, centerY - 10);

  ctx.font = getFont(24, 'bold');
  ctx.fillStyle = '#fbbf24';
  const diffText = truncateText(ctx, difficultyName, maxWidth, getFont(24, 'bold'));
  ctx.fillText(diffText, centerX, centerY + 30);

  if (starRating !== null && starRating !== undefined && !isNaN(starRating)) {
    const pillOptions = { fontSize: 20, padding: { x: 12, y: 6 } };
    const pillWidth = measureStarRatingPill(ctx, starRating, pillOptions);
    drawStarRatingPill(ctx, centerX - pillWidth / 2, centerY + 70, starRating, pillOptions);
  }

  ctx.restore();
};

export const drawLoadingProgress = (ctx: CanvasRenderingContext2D, centerX: number, centerY: number, progress: number, loadingText = 'Loading...') => {
  ctx.save();

  ctx.fillStyle = '#ffffff';
  ctx.font = getFont(24);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(loadingText, centerX, centerY + 100);

  if (progress > 0) {
    const percentText = `${Math.round(progress * 100)}%`;
    ctx.font = getFont(18);
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(percentText, centerX, centerY + 130);
  }

  ctx.restore();
};
