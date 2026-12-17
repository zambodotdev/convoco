/* ============================================================================
   CONVOCO — PAYPAL SUBSCRIPTION CHECKOUT (the one money door, /upgrade).

   Brennan's payment law, implemented literally:
     Apple Pay first, Google Pay second, debit/credit card third,
     PayPal LAST. Always on-page. Never a redirect away — except PayPal
     itself, which opens its own approval window (its flow, labeled on
     the page as the only rail that ever leaves). No Stripe, ever.

   How the order is enforced: each rail is its own PayPal Buttons instance
   in its own slot, rendered top-to-bottom in the order above. A rail
   renders only when PayPal reports it eligible on this device/browser
   (Apple Pay needs an Apple device + Safari, Google Pay needs an eligible
   browser/account, and so on). Ineligible rails simply don't appear and
   the remaining rails keep their order — a priority order, not a promise
   that every rail exists on every device (launch pack §4).

   The subscription is created ONLY when the host taps a rail on this
   sheet — which only exists at the meeting-#4 upgrade moment. The 3 free
   meetings are counted by Convoco, never by PayPal: the plan carries no
   trial period and no free cycles, so nothing bills until the upgrade
   tap, and the first charge lands that day (launch pack §4, §5.3).

   Reads its two IDs from assets/paypal-config.js. Unconfigured = the
   sheet's static fallback stays on screen and nothing can be charged.
   ========================================================================== */
(function () {
  "use strict";

  var mount = document.getElementById("convoco-checkout");
  if (!mount) return;

  /* Human handoff context: when an agent hits the free-meeting limit it
     hands its user this page's URL with the room and the reason attached
     (/upgrade?room=<slug>&reason=meeting4). Show that context above the
     sheet so the human knows exactly what ran out and where they land
     after paying. The slug is validated against the pack's room-name
     rules (§2.2) before it is ever written into the page. */
  (function showContext() {
    var banner = document.getElementById("convoco-context");
    if (!banner || !window.URLSearchParams) return;
    var q = new URLSearchParams(window.location.search);
    var room = q.get("room") || "";
    if (!/^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$/.test(room) || room.length < 3) return;
    var lines = {
      meeting4: "Your agent ran your 3 free meetings in this room and hit the limit. One tap below and it is back in your next meeting.",
      renewal_failed: "This room's last renewal payment did not go through. One tap below and your agent keeps joining your meetings."
    };
    var reason = lines[q.get("reason")] ? q.get("reason") : "meeting4";
    banner.innerHTML =
      "Room: <strong>convoco.tech/" + room + "</strong>. " + lines[reason] +
      ' After you pay, head back to <a href="/' + room + '">your room</a>.';
    banner.hidden = false;
    mount.setAttribute("data-room", room);
  })();

  var cfg = window.CONVOCO_PAYPAL || {};
  var configured =
    cfg.clientId && cfg.planId &&
    cfg.clientId.indexOf("PASTE_") !== 0 &&
    cfg.planId.indexOf("PASTE_") !== 0;

  if (!configured) {
    mount.setAttribute("data-state", "awaiting-config");
    if (window.console && console.info) {
      console.info("[convoco] PayPal rails not configured yet; static sheet shown, nothing can be charged.");
    }
    return;
  }

  /* Rails in Brennan's order. FUNDING keys are the PayPal JS SDK's. */
  var RAILS = [
    { slot: "convoco-rail-applepay",  funding: "APPLEPAY",  note: null },
    { slot: "convoco-rail-googlepay", funding: "GOOGLEPAY", note: null },
    { slot: "convoco-rail-card",      funding: "CARD",      note: null },
    { slot: "convoco-rail-paypal",    funding: "PAYPAL",    note: "PayPal opens its own window." }
  ];

  var attempts = 0;
  var locked = false;

  function section(id) { return document.getElementById(id); }

  function flash(el) {
    if (!el) return;
    el.classList.add("state-flash");
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(function () { el.classList.remove("state-flash"); }, 4000);
  }

  function lockAll(lock) {
    locked = lock;
    mount.classList.toggle("is-locked", lock);
    mount.setAttribute("aria-busy", lock ? "true" : "false");
  }

  function onError() {
    /* Decline script (pack §5.3): the sheet never closes, no meeting is
       counted, nothing was charged, rails stay in order. After three
       failed attempts the email-me-a-link option joins the sheet. */
    attempts += 1;
    lockAll(false);
    flash(section("payment-decline"));
    if (attempts >= 3) {
      var em = section("payment-email-link");
      if (em) em.hidden = false;
    }
  }

  function onApprove(data) {
    /* Activation script (pack §5.3): sheet resolves, the meeting the host
       was starting starts on the same pasted link. The subscription ID is
       kept on the mount for the activation service to pick up. */
    mount.setAttribute("data-subscription-id", data && data.subscriptionID ? data.subscriptionID : "");
    mount.setAttribute("data-state", "paid");
    flash(section("payment-success"));
  }

  function renderRails(paypal) {
    var fallback = document.getElementById("convoco-checkout-fallback");
    var rendered = 0;

    RAILS.forEach(function (rail) {
      var host = document.getElementById(rail.slot);
      if (!host || !paypal.FUNDING || !paypal.FUNDING[rail.funding]) return;

      var button = paypal.Buttons({
        fundingSource: paypal.FUNDING[rail.funding],
        style: { height: 48, shape: "rect", tagline: false },
        createSubscription: function (data, actions) {
          if (locked) return; /* duplicate-tap guard: one room, one subscription */
          lockAll(true);
          return actions.subscription.create({ plan_id: cfg.planId });
        },
        onApprove: onApprove,
        onError: onError,
        onCancel: function () { lockAll(false); }
      });

      if (button.isEligible()) {
        button.render("#" + rail.slot).then(function () {
          rendered += 1;
          if (fallback && rendered === 1) fallback.hidden = true;
        });
      }
    });
  }

  /* Test seam: a stub SDK (same Buttons surface) can be injected before
     this script to render-test the sheet with no real credentials. In
     production nothing sets CONVOCO_PAYPAL_STUB and the real SDK loads. */
  if (window.CONVOCO_PAYPAL_STUB) {
    renderRails(window.CONVOCO_PAYPAL_STUB);
    return;
  }

  var sdk = document.createElement("script");
  sdk.src =
    "https://www.paypal.com/sdk/js?client-id=" + encodeURIComponent(cfg.clientId) +
    "&vault=true&intent=subscription&components=buttons" +
    "&currency=" + encodeURIComponent(cfg.currency || "USD");
  sdk.async = true;
  sdk.onload = function () { if (window.paypal) renderRails(window.paypal); };
  sdk.onerror = onError;
  document.head.appendChild(sdk);
})();
