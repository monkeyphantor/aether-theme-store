# Aether Theme Store — Cloudflare Worker Setup (3 Minutes, $0/month)

This tiny Cloudflare Worker lets any Aether Administration user submit a theme from `https://monkeyphantor.github.io/aether-theme-store/submit.html` **with zero signup**, protected by:

- **Cloudflare Turnstile CAPTCHA** (server-side verified)
- **Per-IP Rate Limiting** (2/hour, 5/day)
- **WCAG 2.1 Contrast Validation** & **Duplicate Palette Detection**
- **Moderated PR Queue** (opens a PR with visual color swatches — you just click **Merge**!)

## Step 1 — Create a Fine-Grained GitHub Token (Scoped to THIS Repo Only)
1. Go to **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. **Repository access**: Select **Only select repositories** → choose `monkeyphantor/aether-theme-store`.
3. **Repository permissions**:
   - **Contents**: `Read and write`
   - **Pull requests**: `Read and write`
   - **Metadata**: `Read-only` (auto-selected)
4. Generate and copy the token (keep it private — never commit it!).

## Step 2 — Create a Free Cloudflare Turnstile Widget
1. Log into https://dash.cloudflare.com (free account) → **Turnstile** → **Add widget**.
2. **Hostname**: `monkeyphantor.github.io`
3. **Widget Mode**: `Managed` (invisible / 1-click checkbox).
4. Copy both:
   - **Site Key** (public — goes into `docs/config.js`)
   - **Secret Key** (private — goes into Worker secret)

## Step 3 — Deploy the Worker
```bash
cd worker
npm install
npx wrangler login
npx wrangler secret put GITHUB_TOKEN           # paste fine-grained token from Step 1
npx wrangler secret put TURNSTILE_SECRET_KEY   # paste Turnstile Secret Key from Step 2
npx wrangler deploy
```
*(Optional: for strict global rate limiting across all Cloudflare edge locations, run `npx wrangler kv namespace create RATE_LIMIT_KV` and uncomment the `[[kv_namespaces]]` block in `wrangler.toml`.)*

Wrangler prints your live Worker URL, e.g.:
`https://aether-theme-submit.<your-subdomain>.workers.dev`

## Step 4 — Activate the Submit Page
Edit `docs/config.js` in `monkeyphantor/aether-theme-store`:
```js
window.AETHER_STORE_CONFIG = {
    workerUrl: 'https://aether-theme-submit.<your-subdomain>.workers.dev/submit',
    turnstileSiteKey: '0x4AAAAAAA...',
    repoUrl: 'https://github.com/monkeyphantor/aether-theme-store',
    catalogUrl: 'https://raw.githubusercontent.com/monkeyphantor/aether-theme-store/main/catalog.json'
};
```
Commit & push to `main` — your zero-signup CAPTCHA-protected submission page is live!

## Optional: VPN & Proxy Blocking (Free 1,000 Lookups/Day)
Tor exit nodes (`T1`) are blocked automatically at zero cost. To also block commercial VPNs and proxies, add **either** free-tier API key as a Worker secret:

- **[proxycheck.io](https://proxycheck.io/)** (1,000 free lookups/day):
  ```bash
  npx wrangler secret put PROXYCHECK_API_KEY
  ```
- **[vpnapi.io](https://vpnapi.io/)** (1,000 free lookups/day):
  ```bash
  npx wrangler secret put VPNAPI_KEY
  ```

Lookups run **only after** Turnstile CAPTCHA & schema validation succeed, are cached per hashed IP for **24 hours**, and fail open if the upstream service is temporarily unavailable. Verify the active provider anytime at `GET /health`.
