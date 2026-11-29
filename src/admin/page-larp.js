'use strict';
// "Larp" features. Like page-badges.js, larpHook is serialised and run in the page's main
// world before Discord starts; it plugs into the request/response patchers set up there.
//
//   Orbs             your Orbs balance, on your screen only (can't be spent)
//   Username         your username, on your screen only
//   Deleted messages messages others delete stay visible, marked "(deleted)";
//                    kept in memory only, gone after a reload
//   Voice duration   NOT client-side: changes the length Discord stores for voice
//                    messages you send, so everyone sees it (opt-in, see panel warning)
//
// The gateway (live events) is decoded by Discord's own JSONEncoding.unpack, which calls
// JSON.parse on the decompressed text; a thin JSON.parse wrapper sees each dispatch
// ({op:0, t, d}) before Discord does.

function larpHook(api) {
  const L = () => (api.getCfg().larp || {});
  const st = { myId: null, realUsername: null, gateway: false, renamed: 0, deletedCaught: 0, voicePatched: 0, orbsPatched: 0 };
  let reportTimer = null;
  function report() {
    clearTimeout(reportTimer);
    reportTimer = setTimeout(() => {
      window.dispatchEvent(new CustomEvent('explorer-larp-status', { detail: JSON.stringify(st) }));
    }, 50);
  }
  window.addEventListener('explorer-larp-ping', report);

  const myId = () => st.myId || (api.myId && api.myId()) || null;
  const renameOn = () => { const u = L().username; return !!(u && u.enabled && typeof u.value === 'string' && u.value.length); };

  // Replace the username on every object that is *you* (same id + a username field).
  function renameDeep(v, depth) {
    const id = myId();
    if (!id || !v || typeof v !== 'object' || depth < 0) return 0;
    let n = 0;
    if (Array.isArray(v)) { for (const x of v) n += renameDeep(x, depth - 1); return n; }
    if (v.id === id && typeof v.username === 'string') { v.username = L().username.value; n++; }
    for (const k in v) {
      const x = v[k];
      if (x && typeof x === 'object') n += renameDeep(x, depth - 1);
    }
    return n;
  }

  // ---- deleted messages ------------------------------------------------------
  const deleted = new Set();
  const selfDeleted = new Set();
  const sheet = new CSSStyleSheet();
  let adopted = false;
  function paintDeleted() {
    const ids = [...deleted].slice(-1000);
    sheet.replaceSync(ids.map((id) =>
      `li[id$="-${id}"]{background:rgba(242,63,67,.08)!important;box-shadow:inset 3px 0 0 #f23f43}` +
      `#message-content-${id}{opacity:.8}` +
      `#message-content-${id}::after{content:" (deleted)";color:#f23f43;font-size:12px;font-weight:500}`).join('\n'));
    if (!adopted && document.adoptedStyleSheets) {
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      adopted = true;
    }
  }
  const isSnowflake = (x) => typeof x === 'string' && /^\d{5,25}$/.test(x);

  // Remember messages you delete yourself, so those still disappear normally.
  api.extra.requests.push({
    method: 'DELETE',
    re: /\/api\/v\d+\/channels\/\d+\/messages\/\d+(?:[?#]|$)/,
    fn(url, body) {
      const m = /\/messages\/(\d+)/.exec(url);
      if (m) selfDeleted.add(m[1]);
      return body;
    }
  });

  // ---- gateway dispatches via JSON.parse -------------------------------------
  const realParse = JSON.parse;
  function onDispatch(r) {
    if (!st.gateway) { st.gateway = true; report(); }
    if (r.t === 'READY' && r.d.user) {
      st.myId = r.d.user.id;
      st.realUsername = r.d.user.username;
      report();
    } else if (r.t === 'USER_UPDATE' && r.d.id && r.d.id === st.myId && typeof r.d.username === 'string') {
      st.realUsername = r.d.username;
    }

    const lg = L().logger;
    if (lg && lg.enabled && (r.t === 'MESSAGE_DELETE' || r.t === 'MESSAGE_DELETE_BULK')) {
      const ids = r.t === 'MESSAGE_DELETE' ? [r.d.id] : (r.d.ids || []);
      const keep = ids.filter((id) => isSnowflake(id) && !(lg.ignoreSelf !== false && selfDeleted.has(id)));
      if (keep.length) {
        keep.forEach((id) => deleted.add(id));
        st.deletedCaught += keep.length;
        if (keep.length === ids.length) {
          // Unknown event name: Discord ignores it, so the message stays in its store.
          r.t = 'EXPLORER_SUPPRESSED_' + r.t;
        } else if (r.t === 'MESSAGE_DELETE_BULK') {
          r.d.ids = ids.filter((id) => !keep.includes(id));
        }
        paintDeleted();
        report();
      }
    }

    if (renameOn() && st.myId) {
      const n = renameDeep(r.d, 8);
      if (n) { st.renamed += n; report(); }
    }
  }
  JSON.parse = function (text, reviver) {
    const r = realParse.apply(this, arguments);
    if (r && r.op === 0 && typeof r.t === 'string' && r.d && typeof r.d === 'object') {
      try { onDispatch(r); } catch (_) { /* never break the gateway */ }
    }
    return r;
  };

  // ---- HTTP: username on /users/@me and profiles ------------------------------
  api.extra.responses.push({
    re: /\/api\/v\d+\/users\/(?:@me|%40me|\d+)(?:\/profile)?(?:[?#]|$)/,
    fn(url, text) {
      if (typeof text !== 'string' || text[0] !== '{') return text;
      const data = realParse(text);
      if (/\/users\/(?:@me|%40me)(?:[?#]|$)/.test(url) && data && data.id && !st.myId) {
        st.myId = data.id;
        st.realUsername = data.username;
        report();
      }
      if (!renameOn() || !myId()) return text;
      return renameDeep(data, 6) ? JSON.stringify(data) : text;
    }
  });

  // ---- HTTP: Orbs balance -------------------------------------------------------
  api.extra.responses.push({
    re: /\/api\/v\d+\/users\/(?:@me|%40me)\/virtual-currency\/balance(?:[?#]|$)/,
    fn(url, text) {
      const o = L().orbs;
      if (!o || !o.enabled || typeof text !== 'string') return text;
      const data = realParse(text);
      if (!data || typeof data.balance !== 'number') return text;
      data.balance = Math.max(0, Math.floor(Number(o.amount) || 0));
      st.orbsPatched++;
      report();
      return JSON.stringify(data);
    }
  });

  // ---- voice message duration (sent to Discord; opt-in) -------------------------
  const IS_VOICE_MESSAGE = 8192;
  function patchVoicePayload(payload) {
    const v = L().voice;
    if (!v || !v.enabled || !payload || !(payload.flags & IS_VOICE_MESSAGE) || !Array.isArray(payload.attachments)) return false;
    const secs = Math.max(1, Math.round((Number(v.hours) || 0) * 3600));
    let n = 0;
    for (const a of payload.attachments) {
      if (a && 'duration_secs' in a) { a.duration_secs = secs; n++; }
    }
    return n > 0;
  }
  api.extra.requests.push({
    method: 'POST',
    re: /\/api\/v\d+\/channels\/\d+\/messages(?:[?#]|$)/,
    fn(url, body) {
      if (typeof body === 'string' && body[0] === '{') {
        const payload = realParse(body);
        if (patchVoicePayload(payload)) { st.voicePatched++; report(); return JSON.stringify(payload); }
      } else if (typeof FormData !== 'undefined' && body instanceof FormData && typeof body.get('payload_json') === 'string') {
        const payload = realParse(body.get('payload_json'));
        if (patchVoicePayload(payload)) { body.set('payload_json', JSON.stringify(payload)); st.voicePatched++; report(); }
      }
      return body;
    }
  });

  api.extra.configListeners.push(() => report());

  // ---- voice message recording without the native voice engine --------------
  // Discord's desktop recorder calls mediaEngine.startLocalAudioRecording /
  // stopLocalAudioRecording (native only) and reads the file through DiscordNative.
  // Add those two methods to the web media engine using the browser's microphone API
  // and MediaRecorder; the finished file goes to the preload via postMessage.
  const rec = { stream: null, recorder: null, chunks: [], mime: '', startedAt: 0, ctx: null, meter: null };
  function stopTracks() {
    clearInterval(rec.meter); rec.meter = null;
    if (rec.ctx) { rec.ctx.close().catch(() => {}); rec.ctx = null; }
    if (rec.stream) { rec.stream.getTracks().forEach((t) => t.stop()); rec.stream = null; }
  }
  async function startLocalAudioRecording(opts) {
    const engine = this;
    if (rec.recorder) throw new Error('Already recording');
    const o = opts || {};
    rec.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: o.echoCancellation !== false,
        noiseSuppression: o.noiseSuppression !== false,
        autoGainControl: !!(o.automaticGainControlConfig && o.automaticGainControlConfig.enabled)
      }
    });
    rec.mime = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    rec.recorder = new MediaRecorder(rec.stream, rec.mime ? { mimeType: rec.mime, audioBitsPerSecond: 64000 } : undefined);
    rec.chunks = [];
    rec.recorder.ondataavailable = (e) => { if (e.data && e.data.size) rec.chunks.push(e.data); };
    rec.recorder.start(250);
    rec.startedAt = performance.now();
    // Mic level in dB (-100..0) as 'voiceactivity' events, which Discord turns into the waveform.
    try {
      rec.ctx = new AudioContext();
      const analyser = rec.ctx.createAnalyser();
      analyser.fftSize = 1024;
      rec.ctx.createMediaStreamSource(rec.stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      rec.meter = setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        const db = rms > 0 ? Math.max(-100, Math.min(0, 20 * Math.log10(rms))) : -100;
        try { engine.emit('voiceactivity', db); } catch (_) { /* ignore */ }
      }, 50);
    } catch (_) { /* waveform is optional */ }
  }
  // ---- WebM (Opus) -> Ogg (Opus) repackaging --------------------------------
  // Chromium's MediaRecorder only writes WebM; Discord voice messages are Ogg Opus.
  // The Opus packets are copied as-is (no re-encoding) into Ogg pages.
  function webmOpusToOgg(input) {
    const b = new Uint8Array(input);
    let pos = 0;
    const vint = (keepMarker) => {
      const first = b[pos];
      let len = 1, mask = 0x80;
      while (len <= 8 && !(first & mask)) { len++; mask >>= 1; }
      if (len > 8) throw new Error('bad EBML vint');
      let val = keepMarker ? first : first & (mask - 1);
      let allOnes = (first & (mask - 1)) === mask - 1;
      for (let i = 1; i < len; i++) { val = val * 256 + b[pos + i]; if (b[pos + i] !== 0xff) allOnes = false; }
      pos += len;
      return { val, unknown: !keepMarker && allOnes };
    };
    const MASTERS = new Set([0x18538067, 0x1F43B675, 0x1654AE6B, 0xAE, 0xA0]); // Segment, Cluster, Tracks, TrackEntry, BlockGroup
    let opusHead = null;
    const packets = [];
    while (pos < b.length) {
      const id = vint(true).val;
      const size = vint(false);
      if (MASTERS.has(id)) continue;          // descend: children follow directly
      if (size.unknown) break;
      const start = pos, end = Math.min(b.length, pos + size.val);
      if (id === 0x63A2) opusHead = b.slice(start, end); // CodecPrivate = OpusHead
      else if (id === 0xA3 || id === 0xA1) {   // SimpleBlock / Block
        pos = start;
        vint(false);                           // track number
        pos += 3;                              // timecode (2) + flags (1)
        if (pos < end) packets.push(b.slice(pos, end));
      }
      pos = end;
    }
    if (!packets.length) throw new Error('no Opus packets');
    if (!opusHead || String.fromCharCode(...opusHead.slice(0, 8)) !== 'OpusHead') {
      opusHead = new Uint8Array([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64, 1, 1, 0x38, 0x01, 0x80, 0xbb, 0, 0, 0, 0, 0]);
    }
    const samples = (p) => {
      const toc = p[0], cfg = toc >> 3;
      const dur = cfg < 12 ? [480, 960, 1920, 2880][cfg & 3] : cfg < 16 ? [480, 960][cfg & 1] : [120, 240, 480, 960][cfg & 3];
      const c = toc & 3;
      const frames = c === 0 ? 1 : c < 3 ? 2 : (p[1] & 0x3f);
      return dur * frames;
    };
    // Ogg CRC32 (poly 0x04c11db7, not reflected)
    const crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) { let r = i << 24; for (let j = 0; j < 8; j++) r = (r & 0x80000000) ? ((r << 1) ^ 0x04c11db7) : (r << 1); crcTable[i] = r >>> 0; }
    const serial = (Math.random() * 0xffffffff) >>> 0;
    let seq = 0;
    const pages = [];
    const page = (pkts, granule, flags) => {
      const lacing = [];
      for (const p of pkts) { let n = p.length; while (n >= 255) { lacing.push(255); n -= 255; } lacing.push(n); }
      const dataLen = pkts.reduce((s, p) => s + p.length, 0);
      const out = new Uint8Array(27 + lacing.length + dataLen);
      const dv = new DataView(out.buffer);
      out.set([0x4f, 0x67, 0x67, 0x53], 0); out[4] = 0; out[5] = flags;
      dv.setUint32(6, granule % 0x100000000, true); dv.setUint32(10, Math.floor(granule / 0x100000000), true);
      dv.setUint32(14, serial, true); dv.setUint32(18, seq++, true);
      out[26] = lacing.length; out.set(lacing, 27);
      let o = 27 + lacing.length;
      for (const p of pkts) { out.set(p, o); o += p.length; }
      let crc = 0;
      for (let i = 0; i < out.length; i++) crc = ((crc << 8) ^ crcTable[((crc >>> 24) ^ out[i]) & 0xff]) >>> 0;
      dv.setUint32(22, crc, true);
      pages.push(out);
    };
    const tags = new Uint8Array(8 + 4 + 8 + 4);
    tags.set([0x4f, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73], 0);
    new DataView(tags.buffer).setUint32(8, 8, true);
    tags.set([0x65, 0x78, 0x70, 0x6c, 0x6f, 0x72, 0x65, 0x72], 12); // vendor "explorer", 0 comments
    page([opusHead], 0, 0x02);
    page([tags], 0, 0x00);
    let granule = 0, batch = [], segs = 0;
    packets.forEach((p, i) => {
      const need = Math.floor(p.length / 255) + 1;
      if (batch.length && (segs + need > 255 || batch.length >= 50)) { page(batch, granule, 0x00); batch = []; segs = 0; }
      batch.push(p); segs += need; granule += samples(p);
      if (i === packets.length - 1) page(batch, granule, 0x04);
    });
    const total = pages.reduce((s, p) => s + p.length, 0);
    const result = new Uint8Array(total);
    let off = 0;
    for (const p of pages) { result.set(p, off); off += p.length; }
    return result.buffer;
  }

  function stopLocalAudioRecording(callback) {
    const r = rec.recorder;
    if (!r) { if (callback) callback(null, 0); return; }
    const durationMs = Math.round(performance.now() - rec.startedAt);
    r.onstop = async () => {
      rec.recorder = null;
      stopTracks();
      try {
        let buffer = await new Blob(rec.chunks, { type: rec.mime || 'audio/webm' }).arrayBuffer();
        rec.chunks = [];
        let ext = /ogg/.test(rec.mime) ? 'ogg' : 'webm';
        if (ext === 'webm') {
          try { buffer = webmOpusToOgg(buffer); ext = 'ogg'; } catch (_) { /* send WebM as recorded */ }
        }
        const name = `explorer-voice-${Date.now()}.${ext}`;
        window.postMessage({ __explorerVoice: true, name, buffer }, '*', [buffer]);
        if (callback) callback(name, durationMs);
      } catch (_) {
        if (callback) callback(null, 0);
      }
    };
    try { r.stop(); } catch (_) { rec.recorder = null; stopTracks(); if (callback) callback(null, 0); }
  }

  // Always install: this build never loads the native voice engine, and Discord's web
  // engines have stub methods that just reject ("startLocalAudioRecording is not supported").
  // Discord also re-creates the engine (re-running injectMediaEngine), sometimes from a
  // different class, so every engine handed out by getMediaEngine() is patched on the way out.
  const patchedEngines = new WeakSet();
  function patchEngine(engine) {
    if (!engine || typeof engine !== 'object' || patchedEngines.has(engine)) return engine;
    patchedEngines.add(engine);
    for (const target of [engine, Object.getPrototypeOf(engine)]) {
      try {
        Object.defineProperty(target, 'startLocalAudioRecording', { configurable: true, writable: true, value: startLocalAudioRecording });
        Object.defineProperty(target, 'stopLocalAudioRecording', { configurable: true, writable: true, value: stopLocalAudioRecording });
      } catch (_) { /* ignore */ }
    }
    st.voiceRecorder = 'browser (MediaRecorder)';
    st.voiceEngines = (st.voiceEngines || 0) + 1;
    console.warn('[explorer] voice recorder installed on media engine #' + st.voiceEngines + ' (' + ((engine.constructor && engine.constructor.name) || '?') + ')');
    report();
    return engine;
  }
  function wrapStore(store) {
    if (!store || store.__explorerVoiceWrapped) return;
    const orig = store.getMediaEngine;
    try {
      Object.defineProperty(store, 'getMediaEngine', {
        configurable: true, writable: true,
        value: function () { return patchEngine(orig.apply(this, arguments)); }
      });
      Object.defineProperty(store, '__explorerVoiceWrapped', { value: true });
      console.warn('[explorer] media engine store wrapped for voice recording');
    } catch (e) {
      console.warn('[explorer] could not wrap media engine store: ' + e.message);
    }
    try { patchEngine(orig.call(store)); } catch (_) { /* engine not ready yet */ }
  }
  const isStore = (v) => {
    try { return !!v && typeof v.getMediaEngine === 'function' && typeof v.getEchoCancellation === 'function'; } catch (_) { return false; }
  };
  function storesIn(ex, found) {
    if (!ex || (typeof ex !== 'object' && typeof ex !== 'function')) return;
    if (isStore(ex)) found.add(ex);
    let keys = [];
    try { keys = Object.keys(ex); } catch (_) { return; } // some exports are proxies that throw
    for (const k of keys) {
      let v;
      try { v = ex[k]; } catch (_) { continue; }
      if (isStore(v)) found.add(v);
    }
  }
  // Discord has several webpack runtimes sharing webpackChunkdiscord_app; pushing a chunk
  // calls the callback once per runtime, each with its own require. The main app's
  // runtime (where the media engine store lives) is not necessarily the last one.
  let storeModuleIds = []; // module ids whose code defines the store (any runtime)
  const searched = new WeakMap(); // require -> factory count when last searched
  function getRequires() {
    const chunk = window.webpackChunkdiscord_app;
    if (!chunk || typeof chunk.push !== 'function') return [];
    const reqs = [];
    try { chunk.push([[Symbol('explorer')], {}, (r) => { if (r && !reqs.includes(r)) reqs.push(r); }]); chunk.pop(); } catch (_) { /* ignore */ }
    return reqs;
  }
  function findMediaEngineStores() {
    const found = new Set();
    for (const req of getRequires()) {
      // 1. Targeted: the module whose code defines getMediaEngine() and getEchoCancellation().
      try {
        const mIds = req.m ? Object.keys(req.m) : [];
        if (searched.get(req) !== mIds.length) { // re-search when more of the app has been loaded
          searched.set(req, mIds.length);
          for (const id of mIds) {
            let src = '';
            try { src = Function.prototype.toString.call(req.m[id]); } catch (_) { continue; }
            if (src.includes('getMediaEngine(){') && src.includes('getEchoCancellation(){') && !storeModuleIds.includes(id)) storeModuleIds.push(id);
          }
        }
        for (const id of storeModuleIds) {
          const cached = req.c && req.c[id];
          if (cached && cached.loaded !== false) storesIn(cached.exports, found); // only once the app has loaded it
        }
      } catch (_) { /* fall through */ }
    }
    // 2. Fallback: scan every loaded module's exports in every runtime.
    if (!found.size) {
      for (const req of getRequires()) {
        if (!req.c) continue;
        let ids = [];
        try { ids = Object.keys(req.c); } catch (_) { ids = []; }
        for (const id of ids) {
          try { storesIn(req.c[id] && req.c[id].exports, found); } catch (_) { /* skip module */ }
        }
      }
    }
    return [...found];
  }
  // The store only loads after login: look every second for the first minute, then
  // every 5 seconds (also catches stores that appear later). Always reschedules.
  let voiceTries = 0;
  let voiceReported = false;
  function tryInstallVoice() {
    voiceTries++;
    try {
      const stores = findMediaEngineStores();
      stores.forEach(wrapStore);
      if (!stores.length && voiceTries === 30 && !voiceReported) {
        voiceReported = true;
        console.warn('[explorer] voice recorder: media engine store not found yet (module candidates: ' + (storeModuleIds.join(',') || 'none') + ', runtimes: ' + getRequires().length + ')');
      }
    } catch (e) {
      if (!voiceReported) { voiceReported = true; console.warn('[explorer] voice recorder lookup failed: ' + (e && e.message)); }
    } finally {
      setTimeout(tryInstallVoice, voiceTries < 60 ? 1000 : 5000);
    }
  }
  setTimeout(tryInstallVoice, 1000);
}

module.exports = { larpHook };
