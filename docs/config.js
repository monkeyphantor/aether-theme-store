/**
 * Public configuration for the Aether Community Theme Store submission page.
 *
 * After deploying the Cloudflare Worker (see worker/README.md):
 * 1. Set workerUrl to your deployed Worker endpoint (e.g. 'https://aether-theme-submit.<subdomain>.workers.dev/submit').
 * 2. Set turnstileSiteKey to your Cloudflare Turnstile Site Key (public).
 * 3. Commit and push to main — GitHub Pages updates automatically within ~30 seconds.
 */
window.AETHER_STORE_CONFIG = {
    workerUrl: 'https://aether-theme-submit.cloudflare-wildly390.workers.dev',
    turnstileSiteKey: '0x4AAAAAAGZMpPJg6_wx8YMB',
    repoUrl: 'https://github.com/monkeyphantor/aether-theme-store',
    catalogUrl: 'https://raw.githubusercontent.com/monkeyphantor/aether-theme-store/main/catalog.json'
};
