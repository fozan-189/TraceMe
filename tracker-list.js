/*
 * TraceMe domain classification.
 *
 * This is a SMALL, TRANSPARENT, EDITABLE starter list. It is illustrative, not exhaustive.
 * To add a domain, append a row to RULES below:
 *     [ 'example-tracker.com', 'analytics', 'high', 'Short note explaining what it is' ]
 *
 * Matching is done on whole DNS labels only: a rule for "example.com" matches
 * "example.com" and "a.b.example.com", but never "notexample.com" or "example.com.evil.io".
 * The most specific (longest) matching rule wins.
 *
 * Confidence:
 *   high   - dedicated measurement / advertising / tracking infrastructure
 *   medium - multi-purpose domain; the category is the most common use, not a certainty
 *   none   - not in the list (reported as "Unknown", never as "malicious")
 */
(function (root) {
  'use strict';
  const TM = (root.TraceMe = root.TraceMe || {});

  const LIST_VERSION = '1.0';
  const SOURCE = 'TraceMe starter list v' + LIST_VERSION + ' (hand-written, illustrative)';

  const CATEGORIES = {
    first_party: { label: 'First Party', color: '#60a5fa', order: 0, short: 'Part of the site you opened' },
    analytics: { label: 'Analytics', color: '#22d3ee', order: 1, short: 'Usage measurement services' },
    advertising: { label: 'Advertising', color: '#fbbf24', order: 2, short: 'Ad networks and ad delivery' },
    tracker: { label: 'Known Tracker', color: '#fb7185', order: 3, short: 'Cross-site tracking or pixels' },
    social: { label: 'Social Media', color: '#f472b6', order: 4, short: 'Social platform widgets/embeds' },
    cdn: { label: 'CDN / Cloud', color: '#34d399', order: 5, short: 'Content delivery and cloud hosting' },
    other: { label: 'Other Third Party', color: '#818cf8', order: 6, short: 'Known third-party services' },
    unknown: { label: 'Unknown', color: '#94a3b8', order: 7, short: 'Not in the classification list' }
  };

  // Categories counted as "known tracker" matches in counts and the Trackers page.
  const TRACKING_CATEGORIES = ['analytics', 'advertising', 'tracker'];

  // [domain, category, confidence, note]
  const RULES = [
    // ---- Analytics ----
    ['google-analytics.com', 'analytics', 'high', 'Google Analytics measurement endpoint.'],
    ['analytics.google.com', 'analytics', 'high', 'Google Analytics 4 collection endpoint.'],
    ['googletagmanager.com', 'analytics', 'medium', 'Google Tag Manager. A tag container that can load analytics or other tags.'],
    ['hotjar.com', 'analytics', 'high', 'Hotjar behaviour analytics (heatmaps, recordings).'],
    ['hotjar.io', 'analytics', 'high', 'Hotjar behaviour analytics.'],
    ['segment.com', 'analytics', 'high', 'Segment customer data / analytics pipeline.'],
    ['segment.io', 'analytics', 'high', 'Segment customer data / analytics pipeline.'],
    ['mixpanel.com', 'analytics', 'high', 'Mixpanel product analytics.'],
    ['mxpnl.com', 'analytics', 'high', 'Mixpanel product analytics.'],
    ['amplitude.com', 'analytics', 'high', 'Amplitude product analytics.'],
    ['heapanalytics.com', 'analytics', 'high', 'Heap product analytics.'],
    ['fullstory.com', 'analytics', 'high', 'FullStory session replay analytics.'],
    ['clarity.ms', 'analytics', 'high', 'Microsoft Clarity session analytics.'],
    ['plausible.io', 'analytics', 'high', 'Plausible privacy-oriented analytics.'],
    ['matomo.cloud', 'analytics', 'high', 'Matomo hosted analytics.'],
    ['hs-analytics.net', 'analytics', 'high', 'HubSpot analytics script host.'],
    ['mc.yandex.ru', 'analytics', 'high', 'Yandex Metrica analytics.'],
    ['chartbeat.com', 'analytics', 'high', 'Chartbeat audience analytics.'],
    ['chartbeat.net', 'analytics', 'high', 'Chartbeat audience analytics.'],
    ['newrelic.com', 'analytics', 'medium', 'New Relic performance monitoring.'],
    ['nr-data.net', 'analytics', 'medium', 'New Relic browser monitoring data endpoint.'],
    ['omtrdc.net', 'analytics', 'high', 'Adobe Analytics collection domain.'],
    ['2o7.net', 'analytics', 'high', 'Adobe (Omniture) analytics collection domain.'],
    ['stats.wp.com', 'analytics', 'high', 'WordPress.com / Jetpack site statistics.'],
    ['optimizely.com', 'analytics', 'medium', 'Optimizely experimentation and A/B testing.'],

    // ---- Advertising ----
    ['doubleclick.net', 'advertising', 'high', 'Google ad serving (DoubleClick).'],
    ['googlesyndication.com', 'advertising', 'high', 'Google AdSense / ad syndication.'],
    ['googleadservices.com', 'advertising', 'high', 'Google Ads conversion and remarketing.'],
    ['adservice.google.com', 'advertising', 'high', 'Google ad service endpoint.'],
    ['ads.google.com', 'advertising', 'high', 'Google Ads.'],
    ['adnxs.com', 'advertising', 'high', 'Xandr / AppNexus ad exchange.'],
    ['criteo.com', 'advertising', 'high', 'Criteo retargeting advertising.'],
    ['criteo.net', 'advertising', 'high', 'Criteo retargeting advertising.'],
    ['taboola.com', 'advertising', 'high', 'Taboola content recommendation ads.'],
    ['outbrain.com', 'advertising', 'high', 'Outbrain content recommendation ads.'],
    ['amazon-adsystem.com', 'advertising', 'high', 'Amazon advertising services.'],
    ['rubiconproject.com', 'advertising', 'high', 'Magnite (Rubicon) ad exchange.'],
    ['pubmatic.com', 'advertising', 'high', 'PubMatic ad exchange.'],
    ['openx.net', 'advertising', 'high', 'OpenX ad exchange.'],
    ['adsrvr.org', 'advertising', 'high', 'The Trade Desk ad platform.'],
    ['casalemedia.com', 'advertising', 'high', 'Index Exchange ad marketplace.'],
    ['moatads.com', 'advertising', 'high', 'Oracle Moat ad measurement.'],
    ['smartadserver.com', 'advertising', 'high', 'Equativ (Smart) ad server.'],
    ['adform.net', 'advertising', 'high', 'Adform advertising platform.'],
    ['ads-twitter.com', 'advertising', 'high', 'X (Twitter) advertising pixel host.'],
    ['ads.linkedin.com', 'advertising', 'high', 'LinkedIn advertising.'],
    ['advertising.com', 'advertising', 'high', 'Yahoo / Verizon Media advertising.'],

    // ---- Known trackers (pixels, cross-site identity / data brokers) ----
    ['connect.facebook.net', 'tracker', 'high', 'Meta SDK / Pixel script host.'],
    ['bat.bing.com', 'tracker', 'high', 'Microsoft Advertising UET tracking tag.'],
    ['analytics.tiktok.com', 'tracker', 'high', 'TikTok pixel / analytics.'],
    ['px.ads.linkedin.com', 'tracker', 'high', 'LinkedIn Insight tag.'],
    ['snap.licdn.com', 'tracker', 'high', 'LinkedIn Insight tag script host.'],
    ['quantserve.com', 'tracker', 'high', 'Quantcast audience measurement.'],
    ['scorecardresearch.com', 'tracker', 'high', 'Comscore audience measurement.'],
    ['demdex.net', 'tracker', 'high', 'Adobe Audience Manager identity sync.'],
    ['bluekai.com', 'tracker', 'high', 'Oracle BlueKai data management platform.'],
    ['krxd.net', 'tracker', 'high', 'Salesforce (Krux) data management platform.'],
    ['tapad.com', 'tracker', 'high', 'Tapad cross-device identity graph.'],
    ['everesttech.net', 'tracker', 'high', 'Adobe Advertising Cloud tracking.'],
    ['agkn.com', 'tracker', 'high', 'Neustar / TransUnion audience data.'],
    ['addthis.com', 'tracker', 'high', 'AddThis sharing widget with tracking.'],
    ['sc-static.net', 'tracker', 'medium', 'Snap pixel script host.'],
    ['t.co', 'tracker', 'medium', 'X (Twitter) link shortener, also used for link tracking.'],

    // ---- Social media ----
    ['facebook.com', 'social', 'high', 'Facebook.'],
    ['instagram.com', 'social', 'high', 'Instagram.'],
    ['twitter.com', 'social', 'high', 'X (Twitter).'],
    ['x.com', 'social', 'high', 'X (Twitter).'],
    ['linkedin.com', 'social', 'high', 'LinkedIn.'],
    ['licdn.com', 'social', 'medium', 'LinkedIn content delivery.'],
    ['tiktok.com', 'social', 'high', 'TikTok.'],
    ['pinterest.com', 'social', 'high', 'Pinterest.'],
    ['pinimg.com', 'social', 'medium', 'Pinterest image delivery.'],
    ['reddit.com', 'social', 'high', 'Reddit.'],
    ['redditstatic.com', 'social', 'medium', 'Reddit static assets.'],
    ['snapchat.com', 'social', 'high', 'Snapchat.'],
    ['youtube.com', 'social', 'medium', 'YouTube video platform and embeds.'],
    ['youtube-nocookie.com', 'social', 'medium', 'YouTube privacy-enhanced embeds.'],
    ['whatsapp.com', 'social', 'high', 'WhatsApp.'],

    // ---- CDN / Cloud ----
    ['cloudflare.com', 'cdn', 'high', 'Cloudflare CDN and services.'],
    ['cloudflareinsights.com', 'analytics', 'medium', 'Cloudflare Web Analytics beacon.'],
    ['cloudfront.net', 'cdn', 'high', 'Amazon CloudFront CDN. Used by many unrelated sites.'],
    ['amazonaws.com', 'cdn', 'medium', 'Amazon Web Services hosting/storage.'],
    ['akamaihd.net', 'cdn', 'high', 'Akamai CDN.'],
    ['akamaized.net', 'cdn', 'high', 'Akamai CDN.'],
    ['akamai.net', 'cdn', 'high', 'Akamai CDN.'],
    ['edgekey.net', 'cdn', 'high', 'Akamai edge network.'],
    ['fastly.net', 'cdn', 'high', 'Fastly CDN.'],
    ['fastlylb.net', 'cdn', 'high', 'Fastly CDN.'],
    ['jsdelivr.net', 'cdn', 'high', 'jsDelivr open-source CDN.'],
    ['unpkg.com', 'cdn', 'high', 'unpkg npm CDN.'],
    ['bootstrapcdn.com', 'cdn', 'high', 'BootstrapCDN.'],
    ['jquery.com', 'cdn', 'medium', 'jQuery project and CDN.'],
    ['gstatic.com', 'cdn', 'high', 'Google static content (fonts, scripts, images).'],
    ['googleapis.com', 'cdn', 'medium', 'Google APIs and font hosting. Purpose depends on the specific service.'],
    ['googleusercontent.com', 'cdn', 'medium', 'Google user-content hosting.'],
    ['githubusercontent.com', 'cdn', 'medium', 'GitHub raw content hosting.'],
    ['azureedge.net', 'cdn', 'high', 'Microsoft Azure CDN.'],
    ['b-cdn.net', 'cdn', 'high', 'BunnyCDN.'],
    ['cdn77.org', 'cdn', 'high', 'CDN77.'],

    // ---- Other known third-party services ----
    ['google.com', 'other', 'medium', 'Broad Google domain (search, maps, reCAPTCHA, sign-in). Purpose depends on the path, which TraceMe does not store.'],
    ['stripe.com', 'other', 'high', 'Stripe payment processing.'],
    ['stripe.network', 'other', 'high', 'Stripe payment processing.'],
    ['paypal.com', 'other', 'high', 'PayPal payments.'],
    ['paypalobjects.com', 'other', 'medium', 'PayPal assets.'],
    ['recaptcha.net', 'other', 'high', 'reCAPTCHA bot-protection service.'],
    ['hcaptcha.com', 'other', 'high', 'hCaptcha bot-protection service.'],
    ['sentry.io', 'other', 'high', 'Sentry error reporting.'],
    ['intercom.io', 'other', 'high', 'Intercom customer chat.'],
    ['intercomcdn.com', 'other', 'medium', 'Intercom assets.'],
    ['zdassets.com', 'other', 'medium', 'Zendesk support widget assets.'],
    ['typekit.net', 'other', 'high', 'Adobe Fonts.'],
    ['fontawesome.com', 'other', 'high', 'Font Awesome icons.'],
    ['gravatar.com', 'other', 'high', 'Gravatar avatars.']
  ];

  // ---------------------------------------------------------------------------
  // Host helpers
  // ---------------------------------------------------------------------------
  const MULTI_PART_SUFFIXES = new Set([
    'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'ltd.uk', 'plc.uk',
    'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
    'co.nz', 'org.nz', 'co.jp', 'ne.jp', 'or.jp', 'ac.jp',
    'co.in', 'net.in', 'org.in', 'ac.in', 'co.za', 'com.br', 'com.cn', 'com.mx',
    'com.tr', 'com.sg', 'com.hk', 'com.tw', 'co.kr', 'com.ar', 'com.co', 'com.pk',
    'edu.pk', 'gov.pk', 'com.sa', 'com.eg', 'com.ng', 'co.id', 'co.il', 'com.my',
    'com.ph', 'com.vn', 'com.ua', 'co.ke'
  ]);

  function normalizeHost(host) {
    if (typeof host !== 'string') return '';
    return host.trim().toLowerCase().replace(/\.$/, '');
  }

  function isIpLike(h) {
    return /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':') || h.startsWith('[');
  }

  // Heuristic "registrable domain" (eTLD+1). Not a full Public Suffix List.
  function registrableDomain(host) {
    const h = normalizeHost(host);
    if (!h || isIpLike(h) || !h.includes('.')) return h;
    const parts = h.split('.');
    const last2 = parts.slice(-2).join('.');
    if (parts.length >= 3 && MULTI_PART_SUFFIXES.has(last2)) return parts.slice(-3).join('.');
    return last2;
  }

  // ---------------------------------------------------------------------------
  // Rule index
  // ---------------------------------------------------------------------------
  const RULE_MAP = new Map();
  let ruleCount = 0;

  function registerRules(rows, source) {
    for (const row of rows) {
      if (!Array.isArray(row) || typeof row[0] !== 'string' || !CATEGORIES[row[1]]) continue;
      const domain = normalizeHost(row[0]);
      if (!domain) continue;
      if (!RULE_MAP.has(domain)) ruleCount++;
      RULE_MAP.set(domain, {
        domain: domain,
        category: row[1],
        confidence: row[2] === 'medium' ? 'medium' : 'high',
        note: row[3] || '',
        source: source || SOURCE
      });
    }
  }
  registerRules(RULES);

  // Walk from the full host to progressively shorter suffixes (label boundaries only).
  function findRule(host) {
    let d = host;
    while (d.includes('.')) {
      const r = RULE_MAP.get(d);
      if (r) return { rule: r, match: d === host ? 'exact' : 'subdomain' };
      d = d.slice(d.indexOf('.') + 1);
    }
    return null;
  }

  /**
   * Classify a host relative to the website being scanned.
   * Returns { host, category, firstParty, confidence, reason, rule, match, registrable }.
   */
  function classify(host, siteHost) {
    const h = normalizeHost(host);
    const site = normalizeHost(siteHost);
    if (!h) {
      return {
        host: '', category: 'unknown', firstParty: false, confidence: 'none', rule: null, match: null,
        registrable: '', reason: 'The host name could not be read, so no category was assigned.'
      };
    }
    const reg = registrableDomain(h);
    const siteReg = site ? registrableDomain(site) : '';

    if (siteReg && reg === siteReg) {
      return {
        host: h, category: 'first_party', firstParty: true, confidence: 'high', rule: null, match: null,
        registrable: reg,
        reason: 'Shares the registrable domain "' + reg + '" with the website you opened (' + site +
          '). This is a name-based heuristic: sites can also use different domains for their own services.'
      };
    }

    const found = findRule(h);
    if (found) {
      const r = found.rule;
      return {
        host: h, category: r.category, firstParty: false, confidence: r.confidence, rule: r, match: found.match,
        registrable: reg,
        reason: 'Matched list entry "' + r.domain + '" (' + found.match + ' match) in ' + r.source + '. ' + r.note +
          (r.confidence === 'medium' ? ' Confidence is medium because this domain can serve more than one purpose.' : '')
      };
    }

    return {
      host: h, category: 'unknown', firstParty: false, confidence: 'none', rule: null, match: null, registrable: reg,
      reason: 'This domain is external to the website you opened and is not in the current classification list (' +
        ruleCount + ' entries). "Unknown" only means TraceMe has no information. It does not mean the domain is harmful.'
    };
  }

  function isFirstParty(host, siteHost) {
    const a = registrableDomain(host);
    const b = registrableDomain(siteHost);
    return !!a && a === b;
  }

  TM.tracker = {
    LIST_VERSION: LIST_VERSION,
    SOURCE: SOURCE,
    CATEGORIES: CATEGORIES,
    TRACKING_CATEGORIES: TRACKING_CATEGORIES,
    classify: classify,
    isFirstParty: isFirstParty,
    registrableDomain: registrableDomain,
    normalizeHost: normalizeHost,
    registerRules: registerRules,
    ruleCount: function () { return ruleCount; },
    isTrackingCategory: function (c) { return TRACKING_CATEGORIES.indexOf(c) !== -1; }
  };
})(typeof self !== 'undefined' ? self : this);
