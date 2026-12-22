// Fullscreen helpers that handle the vendor prefixes

// The prefixed members older Safari, Firefox and IE have instead of the standard ones
interface VendorDocument extends Document {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
}

// What requestFullscreen calls: the standard method, or one of the prefixed ones
interface FullscreenTarget {
  requestFullscreen?: () => Promise<void> | void;
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
}

const CHANGE_EVENTS: readonly string[] = [
  'fullscreenchange',
  'webkitfullscreenchange',
  'mozfullscreenchange',
  'MSFullscreenChange',
];

export function isFullscreen(): boolean {
  return !!document.fullscreenElement ||
         !!(document as VendorDocument).webkitFullscreenElement ||
         !!(document as VendorDocument).mozFullScreenElement ||
         !!(document as VendorDocument).msFullscreenElement;
}

// Subscribes to fullscreen changes across all four prefixes, returning an unsubscribe function
export function onFullscreenChange(handler: EventListener): () => void {
  CHANGE_EVENTS.forEach((e) => document.addEventListener(e, handler));
  return () => CHANGE_EVENTS.forEach((e) => document.removeEventListener(e, handler));
}

// Resolves with nothing if there's no prefix at all, and rejects the same way the browser does
export async function requestFullscreen(elem: FullscreenTarget = document.documentElement): Promise<void> {
  if (elem.requestFullscreen) {
    await elem.requestFullscreen();
  } else if (elem.webkitRequestFullscreen) {
    await elem.webkitRequestFullscreen();
  } else if (elem.mozRequestFullScreen) {
    await elem.mozRequestFullScreen();
  } else if (elem.msRequestFullscreen) {
    await elem.msRequestFullscreen();
  }
}

export async function exitFullscreen(): Promise<void> {
  if (document.exitFullscreen) {
    await document.exitFullscreen();
  } else if ((document as VendorDocument).webkitExitFullscreen) {
    await (document as VendorDocument).webkitExitFullscreen!();
  } else if ((document as VendorDocument).mozCancelFullScreen) {
    await (document as VendorDocument).mozCancelFullScreen!();
  } else if ((document as VendorDocument).msExitFullscreen) {
    await (document as VendorDocument).msExitFullscreen!();
  }
}
