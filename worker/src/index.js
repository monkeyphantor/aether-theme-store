/**
 * Aether Community Theme Store — Hardened Submission Relay (Cloudflare Worker)
 *
 * Security & Anti-Spam Layers:
 *  1. Strict CORS origin check (ALLOWED_ORIGIN)
 *  2. 4 KB request body cap + hidden honeypot field check
 *  3. Per-IP hourly & daily rate limiting (KV or Cache API fallback)
 *  4. Cloudflare Turnstile server-side CAPTCHA verification (+ hostname check)
 *  5. Strict theme schema validation + WCAG 2.1 contrast enforcement
 *  6. Open PR queue cap (MAX_OPEN_PRS) to prevent botnet PR flooding
 *  7. Duplicate slug & near-identical palette clone rejection
 *  8. Creates a clean, moderated Pull Request on monkeyphantor/aether-theme-store
 */

const HEX_RE = /^#[0-9a-f]{6}$/i;
const ID_RE = /^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/;
const MAX_BODY_BYTES = 4096;

export function hexToRgb(hex) {
    const clean = String(hex || '').replace('#', '');
    return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
    ];
}

export function relativeLuminance(hex) {
    const [r, g, b] = hexToRgb(hex).map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA, hexB) {
    const l1 = relativeLuminance(hexA);
    const l2 = relativeLuminance(hexB);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function colorDistance(hexA, hexB) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function isNearDuplicatePalette(candidate, existing) {
    if (!candidate || !existing) return false;
    const keys = ['bg', 'card_bg', 'text', 'accent'];
    const totalDist = keys.reduce((sum, k) => sum + colorDistance(candidate[k], existing[k]), 0);
    // Reject if average per-channel distance across all 4 colors is nearly identical
    return totalDist < 36;
}

function cleanText(val, maxLen) {
    return String(val || '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/[<>`]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxLen);
}

export function validateThemePayload(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { ok: false, error: 'Invalid theme payload.' };
    }

    const id = String(raw.id || '').trim().toLowerCase();
    if (!ID_RE.test(id)) {
        return { ok: false, error: 'Theme slug (id) must be 3–48 lowercase letters, digits, or hyphens.' };
    }

    const name = cleanText(raw.name, 60);
    if (name.length < 2) {
        return { ok: false, error: 'Theme name must be at least 2 characters.' };
    }

    const type = String(raw.type || '').trim().toLowerCase();
    if (type !== 'dark' && type !== 'light') {
        return { ok: false, error: 'Theme type must be "dark" or "light".' };
    }

    const colors = {};
    for (const key of ['bg', 'card_bg', 'text', 'accent']) {
        const val = String(raw[key] || '').trim().toLowerCase();
        if (!HEX_RE.test(val)) {
            return { ok: false, error: `Invalid 6-digit hex color for "${key}".` };
        }
        colors[key] = val;
    }

    const description = cleanText(raw.description, 160);
    if (description.length < 10) {
        return { ok: false, error: 'Description must be at least 10 characters.' };
    }

    const author = cleanText(raw.author || 'Aether Community', 60) || 'Aether Community';

    const rawTags = Array.isArray(raw.tags) ? raw.tags : [];
    const seenTags = new Set();
    const tags = [];
    for (const t of rawTags) {
        const clean = cleanText(t, 24).toLowerCase();
        if (clean && !seenTags.has(clean)) {
            seenTags.add(clean);
            tags.push(clean);
            if (tags.length >= 6) break;
        }
    }

    const bgTextRatio = contrastRatio(colors.bg, colors.text);
    const cardTextRatio = contrastRatio(colors.card_bg, colors.text);
    const bgAccentRatio = contrastRatio(colors.bg, colors.accent);

    if (bgTextRatio < 4.5) {
        return {
            ok: false,
            error: `Text vs Background contrast is too low (${bgTextRatio.toFixed(2)}:1; minimum 4.5:1 required).`,
        };
    }
    if (cardTextRatio < 3.5) {
        return {
            ok: false,
            error: `Text vs Surface contrast is too low (${cardTextRatio.toFixed(2)}:1; minimum 3.5:1 required).`,
        };
    }
    if (bgAccentRatio < 2.2) {
        return {
            ok: false,
            error: `Accent vs Background contrast is too low (${bgAccentRatio.toFixed(2)}:1; minimum 2.2:1 required).`,
        };
    }

    return {
        ok: true,
        theme: {
            id,
            name,
            type,
            bg: colors.bg,
            card_bg: colors.card_bg,
            text: colors.text,
            accent: colors.accent,
            description,
            author,
            tags,
        },
        metrics: {
            bgTextRatio: Number(bgTextRatio.toFixed(2)),
            cardTextRatio: Number(cardTextRatio.toFixed(2)),
            bgAccentRatio: Number(bgAccentRatio.toFixed(2)),
        },
    };
}

export function buildPullRequestBody(theme, metrics) {
    const swatchImg = (hex) =>
        `![${hex}](https://img.shields.io/badge/${encodeURIComponent(hex)}-${hex.slice(1)}?style=flat-square)`;

    return [
        `## Community Theme Submission: **${theme.name}**`,
        '',
        `> ${theme.description}`,
        '',
        '| Field | Value |',
        '| :--- | :--- |',
        `| **Slug / ID** | \`${theme.id}\` |`,
        `| **Mode** | \`${theme.type}\` |`,
        `| **Author** | ${theme.author} |`,
        `| **Tags** | ${theme.tags.length ? theme.tags.map((t) => `\`${t}\``).join(', ') : '_none_'} |`,
        `| **Background (\`bg\`)** | ${swatchImg(theme.bg)} |`,
        `| **Surface (\`card_bg\`)** | ${swatchImg(theme.card_bg)} |`,
        `| **Text (\`text\`)** | ${swatchImg(theme.text)} |`,
        `| **Accent (\`accent\`)** | ${swatchImg(theme.accent)} |`,
        `| **WCAG Contrast** | Text/BG: **${metrics.bgTextRatio}:1** · Text/Surface: **${metrics.cardTextRatio}:1** · Accent/BG: **${metrics.bgAccentRatio}:1** |`,
        '',
        '### Maintainer Checklist',
        '- [x] Verified via Cloudflare Turnstile CAPTCHA & IP rate limiting',
        '- [x] Passed WCAG readability contrast & duplicate palette checks',
        '- [ ] Click **Merge pull request** — GitHub Actions will rebuild `catalog.json` automatically.',
    ].join('\n');
}

function corsHeaders(env, origin) {
    const allowed = (env.ALLOWED_ORIGIN || 'https://monkeyphantor.github.io').replace(/\/$/, '');
    const match = origin && origin.replace(/\/$/, '') === allowed ? allowed : allowed;
    return {
        'Access-Control-Allow-Origin': match,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin',
    };
}

function jsonResponse(body, status, env, origin, extraHeaders = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...corsHeaders(env, origin),
            ...extraHeaders,
        },
    });
}

async function hashIp(ip, salt) {
    const data = new TextEncoder().encode(`${ip}:${salt}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
        .slice(0, 12)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

async function checkRateLimit(ip, env) {
    const maxHour = parseInt(env.MAX_PER_HOUR || '2', 10) || 2;
    const maxDay = parseInt(env.MAX_PER_DAY || '5', 10) || 5;
    const ipHash = await hashIp(ip, env.TURNSTILE_SECRET_KEY || 'aether-salt');
    const now = Date.now();
    const hourBucket = Math.floor(now / 3600000);
    const dayBucket = Math.floor(now / 86400000);

    if (env.RATE_LIMIT_KV) {
        const hourKey = `rl:v2:h:${ipHash}:${hourBucket}`;
        const dayKey = `rl:v2:d:${ipHash}:${dayBucket}`;
        const [hRaw, dRaw] = await Promise.all([
            env.RATE_LIMIT_KV.get(hourKey),
            env.RATE_LIMIT_KV.get(dayKey),
        ]);
        const hCount = parseInt(hRaw || '0', 10);
        const dCount = parseInt(dRaw || '0', 10);
        if (hCount >= maxHour) {
            return { allowed: false, retryAfter: 3600, reason: `Hourly limit reached (max ${maxHour} submissions/hour).` };
        }
        if (dCount >= maxDay) {
            return { allowed: false, retryAfter: 86400, reason: `Daily limit reached (max ${maxDay} submissions/day).` };
        }
        return { allowed: true, state: { mode: 'kv', hourKey, dayKey, hCount, dCount } };
    }

    // Fallback: Cloudflare Cache API rate limiter (zero KV setup required)
    const cache = caches.default;
    const hourReq = new Request(`https://rate-limit.internal/v2/h/${ipHash}/${hourBucket}`);
    const existing = await cache.match(hourReq);
    const count = existing ? parseInt(await existing.text(), 10) || 0 : 0;
    if (count >= maxHour) {
        return { allowed: false, retryAfter: 3600, reason: `Hourly limit reached (max ${maxHour} submissions/hour).` };
    }
    return { allowed: true, state: { mode: 'cache', hourReq, count } };
}

async function recordSuccessfulSubmission(rateState, env) {
    if (!rateState) return;
    if (rateState.mode === 'kv' && env.RATE_LIMIT_KV) {
        await Promise.all([
            env.RATE_LIMIT_KV.put(rateState.hourKey, String(rateState.hCount + 1), { expirationTtl: 3700 }),
            env.RATE_LIMIT_KV.put(rateState.dayKey, String(rateState.dCount + 1), { expirationTtl: 86500 }),
        ]);
        return;
    }
    if (rateState.mode === 'cache' && rateState.hourReq) {
        const cache = caches.default;
        await cache.put(
            rateState.hourReq,
            new Response(String((rateState.count || 0) + 1), {
                headers: { 'Cache-Control': 'max-age=3600' },
            })
        );
    }
}

async function verifyTurnstile(token, ip, env) {
    if (!env.TURNSTILE_SECRET_KEY) {
        return { ok: false, error: 'Server CAPTCHA secret is not configured.' };
    }
    if (!token || typeof token !== 'string' || token.length > 2048) {
        return { ok: false, error: 'Missing CAPTCHA verification token.' };
    }

    const form = new URLSearchParams();
    form.set('secret', env.TURNSTILE_SECRET_KEY);
    form.set('response', token);
    if (ip) form.set('remoteip', ip);

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: form,
    });
    const data = await res.json();
    if (!data || !data.success) {
        return { ok: false, error: 'CAPTCHA verification failed. Please try again.' };
    }

    // Verify Turnstile hostname matches ALLOWED_ORIGIN when provided
    if (env.ALLOWED_ORIGIN && data.hostname) {
        try {
            const expectedHost = new URL(env.ALLOWED_ORIGIN).hostname;
            if (data.hostname !== expectedHost) {
                return { ok: false, error: 'CAPTCHA hostname mismatch.' };
            }
        } catch {
            // ignore URL parse error
        }
    }
    return { ok: true };
}

function normalizeToken(raw) {
    return String(raw || '')
        .trim()
        .replace(/^["']|["']$/g, '')
        .replace(/^Bearer\s+/i, '')
        .replace(/^token\s+/i, '')
        .trim();
}

function ghErrorDetail(res) {
    const status = res && res.status ? `HTTP ${res.status}` : 'unknown status';
    const msg = res && res.data && typeof res.data.message === 'string'
        ? res.data.message.slice(0, 140)
        : '';
    return msg ? ` (GitHub ${status}: ${msg})` : ` (GitHub ${status})`;
}


async function checkVpnOrProxy(ip, request, env) {
    const vpnAction = String(env.VPN_ACTION || 'block').trim().toLowerCase();
    if (vpnAction === 'off' || vpnAction === 'disabled') {
        return { blocked: false, provider: 'disabled' };
    }

    // 1. Zero-cost native Cloudflare Tor exit node detection
    const blockTor = String(env.BLOCK_TOR ?? 'true').trim().toLowerCase() !== 'false';
    const cfCountry = request && request.cf && request.cf.country ? String(request.cf.country).toUpperCase() : '';
    if (blockTor && cfCountry === 'T1') {
        return {
            blocked: true,
            provider: 'cloudflare-tor',
            reason: 'Tor exit nodes are not allowed for theme submissions. Please submit from a standard connection.',
        };
    }

    const proxycheckKey = normalizeToken(env.PROXYCHECK_API_KEY);
    const vpnapiKey = normalizeToken(env.VPNAPI_KEY);
    if (!proxycheckKey && !vpnapiKey) {
        return { blocked: false, provider: 'tor-only' };
    }

    if (!ip || ip === '0.0.0.0' || ip === '127.0.0.1' || ip === '::1') {
        return { blocked: false, provider: 'local' };
    }

    const provider = proxycheckKey ? 'proxycheck' : 'vpnapi';
    const ipHash = await hashIp(ip, (env.TURNSTILE_SECRET_KEY || 'aether-salt') + ':vpn');
    const cache = caches.default;
    const cacheReq = new Request(`https://vpn-check.internal/v1/${provider}/${ipHash}`);
    const cached = await cache.match(cacheReq);
    if (cached) {
        try {
            const verdict = await cached.json();
            if (verdict && verdict.blocked) {
                return {
                    blocked: true,
                    provider,
                    reason: 'VPN, proxy, or anonymizer connections are not allowed for theme submissions. Please disable your VPN and try again.',
                };
            }
            return { blocked: false, provider, cached: true };
        } catch {
            // Fall through to live lookup if cache corrupt
        }
    }

    let isVpn = false;
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        try {
            if (provider === 'proxycheck') {
                const res = await fetch(
                    `https://proxycheck.io/v2/${encodeURIComponent(ip)}?key=${encodeURIComponent(proxycheckKey)}&vpn=1&asn=1`,
                    { signal: controller.signal, headers: { 'Accept': 'application/json' } }
                );
                if (res.ok) {
                    const data = await res.json();
                    const entry = data && data[ip];
                    if (entry && entry.proxy === 'yes') {
                        isVpn = true;
                    }
                }
            } else {
                const res = await fetch(
                    `https://vpnapi.io/api/${encodeURIComponent(ip)}?key=${encodeURIComponent(vpnapiKey)}`,
                    { signal: controller.signal, headers: { 'Accept': 'application/json' } }
                );
                if (res.ok) {
                    const data = await res.json();
                    const sec = data && data.security;
                    if (sec && (sec.vpn || sec.proxy || sec.tor || sec.relay)) {
                        isVpn = true;
                    }
                }
            }
        } finally {
            clearTimeout(timer);
        }
    } catch {
        // Fail open if third-party IP intelligence provider is temporarily unreachable
        return { blocked: false, provider, fallback: true };
    }

    // Cache verdict for 24h so repeat checks cost 0 external API lookups
    await cache.put(
        cacheReq,
        new Response(JSON.stringify({ blocked: isVpn }), {
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=86400' },
        })
    );

    if (isVpn) {
        return {
            blocked: true,
            provider,
            reason: 'VPN, proxy, or anonymizer connections are not allowed for theme submissions. Please disable your VPN and try again.',
        };
    }
    return { blocked: false, provider };
}

async function ghApi(path, env, options = {}) {
    const owner = String(env.GITHUB_OWNER || 'monkeyphantor').trim();
    const repo = String(env.GITHUB_REPO || 'aether-theme-store').trim();
    const token = normalizeToken(env.GITHUB_TOKEN);
    const url = `https://api.github.com/repos/${owner}/${repo}${path}`;
    const res = await fetch(url, {
        ...options,
        headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/vnd.github+json',
            'User-Agent': 'aether-theme-submit-worker/1.0',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...(options.headers || {}),
        },
    });
    const text = await res.text();
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch {
        json = null;
    }
    return { ok: res.ok, status: res.status, data: json };
}

function toBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin') || '';
        const url = new URL(request.url);

        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: corsHeaders(env, origin) });
        }

        if (request.method === 'GET' && url.pathname === '/health') {
            const vpnProvider = normalizeToken(env.PROXYCHECK_API_KEY)
                ? 'proxycheck'
                : (normalizeToken(env.VPNAPI_KEY) ? 'vpnapi' : 'tor-only');
            return jsonResponse(
                { ok: true, service: 'aether-theme-submit', vpnCheckProvider: vpnProvider },
                200,
                env,
                origin
            );
        }

        if (request.method !== 'POST' || (url.pathname !== '/submit' && url.pathname !== '/')) {
            return jsonResponse({ ok: false, error: 'Not found.' }, 404, env, origin);
        }

        // Strict Origin validation
        const allowed = (env.ALLOWED_ORIGIN || 'https://monkeyphantor.github.io').replace(/\/$/, '');
        if (!origin || origin.replace(/\/$/, '') !== allowed) {
            return jsonResponse({ ok: false, error: 'Origin not allowed.' }, 403, env, origin);
        }

        if (!env.GITHUB_TOKEN) {
            return jsonResponse({ ok: false, error: 'Server GitHub token is not configured.' }, 500, env, origin);
        }

        // Enforce 4 KB max request size
        const rawBody = await request.text();
        if (!rawBody || rawBody.length > MAX_BODY_BYTES) {
            return jsonResponse({ ok: false, error: 'Request payload is empty or too large.' }, 413, env, origin);
        }

        let parsed;
        try {
            parsed = JSON.parse(rawBody);
        } catch {
            return jsonResponse({ ok: false, error: 'Invalid JSON body.' }, 400, env, origin);
        }

        // Honeypot check (bots fill hidden "website" input)
        if (parsed.website && String(parsed.website).trim() !== '') {
            return jsonResponse({ ok: false, error: 'Submission rejected.' }, 400, env, origin);
        }

        // Validate theme schema & WCAG contrast BEFORE spending Turnstile/GitHub calls
        const validation = validateThemePayload(parsed.theme);
        if (!validation.ok) {
            return jsonResponse({ ok: false, error: validation.error }, 422, env, origin);
        }
        const { theme, metrics } = validation;

        // Verify Cloudflare Turnstile CAPTCHA
        const clientIp = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
        const captcha = await verifyTurnstile(parsed.turnstileToken, clientIp, env);
        if (!captcha.ok) {
            return jsonResponse({ ok: false, error: captcha.error }, 403, env, origin);
        }

        // Per-IP rate limit (checked before GitHub calls; only incremented after PR succeeds)
        const rate = await checkRateLimit(clientIp, env);
        if (!rate.allowed) {
            return jsonResponse(
                { ok: false, error: rate.reason },
                429,
                env,
                origin,
                { 'Retry-After': String(rate.retryAfter) }
            );
        }

        // VPN / Proxy / Tor check (cached 24h per hashed IP; only runs after Turnstile & schema pass)
        const vpn = await checkVpnOrProxy(clientIp, request, env);
        if (vpn.blocked) {
            return jsonResponse({ ok: false, error: vpn.reason }, 403, env, origin);
        }

        const baseBranch = env.GITHUB_BASE_BRANCH || 'main';
        const maxOpenPrs = parseInt(env.MAX_OPEN_PRS || '25', 10) || 25;

        // Check open PR queue cap + duplicate pending submission
        const openPrs = await ghApi(`/pulls?state=open&per_page=${Math.min(maxOpenPrs + 5, 100)}`, env);
        if (!openPrs.ok || !Array.isArray(openPrs.data)) {
            return jsonResponse({ ok: false, error: `Could not verify submission queue${ghErrorDetail(openPrs)}.` }, 502, env, origin);
        }
        if (openPrs.data.length >= maxOpenPrs) {
            return jsonResponse(
                { ok: false, error: 'The review queue is currently full. Please try again later.' },
                503,
                env,
                origin
            );
        }
        const pendingDup = openPrs.data.some(
            (pr) => pr.head && typeof pr.head.ref === 'string' && pr.head.ref.startsWith(`submission/${theme.id}-`)
        );
        if (pendingDup) {
            return jsonResponse(
                { ok: false, error: `A theme with slug "${theme.id}" is already awaiting review.` },
                409,
                env,
                origin
            );
        }

        // Check existing catalog.json for duplicate slug or near-identical palette clone
        const owner = env.GITHUB_OWNER || 'monkeyphantor';
        const repo = env.GITHUB_REPO || 'aether-theme-store';
        const catRes = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${baseBranch}/catalog.json`);
        if (catRes.ok) {
            try {
                const catalog = await catRes.json();
                const list = Array.isArray(catalog.themes) ? catalog.themes : [];
                if (list.some((t) => t.id === theme.id)) {
                    return jsonResponse(
                        { ok: false, error: `A theme with slug "${theme.id}" already exists in the store.` },
                        409,
                        env,
                        origin
                    );
                }
                const clone = list.find((t) => isNearDuplicatePalette(theme, t));
                if (clone) {
                    return jsonResponse(
                        {
                            ok: false,
                            error: `This palette is nearly identical to the existing "${clone.name}" theme. Try tweaking the colors to make it distinct.`,
                        },
                        409,
                        env,
                        origin
                    );
                }
            } catch {
                // Non-fatal if catalog temporarily unparseable
            }
        }

        // Create branch -> commit themes/<id>.json -> open moderated Pull Request
        const refRes = await ghApi(`/git/ref/heads/${baseBranch}`, env);
        if (!refRes.ok || !refRes.data?.object?.sha) {
            return jsonResponse({ ok: false, error: `Could not read base branch SHA${ghErrorDetail(refRes)}.` }, 502, env, origin);
        }
        const baseSha = refRes.data.object.sha;
        const branchName = `submission/${theme.id}-${Date.now().toString(36)}`;

        const createRef = await ghApi('/git/refs', env, {
            method: 'POST',
            body: JSON.stringify({
                ref: `refs/heads/${branchName}`,
                sha: baseSha,
            }),
        });
        if (!createRef.ok) {
            return jsonResponse({ ok: false, error: `Could not create submission branch${ghErrorDetail(createRef)}.` }, 502, env, origin);
        }

        const fileContent = JSON.stringify(theme, null, 2) + '\n';
        const commitFile = await ghApi(`/contents/themes/${theme.id}.json`, env, {
            method: 'PUT',
            body: JSON.stringify({
                message: `theme: add ${theme.name} (${theme.id})`,
                content: toBase64Utf8(fileContent),
                branch: branchName,
            }),
        });
        if (!commitFile.ok) {
            return jsonResponse({ ok: false, error: `Could not commit theme file to branch${ghErrorDetail(commitFile)}.` }, 502, env, origin);
        }

        const prRes = await ghApi('/pulls', env, {
            method: 'POST',
            body: JSON.stringify({
                title: `theme: Add "${theme.name}" by ${theme.author}`,
                head: branchName,
                base: baseBranch,
                body: buildPullRequestBody(theme, metrics),
            }),
        });
        if (!prRes.ok || !prRes.data?.html_url) {
            return jsonResponse({ ok: false, error: `Could not open Pull Request${ghErrorDetail(prRes)}.` }, 502, env, origin);
        }

        await recordSuccessfulSubmission(rate.state, env);

        return jsonResponse(
            {
                ok: true,
                id: theme.id,
                prNumber: prRes.data.number,
                prUrl: prRes.data.html_url,
            },
            201,
            env,
            origin
        );
    },
};
