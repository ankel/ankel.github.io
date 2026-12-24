# ankel.github.io

Personal Hugo blog and collection of small browser apps.

## Repository Layout

- `blog/` — Hugo Extended blog using the [Stack theme](https://github.com/CaiJimmy/hugo-theme-stack) (loaded via Go modules). Served under `/blog/`.
- `apps/` — Standalone web apps served under `/apps/<app-name>/` (mostly pure HTML/CSS/JS, plus `wealth-simulator` built with React + Vite). See [apps/AGENTS.md](apps/AGENTS.md) for app guidelines.
- `.github/` — GitHub Actions workflows and Cloudflare Pages staging scripts:
  - `workflows/deploy-cloudflare-pages.yaml` — Full-site production deploy to Cloudflare Pages (`blog/` + all `apps/`).
  - `workflows/preview-cloudflare-pages.yaml` — PR preview / staging deploy of `apps/` to Cloudflare Pages.
  - `workflows/deploy-site-*.yaml` — Existing per-site GitHub Pages workflows (kept running in parallel for now).

---

## Cloudflare Pages CI/CD Configuration

Credentials are stored as **Repository Secrets**, while non-sensitive project names and public URLs are stored as **Repository Variables** (plaintext settings you can inspect in GitHub Settings without exposing credentials).

### Repository Secrets

Configure under **Settings → Secrets and variables → Actions → Secrets**:

| Secret | Used By | Required | Description |
| :--- | :--- | :--- | :--- |
| `CLOUDFLARE_API_TOKEN` | Production & PR Preview | Yes | Custom Cloudflare API token with permission **Account → Cloudflare Pages → Edit**, scoped to your Cloudflare account. |
| `CLOUDFLARE_ACCOUNT_ID` | Production & PR Preview | Yes | Your Cloudflare account ID (shown in the **Workers & Pages** right sidebar). |

### Repository Variables

Configure under **Settings → Secrets and variables → Actions → Variables**:

| Variable | Used By | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `CLOUDFLARE_PAGES_PROD_PROJECT` | Production (`deploy-cloudflare-pages.yaml`) | Yes | *(none — fails if unset)* | Exact Cloudflare Pages project name for the live site (lowercase letters, digits, and hyphens; max 58 chars). Auto-created as a Direct Upload project (`production_branch: main`) if it does not exist yet. Should be **separate** from the preview project so `noindex` headers and the preview launcher never touch production. |
| `CLOUDFLARE_PAGES_PROJECT` | PR Preview / Staging (`preview-cloudflare-pages.yaml`) | No | `ankel-apps-preview` | Cloudflare Pages project name for PR previews and manual staging runs (lowercase letters, digits, and hyphens; max 58 chars). Auto-created if it does not exist yet. |
| `CLOUDFLARE_SITE_URL` | Production & PR Preview | No | Production Hugo: `/blog/`<br>PR Preview links: `https://ankel.github.io` | Root origin URL of your site with **no path, query string, or hash** (for example `https://example.com`). Trailing slashes are stripped automatically. In production, sets Hugo `--baseURL` to `<origin>/blog/` for canonical tags, RSS, and sitemaps. In PR previews, points unchanged Node/Vite app links in the preview launcher to `<origin>/apps/<app>/`. |

### Workflows Overview

#### Production (`deploy-cloudflare-pages.yaml`)
- **Triggers:** Push to `main` touching `blog/**`, `apps/**`, the workflow itself, or staging scripts; plus manual `workflow_dispatch`.
- **What it deploys:**
  - Builds Hugo Extended `0.161.1` (`blog/public` → `/blog/`), and copies `404.html` to the site root when present so unknown routes return HTTP 404.
  - Runs unit tests for the staging scripts and all `apps/**/*.test.{js,mjs}` files.
  - Stages every app under `/apps/<app-name>/` (including `wealth-simulator` built via `npm ci && npm run build`, `portfolio-rebalance`, and all static apps with tests/docs/dev files excluded and `__COMMIT_SHA__` stamped for `astral-empire`).
  - Adds a root redirect from `/` → `/blog/` via both `_redirects` (`/ /blog/ 302`) and a fallback `index.html` meta-refresh.
  - Does **not** emit `X-Robots-Tag: noindex, nofollow`.
  - Deploys atomically to `--branch=main` on `CLOUDFLARE_PAGES_PROD_PROJECT`.
- **Custom domain:** Attach your custom domain once in the Cloudflare Dashboard (**Workers & Pages → `<CLOUDFLARE_PAGES_PROD_PROJECT>` → Custom domains**). No `Zone`/`DNS` API token permission is needed for ongoing deploys.

#### PR Preview / Staging (`preview-cloudflare-pages.yaml`)
- **Triggers:** Same-repo `pull_request` (`opened`, `synchronize`, `reopened`) modifying `apps/**`, the preview workflow, or preview staging scripts; plus manual `workflow_dispatch` (with optional `build_node_apps` toggle to build Node/Vite apps).
- **What it deploys:**
  - Stages all static apps and any changed Node/Vite apps under `/apps/<app-name>/` (unchanged Node/Vite apps link to `CLOUDFLARE_SITE_URL/apps/<app>/`, or `https://ankel.github.io/apps/<app>/` if unset).
  - Generates a mobile-friendly preview launcher at `/` and `/apps/`.
  - Emits `_headers` with `X-Robots-Tag: noindex, nofollow` so previews are not indexed.
  - Deploys to branch `pr-<number>` (or sanitized ref name on manual runs) on `CLOUDFLARE_PAGES_PROJECT` and posts/updates a PR comment with preview links.

#### GitHub Pages (`deploy-site-*.yaml`)
- All existing per-site GitHub Pages workflows remain active in parallel during the transition to Cloudflare Pages.

---

## Local Development & Testing

```bash
# Serve a static app locally (from repo root)
./apps/serve.sh <app-name> [PORT]

# Run the Hugo blog locally (requires Hugo Extended + Go)
cd blog && hugo server

# Run staging script unit tests
node --test .github/scripts/stage-cloudflare-*.test.mjs

# Run app unit tests
node --test apps/astral-empire/engine.test.js \
  apps/oakville-snow-globe/globe-logic.test.js \
  apps/pw-gen/pw-gen.test.js \
  apps/portfolio-rebalance/rebalance.test.js
```
