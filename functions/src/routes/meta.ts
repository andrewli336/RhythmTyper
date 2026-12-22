// Adds link-preview meta tags to the app's index.html
// The page is fetched live from PAGES_ORIGIN so it always points at the current built assets
import type { Express } from "express";
import { mapPreview, userPreview, scorePreview } from "../repos/meta";
import { SITE_URL, PAGES_ORIGIN } from "../config";
import { readOnlyLimiter } from "../http/limiters";

let templateCache: { html: string | null; at: number } = { html: null, at: 0 };

async function getTemplate(): Promise<string> {
  if (templateCache.html && Date.now() - templateCache.at < 60000) {
    return templateCache.html;
  }
  const res = await fetch(`${PAGES_ORIGIN}/index.html`);
  if (!res.ok) throw new Error(`template fetch failed (${res.status})`);
  const html = await res.text();
  templateCache = { html, at: Date.now() };
  return html;
}

function escapeHtml(str: string | null | undefined): string {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function registerMetaRoutes(app: Express): void {
  app.get(["/map/:id", "/beatmap/:id", "/user/:id", "/score/:id", "/browse", "/leaderboards", "/editor"],
    readOnlyLimiter, async (req, res) => {
      try {
        // Shared links that use /beatmap/{id} should still preview
        const path = req.path.replace(/^\/beatmap\//, "/map/");

        const metaTags = {
          title: "Rhythm Typer",
          description: "Free browser typing rhythm game!",
          image: `${SITE_URL}/rt_favicon.png`,
          url: `${SITE_URL}${path}`,
          themeColor: "#8B5CF6",
        };

        if (path.startsWith("/map/")) {
          const mapsetId = path.split("/map/")[1];
          const map = await mapPreview(mapsetId);
          if (map) {
            const rankedStatus = `[${(map.status || "unranked").toUpperCase()}]`;
            const uploadDate = map.uploaded_at
              ? map.uploaded_at.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
              : "";
            metaTags.title = `${map.song_name} - ${map.artist_name} ${rankedStatus} - Rhythm Typer`;
            metaTags.description = `Mapped by ${map.mapper || "Unknown"} • ▶ ${Number(map.play_count) || 0} • ♥ ${map.favorite_count || 0}${uploadDate ? ` • ${uploadDate}` : ""}`;
            if (map.background_image_url) metaTags.image = map.background_image_url;
          }
        } else if (path.startsWith("/user/")) {
          const userId = path.split("/user/")[1];
          const u = await userPreview(userId);
          if (u) {
            metaTags.title = `${u.username || "Player"}'s Profile - Rhythm Typer`;
            metaTags.description = `Global Rank: ${u.global_rank ? `#${u.global_rank}` : "Unranked"} | Performance: ${Math.round(u.total_pp || 0)}pp | Plays: ${u.play_count || 0}`;
            if (u.avatar_url) metaTags.image = u.avatar_url;
            metaTags.themeColor = "#EC4899";
          }
        } else if (path.startsWith("/score/")) {
          const scoreId = path.split("/score/")[1];
          const s = await scorePreview(scoreId);
          if (s && s.song_name && s.username) {
            metaTags.title = `${s.username}'s score on ${s.song_name} - Rhythm Typer`;
            metaTags.description = `Score: ${s.score.toLocaleString()} | Accuracy: ${s.accuracy.toFixed(2)}% | ${s.pp ? `${Math.round(s.pp)}pp` : ""}`;
            metaTags.themeColor = "#F59E0B";
          }
        } else if (path === "/browse") {
          metaTags.title = "Browse Community Maps - Rhythm Typer";
          metaTags.description = "Discover and download community-created maps!";
          metaTags.themeColor = "#10B981";
        } else if (path === "/leaderboards") {
          metaTags.title = "Global Leaderboards - Rhythm Typer";
          metaTags.description = "View top rankings and compete with players worldwide!";
          metaTags.themeColor = "#F59E0B";
        } else if (path === "/editor") {
          metaTags.title = "Editor - Rhythm Typer";
          metaTags.description = "Create your own custom maps!";
          metaTags.themeColor = "#10B981";
        }

        const baseHtml = await getTemplate();
        // Replacements are functions, so a "$&" in a song name isn't treated as a pattern
        const meta = (attr: string, value: string): [RegExp, string] => [
          new RegExp(`<meta ${attr} content="[^"]*" />`),
          `<meta ${attr} content="${escapeHtml(value)}" />`,
        ];
        const replacements: [RegExp, string][] = [
          [/<title>.*?<\/title>/, `<title>${escapeHtml(metaTags.title)}</title>`],
          meta('property="og:title"', metaTags.title),
          meta('property="og:description"', metaTags.description),
          meta('property="og:image"', metaTags.image),
          meta('property="og:url"', metaTags.url),
          meta('name="theme-color"', metaTags.themeColor),
        ];
        const html = replacements.reduce((acc, [re, out]) => acc.replace(re, () => out), baseHtml);

        res.set("Cache-Control", "public, max-age=300, s-maxage=600");
        res.set("Content-Type", "text/html");
        res.send(html);
      } catch (error) {
        console.error(error);
        res.status(404).send("Not found");
      }
    });
}

export { registerMetaRoutes };
