<div align="center">

<img src="icons/logo-256.png" alt="TraceMe logo" width="112">

# TraceMe

**Your Data. Your Trail.**

A privacy-awareness Chrome extension that shows which domains a website connects to, and explains why each one is labelled the way it is.

<sub>Developed by <b>Muhammad Fozan</b></sub>

</div>

> **Logo note:** the logo shown here is an interim stand-in. The official artwork replaces it via `tools/build-icons.py` (see [Logo and icons](#logo-and-icons)).

## Overview
TraceMe is a Chrome Manifest V3 extension. When you load a page, it lists the domains your browser contacted, labels each one with a transparent rule list, and draws the result as an interactive Data Flow Map. Everything runs on your device.

## Problem
A single web page often loads resources from dozens of other domains: fonts, video, payments, analytics, ads. Browsers do not show this in a form that is easy to read, so it is hard to see who a page is talking to.

## Solution
TraceMe observes request metadata (host, resource type, method, status) for pages you open and presents it in plain language. It keeps three things separate: what was **observed**, how a domain was **classified** by the built-in rules, and whether it is a **known tracker match**. Unlisted domains are shown as Unknown, not as harmful.

> A third-party connection does not prove that personal data was collected, sold or shared. TraceMe shows who your browser talked to, not what was sent.

## Features
- **Popup:** monitoring status, requests observed, unique domains, first-party and third-party domains, known tracker matches, category bar, Pause/Resume, Clear Scan (with confirmation).
- **Dashboard:** Overview, Live Scan, Data Flow Map, Trackers, Digital Footprint, Scan History, Settings, About.
- **Categories:** First Party, Advertising, Analytics, Known Tracker, Social Media, CDN / Cloud, Other Third Party, Unknown. A category appears only if a scanned domain matched it.
- **Explanations:** every label has a "why this category" reason and a glossary.
- **Controls:** pause, resume, clear current scan, clear history, hide categories in the display.
- **Text report** per scan, created only when you copy or download it.
- **First-run consent:** nothing is observed until you agree.
- **Simulated demo:** fictional data, always labelled SIMULATED, never stored.

## Screenshots
| Overview | Data Flow Map |
|---|---|
| ![Overview](store/screenshots/overview.png) | ![Data Flow Map](store/screenshots/map.png) |

| Popup | Settings |
|---|---|
| ![Popup](store/screenshots/popup-1280x800.png) | ![Settings](store/screenshots/settings.png) |

| Simulated demo (fictional data) | About |
|---|---|
| ![Simulated demo](store/screenshots/demo.png) | ![About](store/screenshots/about.png) |

Screenshots were captured by the automated test (`tools/e2e.mjs`) against a local test page, not real browsing.

## Data Flow Map
The scanned website sits at the centre. Each observed domain is a node connected to it by a line. Node colour shows the category, node size reflects request count, and dashed outlines mark Unknown domains. You can search domains, toggle categories, zoom, pan, and select a node to see what was observed (requests, types, methods, first/last seen) and the rule that produced its label. The map draws only connections that were actually observed, up to 80 external domains.

## Technology
Plain JavaScript (no framework, no build step, no runtime dependencies), HTML, CSS and inline SVG, using Chrome extension APIs (`webRequest`, `storage`, `action`, `runtime`, `tabs` calls). Development tooling only: Python 3 with Pillow and NumPy for icon and promo-image generation, and Node.js for the end-to-end test over the Chrome DevTools Protocol.

## Installation
1. Clone or download this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the repository folder (the one containing `manifest.json`).
4. A dashboard tab opens. Read the disclosure and click **Agree and start scanning**.
5. Open any website, then click the TraceMe toolbar icon. Pages that were already open need a reload.
6. To try it without browsing, use **Open test page** in the dashboard.

Enable "Allow in Incognito" on the extension card if you want it there.

## Permissions
| Permission | Why |
|---|---|
| `webRequest` | Observe request metadata. Never blocks or changes requests. |
| `storage` | Keep scans and settings locally. |
| Host access `http://*/*`, `https://*/*` | Chrome only delivers request events for sites the extension can access. You can restrict this under chrome://extensions > TraceMe > Site access. |

Not requested: `tabs`, cookies, history, downloads. There are no content scripts.

## Privacy
- Stored locally in `chrome.storage.local`: website host names, domains contacted, counters, and request type/method/status.
- Never stored: full URLs, query strings, cookies, headers, request bodies, page content, form data, passwords.
- TraceMe makes no network requests of its own and has no analytics or accounts.
- The bundled test page, only when you open it, requests a few public files from well-known third-party hosts so there is something to observe.
- You can pause, clear the current scan, or delete all history at any time.

Full text: [docs/PRIVACY_POLICY.md](docs/PRIVACY_POLICY.md) (draft).

## Known limitations
- Cannot see inside encrypted traffic or prove what data was sent.
- The classification list is small (113 entries), so many domains show as Unknown.
- First-party detection is name-based and uses a short list of multi-part suffixes, not the full Public Suffix List.
- Chrome blocks extensions on chrome:// pages and the Web Store.
- Caps: 40 scans, 400 domains per scan, 120 recent requests per scan.
- Chrome may restart the MV3 service worker, and requests during a restart can be missed.
- Tested on macOS with Google Chrome only.

## Logo and icons
Save the official logo as `brand/traceme-logo.png` and run `python3 tools/build-icons.py`. It writes `icons/icon16|32|48|128.png` (128 is 96px art plus 16px padding) and `icons/logo-256.png`. Without that file it falls back to `brand/logo-interim.png` and prints a warning.

## Development
```
node tools/e2e.mjs                                   # 40 checks in real Chrome (macOS Chrome path in the script)
SHOTS=store/screenshots node tools/e2e.mjs && python3 tools/build-store-assets.py
sh tools/package.sh                                   # builds dist/traceme-<version>.zip
```
More: [docs/AUDIT.md](docs/AUDIT.md), [docs/STORE_LISTING.md](docs/STORE_LISTING.md).

## Roadmap
Larger, community-reviewable classification list; per-site comparison over time; JSON export; optional host permissions to reduce the install warning; localisation.

---

<div align="center"><sub>TraceMe &middot; Your Data. Your Trail.<br>Developed by <b>Muhammad Fozan</b></sub></div>
