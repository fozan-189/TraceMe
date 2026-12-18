/*
 * SIMULATED DATA for TraceMe Demo Mode.
 * Fully deterministic (seeded). Used only in memory by the dashboard's Demo Mode.
 * It is never written to chrome.storage and never mixed with real scans.
 * The fictional website "campus-coffee.example" does not exist.
 */
(function (root) {
  'use strict';
  const TM = (root.TraceMe = root.TraceMe || {});

  const SITE = 'campus-coffee.example';
  const BASE = Date.UTC(2026, 11, 17, 9, 30, 0); // fixed sample timestamp

  // [host, requests, [resource types], status mix]
  const TABLE = [
    ['campus-coffee.example', 6, ['main_frame', 'stylesheet', 'script', 'xmlhttprequest'], 'ok'],
    ['static.campus-coffee.example', 14, ['image', 'script', 'stylesheet', 'font'], 'ok'],
    ['api.campus-coffee.example', 5, ['xmlhttprequest'], 'ok'],
    ['www.google-analytics.com', 7, ['script', 'ping', 'image'], 'ok'],
    ['www.googletagmanager.com', 3, ['script'], 'ok'],
    ['static.hotjar.com', 3, ['script'], 'ok'],
    ['securepubads.g.doubleclick.net', 6, ['script', 'xmlhttprequest', 'sub_frame'], 'ok'],
    ['pagead2.googlesyndication.com', 5, ['script', 'image'], 'ok'],
    ['ib.adnxs.com', 4, ['image', 'xmlhttprequest'], 'blocked'],
    ['connect.facebook.net', 3, ['script'], 'ok'],
    ['bat.bing.com', 3, ['script', 'ping'], 'ok'],
    ['px.ads.linkedin.com', 2, ['image'], 'ok'],
    ['platform.twitter.com', 2, ['script', 'sub_frame'], 'ok'],
    ['cdnjs.cloudflare.com', 4, ['script', 'stylesheet'], 'ok'],
    ['fonts.googleapis.com', 2, ['stylesheet'], 'ok'],
    ['fonts.gstatic.com', 4, ['font'], 'ok'],
    ['d2x9demo.cloudfront.net', 5, ['image'], 'ok'],
    ['js.stripe.com', 2, ['script', 'sub_frame'], 'ok'],
    ['metrics.brightleaf-labs.example', 3, ['xmlhttprequest', 'ping'], 'ok'],
    ['edge-sync.quietorbit.example', 2, ['image'], 'ok'],
    ['pixel.novatrack-cdn.example', 2, ['image'], 'notfound']
  ];

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildEvents() {
    const rnd = mulberry32(20261217);
    const ev = [];
    for (const row of TABLE) {
      const host = row[0], count = row[1], types = row[2], mode = row[3];
      // third parties start loading a little after the page itself
      const start = host === SITE ? 0 : 250 + Math.floor(rnd() * 2600);
      for (let i = 0; i < count; i++) {
        const type = host === SITE && i === 0 ? 'main_frame' : types[Math.floor(rnd() * types.length)];
        let status = 'o', code = 200, er = '';
        if (mode === 'blocked' && i % 2 === 0) { status = 'x'; code = 0; er = 'ERR_BLOCKED_BY_CLIENT'; }
        if (mode === 'notfound') { status = 'h'; code = 404; }
        ev.push({
          dt: start + i * (60 + Math.floor(rnd() * 380)),
          h: host, ty: type, m: type === 'ping' || (type === 'xmlhttprequest' && rnd() > 0.7) ? 'POST' : 'GET',
          s: status, c: code, er: er
        });
      }
    }
    ev.sort((a, b) => a.dt - b.dt || a.h.localeCompare(b.h));
    return ev;
  }

  const EVENTS = buildEvents();

  /** Aggregate the first `n` events into a scan object (same shape as a real scan). */
  function buildScan(n) {
    const count = Math.max(0, Math.min(n, EVENTS.length));
    const scan = {
      id: 'demo-simulated', site: SITE, tabId: -1, source: 'demo',
      startedAt: BASE, lastAt: BASE, endedAt: null,
      total: 0, nd: 0, tp: 0, overflow: 0, domains: Object.create(null), feed: []
    };
    for (let i = 0; i < count; i++) {
      const e = EVENTS[i];
      const t = BASE + e.dt;
      let d = scan.domains[e.h];
      if (!d) {
        d = scan.domains[e.h] = { n: 0, ok: 0, err: 0, types: {}, methods: {}, first: t, last: t };
        scan.nd++;
      }
      d.n++; d.last = t;
      d.types[e.ty] = (d.types[e.ty] || 0) + 1;
      d.methods[e.m] = (d.methods[e.m] || 0) + 1;
      if (e.s === 'o') d.ok++; else d.err++;
      scan.total++;
      scan.lastAt = t;
      scan.feed.push({ t: t, h: e.h, ty: e.ty, m: e.m, s: e.s, c: e.c, er: e.er });
    }
    scan.feed = scan.feed.slice(-120);
    if (count >= EVENTS.length) scan.endedAt = scan.lastAt + 400;
    scan.tp = Object.keys(scan.domains).filter((h) => !TM.tracker.isFirstParty(h, SITE)).length;
    return scan;
  }

  TM.demo = { SITE: SITE, EVENTS: EVENTS, buildScan: buildScan, TOTAL: EVENTS.length };
})(typeof self !== 'undefined' ? self : this);
