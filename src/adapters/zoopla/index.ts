import type { PortalAdapter, AdapterCapabilities, Transport } from "../../core/adapter.js";
import { PortalBlockedError } from "../../core/adapter.js";
import type { Listing, LocationRef, RawListing, SearchCriteria } from "../../core/types.js";
import { politeFetch } from "../../enrichment/http.js";
import { slugify } from "../util.js";
import { makeUnblockerFetch, type UnblockerConfig } from "../unblocker.js";
import { parseSearchResults, normaliseListing, type ZooplaSearchPage } from "./parser.js";

const PAGE_SIZE = 25;
const MAX_PAGES = 40;

type HtmlGet = (url: string) => Promise<string>;

export interface ZooplaDeps {
  transport?: Transport;
  /** Unblocker config, required for hosted (datacentre IP) — Zoopla sits behind DataDome. */
  unblocker?: UnblockerConfig;
  /** Local stealth-browser fetch, injected when running from a residential IP. */
  browserGet?: HtmlGet;
  /** Override the HTML fetcher entirely (tests). */
  htmlGet?: HtmlGet;
  delay?: () => Promise<void>;
}

/**
 * Zoopla adapter. Zoopla is guarded by Cloudflare + DataDome, which 403s a
 * datacentre IP on the first request. Transport is therefore selected by mode:
 *   - hosted  → `unblocker` (commercial anti-bot bypass; cents/month at low volume)
 *   - local   → `browser` (stealth headless browser from the user's residential IP)
 *   - direct  → included for completeness; will be blocked from most servers.
 */
export class ZooplaAdapter implements PortalAdapter {
  readonly id = "zoopla";
  readonly capabilities: AdapterCapabilities = {
    maxResults: PAGE_SIZE * MAX_PAGES,
    needsUnblocker: true,
    supportsRadius: true,
    supportsRent: true,
  };
  readonly transport: Transport;

  private htmlGet: HtmlGet;
  private delay: () => Promise<void>;

  constructor(deps: ZooplaDeps = {}) {
    this.transport = deps.transport ?? "direct";
    this.delay = deps.delay ?? (() => new Promise((r) => setTimeout(r, 2500)));
    this.htmlGet = deps.htmlGet ?? this.pickTransport(deps);
  }

  private pickTransport(deps: ZooplaDeps): HtmlGet {
    if (this.transport === "unblocker") {
      if (!deps.unblocker) {
        return () => {
          throw new PortalBlockedError(this.id, "unblocker transport selected but no UNBLOCKER_API_KEY configured");
        };
      }
      return makeUnblockerFetch(deps.unblocker);
    }
    if (this.transport === "browser") {
      if (!deps.browserGet) {
        return () => {
          throw new PortalBlockedError(this.id, "browser transport selected but no stealth browser wired");
        };
      }
      return deps.browserGet;
    }
    // direct — will typically 403 from a server; fine from some residential IPs.
    return (url) => politeFetch<string>(url, { json: false, headers: { Accept: "text/html" } });
  }

  async resolveLocation(query: string): Promise<LocationRef[]> {
    const slug = slugify(query);
    if (!slug) return [];
    return [{ label: query, kind: "town", portalRefs: { zoopla: slug } }];
  }

  async *search(criteria: SearchCriteria, location: LocationRef): AsyncIterable<RawListing> {
    const slug = location.portalRefs[this.id];
    if (!slug) return;

    const first = await this.fetchPage(criteria, slug, 1);
    if (!first) return;
    for (const l of first.listings) yield toRaw(l);

    const pages = Math.min(Math.ceil(first.totalResults / PAGE_SIZE), MAX_PAGES);
    for (let page = 2; page <= pages; page++) {
      await this.delay();
      const next = await this.fetchPage(criteria, slug, page);
      if (!next || next.listings.length === 0) break;
      for (const l of next.listings) yield toRaw(l);
    }
  }

  private async fetchPage(
    criteria: SearchCriteria,
    slug: string,
    page: number,
  ): Promise<ZooplaSearchPage | undefined> {
    const url = buildUrl(criteria, slug, page);
    const html = await this.htmlGet(url);
    if (!html || (!html.includes("__NEXT_DATA__") && !html.includes("listingId"))) {
      throw new PortalBlockedError(this.id, "no data blob (DataDome block or wrong transport)");
    }
    return parseSearchResults(html, criteria.transactionType);
  }

  async getListing(portalListingId: string): Promise<RawListing> {
    const url = `https://www.zoopla.co.uk/for-sale/details/${portalListingId}`;
    const html = await this.htmlGet(url);
    const page = parseSearchResults(html, "sale");
    const listing = page?.listings.find((l) => l.portalListingId === portalListingId) ?? page?.listings[0];
    return { portal: this.id, portalListingId, raw: { listing, detail: true } };
  }

  normalise(raw: RawListing): Listing {
    const r = raw.raw as any;
    if (r?.detail && r.listing) return r.listing as Listing;
    if (r?.__normalised) return r.__normalised as Listing;
    return normaliseListing(r, "sale");
  }
}

function buildUrl(criteria: SearchCriteria, slug: string, page: number): string {
  const channel = criteria.transactionType === "rent" ? "to-rent" : "for-sale";
  const params = new URLSearchParams();
  if (page > 1) params.set("pn", String(page));
  if (criteria.minPrice != null) params.set("price_min", String(criteria.minPrice));
  if (criteria.maxPrice != null) params.set("price_max", String(criteria.maxPrice));
  if (criteria.minBedrooms != null) params.set("beds_min", String(criteria.minBedrooms));
  if (criteria.maxBedrooms != null) params.set("beds_max", String(criteria.maxBedrooms));
  const qs = params.toString();
  return `https://www.zoopla.co.uk/${channel}/property/${slug}/${qs ? `?${qs}` : ""}`;
}

function toRaw(l: Listing): RawListing {
  return { portal: "zoopla", portalListingId: l.portalListingId, raw: { __normalised: l } };
}
