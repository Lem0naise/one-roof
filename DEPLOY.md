# Deploying One Roof

Two ways to use it. Local needs nothing hosted; the hosted tier is what people
open in a browser, and what ChatGPT and Claude.ai web connect to as an MCP server.

## Local — Claude Desktop / Claude Code (no hosting)

```bash
npm install && npm run build
```

Add to `claude_desktop_config.json` (Claude Desktop → Settings → Developer → Edit Config):

```json
{ "mcpServers": { "one-roof": { "command": "node", "args": ["/ABS/PATH/dist/entrypoints/stdio.js"] } } }
```

Restart Claude. All portals work from your own IP. The open-data tools need no keys.

## Hosted — the public board + MCP connector

The hosted server serves three things on one URL: the web board at `/`, the JSON
API at `/api/*`, and the MCP endpoint at `/mcp`. Set `UK_PROPERTY_PUBLIC=true` and
all three are open to anyone with the link; set it to `false` and supply
`UK_PROPERTY_TOKENS` to put the bearer-token lock back on.

### Render (what this repo is set up for)

`render.yaml` is a blueprint: free plan, Frankfurt, `UK_PROPERTY_PUBLIC=true`,
health check on `/health`.

1. Push this repo to GitHub.
2. Render → **New → Blueprint** → pick the repo → **Apply**. It reads `render.yaml`,
   builds the Dockerfile and deploys.
3. Wait for the first build (a few minutes), then open the URL Render gives you,
   e.g. `https://one-roof.onrender.com`.

Optional secrets, set in the Render dashboard once the service exists:

```
UNBLOCKER_PROVIDER=scrapfly     # Zoopla + OpenRent from a datacentre IP
UNBLOCKER_API_KEY=...
EPC_API_EMAIL=you@example.com   # free MHCLG key: fills EPC band and £/sqft
EPC_API_KEY=...
```

The free plan sleeps after 15 minutes idle and takes roughly 50 seconds to wake.
The cached snapshot (London, Leeds, Manchester) makes searches instant once warm.

### Fly.io (the same thing, if you prefer a CLI)

```bash
fly launch --no-deploy                      # accepts fly.toml
fly secrets set UK_PROPERTY_PUBLIC=true     # or UK_PROPERTY_TOKENS="you-abc,alex-def"
fly deploy
```

Any container host works (Railway, a VPS) — it's a plain Node server.
Do NOT use Cloudflare Workers: the scraping tier needs a long-running process and
Worker egress IPs are heavily flagged by anti-bot systems.

### Connecting Claude or ChatGPT

Settings → Connectors → Add custom connector → URL `https://YOUR-HOST/mcp`.
On a public deployment that is the whole setup, no header. On a locked one, add
`Authorization: Bearer <token>`. The board prints its own connector details in the
"Onward travel" section, so whatever you deployed is what it tells people.

### Notes
- Public mode serves scraped portal listings openly. They link back to the source and
  are for personal use; see `NOTICE.md`. If that is not what you want, run it locked.
- Rightmove + OnTheMarket work on the direct polite client. Zoopla needs the
  unblocker key in hosted mode (it 403s a datacentre IP otherwise) — without it,
  Zoopla degrades and `list_sources` says so; the other portals still work.
- Only the open-data enrichment DB is ever persisted; scraped listings live in a
  short-TTL cache, never redistributed. See `NOTICE.md`.
