import type { PortalAdapter, AdapterCapabilities, Transport } from "../../core/adapter.js";
import { PortalBlockedError } from "../../core/adapter.js";
import type { Listing, LocationRef, RawListing, SearchCriteria } from "../../core/types.js";
import { politeFetch } from "../../enrichment/http.js";
import { slugify } from "../util.js";
import { makeUnblockerFetch, type UnblockerConfig } from "../unblocker.js";
import { parseSearchResults } from "./parser.js";

type HtmlGet = (url: string) => Promise<string>;

export interface SpareRoomDeps {
  transport?: Transport;
  unblocker?: UnblockerConfig;
  browserGet?: HtmlGet;
  htmlGet?: HtmlGet;
}

/**
 * SpareRoom — rooms and flatshares (rent only). Data lives in static HTML
 * `data-listing-*` attributes, so the direct polite client works; if SpareRoom
 * ever hardens, the same browser/unblocker transport is available.
 */
export class SpareRoomAdapter implements PortalAdapter {
  readonly id = "spareroom";
  readonly capabilities: AdapterCapabilities = {
    maxResults: 300,
    needsUnblocker: false,
    supportsRadius: false,
    supportsRent: true,
  };
  readonly transport: Transport;
  private htmlGet: HtmlGet;

  constructor(deps: SpareRoomDeps = {}) {
    this.transport = deps.transport ?? "direct";
    this.htmlGet = deps.htmlGet ?? this.pick(deps);
  }

  private pick(deps: SpareRoomDeps): HtmlGet {
    if (this.transport === "unblocker" && deps.unblocker) return makeUnblockerFetch(deps.unblocker);
    if (this.transport === "browser" && deps.browserGet) return deps.browserGet;
    return (url) => politeFetch<string>(url, { json: false, headers: { Accept: "text/html" } });
  }

  async resolveLocation(query: string): Promise<LocationRef[]> {
    const slug = slugify(query);
    return slug ? [{ label: query, kind: "town", portalRefs: { spareroom: slug } }] : [];
  }

  async *search(criteria: SearchCriteria, location: LocationRef): AsyncIterable<RawListing> {
    if (criteria.transactionType !== "rent") return; // rooms are lettings only
    const slug = location.portalRefs[this.id];
    if (!slug) return;
    const params = new URLSearchParams();
    if (criteria.maxPrice != null) params.set("max_rent", String(criteria.maxPrice));
    const url = `https://www.spareroom.co.uk/flatshare/${slug}${params.toString() ? `?${params}` : ""}`;
    const html = await this.htmlGet(url);
    if (!html.includes("listing-result") && !html.includes("data-listing-id")) {
      throw new PortalBlockedError(this.id, "no listing markers (block or layout change)");
    }
    for (const l of parseSearchResults(html)) {
      if (criteria.maxPrice && l.price > 0 && l.rentPeriod === "pcm" && l.price > criteria.maxPrice) continue;
      yield { portal: this.id, portalListingId: l.portalListingId, raw: { __normalised: l } };
    }
  }

  async getListing(portalListingId: string): Promise<RawListing> {
    const url = `https://www.spareroom.co.uk/flatshare/flatshare_detail.pl?flatshare_id=${portalListingId}`;
    const html = await this.htmlGet(url);
    const list = parseSearchResults(html);
    return { portal: this.id, portalListingId, raw: { __normalised: list[0] } };
  }

  normalise(raw: RawListing): Listing {
    return (raw.raw as any).__normalised as Listing;
  }
}
