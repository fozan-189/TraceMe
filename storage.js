/*
 * TraceMe storage layer (chrome.storage.local only; nothing leaves the device).
 *
 * Stored per scan: site host, timestamps, per-domain counters, and a bounded feed of recent
 * requests (host, resource type, method, status). Never stored: full URLs, paths, query strings,
 * fragments, cookies, headers, page content, form data.
 */
(function (root) {
  'use strict';
  const TM = (root.TraceMe = root.TraceMe || {});

  const LIMITS = {
    MAX_SCANS: 40,          // finished + active scans kept on disk
    MAX_DOMAINS: 400,       // distinct hosts tracked per scan (extra requests are counted in "overflow")
    MAX_FEED: 120           // most recent request records kept per scan
  };
  const KEYS = { settings: 'tm_settings', scanPrefix: 'tm_scan_', active: 'tm_active' };

  const num = (v, d) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : d || 0);
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max || 120) : '');

  function countMap(raw) {
    const out = {};
    if (raw && typeof raw === 'object') {
      for (const k of Object.keys(raw).slice(0, 40)) out[str(k, 32)] = num(raw[k]);
    }
    return out;
  }

  /** Validate and rebuild a scan object. Returns null if it is unusable. */
  function sanitizeScan(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.site !== 'string') return null;
    const scan = {
      id: str(raw.id, 64),
      site: str(raw.site, 253),
      tabId: typeof raw.tabId === 'number' ? raw.tabId : -1,
      startedAt: num(raw.startedAt, Date.now()),
      lastAt: num(raw.lastAt, num(raw.startedAt, Date.now())),
      endedAt: raw.endedAt === null || raw.endedAt === undefined ? null : num(raw.endedAt, null),
      total: num(raw.total),
      nd: 0,
      tp: num(raw.tp),
      overflow: num(raw.overflow),
      domains: Object.create(null), // null prototype: a host called "__proto__" cannot corrupt anything
      feed: []
    };
    if (!scan.id || !scan.site) return null;
    if (raw.domains && typeof raw.domains === 'object') {
      for (const host of Object.keys(raw.domains)) {
        if (scan.nd >= LIMITS.MAX_DOMAINS) break;
        const d = raw.domains[host];
        if (!d || typeof d !== 'object' || typeof host !== 'string' || host.length > 253) continue;
        scan.domains[host] = {
          n: num(d.n), ok: num(d.ok), err: num(d.err),
          types: countMap(d.types), methods: countMap(d.methods),
          first: num(d.first), last: num(d.last)
        };
        scan.nd++;
      }
    }
    if (Array.isArray(raw.feed)) {
      for (const f of raw.feed.slice(-LIMITS.MAX_FEED)) {
        if (!f || typeof f.h !== 'string') continue;
        scan.feed.push({
          t: num(f.t), h: str(f.h, 253), ty: str(f.ty, 32), m: str(f.m, 12),
          s: ['p', 'o', 'h', 'x', 'r', 'a'].includes(f.s) ? f.s : 'p',
          c: num(f.c), er: str(f.er, 48)
        });
      }
    }
    return scan;
  }

  // Categories the user chose to hide in the dashboard (display only; scanning is unaffected).
  const CAT_KEYS = ['first_party', 'analytics', 'advertising', 'tracker', 'social', 'cdn', 'other', 'unknown'];
  function cleanCats(v) {
    return Array.isArray(v) ? v.filter((c) => CAT_KEYS.indexOf(c) !== -1) : [];
  }
  async function getSettings() {
    try {
      const r = await chrome.storage.local.get(KEYS.settings);
      const s = r[KEYS.settings];
      return { paused: !!(s && s.paused), consent: !!(s && s.consent), hiddenCats: cleanCats(s && s.hiddenCats) };
    } catch (e) {
      return { paused: false, consent: false, hiddenCats: [] };
    }
  }

  async function setSettings(settings) {
    await chrome.storage.local.set({ [KEYS.settings]: { paused: !!settings.paused, consent: !!settings.consent, hiddenCats: cleanCats(settings.hiddenCats) } });
  }

  async function getAllScans(strict) {
    let all;
    try {
      all = await chrome.storage.local.get(null);
    } catch (e) {
      if (strict) throw e;
      return [];
    }
    const scans = [];
    const corrupt = [];
    for (const key of Object.keys(all)) {
      if (!key.startsWith(KEYS.scanPrefix)) continue;
      const s = sanitizeScan(all[key]);
      if (s) scans.push(s); else corrupt.push(key);
    }
    if (corrupt.length) chrome.storage.local.remove(corrupt).catch(() => {});
    scans.sort((a, b) => b.startedAt - a.startedAt);
    return scans;
  }

  async function saveScans(scans) {
    if (!scans.length) return;
    const payload = {};
    for (const s of scans) payload[KEYS.scanPrefix + s.id] = s;
    await chrome.storage.local.set(payload);
  }

  async function deleteScans(ids) {
    if (!ids.length) return;
    await chrome.storage.local.remove(ids.map((id) => KEYS.scanPrefix + id));
  }

  // tabId -> scanId for scans that are still being observed. Session storage is wiped when the
  // browser closes (tab ids are not stable across restarts); falls back to local storage.
  async function getActiveMap() {
    try {
      const area = chrome.storage.session || chrome.storage.local;
      const r = await area.get(KEYS.active);
      const m = r[KEYS.active];
      return m && typeof m === 'object' ? m : {};
    } catch (e) {
      return {};
    }
  }

  async function setActiveMap(map) {
    const area = chrome.storage.session || chrome.storage.local;
    await area.set({ [KEYS.active]: map });
  }

  TM.storage = {
    LIMITS: LIMITS,
    KEYS: KEYS,
    sanitizeScan: sanitizeScan,
    getSettings: getSettings,
    setSettings: setSettings,
    getAllScans: getAllScans,
    saveScans: saveScans,
    deleteScans: deleteScans,
    getActiveMap: getActiveMap,
    setActiveMap: setActiveMap
  };
})(typeof self !== 'undefined' ? self : this);
