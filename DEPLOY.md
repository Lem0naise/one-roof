# Deploying One Roof (private, for you + friends)

Two ways to use it. Local needs nothing hosted; the hosted tier is what lets
ChatGPT and Claude.ai web connect, and what your friends open in a browser.

## Local — Claude Desktop / Claude Code (no hosting)

```bash
npm install && npm run build
```

Add to `claude_desktop_config.json` (Claude Desktop → Settings → Developer → Edit Config):

```json
{ "mcpServers": { "one-roof": { "command": "node", "args": ["/ABS/PATH/dist/entrypoints/stdio.js"] } } }
```

Restart Claude. All portals work from your own IP. The open-data tools need no keys.

## Hosted — the web UI + URL connector (private)

The hosted server serves the web UI at `/`, the JSON API at `/api/*`, and the MCP
endpoint at `/mcp` — all behind one bearer-token lock.

### 1. Choose access tokens
Pick one token per person (any random string). These are the passwords.

### 2. Deploy on Fly.io (scales to zero when idle)

```bash
fly launch --no-deploy                 # accepts fly.toml
fly secrets set UK_PROPERTY_TOKENS="you-abc123,alex-def456,sam-ghi789"
# Zoopla from a datacentre IP needs an unblocker (Scrapfly/ScraperAPI):
fly secrets set UNBLOCKER_PROVIDER=scrapfly UNBLOCKER_API_KEY=your_key
# Optional EPC floor-area enrichment:
fly secrets set EPC_API_EMAIL=you@example.com EPC_API_KEY=your_epc_key
fly deploy
```

Any container host works (Railway, Render, a VPS) — it's a plain Node server.
Do NOT use Cloudflare Workers: the scraping tier needs a long-running process and
Worker egress IPs are heavily flagged by anti-bot systems.

### 3. Give people the URL
- **Web UI:** `https://one-roof.fly.dev` → they enter their token → search visually.
- **Claude.ai / ChatGPT connector:** Settings → Connectors → Add custom connector →
  URL `https://one-roof.fly.dev/mcp`, header `Authorization: Bearer <their-token>`.

### Notes
- Keep it private. It carries scraped portal data; the token lock is the whole point.
- Rightmove + OnTheMarket work on the direct polite client. Zoopla needs the
  unblocker key in hosted mode (it 403s a datacentre IP otherwise) — without it,
  Zoopla degrades and `list_sources` says so; the other portals still work.
- Only the open-data enrichment DB is ever persisted; scraped listings live in a
  short-TTL cache, never redistributed. See `NOTICE.md`.
