/*
 * TraceMe demo test page.
 * Makes a fixed set of REAL, harmless, anonymous GET requests (no cookies, no referrer, no personal data)
 * so TraceMe has genuine connections to observe. It never executes the fetched files.
 * Works both as the bundled extension page and when served over http://localhost.
 */
(function () {
  'use strict';

  const GROUPS = {
    analytics: [
      'https://www.google-analytics.com/analytics.js',
      'https://www.googletagmanager.com/gtag/js',
      'https://static.hotjar.com/c/hotjar-0.js'
    ],
    advertising: [
      'https://securepubads.g.doubleclick.net/tag/js/gpt.js',
      'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'
    ],
    trackers: [
      'https://connect.facebook.net/en_US/fbevents.js',
      'https://bat.bing.com/bat.js'
    ],
    social: [
      'https://platform.twitter.com/widgets.js'
    ],
    cdn: [
      'https://cdnjs.cloudflare.com/ajax/libs/normalize/8.0.1/normalize.min.css',
      'https://cdn.jsdelivr.net/npm/normalize.css@8.0.1/normalize.css',
      'https://fonts.googleapis.com/css2?family=Inter'
    ],
    unknown: [
      'https://example.org/',
      'https://example.net/',
      'https://traceme-no-such-host.example.net/pixel.gif'
    ]
  };

  const log = document.getElementById('log');
  const summary = document.getElementById('summary');
  let okCount = 0, failCount = 0;

  function add(url) {
    const li = document.createElement('li');
    const st = document.createElement('span');
    const host = document.createElement('span');
    st.className = 'wait'; st.textContent = '…';
    host.textContent = new URL(url).hostname;
    li.append(st, host);
    log.prepend(li);
    return st;
  }

  async function hit(url) {
    const st = add(url);
    try {
      await fetch(url, { mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
      st.className = 'ok'; st.textContent = 'sent'; okCount++;
    } catch (e) {
      st.className = 'fail'; st.textContent = 'failed'; failCount++;
    }
    summary.textContent = '(' + okCount + ' completed, ' + failCount + ' failed)';
  }

  async function run(names) {
    const urls = [];
    for (const n of names) urls.push(...GROUPS[n]);
    // stagger a little so the live feed is easy to watch
    for (const u of urls) { hit(u); await new Promise((r) => setTimeout(r, 120)); }
  }

  async function start() {
    // One first-party request (shows up as first-party when served over http).
    fetch('demo-site.css', { cache: 'no-store' }).catch(() => {});
    // When opened as the extension's own page, tell TraceMe to begin a fresh scan.
    if (location.protocol === 'chrome-extension:' && window.chrome && chrome.runtime && chrome.runtime.sendMessage) {
      try { await chrome.runtime.sendMessage({ type: 'demoPageLoad' }); } catch (e) { /* extension not ready */ }
    }
    run(Object.keys(GROUPS));
  }

  document.getElementById('runAll').addEventListener('click', () => run(Object.keys(GROUPS)));
  document.getElementById('reload').addEventListener('click', () => location.reload());
  document.querySelectorAll('[data-group]').forEach((b) => b.addEventListener('click', () => run([b.dataset.group])));

  start();
})();
