import type { FederatedListing, LatLng, Listing } from "../core/types.js";

/**
 * Cross-portal deduplication. The same physical property appears on several
 * portals with reworded copy and different CDN image URLs, so we cluster on
 * signals that survive that: geographic proximity, bedroom count, price, and
 * address-token overlap.
 *
 * A perceptual image hash is the single strongest signal but needs image
 * downloads + decoding; it plugs in via `opts.imageHash` (hosted tier) without
 * changing the clustering logic. Absent it, the geo+beds+price+address blend is
 * already strong for co-located listings.
 */

export interface DedupeOptions {
  /** Optional: precomputed perceptual hash per listing (portal:id -> 64-bit hex). */
  imageHash?: Map<string, string>;
  /** Metres within which two listings may be the same property. */
  proximityM?: number;
  /** Fractional price tolerance (0.03 = 3%). */
  priceTolerance?: number;
  /** Score in [0,1] above which two listings are judged the same. */
  threshold?: number;
}

const PORTAL_PRIORITY: Record<string, number> = { rightmove: 0, onthemarket: 1, zoopla: 2 };

const STOP = new Set(["flat", "the", "road", "street", "avenue", "close", "london", "lane", "drive", "court"]);

function addressTokens(a: string): Set<string> {
  return new Set(
    a
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 1 && !STOP.has(t)),
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Haversine distance in metres. */
export function distanceM(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

function hammingHex(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    let x = parseInt(a[i]!, 16) ^ parseInt(b[i]!, 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}

/** Similarity score in [0,1] that two listings are the same property. */
export function listingSimilarity(a: Listing, b: Listing, opts: DedupeOptions = {}): number {
  if (a.portal === b.portal) return 0; // never merge within a portal
  const proximityM = opts.proximityM ?? 55;
  const priceTol = opts.priceTolerance ?? 0.04;

  // Strongest: perceptual image hash, when available for both.
  if (opts.imageHash) {
    const ha = opts.imageHash.get(`${a.portal}:${a.portalListingId}`);
    const hb = opts.imageHash.get(`${b.portal}:${b.portalListingId}`);
    if (ha && hb && hammingHex(ha, hb) <= 6) return 1;
  }

  let score = 0;
  let weight = 0;

  if (a.coordinates && b.coordinates) {
    weight += 0.45;
    const d = distanceM(a.coordinates, b.coordinates);
    if (d <= proximityM) score += 0.45 * (1 - d / proximityM);
  }

  if (a.bedrooms != null && b.bedrooms != null) {
    weight += 0.15;
    if (a.bedrooms === b.bedrooms) score += 0.15;
  }

  if (a.price > 0 && b.price > 0) {
    weight += 0.2;
    const rel = Math.abs(a.price - b.price) / Math.max(a.price, b.price);
    if (rel <= priceTol) score += 0.2 * (1 - rel / priceTol);
  }

  weight += 0.2;
  score += 0.2 * jaccard(addressTokens(a.address), addressTokens(b.address));

  return weight > 0 ? score / weight : 0;
}

/** Pick the most complete listing in a cluster as the representative. */
function pickPrimary(listings: Listing[]): Listing {
  return [...listings].sort((a, b) => {
    const completeness = (l: Listing) =>
      (l.coordinates ? 2 : 0) +
      (l.floorAreaSqm ? 2 : 0) +
      (l.bathrooms != null ? 1 : 0) +
      l.imageUrls.length / 10 +
      (l.description ? 1 : 0);
    const diff = completeness(b) - completeness(a);
    if (Math.abs(diff) > 0.01) return diff;
    return (PORTAL_PRIORITY[a.portal] ?? 9) - (PORTAL_PRIORITY[b.portal] ?? 9);
  })[0]!;
}

/**
 * Cluster listings across portals and return one FederatedListing per physical
 * property. Uses union-find over pairwise similarity, bucketed by coarse geo so
 * it stays near-linear for typical result sizes.
 */
export function dedupeListings(listings: Listing[], opts: DedupeOptions = {}): FederatedListing[] {
  const threshold = opts.threshold ?? 0.6;
  const parent = listings.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const union = (i: number, j: number) => {
    parent[find(i)] = find(j);
  };

  if (listings.length <= 400) {
    // Small result sets: full pairwise pass. Cheap and can't miss a match to a
    // grid-boundary artefact when portals report jittered coordinates.
    for (let i = 0; i < listings.length; i++) {
      for (let j = i + 1; j < listings.length; j++) {
        if (listingSimilarity(listings[i]!, listings[j]!, opts) >= threshold) union(i, j);
      }
    }
  } else {
    // Large sets: bucket by a coarse ~1km grid (2dp) to stay near-linear while
    // keeping jittered duplicates in the same cell.
    const bucket = new Map<string, number[]>();
    const keyOf = (l: Listing) =>
      l.coordinates ? `${l.coordinates.lat.toFixed(2)},${l.coordinates.lng.toFixed(2)}` : "nogeo";
    listings.forEach((l, i) => {
      const k = keyOf(l);
      (bucket.get(k) ?? bucket.set(k, []).get(k)!).push(i);
    });
    for (const idxs of bucket.values()) {
      for (let x = 0; x < idxs.length; x++) {
        for (let y = x + 1; y < idxs.length; y++) {
          if (listingSimilarity(listings[idxs[x]!]!, listings[idxs[y]!]!, opts) >= threshold)
            union(idxs[x]!, idxs[y]!);
        }
      }
    }
  }

  const clusters = new Map<number, Listing[]>();
  listings.forEach((l, i) => {
    const root = find(i);
    (clusters.get(root) ?? clusters.set(root, []).get(root)!).push(l);
  });

  return [...clusters.values()].map((group) => ({
    primary: pickPrimary(group),
    portalListings: group,
  }));
}
