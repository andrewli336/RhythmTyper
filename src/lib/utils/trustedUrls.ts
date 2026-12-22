import { CDN_URL } from '../../config';

// Other players' clients write presence and multiplayer data, so we only load URLs on our
// CDN, or viewers would fetch an attacker's link (leaking their IP) or install its map
export function onOurCdn(url: unknown): url is string {
  return Boolean(CDN_URL) && typeof url === 'string' && url.startsWith(`${CDN_URL}/`);
}

// The avatar to show, or null to show the initial
export function trustedAvatarUrl(url: unknown): string | null {
  return onOurCdn(url) ? url : null;
}
