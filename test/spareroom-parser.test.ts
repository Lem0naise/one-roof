import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseSearchResults } from "../src/adapters/spareroom/parser.ts";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "fixtures/spareroom/search_synthetic.html"), "utf8");

test("spareroom parser extracts rooms with decoded titles and pcm/pw prices", () => {
  const rooms = parseSearchResults(html);
  assert.equal(rooms.length, 2);

  const a = rooms[0]!;
  assert.equal(a.portal, "spareroom");
  assert.equal(a.transactionType, "rent");
  assert.equal(a.price, 650);
  assert.equal(a.rentPeriod, "pcm");
  assert.ok(a.title.includes("Burley"), "html entities decoded");
  assert.ok(a.url.startsWith("https://www.spareroom.co.uk/"));

  assert.equal(rooms[1]!.price, 150);
  assert.equal(rooms[1]!.rentPeriod, "pw", "per-week detected");
});
