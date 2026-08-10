import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Config } from "../core/config.js";
import { EnrichmentClient } from "../enrichment/client.js";
import { MemoryCache, type Cache } from "../enrichment/cache.js";
import { ListingStore } from "../store/listingStore.js";
import { RightmoveAdapter } from "../adapters/rightmove/index.js";
import { OnTheMarketAdapter } from "../adapters/onthemarket/index.js";
import { ZooplaAdapter } from "../adapters/zoopla/index.js";
import { OpenRentAdapter } from "../adapters/openrent/index.js";
import { SpareRoomAdapter } from "../adapters/spareroom/index.js";
import { makeUnblockerFetch } from "../adapters/unblocker.js";
import type { PortalAdapter } from "../core/adapter.js";
import { federatedSearch } from "../federation/search.js";
import { resolvePortalLocation } from "../federation/locate.js";
import { TOOLS, type ToolContext } from "./tools.js";

/**
 * Build the adapters + enrichment context once. Shared by the MCP server and,
 * in hosted mode, the web API — so both search the same way over the same cache.
 */
export function createContext(config: Config, cache: Cache = new MemoryCache()): ToolContext {
  // When an unblocker key is set, route the "direct" portals through it too so
  // live pulls work from a datacentre IP (Render). Local mode leaves them direct.
  const unblock = config.unblocker ? makeUnblockerFetch(config.unblocker) : undefined;
  const adapters: PortalAdapter[] = [
    new RightmoveAdapter({ transport: config.transports.rightmove ?? "direct", htmlGet: unblock }),
    new OnTheMarketAdapter({ transport: config.transports.onthemarket ?? "direct", htmlGet: unblock }),
    new ZooplaAdapter({
      transport: config.transports.zoopla ?? "browser",
      unblocker: config.unblocker,
    }),
    new OpenRentAdapter({
      transport: config.transports.openrent ?? "browser",
      unblocker: config.unblocker,
    }),
    new SpareRoomAdapter({ transport: config.transports.spareroom ?? "direct", unblocker: config.unblocker }),
  ];
  const store = new ListingStore(process.env.UK_PROPERTY_SNAPSHOT ?? "data/listings.json");
  return { config, enrichment: new EnrichmentClient(cache), adapters, store };
}

export interface BuildServerOptions {
  /** Reuse an existing context (hosted mode shares one across sessions). */
  ctx?: ToolContext;
  /** Register ChatGPT deep-research `search`/`fetch` aliases (hosted transport). */
  chatgptAliases?: boolean;
}

/**
 * Build the MCP server and register the ten-tool surface. Transport-agnostic:
 * the stdio and http entrypoints each connect their own transport.
 */
export function buildServer(config: Config, opts: BuildServerOptions = {}): McpServer {
  const server = new McpServer({ name: "uk-property-mcp", version: "0.1.0" });
  const ctx = opts.ctx ?? createContext(config);

  for (const tool of TOOLS) {
    server.registerTool(
      tool.name,
      { title: tool.title, description: tool.description, inputSchema: tool.inputSchema },
      async (args: Record<string, unknown>) => {
        try {
          return await tool.handler(args ?? {}, ctx);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            content: [{ type: "text" as const, text: JSON.stringify({ error: message, tool: tool.name }, null, 2) }],
            isError: true,
          };
        }
      },
    );
  }

  if (opts.chatgptAliases) registerChatgptAliases(server, ctx);
  return server;
}

/**
 * ChatGPT deep-research connectors call specifically-named `search` and `fetch`
 * tools. These thin aliases map onto the federated search + listing detail so a
 * ChatGPT user gets the same results as a Claude user.
 */
function registerChatgptAliases(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    "search",
    {
      title: "Search UK property",
      description:
        "Search UK homes for sale or rent across every portal. Returns result ids to pass to `fetch`.",
      inputSchema: { query: z.string().describe("e.g. '2 bed flats in Leeds under 270k to buy'") },
    },
    async (args: Record<string, unknown>) => {
      const parsed = parseQuery(String(args.query ?? ""));
      const location = await resolvePortalLocation(ctx.adapters, ctx.enrichment, parsed.location);
      if (!location) return textResult({ results: [] });
      const usable = ctx.adapters.filter((a) => location.portalRefs[a.id]);
      const res = await federatedSearch(usable, ctx.enrichment, parsed.criteria, location, { maxPerPortal: 40 });
      return textResult({
        results: res.results.slice(0, 40).map((f) => ({
          id: `${f.primary.portal}:${f.primary.portalListingId}`,
          title: `£${f.primary.price.toLocaleString()} · ${f.primary.bedrooms ?? "?"} bed ${
            f.primary.propertyKind ?? ""
          } · ${f.primary.address}`,
          url: f.primary.url,
        })),
      });
    },
  );

  server.registerTool(
    "fetch",
    {
      title: "Fetch a property",
      description: "Fetch full detail + open-data enrichment for a result id from `search` (portal:listingId).",
      inputSchema: { id: z.string() },
    },
    async (args: Record<string, unknown>) => {
      const [portal, listingId] = String(args.id ?? "").split(":");
      const adapter = ctx.adapters.find((a) => a.id === portal);
      if (!adapter || !listingId) return textResult({ error: "unknown id" });
      const raw = await adapter.getListing(listingId);
      const listing = adapter.normalise(raw);
      return textResult({ id: args.id, title: listing.address, url: listing.url, text: JSON.stringify(listing) });
    },
  );
}

function textResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

/** Minimal natural-language query parser for the ChatGPT `search` alias. */
function parseQuery(q: string): { location: string; criteria: import("../core/types.js").SearchCriteria } {
  const lower = q.toLowerCase();
  const rent = /\b(rent|to let|letting|pcm|per month)\b/.test(lower);
  const beds = lower.match(/(\d+)\s*(?:\+)?\s*bed/);
  const under = lower.match(/(?:under|below|max|up to)\s*£?\s*([\d,.]+)\s*(k|m)?/);
  const price = under ? scale(under[1]!, under[2]) : undefined;
  // Location: strip known qualifiers.
  const location = q
    .replace(/\b(\d+\s*(?:\+)?\s*bed(room)?s?)\b/gi, "")
    .replace(/\b(to buy|for sale|to rent|to let|letting|under|below|max|up to|£[\d,.]+k?m?)\b/gi, "")
    .replace(/\bin\b/gi, " ")
    .replace(/[^\w\s,'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return {
    location: location || q,
    criteria: {
      transactionType: rent ? "rent" : "sale",
      maxPrice: price,
      minBedrooms: beds ? Number(beds[1]) : undefined,
    },
  };
}

function scale(n: string, suffix?: string): number {
  const base = Number(n.replace(/,/g, ""));
  if (suffix === "k") return base * 1_000;
  if (suffix === "m") return base * 1_000_000;
  return base;
}
