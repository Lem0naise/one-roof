import type { PortalAdapter, AdapterCapabilities, Transport } from "../../core/adapter.js";
import { PortalBlockedError } from "../../core/adapter.js";
import type { Listing, LocationRef, RawListing, SearchCriteria } from "../../core/types.js";
import { politeFetch } from "../../enrichment/http.js";
import { slugify } from "../util.js";
import { makeUnblockerFetch, type UnblockerConfig } from "../unblocker.js";
import { parseSearchResults } from "./parser.js";

type HtmlGet = (url: string) => Promise<string>;

export interface OpenRentDeps {
  transport?: Transport;
  unblocker?: UnblockerConfig;
  browserGet?: HtmlGet;
  htmlGet?: HtmlGet;
}

/**
 * OpenRent — direct-from-landlord lettings (rent only). Prices render
 * client-side, so like Zoopla it uses the pluggable transport: a JS-executing
 * browser (local) or an unblocker (hosted). On the plain client it still yields
 * ids/coords/beds/type/address, but not price.
 */
export class OpenRentAdapter implements PortalAdapter {
  readonly id = "openrent";
  readonly capabilities: AdapterCapabilities = {
    maxResults: 400,
    needsUnblocker: false,
    supportsRadius: true,
    supportsRent: true,
  };
  readonly transport: Transport;
  private htmlGet: HtmlGet;

  constructor(deps: OpenRentDeps = {}) {
    this.transport = deps.transport ?? "direct";
    this.htmlGet = deps.htmlGet ?? this.pick(deps);
  }

  private pick(deps: OpenRentDeps): HtmlGet {
    if (this.transport === "unblocker" && deps.unblocker) return makeUnblockerFetch(deps.unblocker);
    if (this.transport === "browser" && deps.browserGet) return deps.browserGet;
    return (url) => politeFetch<string>(url, { json: false, headers: { Accept: "text/html" } });
  }

  async resolveLocation(query: string): Promise<LocationRef[]> {
    const slug = slugify(query);
    return slug ? [{ label: query, kind: "town", portalRefs: { openrent: slug } }] : [];
  }

  async *search(criteria: SearchCriteria, location: LocationRef): AsyncIterable<RawListing> {
    if (criteria.transactionType !== "rent") return; // OpenRent is lettings only
    const slug = location.portalRefs[this.id];
    if (!slug) return;
    const url = buildUrl(criteria, slug);
    const html = await this.htmlGet(url);
    if (!html.includes("PROPERTYIDS") && !html.includes("data-listing-id")) {
      throw new PortalBlockedError(this.id, "no listing markers (block or layout change)");
    }
    const page = parseSearchResults(html);
    for (const l of page.listings) {
      // Keep only listings that satisfy the price filter when price is known.
      if (criteria.maxPrice && l.price > 0 && l.price > criteria.maxPrice) continue;
      if (criteria.minBedrooms != null && l.bedrooms != null && l.bedrooms < criteria.minBedrooms) continue;
      yield { portal: this.id, portalListingId: l.portalListingId, raw: { __normalised: l } };
    }
  }

  async getListing(portalListingId: string): Promise<RawListing> {
    const html = await this.htmlGet(`https://www.openrent.co.uk/${portalListingId}`);
    const page = parseSearchResults(html);
    return { portal: this.id, portalListingId, raw: { __normalised: page.listings[0] } };
  }

  normalise(raw: RawListing): Listing {
    return (raw.raw as any).__normalised as Listing;
  }
}

function buildUrl(criteria: SearchCriteria, slug: string): string {
  const params = new URLSearchParams({ term: slug });
  if (criteria.maxPrice != null) params.set("prices_max", String(criteria.maxPrice));
  if (criteria.minPrice != null) params.set("prices_min", String(criteria.minPrice));
  if (criteria.minBedrooms != null) params.set("bedrooms_min", String(criteria.minBedrooms));
  return `https://www.openrent.co.uk/properties-to-rent/${slug}?${params.toString()}`;
}
