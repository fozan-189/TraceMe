# Chrome Web Store listing pack for TraceMe 1.1.0

Nothing here is published automatically. Google approval is not claimed or implied.

## Basics
- **Name:** TraceMe
- **Short description (max 132 chars, 125 used):** See which domains a website connects to. Local-only privacy awareness with a live feed, data flow map and plain explanations.
- **Category:** Productivity (or Developer Tools). Pick the one you prefer.
- **Single purpose statement:** TraceMe shows users which domains their browser connects to while a website loads, and explains each connection with a rule-based label.
- **Developer credit:** Developed by Muhammad Fozan (shown in the dashboard footer, About page and popup).

## Detailed description
Your Data. Your Trail.

TraceMe shows who your browser talks to when a page loads. Open any website and see the domains it connects to as a live feed and an interactive Data Flow Map.

WHAT YOU GET
- Popup: requests observed, unique domains, first-party and third-party domains, known tracker matches, and a category breakdown.
- Dashboard: Overview, Live Scan, Data Flow Map (search, filters, zoom, pan, node details), Trackers, Digital Footprint, Scan History, Settings.
- Plain-language reasons for every label, with a glossary for first-party, third-party, advertising, analytics, known tracker matches and unknown domains.
- Pause, resume, clear the current scan, or delete all history at any time.
- Optional text report for a scan.

HONEST BY DESIGN
- TraceMe shows connections your browser made. It cannot see inside encrypted traffic and does not prove that data was collected, sold or shared.
- Labels come from a small, readable built-in list. Many domains appear as Unknown, and Unknown does not mean harmful.
- There is no score, rating or safety verdict.

PRIVACY
- Everything stays on your device. TraceMe sends nothing anywhere, has no account and no analytics.
- It stores host names, counters and request type/method/status. It never stores full URLs, cookies, page content, passwords or form data.
- Nothing is recorded until you agree on first run.

TraceMe never blocks or changes requests.

Developed by Muhammad Fozan.

## Feature list
Live request observation; first/third-party detection; rule-based categories (First Party, Advertising, Analytics, Known Tracker, Social Media, CDN / Cloud, Other Third Party, Unknown); interactive map; searchable domain list; local history; text report; first-run consent; simulated demo (clearly labelled).

## Permission justifications (paste into the dashboard)
| Permission | Justification |
|---|---|
| `webRequest` | Required to observe request metadata (host, type, method, status) so TraceMe can list the domains a page connects to. Used in non-blocking mode only. Requests are never blocked, redirected or modified. |
| `storage` | Stores scan summaries and the user's settings locally so the dashboard and history work. |
| Host permissions `http://*/*`, `https://*/*` | Chrome delivers `webRequest` events only for hosts the extension has access to. A page can contact any domain, so observing the real list of connections needs access to all http(s) hosts. No page content is read and no content scripts are injected. |

Removed in 1.1.0: `tabs` (not needed).
Remote code: none. All scripts are packaged.

## Privacy tab answers (suggested, verify against your final build)
- Data handled: **Web history / browsing activity** (domains of sites visited and contacted). Local only.
- Not handled: personally identifiable information, health, financial, authentication, personal communications, location, user activity (keystrokes, clicks), website content.
- Certify: not sold or transferred to third parties; not used for purposes unrelated to the single purpose; not used for creditworthiness or lending.
- Privacy policy URL: host `docs/PRIVACY_POLICY.md` at a public URL (for example GitHub Pages or a gist) and paste it. **Required**, even though data is local only.

## Policy review notes
1. Broad host access draws extra review. The justification above is the technical reason.
2. Local-only handling of browsing activity still requires disclosure and a policy. Done in-product (first-run consent) and in the policy draft.
3. Test page contacts third-party hosts on user action. Disclosed in the policy.
4. Do not describe TraceMe as "blocking", "protecting", "certified" or "Google approved".
5. Check that the name "TraceMe" does not conflict with an existing trademark.

## Assets checklist
| Asset | Spec | Status |
|---|---|---|
| Store icon | 128x128 PNG, 96px art + 16px padding | `store/icon-128-store.png` generated from the **interim** mark. Regenerate with the official logo. |
| Screenshots | 1-5, 1280x800 (or 640x400) | `store/screenshots/*.png` (overview, map, about, settings, demo, popup-1280x800). Re-capture after the official logo is in. Demo shot is labelled SIMULATED. |
| Small promo tile | 440x280 (recommended) | `store/promo-small-440x280.png` (interim logo) |
| Marquee | 1400x560 (optional) | `store/promo-marquee-1400x560.png` (interim logo) |
| Privacy policy URL | public URL | **Manual** |
| Support/contact email | in dashboard | **Manual** |

## Submission checklist
- [ ] Save official logo as `brand/traceme-logo.png`, run `python3 tools/build-icons.py`
- [ ] `SHOTS=store/screenshots node tools/e2e.mjs` then `python3 tools/build-store-assets.py`
- [ ] Review screenshots for personal data (the test uses a local fictional host)
- [ ] `node tools/e2e.mjs` passes
- [ ] `sh tools/package.sh` and upload `dist/traceme-1.1.0.zip`
- [ ] Fill listing text, permission justifications, privacy answers, policy URL, contact email
- [ ] Enter the developer account and verify identity (Google requirement)
- [ ] Submit for review manually. Do not claim approval until Google grants it.
