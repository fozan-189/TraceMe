(function () {
  'use strict';
  const TM = window.TraceMe;
  const U = TM.util;
  const $ = (id) => document.getElementById(id);
  let tab = null;
  let timer = null;

  function send(msg) {
    return chrome.runtime.sendMessage(msg).catch(() => ({ ok: false }));
  }

  function unsupportedReason(url) {
    if (!url) return { title: 'This page cannot be scanned', text: 'Chrome did not share an address for this tab. Browser pages such as chrome:// and the Web Store are not available to extensions.' };
    if (url.startsWith(chrome.runtime.getURL('demo-site.html'))) return null;
    let u;
    try { u = new URL(url); } catch (e) { return { title: 'This page cannot be scanned', text: 'The address of this tab could not be read.' }; }
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      if (u.hostname === 'chromewebstore.google.com' || u.hostname === 'chrome.google.com') {
        return { title: 'Chrome blocks extensions here', text: 'Chrome does not allow extensions to observe requests on the Chrome Web Store.' };
      }
      return null;
    }
    const kinds = {
      'chrome:': 'Browser-internal pages (chrome://) are not scannable. Chrome does not expose their requests to extensions.',
      'about:': 'about: pages have no network activity to observe.',
      'file:': 'Local files (file://) are not scanned.',
      'data:': 'data: pages are ignored by design.',
      'chrome-extension:': 'Extension pages are ignored by design (except the TraceMe test page).',
      'devtools:': 'DevTools pages are not scannable.'
    };
    return { title: 'This page cannot be scanned', text: kinds[u.protocol] || 'Only http:// and https:// pages are scanned.' };
  }

  function setStatus(kind, text) {
    $('status').className = 'pill ' + kind;
    $('statusText').textContent = text;
  }

  function setButtons(paused, disabledClear) {
    $('pauseBtn').innerHTML = TM.icon(paused ? 'play' : 'pause', 16) + (paused ? 'Resume Scan' : 'Pause Scan');
    $('consentBtn').addEventListener('click', async () => { await send({ type: 'setConsent', consent: true }); load(); });
  $('openDash').innerHTML = TM.icon('dashboard', 17) + 'Open Full Dashboard';
    $('clearBtn').innerHTML = TM.icon('trash', 16) + 'Clear Scan';
    $('explainBtn').innerHTML = TM.icon('info', 15) + 'How does scanning work?';
    $('clearBtn').disabled = !!disabledClear;
  }

  async function load() {
    const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
    tab = t || null;
    const settings = await TM.storage.getSettings();
    $('consentCard').classList.toggle('hidden', settings.consent);
    if (!settings.consent) {
      setButtons(settings.paused, true);
      ['stats', 'overview', 'unsupported'].forEach((i) => $(i).classList.add('hidden'));
      $('site').textContent = 'Not scanning yet';
      setStatus('off', 'Consent needed');
      return;
    }
    const reason = tab ? unsupportedReason(tab.url) : { title: 'No active tab', text: 'Open a website and click TraceMe again.' };
    setButtons(settings.paused, !!reason);

    let siteText = '';
    try { siteText = new URL(tab.url).hostname; } catch (e) { siteText = ''; }
    if (tab && tab.url && tab.url.startsWith(chrome.runtime.getURL('demo-site.html'))) siteText = 'TraceMe test page (bundled)';
    $('site').textContent = siteText || 'Not a website';

    $('unsupported').classList.toggle('hidden', !reason);
    $('stats').classList.toggle('hidden', !!reason);
    $('overview').classList.toggle('hidden', !!reason);
    if (reason) {
      $('unsupportedTitle').textContent = reason.title;
      $('unsupportedText').textContent = reason.text;
      setStatus('off', 'Not scannable');
      return;
    }
    setStatus(settings.paused ? 'paused' : 'live', settings.paused ? 'Paused' : 'Monitoring');

    const active = await TM.storage.getActiveMap();
    const scans = await TM.storage.getAllScans();
    const scan = scans.find((s) => active[tab.id] === s.id);
    if (!scan || scan.total === 0) renderEmpty(settings.paused); else render(scan);
  }

  function renderEmpty(paused) {
    ['sTotal', 'sUnique', 'sTrack', 'sFirst', 'sThird'].forEach((id) => { $(id).textContent = '0'; });
    $('bar').innerHTML = '';
    $('legend').innerHTML = '';
    $('ovNote').textContent = '';
    const m = $('emptyMsg');
    m.classList.remove('hidden');
    m.textContent = paused
      ? 'Scanning is paused. Resume, then reload the page to observe its connections.'
      : 'No requests observed for this tab yet. If the page was open before TraceMe started, reload it to begin a scan.';
    const b = $('reloadBtn');
    b.innerHTML = TM.icon('refresh', 14) + 'Reload this tab';
    b.classList.toggle('hidden', !!paused);
    b.onclick = async () => { if (tab) { await chrome.tabs.reload(tab.id); window.close(); } };
  }

  function render(scan) {
    const a = TM.analysis.analyze(scan);
    $('sTotal').textContent = a.total;
    $('sUnique').textContent = a.uniqueDomains;
    $('sTrack').textContent = a.trackerDomains;
    $('sFirst').textContent = a.firstPartyDomains;
    $('sThird').textContent = a.thirdPartyDomains;
    const cats = TM.tracker.CATEGORIES;
    const keys = Object.keys(cats).sort((x, y) => cats[x].order - cats[y].order).filter((k) => a.categories[k].domains);
    const total = a.uniqueDomains || 1;
    $('bar').innerHTML = keys.map((k) => '<span title="' + U.esc(cats[k].label + ': ' + a.categories[k].domains) + '" style="width:' +
      (a.categories[k].domains / total * 100) + '%;background:' + cats[k].color + '"></span>').join('');
    $('legend').innerHTML = keys.map((k) => '<span class="chip" style="--c:' + cats[k].color + '">' + U.esc(cats[k].label) + ' ' + a.categories[k].domains + '</span>').join('');
    $('ovNote').textContent = a.unknownDomains + ' unclassified';
    $('emptyMsg').classList.add('hidden');
    $('reloadBtn').classList.add('hidden');
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => load().catch(console.warn), 400);
  }

  $('openDash').addEventListener('click', async () => {
    const q = tab ? '?tab=' + tab.id : '';
    await chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') + q + '#overview' });
    window.close();
  });
  $('pauseBtn').addEventListener('click', async () => {
    const s = await TM.storage.getSettings();
    await send({ type: 'setPaused', paused: !s.paused });
    load();
  });
  $('clearBtn').addEventListener('click', () => { $('confirm').classList.remove('hidden'); $('confirmNo').focus(); });
  $('confirmNo').addEventListener('click', () => { $('confirm').classList.add('hidden'); $('clearBtn').focus(); });
  $('confirmYes').addEventListener('click', async () => {
    $('confirm').classList.add('hidden');
    if (tab) await send({ type: 'clearTab', tabId: tab.id });
    load();
  });
  $('explainBtn').addEventListener('click', () => {
    const hidden = $('explain').classList.toggle('hidden');
    $('explainBtn').setAttribute('aria-expanded', String(!hidden));
  });
  chrome.storage.onChanged.addListener(schedule);
  send({ type: 'flush' }).then(load).catch(load);
})();
