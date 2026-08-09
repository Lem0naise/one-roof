import type { Listing } from "../../core/types.js";
import { parsePriceGBP, mapKind } from "../util.js";

/**
 * OpenRent parser. OpenRent is direct-from-landlord lettings (inventory that
 * often never reaches Rightmove). The listing page embeds parallel JS arrays
 * (PROPERTYIDS + PROPERTYLISTLATITUDES/LONGITUDES) for ids and coordinates; the
 * per-card image `alt` encodes "N Bed <Type>, <Street>, <Outcode>". Prices are
 * rendered client-side, so a full price needs the browser/unblocker transport —
 * from static HTML we still recover id, coords, beds, type and address.
 */

/**
 * Extract a numeric JS array (`var NAME = [ 1, 2, 3 ];`) from scraped HTML.
 * These arrays only ever hold ids/coordinates, so parse the numbers directly —
 * never eval scraped content (that would be remote code execution if a portal's
 * page were tampered with).
 */
function jsArray(html: string, name: string): number[] {
  const m = html.match(new RegExp(`var\\s+${name}\\s*=\\s*(\\[[\\s\\S]*?\\])\\s*;`));
  if (!m) return [];
  const nums = m[1]!.match(/-?\d+(?:\.\d+)?/g);
  return nums ? nums.map(Number).filter((n) => Number.isFinite(n)) : [];
}

export interface OpenRentPage {
  listings: Listing[];
}

export function parseSearchResults(html: string): OpenRentPage {
  const ids = jsArray(html, "PROPERTYIDS");
  const lats = jsArray(html, "PROPERTYLISTLATITUDES");
  const lngs = jsArray(html, "PROPERTYLISTLONGITUDES");

  // Each card: data-listing-id + an image whose alt encodes beds/type/address.
  const cards = new Map<string, { alt?: string; img?: string; price?: number }>();
  for (const m of html.matchAll(/data-listing-id="(\d+)"/g)) cards.set(m[1]!, cards.get(m[1]!) ?? {});
  for (const m of html.matchAll(/listings\/(\d+)\/[^"']+\.(?:jpe?g|png|webp)[^"']*/gi)) {
    const c = cards.get(m[0]!.match(/listings\/(\d+)/)![1]!);
    if (c && !c.img) c.img = `https:${m[0]!.startsWith("//") ? m[0] : "//imagescdn.openrent.co.uk/" + m[0]}`;
  }
  // Image alts, in DOM order, align to the cards' order.
  const alts = [...html.matchAll(/class="propertyPic[^"]*"[^>]*alt="([^"]+)"/g)].map((m) => m[1]!);
  // Rendered prices (present only via a JS-executing transport).
  const priceByCard = new Map<string, number>();
  for (const m of html.matchAll(/data-listing-id="(\d+)"[\s\S]{0,3000}?(£[\d,]+\s*(?:pcm|pw|per\s*(?:month|week))?)/gi)) {
    priceByCard.set(m[1]!, parsePriceGBP(m[2]!));
  }

  const idList = ids.map(String);
  const listings: Listing[] = idList.map((id, i) => {
    const alt = alts[i] ?? "";
    const beds = parseBeds(alt);
    const lat = lats[i];
    const lng = lngs[i];
    return {
      portal: "openrent",
      portalListingId: id,
      url: `https://www.openrent.co.uk/${id}`,
      transactionType: "rent",
      status: "available",
      price: priceByCard.get(id) ?? 0,
      rentPeriod: "pcm",
      title: alt || "Rental property",
      address: addressFromAlt(alt),
      coordinates: typeof lat === "number" && typeof lng === "number" ? { lat, lng } : undefined,
      propertyKind: mapKind(alt),
      bedrooms: beds,
      imageUrls: cards.get(id)?.img ? [cards.get(id)!.img!] : [],
      agent: { name: "Private landlord (OpenRent)" },
    };
  });

  return { listings };
}

function parseBeds(alt: string): number | undefined {
  if (/studio/i.test(alt)) return 0;
  const m = alt.match(/^(\d+)\s*Bed/i);
  return m ? Number(m[1]) : undefined;
}

/** "1 Bed Flat, Park Square East, LS1" → "Park Square East, LS1". */
function addressFromAlt(alt: string): string {
  const parts = alt.split(",").map((s) => s.trim());
  return parts.slice(1).join(", ") || alt;
}
