import type { Listing, TransactionType } from "../../core/types.js";
import { extractNextData, parsePriceGBP, mapKind } from "../util.js";

/**
 * Zoopla parser. Zoopla is a Next.js app; listings live in `__NEXT_DATA__`.
 * Zoopla's exact field paths shift between releases, so this parser probes the
 * known locations and maps defensively. It is validated here against a
 * synthetic fixture; the field mapping should be re-checked against a live
 * response the first time the unblocker transport is enabled (see NOTICE).
 */

export { extractNextData };

/** Candidate paths where Zoopla has kept its results array across versions. */
function findListingsArray(nextData: any): any[] | undefined {
  const pp = nextData?.props?.pageProps ?? {};
  const candidates = [
    pp.regularListingsFormatted,
    pp.listings?.regular,
    pp.searchResults?.listings,
    pp.data?.listings,
    nextData?.props?.initialReduxState?.results?.listings,
  ];
  return candidates.find((c) => Array.isArray(c) && c.length > 0);
}

function findTotal(nextData: any): number {
  const pp = nextData?.props?.pageProps ?? {};
  const raw = pp.pagination?.totalResults ?? pp.totalResults ?? pp.searchResults?.pagination?.totalResults ?? 0;
  return Number(String(raw).replace(/[^\d]/g, "")) || 0;
}

export interface ZooplaSearchPage {
  totalResults: number;
  listings: Listing[];
}

export function parseSearchResults(html: string, transactionType: TransactionType): ZooplaSearchPage | undefined {
  const nextData = extractNextData(html);
  if (!nextData) return undefined;
  const arr = findListingsArray(nextData);
  if (!arr) return { totalResults: findTotal(nextData), listings: [] };
  return {
    totalResults: findTotal(nextData),
    listings: arr.map((item) => normaliseListing(item, transactionType)).filter((l) => l.portalListingId),
  };
}

export function normaliseListing(item: any, transactionType: TransactionType): Listing {
  const id = String(item.listingId ?? item.id ?? "");
  const isRent = transactionType === "rent";

  // Price can be a number, a formatted string, or nested under price.*.
  const priceRaw = item.price ?? item.pricing?.value ?? item.priceTitle;
  const price = typeof priceRaw === "number" ? priceRaw : parsePriceGBP(String(priceRaw ?? ""));

  const lat = item.location?.coordinates?.latitude ?? item.lat ?? item.latitude;
  const lng = item.location?.coordinates?.longitude ?? item.lng ?? item.longitude;

  const images: string[] = Array.isArray(item.images)
    ? item.images.map((im: any) => (typeof im === "string" ? im : im?.url ?? im?.src)).filter(Boolean)
    : [item.image?.src ?? item.imageUrl].filter(Boolean);

  const address = item.address ?? item.displayAddress ?? item.title ?? "";

  return {
    portal: "zoopla",
    portalListingId: id,
    url: item.listingUris?.detail
      ? `https://www.zoopla.co.uk${item.listingUris.detail}`
      : `https://www.zoopla.co.uk/${isRent ? "to-rent" : "for-sale"}/details/${id}`,
    transactionType,
    status: "available",
    price,
    rentPeriod: isRent ? "pcm" : undefined,
    title: item.title ?? item.propertyType ?? "",
    address,
    coordinates: typeof lat === "number" && typeof lng === "number" ? { lat, lng } : undefined,
    propertyKind: mapKind(item.propertyType ?? item.title),
    bedrooms: numOr(item.numBeds ?? item.bedrooms ?? item.beds),
    bathrooms: numOr(item.numBaths ?? item.bathrooms ?? item.baths),
    description: item.shortDescription ?? item.summaryDescription,
    imageUrls: images,
    agent: item.branch || item.agentName ? { name: item.branch?.name ?? item.agentName ?? "" } : undefined,
    addedOrReduced: item.publishedOnLabel ?? item.listingUpdateReason,
  };
}

function numOr(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}
