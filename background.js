/*
 * TraceMe background service worker (Manifest V3).
 *
 * Observes request METADATA only (host, resource type, method, status) through the
 * non-blocking chrome.webRequest events. It never blocks, modifies or delays requests.
 * State lives in memory for speed and is flushed (debounced) to chrome.storage.local, then
 * re-hydrated whenever Chrome restarts this worker.
 */
'use strict';
importScripts('tracker-list.js', 'storage.js');

const TM = self.TraceMe;
const S = TM.storage;
const LIM = S.LIMITS;
const DEMO_HOST = 'demo-site.traceme.local'; // label used when the bundled demo page is scanned
const FLUSH_MS = 700;

const mem = {
  settings: { paused: false, consent: false, hiddenCats: [] },
  scans: new Map(),      // scanId -> scan
  active: new Map(),     // tabId -> scanId
  mainReq: new Map(),    // tabId -> requestId of the current top-level navigation (redirect detection)
  pending: new Map(),    // requestId -> { scanId, entry, host }  (bounded)
  creating: new Map(),   // tabId -> Promise<scan|null>  (de-duplicates scan creation)
  dirty: new Set(),
  activeDirty: false
};
let flushTimer = null;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function hostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return TM.tracker.normalizeHost(u.hostname) || null;
  } catch (e) {
    return null;
  }
}

// Which "site" does a tab URL represent? null = not scannable (chrome://, file:, data:, other extensions...).
function siteFromTabUrl(url) {
  if (!url) return null;
  if (url.startsWith(chrome.runtime.getURL('demo-site.html'))) return DEMO_HOST;
  return hostOf(url);
}

function isThirdParty(host, site) {
  return !TM.tracker.isFirstParty(host, site);
}

function activeScan(tabId) {
  const id = mem.active.get(tabId);
  return id ? mem.scans.get(id) || null : null;
}

function markDirty(scan) {
  mem.dirty.add(scan.id);
  if (!flushTimer) flushTimer = setTimeout(() => { flush().catch(logErr); }, FLUSH_MS);
}

function logErr(e) {
  console.warn('[TraceMe]', e);
}

// ---------------------------------------------------------------------------
// Hydration (runs on every service-worker start)
// ---------------------------------------------------------------------------
const ready = (async function init() {
  mem.settings = await S.getSettings();
  const scans = await S.getAllScans();
  for (const s of scans) mem.scans.set(s.id, s);
  const map = await S.getActiveMap();
  for (const tabId of Object.keys(map)) {
    if (mem.scans.has(map[tabId])) mem.active.set(Number(tabId), map[tabId]);
  }
  // Any scan still "open" but no longer tracked (e.g. browser restarted) is closed at its last activity.
  const open = new Set(mem.active.values());
  for (const s of mem.scans.values()) {
    if (s.endedAt === null && !open.has(s.id)) {
      s.endedAt = s.lastAt;
      markDirty(s);
    }
  }
  chrome.action.setBadgeBackgroundColor({ color: '#1f6feb' }).catch(() => {});
})().catch(logErr);

// ---------------------------------------------------------------------------
// Scan lifecycle
// ---------------------------------------------------------------------------
function newScan(tabId, site) {
  const now = Date.now();
  const scan = {
    id: crypto.randomUUID(),
    site: site,
    tabId: tabId,
    startedAt: now,
    lastAt: now,
    endedAt: null,
    total: 0,
    nd: 0,
    tp: 0,
    overflow: 0,
    domains: Object.create(null),
    feed: []
  };
  mem.scans.set(scan.id, scan);
  mem.active.set(tabId, scan.id);
  mem.activeDirty = true;
  markDirty(scan);
  pruneHistory(scan.id);
  return scan;
}

function removeScanEverywhere(id) {
  mem.scans.delete(id);
  mem.dirty.delete(id);
  for (const [tabId, sid] of mem.active) if (sid === id) { mem.active.delete(tabId); mem.activeDirty = true; }
  return S.deleteScans([id]).catch(logErr);
}

// Close the active scan of a tab. Empty scans (no requests) are discarded.
function finalizeTab(tabId) {
  const scan = activeScan(tabId);
  mem.active.delete(tabId);
  mem.mainReq.delete(tabId);
  mem.activeDirty = true;
  if (!scan) return;
  if (scan.total === 0) {
    mem.scans.delete(scan.id);
    mem.dirty.delete(scan.id);
    S.deleteScans([scan.id]).catch(logErr);
    return;
  }
  scan.endedAt = Date.now();
  markDirty(scan);
}

// Keep at most MAX_SCANS scans on disk; drop the oldest finished ones first.
function pruneHistory(keepId) {
  if (mem.scans.size <= LIM.MAX_SCANS) return;
  const open = new Set(mem.active.values());
  const finished = [...mem.scans.values()]
    .filter((s) => !open.has(s.id) && s.id !== keepId)
    .sort((a, b) => a.startedAt - b.startedAt);
  const drop = [];
  while (mem.scans.size - drop.length > LIM.MAX_SCANS && finished.length) drop.push(finished.shift().id);
  for (const id of drop) { mem.scans.delete(id); mem.dirty.delete(id); }
  S.deleteScans(drop).catch(logErr);
}

// A request arrived for a tab with no scan (worker restarted, scan cleared, or page pre-dated install).
function inferScan(tabId) {
  if (mem.creating.has(tabId)) return mem.creating.get(tabId);
  const p = (async () => {
    try {
      const tab = await chrome.tabs.get(tabId);
      const site = siteFromTabUrl(tab.url || tab.pendingUrl);
      if (!site) return null;
      return activeScan(tabId) || newScan(tabId, site);
    } catch (e) {
      return null; // tab closed or not accessible
    } finally {
      mem.creating.delete(tabId);
    }
  })();
  mem.creating.set(tabId, p);
  return p;
}

// ---------------------------------------------------------------------------
// Recording
// ---------------------------------------------------------------------------
function record(scan, d, host) {
  const now = Date.now();
  scan.total++;
  scan.lastAt = now;

  let dom = scan.domains[host];
  if (!dom) {
    if (scan.nd >= LIM.MAX_DOMAINS) {
      scan.overflow++;       // too many distinct hosts: count the request but do not track the host
      markDirty(scan);
      return;
    }
    dom = scan.domains[host] = { n: 0, ok: 0, err: 0, types: {}, methods: {}, first: now, last: now };
    scan.nd++;
    if (isThirdParty(host, scan.site)) scan.tp++;
  }
  dom.n++;
  dom.last = now;
  const type = d.type || 'other';
  const method = d.method || 'GET';
  dom.types[type] = (dom.types[type] || 0) + 1;
  dom.methods[method] = (dom.methods[method] || 0) + 1;

  const entry = { t: now, h: host, ty: type, m: method, s: 'p', c: 0, er: '' };
  scan.feed.push(entry);
  if (scan.feed.length > LIM.MAX_FEED) scan.feed.shift();

  mem.pending.set(d.requestId, { scanId: scan.id, entry: entry, host: host });
  if (mem.pending.size > 600) mem.pending.delete(mem.pending.keys().next().value);
  markDirty(scan);
}

async function onBefore(d) {
  if (d.tabId < 0) return;               // service workers, other extensions, prefetch without a tab
  const host = hostOf(d.url);
  if (!host) return;                     // ignore non-http(s)
  await ready;
  if (mem.settings.paused || !mem.settings.consent) return;   // nothing is observed until the user agrees

  if (d.type === 'main_frame') {
    let scan = activeScan(d.tabId);
    if (scan && mem.mainReq.get(d.tabId) === d.requestId) {
      // Redirect hop of the same navigation: the final host becomes the site.
      scan.site = host;
      scan.tp = Object.keys(scan.domains).filter((h) => isThirdParty(h, host)).length;
    } else {
      finalizeTab(d.tabId);
      scan = newScan(d.tabId, host);
    }
    mem.mainReq.set(d.tabId, d.requestId);
    record(scan, d, host);
    return;
  }

  const scan = activeScan(d.tabId) || (await inferScan(d.tabId));
  if (!scan || mem.settings.paused || !mem.settings.consent) return;
  record(scan, d, host);
}

function finish(d, kind) {
  const p = mem.pending.get(d.requestId);
  if (!p) return;
  const scan = mem.scans.get(p.scanId);
  if (kind !== 'r') mem.pending.delete(d.requestId);
  if (!scan) return;
  const dom = scan.domains[p.host];
  if (kind === 'ok') {
    const code = d.statusCode || 0;
    p.entry.c = code;
    if (code >= 400) { p.entry.s = 'h'; if (dom) dom.err++; } else { p.entry.s = 'o'; if (dom) dom.ok++; }
  } else if (kind === 'err') {
    const reason = String(d.error || 'error');
    p.entry.er = reason.replace(/^net::/, '').slice(0, 48);
    if (reason.indexOf('ERR_ABORTED') !== -1) {
      p.entry.s = 'a';                    // cancelled by the page/browser, not a failure
    } else {
      p.entry.s = 'x';
      if (dom) dom.err++;
    }
  } else if (kind === 'r') {
    p.entry.s = 'r';
    p.entry.c = d.statusCode || 0;
  }
  markDirty(scan);
}

// ---------------------------------------------------------------------------
// webRequest listeners (observation only; no "blocking" option is used)
// ---------------------------------------------------------------------------
const FILTER = { urls: ['http://*/*', 'https://*/*'] };
chrome.webRequest.onBeforeRequest.addListener((d) => { onBefore(d).catch(logErr); }, FILTER);
chrome.webRequest.onBeforeRedirect.addListener((d) => { if (d.tabId >= 0) finish(d, 'r'); }, FILTER);
chrome.webRequest.onCompleted.addListener((d) => { if (d.tabId >= 0) finish(d, 'ok'); }, FILTER);
chrome.webRequest.onErrorOccurred.addListener((d) => { if (d.tabId >= 0) finish(d, 'err'); }, FILTER);

// ---------------------------------------------------------------------------
// Tab events
// ---------------------------------------------------------------------------
chrome.tabs.onRemoved.addListener((tabId) => {
  ready.then(() => { finalizeTab(tabId); flushSoon(); });
});

chrome.tabs.onReplaced.addListener((addedId, removedId) => {
  ready.then(() => {
    const id = mem.active.get(removedId);
    if (id) {
      mem.active.delete(removedId);
      mem.active.set(addedId, id);
      const s = mem.scans.get(id);
      if (s) { s.tabId = addedId; markDirty(s); }
      mem.activeDirty = true;
    }
  });
});

// If the tab ends up on a different site than its scan (back/forward cache, non-http page), close the scan.
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (!info.url) return;
  ready.then(() => {
    const scan = activeScan(tabId);
    if (!scan) return;
    const site = siteFromTabUrl(info.url);
    if (!site || TM.tracker.registrableDomain(site) !== TM.tracker.registrableDomain(scan.site)) {
      finalizeTab(tabId);
      flushSoon();
    }
  });
});

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------
function flushSoon() {
  if (!flushTimer) flushTimer = setTimeout(() => { flush().catch(logErr); }, FLUSH_MS);
}

async function flush() {
  flushTimer = null;
  const ids = [...mem.dirty];
  mem.dirty.clear();
  const scans = ids.map((id) => mem.scans.get(id)).filter(Boolean);
  try {
    await S.saveScans(scans);
    if (mem.activeDirty) {
      mem.activeDirty = false;
      const obj = {};
      for (const [tabId, id] of mem.active) obj[tabId] = id;
      await S.setActiveMap(obj);
    }
  } catch (e) {
    logErr(e);
    for (const id of ids) mem.dirty.add(id); // retry on next change
  }
  updateBadges(scans);
}

function updateBadges(scans) {
  if (mem.settings.paused) return;
  for (const s of scans) {
    if (mem.active.get(s.tabId) !== s.id) continue;
    chrome.action.setBadgeText({ tabId: s.tabId, text: s.tp > 0 ? String(Math.min(s.tp, 999)) : '' }).catch(() => {});
  }
}

// ---------------------------------------------------------------------------
// Messages from popup / dashboard / demo page
// ---------------------------------------------------------------------------
async function setPaused(paused) {
  mem.settings.paused = !!paused;
  await S.setSettings(mem.settings);
  if (paused) {
    for (const tabId of [...mem.active.keys()]) {
      chrome.action.setBadgeText({ tabId: tabId, text: 'II' }).catch(() => {});
      finalizeTab(tabId);
    }
  } else {
    chrome.action.setBadgeText({ text: '' }).catch(() => {});
  }
  await flush();
}

async function handle(msg, sender) {
  await ready;
  switch (msg && msg.type) {
    case 'flush':
      await flush();
      return { ok: true };
    case 'setConsent':
      mem.settings.consent = !!msg.consent;
      await S.setSettings(mem.settings);
      return { ok: true };
    case 'setHiddenCats':
      mem.settings.hiddenCats = Array.isArray(msg.cats) ? msg.cats : [];
      await S.setSettings(mem.settings);
      mem.settings = await S.getSettings();
      return { ok: true };
    case 'setPaused':
      await setPaused(msg.paused);
      return { ok: true };
    case 'clearTab': {
      const scan = activeScan(msg.tabId);
      if (scan) await removeScanEverywhere(scan.id);
      mem.mainReq.delete(msg.tabId);
      if (!mem.settings.paused) {
        try {
          const tab = await chrome.tabs.get(msg.tabId);
          const site = siteFromTabUrl(tab.url);
          if (site) newScan(msg.tabId, site);   // fresh, empty scan; new requests accumulate into it
        } catch (e) { /* tab gone */ }
      }
      await flush();
      return { ok: true };
    }
    case 'deleteScan':
      await removeScanEverywhere(String(msg.id));
      await flush();
      return { ok: true };
    case 'clearAll': {
      const ids = [...mem.scans.keys()];
      mem.scans.clear(); mem.active.clear(); mem.pending.clear(); mem.mainReq.clear(); mem.dirty.clear();
      mem.activeDirty = true;
      await S.deleteScans(ids);
      await flush();
      return { ok: true };
    }
    case 'demoPageLoad': {
      // The bundled demo page tells us it just loaded (extension pages produce no main_frame event).
      const tab = sender && sender.tab;
      if (!tab || !sender.url || !sender.url.startsWith(chrome.runtime.getURL('demo-site.html'))) return { ok: false };
      if (mem.settings.paused || !mem.settings.consent) return { ok: true };
      finalizeTab(tab.id);
      newScan(tab.id, DEMO_HOST);
      await flush();
      return { ok: true };
    }
    default:
      return { ok: false, error: 'unknown message' };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  handle(msg, sender).then(sendResponse).catch((e) => sendResponse({ ok: false, error: String(e) }));
  return true; // async response
});

// First install: open the dashboard so the user sees the data disclosure and can agree before anything is recorded.
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html#overview') });
});
chrome.runtime.onStartup.addListener(() => { ready.then(() => {}); });
