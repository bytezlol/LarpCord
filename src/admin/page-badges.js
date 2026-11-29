'use strict';
// Client-side badges. The function below is serialised and run in the page's main world
// (where Discord's own code lives) before Discord starts. It rewrites the JSON of *your
// own* profile responses (/api/v*/users/<your id>/profile) to include the badges picked
// in the admin panel. Nothing is ever sent to Discord, so only this window sees them.

function pageHook(initialCfg, catalog) {
  let cfg = initialCfg;
  // Discord removes window.localStorage after startup; keep a reference to read the
  // cached user id (only that key is read).
  const storage = window.localStorage;
  const PROFILE_RE = /\/api\/v\d+\/users\/(\d+|@me|%40me)\/profile(?:[?#]|$)/;
  const order = new Map(catalog.map((b, i) => [b.id, i]));
  const status = { userId: null, patched: 0, lastPatchedAt: null };

  function myId() {
    if (cfg.userId) return cfg.userId;
    try {
      const v = storage && storage.getItem('user_id_cache');
      if (v) return String(JSON.parse(v));
    } catch (_) { /* ignore */ }
    return null;
  }

  function report() {
    status.userId = myId();
    window.dispatchEvent(new CustomEvent('explorer-badges-status', { detail: JSON.stringify(status) }));
  }

  function patchText(url, text) {
    if (!cfg.enabled || !cfg.selected.length || typeof text !== 'string') return text;
    const m = PROFILE_RE.exec(url);
    if (!m || (m[1] !== '@me' && m[1] !== '%40me' && m[1] !== myId())) return text;
    let data;
    try { data = JSON.parse(text); } catch (_) { return text; }
    if (!data || typeof data !== 'object') return text;

    const sel = new Set(cfg.selected);
    // A selected badge replaces a real one from the same group (house, bug hunter level,
    // Nitro tier, boost level): picking Bravery hides your real Brilliance on this screen.
    const groupOf = new Map(catalog.map((b) => [b.id, b.group]));
    const replacedGroups = new Set(catalog.filter((b) => sel.has(b.id) && b.group).map((b) => b.group));
    const existing = (Array.isArray(data.badges) ? data.badges : []).filter((b) => {
      const g = b && (groupOf.get(b.id) || (/^premium/.test(b.id) ? 'nitro' : /^guild_booster/.test(b.id) ? 'boost' : null));
      return !(g && replacedGroups.has(g) && !sel.has(b.id));
    });
    const have = new Set(existing.map((b) => b && b.id));
    const added = catalog
      .filter((b) => sel.has(b.id) && !have.has(b.id))
      .map((b) => (b.link ? { id: b.id, description: b.description, icon: b.icon, link: b.link }
        : { id: b.id, description: b.description, icon: b.icon }));

    // Merge in Discord's display order; unknown (newer) badges keep their place at the end.
    const rank = (b) => (order.has(b.id) ? order.get(b.id) : 1000);
    let badges = existing.concat(added)
      .map((b, i) => ({ b, i }))
      .sort((x, y) => rank(x.b) - rank(y.b) || x.i - y.i)
      .map((x) => x.b);

    // Apply the order / hidden choices you saved in the badge editor (kept locally).
    const s = savedSettings();
    if (s && collectionMeta.size) {
      const toCol = (b) => profileToCollectionId(b);
      // A badge picked in the panel is always shown, even if it was hidden in the editor.
      if (s.hidden.size) badges = badges.filter((b) => sel.has(b.id) || !s.hidden.has(toCol(b)));
      if (s.order.length) {
        const pos = new Map(s.order.map((id, i) => [id, i]));
        badges = badges.map((b, i) => ({ b, i, p: pos.has(toCol(b)) ? pos.get(toCol(b)) : 1e6 + i }))
          .sort((x, y) => x.p - y.p).map((x) => x.b);
      }
    }
    data.badges = badges;

    status.patched++;
    status.lastPatchedAt = Date.now();
    report();
    return JSON.stringify(data);
  }

  // ---- "Your badges" collection window -------------------------------------
  // GET /users/@me/badges lists Discord's whole badge catalog with owned flags and
  // tiers. Mark the chosen ones as owned (all tiers up to the chosen level) and fill in
  // the description Discord only sends for owned badges.
  const COLLECTION_RE = /\/api\/v\d+\/users\/(?:@me|%40me)\/badges(?:[?#]|$)/;
  const OBTAINED_AT = '2020-01-01T00:00:00+00:00';
  const FALLBACK_DESC = {
    'Discord Staff': 'Unlocked by working at Discord.',
    'Discord Partner': 'Unlocked by owning a server in the Discord Partner Program.',
    'Moderator Program Alumni': 'Unlocked by graduating from a Discord moderator program.',
    'HypeSquad Events': 'Unlocked by joining HypeSquad Events and representing Discord at events.',
    'HypeSquad Bravery': 'Unlocked by taking a HypeSquad house quiz and getting sorted into Bravery.',
    'HypeSquad Brilliance': 'Unlocked by taking a HypeSquad house quiz and getting sorted into Brilliance.',
    'HypeSquad Balance': 'Unlocked by taking a HypeSquad house quiz and getting sorted into Balance.',
    'Bug Hunter': 'Unlocked by finding and reporting bugs to Discord.',
    'Golden Bug Hunter': 'Unlocked by going above and beyond in the Discord Bug Hunter program.',
    'Early Verified Bot Developer': 'Unlocked by verifying a bot early in Discord\'s bot verification program.',
    'Early Supporter': 'Unlocked by subscribing to Nitro early on.',
    'Legacy Username': 'Unlocked by having a username with a discriminator before unique usernames.',
    'Quests': 'Unlocked by completing a Quest.'
  };
  const iconHash = (url) => ((String(url || '').match(/badge-icons\/([0-9a-f]{32})/) || [])[1]);

  // Which collection entries to unlock, and at what tier index (null = no tiers).
  function collectionTargets() {
    const sel = new Set(cfg.selected);
    const byIcon = new Map(catalog.filter((b) => sel.has(b.id)).map((b) => [b.icon, b]));
    const groupIndex = (g) => {
      const list = catalog.filter((b) => b.group === g);
      const i = list.findIndex((b) => sel.has(b.id));
      return i;
    };
    return { byIcon, nitroTier: groupIndex('nitro'), boostTier: groupIndex('boost') };
  }

  function unlock(badge, tierIndex) {
    badge.owned = true;
    badge.hidden = false;
    if (!badge.obtained_at) badge.obtained_at = OBTAINED_AT;
    if (Array.isArray(badge.tiers) && badge.tiers.length) {
      const idx = Math.max(0, Math.min(tierIndex == null ? badge.tiers.length - 1 : tierIndex, badge.tiers.length - 1));
      const obtained = { ...(badge.tier_obtained_at || {}) };
      badge.tiers.forEach((t, i) => {
        if (i <= idx) { t.owned = true; if (!obtained[t.key]) obtained[t.key] = OBTAINED_AT; }
      });
      const tier = badge.tiers[idx];
      badge.current_tier = tier.key;
      for (const k of ['simple_icon_url', 'simple_icon_raster_url', 'complex_icon_static_url', 'complex_icon_animated_url']) {
        if (tier[k]) badge[k] = tier[k]; else if (k === 'complex_icon_animated_url') delete badge[k];
      }
      if (typeof tier.rarity === 'number') badge.rarity = tier.rarity;
      if (badge.tiers[idx + 1]) badge.next_tier = badge.tiers[idx + 1].key; else delete badge.next_tier;
      badge.tier_obtained_at = obtained;
      if (tier.milestone_text) badge.info_label = tier.milestone_text;
    }
    if (!badge.description) badge.description = FALLBACK_DESC[badge.name] || `Unlocked the ${badge.name} badge.`;
  }

  // What Discord says you really own, remembered from the unmodified response. Used to
  // keep fake badges out of anything sent back to Discord.
  let realOwned = null;                 // Set<badge_id>
  const collectionMeta = new Map();     // badge_id -> { name, hash }
  const hashToCollection = new Map();   // badge-icons hash -> badge_id

  function profileToCollectionId(b) {
    if (!b) return null;
    const hit = hashToCollection.get(b.icon);
    if (hit != null) return hit;
    const byName = (n) => { for (const [id, m] of collectionMeta) if (m.name === n) return id; return null; };
    if (/^premium/.test(b.id)) return byName('Nitro');
    if (/^guild_booster/.test(b.id)) return byName('Server Boosting');
    if (b.id === 'account_age') return byName('Account Age');
    return null;
  }

  function relock(b) {
    b.owned = false;
    if (Array.isArray(b.tiers)) b.tiers.forEach((t) => { t.owned = false; });
  }

  function patchCollection(text) {
    if (typeof text !== 'string') return text;
    let data;
    try { data = JSON.parse(text); } catch (_) { return text; }
    if (!data || !Array.isArray(data.badges)) return text;

    // Remember the real state before touching anything.
    realOwned = new Set();
    for (const b of data.badges) {
      if (!b || b.badge_id == null) continue;
      const hash = iconHash(b.simple_icon_raster_url);
      collectionMeta.set(b.badge_id, { name: b.name, hash });
      if (hash) hashToCollection.set(hash, b.badge_id);
      if (b.owned) realOwned.add(b.badge_id);
    }

    if (!cfg.enabled || (!cfg.collectionAll && !cfg.selected.length)) return applySavedToCollection(data, text);
    const { byIcon, nitroTier, boostTier } = collectionTargets();
    // Groups where a pick replaces what you really have (house, bug hunter level).
    const sel = new Set(cfg.selected);
    const replaced = new Set(catalog.filter((c) => sel.has(c.id) && c.group).map((c) => c.group));
    const groupByHash = new Map(catalog.filter((c) => c.group).map((c) => [c.icon, c.group]));
    let changed = 0;
    for (const b of data.badges) {
      if (!b || typeof b !== 'object') continue;
      if (cfg.collectionAll) { unlock(b, null); changed++; continue; }
      const hash = iconHash(b.simple_icon_raster_url);
      if (b.name === 'Nitro' && nitroTier >= 0) { unlock(b, nitroTier); changed++; }
      else if (b.name === 'Server Boosting' && boostTier >= 0) { unlock(b, boostTier); changed++; }
      else if (hash && byIcon.has(hash)) { if (!b.owned) { unlock(b, null); changed++; } }
      else if (hash && b.owned && replaced.has(groupByHash.get(hash))) { relock(b); changed++; }
    }
    if (changed) {
      status.patched++;
      status.lastPatchedAt = Date.now();
      report();
    }
    return applySavedToCollection(data, changed ? null : text);
  }

  // ---- saving badge order / hidden badges ----------------------------------
  // The badge editor sends PATCH /users/@me/badges/settings. Discord rejects it (400,
  // display_order) when it lists badges you don't really own. So: send Discord only the
  // real ones, keep your full choice (fake badges included) locally, and show it here.
  const SETTINGS_RE = /\/api\/v\d+\/users\/(?:@me|%40me)\/badges\/settings(?:[?#]|$)/;
  let localSettings = cfg.badgeSettings || null;

  // Normalised view of the locally saved settings: { order: [ids], hidden: Set(ids) }.
  function savedSettings() {
    if (!localSettings || typeof localSettings !== 'object') return null;
    const order = [];
    const hidden = new Set();
    (function walk(v, key) {
      if (Array.isArray(v)) {
        if (v.every((x) => typeof x === 'number' || typeof x === 'string')) {
          if (/hid/i.test(key)) v.forEach((x) => hidden.add(Number(x)));
          else if (/order/i.test(key) && !order.length) v.forEach((x) => order.push(Number(x)));
        } else v.forEach((x) => walk(x, key));
      } else if (v && typeof v === 'object') {
        if (v.badge_id != null && v.hidden != null) { if (v.hidden) hidden.add(Number(v.badge_id)); }
        for (const k of Object.keys(v)) walk(v[k], k);
      }
    })(localSettings, '');
    return { order, hidden };
  }

  // Collection ids of the badges picked in the panel.
  function selectedCollectionIds() {
    const out = new Set();
    if (!cfg.enabled) return out;
    for (const b of catalog) if (cfg.selected.includes(b.id)) { const c = profileToCollectionId(b); if (c != null) out.add(Number(c)); }
    return out;
  }
  function applySavedToCollection(data, unchangedText) {
    const s = savedSettings();
    if (!s || (!s.order.length && !s.hidden.size)) return unchangedText != null ? unchangedText : JSON.stringify(data);
    const picked = selectedCollectionIds();
    for (const b of data.badges) if (b && b.owned) b.hidden = s.hidden.has(Number(b.badge_id)) && !picked.has(Number(b.badge_id));
    if (s.order.length) {
      const pos = new Map(s.order.map((id, i) => [id, i]));
      data.badges = data.badges.map((b, i) => ({ b, i, p: pos.has(Number(b.badge_id)) ? pos.get(Number(b.badge_id)) : 1e6 + i }))
        .sort((x, y) => x.p - y.p).map((x) => x.b);
    }
    return JSON.stringify(data);
  }

  // Strip badges you don't really own from the outgoing body; keep the rest as sent.
  function sanitizeSettingsBody(body) {
    if (typeof body !== 'string' || !realOwned) return body;
    let data;
    try { data = JSON.parse(body); } catch (_) { return body; }
    localSettings = data;
    window.dispatchEvent(new CustomEvent('explorer-badges-settings', { detail: body }));
    const known = (x) => collectionMeta.has(Number(x)) || collectionMeta.has(x);
    const owned = (x) => realOwned.has(Number(x)) || realOwned.has(x);
    const clean = (function walk(v, key) {
      if (Array.isArray(v)) {
        if (v.length && v.every((x) => (typeof x === 'number' || typeof x === 'string') && known(x))) {
          const out = v.filter(owned);
          if (/order/i.test(key)) for (const id of realOwned) if (!out.some((x) => Number(x) === id)) out.push(typeof v[0] === 'string' ? String(id) : id);
          return out;
        }
        return v.filter((x) => !(x && typeof x === 'object' && x.badge_id != null && known(x.badge_id) && !owned(x.badge_id)))
          .map((x) => walk(x, key));
      }
      if (v && typeof v === 'object') {
        const o = {};
        for (const k of Object.keys(v)) o[k] = walk(v[k], k);
        return o;
      }
      return v;
    })(data, '');
    return JSON.stringify(clean);
  }

  // Discord echoes the (real-only) settings back; show your full choice instead.
  function patchSettingsResponse(text) {
    if (!localSettings || typeof text !== 'string' || !text) return text;
    try {
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return text;
      for (const k of Object.keys(localSettings)) if (k in data) data[k] = localSettings[k];
      return JSON.stringify(data);
    } catch (_) { return text; }
  }

  // Single entry point used by the XHR/fetch hooks below.
  // Extra patchers registered by other page modules (see page-larp.js).
  const extra = { responses: [], requests: [], configListeners: [] };
  const PATCH_RE = { test: (u) => PROFILE_RE.test(u) || COLLECTION_RE.test(u) || SETTINGS_RE.test(u) || extra.responses.some((p) => p.re.test(u)) };
  function patchAny(url, text) {
    rememberProfile(url, text);
    let out = SETTINGS_RE.test(url) ? patchSettingsResponse(text)
      : COLLECTION_RE.test(url) ? patchCollection(text)
      : PROFILE_RE.test(url) ? patchText(url, text) : text;
    for (const p of extra.responses) {
      if (p.re.test(url)) { try { out = p.fn(url, out); } catch (_) { /* keep */ } }
    }
    return out;
  }
  function patchRequest(method, url, body) {
    const m = String(method || 'GET').toUpperCase();
    for (const p of extra.requests) {
      if (p.method === m && p.re.test(url)) { try { body = p.fn(url, body); } catch (_) { /* keep */ } }
    }
    return body;
  }

  // ---- API request recorder (for the panel's "API Requests" page) ------------
  // Records method, path (IDs replaced by :id, query dropped), status and the *shape* of
  // JSON responses (keys and types, no values). Only values under badge-related keys,
  // or whole bodies of badge/collectible endpoints, are kept, so badge data can be
  // studied. Stays on this machine.
  const BADGEISH_PATH = /badge|collectible/i;
  const BADGEISH_KEY = /badge/i;
  function normPath(url) {
    let p = String(url || '');
    try { p = new URL(p, location.origin).pathname; } catch (_) { /* keep */ }
    return p.replace(/\d{15,}/g, ':id');
  }
  function shape(v, depth) {
    if (Array.isArray(v)) return v.length ? [`${v.length}×`, shape(v[0], depth - 1)] : [];
    if (v && typeof v === 'object') {
      if (depth <= 0) return '{…}';
      const o = {};
      for (const k of Object.keys(v).slice(0, 40)) o[k] = shape(v[k], depth - 1);
      return o;
    }
    return v === null ? 'null' : typeof v;
  }
  function badgeParts(v, depth, out) {
    if (!v || typeof v !== 'object' || depth < 0) return out;
    for (const k of Object.keys(v)) {
      if (BADGEISH_KEY.test(k)) out[k] = v[k];
      else if (v[k] && typeof v[k] === 'object' && !Array.isArray(v[k])) badgeParts(v[k], depth - 1, out);
    }
    return out;
  }
  function recordApi(method, url, status, text) {
    const path = normPath(url);
    if (!/^\/api\//.test(path)) return;
    const entry = { t: Date.now(), method: String(method || 'GET').toUpperCase(), path, status };
    if (typeof text === 'string' && text && (text[0] === '{' || text[0] === '[')) {
      try {
        const data = JSON.parse(text);
        entry.shape = shape(data, 3);
        if (status >= 400) entry.body = text.slice(0, 5000); // error messages, for debugging
        else if (BADGEISH_PATH.test(path)) entry.body = text.length > 50000 ? text.slice(0, 50000) : text;
        else {
          const parts = badgeParts(data, 2, {});
          if (Object.keys(parts).length) entry.badgeData = parts;
        }
      } catch (_) { /* not JSON */ }
    }
    window.dispatchEvent(new CustomEvent('explorer-api-request', { detail: JSON.stringify(entry) }));
  }

  // ---- XMLHttpRequest ------------------------------------------------------
  const proto = XMLHttpRequest.prototype;
  const realOpen = proto.open;
  const realSend = proto.send;
  const textDesc = Object.getOwnPropertyDescriptor(proto, 'responseText');
  const respDesc = Object.getOwnPropertyDescriptor(proto, 'response');
  const urls = new WeakMap();
  const methods = new WeakMap();
  const cache = new WeakMap();

  proto.open = function (method, url) {
    urls.set(this, String(url));
    methods.set(this, method);
    cache.delete(this);
    return realOpen.apply(this, arguments);
  };
  proto.send = function (body) {
    if (String(methods.get(this) || '').toUpperCase() === 'PATCH' && SETTINGS_RE.test(urls.get(this) || '')) {
      try { arguments[0] = sanitizeSettingsBody(body); } catch (_) { /* send unchanged */ }
    }
    if (extra.requests.length) arguments[0] = patchRequest(methods.get(this), urls.get(this) || '', arguments[0]);
    this.addEventListener('loadend', () => {
      let raw = null;
      try { raw = this.responseType === '' || this.responseType === 'text' ? textDesc.get.call(this) : null; } catch (_) { /* ignore */ }
      if (raw == null && this.responseType === 'json') {
        try { raw = JSON.stringify(respDesc.get.call(this)); } catch (_) { /* ignore */ }
      }
      try { recordApi(methods.get(this), urls.get(this), this.status, raw); } catch (_) { /* never break Discord */ }
    });
    return realSend.apply(this, arguments);
  };

  function patchedFor(xhr, raw) {
    const hit = cache.get(xhr);
    if (hit && hit.raw === raw) return hit.out;
    const out = patchAny(urls.get(xhr), raw);
    cache.set(xhr, { raw, out });
    return out;
  }
  const isProfile = (xhr) => xhr.readyState === 4 && PATCH_RE.test(urls.get(xhr) || '');

  Object.defineProperty(proto, 'responseText', {
    configurable: true,
    enumerable: textDesc.enumerable,
    get() {
      const raw = textDesc.get.call(this);
      return isProfile(this) ? patchedFor(this, raw) : raw;
    }
  });
  Object.defineProperty(proto, 'response', {
    configurable: true,
    enumerable: respDesc.enumerable,
    get() {
      const raw = respDesc.get.call(this);
      if (!isProfile(this)) return raw;
      if (this.responseType === '' || this.responseType === 'text') return patchedFor(this, raw);
      if (this.responseType === 'json' && raw) {
        try { return JSON.parse(patchedFor(this, JSON.stringify(raw))); } catch (_) { return raw; }
      }
      return raw;
    }
  });

  // ---- fetch ---------------------------------------------------------------
  const realFetch = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const reqMethod = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (reqMethod === 'PATCH' && SETTINGS_RE.test(url) && init && typeof init.body === 'string') {
      try { arguments[1] = { ...init, body: sanitizeSettingsBody(init.body) }; } catch (_) { /* send unchanged */ }
    }
    if (extra.requests.length && arguments[1] && arguments[1].body != null) {
      arguments[1] = { ...arguments[1], body: patchRequest(reqMethod, url, arguments[1].body) };
    } else if (extra.requests.length && reqMethod === 'DELETE') {
      patchRequest(reqMethod, url, null);
    }
    const res = await realFetch.apply(this, arguments);
    if (/\/api\//.test(url)) {
      const method = (init && init.method) || (input && input.method) || 'GET';
      res.clone().text().then((t) => recordApi(method, url, res.status, t), () => {});
    }
    if (!PATCH_RE.test(url) || !res.ok) return res;
    try {
      const raw = await res.clone().text();
      const out = patchAny(url, raw);
      if (out === raw) return res;
      return new Response(out, { status: res.status, statusText: res.statusText, headers: res.headers });
    } catch (_) {
      return res;
    }
  };

  // ---- live updates -----------------------------------------------------------
  // Discord keeps loaded profiles in its own store, so a changed selection used to need a
  // reload. Keep the unmodified responses for your own profile, and when the config
  // changes, patch them again and hand them to Discord's store as if freshly fetched.
  const rawProfiles = new Map(); // url -> unmodified response text
  function rememberProfile(url, text) {
    const m = PROFILE_RE.exec(url || '');
    if (!m || typeof text !== 'string' || text[0] !== '{' || !/"user"\s*:/.test(text)) return; // not error bodies
    if (m[1] !== '@me' && m[1] !== '%40me' && m[1] !== myId()) return;
    if (rawProfiles.get(url) === text) return;
    rawProfiles.delete(url);
    rawProfiles.set(url, text);
    while (rawProfiles.size > 12) rawProfiles.delete(rawProfiles.keys().next().value);
  }
  function getRequires() {
    const chunk = window.webpackChunkdiscord_app;
    if (!chunk || typeof chunk.push !== 'function') return [];
    const reqs = [];
    try { chunk.push([[Symbol('explorer')], {}, (r) => { if (r && !reqs.includes(r)) reqs.push(r); }]); chunk.pop(); } catch (_) { /* ignore */ }
    return reqs;
  }
  let dispatcher = null;
  const isDispatcher = (v) => {
    try {
      return !!v && typeof v === 'object' && typeof v.dispatch === 'function' && typeof v.subscribe === 'function' &&
        typeof v.unsubscribe === 'function' &&
        // The real Flux dispatcher; many modules expose look-alike facades without these.
        Object.prototype.hasOwnProperty.call(v, '_subscriptions') && Object.prototype.hasOwnProperty.call(v, '_waitQueue');
    } catch (_) { return false; }
  };
  // Discord has several Dispatcher instances; the main one is where the stores register,
  // i.e. the one handling the most action types.
  const handlerCount = (v) => {
    try { return Object.keys((v._actionHandlers && v._actionHandlers._tokensByActionType) || {}).length; } catch (_) { return 0; }
  };
  function findDispatcher() {
    if (dispatcher) return dispatcher;
    let best = null, bestCount = -1, bestId = null;
    const consider = (v, id) => {
      if (!isDispatcher(v)) return;
      const n = handlerCount(v);
      if (n > bestCount) { best = v; bestCount = n; bestId = id; }
    };
    for (const req of getRequires()) {
      if (!req.c) continue;
      let ids = [];
      try { ids = Object.keys(req.c); } catch (_) { continue; }
      for (const id of ids) {
        let ex;
        try { ex = req.c[id] && req.c[id].exports; } catch (_) { continue; }
        if (!ex || (typeof ex !== 'object' && typeof ex !== 'function')) continue;
        consider(ex, id);
        let keys = [];
        try { keys = Object.keys(ex); } catch (_) { continue; }
        for (const k of keys) {
          let v;
          try { v = ex[k]; } catch (_) { continue; }
          consider(v, id + '.' + k);
        }
      }
    }
    status.dispatcherModule = bestId ? bestId + ' (' + bestCount + ' action types)' : null;
    // Only remember it once the app's stores are in; earlier, look again next time.
    if (best && bestCount > 500) dispatcher = best;
    return best;
  }
  status.live = 0;
  function refreshProfiles() {
    if (!rawProfiles.size) return;
    const d = findDispatcher();
    if (!d) { status.liveError = 'dispatcher not found'; report(); return; }
    for (const [url, raw] of rawProfiles) {
      try {
        const userProfile = JSON.parse(patchAny(url, raw));
        const guildId = (/[?&]guild_id=(\d+)/.exec(url) || [])[1];
        const action = { type: 'USER_PROFILE_FETCH_SUCCESS', userProfile };
        if (guildId) action.guildId = guildId;
        d.dispatch(action);
        status.live++;
        delete status.liveError;
      } catch (e) {
        status.liveError = String(e && e.message || e);
      }
    }
    report();
  }
  let refreshTimer = null;
  const scheduleRefresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refreshProfiles, 30); };

  // ---- "installation is corrupt" banner ---------------------------------------
  // The web app shows it because the native voice/overlay modules are missing, which is
  // how this build works. Hide it (cheap check every few seconds).
  setInterval(() => {
    if (!document.body) return;
    for (const el of document.querySelectorAll('[class*="notice_"]')) {
      if (el.style.display !== 'none' && /installation is corrupt/i.test(el.textContent || '')) el.style.display = 'none';
    }
  }, 3000);

  // ---- talk to the admin panel (isolated world) via DOM events ----------------
  window.addEventListener('explorer-badges-config', (e) => {
    try { cfg = JSON.parse(e.detail); } catch (_) { /* ignore */ }
    for (const fn of extra.configListeners) { try { fn(cfg); } catch (_) { /* ignore */ } }
    scheduleRefresh();
    report();
  });
  window.addEventListener('explorer-badges-ping', report);
  window.addEventListener('explorer-appearance', (e) => {
    let a; try { a = JSON.parse(e.detail); } catch (_) { return; }
    const d = findDispatcher();
    const res = { ok: !!d, module: status.dispatcherModule };
    if (d) {
      try {
        if (a.zoom) d.dispatch({ type: 'ACCESSIBILITY_SET_ZOOM', zoom: Number(a.zoom) });
        if (a.fontSize) d.dispatch({ type: 'ACCESSIBILITY_SET_FONT_SIZE', fontSize: Number(a.fontSize) });
        if (a.spacing != null) d.dispatch({ type: 'ACCESSIBILITY_SET_MESSAGE_GROUP_SPACING', messageGroupSpacing: Number(a.spacing) });
      } catch (err) { res.ok = false; res.error = String(err && err.message || err); }
    }
    window.dispatchEvent(new CustomEvent('explorer-appearance-result', { detail: JSON.stringify(res) }));
  });

  return { extra, getCfg: () => cfg, myId, findDispatcher, getRequires, refreshProfiles: scheduleRefresh };
}

function buildPageScript(cfg, catalog) {
  const { larpHook } = require('./page-larp');
  return `(function () {
  var api = (${pageHook.toString()})(${JSON.stringify(cfg)}, ${JSON.stringify(catalog)});
  (${larpHook.toString()})(api);
})();`;
}

module.exports = { buildPageScript };
