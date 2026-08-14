import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { PortalAdapter } from "../core/adapter.js";
import type { EnrichmentClient } from "../enrichment/client.js";
import type { SearchCriteria, TransactionType } from "../core/types.js";
import { federatedSearch } from "../federation/search.js";
import { resolvePortalLocation } from "../federation/locate.js";
import { dedupeListings } from "../federation/dedup.js";
import type { Snapshot, StoredListing } from "../store/listingStore.js";

export interface CollectPlan {
  /** Areas to collect, as free-text the adapters can resolve (e.g. "London"). */
  areas: string[];
  types: TransactionType[];
  /** Bedroom counts to sweep so the snapshot spans the range, not just cheapest. */
  bedrooms: number[];
  maxPerPortalPerQuery: number;
}

export const DEFAULT_PLAN: CollectPlan = {
  // "London" resolves to the whole Greater London footprint but returns a thin
  // spread of it, so the busiest boroughs and commuter towns are collected in
  // their own right. Anywhere not listed here still works: it falls through to
  // a live portal search at query time.
  areas: [
    "London",
    "Leeds",
    "Manchester",
    "Croydon",
    "Bromley",
    "Camden",
    "Hackney",
    "Ealing",
    "Watford",
    "Reading",
    "Bristol",
    "Birmingham",
    "Glasgow",
  ],
  types: ["sale", "rent"],
  bedrooms: [1, 2, 3, 4],
  maxPerPortalPerQuery: 30,
};

/**
 * Collect listings into a snapshot. Runs from a residential/non-blocked IP (or
 * via unblocker transport), sweeping each area × type × bedroom count so the
 * result spans the market. Dedupes globally and stamps each record with its area.
 */
export async function collect(
  adapters: PortalAdapter[],
  enrichment: EnrichmentClient,
  plan: CollectPlan,
  log: (m: string) => void = () => {},
): Promise<Snapshot> {
  const byKey = new Map<string, StoredListing>();

  for (const area of plan.areas) {
    const location = await resolvePortalLocation(adapters, enrichment, area);
    if (!location) {
      log(`! could not resolve area: ${area}`);
      continue;
    }
    const usable = adapters.filter((a) => location.portalRefs[a.id]);
    const areaTag = area.toLowerCase();

    for (const type of plan.types) {
      for (const beds of plan.bedrooms) {
        const criteria: SearchCriteria = {
          transactionType: type,
          minBedrooms: beds,
          maxBedrooms: beds,
        };
        const res = await federatedSearch(usable, enrichment, criteria, location, {
          maxPerPortal: plan.maxPerPortalPerQuery,
          enrichTop: 0, // enrichment is a separate, slower pass
        });
        for (const fed of res.results) {
          const key = `${fed.primary.portal}:${fed.primary.portalListingId}`;
          const existing = byKey.get(key);
          if (existing) {
            if (!existing.areas.includes(areaTag)) existing.areas.push(areaTag);
          } else {
            byKey.set(key, { ...fed, areas: [areaTag] });
          }
        }
        log(`${area}/${type}/${beds}bed → +${res.results.length} (total ${byKey.size})`);
      }
    }
  }

  return {
    collectedAt: new Date().toISOString(),
    areas: plan.areas.map((a) => a.toLowerCase()),
    listings: [...byKey.values()],
  };
}

/**
 * Keep only the images the surface can actually show. Image URLs were 1.8MB of
 * a 6.3MB snapshot and the board renders one per home, so carrying twenty per
 * listing is weight the server loads into memory for nothing.
 */
const IMAGES_KEPT = 2;

export function writeSnapshot(snapshot: Snapshot, path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const slim: Snapshot = {
    ...snapshot,
    listings: snapshot.listings.map((l) => ({
      ...l,
      primary: { ...l.primary, imageUrls: l.primary.imageUrls.slice(0, IMAGES_KEPT) },
      portalListings: l.portalListings.map((p) => ({ ...p, imageUrls: p.imageUrls.slice(0, IMAGES_KEPT) })),
    })),
  };
  writeFileSync(path, JSON.stringify(slim));
}
