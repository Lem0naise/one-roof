import type {
  Listing,
  LocationRef,
  RawListing,
  SearchCriteria,
} from "./types.js";

/**
 * How an adapter reaches a portal. Set per run-mode:
 *   - "direct"    : plain polite HTTP from the current IP (Rightmove, OnTheMarket).
 *   - "browser"   : local stealth headless browser (Zoopla in local mode).
 *   - "unblocker" : route via a commercial unblocker API (Zoopla in hosted mode).
 */
export type Transport = "direct" | "browser" | "unblocker";

export interface AdapterCapabilities {
  /** Hard cap on results the portal will paginate through for one query. */
  maxResults: number;
  /** Whether the portal needs an unblocker/browser to fetch at all from a datacentre IP. */
  needsUnblocker: boolean;
  /** Whether the portal supports polygon/radius search. */
  supportsRadius: boolean;
  /** Whether rentals are supported. */
  supportsRent: boolean;
}

/**
 * One contract per portal. Adding a fourth or tenth portal is a single file
 * implementing this interface plus a registry entry.
 *
 * The federation layer drives adapters uniformly; nothing above this line
 * knows a portal's HTML shape or anti-bot posture.
 */
export interface PortalAdapter {
  readonly id: string;
  readonly capabilities: AdapterCapabilities;
  /** Selected transport for this run; defaults set by run-mode config. */
  readonly transport: Transport;

  /** Resolve free text to this portal's location identifier(s). */
  resolveLocation(query: string): Promise<LocationRef[]>;

  /**
   * Stream listings for a criteria+location. Implementations page lazily and
   * yield as they go so the tiling layer can stop early or subdivide.
   */
  search(criteria: SearchCriteria, location: LocationRef): AsyncIterable<RawListing>;

  /** Fetch a single listing's full detail by its portal id. */
  getListing(portalListingId: string): Promise<RawListing>;

  /** Narrow a RawListing from this portal into the normalised shape. */
  normalise(raw: RawListing): Listing;
}

/** Thrown when a portal hard-blocks the polite client (repeated 403s, challenge pages). */
export class PortalBlockedError extends Error {
  constructor(
    public readonly portal: string,
    message: string,
  ) {
    super(message);
    this.name = "PortalBlockedError";
  }
}
