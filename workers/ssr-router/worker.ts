// Sends link-preview paths to the API for their meta tags, falling back to Pages
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const ssr = await fetch(`${env.API_ORIGIN}${url.pathname}`, {
      headers: { "User-Agent": request.headers.get("User-Agent") || "" },
      cf: { cacheTtl: 300 },
    });
    if (ssr.ok) return ssr;
    // If the API is down or gives a 404, serve the app's shell from Pages so the site still works
    return fetch(request);
  },
};
