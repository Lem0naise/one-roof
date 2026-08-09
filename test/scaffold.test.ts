import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/config.ts";
import { TOOLS } from "../src/mcp/tools.ts";

test("loadConfig defaults to local mode with Zoopla on the stealth browser", () => {
  const cfg = loadConfig({});
  assert.equal(cfg.mode, "local");
  assert.equal(cfg.transports.zoopla, "browser");
  assert.equal(cfg.transports.rightmove, "direct");
  assert.equal(cfg.enrichment.kind, "none");
});

test("hosted mode routes Zoopla through the unblocker", () => {
  const cfg = loadConfig({ UK_PROPERTY_MODE: "hosted" });
  assert.equal(cfg.mode, "hosted");
  assert.equal(cfg.transports.zoopla, "unblocker");
});

test("DATABASE_URL selects postgres enrichment over sqlite", () => {
  const cfg = loadConfig({ DATABASE_URL: "postgres://x", UK_PROPERTY_SQLITE: "./e.sqlite" });
  assert.equal(cfg.enrichment.kind, "postgres");
});

test("exactly ten tools, all with unique names and descriptions", () => {
  assert.equal(TOOLS.length, 10);
  const names = new Set(TOOLS.map((t) => t.name));
  assert.equal(names.size, 10);
  for (const t of TOOLS) {
    assert.ok(t.description.length > 20, `${t.name} needs a real description`);
    assert.ok(t.title.length > 0);
  }
});

test("search_listings is the primary tool and takes location + transactionType", () => {
  const search = TOOLS.find((t) => t.name === "search_listings");
  assert.ok(search);
  assert.ok("location" in search.inputSchema);
  assert.ok("transactionType" in search.inputSchema);
});
