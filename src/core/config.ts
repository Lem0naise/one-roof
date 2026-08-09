import type { Transport } from "./adapter.js";

export type RunMode = "local" | "hosted";

/**
 * Resolved runtime configuration. Built once at process start from environment
 * variables; threaded into adapters and the enrichment client.
 */
export interface Config {
  mode: RunMode;

  /** Per-portal transport overrides. Defaults chosen by run-mode. */
  transports: Record<string, Transport>;

  /** Commercial unblocker (hosted Zoopla). Absent → Zoopla degrades in hosted mode. */
  unblocker?: {
    provider: "scrapfly" | "scraperapi";
    apiKey: string;
  };

  /** Enrichment datastore. SQLite file for local, Postgres URL for hosted. */
  enrichment:
    | { kind: "sqlite"; path: string }
    | { kind: "postgres"; url: string }
    | { kind: "none" };

  /** Politeness knobs, shared by all direct adapters. */
  politeness: {
    minDelayMs: number;
    maxDelayMs: number;
    maxConcurrencyPerPortal: number;
    userAgent: string;
  };

  cache: {
    listingTtlMs: number;
    searchTtlMs: number;
    locationTtlMs: number;
  };
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const DEFAULT_UA =
  "uk-property-mcp/0.1 (+https://github.com/; personal use; contact: set UK_PROPERTY_CONTACT)";

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mode: RunMode = env.UK_PROPERTY_MODE === "hosted" ? "hosted" : "local";

  const unblocker =
    env.UNBLOCKER_API_KEY && env.UNBLOCKER_PROVIDER
      ? {
          provider: (env.UNBLOCKER_PROVIDER as "scrapfly" | "scraperapi") ?? "scrapfly",
          apiKey: env.UNBLOCKER_API_KEY,
        }
      : undefined;

  // Zoopla/OpenRent transport: if an unblocker key is set, use it (works in both
  // local and hosted). Otherwise hosted has no other option (datacentre IP), and
  // local falls back to a stealth browser (must be wired by the embedder).
  const guardedTransport: Transport = unblocker ? "unblocker" : mode === "hosted" ? "unblocker" : "browser";

  let enrichment: Config["enrichment"];
  if (env.DATABASE_URL) {
    enrichment = { kind: "postgres", url: env.DATABASE_URL };
  } else if (env.UK_PROPERTY_SQLITE) {
    enrichment = { kind: "sqlite", path: env.UK_PROPERTY_SQLITE };
  } else {
    enrichment = { kind: "none" };
  }

  return {
    mode,
    transports: {
      rightmove: "direct",
      onthemarket: "direct",
      // Zoopla and OpenRent render/guard client-side: browser locally, unblocker hosted.
      zoopla: guardedTransport,
      openrent: guardedTransport,
    },
    unblocker,
    enrichment,
    politeness: {
      minDelayMs: Number(env.UK_PROPERTY_MIN_DELAY_MS ?? 2000),
      maxDelayMs: Number(env.UK_PROPERTY_MAX_DELAY_MS ?? 5000),
      maxConcurrencyPerPortal: Number(env.UK_PROPERTY_CONCURRENCY ?? 2),
      userAgent: env.UK_PROPERTY_UA ?? DEFAULT_UA,
    },
    cache: {
      listingTtlMs: 6 * HOUR,
      searchTtlMs: 1 * HOUR,
      locationTtlMs: 30 * DAY,
    },
  };
}
