// Initials avatars, drawn on a canvas

import { sizeCanvas } from './simpleCanvasSetup';

const AVATAR_COLORS = [
  '#FF6B6B', // Coral Red
  '#4ECDC4', // Turquoise
  '#45B7D1', // Sky Blue
  '#96CEB4', // Mint Green
  '#FECA57', // Yellow
  '#DDA0DD', // Plum
  '#FF6B9D', // Hot Pink
  '#C44569', // Rose
  '#786FA6', // Purple
  '#F8B500', // Orange
  '#63CDDA', // Light Blue
  '#EA8685', // Dusty Rose
  '#596275', // Blue Grey
  '#303952', // Dark Blue
  '#E15F41', // Burnt Orange
  '#3B3B98', // Deep Purple
  '#22A6B3', // Teal
  '#6C5CE7', // Purple
  '#0984E3', // Blue
  '#00CEC9', // Cyan
];

// The only place a username's avatar colour is decided (the palette plus a hash)
export function getAvatarColor(username: string | null | undefined): string {
  if (!username) return '#666';
  let hash = 0;
  for (let i = 0; i < username.length; i++) {
    hash = username.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export async function generateAvatar(username: string, size = 256): Promise<string> {
  const canvas = document.createElement('canvas');
  const ctx = sizeCanvas(canvas, size, size);

  ctx.fillStyle = getAvatarColor(username);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${size * 0.42}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;
  ctx.fillText(username.charAt(0).toUpperCase(), size / 2, size / 2);

  return canvas.toDataURL('image/png', 0.9);
}
