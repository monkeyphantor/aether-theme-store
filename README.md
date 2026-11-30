# Aether Administration — Community Theme Store

Official community color palette catalog for **[Aether Administration](https://github.com/monkeyphantor/aether-administration)** (WordPress).

- **Browse Online**: https://monkeyphantor.github.io/aether-theme-store/
- **1-Click Zero-Signup Submit Form**: https://monkeyphantor.github.io/aether-theme-store/submit.html
- **Live `catalog.json` URL**: `https://raw.githubusercontent.com/monkeyphantor/aether-theme-store/main/catalog.json`

---

## How to Submit a Theme (No GitHub Account Required!)

1. Design your custom palette in WordPress under **Settings Drawer → Edit Theme (Theme Studio)** and click **Save as New Theme**.
2. Open **Settings Drawer → Color Palettes → Themes** (filter by **Custom**).
3. Click the **Publish to Store** cloud-upload icon on your theme card — this opens the pre-filled submission page at [`submit.html`](https://monkeyphantor.github.io/aether-theme-store/submit.html) with your live preview and WCAG contrast checks already loaded.
4. Complete the quick Cloudflare Turnstile human check and click **Submit Theme for Review**.
5. A moderated Pull Request with visual color swatches is opened automatically. Once merged, GitHub Actions rebuilds `catalog.json` within ~10 seconds and every user can pull your theme via **Sync GitHub**.

> **Maintainer Setup**: See [`worker/README.md`](./worker/README.md) for the 3-minute free Cloudflare Worker + Turnstile deployment guide.

---

## Submitting Manually via Pull Request

Add a new JSON file at `themes/<your-slug>.json`:

```json
{
  "id": "midnight-jade",
  "name": "Midnight Jade",
  "type": "dark",
  "bg": "#0e1715",
  "card_bg": "#152420",
  "text": "#e4f2ed",
  "accent": "#34d399",
  "description": "Deep forest night canvas with crisp emerald jade highlights.",
  "author": "Your Name",
  "tags": ["dark", "green", "minimal"]
}
```

Run `node scripts/build-catalog.mjs --check` locally or open a PR — CI validates every file and automatically compiles `catalog.json` on merge.

## License

Licensed under the [GNU General Public License v2.0 or later](./LICENSE).
