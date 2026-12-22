// The ONLY file that references the icon set
// The paths are filled shapes, so the DOM <Icon> and canvas drawIcon() can share them

import home from 'heroicons/24/solid/home.svg?raw';
import settings from 'heroicons/24/solid/cog-6-tooth.svg?raw';
import music from 'heroicons/24/solid/musical-note.svg?raw';
import play from 'heroicons/24/solid/play.svg?raw';
import pause from 'heroicons/24/solid/pause.svg?raw';
import skipBack from 'heroicons/24/solid/backward.svg?raw';
import skipForward from 'heroicons/24/solid/forward.svg?raw';
import download from 'heroicons/24/solid/arrow-down-tray.svg?raw';
import check from 'heroicons/24/solid/check.svg?raw';
import close from 'heroicons/24/solid/x-mark.svg?raw';
import heart from 'heroicons/24/solid/heart.svg?raw';
import pencil from 'heroicons/24/solid/pencil.svg?raw';
import trash from 'heroicons/24/solid/trash.svg?raw';
import plus from 'heroicons/24/solid/plus.svg?raw';
import viewfinder from 'heroicons/24/solid/viewfinder-circle.svg?raw';
import arrowsRightLeft from 'heroicons/24/solid/arrows-right-left.svg?raw';
import eye from 'heroicons/24/solid/eye.svg?raw';
import eyeOff from 'heroicons/24/solid/eye-slash.svg?raw';
import arrowRight from 'heroicons/24/solid/arrow-right.svg?raw';
import arrowLeft from 'heroicons/24/solid/arrow-left.svg?raw';
import arrowUp from 'heroicons/24/solid/arrow-up.svg?raw';
import arrowDown from 'heroicons/24/solid/arrow-down.svg?raw';
import chevronDown from 'heroicons/24/solid/chevron-down.svg?raw';
import chevronUp from 'heroicons/24/solid/chevron-up.svg?raw';
import chevronLeft from 'heroicons/24/solid/chevron-left.svg?raw';
import chevronRight from 'heroicons/24/solid/chevron-right.svg?raw';
import search from 'heroicons/24/solid/magnifying-glass.svg?raw';
import maximize from 'heroicons/24/solid/arrows-pointing-out.svg?raw';
import minimize from 'heroicons/24/solid/arrows-pointing-in.svg?raw';
// A local SVG drawn with strokes, so it only works in the DOM, since canvas drawIcon only fills
import explicit from './explicit.svg?raw';
import bookmark from 'heroicons/24/solid/bookmark.svg?raw';
import chat from 'heroicons/24/solid/chat-bubble-left-right.svg?raw';

interface IconPath {
  d: string;
  fillRule?: CanvasFillRule;
}

interface ParsedIcon {
  // The markup inside <svg>, for the DOM <Icon>
  inner: string;
  // Path data, for the canvas drawIcon()
  paths: IconPath[];
}

const parseSvg = (raw: string): ParsedIcon => {
  const inner = raw
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>[\s\S]*$/, '')
    .trim();
  const paths: IconPath[] = [];
  const pathRe = /<path\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = pathRe.exec(raw)) !== null) {
    const attrs = m[1];
    const d = (attrs.match(/\bd="([^"]*)"/) || [])[1];
    if (!d) continue;
    const fillRule = (attrs.match(/fill-rule="([^"]*)"/) || [])[1];
    paths.push(fillRule ? { d, fillRule: fillRule as CanvasFillRule } : { d });
  }
  return { inner, paths };
};

const RAW = {
  home, settings, music, play, pause,
  'skip-back': skipBack, 'skip-forward': skipForward,
  download, check, close, heart, pencil, trash, plus,
  viewfinder, 'arrows-right-left': arrowsRightLeft, eye, 'eye-off': eyeOff,
  'arrow-right': arrowRight, 'arrow-left': arrowLeft, 'arrow-up': arrowUp, 'arrow-down': arrowDown,
  'chevron-down': chevronDown, 'chevron-up': chevronUp, 'chevron-left': chevronLeft, 'chevron-right': chevronRight,
  maximize, minimize, explicit, bookmark, chat,
  search,
};

export type IconName = keyof typeof RAW;

export const ICONS = Object.fromEntries(
  Object.entries(RAW).map(([name, raw]) => [name, parseSvg(raw)])
) as Record<IconName, ParsedIcon>;
