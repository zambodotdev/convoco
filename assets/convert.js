/* Convoco — sitewide conversion layer (convert.js)
   Pairs with /assets/convert.css. Integrate on every page with:
     <link rel="stylesheet" href="/assets/convert.css">
     <script src="/assets/convert.js" defer></script>

   Behavior:
   (a) Pages WITHOUT their own #stickybar get an injected mobile-only sticky
       claim bar: white "Claim my room" button linking to /#claim-form,
       microcopy "3 meetings free · no card". It appears after the visitor
       scrolls past ~70% of the first viewport.
   (b) Pages WITH #stickybar (the homepage) keep their own bar and scroll
       rule; this layer only enhances it: the bar is suppressed whenever any
       claim form is intersecting the viewport (IntersectionObserver) and
       re-shows when none is.
   (c) Fully inert on /claim, /upgrade, /billing, /recover — the visitor is
       already converting or paying there, so no bar is injected or enhanced.
   (d) Reduced motion: show/hide only, no transition (handled in convert.css;
       this script never animates anything itself).
   (e) While a bar is visible on mobile, <body> gets .convoco-bar-on so
       convert.css adds bottom padding (incl. safe-area inset) and the bar
       never permanently covers footer text.

   Vanilla JS, no dependencies. Defensive: every step is guarded and the
   whole layer fails silently rather than throwing on a host page.
*/
(function () {
  'use strict';

  var EXCLUDED_PATHS = ['/claim', '/upgrade', '/billing', '/recover'];
  var MOBILE_QUERY = '(max-width: 640px)';
  var CLAIM_FORM_SELECTOR = [
    '#claim-form',
    '#claim-form-2',
    'form[action="/claim"]',
    'form[id^="claim"]',
    'form.convoco-claim-form',
    '#meet-form'
  ].join(',');

  function normalizePath(pathname) {
    try {
      var p = String(pathname || '/');
      p = p.replace(/\/index\.html?$/i, '');
      p = p.replace(/\/+$/, '');
      return p === '' ? '/' : p;
    } catch (e) {
      return '/';
    }
  }

  function isExcluded() {
    try {
      var p = normalizePath(window.location && window.location.pathname);
      for (var i = 0; i < EXCLUDED_PATHS.length; i++) {
        if (p === EXCLUDED_PATHS[i] || p.indexOf(EXCLUDED_PATHS[i] + '/') === 0) {
          return true;
        }
      }
    } catch (e) { /* if we cannot tell, do not suppress the layer */ }
    return false;
  }

  function isMobile() {
    try {
      return !!(window.matchMedia && window.matchMedia(MOBILE_QUERY).matches);
    } catch (e) {
      return false;
    }
  }

  function init() {
    try {
      if (isExcluded()) return;
      if (!document.body) return;

      var existingBar = null;
      try { existingBar = document.getElementById('stickybar'); } catch (e) { existingBar = null; }

      if (existingBar) {
        enhanceExistingBar(existingBar);
      } else {
        injectBar();
      }
    } catch (e) { /* conversion layer must never break a page */ }
  }

  /* Shared: track whether any claim form is currently intersecting. */
  function watchClaimForms(onChange) {
    var forms = [];
    try { forms = Array.prototype.slice.call(document.querySelectorAll(CLAIM_FORM_SELECTOR)); }
    catch (e) { forms = []; }
    if (!forms.length) { onChange(false); return; }

    var intersecting = new Array(forms.length);
    for (var i = 0; i < intersecting.length; i++) intersecting[i] = false;

    function report() {
      for (var j = 0; j < intersecting.length; j++) {
        if (intersecting[j]) { onChange(true); return; }
      }
      onChange(false);
    }

    if (typeof window.IntersectionObserver === 'function') {
      try {
        var io = new window.IntersectionObserver(function (entries) {
          try {
            for (var k = 0; k < entries.length; k++) {
              var idx = forms.indexOf(entries[k].target);
              if (idx > -1) intersecting[idx] = !!entries[k].isIntersecting;
            }
            report();
          } catch (e) { /* ignore observer errors */ }
        }, { threshold: 0 });
        for (var m = 0; m < forms.length; m++) {
          try { io.observe(forms[m]); } catch (e) { /* ignore */ }
        }
        return;
      } catch (e) { /* fall back to rect checks below */ }
    }

    /* Fallback (no IntersectionObserver): rect check on scroll/resize. */
    function rectCheck() {
      try {
        var vh = window.innerHeight || 0;
        var vw = window.innerWidth || 0;
        for (var n = 0; n < forms.length; n++) {
          var r = forms[n].getBoundingClientRect();
          intersecting[n] = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
        }
        report();
      } catch (e) { /* ignore */ }
    }
    try {
      window.addEventListener('scroll', rectCheck, { passive: true });
      window.addEventListener('resize', rectCheck);
    } catch (e) { /* ignore */ }
    rectCheck();
  }

  function setBodyPad(on) {
    try {
      if (!document.body || !document.body.classList) return;
      if (on && isMobile()) document.body.classList.add('convoco-bar-on');
      else document.body.classList.remove('convoco-bar-on');
    } catch (e) { /* ignore */ }
  }

  /* (b) Homepage: suppress the existing bar while a claim form is visible.
     Coordinator fix (engineering swarm, 2026-12-18): the first version also
     ran a MutationObserver on the bar's class attribute that re-invoked
     sync(), and mirrored bar visibility into body padding. Both are feedback
     channels — an observer callback that writes the attribute it observes,
     and a body-padding write that changes document height, which re-fires
     scroll and intersection callbacks. Under headless/virtual-time rendering
     the page never settled (screenshots timed out; bisect-verified: removing
     this function cured it, removing the video or the form watcher did not).
     This version therefore: no MutationObserver, no body padding on the
     homepage path (the bar predates this layer and shipped without it), and
     sync() writes to the DOM only on an actual state transition. */
  function enhanceExistingBar(bar) {
    var formVisible = false;
    var lastSuppressed = null;

    function sync() {
      try {
        if (formVisible === lastSuppressed) return;
        lastSuppressed = formVisible;
        if (formVisible) bar.classList.add('convoco-suppressed');
        else bar.classList.remove('convoco-suppressed');
      } catch (e) { /* ignore */ }
    }

    watchClaimForms(function (visible) { formVisible = visible; sync(); });
    sync();
  }

  /* (a) Everywhere else: inject the claim bar. */
  function injectBar() {
    var bar = document.createElement('div');
    bar.className = 'convoco-claimbar';
    bar.id = 'convoco-claimbar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Claim your Convoco room');

    var micro = document.createElement('span');
    micro.className = 'convoco-claimbar-micro';
    micro.textContent = '3 meetings free · no card';

    var btn = document.createElement('a');
    btn.className = 'convoco-claimbar-btn';
    btn.href = '/#claim-form';
    btn.textContent = 'Claim my room';

    bar.appendChild(micro);
    bar.appendChild(btn);
    document.body.appendChild(bar);

    var formVisible = false;
    var pastThreshold = false;
    var ticking = false;
    var lastShow = null;
    var lastSuppressed = null;

    function sync() {
      try {
        var show = pastThreshold && !formVisible;
        /* Write to the DOM only on state transitions — repeated writes are
           what fed the render loop fixed in enhanceExistingBar above. */
        if (show !== lastShow) {
          lastShow = show;
          if (show) bar.classList.add('convoco-on');
          else bar.classList.remove('convoco-on');
          setBodyPad(show);
        }
        if (formVisible !== lastSuppressed) {
          lastSuppressed = formVisible;
          if (formVisible) bar.classList.add('convoco-suppressed');
          else bar.classList.remove('convoco-suppressed');
        }
      } catch (e) { /* ignore */ }
    }

    function measure() {
      ticking = false;
      try {
        var vh = window.innerHeight || document.documentElement.clientHeight || 0;
        var y = window.scrollY != null ? window.scrollY
          : (document.documentElement.scrollTop || 0);
        pastThreshold = vh > 0 && y > vh * 0.7;
      } catch (e) { pastThreshold = false; }
      sync();
    }

    function requestMeasure() {
      if (ticking) return;
      ticking = true;
      if (typeof window.requestAnimationFrame === 'function') {
        try { window.requestAnimationFrame(measure); return; } catch (e) { /* fall through */ }
      }
      measure();
    }

    watchClaimForms(function (visible) { formVisible = visible; sync(); });

    try {
      window.addEventListener('scroll', requestMeasure, { passive: true });
      window.addEventListener('resize', requestMeasure);
      if (window.matchMedia) {
        var mq = window.matchMedia(MOBILE_QUERY);
        if (mq && typeof mq.addEventListener === 'function') mq.addEventListener('change', sync);
        else if (mq && typeof mq.addListener === 'function') mq.addListener(sync);
      }
    } catch (e) { /* ignore */ }
    measure();
  }

  try {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  } catch (e) { /* never throw */ }
})();

/* Robust one-tap copy (funnel audit, 2026-12-18). The page-local
   handlers this replaces set the button to "Copied" even when the
   clipboard write was unavailable or rejected (in-app browsers,
   denied permission) — a false success at the exact step where the
   user carries the connect line to their agent. convocoCopy reports
   "Copied" only when a copy actually happened: async clipboard API
   first, legacy selection copy as fallback, and if neither works it
   selects nothing and tells the user to long-press the line instead
   of lying about it. */
(function () {
  'use strict';
  window.convocoCopy = function (text, btn) {
    function ok() {
      if (!btn) return;
      var old = btn.getAttribute('data-label') || btn.textContent;
      btn.setAttribute('data-label', old);
      btn.textContent = 'Copied';
      setTimeout(function () { btn.textContent = old; }, 2200);
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { ta.setSelectionRange(0, ta.value.length); } catch (e) {}
      var done = false;
      try { done = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      if (done) { ok(); return; }
      if (btn) btn.textContent = 'Long-press the line to copy it';
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(ok, fallback);
      } else {
        fallback();
      }
    } catch (e) { fallback(); }
  };
})();
