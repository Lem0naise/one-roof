#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "../core/config.js";
import { buildServer } from "../mcp/server.js";

/**
 * Local entrypoint. Runs the MCP server over stdio for Claude Desktop / Claude
 * Code. Requests originate from the user's own machine and IP.
 */
async function main(): Promise<void> {
  const config = loadConfig();
  const server = buildServer(config);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Server now runs until stdin closes. Do not write to stdout — it's the MCP channel.
  process.stderr.write(`uk-property-mcp (stdio, mode=${config.mode}) ready\n`);
}

main().catch((err) => {
  process.stderr.write(`fatal: ${err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
