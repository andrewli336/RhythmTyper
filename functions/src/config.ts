// No defaults to the official site's values, and server.ts refuses to start without them,
// so a fork can't quietly send players to someone else's site
const env = process.env;

// PAGES_ORIGIN serves the index.html that link previews fill in
// R2_BUCKET is only used when files are stored on R2
export const { SITE_URL, CDN_BASE_URL, PAGES_ORIGIN, R2_BUCKET } = env;
export const FIREBASE_PROJECT_ID = env.GOOGLE_CLOUD_PROJECT;

function missingConfig(): string[] {
  const required = ["SITE_URL", "CDN_BASE_URL", "PAGES_ORIGIN", "GOOGLE_CLOUD_PROJECT"];
  if (env.R2_ACCOUNT_ID) required.push("R2_BUCKET");
  return required.filter((name) => !env[name]);
}

export { missingConfig };
