// End-to-end test for TraceMe. Dev-only; not part of the shipped extension.
// Launches real Chrome, loads the unpacked extension over CDP, loads a local page with "third-party"
// hosts (all resolved to 127.0.0.1), and checks the service worker, popup and dashboard.
// Usage: node tools/e2e.mjs
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'traceme-e2e-'));
const results = [];
const consoleErrors = [];
const pass = (n, ok, info) => { results.push([n, !!ok, info || '']); console.log((ok ? 'PASS ' : 'FAIL ') + n + (info ? '  -> ' + info : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- local web server -------------------------------------------------------------------------
const server = http.createServer((req, res) => {
  const host = (req.headers.host || '').split(':')[0];
  if (req.url === '/' && host === 'shop.test') {
    res.setHeader('content-type', 'text/html');
    res.end(`<!doctype html><title>Shop</title><body>hello
      <script src="http://www.google-analytics.com/analytics.js"></script>
      <script src="http://connect.facebook.net/en_US/fbevents.js"></script>
      <script src="http://securepubads.g.doubleclick.net/gpt.js"></script>
      <link rel="stylesheet" href="http://cdnjs.cloudflare.com/x.css">
      <img src="http://static.shop.test:${server.address().port}/a.png">
      <img src="http://mystery-host.example/p.gif">`);
    return;
  }
  res.statusCode = 200; res.setHeader('content-type', 'text/plain'); res.end('x');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

// ---- CDP over pipe ----------------------------------------------------------------------------
const chrome = spawn(CHROME, [
  '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--headless=new', '--no-first-run', '--no-default-browser-check',
  '--user-data-dir=' + profile, '--disable-gpu', '--window-size=1400,900',
  '--host-resolver-rules=MAP * 127.0.0.1, EXCLUDE localhost', '--allow-insecure-localhost', 'about:blank'
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const wr = chrome.stdio[3], rd = chrome.stdio[4];
let id = 0, buf = '';
const pending = new Map(), handlers = [];
rd.on('data', (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf('\0')) !== -1) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
    else handlers.forEach((h) => h(m));
  }
});
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const i = ++id; pending.set(i, { res, rej });
  wr.write(JSON.stringify({ id: i, method, params, sessionId }) + '\0');
});
handlers.push((m) => {
  if (m.method === 'Runtime.exceptionThrown') consoleErrors.push('exception: ' + JSON.stringify(m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrors.push('console.error: ' + m.params.args.map((a) => a.value || a.description).join(' '));
});
async function attach(targetId) {
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId);
  return sessionId;
}
async function ev(sessionId, expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
  if (r.exceptionDetails) throw new Error('eval failed: ' + expr + ' :: ' + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description));
  return r.result.value;
}
async function open(url, init) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const s = await attach(targetId);
  await send('Page.enable', {}, s);
  if (init) await send('Page.addScriptToEvaluateOnNewDocument', { source: init }, s);
  await send('Page.navigate', { url }, s);
  await sleep(1500);
  return { targetId, s };
}

const SHOTS = process.env.SHOTS;
async function shot(sess, name, w, h) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }, sess);
  await sleep(500);
  const r = await send('Page.captureScreenshot', { format: 'png' }, sess);
  fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'));
}
let exitCode = 0;
try {
  const { id: extId } = await send('Extensions.loadUnpacked', { path: ROOT });
  pass('extension loads (Extensions.loadUnpacked)', !!extId, extId);
  await sleep(1000);
  const { targetInfos } = await send('Target.getTargets');
  const swInfo = targetInfos.find((t) => t.type === 'service_worker' && t.url.includes(extId));
  pass('service worker running', !!swInfo, swInfo && swInfo.url);
  const sw = await attach(swInfo.targetId);
  const ctl = await open(`chrome-extension://${extId}/about:blank`.replace('about:blank','dashboard.html?mode=demo'));
  const bg = (m) => ev(ctl.s, `chrome.runtime.sendMessage(${JSON.stringify(m)})`);

  // --- nothing is recorded before the user agrees
  const pre = await open('http://shop.test:' + PORT + '/');
  const preCount = await ev(sw, `chrome.storage.local.get(null).then(a => Object.keys(a).filter(k=>k.startsWith('tm_scan_')).length)`);
  pass('no scanning before consent', preCount === 0, String(preCount));
  const cb = await ev(ctl.s, `(async()=>{await new Promise(r=>setTimeout(r,300)); return 0})()`);
  await send('Target.closeTarget', { targetId: pre.targetId });
  await bg({ type: 'setConsent', consent: true });
  // --- scan a page with third parties
  const site = await open('http://shop.test:' + PORT + '/');
  await sleep(1500);
  const tabId = await ev(sw, `chrome.tabs.query({}).then(t => (t.find(x => (x.url||'').includes('shop.test'))||{}).id)`);
  pass('chrome.tabs.get exposes tab.url without "tabs" permission', await ev(sw, `chrome.tabs.get(${tabId}).then(t => (t.url||'').includes('shop.test'))`));
  await bg({type:'flush'});
  const scan = JSON.parse(await ev(sw, `chrome.storage.local.get(null).then(a => JSON.stringify(Object.entries(a).filter(([k]) => k.startsWith('tm_scan_')).map(([,v]) => v)))`));
  const s0 = scan.find((s) => s.site === 'shop.test');
  pass('scan stored for shop.test', !!s0);
  const hosts = s0 ? Object.keys(s0.domains) : [];
  console.log('   hosts:', hosts.join(', '));
  pass('third-party hosts observed', ['www.google-analytics.com', 'connect.facebook.net', 'securepubads.g.doubleclick.net', 'cdnjs.cloudflare.com', 'mystery-host.example', 'static.shop.test'].every((h) => hosts.includes(h)));
  const raw = JSON.stringify(s0 || {});
  pass('no URL paths/query stored', !/analytics\.js|fbevents|\/a\.png|gpt\.js|x\.css|p\.gif/.test(raw));
  pass('stats match requests (total = sum of domain counts)', s0 && s0.total === Object.values(s0.domains).reduce((a, d) => a + d.n, 0), s0 && ('total=' + s0.total));

  // --- dashboard
  const dash = await open(`chrome-extension://${extId}/dashboard.html?tab=${tabId}#overview`);
  await sleep(800);
  const txt = (sel) => ev(dash.s, `document.querySelector(${JSON.stringify(sel)}) ? document.querySelector(${JSON.stringify(sel)}).innerText : null`);
  const ov = await txt('#view');
  pass('dashboard overview shows scanned site', /shop\.test/.test(ov));
  pass('overview shows 4-part observed/classified/tracker/unknown panel', /Observed connections/i.test(ov) && /Rule-based classifications/i.test(ov) && /Known tracker matches/i.test(ov) && /Unknown/i.test(ov));
  pass('no invented 0-100 score', !/\/100|observed footprint|Connection indicator/i.test(ov));
  const nav = await ev(dash.s, `[...document.querySelectorAll('#nav button')].map(b=>b.innerText.trim())`);
  pass('sidebar has all 8 sections', JSON.stringify(nav) === JSON.stringify(['Overview', 'Live Scan', 'Data Flow Map', 'Trackers', 'Digital Footprint', 'Scan History', 'Settings', 'About TraceMe']), nav.join('|'));
  pass('footer credit on dashboard', /Developed by Muhammad Fozan/.test(await txt('.foot')));
  const goto = async (v) => { await ev(dash.s, `document.querySelector('#nav button[data-view="${v}"]').click()`); await sleep(400); };

  await shot(dash.s, 'overview', 1280, 800);
  await goto('live');
  const live = await txt('#view');
  pass('live feed lists domains + categories', /google-analytics\.com/.test(live) && /Analytics/.test(live) && /Advertising/.test(live));

  await goto('trackers');
  const tr = await txt('#view');
  pass('trackers page: matches + explanation + glossary', /google-analytics/.test(tr) && /Why this category/i.test(tr) && /What is a known tracker match/i.test(tr));
  pass('unknown host labelled Unknown, not harmful', /mystery-host\.example/.test(tr) && /Unknown does not mean harmful/.test(tr));

  await goto('map');
  const nodes = await ev(dash.s, `document.querySelectorAll('#mapSvg .node[data-host]').length`);
  pass('map draws nodes from scan data', nodes >= 6, nodes + ' nodes');
  await ev(dash.s, `document.querySelector('#mapSvg .node[data-host="www.google-analytics.com"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  await sleep(300);
  const det = await txt('#detailHost');
  pass('node selection shows detail panel', /www\.google-analytics\.com/.test(det) && /Classification \(rule-based\)/i.test(det) && /Known tracker match\s*Yes/i.test(det.replace(/\s+/g, ' ')));
  await shot(dash.s, 'map', 1280, 800);
  await ev(dash.s, `document.querySelector('[data-act=mapZoomIn]').click()`);
  const k = await ev(dash.s, `document.getElementById('mapVp').getAttribute('transform')`);
  pass('zoom changes transform', /scale\(1\.250\)/.test(k), k);
  await ev(dash.s, `(()=>{const i=document.getElementById('mq'); i.value='facebook'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await sleep(300);
  const dim = await ev(dash.s, `[document.querySelectorAll('#mapSvg .node.dim').length, document.querySelectorAll('#mapSvg .node.hit').length]`);
  pass('map search dims non-matches and highlights match', dim[1] === 1 && dim[0] >= 4, JSON.stringify(dim));
  await ev(dash.s, `(()=>{const i=document.getElementById('mq'); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await ev(dash.s, `document.querySelector('#legendHost [data-cat=advertising]').click()`);
  await sleep(300);
  pass('category filter hides advertising nodes', await ev(dash.s, `!document.querySelector('#mapSvg .node[data-host="securepubads.g.doubleclick.net"]')`));

  await goto('footprint'); pass('footprint renders', /Scans stored/.test(await txt('#view')));
  await goto('history'); pass('history lists scan with Open/Report/Delete', /shop\.test/.test(await txt('#view')) && /Delete/.test(await txt('#view')));
  await goto('about');
  const ab = await txt('#view');
  pass('about shows developer credit + version', /Developed by Muhammad Fozan/.test(ab) && /Version 1\.1\.0/.test(ab));
  await shot(dash.s, 'about', 1280, 800);
  await goto('settings');
  await shot(dash.s, 'settings', 1280, 800);
  pass('settings: privacy, permissions, version, category visibility', /Privacy information/.test(await txt('#view')) && /webRequest/.test(await txt('#view')) && /Category visibility/.test(await txt('#view')));
  await ev(dash.s, `(()=>{const c=document.querySelector('[data-cat-vis=social]'); c.checked=false; c.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await sleep(500);
  pass('category visibility persists', await ev(sw, `chrome.storage.local.get('tm_settings').then(r => r.tm_settings.hiddenCats.includes('social'))`));
  await bg({type:'setHiddenCats', cats:[]});

  // --- report
  await goto('overview');
  await ev(dash.s, `document.querySelector('[data-act=report]').click()`);
  await sleep(300);
  const rep = await txt('#reportBody');
  pass('report has no score, has limitations', !/heuristic score|INDICATOR/.test(rep) && /LIMITATIONS/.test(rep) && /Muhammad Fozan/.test(rep));
  await ev(dash.s, `document.getElementById('reportDlg').close()`);

  // --- demo mode labelled
  const demo = await open(`chrome-extension://${extId}/dashboard.html?mode=demo#overview`);
  await sleep(2500);
  await shot(demo.s, 'demo', 1280, 800);
  const dtxt = await ev(demo.s, `document.getElementById('banner').innerText + '|' + document.getElementById('statusText').innerText`);
  pass('demo mode labelled SIMULATED', /SIMULATED DATA - NOT A LIVE SCAN/i.test(dtxt) && /Simulated/i.test(dtxt));

  // --- popup (stub tabs.query so the popup targets the scanned tab)
  const stub = `(()=>{const t=${JSON.stringify({ id: tabId, url: 'http://shop.test:' + PORT + '/' })}; chrome.tabs.query=()=>Promise.resolve([t]);})()`;
  const pop = await open(`chrome-extension://${extId}/popup.html`, stub);
  await sleep(1000);
  await shot(pop.s, 'popup', 380, 640);
  const num = (i) => ev(pop.s, `document.getElementById('${i}').innerText`);
  const pv = { total: +(await num('sTotal')), uniq: +(await num('sUnique')), trk: +(await num('sTrack')), first: +(await num('sFirst')), third: +(await num('sThird')) };
  console.log('   popup:', JSON.stringify(pv));
  pass('popup stats come from real scan', pv.total === s0.total && pv.uniq === hosts.length && pv.first + pv.third === pv.uniq && pv.trk >= 3, JSON.stringify(pv));
  pass('popup status Monitoring + credit', /Monitoring/i.test(await num('statusText')) && /Muhammad Fozan/.test(await ev(pop.s, `document.querySelector('.pfoot').innerText`)));

  // clear with confirmation
  await ev(pop.s, `document.getElementById('clearBtn').click()`);
  pass('clear asks for confirmation first', await ev(pop.s, `!document.getElementById('confirm').classList.contains('hidden')`));
  await ev(pop.s, `document.getElementById('confirmNo').click()`);
  pass('cancel keeps the scan', (await num('sTotal')) === String(s0.total));
  await ev(pop.s, `document.getElementById('clearBtn').click(); document.getElementById('confirmYes').click()`);
  await sleep(1500);
  pass('confirmed clear resets scan', (await num('sTotal')) === '0', await num('sTotal'));

  // pause / resume
  await ev(pop.s, `document.getElementById('pauseBtn').click()`);
  await sleep(800);
  pass('pause shows Paused', /Paused/i.test(await num('statusText')));
  const before = await ev(sw, `chrome.storage.local.get(null).then(a => Object.keys(a).filter(k=>k.startsWith('tm_scan_')).length)`);
  await send('Page.navigate', { url: 'http://shop.test:' + PORT + '/' }, site.s);
  await sleep(1800);
  const after = await ev(sw, `chrome.storage.local.get(null).then(a => Object.keys(a).filter(k=>k.startsWith('tm_scan_')).length)`);
  pass('no new requests recorded while paused', before === after, before + ' -> ' + after);
  await ev(pop.s, `document.getElementById('pauseBtn').click()`);
  await sleep(600);
  await send('Page.navigate', { url: 'http://shop.test:' + PORT + '/' }, site.s);
  await sleep(2000);
  await bg({type:'flush'});
  const again = JSON.parse(await ev(sw, `chrome.storage.local.get(null).then(a => JSON.stringify(Object.entries(a).filter(([k]) => k.startsWith('tm_scan_')).map(([,v]) => v.total)))`));
  pass('resume records again', again.some((n) => n > 5), JSON.stringify(again));

  // unsupported page message
  const stub2 = `(()=>{chrome.tabs.query=()=>Promise.resolve([{id:1,url:'chrome://settings'}]);})()`;
  const pop2 = await open(`chrome-extension://${extId}/popup.html`, stub2);
  pass('popup explains unscannable pages', /cannot be scanned/.test(await ev(pop2.s, `document.getElementById('unsupportedTitle').innerText`)));

  // clearAll via background
  await bg({type:'clearAll'});
  await sleep(500);
  pass('clear all removes stored scans', (await ev(sw, `chrome.storage.local.get(null).then(a => Object.keys(a).filter(k=>k.startsWith('tm_scan_')).length)`)) <= 1);

  // manifest sanity
  const mf = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  pass('manifest: MV3, permissions minimal', mf.manifest_version === 3 && JSON.stringify(mf.permissions) === '["webRequest","storage"]');
  pass('no unexpected console errors', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' || '));
} catch (e) {
  console.error('HARNESS ERROR', e);
  exitCode = 2;
} finally {
  chrome.kill('SIGKILL'); server.close();
  fs.rmSync(profile, { recursive: true, force: true });
  const failed = results.filter((r) => !r[1]);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(exitCode || (failed.length ? 1 : 0));
}
