'use strict';
// Explorer admin panel: a Discord-settings-style overlay for inspecting this client.
// Runs in the main window's preload (isolated world) and renders into a shadow root, so
// it neither depends on nor disturbs Discord's own UI code. Client-side only.
//
// Toggle: Ctrl+Shift+Y   Close: Esc

const fs = require('fs');
const path = require('path');
const { BADGES, iconUrl } = require('./badges');

const HOTKEY = { ctrl: true, shift: true, key: 'y' };
const HOTKEY_LABEL = 'Ctrl+Shift+Y';
const IPC_LIMIT = 300;
// Larpcord icon: a theatre mask (24x24, currentColor).
const larpIcon = (size) => { const d = document.createElement('div'); d.className = 'lock-icon'; d.innerHTML = '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24">' + ICON_LARP + '</svg>'; return d; };
const ICON_LARP = '<path fill="currentColor" fill-rule="evenodd" d="M4 3.5c0-.6.5-1 1-.9 4.6.9 9.4.9 14 0 .5-.1 1 .3 1 .9V11c0 5-3.6 9.3-7.6 10.4a1.5 1.5 0 0 1-.8 0C7.6 20.3 4 16 4 11V3.5Zm4.2 5.3a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 0 0-3.2 0Zm4.4 0a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 0 0-3.2 0Zm-4.4 4.9c.9 1.8 2.3 2.8 3.8 2.8s2.9-1 3.8-2.8a.6.6 0 0 0-.6-.9H8.8a.6.6 0 0 0-.6.9Z"/>';
// Password for the Larpcord panel (only its SHA-256 is stored here).
const PASSWORD_SHA256 = 'b110b8a6406b0dbe44ba367756911cd0f0e1b94968e4bddf0656d4ad3c73efde';
const checkPassword = (pw) => require('crypto').createHash('sha256').update(String(pw)).digest('hex') === PASSWORD_SHA256;
let ICON_DATA = '';
try { ICON_DATA = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'icon.png')).toString('base64'); } catch (_) { /* no icon */ }

// ---------------------------------------------------------------------------
// Recording (called from preload-shim before Discord's preload runs)
// ---------------------------------------------------------------------------
const state = {
  ipc: [],
  ipcPaused: false,
  native: {}, // name -> { requests, ok, lastError }
  listeners: new Set()
};

function notify(kind) { for (const fn of state.listeners) fn(kind); }

function preview(args) {
  const seen = new WeakSet();
  let s;
  try {
    s = JSON.stringify(args, (_k, v) => {
      if (typeof v === 'function') return '[fn]';
      if (v && typeof v === 'object') {
        if (seen.has(v)) return '[circular]';
        seen.add(v);
        if (ArrayBuffer.isView(v)) return `[${v.constructor.name} ${v.byteLength}b]`;
      }
      return v;
    });
  } catch (_) { s = '[unserializable]'; }
  if (s == null) return '';
  s = s.replace(/^\[|\]$/g, '');
  return s.length > 300 ? s.slice(0, 300) + '…' : s;
}

function recordIpc(dir, channel, args) {
  if (state.ipcPaused || String(channel).startsWith('EXPLORER_ADMIN_')) return;
  state.ipc.push({ t: Date.now(), dir, channel: String(channel), args: preview(args) });
  if (state.ipc.length > IPC_LIMIT) state.ipc.shift();
  notify('ipc');
}

// API requests reported by admin/page-badges.js (main world) via DOM events. Collected from
// page start and mirrored to .explorer-data/discord/explorer-api-log.json.
const API_LIMIT = 300;
state.api = [];
if (typeof window !== 'undefined') {
  const { ipcRenderer } = require('electron');
  const pending = [];
  let flushTimer = null;
  window.addEventListener('explorer-api-request', (e) => {
    let entry;
    try { entry = JSON.parse(e.detail); } catch (_) { return; }
    state.api.push(entry);
    if (state.api.length > API_LIMIT) state.api.shift();
    pending.push(entry);
    clearTimeout(flushTimer);
    flushTimer = setTimeout(() => {
      ipcRenderer.invoke('EXPLORER_ADMIN_appendApiLog', pending.splice(0)).catch(() => {});
    }, 1000);
    notify('api');
  });
  // Badge editor saves (order / hidden) including fake badges, kept locally.
  window.addEventListener('explorer-badges-settings', (e) => {
    let settings;
    try { settings = JSON.parse(e.detail); } catch (_) { return; }
    ipcRenderer.invoke('EXPLORER_ADMIN_setBadgeSettings', settings).catch(() => {});
  });
}

function recordNative(name, ok, err) {
  const n = state.native[name] || (state.native[name] = { requests: 0, ok: null, lastError: null });
  n.requests++;
  n.ok = ok;
  if (err) n.lastError = String(err.message || err).split('\n')[0];
  notify('native');
}

// Wraps ipcRenderer so every send/invoke/receive is recorded.
function wrapIpcRenderer(real) {
  const wrapped = new WeakMap();
  const wrapListener = (channel, fn) => {
    if (!wrapped.has(fn)) {
      wrapped.set(fn, (event, ...args) => { recordIpc('in', channel, args); return fn(event, ...args); });
    }
    return wrapped.get(fn);
  };
  const api = {
    send: (ch, ...a) => { recordIpc('send', ch, a); return real.send(ch, ...a); },
    sendSync: (ch, ...a) => { recordIpc('sync', ch, a); return real.sendSync(ch, ...a); },
    invoke: (ch, ...a) => { recordIpc('invoke', ch, a); return real.invoke(ch, ...a); },
    on: (ch, fn) => { real.on(ch, wrapListener(ch, fn)); return api; },
    once: (ch, fn) => { real.once(ch, wrapListener(ch, fn)); return api; },
    addListener: (ch, fn) => { real.addListener(ch, wrapListener(ch, fn)); return api; },
    removeListener: (ch, fn) => { real.removeListener(ch, wrapped.get(fn) || fn); return api; },
    off: (ch, fn) => { real.removeListener(ch, wrapped.get(fn) || fn); return api; }
  };
  return new Proxy(real, {
    get(target, prop) {
      if (Object.prototype.hasOwnProperty.call(api, prop)) return api[prop];
      const v = Reflect.get(target, prop);
      return typeof v === 'function' ? v.bind(target) : v;
    }
  });
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const svg = (d, size = 18) => {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('viewBox', '0 0 24 24');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('fill', 'currentColor'); p.setAttribute('d', d);
  s.append(p);
  return s;
};
const ICON_X = 'M18.4 4L12 10.4L5.6 4L4 5.6L10.4 12L4 18.4L5.6 20L12 13.6L18.4 20L20 18.4L13.6 12L20 5.6L18.4 4Z';

function switchEl(on, onChange) {
  const el = h('div', { class: 'switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(!!on) });
  el.addEventListener('click', () => {
    const next = !el.classList.contains('on');
    el.classList.toggle('on', next);
    el.setAttribute('aria-checked', String(next));
    onChange(next);
  });
  return el;
}

const time = (t) => new Date(t).toLocaleTimeString([], { hour12: false });
const duration = (ms) => {
  const s = Math.floor(ms / 1000);
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}h ${mm}m` : mm ? `${mm}m ${ss}s` : `${ss}s`;
};

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------
function install(ipc) {
  const call = (name, ...args) => ipc.invoke(`EXPLORER_ADMIN_${name}`, ...args);

  const host = h('div', { id: 'explorer-admin-panel' });
  const root = host.attachShadow({ mode: 'open' });
  const css = fs.readFileSync(path.join(__dirname, 'panel.css'), 'utf8');
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
  } catch (_) {
    root.append(h('style', { text: css }));
  }

  const layer = h('div', { class: 'layer', role: 'dialog', 'aria-label': 'Explorer admin panel' });
  const toast = h('div', { class: 'toast' });
  root.append(layer, toast);
  document.documentElement.append(host);

  let open = false;
  let current = 'overview';
  let svActive = false; // a Larp page is shown inside Discord's User Settings
  let timer = null;
  let toastTimer = null;
  let consoleErrorsSeen = 0;

  function showToast(content, ms = 2600) {
    toast.replaceChildren(...[].concat(content));
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), ms);
  }

  // ---- pages ---------------------------------------------------------------
  const pages = {
    overview: { label: 'Overview', group: 'Client', render: renderOverview, poll: 2000 },
    modules: { label: 'Native Modules', group: 'Client', render: renderModules },
    badges: { label: 'Badges', group: 'Larp', render: renderBadges },
    orbs: { label: 'Orbs', group: 'Larp', render: renderOrbs },
    username: { label: 'Username', group: 'Larp', render: renderUsername },
    logger: { label: 'Deleted Messages', group: 'Larp', render: renderLogger },
    voice: { label: 'Voice Messages', group: 'Larp', render: renderVoice },
    ipc: { label: 'IPC Monitor', group: 'Diagnostics', render: renderIpc, live: true },
    api: { label: 'API Requests', group: 'Diagnostics', render: renderApi },
    console: { label: 'Console', group: 'Diagnostics', render: renderConsole, poll: 1500 },
    settings: { label: 'App Settings', group: 'Configuration', render: renderSettings },
    tools: { label: 'Tools', group: 'Configuration', render: renderTools }
  };

  const contentEl = h('div', { class: 'content' });
  const sideItems = {};
  const consoleBadge = h('span', { class: 'badge', style: 'display:none' });

  function buildShell() {
    const side = h('nav', { class: 'sidebar' });
    let group = null;
    for (const [id, p] of Object.entries(pages)) {
      if (p.group === 'Larp') continue; // shown in Discord's User Settings instead
      if (p.group !== group) {
        if (group) side.append(h('div', { class: 'side-sep' }));
        side.append(h('div', { class: 'side-header', text: p.group }));
        group = p.group;
      }
      const item = h('div', { class: 'side-item', onclick: () => select(id) }, p.label,
        id === 'console' ? consoleBadge : null);
      sideItems[id] = item;
      side.append(item);
    }
    side.append(h('div', { class: 'side-sep' }),
      h('div', { class: 'side-foot' }, 'Larpcord · Made by bytez'),
      h('div', { class: 'side-foot' }, h('kbd', { text: HOTKEY_LABEL }), ' to toggle'));

    const close = h('div', { class: 'close', onclick: hide, title: 'Close' },
      h('div', { class: 'close-btn' }, svg(ICON_X)),
      h('div', { class: 'close-key', text: 'ESC' }));

    layer.append(
      h('div', { class: 'sidebar-region' }, side),
      h('div', { class: 'content-region' },
        h('div', { class: 'content-scroll' }, contentEl),
        h('div', { class: 'tools' }, close)));
  }

  async function select(id) {
    current = id;
    for (const [k, el] of Object.entries(sideItems)) el.classList.toggle('selected', k === id);
    clearInterval(timer);
    await rerender();
    const p = pages[id];
    if (p.poll) timer = setInterval(() => { if (open && current === id) rerender(true); }, p.poll);
  }

  async function rerender(isPoll) {
    const p = pages[current];
    const scroller = contentEl.parentElement;
    const keep = scroller.scrollTop;
    if (p.group === 'Larp' && !unlocked) {
      if (isPoll) return;
      contentEl.replaceChildren(h('h2', { text: p.label }));
      showLockModal();
      return;
    }
    try {
      const nodes = await p.render(isPoll);
      if (nodes === undefined) return; // page updated itself in place
      contentEl.replaceChildren(h('h2', { text: p.label }), ...[].concat(nodes).filter((n) => n != null));
    } catch (err) {
      contentEl.replaceChildren(h('h2', { text: p.label }),
        h('div', { class: 'notice' }, `Could not load this page: ${err.message}`));
    }
    if (isPoll) scroller.scrollTop = keep;
  }

  // Overview -----------------------------------------------------------------
  async function renderOverview(isPoll) {
    const i = await call('info');
    const kv = (rows) => h('div', { class: 'kv' }, rows.flatMap(([k, v]) =>
      [h('div', { class: 'k', text: k }), h('div', { class: 'v', text: v == null ? '—' : String(v) })]));
    if (isPoll && contentEl.querySelector('[data-stat]')) {
      contentEl.querySelector('[data-stat="uptime"]').textContent = duration(i.uptimeMs);
      contentEl.querySelector('[data-stat="mem"]').textContent = `${i.memoryMB} MB`;
      contentEl.querySelector('[data-stat="wc"]').textContent = i.windows;
      return undefined;
    }
    const stat = (id, n, l) => h('div', { class: 'stat' }, h('div', { class: 'n', 'data-stat': id, text: n }), h('div', { class: 'l', text: l }));
    return [
      h('div', { class: 'stats' },
        stat('uptime', duration(i.uptimeMs), 'Uptime'),
        stat('mem', `${i.memoryMB} MB`, 'Main process memory'),
        stat('wc', i.windows, 'Web contents')),
      h('div', { class: 'section' }, h('h3', { text: 'Client' }), h('div', { class: 'card' }, kv([
        ['Host version', i.appVersion],
        ['Release channel', i.releaseChannel],
        ['Web app', location.origin],
        ['Platform', i.platform]
      ]))),
      h('div', { class: 'section' }, h('h3', { text: 'Runtime' }), h('div', { class: 'card' }, kv([
        ['Electron', i.electron], ['Chromium', i.chrome], ['Node.js', i.node], ['V8', i.v8]
      ]))),
      h('div', { class: 'section' }, h('h3', { text: 'Paths' }), h('div', { class: 'card' }, kv([
        ['User data', i.userData], ['Module data', i.moduleDataPath]
      ])))
    ];
  }

  // Native modules -------------------------------------------------------------
  async function renderModules() {
    const list = await call('modules');
    const label = { decompiled: 'Decompiled', stub: 'JS stub', missing: 'Not loaded' };
    const rows = list.map((m) => {
      const r = state.native[m.name];
      const req = r ? h('span', null, `${r.requests}× `,
        h('span', { class: 'pill ' + (r.ok ? 'ok' : 'fail'), text: r.ok ? 'ok' : 'failed', title: r.lastError || '' })) : '—';
      return h('tr', null,
        h('td', { class: 'mono', text: m.name }),
        h('td', null, h('span', { class: 'pill ' + m.status, text: label[m.status] })),
        h('td', { text: m.bundled ? 'Yes (not run)' : 'No' }),
        h('td', null, req));
    });
    return [
      h('div', { class: 'desc', text: 'Native modules the web app can ask for, and what this build provides in their place. Prebuilt binaries in others/ are never executed.' }),
      h('div', { class: 'card' }, h('table', null,
        h('thead', null, h('tr', null, h('th', { text: 'Module' }), h('th', { text: 'Provided as' }),
          h('th', { text: 'Binary in repo' }), h('th', { text: 'Requests this session' }))),
        h('tbody', null, rows)))
    ];
  }

  // Badges -------------------------------------------------------------------
  // The selection is applied by admin/page-badges.js, which runs in the page itself and
  // rewrites your own profile responses. Nothing leaves this machine.
  let badgeCfg = null;
  let badgeStatus = { userId: null, patched: 0 };
  const OTHER_IDS = ['legacy_username', 'quest_completed', 'bot_commands', 'automod'];
  const pushBadgeCfg = () => window.dispatchEvent(new CustomEvent('explorer-badges-config', { detail: JSON.stringify(badgeCfg) }));

  window.addEventListener('explorer-badges-status', (e) => {
    try { badgeStatus = JSON.parse(e.detail); } catch (_) { return; }
    const el = contentEl.querySelector('[data-badge-status]');
    if (el && current === 'badges' && badgeCfg) el.replaceWith(badgeStatusCard());
  });

  function badgeStatusCard() {
    const id = badgeStatus.userId;
    return h('div', { class: 'card', 'data-badge-status': '' }, h('div', { class: 'kv' },
      h('div', { class: 'k', text: 'Your user ID' }),
      h('div', { class: 'v', text: id ? id + (badgeCfg.userId ? ' (manual)' : ' (detected)') : 'not detected yet' }),
      h('div', { class: 'k', text: 'Profile loads patched' }),
      h('div', { class: 'v', text: String(badgeStatus.patched || 0) + ' this session' }),
      h('div', { class: 'k', text: 'Live updates' }),
      h('div', { class: 'v', text: badgeStatus.liveError ? 'failed: ' + badgeStatus.liveError + ' (use Save & reload)' : String(badgeStatus.live || 0) + ' profiles refreshed without reload' })));
  }

  async function renderBadges() {
    if (!badgeCfg) badgeCfg = await call('getBadges');
    window.dispatchEvent(new CustomEvent('explorer-badges-ping'));
    const selected = new Set(badgeCfg.selected);
    const tiles = new Map();

    const preview = h('div', { class: 'badge-strip' });
    const paint = () => {
      for (const [id, el] of tiles) el.classList.toggle('on', selected.has(id));
      const chosen = BADGES.filter((b) => selected.has(b.id));
      preview.replaceChildren(...(chosen.length
        ? chosen.map((b) => h('img', { src: iconUrl(b.icon), alt: b.description, title: b.label || b.description }))
        : [h('span', { class: 'row-desc', style: 'margin:0', text: 'No badges selected' })]));
    };

    const toggle = (b) => {
      if (selected.has(b.id)) selected.delete(b.id);
      else {
        if (b.group) for (const o of BADGES) if (o.group === b.group) selected.delete(o.id);
        selected.add(b.id);
      }
      paint();
    };
    const tile = (b) => {
      const el = h('div', { class: 'badge-tile', title: b.description, onclick: () => toggle(b) },
        h('img', { src: iconUrl(b.icon), alt: '' }),
        h('span', { text: b.label || b.description }));
      tiles.set(b.id, el);
      return el;
    };
    const section = (title, hint, list) => h('div', { class: 'section' },
      h('h3', { text: title }),
      hint ? h('div', { class: 'row-desc', style: 'margin:-4px 0 10px', text: hint }) : null,
      h('div', { class: 'badge-grid' }, list.map(tile)));

    const save = async (reload) => {
      badgeCfg = await call('setBadges', { ...badgeCfg, selected: [...selected] });
      pushBadgeCfg();
      if (reload) return call('reload');
      showToast('Badges updated. Open profiles refresh right away.');
    };
    const selectAll = () => {
      selected.clear();
      const last = {};
      for (const b of BADGES) if (b.group) last[b.group] = b.id;
      for (const b of BADGES) if (!b.group || last[b.group] === b.id) selected.add(b.id);
      paint();
    };
    const clearAll = () => { selected.clear(); paint(); };

    const idInput = h('input', { type: 'text', class: 'setting-input', placeholder: 'auto-detect', value: badgeCfg.userId || '' });
    idInput.addEventListener('change', async () => {
      const v = idInput.value.trim();
      if (v && !/^\d{5,25}$/.test(v)) return showToast('A user ID is a long number');
      badgeCfg = await call('setBadges', { ...badgeCfg, userId: v });
      pushBadgeCfg();
    });

    const inGroup = (g) => BADGES.filter((b) => b.group === g);
    const nodes = [
      h('div', { class: 'desc', text: 'Add any Discord badge to your own profile. Only this window sees them: nothing is sent to Discord, and everyone else still sees your real badges.' }),
      badgeStatusCard(),
      h('div', { class: 'row' },
        h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: 'Show client-side badges' }),
          h('div', { class: 'row-desc', text: 'Turn off to see your real badges again without losing your selection.' })),
        switchEl(badgeCfg.enabled, async (v) => {
          badgeCfg = await call('setBadges', { ...badgeCfg, enabled: v });
          pushBadgeCfg();
          showToast(v ? 'Client-side badges on.' : 'Client-side badges off.');
        })),
      h('div', { class: 'row' },
        h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: 'Unlock everything in "Your badges"' }),
          h('div', { class: 'row-desc', text: 'Show every badge in the Your badges window as unlocked at its highest level, including ones that only exist there (Account Age, Streaming, Game Time…). Off: only the badges selected below.' })),
        switchEl(!!badgeCfg.collectionAll, async (v) => {
          badgeCfg = await call('setBadges', { ...badgeCfg, collectionAll: v });
          pushBadgeCfg();
          showToast('Saved. Reopen the Your badges window (or reload) to see it.');
        })),
      h('div', { class: 'row' },
        h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: 'User ID override' }),
          h('div', { class: 'row-desc', text: 'Leave empty to auto-detect the logged-in account.' })),
        idInput),
      h('div', { class: 'divider' }),
      h('h3', { text: 'Preview' }),
      h('div', { class: 'card' }, preview),
      h('div', { class: 'toolbar', style: 'margin-bottom:24px' },
        h('button', { class: 'secondary', onclick: selectAll }, 'Select all'),
        h('button', { class: 'secondary', onclick: clearAll }, 'Clear'),
        h('div', { style: 'flex:1' }),
        h('button', { class: 'secondary', onclick: () => save(false) }, 'Save'),
        h('button', { onclick: () => save(true) }, 'Save & reload')),
      section('Badges', 'HypeSquad house and Bug Hunter level: one of each.',
        BADGES.filter((b) => (!b.group || b.group === 'house' || b.group === 'bug') && !OTHER_IDS.includes(b.id))),
      section('Nitro', 'Pick one subscription badge.', inGroup('nitro')),
      section('Server Boost', 'Pick one boost level.', inGroup('boost')),
      section('Other', null, BADGES.filter((b) => OTHER_IDS.includes(b.id)))
    ];
    paint();
    return nodes;
  }

  // Larp -----------------------------------------------------------------------
  // Implemented in admin/page-larp.js (runs in the page). Settings live in the same file as
  // the badges (explorer-badges.json, "larp" block).
  let larpStatus = {};
  const LARP_PAGES = ['orbs', 'username', 'logger', 'voice'];
  window.addEventListener('explorer-larp-status', (e) => {
    try { larpStatus = JSON.parse(e.detail); } catch (_) { return; }
    const el = contentEl.querySelector('[data-larp-status]');
    if (el && LARP_PAGES.includes(current)) el.replaceWith(larpStatusCard(current));
  });
  async function larpCfg() {
    if (!badgeCfg) badgeCfg = await call('getBadges');
    window.dispatchEvent(new CustomEvent('explorer-larp-ping'));
    return badgeCfg.larp;
  }
  async function larpSave(section, patch, toast) {
    const larp = { ...badgeCfg.larp, [section]: { ...badgeCfg.larp[section], ...patch } };
    badgeCfg = await call('setBadges', { ...badgeCfg, larp });
    pushBadgeCfg();
    if (toast) showToast(toast);
  }
  const lrow = (title, desc, control) => h('div', { class: 'row' },
    h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: title }), desc ? h('div', { class: 'row-desc', text: desc }) : null),
    control);
  function larpStatusCard(page) {
    const s = larpStatus;
    const rows = {
      orbs: [['Balance responses changed', String(s.orbsPatched || 0)]],
      username: [['Real username', s.realUsername || 'not seen yet'], ['Live connection hooked', s.gateway ? 'yes' : 'not yet'], ['Places renamed', String(s.renamed || 0)]],
      logger: [['Live connection hooked', s.gateway ? 'yes' : 'not yet'], ['Deleted messages kept', String(s.deletedCaught || 0) + ' this session']],
      voice: [['Voice messages changed', String(s.voicePatched || 0) + ' this session']]
    }[page];
    return h('div', { class: 'card', 'data-larp-status': '' }, h('div', { class: 'kv' },
      rows.flatMap(([k, v]) => [h('div', { class: 'k', text: k }), h('div', { class: 'v', text: v })])));
  }

  async function renderOrbs() {
    const c = (await larpCfg()).orbs;
    const amount = h('input', { type: 'text', class: 'setting-input', value: String(c.amount), inputmode: 'numeric' });
    const commit = (v) => larpSave('orbs', { amount: Math.max(0, Math.floor(Number(String(v).replace(/[^\d]/g, '')) || 0)) },
      'Orbs balance saved. Reopen the Shop or reload to see it.');
    amount.addEventListener('change', () => commit(amount.value));
    amount.addEventListener('keydown', (e) => { if (e.key === 'Enter') amount.blur(); });
    const preset = (n) => h('button', { class: 'secondary', onclick: () => { amount.value = String(n); commit(n); } }, n.toLocaleString());
    return [
      h('div', { class: 'desc', text: 'Show any Orbs balance. Only your screen changes: Discord still has your real balance, so fake Orbs can\'t be spent.' }),
      larpStatusCard('orbs'),
      lrow('Fake Orbs balance', 'Replace your balance wherever Discord shows it.', switchEl(c.enabled, (v) => larpSave('orbs', { enabled: v }, v ? 'Fake Orbs on. Reload to refresh.' : 'Fake Orbs off. Reload to refresh.'))),
      lrow('Amount', null, amount),
      h('div', { class: 'toolbar', style: 'margin-top:12px' }, preset(1000), preset(100000), preset(9999999), h('div', { style: 'flex:1' }),
        h('button', { onclick: () => call('reload') }, 'Reload client'))
    ];
  }

  async function renderUsername() {
    const c = (await larpCfg()).username;
    const input = h('input', { type: 'text', class: 'setting-input', value: c.value, placeholder: 'new username', spellcheck: 'false' });
    input.addEventListener('change', () => larpSave('username', { value: input.value }, 'Username saved. Reload to apply everywhere.'));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    return [
      h('div', { class: 'desc', text: 'Change your username (the unique @handle, not the display name) on your screen only. No length or character limits. Discord and everyone else still see your real username.' }),
      larpStatusCard('username'),
      lrow('Fake username', 'Applied when Discord loads your account, so reload after changing it.', switchEl(c.enabled, (v) => larpSave('username', { enabled: v }, 'Saved. Reload to apply.'))),
      lrow('Username', null, input),
      h('div', { class: 'toolbar', style: 'margin-top:12px' }, h('div', { style: 'flex:1' }),
        h('button', { onclick: async () => { await larpSave('username', { value: input.value, enabled: true }); call('reload'); } }, 'Save & reload'))
    ];
  }

  async function renderLogger() {
    const c = (await larpCfg()).logger;
    return [
      h('div', { class: 'desc', text: 'Keep messages visible after someone deletes them, marked in red with "(deleted)". Works for messages your client received while it was open. Nothing is saved to disk: a reload clears them.' }),
      larpStatusCard('logger'),
      lrow('Show deleted messages', 'Takes effect immediately for new deletions.', switchEl(c.enabled, (v) => larpSave('logger', { enabled: v }, v ? 'Deleted messages will stay visible.' : 'Deleted messages will disappear normally.'))),
      lrow('Ignore my own deletions', 'Messages you delete yourself still disappear.', switchEl(c.ignoreSelf !== false, (v) => larpSave('logger', { ignoreSelf: v })))
    ];
  }

  async function renderVoice() {
    const c = (await larpCfg()).voice;
    const hours = h('input', { type: 'text', class: 'setting-input', value: String(c.hours || 100000), inputmode: 'decimal' });
    const secsLabel = h('div', { class: 'row-desc', style: 'margin-top:6px' });
    const paint = () => { const hv = Number(hours.value) || 0; secsLabel.textContent = '= ' + Math.round(hv * 3600).toLocaleString() + ' seconds shown on the player'; };
    paint();
    hours.addEventListener('input', paint);
    hours.addEventListener('change', () => larpSave('voice', { hours: Number(hours.value) || 0 }, 'Saved.'));
    return [
      h('div', { class: 'notice' }, h('span', { class: 'grow', text: 'Not client-side: this changes the length Discord stores for voice messages you send, so everyone in the chat sees it. It means sending tampered data from your account, which breaks Discord\'s Terms and could get your account flagged. Discord may also check the real length, in which case nothing changes. The audio itself is not changed.' })),
      larpStatusCard('voice'),
      lrow('Fake voice message length', 'Applies to voice messages you record and send while this is on.', switchEl(c.enabled, (v) => larpSave('voice', { enabled: v, hours: Number(hours.value) || 0 }, v ? 'On. Your next voice message will use the fake length.' : 'Off.'))),
      h('div', { class: 'row' }, h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: 'Length in hours' }), secsLabel), hours)
    ];
  }

  // API requests ----------------------------------------------------------------
  let apiFilter = '';
  let apiList = null;
  const expanded = new Set();
  function apiRows() {
    const f = apiFilter.toLowerCase();
    const items = state.api.filter((e) => !f || e.path.toLowerCase().includes(f) || e.method.toLowerCase() === f);
    if (!items.length) return [h('div', { class: 'empty', text: state.api.length ? 'No requests match the filter.' : 'Waiting for API requests…' })];
    return items.slice().reverse().map((e) => {
      const key = e.t + e.path;
      const hasBadge = !!(e.body || e.badgeData);
      const row = h('div', { class: 'log-row api' + (e.status >= 400 ? ' error' : ''), style: 'cursor:pointer',
        onclick: () => { expanded.has(key) ? expanded.delete(key) : expanded.add(key); apiList.replaceChildren(...apiRows()); } },
        h('span', { class: 't', text: time(e.t) }),
        h('span', { class: 'src', text: e.method }),
        h('span', { class: 'd', text: String(e.status) }),
        h('span', { class: 'c' }, e.path, hasBadge ? h('span', { class: 'pill stub', style: 'margin-left:8px', text: 'badges' }) : null));
      if (!expanded.has(key)) return row;
      const detail = e.body ? e.body : JSON.stringify(e.badgeData ? { badgeData: e.badgeData, shape: e.shape } : e.shape, null, 2);
      return h('div', null, row, h('pre', { class: 'api-detail', text: detail || '(no JSON body)' }));
    });
  }
  function renderApi() {
    apiList = h('div', { class: 'log' }, apiRows());
    return [
      h('div', { class: 'desc', text: 'Discord API calls made by this window (newest first). Click a row for the response structure. Values are only kept for badge-related data. Also saved to explorer-api-log.json in the data folder.' }),
      h('div', { class: 'toolbar' },
        h('input', { type: 'text', placeholder: 'Filter by path (e.g. badge, profile) or method', value: apiFilter,
          oninput: (e) => { apiFilter = e.target.value; apiList.replaceChildren(...apiRows()); } }),
        h('button', { class: 'secondary', onclick: () => { state.api.length = 0; expanded.clear(); apiList.replaceChildren(...apiRows()); } }, 'Clear')),
      apiList
    ];
  }
  let apiPending = false;
  state.listeners.add((kind) => {
    if (kind !== 'api' || !open || current !== 'api' || !apiList || apiPending) return;
    apiPending = true;
    requestAnimationFrame(() => { apiPending = false; if (apiList) apiList.replaceChildren(...apiRows()); });
  });

  // IPC monitor ----------------------------------------------------------------
  let ipcFilter = '';
  let hidePolling = true;
  // Channels Discord polls every second or so; hidden by default to keep the list readable.
  const POLLING = /_(GET_CPU_USAGE|GET_MEMORY_INFO|GET_SYSTEM_IDLE_TIME)$/;
  const DIR = { send: '→', sync: '⇥', invoke: '⇄', in: '←' };
  const DIR_TITLE = { send: 'send', sync: 'sendSync', invoke: 'invoke', in: 'received' };
  let ipcList = null;

  function ipcRows() {
    const f = ipcFilter.toLowerCase();
    const items = state.ipc.filter((e) => !(hidePolling && POLLING.test(e.channel))).filter((e) => !f || e.channel.toLowerCase().includes(f) || e.args.toLowerCase().includes(f));
    if (!items.length) return [h('div', { class: 'empty', text: state.ipc.length ? 'No messages match the filter.' : 'Waiting for IPC traffic…' })];
    return items.slice().reverse().map((e) => h('div', { class: 'log-row' },
      h('span', { class: 't', text: time(e.t) }),
      h('span', { class: 'd', text: DIR[e.dir], title: DIR_TITLE[e.dir] }),
      h('span', { class: 'c', text: e.channel }),
      h('span', { class: 'a', text: e.args })));
  }

  function renderIpc() {
    ipcList = h('div', { class: 'log' }, ipcRows());
    return [
      h('div', { class: 'desc', text: 'Live messages between Discord\'s renderer code and the main process (newest first).' }),
      h('div', { class: 'toolbar' },
        h('input', { type: 'text', placeholder: 'Filter by channel or payload', value: ipcFilter,
          oninput: (e) => { ipcFilter = e.target.value; ipcList.replaceChildren(...ipcRows()); } }),
        h('span', { class: 'label', text: 'Hide polling' }),
        switchEl(hidePolling, (v) => { hidePolling = v; ipcList.replaceChildren(...ipcRows()); }),
        h('span', { class: 'label', text: 'Pause' }),
        switchEl(state.ipcPaused, (v) => { state.ipcPaused = v; }),
        h('button', { class: 'secondary', onclick: () => { state.ipc.length = 0; ipcList.replaceChildren(...ipcRows()); } }, 'Clear')),
      ipcList
    ];
  }

  let ipcPending = false;
  state.listeners.add((kind) => {
    if (kind !== 'ipc' || !open || current !== 'ipc' || !ipcList || ipcPending) return;
    ipcPending = true;
    requestAnimationFrame(() => { ipcPending = false; if (ipcList) ipcList.replaceChildren(...ipcRows()); });
  });

  // Console --------------------------------------------------------------------
  let consoleFilter = 'all';
  async function renderConsole() {
    const logs = await call('logs');
    consoleErrorsSeen = logs.filter((l) => l.level === 'error').length;
    updateBadge(0);
    const shown = logs.filter((l) =>
      consoleFilter === 'all' ? true :
      consoleFilter === 'main' ? l.source === 'main' :
      l.level === consoleFilter);
    const chip = (id, label) => h('div', { class: 'chip' + (consoleFilter === id ? ' on' : ''),
      onclick: () => { consoleFilter = id; rerender(); } }, label);
    return [
      h('div', { class: 'desc', text: 'Main-process output plus warnings and errors from the Discord window.' }),
      h('div', { class: 'toolbar' },
        h('div', { class: 'chips' }, chip('all', 'All'), chip('error', 'Errors'), chip('warn', 'Warnings'), chip('main', 'Main process')),
        h('div', { style: 'flex:1' }),
        h('button', { class: 'secondary', onclick: async () => { await call('clearLogs'); rerender(); } }, 'Clear')),
      h('div', { class: 'log' }, shown.length ? shown.slice().reverse().map((l) =>
        h('div', { class: `log-row console ${l.level}` },
          h('span', { class: 't', text: time(l.t) }),
          h('span', { class: 'src', text: l.source }),
          h('span', { class: 'a' }, l.count > 1 ? h('span', { class: 'pill missing', style: 'margin-right:8px', text: `×${l.count}` }) : null, l.text))) : h('div', { class: 'empty', text: 'Nothing logged yet.' }))
    ];
  }

  function updateBadge(n) {
    consoleBadge.textContent = n > 99 ? '99+' : String(n);
    consoleBadge.style.display = n > 0 ? '' : 'none';
  }
  setInterval(async () => {
    if (open && current === 'console') return;
    try {
      const logs = await call('logs');
      updateBadge(Math.max(0, logs.filter((l) => l.level === 'error').length - consoleErrorsSeen));
    } catch (_) { /* backend not ready yet */ }
  }, 5000);

  // App settings ---------------------------------------------------------------
  let restartNeeded = false;
  async function renderSettings() {
    const s = await call('getSettings');
    if (!s) return h('div', { class: 'notice', text: 'Settings are not available yet.' });
    const save = async (key, value, label) => {
      try {
        await call('setSetting', key, value);
        restartNeeded = true;
        showToast(value === undefined ? `Removed ${key}` : `Saved ${label || key}`);
        rerender();
      } catch (err) { showToast(`Could not save: ${err.message}`); }
    };
    const parse = (text) => { try { return JSON.parse(text); } catch (_) { return text; } };

    const rows = Object.keys(s.values).sort().map((key) => {
      const val = s.values[key];
      const type = Array.isArray(val) ? 'array' : val === null ? 'null' : typeof val;
      let control;
      if (type === 'boolean') {
        control = switchEl(val, (v) => save(key, v));
      } else if (type === 'object' || type === 'array') {
        const ta = h('textarea', { spellcheck: 'false' });
        ta.value = JSON.stringify(val, null, 2);
        ta.addEventListener('change', () => {
          try { save(key, JSON.parse(ta.value)); } catch (e) { showToast('Invalid JSON'); }
        });
        control = h('div', { class: 'setting-input' }, ta);
      } else {
        const inp = h('input', { type: 'text', class: 'setting-input', value: val == null ? '' : String(val) });
        const commit = () => {
          const next = type === 'number' ? Number(inp.value) : inp.value;
          if (next !== val) save(key, type === 'number' && Number.isNaN(next) ? inp.value : next);
        };
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
        inp.addEventListener('change', commit);
        control = inp;
      }
      return h('div', { class: 'row' },
        h('div', { class: 'row-main' },
          h('div', { class: 'setting-key', text: key }),
          h('div', { class: 'setting-type', text: type })),
        control,
        h('button', { class: 'link', title: `Remove ${key}`, onclick: () => save(key, undefined) }, svg(ICON_X, 16)));
    });

    const newKey = h('input', { type: 'text', placeholder: 'KEY (e.g. MINIMIZE_TO_TRAY)' });
    const newVal = h('input', { type: 'text', placeholder: 'value (JSON or text)' });
    const add = () => {
      const k = newKey.value.trim();
      if (!k) return showToast('Enter a key first');
      save(k, parse(newVal.value.trim()));
    };
    newVal.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });

    return [
      h('div', { class: 'desc', text: `Desktop host settings stored in ${s.path}. These are local to this machine.` }),
      restartNeeded ? h('div', { class: 'notice' },
        h('span', { class: 'grow', text: 'Most host settings are read at startup. Restart to apply your changes.' }),
        h('button', { onclick: () => call('relaunch') }, 'Restart now')) : null,
      h('div', { class: 'section' }, h('h3', { text: `Stored settings (${rows.length})` }),
        rows.length ? h('div', null, rows) : h('div', { class: 'empty', text: 'No settings stored yet.' })),
      h('div', { class: 'section' }, h('h3', { text: 'Add setting' }),
        h('div', { class: 'add-row' }, newKey, newVal, h('button', { onclick: add }, 'Add')))
    ];
  }

  // Tools ----------------------------------------------------------------------
  let zoom = 1;
  async function renderTools() {
    const perf = await call('getPerf');
    const gpu = await call('gpuInfo');
    const perfSwitch = (key, msg) => switchEl(!!perf[key], async (v) => { await call('setPerf', key, v); showToast(msg || 'Saved. Restart to apply.'); });
    const row = (title, desc, control) => h('div', { class: 'row' },
      h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: title }), h('div', { class: 'row-desc', text: desc })),
      control);
    const btn = (label, fn, cls) => h('button', { class: cls, onclick: fn }, label);
    const zoomLabel = h('span', { class: 'row-desc', style: 'margin:0;width:44px;text-align:right', text: `${Math.round(zoom * 100)}%` });
    const slider = h('input', { type: 'range', min: '50', max: '200', step: '10', value: String(Math.round(zoom * 100)) });
    slider.addEventListener('input', async () => {
      zoom = await call('setZoom', Number(slider.value) / 100);
      zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    });
    // Discord's own Appearance/Accessibility values (stored by Discord in this window, like
    // in the real app). Defaults match the real client's settings you use.
    const sel = (opts, val) => { const e = h('select', { class: 'setting-input' }, opts.map((o) => h('option', { value: String(o), text: String(o) }))); e.value = String(val); return e; };
    const zoomSel = sel([50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200], 125);
    const fontSel = sel([12, 14, 15, 16, 18, 20, 24], 18);
    const spaceSel = sel([0, 4, 8, 16, 24], 16);
    const applyLook = () => {
      const onResult = (e) => {
        window.removeEventListener('explorer-appearance-result', onResult);
        let r = {}; try { r = JSON.parse(e.detail); } catch (_) { /* ignore */ }
        showToast(r.ok ? 'Applied. Discord saves it like its own settings.' : 'Could not apply (' + (r.error || 'Discord not loaded yet') + ')');
      };
      window.addEventListener('explorer-appearance-result', onResult);
      window.dispatchEvent(new CustomEvent('explorer-appearance', { detail: JSON.stringify({ zoom: zoomSel.value, fontSize: fontSel.value, spacing: spaceSel.value }) }));
    };
    return [
      h('div', { class: 'section' }, h('h3', { text: 'Size (match your Discord)' }),
        h('div', { class: 'row-desc', style: 'margin:-4px 0 10px', text: 'Sets Discord\'s own Zoom level, Text size in chat and Space between message groups. UI density is an account setting and already syncs from your real client.' }),
        row('Zoom level', 'Percent, like Settings > Appearance.', zoomSel),
        row('Text size in chat', 'Pixels.', fontSel),
        row('Space between message groups', 'Pixels.', spaceSel),
        row('Apply', 'Takes effect immediately.', btn('Apply', applyLook))),
      h('div', { class: 'section' }, h('h3', { text: 'Performance' }),
        h('div', { class: 'row-desc', style: 'margin:-4px 0 10px', text: 'GPU right now: rasterization ' + (gpu.rasterization || '?') + ', compositing ' + (gpu.gpu_compositing || '?') + '. Changes apply after a restart.' }),
        row('GPU acceleration', 'Draw the app on the graphics card (GPU rasterization, zero-copy, ignore the GPU blocklist). Turn off if you see glitches.', perfSwitch('gpu')),
        row('Uncap FPS', 'Render above your monitor refresh rate (no vsync). Smoother on high-refresh screens but uses more CPU/GPU and can tear.', perfSwitch('uncapFps')),
        row('No background throttling', 'Keep the app at full speed when it is behind other windows.', perfSwitch('noThrottle')),
        row('Restart now', 'Apply the switches above.', btn('Restart', () => call('relaunch')))),
      h('div', { class: 'section' }, h('h3', { text: 'Window' }),
        row('Developer tools', 'Open Chromium DevTools for the Discord window in a separate window.', btn('Open', () => call('openDevTools'))),
        row('Always on top', 'Keep the Discord window above other windows.', switchEl(false, async () => {
          const on = await call('toggleAlwaysOnTop');
          showToast(on ? 'Always on top enabled' : 'Always on top disabled');
        })),
        row('Zoom', 'Scale the whole client.', h('div', { style: 'display:flex;align-items:center;gap:8px' }, slider, zoomLabel))),
      h('div', { class: 'section' }, h('h3', { text: 'App' }),
        row('Reload client', 'Reload the web app, bypassing the HTTP cache.', btn('Reload', () => call('reload'), 'secondary')),
        row('Restart', 'Quit and start the whole app again, including the splash screen.', btn('Restart', () => call('relaunch'), 'secondary')),
        row('Open data folder', 'Settings, logs and caches for this explorer build.', btn('Open', () => call('openDataFolder'), 'secondary')),
        row('Clear cache', 'Clear the HTTP and code caches. You stay logged in.', btn('Clear', async () => {
          await call('clearCache'); showToast('Cache cleared');
        }, 'danger')))
    ];
  }

  // ---- password lock (Larp pages only) -----------------------------------------
  // Asked once per window load (a reload asks again). Everything else stays open.
  let unlocked = false;
  let lockModal = null;
  function closeLockModal() { if (lockModal) { lockModal.remove(); lockModal = null; } }
  function showLockModal() {
    if (lockModal) { lockModal.querySelector('input').focus(); return; }
    const input = h('input', { type: 'password', class: 'lm-input', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Password' });
    const eye = h('button', { class: 'lm-eye', type: 'button', title: 'Show password' });
    eye.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24"><path fill="currentColor" d="M12 5C5.6 5 2 12 2 12s3.6 7 10 7 10-7 10-7-3.6-7-10-7Zm0 11.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Zm0-2.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg>';
    eye.addEventListener('click', () => { input.type = input.type === 'password' ? 'text' : 'password'; input.focus(); });
    const err = h('div', { class: 'lm-error' });
    const label = h('label', { class: 'lm-label' }, 'Password', h('span', { class: 'lm-req', text: ' *' }));
    const field = h('div', { class: 'lm-field' }, input, eye);
    const card = h('div', { class: 'lm-card', role: 'dialog', 'aria-modal': 'true' });
    const back = () => { closeLockModal(); svClose(); };
    const submit = () => {
      if (checkPassword(input.value)) { unlocked = true; closeLockModal(); rerender(); return; }
      err.textContent = 'Password is incorrect.';
      card.classList.add('bad');
      input.select();
      card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
      else if (e.key === 'Escape') back();
    });
    const close = h('button', { class: 'lm-close', type: 'button', title: 'Close', onclick: back });
    close.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="M17.3 18.7a1 1 0 0 0 1.4-1.4L13.42 12l5.3-5.3a1 1 0 0 0-1.42-1.4L12 10.58l-5.3-5.3a1 1 0 0 0-1.4 1.42L10.58 12l-5.3 5.3a1 1 0 1 0 1.42 1.4L12 13.42l5.3 5.3Z"/></svg>';
    card.append(close,
      h('div', { class: 'lm-title', text: 'Unlock Larpcord' }),
      h('div', { class: 'lm-sub', text: 'Enter your Larpcord password to open the Larp settings on this device.' }),
      label, field, err,
      h('div', { class: 'lm-footer' },
        h('button', { class: 'lm-back', type: 'button', onclick: back }, 'Back'),
        h('button', { class: 'lm-continue', type: 'button', onclick: submit }, 'Continue')));
    lockModal = h('div', { class: 'lm' }, card);
    lockModal.addEventListener('mousedown', (e) => { if (e.target === lockModal) back(); });
    root.append(lockModal);
    setTimeout(() => input.focus(), 30);
  }
  function openAt(page) {
    if (page && pages[page]) current = page;
    if (open) select(current); else show();
  }

  // ---- Larpcord inside Discord's User Settings -----------------------------------
  // Sidebar: Discord's entries are <li data-settings-sidebar-item="<key>"> (a header row;
  // the selected category also shows its pages). Larpcord is a copy of a collapsed entry
  // plus its own page list styled like Discord's. Content: the Larp pages render over
  // Discord's settings content area, so they look like a normal settings page.
  const SETTINGS_PAGES = ['badges', 'orbs', 'username', 'logger', 'voice'];
  const ATTR = 'data-settings-sidebar-item';
  let dumped = false;
  function shapeOf(el, depth) {
    // Structure only (tags, roles, attribute names), for diagnosing markup changes.
    if (!el || depth < 0) return '';
    const attrs = [...el.attributes].filter((a) => /^(role|aria-|data-)/.test(a.name)).map((a) => a.name + (a.name === ATTR ? '=' + a.value : '')).join(',');
    return '<' + el.tagName.toLowerCase() + (attrs ? ' ' + attrs : '') + '>' + [...el.children].slice(0, 6).map((c) => shapeOf(c, depth - 1)).join('');
  }
  const LIGHT_CSS = `
    .larpcord-sub { display: none; margin: 2px 0 6px 24px; border-left: 1px solid var(--border-subtle, rgba(255,255,255,.12)); list-style: none; padding: 0; }
    [${ATTR}="larpcord"].larpcord-active .larpcord-sub { display: block; }
    .larpcord-sub-item { position: relative; padding: 13px 8px 13px 24px; font-size: 16px; font-weight: 500; line-height: 24px;
      color: var(--text-muted, #949ba4); cursor: pointer; user-select: none; }
    .larpcord-sub-item:hover { color: var(--interactive-hover, #dbdee1); }
    .larpcord-sub-item.selected { color: var(--interactive-active, #fff); }
    .larpcord-sub-item.selected::before { content: ""; position: absolute; left: -1px; top: 12px; bottom: 12px; width: 2px; border-radius: 1px; background: var(--interactive-active, #fff); }
    .larpcord-dimmed-list { display: none !important; }
    [${ATTR}="larpcord"].larpcord-native .larpcord-sub { display: none !important; }
  `;
  function ensureLightCss() {
    if (document.getElementById('larpcord-light-css')) return;
    const st = document.createElement('style');
    st.id = 'larpcord-light-css';
    st.textContent = LIGHT_CSS;
    document.head.append(st);
  }
  const topsOf = () => [...document.querySelectorAll('[' + ATTR + ']')]
    .filter((el) => !el.parentElement || !el.parentElement.closest('[' + ATTR + ']'));
  // The selected (expanded) Discord category: the one showing more than its header row.
  const selectedTop = (tops) => tops.filter((el) => el.getAttribute(ATTR) !== 'larpcord' && el.children.length > 1)[0] ||
    tops.filter((el) => el.getAttribute(ATTR) !== 'larpcord').sort((a, b) => b.offsetHeight - a.offsetHeight)[0];
  function relabel(root, text) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const texts = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.trim()) texts.push(n);
    texts.forEach((n, i) => { n.nodeValue = i === 0 ? text : ''; });
  }
  // Copy classNames from one tree onto a same-shaped tree (to borrow "selected" styling).
  function copyClasses(from, to, saved) {
    if (!from || !to) return;
    if (saved) saved.push([to, to.getAttribute('class')]);
    if (from.getAttribute('class') != null) to.setAttribute('class', from.getAttribute('class')); else to.removeAttribute('class');
    const a = from.children, b = to.children;
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i].tagName === b[i].tagName) copyClasses(a[i], b[i], saved);
  }

  let ourItem = null, ourHeader = null, plainHeaderTpl = null, subItems = {};
  function injectSettingsItem() {
    if (ourItem && ourItem.isConnected) return;
    if (ourItem && svActive) svClose();
    ourItem = null;
    const tops = topsOf();
    if (!tops.length) return;
    const sel = selectedTop(tops);
    const model = tops.find((el) => el !== sel && el.children.length <= 1) || tops.find((el) => el !== sel) || tops[0];
    if (!dumped) {
      dumped = true;
      console.warn('[larpcord] settings sidebar model: ' + shapeOf(model, 6).slice(0, 800) + ' | selected: ' + (sel ? shapeOf(sel, 4).slice(0, 700) : 'none'));
    }
    ensureLightCss();
    const item = model.cloneNode(true);
    item.setAttribute(ATTR, 'larpcord');
    item.removeAttribute('id');
    for (const x of item.querySelectorAll('[id]')) x.removeAttribute('id');
    for (const x of [item, ...item.querySelectorAll('[aria-selected],[aria-current]')]) { x.removeAttribute('aria-current'); if (x.hasAttribute('aria-selected')) x.setAttribute('aria-selected', 'false'); }
    // keep only the header row
    while (item.children.length > 1) item.lastElementChild.remove();
    relabel(item, 'Larpcord');
    const icon = item.querySelector('svg');
    if (icon) { icon.setAttribute('viewBox', '0 0 24 24'); icon.innerHTML = ICON_LARP; }
    ourHeader = item.firstElementChild;
    plainHeaderTpl = ourHeader ? ourHeader.cloneNode(true) : null;
    const sub = document.createElement('ul');
    sub.className = 'larpcord-sub';
    subItems = {};
    for (const id of SETTINGS_PAGES) {
      const li = document.createElement('li');
      li.className = 'larpcord-sub-item';
      li.setAttribute('role', 'button');
      li.tabIndex = 0;
      li.setAttribute('data-larpcord-page', id);
      li.textContent = pages[id].label;
      subItems[id] = li;
      sub.append(li);
    }
    item.append(sub);
    const go = (e) => {
      e.preventDefault(); e.stopPropagation();
      const p = e.target && e.target.closest && e.target.closest('[data-larpcord-page]');
      svOpen(p ? p.getAttribute('data-larpcord-page') : (svActive ? current : 'badges'));
    };
    item.addEventListener('click', go, true);
    item.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); }, true);
    model.parentElement.insertBefore(item, tops[0].parentElement === model.parentElement ? tops[0] : model);
    ourItem = item;
  }
  setInterval(() => {
    try { injectSettingsItem(); } catch (e) { if (!dumped) { dumped = true; console.warn('[larpcord] settings entry failed: ' + (e && e.message)); } }
    if (svActive) svPosition();
  }, 300);

  // Settings content area: the big region next to the sidebar.
  function contentRegion() {
    if (!ourItem) return null;
    const side = ourItem.getBoundingClientRect();
    let best = null;
    for (let a = ourItem.parentElement; a && a !== document.body; a = a.parentElement) {
      const ar = a.getBoundingClientRect();
      for (const sib of a.parentElement ? a.parentElement.children : []) {
        if (sib === a) continue;
        const r = sib.getBoundingClientRect();
        if (r.left >= ar.right - 4 && r.width > 300 && r.height > 200 && r.left >= side.right - 4) {
          if (!best || r.width * r.height > best.r.width * best.r.height) best = { el: sib, r };
        }
      }
      if (best) break;
    }
    return best;
  }
  function bgOf(el) {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    return 'var(--xp-bg-1)';
  }
  const sv = h('div', { class: 'sv' });
  root.append(sv);
  let lastRect = '';
  function svPosition() {
    if (!ourItem || !ourItem.isConnected) { svClose(); return; }
    const reg = contentRegion();
    let r;
    if (reg) r = reg.r;
    else {
      const side = ourItem.getBoundingClientRect();
      r = { left: side.right + 16, top: 0, width: window.innerWidth - side.right - 16, height: window.innerHeight };
    }
    const key = [r.left, r.top, r.width, r.height].map(Math.round).join(',');
    if (key !== lastRect) {
      lastRect = key;
      Object.assign(sv.style, { left: Math.round(r.left) + 'px', top: Math.round(r.top) + 'px', width: Math.round(r.width) + 'px', height: Math.round(r.height) + 'px', background: bgOf(reg ? reg.el : ourItem) });
    }
  }
  // Discord's expanded category = header row + a page list whose pages are
  // [data-list-item-id] elements (each in a wrapper), the current one with aria-current.
  // Copy that list (Discord's own elements and styling) and put Larpcord's pages in it.
  let nativeSource = null; // Discord's category we copy the page list from
  function rowOf(item, stop) {
    let r = item;
    while (r.parentElement && r.parentElement !== stop && r.parentElement.children.length === 1) r = r.parentElement;
    return r;
  }
  function buildNativeSub(srcLi, selectedId) {
    const wrap = srcLi && srcLi.children[1];
    if (!wrap) return null;
    const sub = wrap.cloneNode(true);
    sub.classList.remove('larpcord-dimmed-list');
    sub.removeAttribute('id');
    for (const x of sub.querySelectorAll('[id]')) x.removeAttribute('id');
    const items = [...sub.querySelectorAll('[data-list-item-id]')];
    if (!items.length) return null;
    const rows = items.map((it) => rowOf(it, sub));
    const container = rows[0].parentElement;
    if (!rows.every((r) => r.parentElement === container)) return null;
    const curIdx = items.findIndex((it) => it.hasAttribute('aria-current') || it.querySelector('[aria-current]'));
    const plainIdx = items.findIndex((it, i) => i !== curIdx);
    const tplSel = rows[curIdx >= 0 ? curIdx : 0].cloneNode(true);
    const tplPlain = rows[plainIdx >= 0 ? plainIdx : 0].cloneNode(true);
    const oldSelTop = curIdx >= 0 ? rows[curIdx].offsetTop : null;
    const firstBefore = rows[0].previousSibling;
    rows.forEach((r) => r.remove());
    let selRow = null;
    for (const id of SETTINGS_PAGES) {
      const row = (id === selectedId ? tplSel : tplPlain).cloneNode(true);
      relabel(row, pages[id].label);
      row.setAttribute('data-larpcord-page', id);
      const it = row.matches('[data-list-item-id]') ? row : row.querySelector('[data-list-item-id]');
      if (it) it.setAttribute('data-list-item-id', 'larpcord-' + id);
      container.insertBefore(row, firstBefore && firstBefore.parentNode === container ? firstBefore.nextSibling : null);
      if (id === selectedId) selRow = row;
    }
    // Keep insertion order (insertBefore above reverses it when anchored).
    const ordered = SETTINGS_PAGES.map((id) => container.querySelector(':scope > [data-larpcord-page="' + id + '"]'));
    for (const r of ordered) container.append(r);
    return { sub, selRow, oldSelTop };
  }
  // Discord moves a white bar (aria-hidden) to the current page; place ours on our page.
  function placeIndicator(sub, selRow, oldTop) {
    if (!selRow || oldTop == null) return;
    const delta = selRow.offsetTop - oldTop;
    if (!delta) return;
    for (const el of sub.querySelectorAll('[aria-hidden="true"]')) {
      const st = el.getAttribute('style') || '';
      const m = /translateY\((-?[\d.]+)px\)/.exec(st) || /translate\((?:-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(st);
      if (m) { el.style.transform = 'translateY(' + (parseFloat(m[1]) + delta) + 'px)'; continue; }
      const t = /(?:^|;)\s*top:\s*(-?[\d.]+)px/.exec(st);
      if (t) el.style.top = (parseFloat(t[1]) + delta) + 'px';
    }
  }
  let nativeSub = null;
  function renderNativeSub(id) {
    if (nativeSub) { nativeSub.remove(); nativeSub = null; }
    if (!nativeSource || !nativeSource.isConnected) return false;
    let built = null;
    try { built = buildNativeSub(nativeSource, id); } catch (_) { built = null; }
    if (!built) { ourItem.classList.remove('larpcord-native'); return false; }
    nativeSub = built.sub;
    ourItem.append(nativeSub);
    ourItem.classList.add('larpcord-native');
    try { placeIndicator(nativeSub, built.selRow, built.oldSelTop); } catch (_) { /* bar stays */ }
    return true;
  }
  let restoreList = [];
  function svOpen(id) {
    if (!SETTINGS_PAGES.includes(id)) id = 'badges';
    if (open) hide();
    const contentScroll = contentEl.parentElement;
    if (!svActive) {
      svActive = true;
      sv.append(contentScroll);
      sv.classList.add('open');
      ourItem.classList.add('larpcord-active');
      // Borrow the selected category's look for our header, and show Discord's selected
      // category as unselected (collapsed) while ours is open.
      const tops = topsOf();
      const sel = selectedTop(tops);
      restoreList = [];
      nativeSource = sel && sel.children.length > 1 ? sel : null;
      if (sel && sel.firstElementChild && ourHeader) {
        copyClasses(sel.firstElementChild, ourHeader, restoreList);
        if (plainHeaderTpl) copyClasses(plainHeaderTpl, sel.firstElementChild, restoreList);
        for (const c of [...sel.children].slice(1)) { c.classList.add('larpcord-dimmed-list'); restoreList.push([c, null, 'dim']); }
      }
      placeHost();
    }
    lastRect = '';
    svPosition();
    current = id;
    for (const [k, el] of Object.entries(subItems)) el.classList.toggle('selected', k === id);
    renderNativeSub(id);
    contentScroll.scrollTop = 0;
    rerender();
  }
  function svClose() {
    if (!svActive) return;
    svActive = false;
    sv.classList.remove('open');
    for (const [el, cls, kind] of restoreList.reverse()) {
      if (kind === 'dim') el.classList.remove('larpcord-dimmed-list');
      else if (cls == null) el.removeAttribute('class'); else el.setAttribute('class', cls);
    }
    restoreList = [];
    closeLockModal();
    if (nativeSub) { nativeSub.remove(); nativeSub = null; }
    nativeSource = null;
    if (ourItem) ourItem.classList.remove('larpcord-active', 'larpcord-native');
    for (const el of Object.values(subItems)) el.classList.remove('selected');
    layer.querySelector('.content-region').prepend(contentEl.parentElement);
    current = 'overview';
    placeHost();
  }
  // Clicking any other settings entry (or closing settings) leaves the Larp page.
  document.addEventListener('click', (e) => {
    if (!svActive) return;
    const hit = e.target && e.target.closest && e.target.closest('[' + ATTR + ']');
    if (hit && hit.getAttribute(ATTR) !== 'larpcord') svClose();
  }, true);
  function openAt(page) {
    if (page && pages[page] && pages[page].group === 'Larp') return svOpen(page);
    if (page && pages[page]) current = page;
    if (open) select(current); else show();
  }

  // ---- living inside Discord's dialogs -----------------------------------------
  // Discord's settings window keeps focus inside itself (clicks into our inputs were
  // undone). While the panel is open, put it inside the top open dialog so that focus
  // lock counts it as part of the dialog. Falls back to <html> if that dialog would clip
  // the full-screen panel, and comes back when the dialog closes.
  function topDialog() {
    const ds = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].filter((d) => d.isConnected && d.getClientRects().length);
    return ds[ds.length - 1] || null;
  }
  const clippingDialogs = new WeakSet();
  function placeHost() {
    if (!open && !svActive) {
      if (host.parentElement !== document.documentElement) document.documentElement.append(host);
      return;
    }
    const d = topDialog();
    if (d && host.parentElement !== d && !clippingDialogs.has(d)) {
      d.append(host);
      const r = layer.getBoundingClientRect();
      if (r.width < window.innerWidth - 2 || r.height < window.innerHeight - 2) {
        clippingDialogs.add(d); // don't try this dialog again (moving would steal focus)
        document.documentElement.append(host);
      }
    } else if (!d && host.parentElement !== document.documentElement) {
      document.documentElement.append(host);
    }
    if (!host.isConnected) document.documentElement.append(host);
  }
  setInterval(() => { if (open || svActive || !host.isConnected || host.parentElement !== document.documentElement) placeHost(); }, 500);

  // ---- open / close ---------------------------------------------------------
  function show() {
    if (open) return;
    if (svActive) svClose();
    if (pages[current] && pages[current].group === 'Larp') current = 'overview';
    open = true;
    placeHost();
    layer.classList.add('open');
    select(current);
  }
  function hide() {
    if (!open) return;
    open = false;
    layer.classList.remove('open');
    clearInterval(timer);
    placeHost();
  }

  window.addEventListener('keydown', (e) => {
    const isHotkey = e.ctrlKey === HOTKEY.ctrl && e.shiftKey === HOTKEY.shift && !e.altKey &&
      e.key.toLowerCase() === HOTKEY.key;
    if (isHotkey) {
      e.preventDefault(); e.stopPropagation();
      open ? hide() : openAt();
    } else if (open && e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      hide();
    } else if (open && !e.composedPath().includes(host)) {
      // Keep Discord's global shortcuts from firing underneath the panel.
      e.stopPropagation();
    }
  }, true);
  // Keys typed inside the panel reach its inputs, then stop before Discord sees them
  // (otherwise Discord moves focus to the chat box as you type).
  // Discord handles paste/copy/cut globally (e.g. pasting into the chat box); keep ours.
  for (const type of ['focusin', 'focusout', 'paste', 'copy', 'cut', 'beforeinput', 'input', 'mousedown', 'pointerdown', 'contextmenu']) {
    host.addEventListener(type, (e) => e.stopPropagation());
  }
  for (const type of ['keydown', 'keyup', 'keypress']) {
    host.addEventListener(type, (e) => e.stopPropagation());
  }

  buildShell();
  setTimeout(() => showToast(['Admin panel: press ', h('kbd', { text: HOTKEY_LABEL })], 5000), 4000);
}

module.exports = { install, recordIpc, recordNative, wrapIpcRenderer, state };
