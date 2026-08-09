import type { Listing } from "../../core/types.js";
import { parsePriceGBP } from "../util.js";

/**
 * SpareRoom parser — the UK's biggest room/flatshare site (a segment the sale
 * portals don't cover). Listings are `<li class="listing-result">` elements
 * with rich `data-listing-*` attributes (id, title, url, photo). Price is
 * rendered inside the card; parsed best-effort.
 */

const HTML_ENTITIES: Record<string, string> = { "&#32;": " ", "&amp;": "&", "&#039;": "'", "&quot;": '"' };

function decode(s: string): string {
  return s.replace(/&#\d+;|&amp;|&quot;/g, (m) => HTML_ENTITIES[m] ?? " ").trim();
}

function attr(block: string, name: string): string | undefined {
  const m = block.match(new RegExp(`data-listing-${name}="([^"]*)"`));
  return m ? decode(m[1]!) : undefined;
}

export function parseSearchResults(html: string): Listing[] {
  // Split into per-listing blocks at each listing-result <li>.
  const blocks = html.split(/<li class="listing-result/).slice(1);
  const out: Listing[] = [];
  for (const raw of blocks) {
    const block = raw.slice(0, 4000);
    const id = attr(block, "id");
    if (!id) continue;
    const title = attr(block, "title") ?? "Room in a flatshare";
    const relUrl = attr(block, "url") ?? `/flatshare/flatshare_detail.pl?flatshare_id=${id}`;
    const photo = attr(block, "ad-profile-photo");
    const daysOld = attr(block, "days-old");
    // Price: "£650 pcm" / "£150 pw" inside the card.
    const priceM = block.match(/£\s*([\d,]+)\s*(pcm|pw|per\s*week|per\s*month)/i);
    const price = priceM ? parsePriceGBP(priceM[0]) : 0;
    const perWeek = priceM ? /pw|per\s*week/i.test(priceM[2]!) : false;

    out.push({
      portal: "spareroom",
      portalListingId: id,
      url: `https://www.spareroom.co.uk${relUrl}`,
      transactionType: "rent",
      status: "available",
      price,
      rentPeriod: perWeek ? "pw" : "pcm",
      title,
      address: title, // SpareRoom titles carry the area; detail page has more
      propertyKind: "other", // a room, not a whole dwelling
      imageUrls: photo ? [photo] : [],
      agent: { name: "SpareRoom advertiser" },
      addedOrReduced: daysOld ? `${daysOld} days ago` : undefined,
    });
  }
  return out;
}
