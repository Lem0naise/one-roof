import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { RightmoveAdapter } from "../src/adapters/rightmove/index.ts";
import type { Listing } from "../src/core/types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const readFx = (p: string) => readFileSync(join(here, "fixtures/rightmove", p), "utf8");

/** Wrap a searchResults object into the HTML shape the adapter parses. */
function searchHtml(resultCount: number, lastOffset: number, props: any[]): string {
  const searchResults = {
    resultCount: String(resultCount),
    pagination: { last: String(lastOffset) },
    properties: props,
  };
  const nextData = { props: { pageProps: { searchResults } } };
  return `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
    nextData,
  )}</script></body></html>`;
}

test("resolveLocation maps typeahead matches to portal refs", async () => {
  const typeahead = JSON.parse(readFx("typeahead_leeds.json"));
  const a = new RightmoveAdapter({ jsonGet: async () => typeahead, delay: async () => {} });
  const refs = await a.resolveLocation("Leeds");
  assert.ok(refs.length > 0);
  assert.equal(refs[0]!.portalRefs.rightmove, "REGION^787");
  assert.equal(refs[0]!.kind, "region");
});

test("search subdivides by price band when the portal truncates", async () => {
  const sample = JSON.parse(readFx("search_clapham.json")).properties;
  let calls = 0;
  const seenBands: Array<[number | undefined, number | undefined]> = [];

  // Full band (no max) reports truncation; any bounded sub-band is complete.
  const htmlGet = async (url: string) => {
    calls++;
    const u = new URL(url);
    const min = u.searchParams.get("minPrice");
    const max = u.searchParams.get("maxPrice");
    seenBands.push([min ? Number(min) : undefined, max ? Number(max) : undefined]);
    const bounded = max != null;
    // Unbounded top band: 1,125 results, only ~1,008 reachable → truncated.
    // Bounded sub-bands: small + complete.
    return bounded
      ? searchHtml(2, 0, sample.slice(0, 2))
      : searchHtml(1125, 984, sample.slice(0, 3));
  };

  const a = new RightmoveAdapter({ htmlGet, delay: async () => {} });
  const out: Listing[] = [];
  for await (const raw of a.search(
    { transactionType: "sale" },
    { label: "Clapham", kind: "region", portalRefs: { rightmove: "REGION^85282" } },
  )) {
    out.push(a.normalise(raw));
  }

  // It must have split into at least two bounded sub-bands rather than
  // silently returning only the truncated top page.
  const boundedBands = seenBands.filter(([, max]) => max != null);
  assert.ok(boundedBands.length >= 2, `expected subdivision, saw bands: ${JSON.stringify(seenBands)}`);
  assert.ok(out.length > 0);
  assert.ok(out.every((l) => l.portal === "rightmove"));
});

test("getListing decodes the detail page via injected html", async () => {
  const outer = readFx("listing_88193679_pagemodel.json");
  const detailHtml = `<script>window.__PAGE_MODEL = ${outer}</script>`;
  const a = new RightmoveAdapter({ htmlGet: async () => detailHtml, delay: async () => {} });
  const raw = await a.getListing("88193679");
  const listing = a.normalise(raw);
  assert.equal(listing.portalListingId, "88193679");
  assert.equal(listing.bedrooms, 2);
  assert.ok(listing.address.includes("Webb"));
});
