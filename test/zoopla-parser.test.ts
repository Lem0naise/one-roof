import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseSearchResults } from "../src/adapters/zoopla/parser.ts";

const here = dirname(fileURLToPath(import.meta.url));

// Wrap the synthetic NEXT_DATA into the HTML the parser expects.
function html(): string {
  const data = readFileSync(join(here, "fixtures/zoopla/search_synthetic.json"), "utf8");
  return `<script id="__NEXT_DATA__" type="application/json">${data}</script>`;
}

test("zoopla parser handles both string and numeric prices + nested/flat coords", () => {
  const page = parseSearchResults(html(), "sale");
  assert.ok(page);
  assert.equal(page!.totalResults, 812);
  assert.equal(page!.listings.length, 2);

  const a = page!.listings[0]!;
  assert.equal(a.portal, "zoopla");
  assert.equal(a.price, 265000, "formatted price string should parse");
  assert.equal(a.bedrooms, 2);
  assert.ok(a.coordinates && Math.abs(a.coordinates.lat - 53.8017) < 1e-6, "nested coords");
  assert.equal(a.propertyKind, "flat");

  const b = page!.listings[1]!;
  assert.equal(b.price, 340000, "numeric price passes through");
  assert.ok(b.coordinates && Math.abs(b.coordinates.lng - -1.5715) < 1e-6, "flat lat/lng");
  assert.equal(b.propertyKind, "terraced");
});
