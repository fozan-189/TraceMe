/* Shared UI helpers and icons for popup, dashboard and demo pages. */
(function (root) {
  'use strict';
  const TM = (root.TraceMe = root.TraceMe || {});

  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const pad = (n) => (n < 10 ? '0' : '') + n;

  const util = {
    esc: esc,
    time: (ts) => {
      const d = new Date(ts);
      return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    },
    dateTime: (ts) => {
      const d = new Date(ts);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + ' ' +
        pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    },
    duration: (ms) => {
      const s = Math.max(0, Math.round(ms / 1000));
      if (s < 60) return s + 's';
      const m = Math.floor(s / 60);
      if (m < 60) return m + 'm ' + (s % 60) + 's';
      return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
    },
    plural: (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's')
  };

  const P = {
    overview: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    live: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    map: '<circle cx="12" cy="12" r="3"/><circle cx="5" cy="5" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="19" cy="19" r="2"/><circle cx="5" cy="18" r="2"/><path d="M10 10 6.5 6.5M14 10.5l3.5-3M14 14l3.5 3.5M10 14l-3.5 3"/>',
    trackers: '<path d="M12 3 4 6v6c0 4.5 3.4 7.8 8 9 4.6-1.2 8-4.5 8-9V6z"/><circle cx="12" cy="11" r="2.5"/>',
    footprint: '<path d="M12 3a6 6 0 0 0-6 6v3"/><path d="M12 7a2 2 0 0 0-2 2v6c0 3 1 4.5 2 6"/><path d="M12 3a6 6 0 0 1 6 6v2.5"/><path d="M16 12v2c0 3-1 5-2.5 6.5"/><path d="M8 13c0 3 .6 5.2 1.8 7"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    play: '<path d="M8 5v14l11-7z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    download: '<path d="M12 4v12m0 0-4-4m4 4 4-4M5 20h14"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',
    dashboard: '<path d="M4 13a8 8 0 0 1 16 0"/><path d="M12 13l4-4"/><path d="M4 13h2M18 13h2"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/><path d="M12 12 18 6"/>'
  };

  const icon = (name, size) =>
    '<svg class="ico" width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[name] || '') + '</svg>';

  TM.util = util;
  TM.icon = icon;
})(typeof self !== 'undefined' ? self : this);
