import { readFileSync, existsSync } from "node:fs";
import type { FederatedListing, SearchCriteria } from "../core/types.js";

/**
 * In-memory listing store served from a collected snapshot (data/listings.json).
 * This is the "database" the hosted site reads from: fast, never blocked, and
 * every record keeps its original portal URL. A background collector refreshes
 * the snapshot; serving is fully decoupled from scraping.
 */

export interface StoredListing extends FederatedListing {
  /** Collection-area tags (e.g. ["london"]) used for area matching. */
  areas: string[];
}

export interface Snapshot {
  collectedAt: string;
  areas: string[];
  listings: StoredListing[];
}

export class ListingStore {
  private snapshot: Snapshot | undefined;

  constructor(path?: string) {
    if (path && existsSync(path)) {
      try {
        this.snapshot = JSON.parse(readFileSync(path, "utf8"));
      } catch {
        this.snapshot = undefined;
      }
    }
  }

  get loaded(): boolean {
    return !!this.snapshot && this.snapshot.listings.length > 0;
  }

  get collectedAt(): string | undefined {
    return this.snapshot?.collectedAt;
  }

  get coveredAreas(): string[] {
    return this.snapshot?.areas ?? [];
  }

  get size(): number {
    return this.snapshot?.listings.length ?? 0;
  }

  /**
   * Search the snapshot. Matches the query against area tags, address text and
   * postcode, then applies the structured filters. Sorted cheapest first.
   */
  search(query: string, criteria: SearchCriteria, limit = 120): StoredListing[] {
    if (!this.snapshot) return [];
    const q = query.trim().toLowerCase();
    const out: StoredListing[] = [];

    // Price floors drop parse errors and shared-ownership "share" prices that
    // would otherwise dominate a cheapest-first list and mislead.
    const floor = criteria.transactionType === "rent" ? 100 : 50_000;

    for (const item of this.snapshot.listings) {
      const p = item.primary;
      if (p.transactionType !== criteria.transactionType) continue;
      if (p.price < floor) continue;
      if (criteria.minPrice != null && p.price < criteria.minPrice) continue;
      if (criteria.maxPrice != null && p.price > criteria.maxPrice) continue;
      if (criteria.minBedrooms != null && (p.bedrooms ?? 0) < criteria.minBedrooms) continue;
      if (criteria.maxBedrooms != null && p.bedrooms != null && p.bedrooms > criteria.maxBedrooms) continue;

      if (q && !this.matchesArea(item, q)) continue;
      out.push(item);
    }
    out.sort((a, b) => a.primary.price - b.primary.price);
    return out.slice(0, limit);
  }

  private matchesArea(item: StoredListing, q: string): boolean {
    if (item.areas.some((a) => a.toLowerCase() === q || q.includes(a.toLowerCase()))) return true;
    const p = item.primary;
    if (p.address.toLowerCase().includes(q)) return true;
    if (p.postcode && p.postcode.toLowerCase().replace(/\s+/g, "").startsWith(q.replace(/\s+/g, ""))) return true;
    return false;
  }
}
