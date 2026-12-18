# TraceMe Privacy Policy (draft)

Last updated: 2026-12-18 (update this date when you publish).
Developer: Muhammad Fozan. Contact: **[add your contact email before publishing]**

## Summary
TraceMe shows which domains your browser connects to while a website loads. It works entirely on your device. It does not send data to the developer or to any third party, has no accounts, and contains no advertising or analytics of its own.

## What TraceMe handles
After you agree on first run, TraceMe observes request metadata through Chrome's `webRequest` API for pages you load in http(s) tabs:
- the host name of the website you opened (for example `example.com`);
- the host names of every server that page contacts;
- for each request: resource type, HTTP method, and the result (status code or error name);
- counters and timestamps.

This is web browsing activity, because it reveals which sites you visited.

## What TraceMe does not collect
Full URLs, paths, query strings, cookies, request or response bodies, headers, page content, passwords, form data, messages, or any account information. TraceMe has no content scripts and cannot read pages.

## Where it is stored and for how long
In `chrome.storage.local` on your device. At most 40 scans are kept (the oldest finished scans are removed first), each with at most 400 domains and the latest 120 request records. Settings (paused, consent, hidden categories) are stored the same way. Data stays until you delete it or uninstall the extension.

## Your controls
Pause or resume scanning (popup or Settings). Clear the current scan (popup or dashboard). Delete a single scan or clear all history (Scan History or Settings). Withdraw by uninstalling.

## Sharing and transfer
None. TraceMe makes no network requests of its own. Data is not sold, not used for advertising, not used for credit or lending decisions, and not read by any person. Exports (the text report) are created only when you click Copy or Download and are saved or copied by you.

## Test page
The optional bundled test page (opened only by you) requests a small fixed set of public files from third-party hosts such as Google Analytics, Facebook, Cloudflare and others, without cookies or referrer, so that TraceMe has something to observe. Those hosts may see a request from your IP address, as with any web request.

## Limits of what TraceMe shows
TraceMe cannot see inside encrypted traffic. A connection to a domain labelled advertising, analytics or tracker does not prove that personal data was collected, sold or shared. Classifications come from a small built-in list and many domains appear as Unknown.

## Limited Use disclosure
The use of information received from Chrome APIs adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements. Data is used only to provide the user-facing features described above.

## Changes
Material changes will be described in the store listing and release notes.
