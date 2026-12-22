// Only our CDN or Google's picture host, because avatar_url reaches HTML and any other
// host would see the IP of everyone shown the avatar
import { CDN_BASE_URL } from "../config";

function normalizeAvatarUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.origin === new URL(CDN_BASE_URL!).origin) return url.href;
  if (url.protocol !== "https:" || !url.host.endsWith(".googleusercontent.com")) return null;
  return url.href;
}

export { normalizeAvatarUrl };
