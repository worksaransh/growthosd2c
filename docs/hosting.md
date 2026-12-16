# Hosting the app off your PC

The app is three parts: the web app, a background worker (imports and syncs) and Postgres. `docker-compose.prod.yml` runs all three.

**Status: written, not yet run.** The Dockerfile and compose file have not been built or run yet. Try them on a spare server before depending on them.

## Steps
1. A small Linux server (2 vCPU, 4 GB RAM is enough to start) in an Indian region if your buyers' data should stay in India.
2. Install Docker. Copy the project there (not the `uploads/` folder: it holds real customer files).
3. `cp .env.example .env`, then fill in `AUTH_SECRET`, `POSTGRES_PASSWORD`, `ANTHROPIC_API_KEY` (for Ask) and `PUBLIC_BASE_URL`.
4. `docker compose -f docker-compose.prod.yml up -d --build`
5. HTTPS: put Caddy or a Cloudflare Tunnel in front of port 3000. The webhook receiver (Prozo/Proship) needs this public address.
6. Backups: schedule `npm run backup` inside the web container (or `pg_dump` on the db volume) daily, and copy the dumps off the server.
7. Restore your local data: `npm run backup:restore -- <dump> --replace-live --yes` against the server's database.

## Things to decide
- Which provider and region.
- Who can reach the server (firewall: only 80/443 open to the world, never 5432).
- Where secrets live (the `.env` on the server, readable only by you).
