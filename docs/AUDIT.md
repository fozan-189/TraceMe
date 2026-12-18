# TraceMe project audit (before changes)

Audited version: 1.0.0. A full copy of that state is in `../TraceMe_backup_original`.

## What exists and works
- MV3 service worker (`background.js`) using non-blocking `chrome.webRequest` events. State is kept in memory, flushed (debounced) to `chrome.storage.local`, and re-hydrated on worker restart. Listeners are registered at top level, which MV3 requires.
- Storage layer (`storage.js`) sanitises everything it reads, stores no URLs/paths/queries, caps scans (40), domains per scan (400) and feed entries (120).
- Classification (`tracker-list.js`): 113 hand-written rules matched on whole DNS labels (longest match wins). A heuristic registrable-domain function decides first/third party. Unlisted domains are "Unknown".
- Dashboard: overview, live feed, SVG data flow map, trackers, footprint, settings, text report, simulated demo mode (in memory only, labelled).
- CSP is `script-src 'self'; object-src 'self'`; no remote code, no `eval`, output is HTML-escaped.

## Findings
| # | Finding | Severity | Resolution in 1.1.0 |
|---|---------|----------|---------------------|
| 1 | `tabs` permission requested but not needed. Chrome already returns `tab.url` for hosts covered by host permissions. | Permission | Removed. Verified by test: `chrome.tabs.get` still returns the URL. |
| 2 | `http://*/*` + `https://*/*` host access | Permission | Kept. `webRequest` only delivers events for hosts the extension can access, so this is the narrowest set that supports the single purpose. Documented in the store text, README and Settings. |
| 3 | A 0-100 "connection indicator" with invented weights and a "Minimal/Light/Extensive footprint" label | Honesty | Removed. Replaced with four separate counts: observed, rule-based classifications, known tracker matches, unknown. |
| 4 | "Confidence: high/medium" shown per domain | Honesty | Replaced with a plain description of how the match happened (exact list match, subdomain of listed domain, multi-purpose domain, not in list). |
| 5 | Nothing was recorded or disclosed before first use, yet the extension stores the host names of visited sites (web browsing activity). Google's user-data FAQ says local-only handling still needs disclosure and a privacy policy. | Policy | First-run disclosure and explicit agreement. Nothing is observed until the user agrees. Verified by test. |
| 6 | Navigation lacked Scan History and About; no category-visibility setting; no clear-current from the dashboard | Missing features | Added. |
| 7 | `confirm()` dialogs for destructive actions | UX | Replaced by in-page dialogs; popup uses an inline confirmation. |
| 8 | Popup "Clear Current" had no confirmation | UX / data loss | Added confirmation. |
| 9 | Map had no zoom, pan or search | Missing feature | Added. |
| 10 | No loading or error states in the dashboard | UX | Added. |
| 11 | Old "eye" logo, not the official brand | Branding | Replaced with the official TraceMe logo (`brand/traceme-logo.png`); icons generated from it. |
| 12 | Bundled test page makes real requests to third-party hosts when opened | Disclosure | Kept (it is how users can see a scan work). Disclosed in the privacy policy, About and README. |

## Not found
No remote scripts, no network calls made by the extension itself, no `eval`, no content scripts, no duplicated listeners. Minor dead CSS (gauge) left from the removed indicator was not deleted.
