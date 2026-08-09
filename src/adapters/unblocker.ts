import { politeFetch } from "../enrichment/http.js";

/**
 * Commercial unblocker clients for portals behind DataDome/Cloudflare (Zoopla
 * in hosted mode). These clear the anti-bot layer and return rendered HTML at
 * ~$4–5 per 1,000 requests — cents/month at friend-group volume with caching,
 * and far cheaper than maintaining a stealth/proxy stack. Off by default; only
 * used when a key is configured.
 */

export interface UnblockerConfig {
  provider: "scrapfly" | "scraperapi";
  apiKey: string;
}

export function makeUnblockerFetch(cfg: UnblockerConfig): (url: string) => Promise<string> {
  if (cfg.provider === "scrapfly") {
    return async (url: string) => {
      // Scrapfly: asp=anti-scraping-protection, render_js for the SPA.
      const api = `https://api.scrapfly.io/scrape?key=${encodeURIComponent(
        cfg.apiKey,
      )}&asp=true&render_js=true&country=gb&url=${encodeURIComponent(url)}`;
      const body = await politeFetch<{ result?: { content?: string } }>(api, { timeoutMs: 60_000, retries: 2 });
      return body.result?.content ?? "";
    };
  }
  // ScraperAPI returns the HTML body directly.
  return async (url: string) => {
    const api = `https://api.scraperapi.com/?api_key=${encodeURIComponent(
      cfg.apiKey,
    )}&render=true&country_code=uk&url=${encodeURIComponent(url)}`;
    return politeFetch<string>(api, { json: false, timeoutMs: 60_000, retries: 2 });
  };
}
