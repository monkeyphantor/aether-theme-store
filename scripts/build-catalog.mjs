#!/usr/bin/env node
/**
 * Validates every themes/*.json file and builds root catalog.json.
 * Usage:
 *   node scripts/build-catalog.mjs          # Build catalog.json
 *   node scripts/build-catalog.mjs --check  # Validate only (CI / PR check)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const themesDir = path.join(rootDir, 'themes');
const outFile = path.join(rootDir, 'catalog.json');
const checkOnly = process.argv.includes('--check');

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const ID_RE = /^[a-z0-9][a-z0-9_-]{1,39}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}Z)?$/;

// Baseline popularity scores for curated themes (can be overridden per-theme via "popularity" in JSON)
const BASELINE_POPULARITY = {
  'tokyo-night': 980,
  'dracula': 955,
  'nord': 930,
  'one-dark': 910,
  'catppuccin-macchiato': 895,
  'gruvbox-dark': 875,
  'rose-pine': 860,
  'github-dark': 845,
  'dynamic': 835,
  'synthwave-84': 820,
  'catppuccin-frappe': 805,
  'monokai-pro': 790,
  'kanagawa-wave': 775,
  'everforest-dark': 760,
  'solarized-dark': 745,
  'github-light': 735,
  'tokyo-night-day': 720,
  'rose-pine-dawn': 705,
  'ayu-mirage': 690,
  'contrast': 675,
  'inverted': 660,
  'solarized-light': 650,
  'nordic-frost': 635,
  'midnight-indigo': 620,
  'cyber-violet': 605,
  'aurora-emerald': 590,
  'obsidian-amber': 575,
  'sakura-blossom': 560,
  'matcha-studio': 545,
  'ocean-breeze': 530,
  'arctic-paper': 515,
  'sunset-terracotta': 500,
  'crimson-velvet': 485,
  'desert-sand': 470,
  'espresso-gold': 455,
  'lavender-mist': 440,
  'slate-cobalt': 425,
};

function getGitAddedDate(relPath) {
  try {
    const out = execSync(
      'git log --diff-filter=A --follow --format=%cI -- ' + JSON.stringify(relPath),
      { cwd: rootDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    if (out) {
      const firstLine = out.split(/\r?\n/).pop().trim();
      const parsed = new Date(firstLine);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString().slice(0, 10);
      }
    }
  } catch (e) {
    // Fallback below
  }
  return '2026-11-30';
}

const files = fs.readdirSync(themesDir)
  .filter((f) => f.endsWith('.json'))
  .sort((a, b) => a.localeCompare(b));

if (files.length === 0) {
  console.error('ERROR: No theme JSON files found in themes/');
  process.exit(1);
}

const errors = [];
const seenIds = new Set();
const themes = [];

for (const file of files) {
  const fullPath = path.join(themesDir, file);
  const expectedId = file.replace(/\.json$/, '');
  let data;
  try {
    data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  } catch (err) {
    errors.push(`${file}: invalid JSON (${err.message})`);
    continue;
  }

  const id = typeof data.id === 'string' ? data.id.trim().toLowerCase() : '';
  if (!ID_RE.test(id)) {
    errors.push(`${file}: "id" must match ${ID_RE} (got "${data.id}")`);
  } else if (id !== expectedId) {
    errors.push(`${file}: filename "${expectedId}.json" must match "id" ("${id}")`);
  } else if (seenIds.has(id)) {
    errors.push(`${file}: duplicate theme id "${id}"`);
  }

  if (typeof data.name !== 'string' || data.name.trim().length < 2 || data.name.trim().length > 60) {
    errors.push(`${file}: "name" must be 2-60 characters`);
  }
  if (data.type !== 'dark' && data.type !== 'light' && data.type !== 'adaptive') {
    errors.push(`${file}: "type" must be "dark", "light", or "adaptive"`);
  }

  for (const key of ['bg', 'card_bg', 'text', 'accent']) {
    if (typeof data[key] !== 'string' || !HEX_RE.test(data[key].trim())) {
      errors.push(`${file}: "${key}" must be a 6-digit hex color like #1e1e2e (got "${data[key]}")`);
    }
  }

  if (typeof data.description !== 'string' || data.description.trim().length < 8 || data.description.trim().length > 160) {
    errors.push(`${file}: "description" must be 8-160 characters`);
  }
  if (typeof data.author !== 'string' || data.author.trim().length < 2 || data.author.trim().length > 60) {
    errors.push(`${file}: "author" must be 2-60 characters`);
  }

  if (data.popularity !== undefined && (!Number.isInteger(data.popularity) || data.popularity < 0 || data.popularity > 1000000)) {
    errors.push(`${file}: "popularity" must be a non-negative integer`);
  }
  if (data.added_at !== undefined && (typeof data.added_at !== 'string' || !DATE_RE.test(data.added_at.trim()))) {
    errors.push(`${file}: "added_at" must be YYYY-MM-DD or ISO UTC timestamp`);
  }

  const tags = Array.isArray(data.tags)
    ? data.tags
        .filter((t) => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().toLowerCase().slice(0, 24))
        .slice(0, 6)
    : [];

  const swatches = Array.isArray(data.swatches) && data.swatches.length === 4 && data.swatches.every((s) => typeof s === 'string' && HEX_RE.test(s.trim()))
    ? data.swatches.map((s) => s.trim().toLowerCase())
    : null;

  const popularity = Number.isInteger(data.popularity)
    ? data.popularity
    : (Object.prototype.hasOwnProperty.call(BASELINE_POPULARITY, id) ? BASELINE_POPULARITY[id] : 300);

  const addedAt = typeof data.added_at === 'string' && DATE_RE.test(data.added_at.trim())
    ? data.added_at.trim()
    : getGitAddedDate(path.join('themes', file));

  seenIds.add(id);
  const outTheme = {
    id,
    name: String(data.name || '').trim(),
    type: data.type,
    bg: String(data.bg || '').trim().toLowerCase(),
    card_bg: String(data.card_bg || '').trim().toLowerCase(),
    text: String(data.text || '').trim().toLowerCase(),
    accent: String(data.accent || '').trim().toLowerCase(),
    description: String(data.description || '').trim(),
    author: String(data.author || '').trim(),
    source: typeof data.source === 'string' && data.source.trim()
      ? data.source.trim().slice(0, 80)
      : 'GitHub · aether-theme-store',
    tags,
    popularity,
    added_at: addedAt,
  };
  if (swatches) outTheme.swatches = swatches;
  themes.push(outTheme);
}

if (errors.length > 0) {
  console.error('Theme catalog validation FAILED:\n - ' + errors.join('\n - '));
  process.exit(1);
}

const catalog = {
  schema_version: '1.1',
  catalog_name: 'Aether Community Theme Store',
  description: 'Official public theme catalog for Aether Administration. Add a theme JSON file under themes/ to publish automatically.',
  repository: 'https://github.com/monkeyphantor/aether-theme-store',
  updated_at: new Date().toISOString().slice(0, 10),
  themes,
};

if (checkOnly) {
  console.log(`Validation passed: ${themes.length} valid themes.`);
  process.exit(0);
}

fs.writeFileSync(outFile, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
console.log(`Built catalog.json with ${themes.length} themes.`);
