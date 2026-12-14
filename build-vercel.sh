#!/usr/bin/env bash
# Produce a Vercel Build Output API bundle (.vercel/output) for this site, then
# deploy it with:  bunx vercel deploy --prebuilt
#
# Why Build Output API instead of Vercel's Vite/framework detection:
#  - TanStack Start emits a host-agnostic fetch handler (dist/server/server.js)
#    that dynamic-imports its own ./assets chunks and externalizes node deps.
#    Letting Vercel trace/detect that is fragile.
#  - Bundling it into one self-contained file (deps + dynamic chunks inlined) in a
#    single render.func removes all tracing/detection risk. vercel-entry.ts adapts
#    the Node (req,res) launcher to the web fetch handler.
set -euo pipefail
cd "$(dirname "$0")"
umask 002
# ── Runtime environment variables ─────────────────────────────────────────────
# All secrets are read at REQUEST TIME via `process.env.X` inside the serverless
# function — they are NOT inlined at build time, so this script does not need to
# pass them through. Set them in the Vercel project (Settings → Environment
# Variables, both Preview and Production):
#
#   DATABASE_URL          — Neon Postgres connection string
#   GOOGLE_CLIENT_ID      — Google OAuth client ID ("Continue with Google")
#   GOOGLE_CLIENT_SECRET  — Google OAuth client secret (callback code exchange)
#   SYNC_TOKEN            — cron token for /api/sync-far (and legacy /api/sync-bids callers)
#   STRIPE_SECRET_KEY     — Stripe API key (checkout)
#   STRIPE_WEBHOOK_SECRET — Stripe webhook signing secret
#   OPENAI_API_KEY        — AI features
#   RESEND_API_KEY        — email (Resend)
#
# `bunx vercel deploy --prebuilt` inherits the project env, so nothing more is
# needed here.

# ── Pin Bun 1.4.2 (owner supply-chain gate: checksum-verified install, never
#    `curl | bash`). scripts/setup-bun.sh downloads bun-linux-x64.zip + the
#    official SHASUMS256.txt from the oven-sh/bun GitHub release, fails closed
#    unless sha256(zip) matches BOTH the official entry AND the hardcoded pinned
#    digest, extracts, verifies the pinned binary digest, and fails closed unless
#    `bun --version` == 1.4.2 exactly. A verified 1.4.2 install (e.g. from the
#    vercel.json installCommand) is reused with a fresh digest check, so the
#    build log still shows the [bun-checksum] verification lines in BOTH the
#    install and the build sections.
bash scripts/setup-bun.sh
export PATH="$HOME/.bun/bin:$PATH"
echo "[bun-pin] verified bun $(bun --version) at $(command -v bun)"

echo "[1/5] vite build (light — safe under the sandbox memory cap)"
# The workspace starts as sources only (deps live with the image's pre-built
# placeholder copy); no-op once node_modules is current.
bun install

# Add the paid entitlement table before a production build becomes deployable.
# Fail the build if the production database cannot be reached; never serve a
# paid gate backed by a missing table. The SQL is additive and repeatable.
if [[ "${VERCEL_ENV:-}" == "production" ]]; then
  bun db/migrations/run-056.ts
fi

echo "[2/5] generate sitemap.xml from far_clauses (clause library SEO; FAILS OPEN — keeps last-known sitemap if the DB is unreachable)"
# Must run BEFORE `bun run build` so Vite copies the fresh public/sitemap.xml
# into dist/client. The script exits 0 even when the DB is unreachable (see its
# header comment); the `|| echo` guard is belt-and-braces under `set -euo
# pipefail` so a broken script can never break the deploy.
bun scripts/generate-sitemap.mjs || echo "[generate-sitemap] failed — keeping existing public/sitemap.xml"
bun run build

echo "[3/5] generate client entry-assets for vercel-entry.ts (no hardcoded chunk hashes)"
# Reads the fresh dist/ output (TanStack Start SSR manifest + dist/client/assets)
# and writes vercel-entry.assets.json, which vercel-entry.ts imports so the
# static SEO pages reference the CURRENT entry chunk — not a stale hash.
bun scripts/generate-entry-assets.mjs

echo "[4/5] assemble .vercel/output (Build Output API v3)"
rm -rf .vercel/output
mkdir -p .vercel/output/functions/render.func
cp -R dist/client .vercel/output/static
rm -f .vercel/output/static/index.html   # SSR owns "/", not a static shell

echo "[5/5] bundle SSR handler + deps into the render function"
# --minify-whitespace (2026-10-25): the bundle had grown to the CI 12 MB ceiling
# (build-check.yml). Stripping whitespace only (no renaming, no syntax rewrites)
# cuts it by about 20% and keeps function names in stack traces.
# NODE_ENV=production at bundle time (2026-11-09): the bundle carried React's development
# server builds (react-dom-server*.development.js, about 535 KB) next to the production ones,
# because the NODE_ENV branch was left for runtime. Vercel always runs the function with
# NODE_ENV=production, so the development branch was dead code; defining it drops about 200 KB
# and changes nothing at runtime. The bundle sat 5 KB under the 12 MB ceiling before this.
# --minify-syntax (2026-11-09): the bundle crossed the 12 MB ceiling again (12,606,613 bytes) as
# Sub Finder landed. Syntax minification (shorter equivalent syntax, constant folding; no
# renaming, so function names and stack traces stay) cuts about 446 KB.
bun build vercel-entry.ts --target node --minify-whitespace --minify-syntax \
  --define 'process.env.NODE_ENV="production"' \
  --external '#tanstack-router-entry' --external '#tanstack-start-entry' \
  --external 'tanstack-start-manifest:v' \
  --outfile .vercel/output/functions/render.func/index.mjs

cat > .vercel/output/functions/render.func/.vc-config.json <<'JSON'
{ "runtime": "nodejs22.x", "handler": "index.mjs", "launcherType": "Nodejs", "supportsResponseStreaming": true, "maxDuration": 120 }
JSON
cat > .vercel/output/config.json <<'JSON'
{ "version": 3, "routes": [
  { "src": "^/149e9513-01fa-4fb0-aad4-566afd725d1b/2d206a39-8ed7-437e-a3be-862e0f06eea3/a-4-a/c\\.js$", "dest": "https://api.vercel.com/bot-protection/v1/challenge" },
  { "src": "^/149e9513-01fa-4fb0-aad4-566afd725d1b/2d206a39-8ed7-437e-a3be-862e0f06eea3/(.*)$", "dest": "https://api.vercel.com/bot-protection/v1/proxy/$1", "headers": { "X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": "frame-ancestors 'self'" } },
  { "handle": "filesystem" }, { "src": "/(.*)", "dest": "/render" }
], "crons": [
  { "path": "/api/cron/daily-emails", "schedule": "*/30 10-15 * * *" },
  { "path": "/api/cron/sync-bids?slot=weekday", "schedule": "0 */4 * * 1-5" },
  { "path": "/api/cron/sync-bids?slot=weekend", "schedule": "0 15 * * 0,6" },
  { "path": "/api/cron/sam-csv", "schedule": "17 5 * * *" },
  { "path": "/api/cron/checkout-followup", "schedule": "23 */3 * * *" },
  { "path": "/api/cron/starter-pass", "schedule": "41 14 * * *" },
  { "path": "/api/cron/autopilot", "schedule": "*/30 8-10 * * *" },
  { "path": "/api/cron/outreach-send", "schedule": "7 14 * * 1-5" }
] }
JSON

echo "done -> .vercel/output ready for: bunx vercel deploy --prebuilt"
