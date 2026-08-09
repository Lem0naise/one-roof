import { test } from "node:test";
import assert from "node:assert/strict";
import { extractPostcode, extractPaon } from "../src/mcp/intelligence.ts";

test("extractPostcode normalises to canonical form", () => {
  assert.equal(extractPostcode("24 Otley Road, LS6 3AA"), "LS6 3AA");
  assert.equal(extractPostcode("sw111aa"), "SW11 1AA");
  assert.equal(extractPostcode("Flat 2, 10 High St, M1 1AD, Manchester"), "M1 1AD");
  assert.equal(extractPostcode("EC1A 1BB"), "EC1A 1BB");
  assert.equal(extractPostcode("no postcode here"), undefined);
});

test("extractPaon pulls the leading house number", () => {
  assert.equal(extractPaon("24 Otley Road"), "24");
  assert.equal(extractPaon("10a High Street"), "10a");
  assert.equal(extractPaon("Rose Cottage, The Green"), undefined);
});
