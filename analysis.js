/*
 * TraceMe analysis: turns a stored scan into a summary, plain-language
 * observations and a text report. Everything here is derived only from observed connections.
 */
(function (root) {
  'use strict';
  const TM = (root.TraceMe = root.TraceMe || {});
  const T = TM.tracker;
  const U = TM.util;

  const EXPLAIN = {
    first_party: 'This domain belongs to the website you opened (same registrable domain).',
    analytics: 'This website connected to an analytics service. Analytics services usually measure visits and behaviour. The connection alone does not show what data was sent.',
    advertising: 'A known advertising domain was detected. Ad domains are used to deliver or measure ads. This does not prove your personal data was shared.',
    tracker: 'This domain appears in the starter list of tracking-related services (pixels, identity or audience measurement). A connection alone does not show what was sent.',
    social: 'This domain belongs to a social media platform. Embedded buttons, videos and widgets can cause such connections even if you do not use the platform.',
    cdn: 'This looks like content-delivery or cloud infrastructure, commonly used to load scripts, fonts and images faster. It is usually not tracking by itself.',
    other: 'This is a known third-party service (for example payments, support or fonts). It is external to the website you opened.',
    unknown: 'This connection uses a domain not found in our current classification list. It is external to the website you opened, but TraceMe cannot say what it does. It is not labelled harmful.'
  };

  /** Plain description of HOW a domain got its category. Not a score. */
  function matchLabel(info) {
    if (info.firstParty) return 'Same registrable domain as the site';
    if (info.rule) return (info.match === 'exact' ? 'Exact list match' : 'Subdomain of listed domain') + (info.confidence === 'medium' ? ' (multi-purpose domain)' : '');
    return 'Not in list';
  }
  /** Build a full summary for a scan. `scan` is a sanitized scan object. */
  function analyze(scan) {
    const site = scan.site;
    const domains = [];
    const categories = {};
    for (const k of Object.keys(T.CATEGORIES)) categories[k] = { domains: 0, requests: 0 };
    const resourceTypes = {};
    const methods = {};
    let ok = 0, err = 0, thirdPartyRequests = 0, thirdPartyDomains = 0, firstPartyDomains = 0, trackerDomains = 0;

    for (const host of Object.keys(scan.domains)) {
      const d = scan.domains[host];
      const info = T.classify(host, site);
      domains.push({
        host: host, category: info.category, firstParty: info.firstParty, info: info,
        n: d.n, ok: d.ok, err: d.err, types: d.types, methods: d.methods, first: d.first, last: d.last
      });
      categories[info.category].domains++;
      categories[info.category].requests += d.n;
      ok += d.ok; err += d.err;
      for (const t of Object.keys(d.types)) resourceTypes[t] = (resourceTypes[t] || 0) + d.types[t];
      for (const m of Object.keys(d.methods)) methods[m] = (methods[m] || 0) + d.methods[m];
      if (info.firstParty) firstPartyDomains++;
      else { thirdPartyDomains++; thirdPartyRequests += d.n; }
      if (T.isTrackingCategory(info.category)) trackerDomains++;
    }
    domains.sort((a, b) => b.n - a.n || a.host.localeCompare(b.host));

    const a = {
      site: site,
      total: scan.total,
      uniqueDomains: domains.length,
      thirdPartyDomains: thirdPartyDomains,
      firstPartyDomains: firstPartyDomains,
      trackerDomains: trackerDomains,
      thirdPartyRequests: thirdPartyRequests,
      categories: categories,
      resourceTypes: resourceTypes,
      methods: methods,
      okRequests: ok,
      failedRequests: err,
      overflow: scan.overflow || 0,
      domains: domains,
      byHost: Object.fromEntries(domains.map((d) => [d.host, d])),
      classifiedDomains: domains.filter((d) => d.category !== 'unknown').length,
      unknownDomains: categories.unknown.domains
    };
    a.observations = observations(a);
    return a;
  }

  function names(a, cats, max) {
    const list = a.domains.filter((d) => cats.indexOf(d.category) !== -1).map((d) => d.host);
    const shown = list.slice(0, max || 3).join(', ');
    return list.length > (max || 3) ? shown + ' and ' + (list.length - (max || 3)) + ' more' : shown;
  }

  function observations(a) {
    const out = [];
    const c = a.categories;
    if (!a.total) {
      out.push({ tone: 'info', text: 'No requests have been observed yet. Load or reload the page to start collecting.' });
      return out;
    }
    if (a.thirdPartyDomains === 0) {
      out.push({ tone: 'good', text: 'No third-party connections were observed in this scan. Everything went to the website\'s own domain.' });
    } else {
      const pct = Math.round((a.thirdPartyRequests / a.total) * 100);
      out.push({ tone: 'info', text: U.plural(a.thirdPartyDomains, 'external domain') + ' (' + pct + '% of observed requests) are external to the website you opened.' });
    }
    if (c.analytics.domains) out.push({ tone: 'attention', text: 'This website connected to ' + (c.analytics.domains === 1 ? 'an analytics service' : c.analytics.domains + ' analytics services') + ': ' + names(a, ['analytics']) + '.' });
    if (c.advertising.domains) out.push({ tone: 'attention', text: 'A known advertising domain was detected: ' + names(a, ['advertising']) + '.' });
    if (c.tracker.domains) out.push({ tone: 'attention', text: U.plural(c.tracker.domains, 'domain') + ' from the known-tracker list ' + (c.tracker.domains === 1 ? 'was' : 'were') + ' contacted: ' + names(a, ['tracker']) + '.' });
    if (c.social.domains) out.push({ tone: 'info', text: 'Connections to social media domains were observed: ' + names(a, ['social']) + '. Embedded widgets can cause this even if you do not use the platform.' });
    if (c.cdn.domains) out.push({ tone: 'good', text: U.plural(c.cdn.domains, 'CDN / cloud infrastructure domain') + ' observed. These typically deliver files such as scripts, fonts and images.' });
    if (c.unknown.domains) out.push({ tone: 'info', text: 'This connection uses ' + (c.unknown.domains === 1 ? 'a domain' : c.unknown.domains + ' domains') + ' not found in our current classification list (' + names(a, ['unknown']) + '). Unclassified does not mean harmful.' });
    if (a.failedRequests) out.push({ tone: 'info', text: U.plural(a.failedRequests, 'request') + ' failed or returned an HTTP error. Content blockers, offline hosts or missing files can cause this.' });
    if (a.overflow) out.push({ tone: 'info', text: a.overflow + ' additional requests went to hosts beyond the per-scan tracking limit and are counted in the total only.' });
    out.push({ tone: 'info', text: 'A third-party connection does not automatically mean your personal data was shared.' });
    return out;
  }

  /** Plain-text report for one scan. */
  function buildReport(scan, a, opts) {
    opts = opts || {};
    const L = [];
    const cats = T.CATEGORIES;
    L.push('TRACEME PRIVACY REPORT' + (opts.simulated ? '  [SIMULATED DATA - NOT A LIVE SCAN]' : ''));
    L.push('Your Data. Your Trail.  Developed by Muhammad Fozan');
    L.push('='.repeat(48));
    L.push('Website:            ' + scan.site);
    L.push('Scan started:       ' + U.dateTime(scan.startedAt));
    L.push('Scan ended:         ' + (scan.endedAt ? U.dateTime(scan.endedAt) : 'still running (last activity ' + U.dateTime(scan.lastAt) + ')'));
    L.push('Requests observed:  ' + a.total);
    L.push('Unique domains:     ' + a.uniqueDomains);
    L.push('Third-party domains:' + ' ' + a.thirdPartyDomains);
    L.push('Known tracker matches (analytics + advertising + known trackers): ' + a.trackerDomains);
    L.push('');
    L.push('DOMAIN CATEGORIES');
    for (const k of Object.keys(cats).sort((x, y) => cats[x].order - cats[y].order)) {
      if (a.categories[k].domains) L.push('  - ' + cats[k].label + ': ' + U.plural(a.categories[k].domains, 'domain') + ', ' + U.plural(a.categories[k].requests, 'request'));
    }
    L.push('');
    L.push('RESOURCE TYPES');
    const types = Object.keys(a.resourceTypes).sort((x, y) => a.resourceTypes[y] - a.resourceTypes[x]);
    if (!types.length) L.push('  (none)');
    for (const t of types) L.push('  - ' + t + ': ' + a.resourceTypes[t]);
    L.push('');
    L.push('DOMAINS (top 30 by requests)');
    for (const d of a.domains.slice(0, 30)) {
      L.push('  - ' + d.host + '  [' + cats[d.category].label + ', ' + matchLabel(d.info) + ']  ' + d.n + ' req');
    }
    L.push('');
    L.push('IMPORTANT OBSERVATIONS');
    for (const o of a.observations) L.push('  * ' + o.text);
    L.push('');
    L.push('LIMITATIONS');
    L.push('  - TraceMe sees request metadata (domain, type, method, status). It cannot see encrypted request bodies,');
    L.push('    passwords, messages, or what data was actually transmitted.');
    L.push('  - A connection to a tracking-related domain is not proof that personal data was shared or sold.');
    L.push('  - Classification uses a small, hand-written starter list (' + T.ruleCount() + ' entries). Many domains are Unknown.');
    L.push('  - First-party detection is name-based; sites may own other domains that appear as third party.');
    L.push('  - Only requests made while TraceMe was active and not paused are included.');
    return L.join('\n');
  }

  function scanStatus(scan, activeMap, paused) {
    if (scan.source === 'demo') return 'simulated';
    const isActive = activeMap && Object.keys(activeMap).some((t) => activeMap[t] === scan.id);
    if (isActive) return paused ? 'paused' : 'live';
    return 'finished';
  }

  TM.analysis = {
    analyze: analyze,
    buildReport: buildReport,
    explain: (cat) => EXPLAIN[cat] || EXPLAIN.unknown,
    scanStatus: scanStatus,
    matchLabel: matchLabel
  };
})(typeof self !== 'undefined' ? self : this);
