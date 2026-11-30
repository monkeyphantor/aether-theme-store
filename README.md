# Aether Administration — Community Theme Store

Official public theme catalog for the [**Aether Administration**](https://github.com/monkeyphantor/aether-administration) WordPress plugin.

- **Live Catalog URL:**
  ```
  https://raw.githubusercontent.com/monkeyphantor/aether-theme-store/main/catalog.json
  ```
- **Privacy-First:** Aether Administration never calls GitHub automatically on page load. Administrators explicitly click **Sync GitHub** in the Theme Store tab to fetch new community themes.

---

## How to Add a New Theme (2 Minutes)

### Option A — Export Directly from WordPress (Fastest)
1. Open **Settings → Color Palettes → Edit Theme** in Aether Administration.
2. Fine-tune your colors in **Theme Studio** and save your custom palette.
3. Open **Color Palettes**, find your custom theme card, and click the **Export JSON** button (`</>`) to copy the ready-to-publish JSON to your clipboard.
4. Click [**Add new file in `themes/`**](https://github.com/monkeyphantor/aether-theme-store/new/main/themes), name it `<your-theme-id>.json`, paste your JSON, and commit (or open a Pull Request).
5. GitHub Actions automatically validates your file and rebuilds `catalog.json` — your theme appears live as soon as users click **Sync GitHub**!

### Option B — Manual JSON File
Create `themes/<id>.json` matching this schema:

```json
{
  "id": "ocean-dusk",
  "name": "Ocean Dusk",
  "type": "dark",
  "bg": "#0f172a",
  "card_bg": "#1e293b",
  "text": "#e2e8f0",
  "accent": "#38bdf8",
  "description": "Deep ocean slate with luminous sky-blue highlights.",
  "author": "Your Name",
  "source": "GitHub · aether-theme-store",
  "tags": ["ocean", "blue", "dark"]
}
```

### Validation Rules
- `id`: lowercase alphanumeric, hyphens/underscores (`2–40` chars), must match filename `<id>.json`.
- `name`: `2–60` characters.
- `type`: `"dark"` or `"light"`.
- `bg`, `card_bg`, `text`, `accent`: 6-digit hex colors (`#rrggbb`).
- `description`: `8–160` characters.
- `author`: `2–60` characters.

### Local Validation & Build
```bash
node scripts/build-catalog.mjs --check   # Validate all themes/*.json
node scripts/build-catalog.mjs           # Rebuild catalog.json
```

---

## Hosting Your Own Private / Custom Theme Store

Want to host your own catalog instead of the default community store? Fork this repository, publish your `catalog.json`, and point WordPress to your raw URL in `wp-config.php`:

```php
define('FAM_THEME_STORE_URL', 'https://raw.githubusercontent.com/<your-user>/<your-repo>/main/catalog.json');
```

Or via a WordPress filter:

```php
add_filter('fam_theme_store_url', function () {
    return 'https://raw.githubusercontent.com/<your-user>/<your-repo>/main/catalog.json';
});
```

To force strictly offline-only mode (hiding the Sync GitHub button), set:

```php
define('FAM_THEME_STORE_URL', '');
```

## License
GNU General Public License v2.0 or later (`GPL-2.0-or-later`).
