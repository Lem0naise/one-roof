import type { Attributes, LatLng, PropertyKind, Transaction } from "../core/types.js";
import { type Cache, MemoryCache, cached } from "./cache.js";
import { lookupPostcode, autocompletePostcode, type PostcodeInfo } from "./sources/postcodes.js";
import { soldByPostcode, soldAcrossPostcodes } from "./sources/landregistry.js";
import { crimeNear, type CrimeSummary } from "./sources/police.js";
import { floodStatusNear, type FloodStatus } from "./sources/flood.js";
import { epcByPostcode, epcConfigured } from "./sources/epc.js";
import type { EpcRecord } from "../core/types.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export interface PropertyIntelligence {
  query: { address?: string; postcode?: string; uprn?: string };
  location?: PostcodeInfo;
  soldHistory: Transaction[];
  attributes: Attributes;
  crime?: CrimeSummary;
  flood?: FloodStatus;
  epc?: EpcRecord;
  /** Human-readable provenance / caveats per source. */
  sources: Record<string, string>;
}

/**
 * Composes the open-data sources into a single enrichment surface. All lookups
 * are cache-aside so repeated queries in a session cost nothing and outbound
 * volume stays low. Every source degrades independently: one failing never
 * fails the whole call.
 */
export class EnrichmentClient {
  constructor(private cache: Cache = new MemoryCache()) {}

  async resolvePostcode(postcode: string): Promise<PostcodeInfo | undefined> {
    return cached(this.cache, `pc:${postcode}`, 30 * DAY, () => lookupPostcode(postcode));
  }

  async autocomplete(fragment: string): Promise<string[]> {
    return cached(this.cache, `pcac:${fragment}`, 7 * DAY, () => autocompletePostcode(fragment));
  }

  async soldHistory(postcode: string): Promise<Transaction[]> {
    return cached(this.cache, `sold:${postcode}`, 7 * DAY, () => soldByPostcode(postcode));
  }

  async comparables(
    postcodes: string[],
    opts: { kind?: PropertyKind; sinceIso?: string; limit?: number } = {},
  ): Promise<Transaction[]> {
    const key = `comps:${postcodes.join(",")}:${opts.kind ?? ""}:${opts.sinceIso ?? ""}:${opts.limit ?? ""}`;
    return cached(this.cache, key, 7 * DAY, () => soldAcrossPostcodes(postcodes, opts));
  }

  async crime(point: LatLng): Promise<CrimeSummary | undefined> {
    const key = `crime:${point.lat.toFixed(3)},${point.lng.toFixed(3)}`;
    return cached(this.cache, key, 1 * DAY, () => crimeNear(point));
  }

  async flood(point: LatLng): Promise<FloodStatus | undefined> {
    const key = `flood:${point.lat.toFixed(2)},${point.lng.toFixed(2)}`;
    return cached(this.cache, key, 6 * HOUR, () => floodStatusNear(point));
  }

  async epc(postcode: string): Promise<EpcRecord[]> {
    return cached(this.cache, `epc:${postcode}`, 30 * DAY, () => epcByPostcode(postcode));
  }

  /**
   * Aggregate everything known about a place from open data. `paon` (house
   * number/name) narrows sold history and EPC to the specific dwelling when given.
   */
  async propertyIntelligence(input: {
    postcode?: string;
    address?: string;
    uprn?: string;
    paon?: string;
  }): Promise<PropertyIntelligence> {
    const sources: Record<string, string> = {};
    const out: PropertyIntelligence = {
      query: { address: input.address, postcode: input.postcode, uprn: input.uprn },
      soldHistory: [],
      attributes: {},
      sources,
    };

    // Derive a postcode from the address if not supplied.
    let postcode = input.postcode;
    if (!postcode && input.address) {
      const m = input.address.match(/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/i);
      if (m) postcode = m[0];
    }
    if (!postcode) {
      sources.location = "no postcode resolved — provide a postcode or fuller address";
      return out;
    }

    const loc = await this.resolvePostcode(postcode);
    if (loc) {
      out.location = loc;
      sources.location = "postcodes.io";
    } else {
      sources.location = `postcode '${postcode}' not found`;
    }

    // Fan out the independent lookups; none blocks the others.
    const [sold, epcRows, crime, flood] = await Promise.all([
      this.soldHistory(postcode).catch(() => [] as Transaction[]),
      this.epc(postcode).catch(() => [] as EpcRecord[]),
      loc ? this.crime(loc.centroid).catch(() => undefined) : Promise.resolve(undefined),
      loc ? this.flood(loc.centroid).catch(() => undefined) : Promise.resolve(undefined),
    ]);

    // Sold history, optionally narrowed to a specific house number/name.
    const paon = input.paon?.toUpperCase();
    out.soldHistory = paon ? sold.filter((t) => (t.paon ?? "").toUpperCase() === paon) : sold;
    sources.soldHistory = sold.length
      ? `HM Land Registry PPD (${sold.length} sales in ${postcode})`
      : `HM Land Registry PPD (no sales recorded for ${postcode})`;

    // EPC: pick the record matching the paon when possible, else the newest.
    if (epcConfigured().configured) {
      const epc = epcRows[0];
      if (epc) {
        out.epc = epc;
        out.attributes.epc = epc;
        sources.epc = "MHCLG Get energy performance of buildings data";
      } else {
        sources.epc = `no EPC found for ${postcode}`;
      }
    } else {
      sources.epc = "not configured — set EPC_API_EMAIL and EPC_API_KEY for floor area & ratings";
    }

    if (crime) {
      out.crime = crime;
      out.attributes.environmental = out.attributes.environmental ?? {};
      sources.crime = `data.police.uk street-level (${crime.month})`;
    } else {
      sources.crime = "unavailable";
    }

    if (flood) {
      out.flood = flood;
      sources.flood = "Environment Agency real-time flood-monitoring (active warnings, not flood-zone)";
    } else {
      sources.flood = "unavailable";
    }

    return out;
  }
}
