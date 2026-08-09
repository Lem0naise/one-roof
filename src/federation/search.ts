import type { PortalAdapter } from "../core/adapter.js";
import { PortalBlockedError } from "../core/adapter.js";
import type {
  FederatedListing,
  Listing,
  LocationRef,
  SearchCriteria,
  SearchResult,
  SourceReport,
} from "../core/types.js";
import type { EnrichmentClient } from "../enrichment/client.js";
import { extractPostcode } from "../mcp/intelligence.js";
import { postcodesNear } from "../enrichment/sources/postcodes.js";
import { dedupeListings } from "./dedup.js";

export interface FederatedSearchOptions {
  /** Hard cap on listings pulled per portal (keeps request volume sane). */
  maxPerPortal?: number;
  /** Enrich at most this many top results (each enrichment is a lookup). */
  enrichTop?: number;
}

/**
 * Run a search across one or more portal adapters, then enrich the top results
 * with open data (last-sold, EPC floor area, £/sqft). Dedup across portals is a
 * Phase 4 concern; with a single adapter this is a straight pass-through that
 * already reports coverage and provenance.
 */
export async function federatedSearch(
  adapters: PortalAdapter[],
  enrichment: EnrichmentClient,
  criteria: SearchCriteria,
  location: LocationRef,
  opts: FederatedSearchOptions = {},
): Promise<SearchResult> {
  const maxPerPortal = opts.maxPerPortal ?? 75;
  const enrichTop = opts.enrichTop ?? 15;

  const sources: SourceReport[] = [];
  const all: Listing[] = [];

  for (const adapter of adapters) {
    let count = 0;
    let blocked = false;
    let hitCap = false;
    try {
      for await (const raw of adapter.search(criteria, location)) {
        all.push(adapter.normalise(raw));
        if (++count >= maxPerPortal) {
          hitCap = true;
          break;
        }
      }
    } catch (err) {
      blocked = err instanceof PortalBlockedError;
      sources.push({
        portal: adapter.id,
        status: blocked ? "blocked" : "degraded",
        listingsReturned: count,
        cacheHit: false,
        note: err instanceof Error ? err.message : String(err),
      });
      continue;
    }
    sources.push({
      portal: adapter.id,
      status: "ok",
      listingsReturned: count,
      cacheHit: false,
      note: hitCap ? `capped at ${maxPerPortal}; more available` : undefined,
    });
  }

  // Drop junk rows (promo/development placeholders with no price or address).
  const valid = all.filter((l) => l.price > 0 && (l.address.length > 0 || l.coordinates));

  // Deduplicate across portals into one record per physical property.
  const deduped = dedupeListings(valid);

  // Sort by price ascending so the cheapest surface first, then enrich top N.
  deduped.sort((a, b) => a.primary.price - b.primary.price);
  const results: FederatedListing[] = [];
  for (let i = 0; i < deduped.length; i++) {
    const fed = deduped[i]!;
    if (i < enrichTop) await enrichOne(fed, enrichment);
    results.push(fed);
  }

  const anyCapped = sources.some((s) => s.note?.includes("capped"));
  return {
    results,
    coverage: anyCapped ? "partial" : "complete",
    sources,
  };
}

/** Attach last-sold, EPC floor area, and derived £/sqft to one federated result. */
async function enrichOne(fed: FederatedListing, enrichment: EnrichmentClient): Promise<void> {
  const listing = fed.primary;
  // Rightmove search rows often carry only an outcode. Fall back to
  // reverse-geocoding the listing's coordinates to a full postcode.
  let postcode = listing.postcode ?? extractPostcode(listing.address);
  if (!postcode && listing.coordinates) {
    const near = await postcodesNear(listing.coordinates, 1).catch(() => []);
    postcode = near[0]?.postcode;
  }
  if (!postcode) return;

  const [sold, epcRows] = await Promise.all([
    enrichment.soldHistory(postcode).catch(() => []),
    enrichment.epc(postcode).catch(() => []),
  ]);

  const epc = epcRows[0];
  const floorAreaSqm = listing.floorAreaSqm ?? epc?.floorAreaSqm;
  fed.property = {
    uprn: undefined,
    transactions: sold.slice(0, 5),
    attributes: { epc, councilTaxBand: undefined },
  };

  if (floorAreaSqm && floorAreaSqm > 0 && listing.transactionType === "sale") {
    const sqft = floorAreaSqm * 10.7639;
    fed.pricePerSqft = Math.round(listing.price / sqft);
  }
}
