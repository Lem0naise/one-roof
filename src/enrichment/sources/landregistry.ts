import type { PropertyKind, Transaction } from "../../core/types.js";
import { sparqlSelect } from "../http.js";

/**
 * HM Land Registry Price Paid Data via the public SPARQL endpoint.
 * Open Government Licence — free to use and redistribute with attribution.
 */

const ENDPOINT = "http://landregistry.data.gov.uk/landregistry/query";

const PREFIXES = `
PREFIX lrppi: <http://landregistry.data.gov.uk/def/ppi/>
PREFIX lrcommon: <http://landregistry.data.gov.uk/def/common/>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
`;

/** Land Registry codes its property type as a URI ending in a letter. */
function mapKind(typeUri?: string): PropertyKind | undefined {
  if (!typeUri) return undefined;
  const code = typeUri.split("/").pop()?.toUpperCase();
  switch (code) {
    case "DETACHED":
      return "detached";
    case "SEMI-DETACHED":
      return "semi-detached";
    case "TERRACED":
      return "terraced";
    case "FLAT-MAISONETTE":
      return "flat";
    default:
      return "other";
  }
}

function s(binding: Record<string, { value: string }>, key: string): string | undefined {
  return binding[key]?.value;
}

/**
 * Sanitise a postcode for safe interpolation into SPARQL. UK postcodes contain
 * only letters, digits and a space, so stripping everything else removes any
 * quote/brace an attacker could use to break out of the string literal.
 */
function safePostcode(pc: string): string {
  return pc.trim().toUpperCase().replace(/[^A-Z0-9 ]/g, "").slice(0, 8);
}

/** All recorded sales for a full postcode, newest first. */
export async function soldByPostcode(postcode: string, limit = 50): Promise<Transaction[]> {
  const pc = safePostcode(postcode);
  const query = `${PREFIXES}
SELECT ?amount ?date ?paon ?saon ?street ?town ?type ?newBuild ?estateType WHERE {
  ?txn lrppi:pricePaid ?amount ;
       lrppi:transactionDate ?date ;
       lrppi:propertyAddress ?addr .
  ?addr lrcommon:postcode ?pc .
  FILTER(?pc = "${pc}")
  OPTIONAL { ?addr lrcommon:paon ?paon }
  OPTIONAL { ?addr lrcommon:saon ?saon }
  OPTIONAL { ?addr lrcommon:street ?street }
  OPTIONAL { ?addr lrcommon:town ?town }
  OPTIONAL { ?txn lrppi:propertyType ?type }
  OPTIONAL { ?txn lrppi:newBuild ?newBuild }
  OPTIONAL { ?txn lrppi:estateType ?estateType }
}
ORDER BY DESC(?date) LIMIT ${limit}`;

  const rows = await sparqlSelect(ENDPOINT, query, { timeoutMs: 30_000 });
  return rows.map((r, i) => ({
    transactionId: `${pc}-${s(r, "date") ?? i}-${s(r, "paon") ?? i}-${s(r, "amount") ?? i}`,
    price: Number(s(r, "amount") ?? 0),
    date: (s(r, "date") ?? "").slice(0, 10),
    postcode: pc,
    propertyKind: mapKind(s(r, "type")),
    isNewBuild: s(r, "newBuild")?.includes("true"),
    tenure: s(r, "estateType")?.toLowerCase().includes("leasehold") ? "leasehold" : "freehold",
    paon: s(r, "paon"),
    saon: s(r, "saon"),
    street: s(r, "street"),
  }));
}

/**
 * Comparable sales across a set of postcodes (e.g. an outcode's members),
 * optionally filtered by property kind and recency. Used by find_comparables.
 */
export async function soldAcrossPostcodes(
  postcodes: string[],
  opts: { kind?: PropertyKind; sinceIso?: string; limit?: number } = {},
): Promise<Transaction[]> {
  const { limit = 100 } = opts;
  const values = postcodes.map((p) => `"${safePostcode(p)}"`).join(" ");
  const kindFilter =
    opts.kind && opts.kind !== "other"
      ? `?txn lrppi:propertyType ?type . FILTER(CONTAINS(LCASE(STR(?type)), "${
          opts.kind === "flat" ? "flat" : opts.kind
        }"))`
      : "";
  const dateFilter = opts.sinceIso ? `FILTER(?date >= "${opts.sinceIso}"^^<http://www.w3.org/2001/XMLSchema#date>)` : "";

  const query = `${PREFIXES}
SELECT ?amount ?date ?paon ?street ?town ?pc ?type WHERE {
  VALUES ?pc { ${values} }
  ?txn lrppi:pricePaid ?amount ;
       lrppi:transactionDate ?date ;
       lrppi:propertyAddress ?addr .
  ?addr lrcommon:postcode ?pc .
  OPTIONAL { ?addr lrcommon:paon ?paon }
  OPTIONAL { ?addr lrcommon:street ?street }
  OPTIONAL { ?addr lrcommon:town ?town }
  OPTIONAL { ?txn lrppi:propertyType ?type }
  ${kindFilter}
  ${dateFilter}
}
ORDER BY DESC(?date) LIMIT ${limit}`;

  const rows = await sparqlSelect(ENDPOINT, query, { timeoutMs: 30_000 });
  return rows.map((r, i) => ({
    transactionId: `${s(r, "pc") ?? ""}-${s(r, "date") ?? i}-${s(r, "amount") ?? i}`,
    price: Number(s(r, "amount") ?? 0),
    date: (s(r, "date") ?? "").slice(0, 10),
    postcode: s(r, "pc"),
    propertyKind: mapKind(s(r, "type")),
    paon: s(r, "paon"),
    street: s(r, "street"),
  }));
}
