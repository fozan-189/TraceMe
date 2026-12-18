(function () {
  'use strict';
  const TM = window.TraceMe;
  const T = TM.tracker;
  const U = TM.util;
  const A = TM.analysis;
  const S = TM.storage;
  const esc = U.esc;
  const CATS = T.CATEGORIES;
  const $ = (id) => document.getElementById(id);
  const VERSION = chrome.runtime.getManifest().version;
  const CAT_ORDER = Object.keys(CATS).sort((x, y) => CATS[x].order - CATS[y].order);

  const VIEWS = [
    ['overview', 'Overview', 'overview'],
    ['live', 'Live Scan', 'live'],
    ['map', 'Data Flow Map', 'map'],
    ['trackers', 'Trackers', 'trackers'],
    ['footprint', 'Digital Footprint', 'footprint'],
    ['history', 'Scan History', 'history'],
    ['settings', 'Settings', 'settings'],
    ['about', 'About TraceMe', 'info']
  ];

  const params = new URLSearchParams(location.search);
  const state = {
    mode: params.get('mode') === 'demo' ? 'demo' : 'live',
    view: 'overview',
    loading: true, error: null,
    scans: [], settings: { paused: false, consent: false, hiddenCats: [] }, active: {},
    selectedId: null,
    tabParam: params.has('tab') ? Number(params.get('tab')) : null,
    demoN: 0, demoTimer: null, demoScan: null,
    selNode: null,
    mapHidden: new Set(),            // quick legend toggles on the map (this session only)
    map: { k: 1, x: 0, y: 0, q: '' }, // zoom / pan / search
    filters: { q: '', party: 'all', cat: 'all' },
    lastSig: '', lastView: '', shell: '',
    reportScan: null
  };

  // ---------------------------------------------------------------------------
  // Data
  // ---------------------------------------------------------------------------
  const anCache = new Map();
  function analyzeCached(scan) {
    const key = scan.id + '|' + scan.total + '|' + scan.site + '|' + scan.nd;
    const hit = anCache.get(scan.id);
    if (hit && hit.key === key) return hit.a;
    const a = A.analyze(scan);
    anCache.set(scan.id, { key: key, a: a });
    if (anCache.size > 120) anCache.delete(anCache.keys().next().value);
    return a;
  }

  async function loadLive() {
    try {
      const [scans, settings, active] = await Promise.all([S.getAllScans(true), S.getSettings(), S.getActiveMap()]);
      state.scans = scans; state.settings = settings; state.active = active; state.error = null;
    } catch (e) {
      console.warn('TraceMe: could not read storage', e);
      state.error = String(e && e.message ? e.message : e);
    }
    state.loading = false;
    render();
  }

  const activeIds = () => new Set(Object.keys(state.active).map((k) => state.active[k]));
  const hiddenSettings = () => new Set(state.settings.hiddenCats || []);

  function currentScan() {
    if (state.mode === 'demo') return state.demoScan;
    const byId = state.scans.find((s) => s.id === state.selectedId);
    if (byId) return byId;
    const act = activeIds();
    if (state.tabParam !== null && state.active[state.tabParam]) {
      const s = state.scans.find((x) => x.id === state.active[state.tabParam]);
      if (s) return s;
    }
    const live = state.scans.filter((s) => act.has(s.id) && s.total > 0).sort((a, b) => b.lastAt - a.lastAt);
    return live[0] || state.scans.find((s) => s.total > 0) || null;
  }

  // ---------------------------------------------------------------------------
  // Demo mode (simulated, in-memory only)
  // ---------------------------------------------------------------------------
  function startDemo() {
    stopDemo();
    state.demoN = 0;
    state.selNode = null;
    state.demoScan = TM.demo.buildScan(0);
    state.demoTimer = setInterval(() => {
      state.demoN = Math.min(TM.demo.TOTAL, state.demoN + 2);
      state.demoScan = TM.demo.buildScan(state.demoN);
      if (state.demoN >= TM.demo.TOTAL) stopDemo();
      render();
    }, 130);
    render();
  }
  function stopDemo() { if (state.demoTimer) { clearInterval(state.demoTimer); state.demoTimer = null; } }

  function setMode(mode) {
    if (mode === state.mode) return;
    state.mode = mode;
    state.selNode = null;
    state.mapHidden = new Set();
    state.map = { k: 1, x: 0, y: 0, q: '' };
    if (mode === 'demo') startDemo(); else { stopDemo(); state.demoScan = null; loadLive(); }
    render();
  }

  // ---------------------------------------------------------------------------
  // Small view helpers
  // ---------------------------------------------------------------------------
  const chip = (cat) => '<span class="chip" style="--c:' + CATS[cat].color + '">' + esc(CATS[cat].label) + '</span>';

  function emptyState(title, text, buttons, art) {
    return '<div class="glass empty"><div class="art">' + TM.icon(art || 'radar', 120) + '</div><h2>' + esc(title) + '</h2><p>' + esc(text) +
      '</p><div class="acts">' + (buttons || '') + '</div></div>';
  }
  const noScanState = () => emptyState(
    'No scan data yet',
    'Open any website in another tab and let it load. TraceMe will list the domains that page connects to. Pages that were already open need a reload. You can also open the bundled test page or preview the simulated demo.',
    '<button class="btn primary" data-act="openDemoSite">' + TM.icon('external', 16) + 'Open test page</button>' +
    '<button class="btn" data-act="mode" data-mode="demo">' + TM.icon('play', 16) + 'Preview simulated demo</button>');

  function head(title, sub, acts) {
    return '<div class="view-head"><div><h1>' + esc(title) + '</h1>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
      (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div>';
  }

  function statusFor(scan) {
    if (!scan) return 'off';
    if (state.mode === 'demo') return 'simulated';
    return A.scanStatus(scan, state.active, state.settings.paused);
  }

  function statusLabel(e, simulated) {
    if (e.s === 'o') return { t: (e.c || 200) + ' OK', c: 'st-ok' };
    if (e.s === 'h') return { t: 'HTTP ' + e.c, c: 'st-bad' };
    if (e.s === 'x') return { t: 'Failed: ' + (e.er || 'error'), c: 'st-bad' };
    if (e.s === 'r') return { t: 'Redirected', c: 'st-mute' };
    if (e.s === 'a') return { t: 'Cancelled', c: 'st-mute' };
    if (!simulated && Date.now() - e.t > 60000) return { t: 'No status recorded', c: 'st-mute' };
    return { t: 'Pending', c: 'st-pend' };
  }

  function domainRow(d) {
    return '<tr><td class="host">' + esc(d.host) + '</td><td>' + chip(d.category) + '</td>' +
      '<td class="small">' + esc(A.matchLabel(d.info)) + '</td><td class="num">' + d.n + '</td>' +
      '<td class="why">' + esc(d.info.reason) + '</td></tr>';
  }
  function domainTable(list) {
    return '<div class="tablewrap"><table><thead><tr><th>Domain</th><th>Category</th><th>How it was matched</th><th class="num">Requests</th><th>Why this category</th></tr></thead><tbody>' +
      list.map(domainRow).join('') + '</tbody></table></div>';
  }

  function glossary() {
    const g = (t, body) => '<details class="gl"><summary>' + esc(t) + '</summary><p>' + body + '</p></details>';
    return '<section class="glass panel" style="margin-top:16px"><h2>Privacy insights <span class="sub">plain-language glossary</span></h2>' +
      g('Observed connections vs. classifications', 'An <b>observed connection</b> is a fact: your browser made a request to a domain while TraceMe was active. A <b>classification</b> is TraceMe\'s rule-based label for that domain, taken from a small built-in list. A label describes what the domain is commonly used for. It does not describe what was sent.') +
      g('What is a first-party domain?', esc(A.explain('first_party')) + ' Detection is name-based, so a site\'s separate brand or CDN domains can appear as third-party.') +
      g('What is a third-party domain?', 'Any domain whose registrable name differs from the website you opened. Fonts, video players, payment forms, analytics and ads are typical examples. Third-party is a description, not a verdict.') +
      g('Why is a domain labelled Advertising or Analytics?', 'Because it matches an entry in the built-in list (see "Why this category" on each domain). ' + esc(A.explain('advertising')) + ' ' + esc(A.explain('analytics'))) +
      g('What is a known tracker match?', 'TraceMe counts a domain as a <b>known tracker match</b> when it is listed as analytics, advertising or a tracking pixel. A match means the domain is commonly used for measurement or ad delivery. It does not prove that personal data was collected, sold or shared.') +
      g('What does Unknown mean?', esc(A.explain('unknown'))) +
      g('What TraceMe cannot see', 'HTTPS hides the content of requests. TraceMe sees only the host, resource type, method and status that Chrome reports, so it cannot tell what data was sent or whether a script collected anything.') +
      '</section>';
  }

  // ---------------------------------------------------------------------------
  // Views
  // ---------------------------------------------------------------------------
  function viewOverview(scan, a) {
    if (!scan) return head('Overview', 'A summary of the website you are currently scanning.') + noScanState();
    const st = statusFor(scan);
    const stat = (ico, num, lbl, cls) => '<div class="glass stat ' + (cls || '') + '">' + TM.icon(ico, 22) + '<div class="num">' + num + '</div><div class="lbl">' + lbl + '</div></div>';
    const catRows = CAT_ORDER.filter((k) => a.categories[k].domains);
    const feed = scan.feed.slice(-8).reverse();
    const tpPct = a.total ? Math.round((a.thirdPartyRequests / a.total) * 100) : 0;
    const four = (t, big, txt) => '<div class="four"><div class="t">' + t + '</div><div class="b">' + big + '</div><div class="d">' + txt + '</div></div>';
    return head('Overview', 'A plain-language summary of the connections observed while this page loaded.',
        '<button class="btn" data-act="report">' + TM.icon('download', 16) + 'Privacy report</button>') +
      '<section class="glass hero"><div><div class="label">Current website</div><div class="hero-site mono">' + esc(scan.site) + '</div>' +
      '<div class="muted small">Started ' + U.dateTime(scan.startedAt) + ' · ' + (scan.endedAt ? 'ended ' + U.time(scan.endedAt) : 'last activity ' + U.time(scan.lastAt)) +
      ' · ' + U.duration((scan.endedAt || scan.lastAt) - scan.startedAt) + '</div></div>' +
      '<span class="pill ' + (st === 'live' ? 'live' : st === 'simulated' ? 'sim' : st === 'paused' ? 'paused' : 'off') + '"><span class="dot"></span>' +
      (st === 'simulated' ? 'Simulated' : st === 'live' ? 'Live' : st === 'paused' ? 'Paused' : 'Finished') + '</span></section>' +
      '<section class="grid stats">' +
      stat('live', a.total, 'Requests observed') + stat('map', a.uniqueDomains, 'Unique domains') +
      stat('external', a.thirdPartyDomains, 'Third-party domains', 'amber') + stat('trackers', a.trackerDomains, 'Known tracker matches', 'warn') + '</section>' +
      '<section class="glass panel" style="margin-bottom:16px"><h2>What this scan shows <span class="sub">four different things, kept separate</span></h2><div class="fours">' +
      four('Observed connections', a.total + ' requests', 'Facts reported by Chrome: ' + U.plural(a.uniqueDomains, 'domain') + ' contacted, ' + tpPct + '% of requests to third parties.') +
      four('Rule-based classifications', a.classifiedDomains + ' of ' + a.uniqueDomains, 'Domains that matched the same site or an entry in the built-in list (' + T.ruleCount() + ' entries).') +
      four('Known tracker matches', String(a.trackerDomains), 'Domains listed as analytics, advertising or tracker. A match is not proof of data collection.') +
      four('Unknown / unclassified', String(a.unknownDomains), 'External domains not in the list. Unknown does not mean harmful.') +
      '</div></section>' +
      '<section class="grid two">' +
      '<div class="glass panel"><h2>Domain categories <span class="sub">' + a.uniqueDomains + ' domains</span></h2>' +
      '<div class="stack">' + catRows.map((k) => '<span title="' + esc(CATS[k].label) + '" style="width:' + (a.categories[k].domains / a.uniqueDomains * 100) + '%;background:' + CATS[k].color + '"></span>').join('') + '</div>' +
      '<div class="catlist">' + (catRows.map((k) => '<div class="catrow">' + chip(k) + '<span class="muted small">' + esc(CATS[k].short) + '</span><span class="n">' +
        U.plural(a.categories[k].domains, 'domain') + ' · ' + a.categories[k].requests + ' req</span></div>').join('') || '<div class="empty-sm">No domains observed yet.</div>') + '</div></div>' +
      '<div class="glass panel"><h2>Observations</h2><ul class="obs">' + a.observations.map((o) => '<li class="' + o.tone + '">' + esc(o.text) + '</li>').join('') + '</ul></div></section>' +
      '<section class="glass panel"><h2>Latest connections</h2><div class="list">' +
      (feed.map((e) => { const info = a.byHost[e.h] ? a.byHost[e.h].info : T.classify(e.h, scan.site); return '<div class="item"><span class="when">' + U.time(e.t) + '</span><span class="host">' + esc(e.h) + '</span>' + chip(info.category) + '</div>'; }).join('') ||
        '<div class="empty-sm">Nothing observed yet.</div>') + '</div></section>';
  }

  function viewLiveShell() {
    return head('Live Scan', 'Every request the browser made for this page, newest first. Only the domain, type, method and status are kept. URLs, paths and queries are never stored.') +
      '<section class="glass panel"><div class="filters">' +
      '<input type="search" id="fq" placeholder="Filter by domain..." aria-label="Filter by domain" value="' + esc(state.filters.q) + '">' +
      '<select id="fparty" aria-label="Party filter"><option value="all">All connections</option><option value="third">Third-party only</option><option value="first">First-party only</option></select>' +
      '<select id="fcat" aria-label="Category filter"><option value="all">All categories</option>' +
      CAT_ORDER.map((k) => '<option value="' + k + '">' + esc(CATS[k].label) + '</option>').join('') + '</select>' +
      '<span id="feedCount" class="muted small" role="status"></span></div>' +
      '<div class="tablewrap"><table><thead><tr><th>Time</th><th>Domain</th><th>Category</th><th>Type</th><th>Method</th><th>Party</th><th>Status</th></tr></thead>' +
      '<tbody id="feedRows"></tbody></table></div>' +
      '<p class="note" id="feedNote"></p></section>';
  }

  function updateLive(scan, a) {
    const rows = $('feedRows');
    if (!rows) return;
    $('fparty').value = state.filters.party;
    $('fcat').value = state.filters.cat;
    if (!scan) { rows.innerHTML = '<tr><td colspan="7"><div class="empty-sm">No scan selected. Load a website, or switch to Demo.</div></td></tr>'; $('feedCount').textContent = ''; $('feedNote').textContent = ''; return; }
    const q = state.filters.q.trim().toLowerCase();
    const hid = hiddenSettings();
    const list = scan.feed.slice().reverse().filter((e) => {
      const info = a.byHost[e.h] ? a.byHost[e.h].info : T.classify(e.h, scan.site);
      e._info = info;
      if (hid.has(info.category)) return false;
      if (q && e.h.indexOf(q) === -1) return false;
      if (state.filters.party === 'third' && info.firstParty) return false;
      if (state.filters.party === 'first' && !info.firstParty) return false;
      if (state.filters.cat !== 'all' && info.category !== state.filters.cat) return false;
      return true;
    });
    rows.innerHTML = list.map((e) => {
      const st = statusLabel(e, state.mode === 'demo');
      return '<tr><td class="mono">' + U.time(e.t) + '</td><td class="host">' + esc(e.h) + '</td><td>' + chip(e._info.category) + '</td><td>' + esc(e.ty) +
        '</td><td>' + esc(e.m) + '</td><td><span class="party ' + (e._info.firstParty ? 'first' : 'third') + '">' + (e._info.firstParty ? 'First-party' : 'Third-party') +
        '</span></td><td class="' + st.c + '">' + esc(st.t) + '</td></tr>';
    }).join('') || '<tr><td colspan="7"><div class="empty-sm">No requests match the current filters.</div></td></tr>';
    $('feedCount').textContent = list.length + ' shown';
    const hidN = hid.size ? ' ' + hid.size + ' hidden categor' + (hid.size === 1 ? 'y' : 'ies') + ' (Settings).' : '';
    $('feedNote').textContent = 'The feed keeps the most recent ' + S.LIMITS.MAX_FEED + ' requests (' + scan.feed.length + ' held, ' + scan.total + ' observed in total). Domain totals elsewhere are complete.' + hidN;
  }

  // ----- Data flow map -----
  const MAP_W = 1000, MAP_H = 720;

  function mapHiddenSet() {
    const h = hiddenSettings();
    for (const c of state.mapHidden) h.add(c);
    return h;
  }

  function graphSvg(scan, a) {
    const cx = 500, cy = 360;
    const hidden = mapHiddenSet();
    const siteHost = T.normalizeHost(scan.site);
    const centerData = a.byHost[siteHost] || null;
    const first = a.domains.filter((d) => d.firstParty && d.host !== siteHost && !hidden.has('first_party'));
    let third = a.domains.filter((d) => !d.firstParty && !hidden.has(d.category));
    const MAX = 80;
    const extra = Math.max(0, third.length - MAX);
    if (extra) third = third.slice(0, MAX);
    third.sort((x, y) => CATS[x.category].order - CATS[y.category].order || y.n - x.n);
    const q = state.map.q.trim().toLowerCase();
    const matches = (h) => !q || h.indexOf(q) !== -1;

    const sel = state.selNode || (centerData ? siteHost : null);
    const nodes = [];
    first.forEach((d, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * (i + 0.5)) / Math.max(first.length, 1);
      nodes.push({ d: d, x: cx + Math.cos(ang) * 120, y: cy + Math.sin(ang) * 120, ang: ang, r: 120, inner: true });
    });
    const n = third.length;
    const rings = n <= 12 ? [255] : n <= 36 ? [225, 290] : [195, 245, 297];
    third.forEach((d, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * (i + 0.5)) / n;
      const r = rings[i % rings.length];
      nodes.push({ d: d, x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, ang: ang, r: r });
    });
    const labelTop = new Set(a.domains.slice().sort((x, y) => y.n - x.n).slice(0, 24).map((d) => d.host));

    let edges = '', ns = '';
    let shown = 0;
    for (const nd of nodes) {
      const d = nd.d, col = CATS[d.category].color;
      const hit = matches(d.host);
      if (q && hit) shown++;
      const mx = (cx + nd.x) / 2, my = (cy + nd.y) / 2;
      const px = -(nd.y - cy) * 0.07, py = (nd.x - cx) * 0.07;
      const w = 1 + Math.min(3, Math.log2(d.n + 1) / 1.6);
      edges += '<path class="edge' + (sel === d.host ? ' sel' : '') + (hit ? '' : ' dim') + '" d="M' + cx + ' ' + cy + ' Q' + (mx + px).toFixed(1) + ' ' + (my + py).toFixed(1) + ' ' + nd.x.toFixed(1) + ' ' + nd.y.toFixed(1) +
        '" stroke="' + col + '" stroke-opacity="' + (d.category === 'unknown' ? 0.4 : 0.55) + '" stroke-width="' + w.toFixed(1) + '"' + (d.category === 'unknown' ? ' stroke-dasharray="5 6"' : '') + '/>';
      const rr = 6 + Math.min(12, Math.sqrt(d.n) * 1.7);
      const showLabel = nd.inner ? sel === d.host : (nodes.length <= 40 || labelTop.has(d.host) || sel === d.host || (q && hit));
      const cs = Math.cos(nd.ang);
      const anchor = cs > 0.2 ? 'start' : cs < -0.2 ? 'end' : 'middle';
      const lx = Math.cos(nd.ang) * (rr + 8), ly = Math.sin(nd.ang) * (rr + 12) + 4;
      const lab = d.host.length > 26 ? d.host.slice(0, 25) + '…' : d.host;
      ns += '<g class="node' + (sel === d.host ? ' sel' : '') + (hit ? (q ? ' hit' : '') : ' dim') + '" data-host="' + esc(d.host) + '" tabindex="0" role="button" aria-label="' + esc(d.host + ', ' + CATS[d.category].label + ', ' + d.n + ' requests') +
        '" transform="translate(' + nd.x.toFixed(1) + ' ' + nd.y.toFixed(1) + ')"><title>' + esc(d.host + ' · ' + CATS[d.category].label + ' · ' + d.n + ' requests') + '</title><circle class="halo" r="' + (rr + 7) + '" fill="' + col + '" opacity=".14"/>' +
        '<circle class="core" r="' + rr.toFixed(1) + '" fill="#0b1236" stroke="' + col + '" stroke-width="2"' + (d.category === 'unknown' ? ' stroke-dasharray="3 3"' : '') + '/>' +
        '<circle r="' + (rr * 0.38).toFixed(1) + '" fill="' + col + '"/><circle class="ring" r="' + (rr + 6) + '"/>' +
        (showLabel ? '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + anchor + '">' + esc(lab) + '</text>' : '') + '</g>';
    }
    const csel = centerData ? ' data-host="' + esc(siteHost) + '"' : '';
    const label = siteHost.length > 30 ? siteHost.slice(0, 29) + '…' : siteHost;
    const center =
      '<g class="center-pulse"><circle cx="' + cx + '" cy="' + cy + '" r="52" fill="none" stroke="#22d3ee" stroke-opacity=".5"/></g>' +
      '<g class="node' + (sel === siteHost ? ' sel' : '') + '"' + csel + (centerData ? ' tabindex="0" role="button"' : '') + ' aria-label="Website ' + esc(siteHost) + '">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="50" fill="url(#cg)" stroke="#60a5fa" stroke-width="2.5"/><circle class="ring" cx="' + cx + '" cy="' + cy + '" r="58"/>' +
      '<image href="icons/logo-256.png" x="' + (cx - 30) + '" y="' + (cy - 30) + '" width="60" height="60"/>' +
      '<rect x="' + (cx - 100) + '" y="' + (cy + 62) + '" width="200" height="26" rx="13" fill="#0b1236" stroke="#60a5fa" stroke-opacity=".6"/>' +
      '<text x="' + cx + '" y="' + (cy + 79) + '" text-anchor="middle" style="fill:#fff;font-size:12.5px;font-weight:700">' + esc(label) + '</text></g>';
    const m = state.map;
    const svg = '<svg id="mapSvg" viewBox="0 0 ' + MAP_W + ' ' + MAP_H + '" role="group" aria-label="Data flow map for ' + esc(scan.site) + '">' +
      '<defs><radialGradient id="cg"><stop offset="0" stop-color="#1e3a8a"/><stop offset="1" stop-color="#0b1236"/></radialGradient></defs>' +
      '<g id="mapVp" transform="translate(' + m.x.toFixed(1) + ' ' + m.y.toFixed(1) + ') scale(' + m.k.toFixed(3) + ')">' +
      '<g fill="none" stroke="#82a5ff" stroke-opacity=".08"><circle cx="' + cx + '" cy="' + cy + '" r="120"/><circle cx="' + cx + '" cy="' + cy + '" r="225"/><circle cx="' + cx + '" cy="' + cy + '" r="295"/></g>' +
      edges + center + ns + '</g></svg>';
    return { html: svg + (extra ? '<p class="note" style="padding:0 12px 10px">Showing the ' + MAX + ' busiest external domains. ' + extra + ' more are hidden to keep the map readable. See Live Scan or Trackers for the full list.</p>' : ''),
      matches: shown, drawn: nodes.length, hiddenCount: hidden.size };
  }

  function detailHtml(scan, a) {
    const host = state.selNode || (a.byHost[T.normalizeHost(scan.site)] ? T.normalizeHost(scan.site) : null);
    const d = host && a.byHost[host];
    if (!d) return '<div class="glass detail"><div class="label muted small">Node details</div><p class="note">Select a node on the map to see what was observed for that domain.</p></div>';
    const kv = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';
    const types = Object.keys(d.types).map((t) => esc(t) + ' ×' + d.types[t]).join(', ') || '-';
    const methods = Object.keys(d.methods).map((m) => esc(m) + ' ×' + d.methods[m]).join(', ') || '-';
    return '<div class="glass detail"><div class="label muted small">Selected node</div><h3>' + esc(d.host) + '</h3>' + chip(d.category) +
      '<div class="sect">Observed</div><dl class="kv">' + kv('Requests', d.n) + kv('Succeeded / failed', d.ok + ' / ' + d.err) + kv('Resource types', types) + kv('Methods', methods) +
      kv('First seen', U.time(d.first)) + kv('Last seen', U.time(d.last)) + '</dl>' +
      '<div class="sect">Classification (rule-based)</div><dl class="kv">' + kv('Party', d.firstParty ? 'First-party' : 'Third-party') + kv('Match', esc(A.matchLabel(d.info))) +
      kv('Known tracker match', T.isTrackingCategory(d.category) ? 'Yes' : 'No') + '</dl>' +
      '<div class="exp-l">' + esc(A.explain(d.category)) + '</div><div class="why"><b>Why this category:</b> ' + esc(d.info.reason) + '</div>' +
      '<p class="note">A connection does not show what data was sent, only that the browser contacted this domain.</p></div>';
  }

  function mapShell() {
    return head('Data Flow Map', 'Each line is a domain your browser actually contacted while loading this page. Node size reflects request count. Select a node to inspect it.') +
      '<div class="maptools"><input type="search" id="mq" placeholder="Search domains on the map..." aria-label="Search domains on the map" value="' + esc(state.map.q) + '">' +
      '<span id="mqCount" class="muted small" role="status"></span>' +
      '<div class="zoom" role="group" aria-label="Zoom"><button class="btn sm" data-act="mapZoomOut" aria-label="Zoom out">&minus;</button>' +
      '<button class="btn sm" data-act="mapReset" aria-label="Reset view">Reset</button><button class="btn sm" data-act="mapZoomIn" aria-label="Zoom in">+</button></div></div>' +
      '<div class="legend" id="legendHost" role="group" aria-label="Category filters"></div>' +
      '<div class="mapgrid"><div class="glass graph" id="graphHost"></div><div id="detailHost"></div></div>' +
      '<p class="note">Scroll to zoom, drag to pan. Dashed lines and nodes are domains the list has no information about. Colours come from the built-in rule list, not from a safety assessment.</p>';
  }

  function updateMap(scan, a) {
    const g = graphSvg(scan, a);
    $('graphHost').innerHTML = g.html;
    $('detailHost').innerHTML = detailHtml(scan, a);
    $('legendHost').innerHTML = CAT_ORDER.filter((k) => a.categories[k].domains).map((k) => {
      const off = state.mapHidden.has(k) || hiddenSettings().has(k);
      return '<button class="chip' + (off ? ' off' : '') + '" style="--c:' + CATS[k].color + '" data-act="legend" data-cat="' + k + '" aria-pressed="' + (!off) + '" title="Show or hide ' + esc(CATS[k].label) + '">' +
        esc(CATS[k].label) + ' · ' + a.categories[k].domains + '</button>';
    }).join('');
    const q = state.map.q.trim();
    $('mqCount').textContent = q ? g.matches + ' of ' + g.drawn + ' match' : g.drawn + ' external/related domains drawn';
  }

  function applyMapTransform() {
    const vp = $('mapVp');
    if (vp) vp.setAttribute('transform', 'translate(' + state.map.x.toFixed(1) + ' ' + state.map.y.toFixed(1) + ') scale(' + state.map.k.toFixed(3) + ')');
  }
  function zoomAt(factor, px, py) { // px,py in svg user units
    const m = state.map;
    const k = Math.min(4, Math.max(0.5, m.k * factor));
    const f = k / m.k;
    m.x = px - (px - m.x) * f;
    m.y = py - (py - m.y) * f;
    m.k = k;
    applyMapTransform();
  }
  function svgPoint(svg, ev) {
    const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }

  function viewMapEmpty(scan, a) {
    if (!scan) return head('Data Flow Map', 'The website at the centre, and every external domain it connected to.') + noScanState();
    return head('Data Flow Map', '') + emptyState('Waiting for connections', 'No requests have been observed for this scan yet. The map only draws connections that were actually observed.');
  }

  function viewTrackers(scan, a) {
    if (!scan) return head('Trackers', 'Domains that match the built-in starter list.') + noScanState() + glossary();
    const known = a.domains.filter((d) => T.isTrackingCategory(d.category));
    const social = a.domains.filter((d) => d.category === 'social');
    const unknown = a.domains.filter((d) => d.category === 'unknown');
    return head('Trackers', 'Known tracking-related domains seen on ' + scan.site + ', and why each one was classified that way.') +
      '<section class="glass panel"><h2>Known tracker matches <span class="sub">analytics + advertising + known trackers · ' + known.length + '</span></h2>' +
      '<div class="callout">These domains match entries in TraceMe\'s small starter list (' + T.ruleCount() + ' entries). A match means the domain is commonly used for measurement or advertising. It does not prove that your personal data was collected, shared or sold.</div>' +
      (known.length ? domainTable(known) : '<div class="empty-sm">No known tracker domains were observed in this scan.</div>') + '</section>' +
      (social.length ? '<section class="glass panel" style="margin-top:16px"><h2>Social media domains <span class="sub">' + social.length + '</span></h2>' + domainTable(social) + '</section>' : '') +
      '<section class="glass panel" style="margin-top:16px"><h2>Unclassified domains <span class="sub">' + unknown.length + '</span></h2>' +
      '<div class="callout unk">These external domains are not in the classification list. <b>Unknown does not mean harmful</b> and it does not mean tracker. TraceMe simply has no information about them.</div>' +
      (unknown.length ? domainTable(unknown) : '<div class="empty-sm">Every external domain in this scan is in the classification list.</div>') + '</section>' + glossary();
  }

  function realScans() { return state.scans.filter((s) => s.total > 0); }

  function viewFootprint() {
    if (state.mode === 'demo') {
      return head('Digital Footprint', 'Totals across the scans stored on this device.') +
        emptyState('Simulated data is never stored', 'Demo Mode does not create or mix with stored data. Switch to Live scan to see totals from your real scans.', '<button class="btn primary" data-act="mode" data-mode="live">Back to live scans</button>', 'footprint');
    }
    const scans = realScans();
    if (!scans.length) {
      return head('Digital Footprint', 'Totals across the scans stored on this device.') +
        emptyState('Your footprint is empty', 'Totals appear here after you browse with TraceMe active. Nothing is stored for pages loaded before installing or while paused.',
          '<button class="btn primary" data-act="openDemoSite">' + TM.icon('external', 16) + 'Open test page</button>', 'footprint');
    }
    const hosts = new Map();
    let trackerHits = 0;
    const catTotals = {};
    for (const s of scans) {
      const a = analyzeCached(s);
      trackerHits += a.trackerDomains;
      for (const d of a.domains) {
        catTotals[d.category] = (catTotals[d.category] || 0) + 1;
        if (d.firstParty) continue;
        const h = hosts.get(d.host) || { host: d.host, category: d.category, sites: new Set(), n: 0 };
        h.sites.add(T.registrableDomain(s.site)); h.n += d.n; hosts.set(d.host, h);
      }
    }
    const top = [...hosts.values()].sort((x, y) => y.sites.size - x.sites.size || y.n - x.n).slice(0, 10);
    return head('Digital Footprint', 'Totals across the ' + scans.length + ' scans stored on this device (capped at ' + S.LIMITS.MAX_SCANS + '). Counts reflect observed connections only.') +
      '<section class="grid stats"><div class="glass stat">' + TM.icon('footprint', 22) + '<div class="num">' + scans.length + '</div><div class="lbl">Scans stored</div></div>' +
      '<div class="glass stat amber">' + TM.icon('external', 22) + '<div class="num">' + hosts.size + '</div><div class="lbl">Distinct third-party domains</div></div>' +
      '<div class="glass stat warn">' + TM.icon('trackers', 22) + '<div class="num">' + trackerHits + '</div><div class="lbl">Known tracker matches (all scans)</div></div></section>' +
      '<section class="grid two"><div class="glass panel"><h2>Most widespread third-party domains <span class="sub">by number of scanned sites</span></h2><div class="list">' +
      top.map((h) => '<div class="item"><span class="host">' + esc(h.host) + '</span>' + chip(h.category) + '<span class="muted small">' + U.plural(h.sites.size, 'site') + ' · ' + h.n + ' req</span></div>').join('') + '</div></div>' +
      '<div class="glass panel"><h2>Domains by category <span class="sub">across all stored scans</span></h2><div class="catlist">' +
      CAT_ORDER.filter((k) => catTotals[k]).map((k) => '<div class="catrow">' + chip(k) + '<span class="muted small">' + esc(CATS[k].short) + '</span><span class="n">' + catTotals[k] + '</span></div>').join('') +
      '</div><p class="note">A domain seen in several scans is counted once per scan.</p></div></section>';
  }

  function viewHistory() {
    if (state.mode === 'demo') {
      return head('Scan History', 'Scans stored on this device.') +
        emptyState('Simulated data is never stored', 'Demo Mode does not save anything. Switch to Live scan to see stored history.', '<button class="btn primary" data-act="mode" data-mode="live">Back to live scans</button>', 'footprint');
    }
    const scans = realScans();
    if (!scans.length) {
      return head('Scan History', 'Scans stored on this device.') +
        emptyState('No stored scans', 'Each page you load while TraceMe is active is saved here as a short summary. Nothing is stored while scanning is paused.',
          '<button class="btn primary" data-act="openDemoSite">' + TM.icon('external', 16) + 'Open test page</button>', 'footprint');
    }
    const cards = scans.map((s) => {
      const a = analyzeCached(s);
      const st = A.scanStatus(s, state.active, state.settings.paused);
      return '<div class="glass scancard"><div><div class="site">' + esc(s.site) + '</div><div class="meta">' + U.dateTime(s.startedAt) + ' · ' + U.duration((s.endedAt || s.lastAt) - s.startedAt) +
        (st === 'live' ? ' · <span style="color:var(--green)">live</span>' : '') + '</div>' +
        '<div class="nums"><span><b>' + a.total + '</b>requests</span><span><b>' + a.uniqueDomains + '</b>domains</span><span><b>' + a.thirdPartyDomains + '</b>third-party</span><span><b>' + a.trackerDomains + '</b>known trackers</span></div></div>' +
        '<div class="acts"><button class="btn sm" data-act="viewScan" data-id="' + esc(s.id) + '">' + TM.icon('overview', 14) + 'Open</button>' +
        '<button class="btn sm" data-act="report" data-id="' + esc(s.id) + '">' + TM.icon('download', 14) + 'Report</button>' +
        '<button class="btn sm danger" data-act="deleteScan" data-id="' + esc(s.id) + '">' + TM.icon('trash', 14) + 'Delete</button></div></div>';
    });
    return head('Scan History', scans.length + ' of ' + S.LIMITS.MAX_SCANS + ' stored scans. Only domains, counters and the latest ' + S.LIMITS.MAX_FEED + ' request records per scan are kept, locally.',
        '<button class="btn danger" data-act="clearAll">' + TM.icon('trash', 16) + 'Clear scan history</button>') + cards.join('');
  }

  function viewSettings() {
    const paused = state.settings.paused;
    const hid = hiddenSettings();
    const scan = state.mode === 'live' ? currentScan() : null;
    return head('Settings', 'Control monitoring and learn exactly what TraceMe can and cannot see.') +
      '<section class="glass panel"><h2>Monitoring and data</h2>' +
      '<div class="setrow"><div><div class="t">Scanning is ' + (paused ? 'paused' : 'active') + '</div><div class="d">While paused, no new requests are recorded and open scans are closed. Pausing does not delete anything.</div></div>' +
      '<button class="btn" data-act="pause">' + TM.icon(paused ? 'play' : 'pause', 16) + (paused ? 'Resume scanning' : 'Pause scanning') + '</button></div>' +
      '<div class="setrow"><div><div class="t">Clear current scan</div><div class="d">' + (scan ? 'Deletes the scan shown in the dashboard (' + esc(scan.site) + ').' : 'No scan is selected.') + '</div></div>' +
      '<button class="btn" data-act="clearCurrent"' + (scan ? '' : ' disabled') + '>' + TM.icon('trash', 16) + 'Clear current scan</button></div>' +
      '<div class="setrow"><div><div class="t">Clear stored scan history</div><div class="d">Deletes every stored scan (' + state.scans.length + ' now). This cannot be undone.</div></div>' +
      '<button class="btn danger" data-act="clearAll">' + TM.icon('trash', 16) + 'Clear scan history</button></div>' +
      '<div class="setrow"><div><div class="t">Storage used</div><div class="d" id="bytes">Calculating...</div></div></div></section>' +
      '<section class="glass panel" style="margin-top:16px"><h2>Category visibility <span class="sub">display only</span></h2>' +
      '<p class="note" style="margin:-6px 0 10px">Hidden categories are not drawn on the Data Flow Map and are not listed in Live Scan. Scanning, counts and reports still include them.</p>' +
      '<div class="checks">' + CAT_ORDER.map((k) => '<label class="check"><input type="checkbox" data-cat-vis="' + k + '"' + (hid.has(k) ? '' : ' checked') + '> ' + chip(k) + '</label>').join('') + '</div></section>' +
      '<section class="grid two" style="margin-top:16px"><div class="glass panel"><h2>Permissions, and why</h2><dl class="perm">' +
      '<dt>webRequest</dt><dd>Observe (never block or change) request metadata: host, resource type, method and status.</dd>' +
      '<dt>storage</dt><dd>Keep scan summaries and your settings on this device.</dd>' +
      '<dt>http(s) sites</dt><dd>Chrome only delivers request events for sites the extension can access, so TraceMe asks for http and https access. You can limit this in chrome://extensions, under TraceMe, Site access.</dd></dl>' +
      '<p class="note">Not requested: tabs, cookies, history, bookmarks, downloads. TraceMe has no content scripts and cannot read page content.</p></div>' +
      '<div class="glass panel"><h2>Privacy information</h2><ul class="bullets">' +
      '<li>Scan data is stored in chrome.storage.local on this device. TraceMe sends nothing to any server and has no analytics of its own.</li>' +
      '<li>For each scan it stores the website\'s host name, domains contacted, counters, and the latest request records (host, type, method, status). That is a record of sites you visited, so you can clear it at any time.</li>' +
      '<li>It never stores full URLs, query strings, cookies, passwords, form data or page content.</li>' +
      '<li>It cannot see inside encrypted traffic, so it cannot tell what data was sent.</li>' +
      '<li>A third-party connection is not proof that your data was shared or sold.</li>' +
      '<li>Classification uses a small starter list (' + T.ruleCount() + ' entries, v' + T.LIST_VERSION + '). Many domains show as Unknown.</li>' +
      '<li>Chrome blocks extensions from some pages (chrome://, Web Store). Incognito must be enabled manually in chrome://extensions.</li></ul></div></section>' +
      '<section class="glass panel" style="margin-top:16px"><h2>Version</h2><div class="setrow"><div><div class="t">TraceMe ' + esc(VERSION) + '</div><div class="d">Classification list v' + esc(T.LIST_VERSION) + ' (' + T.ruleCount() + ' entries). Simulated demo data is labelled SIMULATED and never stored.</div></div></div></section>';
  }

  function viewAbout() {
    return head('About TraceMe', 'Your Data. Your Trail.') +
      '<section class="glass hero about"><img src="icons/logo-256.png" alt="TraceMe logo" width="84" height="84"><div>' +
      '<div class="hero-site">Trace<b class="grad">Me</b></div><div class="muted">Version ' + esc(VERSION) + '</div>' +
      '<div class="credit">Developed by Muhammad Fozan</div></div></section>' +
      '<section class="grid two"><div class="glass panel"><h2>What TraceMe does</h2><ul class="bullets">' +
      '<li>Shows which domains your browser connects to when a page loads, as a live feed and an interactive map.</li>' +
      '<li>Labels each domain using a small, readable rule list: first-party, advertising, analytics, known tracker, social, CDN / cloud, other third party, or unknown.</li>' +
      '<li>Explains every label, and keeps what was observed separate from how it was classified.</li></ul></div>' +
      '<div class="glass panel"><h2>What it does not do</h2><ul class="bullets">' +
      '<li>It does not block, modify or delay any request.</li>' +
      '<li>It does not read page content, passwords, messages or form fields.</li>' +
      '<li>It cannot see the content of encrypted traffic or prove that data was collected, sold or shared.</li>' +
      '<li>It does not upload anything. There are no accounts and no remote code.</li></ul></div></section>' +
      '<section class="glass panel" style="margin-top:16px"><h2>Experimental and simulated features</h2><ul class="bullets">' +
      '<li><b>Simulated demo</b> (EXPERIMENTAL): a fictional website with fictional numbers, always labelled SIMULATED and never stored.</li>' +
      '<li><b>Test page</b>: a bundled page that, only when you open it, requests a few public files from well-known analytics, advertising and CDN hosts so there is something real to observe.</li></ul></section>';
  }

  function viewLoading() {
    return '<div class="glass empty" role="status" aria-live="polite"><div class="spinner" aria-hidden="true"></div><h2>Loading scan data</h2><p>Reading scans stored on this device...</p></div>';
  }
  function viewError() {
    return emptyState('Could not read scan data', 'TraceMe was unable to read its local storage. ' + (state.error || '') + ' Try again. If this keeps happening, reload the extension from chrome://extensions.',
      '<button class="btn primary" data-act="retry">' + TM.icon('refresh', 16) + 'Try again</button>', 'info');
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  function renderChrome(scan) {
    $('nav').innerHTML = VIEWS.map((v) => '<button data-act="nav" data-view="' + v[0] + '" class="' + (state.view === v[0] ? 'active' : '') + '"' + (state.view === v[0] ? ' aria-current="page"' : '') + '>' + TM.icon(v[2], 19) + '<span class="txt">' + v[1] + '</span></button>').join('');
    $('modeLive').classList.toggle('on', state.mode === 'live');
    $('modeLive').setAttribute('aria-pressed', String(state.mode === 'live'));
    $('modeDemo').classList.toggle('on', state.mode === 'demo');
    $('modeDemo').setAttribute('aria-pressed', String(state.mode === 'demo'));
    $('banner').classList.toggle('hidden', state.mode !== 'demo');
    $('consentBanner').classList.toggle('hidden', state.mode === 'demo' || state.loading || state.settings.consent);
    $('replayBtn').innerHTML = TM.icon('refresh', 14) + 'Replay demonstration';
    $('closeDlgBtn').innerHTML = TM.icon('close', 14);
    $('copyBtn').innerHTML = TM.icon('copy', 16) + 'Copy report';
    $('downloadBtn').innerHTML = TM.icon('download', 16) + 'Download .txt';

    const sel = $('scanSelect');
    let optSig;
    if (state.mode === 'demo') {
      optSig = 'demo';
      if (sel.dataset.sig !== optSig) { sel.innerHTML = '<option>' + esc(TM.demo.SITE) + ' (SIMULATED)</option>'; sel.disabled = true; sel.dataset.sig = optSig; }
    } else {
      const act = activeIds();
      const opts = state.scans.filter((s) => s.total > 0 || act.has(s.id));
      optSig = opts.map((s) => s.id + ':' + (act.has(s.id) ? 1 : 0)).join(',') + '|' + (scan ? scan.id : '');
      if (sel.dataset.sig !== optSig) {
        sel.innerHTML = opts.length ? opts.map((s) => '<option value="' + esc(s.id) + '"' + (scan && scan.id === s.id ? ' selected' : '') + '>' +
          (act.has(s.id) ? '● ' : '') + esc(s.site) + ' · ' + U.time(s.startedAt) + '</option>').join('') : '<option>No scans yet</option>';
        sel.disabled = !opts.length; sel.dataset.sig = optSig;
      }
    }
    const st = statusFor(scan);
    const p = $('statusPill');
    p.className = 'pill ' + (state.settings.paused && state.mode === 'live' ? 'paused' : st === 'live' ? 'live' : st === 'simulated' ? 'sim' : 'off');
    $('statusText').textContent = state.mode === 'demo' ? 'Simulated' : !state.settings.consent ? 'Awaiting consent' : state.settings.paused ? 'Paused' : st === 'live' ? 'Monitoring' : st === 'finished' ? 'Finished scan' : 'Idle';
    $('pauseBtn').innerHTML = TM.icon(state.settings.paused ? 'play' : 'pause', 14) + (state.settings.paused ? 'Resume scanning' : 'Pause scanning');
    $('pauseBtn').classList.toggle('hidden', state.mode === 'demo');
    $('clearCurBtn').innerHTML = TM.icon('trash', 14) + 'Clear scan';
    $('clearCurBtn').classList.toggle('hidden', state.mode === 'demo');
    $('clearCurBtn').disabled = !scan;
    $('footVer').textContent = 'TraceMe v' + VERSION;
  }

  function render() {
    const scan = currentScan();
    const a = scan ? analyzeCached(scan) : null;
    const sig = JSON.stringify([state.mode, state.view, state.loading, state.error, scan && [scan.id, scan.total, scan.site, scan.endedAt], state.settings.paused, state.settings.consent, state.settings.hiddenCats, state.selNode,
      [...state.mapHidden], state.map.q, state.demoN,
      ['footprint', 'history', 'settings'].indexOf(state.view) !== -1 ? state.scans.map((s) => [s.id, s.total, s.endedAt]) : 0,
      Object.keys(state.active).length, state.filters]);
    renderChrome(scan);
    if (sig === state.lastSig) return;
    state.lastSig = sig;

    const view = $('view');
    const changed = state.lastView !== state.view + state.mode;
    state.lastView = state.view + state.mode;
    view.setAttribute('aria-busy', String(state.loading));

    if (state.view !== 'about' && state.mode === 'live' && state.loading) { state.shell = ''; view.innerHTML = viewLoading(); return; }
    if (state.view !== 'about' && state.mode === 'live' && state.error) { state.shell = ''; view.innerHTML = viewError(); return; }

    if (state.view === 'live') {
      if (state.shell !== 'live' || changed) {
        view.innerHTML = viewLiveShell();
        state.shell = 'live';
        $('fq').addEventListener('input', (e) => { state.filters.q = e.target.value; render(); });
        $('fparty').addEventListener('change', (e) => { state.filters.party = e.target.value; render(); });
        $('fcat').addEventListener('change', (e) => { state.filters.cat = e.target.value; render(); });
      }
      updateLive(scan, a);
    } else if (state.view === 'map' && scan && a.uniqueDomains) {
      if (state.shell !== 'map' || changed) {
        view.innerHTML = mapShell();
        state.shell = 'map';
        $('mq').addEventListener('input', (e) => { state.map.q = e.target.value; render(); });
        $('mq').addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return;
          const q = state.map.q.trim().toLowerCase();
          const hit = currentScan() && analyzeCached(currentScan()).domains.find((d) => q && d.host.indexOf(q) !== -1);
          if (hit) { state.selNode = hit.host; render(); }
        });
      }
      updateMap(scan, a);
    } else {
      state.shell = '';
      const fn = { overview: viewOverview, map: viewMapEmpty, trackers: viewTrackers, footprint: viewFootprint, history: viewHistory, settings: viewSettings, about: viewAbout }[state.view];
      view.innerHTML = fn(scan, a);
      if (state.view === 'settings') showBytes();
    }
    if (changed) { view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter'); }
  }

  async function showBytes() {
    try {
      const b = await chrome.storage.local.getBytesInUse(null);
      const el = $('bytes');
      if (el) el.textContent = (b / 1024).toFixed(1) + ' KB of local extension storage.';
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------------------
  // Dialogs
  // ---------------------------------------------------------------------------
  function ask(title, text, okLabel) {
    return new Promise((resolve) => {
      const dlg = $('confirmDlg');
      $('cTitle').textContent = title;
      $('cText').textContent = text;
      $('cOk').textContent = okLabel;
      dlg.returnValue = '';
      dlg.onclose = () => resolve(dlg.returnValue === 'ok');
      dlg.showModal();
      $('cCancel').focus();
    });
  }

  function openReport(id) {
    const scan = id ? state.scans.find((s) => s.id === id) : currentScan();
    if (!scan) return;
    const a = analyzeCached(scan);
    const sim = state.mode === 'demo' && !id;
    state.reportScan = { scan: scan, text: A.buildReport(scan, a, { simulated: sim }) };
    $('reportTitle').textContent = 'Privacy report: ' + scan.site;
    $('reportMeta').innerHTML = sim ? '<span class="pill sim">Simulated data - not a live scan</span>' : '';
    $('reportBody').textContent = state.reportScan.text;
    $('reportDlg').showModal();
  }

  async function sendBg(msg) {
    try { return await chrome.runtime.sendMessage(msg); } catch (e) { console.warn(e); return { ok: false }; }
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------
  let dragMoved = false;
  document.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-act], .node[data-host]');
    if (!el) return;
    if (el.classList.contains('node') && !el.dataset.act) {
      if (dragMoved) { dragMoved = false; return; }
      state.selNode = el.dataset.host; render(); return;
    }
    const act = el.dataset.act;
    switch (act) {
      case 'nav': state.view = el.dataset.view; history.replaceState(null, '', '#' + state.view); render(); $('view').focus({ preventScroll: true }); break;
      case 'mode': setMode(el.dataset.mode); break;
      case 'replay': startDemo(); break;
      case 'consent': await sendBg({ type: 'setConsent', consent: true }); loadLive(); break;
      case 'retry': state.loading = true; render(); loadLive(); break;
      case 'pause': await sendBg({ type: 'setPaused', paused: !state.settings.paused }); loadLive(); break;
      case 'legend': {
        const c = el.dataset.cat;
        if (state.mapHidden.has(c)) state.mapHidden.delete(c); else state.mapHidden.add(c);
        render(); break;
      }
      case 'mapZoomIn': zoomAt(1.25, MAP_W / 2, MAP_H / 2); break;
      case 'mapZoomOut': zoomAt(0.8, MAP_W / 2, MAP_H / 2); break;
      case 'mapReset': state.map.k = 1; state.map.x = 0; state.map.y = 0; applyMapTransform(); break;
      case 'report': openReport(el.dataset.id); break;
      case 'viewScan': state.mode = 'live'; state.selectedId = el.dataset.id; state.selNode = null; state.view = 'overview'; history.replaceState(null, '', '#overview'); render(); break;
      case 'deleteScan':
        if (await ask('Delete this scan?', 'The stored summary for this scan will be removed from this device.', 'Delete scan')) {
          await sendBg({ type: 'deleteScan', id: el.dataset.id });
          if (state.selectedId === el.dataset.id) state.selectedId = null;
          loadLive();
        }
        break;
      case 'clearCurrent': {
        const scan = currentScan();
        if (!scan || state.mode === 'demo') break;
        if (await ask('Clear the current scan?', 'The stored data for ' + scan.site + ' will be deleted. If the page is still open, a new scan starts with its next request.', 'Clear scan')) {
          if (activeIds().has(scan.id) && scan.tabId >= 0) await sendBg({ type: 'clearTab', tabId: scan.tabId });
          else await sendBg({ type: 'deleteScan', id: scan.id });
          state.selectedId = null; state.selNode = null;
          loadLive();
        }
        break;
      }
      case 'clearAll':
        if (await ask('Clear all scan history?', 'This deletes every TraceMe scan stored on this device. This cannot be undone.', 'Clear everything')) {
          await sendBg({ type: 'clearAll' }); state.selectedId = null; state.selNode = null; loadLive();
        }
        break;
      case 'openDemoSite': chrome.tabs.create({ url: chrome.runtime.getURL('demo-site.html') }); break;
      case 'closeDlg': $('reportDlg').close(); break;
      case 'copyReport':
        try { await navigator.clipboard.writeText(state.reportScan.text); $('copyBtn').lastChild.textContent = 'Copied'; setTimeout(() => { $('copyBtn').lastChild.textContent = 'Copy report'; }, 1400); } catch (e) { /* clipboard blocked */ }
        break;
      case 'downloadReport': {
        const blob = new Blob([state.reportScan.text], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'traceme-report-' + state.reportScan.scan.site.replace(/[^a-z0-9.-]/gi, '_') + '.txt';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        break;
      }
    }
  });
  document.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList && ev.target.classList.contains('node')) {
      ev.preventDefault(); ev.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
  });
  // Category visibility checkboxes (Settings)
  document.addEventListener('change', async (ev) => {
    const cb = ev.target.closest && ev.target.closest('[data-cat-vis]');
    if (!cb) return;
    const hid = hiddenSettings();
    if (cb.checked) hid.delete(cb.dataset.catVis); else hid.add(cb.dataset.catVis);
    state.settings.hiddenCats = [...hid];
    render();
    await sendBg({ type: 'setHiddenCats', cats: [...hid] });
  });
  $('scanSelect').addEventListener('change', (e) => { state.selectedId = e.target.value; state.selNode = null; render(); });

  // Map: wheel zoom and drag pan (delegated, so they survive re-rendering)
  const viewEl = $('view');
  viewEl.addEventListener('wheel', (ev) => {
    const svg = ev.target.closest && ev.target.closest('#mapSvg');
    if (!svg) return;
    ev.preventDefault();
    const p = svgPoint(svg, ev);
    zoomAt(ev.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y);
  }, { passive: false });
  viewEl.addEventListener('pointerdown', (ev) => {
    const svg = ev.target.closest && ev.target.closest('#mapSvg');
    if (!svg || ev.button !== 0) return;
    const start = svgPoint(svg, ev);
    const ox = state.map.x, oy = state.map.y;
    dragMoved = false;
    const move = (e) => {
      const p = svgPoint(svg, e);
      const dx = p.x - start.x, dy = p.y - start.y;
      if (!dragMoved && Math.hypot(dx, dy) < 4) return;
      dragMoved = true;
      state.map.x = ox + dx; state.map.y = oy + dy;
      applyMapTransform();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setTimeout(() => { dragMoved = false; }, 0);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });

  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (VIEWS.some((v) => v[0] === h)) { state.view = h; render(); } });

  let loadTimer = null;
  chrome.storage.onChanged.addListener(() => {
    if (state.mode !== 'live') return;
    clearTimeout(loadTimer);
    loadTimer = setTimeout(loadLive, 350);
  });
  setInterval(() => { if (state.mode === 'live' && document.visibilityState === 'visible' && !state.loading) loadLive(); }, 5000);

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  (function boot() {
    const h = location.hash.slice(1);
    if (VIEWS.some((v) => v[0] === h)) state.view = h;
    if (state.mode === 'demo') { state.loading = false; startDemo(); }
    sendBg({ type: 'flush' }).then(loadLive, loadLive);
    render();
  })();
})();
