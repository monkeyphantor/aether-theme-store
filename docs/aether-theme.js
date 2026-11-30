/**
 * Aether Theme Store — Shared Dynamic Palette & URL Theme Sync Engine
 *
 * Reads the user's active color palette from:
 *   1. URL hash parameter `#ui=<base64url>` (sent automatically by Aether Administration plugin)
 *   2. URL hash parameter `#theme=<base64url>` (when arriving from Publish to Store)
 *   3. `localStorage['aether_store_ui_theme']` (persists across index.html <-> submit.html)
 *   4. Default Catppuccin Mocha palette
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'aether_store_ui_theme';
  var DEFAULT_PALETTE = {
    id: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    type: 'dark',
    bg: '#1e1e2e',
    card_bg: '#181825',
    text: '#cdd6f4',
    accent: '#cba6f7'
  };

  function normalizeHex(val, fallback) {
    var s = String(val || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
    if (/^[0-9a-f]{6}$/i.test(s)) return '#' + s.toLowerCase();
    return fallback;
  }

  function hexToRgb(hex) {
    var h = normalizeHex(hex, '#000000').slice(1);
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16)
    ];
  }

  function rgbToHex(r, g, b) {
    var clamp = function (v) { return Math.max(0, Math.min(255, Math.round(v))); };
    return '#' + [clamp(r), clamp(g), clamp(b)].map(function (v) {
      return v.toString(16).padStart(2, '0');
    }).join('');
  }

  function mixHex(hexA, hexB, weightB) {
    var a = hexToRgb(hexA);
    var b = hexToRgb(hexB);
    var w = Math.max(0, Math.min(1, weightB));
    return rgbToHex(
      a[0] + (b[0] - a[0]) * w,
      a[1] + (b[1] - a[1]) * w,
      a[2] + (b[2] - a[2]) * w
    );
  }

  function relLuminance(hex) {
    var rgb = hexToRgb(hex).map(function (c) {
      var v = c / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }

  function encodeB64Url(obj) {
    try {
      var jsonStr = JSON.stringify(obj);
      var bytes = (typeof TextEncoder !== 'undefined')
        ? new TextEncoder().encode(jsonStr)
        : Array.from(unescape(encodeURIComponent(jsonStr))).map(function (ch) { return ch.charCodeAt(0); });
      var bin = '';
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) {
      return '';
    }
  }

  function decodeB64Url(str) {
    try {
      var b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var jsonStr = new TextDecoder('utf-8').decode(bytes);
      var parsed = JSON.parse(jsonStr);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function parseHashParams() {
    var hash = (global.location && global.location.hash) ? global.location.hash.replace(/^#/, '') : '';
    var out = {};
    if (!hash) return out;
    hash.split('&').forEach(function (part) {
      var eq = part.indexOf('=');
      if (eq > 0) {
        out[part.slice(0, eq)] = part.slice(eq + 1);
      }
    });
    return out;
  }

  function sanitizePalette(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!raw.bg && !raw.accent) return null;
    var bg = normalizeHex(raw.bg, DEFAULT_PALETTE.bg);
    var card_bg = normalizeHex(raw.card_bg || raw.surface, mixHex(bg, relLuminance(bg) > 0.4 ? '#ffffff' : '#000000', 0.14));
    var text = normalizeHex(raw.text, relLuminance(bg) > 0.4 ? '#1e293b' : '#e6ebff');
    var accent = normalizeHex(raw.accent, DEFAULT_PALETTE.accent);
    var mode = (raw.type === 'light' || raw.type === 'dark')
      ? raw.type
      : (relLuminance(bg) > 0.38 ? 'light' : 'dark');
    return {
      id: String(raw.id || 'custom').slice(0, 60),
      name: String(raw.name || 'Custom Palette').slice(0, 60),
      type: mode,
      bg: bg,
      card_bg: card_bg,
      text: text,
      accent: accent
    };
  }

  function applyPalette(palette, options) {
    options = options || {};
    var p = sanitizePalette(palette) || DEFAULT_PALETTE;
    var isLight = p.type === 'light' || relLuminance(p.bg) > 0.38;
    var root = document.documentElement;

    var accentRgb = hexToRgb(p.accent).join(', ');
    var bgRgb = hexToRgb(p.bg).join(', ');
    var textRgb = hexToRgb(p.text).join(', ');
    var accentContrast = relLuminance(p.accent) > 0.36 ? '#0f172a' : '#ffffff';

    // Ensure surface and surface-2 have crisp separation from page bg in both dark and light modes
    var surface = p.card_bg;
    if (Math.abs(relLuminance(surface) - relLuminance(p.bg)) < 0.012) {
      surface = isLight ? mixHex(p.bg, '#ffffff', 0.55) : mixHex(p.bg, '#ffffff', 0.06);
    }
    var surface2 = isLight
      ? mixHex(surface, p.bg, 0.48)
      : mixHex(surface, '#ffffff', 0.065);
    var inputBg = isLight
      ? mixHex('#ffffff', p.bg, 0.25)
      : mixHex(p.bg, '#000000', 0.24);
    var muted = mixHex(p.text, p.bg, isLight ? 0.38 : 0.34);
    var border = 'rgba(' + accentRgb + ', ' + (isLight ? '0.28' : '0.30') + ')';
    var borderSubtle = 'rgba(' + textRgb + ', ' + (isLight ? '0.14' : '0.13') + ')';
    var glow = 'rgba(' + accentRgb + ', ' + (isLight ? '0.14' : '0.20') + ')';
    var okColor = isLight ? '#059669' : '#34d399';
    var errColor = isLight ? '#dc2626' : '#fb7185';
    var infoColor = isLight ? '#0284c7' : '#38bdf8';

    root.setAttribute('data-aether-mode', isLight ? 'light' : 'dark');
    root.style.setProperty('--ui-bg', p.bg);
    root.style.setProperty('--ui-bg-rgb', bgRgb);
    root.style.setProperty('--ui-surface', surface);
    root.style.setProperty('--ui-surface-2', surface2);
    root.style.setProperty('--ui-input-bg', inputBg);
    root.style.setProperty('--ui-text', p.text);
    root.style.setProperty('--ui-text-rgb', textRgb);
    root.style.setProperty('--ui-muted', muted);
    root.style.setProperty('--ui-accent', p.accent);
    root.style.setProperty('--ui-accent-rgb', accentRgb);
    root.style.setProperty('--ui-accent-contrast', accentContrast);
    root.style.setProperty('--ui-border', border);
    root.style.setProperty('--ui-border-subtle', borderSubtle);
    root.style.setProperty('--ui-glow', glow);
    root.style.setProperty('--ui-ok', okColor);
    root.style.setProperty('--ui-err', errColor);
    root.style.setProperty('--ui-info', infoColor);
    root.style.setProperty('--ui-code-bg', isLight ? mixHex(p.bg, '#0f172a', 0.08) : mixHex(p.bg, '#000000', 0.38));

    // Legacy alias variables used in index.html
    root.style.setProperty('--bg', p.bg);
    root.style.setProperty('--surface', surface);
    root.style.setProperty('--border', border);
    root.style.setProperty('--text', p.text);
    root.style.setProperty('--muted', muted);
    root.style.setProperty('--accent', p.accent);
    root.style.setProperty('--accent-contrast', accentContrast);

    if (options.persist !== false) {
      try {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
      } catch (e) {}
    }

    // Keep internal navigation links carrying the active #ui palette
    if (options.syncLinks !== false) {
      var encoded = encodeB64Url(p);
      document.querySelectorAll('a[data-carry-ui="true"]').forEach(function (a) {
        var base = a.getAttribute('data-base-href') || a.getAttribute('href').split('#')[0];
        a.setAttribute('data-base-href', base);
        a.setAttribute('href', encoded ? (base + '#ui=' + encoded) : base);
      });
    }

    // Update any theme indicator pill on the page
    var pillName = document.getElementById('active-ui-theme-name');
    if (pillName) pillName.textContent = p.name || 'Custom';
    var pillDot = document.getElementById('active-ui-theme-dot');
    if (pillDot) pillDot.style.backgroundColor = p.accent;

    global.__AETHER_ACTIVE_UI_PALETTE__ = p;
    return p;
  }

  function resolveInitialPalette() {
    var params = parseHashParams();
    if (params.ui) {
      var fromUi = sanitizePalette(decodeB64Url(params.ui));
      if (fromUi) return fromUi;
    }
    if (params.theme) {
      var fromTheme = sanitizePalette(decodeB64Url(params.theme));
      if (fromTheme) return fromTheme;
    }
    try {
      var stored = global.localStorage.getItem(STORAGE_KEY);
      if (stored) {
        var parsed = sanitizePalette(JSON.parse(stored));
        if (parsed) return parsed;
      }
    } catch (e) {}
    return DEFAULT_PALETTE;
  }

  function resetPalette() {
    try {
      global.localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
    return applyPalette(DEFAULT_PALETTE, { persist: false });
  }

  global.AetherStoreTheme = {
    DEFAULT_PALETTE: DEFAULT_PALETTE,
    apply: applyPalette,
    resolveInitial: resolveInitialPalette,
    reset: resetPalette,
    encodeB64Url: encodeB64Url,
    decodeB64Url: decodeB64Url,
    parseHashParams: parseHashParams,
    hexToRgb: hexToRgb,
    rgbToHex: rgbToHex,
    relLuminance: relLuminance,
    normalizeHex: normalizeHex
  };

  // Apply immediately before paint to eliminate FOUC
  applyPalette(resolveInitialPalette(), { syncLinks: false });
  document.addEventListener('DOMContentLoaded', function () {
    applyPalette(global.__AETHER_ACTIVE_UI_PALETTE__ || resolveInitialPalette(), { persist: false, syncLinks: true });
  });
  global.addEventListener('hashchange', function () {
    var updated = resolveInitialPalette();
    applyPalette(updated, { persist: true, syncLinks: true });
  });
})(window);
