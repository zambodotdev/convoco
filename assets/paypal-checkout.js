/* ============================================================================
   CONVOCO — PAYPAL SUBSCRIPTION CHECKOUT (the one money door, /upgrade).

   Rail order on the sheet: Apple Pay first, Google Pay second,
   debit/credit card third, PayPal last. The sheet starts on this page;
   debit/credit card and PayPal finish in PayPal's own hosted windows
   (its flow, labeled on the page). The wallet rails render only when
   PayPal reports them eligible on this device AND for this subscription
   flow — in the Subscriptions-API Buttons flow PayPal currently reports
   them ineligible regardless of configuration, so on most devices the
   card and PayPal rails are the sheet.

   How the order is enforced: each rail is its own PayPal Buttons instance
   in its own slot, rendered top-to-bottom in the order above. A rail
   renders only when PayPal reports it eligible on this device/browser
   (Apple Pay needs an Apple device + Safari, Google Pay needs an eligible
   browser/account, and so on). Ineligible rails simply don't appear and
   the remaining rails keep their order — a priority order, not a promise
   that every rail exists on every device.

   The subscription is created ONLY when the host taps a rail on this
   sheet — which only exists at the meeting-#4 upgrade moment. The 3 free
   meetings are counted by Convoco, never by PayPal: the plan carries no
   trial period and no free cycles, so nothing bills until the upgrade
   tap, and the first charge lands that day.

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
     rules before it is ever written into the page. */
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
      ' After you pay, head back to <a href="/' + room + '/connect">your room page</a>.';
    if (reason === "renewal_failed") {
      var h1 = document.querySelector("h1");
      if (h1) h1.textContent = "Your renewal didn't go through.";
    }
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

  /* Rails in display order. FUNDING keys are the PayPal JS SDK's. */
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
    /* FO-N2: the already-paid refusal below rejects its create promise,
       which PayPal reports here. It is not a decline: the room is paid,
       the message is already on screen, and the sheet stays as it is. */
    if (mount.getAttribute("data-state") === "already-paid") return;
    /* Decline handling: the sheet never closes, no meeting is
       counted, nothing was charged, rails stay in order. After three
       failed attempts the take-it-to-another-device option joins the
       sheet: a copy button carrying this sheet's own URL (room and
       reason included) — a recovery the page itself performs, not an
       email it merely promises. */
    attempts += 1;
    lockAll(false);
    flash(section("payment-decline"));
    /* Announce the decline (break-it finisher, 2026-12-18): the copy
       was pre-rendered, so a live region alone never fired. Rewriting
       the same words makes the region speak without changing them. */
    var dm = section("payment-decline-msg");
    if (dm) { var dt = dm.textContent; dm.textContent = ""; dm.textContent = dt; }
    if (attempts >= 3) {
      var em = section("payment-alt-device");
      if (em) em.hidden = false;
    }
  }

  /* The alt-device copy button: copies this sheet's exact URL so the
     payer can open it on another device with the room already on it. */
  (function wireCopyLink() {
    var btn = section("payment-copy-link");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var url = window.location.href;
      if (window.convocoCopy) { window.convocoCopy(url, btn); return; }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () {
          var old = btn.textContent; btn.textContent = "Copied";
          window.setTimeout(function () { btn.textContent = old; }, 2200);
        }, function () { btn.textContent = "Long-press the address bar to copy this page's link"; });
      } else {
        btn.textContent = "Long-press the address bar to copy this page's link";
      }
    });
  })();

  function onApprove(data) {
    /* Activation handling: sheet resolves, the meeting the host
       was starting starts on the same pasted link. The subscription ID is
       kept on the mount for the activation service to pick up.
       The payer lands on ONE success state — one line that
       says what happens next, plus the room link. No hunting. */
    mount.setAttribute("data-subscription-id", data && data.subscriptionID ? data.subscriptionID : "");
    mount.setAttribute("data-state", "paid");
    lockAll(false);
    var room = mount.getAttribute("data-room") || "";
    var paid = section("convoco-paid");
    if (paid) {
      var link = section("convoco-paid-room");
      var next = section("convoco-paid-next");
      if (room && link) {
        link.href = "/" + room + "/connect";
        link.textContent = "Go to your room page: convoco.tech/" + room + "/connect";
      }
      if (room && next) {
        next.textContent = "convoco.tech/" + room + " turns on the moment PayPal's confirmation reaches Convoco, the plan state shows on the room page, and your agent joins your next meeting on the same pasted link. Nothing to redo.";
      }
      paid.hidden = false;
    }
    ["convoco-rail-applepay", "convoco-rail-googlepay", "convoco-rail-card", "convoco-rail-paypal"].forEach(function (id) {
      var el = section(id); if (el) el.hidden = true;
    });
    var fb = section("convoco-checkout-fallback"); if (fb) fb.hidden = true;
    var note = section("convoco-rails-note"); if (note) note.hidden = true;
    var banner = section("convoco-context"); if (banner) banner.hidden = true;
    if (paid) flash(paid);
    /* Focus lands on the one next action (break-it finisher,
       2026-12-18): approval used to drop keyboard and screen-reader
       users wherever the closed sheet left them. */
    var paidLink = section("convoco-paid-room");
    if (paidLink) paidLink.focus();
  }

  function onSdkError() {
    /* The SDK itself failed to load: no payment was attempted, so the
       decline script would be a lie. Say exactly what happened, keep the
       room context on screen, charge nothing. */
    lockAll(false);
    var fb = section("convoco-checkout-fallback");
    if (fb) {
      fb.hidden = false;
      fb.textContent = "Payment options couldn't load. Check your connection and refresh this page. Nothing was charged.";
    }
  }

  function dropLabel(host) { if (!host) return; var l = host.querySelector(".rail-label"); if (l) l.remove(); }

  function renderRails(paypal) {
    var fallback = document.getElementById("convoco-checkout-fallback");
    var rendered = 0;

    /* Zero-rails watchdog: the SDK can
       load fine and still leave the sheet empty — every rail ineligible
       on this device, or every render failing. Without this, the
       disabled "Loading secure payment options…" state would sit
       forever at the pay moment. Six seconds after the SDK lands, if
       nothing has rendered and the sheet is not paid, say so honestly
       and unlock. A rail that renders late still wins: its render hides
       the fallback (below), and the paid state replaces the sheet. */
    window.setTimeout(function () {
      if (rendered === 0 && mount.getAttribute("data-state") !== "paid") {
        lockAll(false);
        var fb = section("convoco-checkout-fallback");
        if (fb) {
          fb.hidden = false;
          fb.textContent = "Payment options couldn't load for this browser. Nothing was charged. Try another browser or device.";
        }
      }
    }, 6000);

    RAILS.forEach(function (rail) {
      var host = document.getElementById(rail.slot);
      if (!host || !paypal.FUNDING || !paypal.FUNDING[rail.funding]) { dropLabel(host); return; }

      var button = paypal.Buttons({
        fundingSource: paypal.FUNDING[rail.funding],
        style: { height: 48, shape: "rect", tagline: false },
        createSubscription: function (data, actions) {
          if (locked) return; /* duplicate-tap guard: one room, one subscription */
          lockAll(true);
          /* custom_id is the binding the activation webhook resolves the
             room through (the service matches live events by the custom_id
             PayPal itself carried from this create call). Without it, a
             paid subscription could never be attributed to its room. The
             room gate below guarantees a room is always set before any
             rail can render, so this is never empty in practice. */
          var room = mount.getAttribute("data-room") || "";
          var create = function () {
            return actions.subscription.create({
              plan_id: cfg.planId,
              custom_id: room || undefined
            });
          };
          if (!room || !window.fetch) return create();
          /* FO-N2 plan-state check (elite swarm, 2026-12-18): a host who
             already pays for this room must never be able to stack a
             second live subscription on it from a stale sheet. Ask the
             core for the room's plan state first; a paid room with an
             ACTIVE subscription refuses here with the already-paid
             message instead of creating. A payment_failed or suspended
             room is NOT refused: re-subscribing is exactly how those
             rooms recover (the renewal_failed handoff lands here). The
             check is a guard, not a gate: a failed read falls through
             to the create, so it can never block a legitimate first
             payment. */
          return window.fetch("/api/v1/rooms/" + encodeURIComponent(room) + "/plan-summary", { headers: { accept: "application/json" } })
            .then(function (r) { return r && r.ok ? r.json() : null; })
            .then(function (ps) {
              if (ps && ps.state === "paid" && ps.subscription_status === "active") {
                mount.setAttribute("data-state", "already-paid");
                lockAll(false);
                var fb = section("convoco-checkout-fallback");
                if (fb) {
                  fb.hidden = false;
                  fb.textContent = "This room is already paid and its plan is live, so there is nothing to buy here. Head back to your room page: convoco.tech/" + room + "/connect";
                  flash(fb);
                }
                return Promise.reject(new Error("already_paid"));
              }
              return create();
            })
            .catch(function (e) {
              if (e && e.message === "already_paid") throw e;
              return create();
            });
        },
        onApprove: onApprove,
        onError: onError,
        onCancel: function () { lockAll(false); }
      });

      if (button.isEligible()) {
        button.render("#" + rail.slot).then(function () {
          rendered += 1;
          dropLabel(host);
          if (fallback && rendered === 1) fallback.hidden = true;
        });
      } else { dropLabel(host); }
    });
  }

  /* The fallback button must never look pressable while it is dead:
     the moment the sheet is configured, it becomes a disabled loading
     state until the first real rail renders over it. */
  function loadingState() {
    var fb = section("convoco-checkout-fallback");
    var btn = fb ? fb.querySelector("button") : null;
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = "";
    var sp = document.createElement("span");
    sp.className = "loadspin";
    sp.setAttribute("aria-hidden", "true");
    btn.appendChild(sp);
    btn.appendChild(document.createTextNode("Loading secure payment options…"));
  }

  function startCheckout() {
    loadingState();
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
    if ("fetchPriority" in sdk) sdk.fetchPriority = "high";
    sdk.onload = function () { if (window.paypal) renderRails(window.paypal); };
    sdk.onerror = onSdkError;
    document.head.appendChild(sdk);
    /* Load watchdog: onerror covers a refused connection, but a HUNG one
       (dropped packets, captive portal, a stalled CDN edge) fires neither
       load nor error — the spinner would sit forever at the exact moment
       the host is trying to pay. If the SDK has not produced window.paypal
       in 10s, land on the same honest fallback. A late-arriving SDK still
       wins: renderRails hides the fallback when the first rail renders. */
    window.setTimeout(function () { if (!window.paypal) onSdkError(); }, 10000);
  }

  /* The room gate. The designed arrival carries the room in the URL (the
     agent's handoff link) and this gate never appears: zero fields, as
     the friction law requires. A bare arrival — someone typed /upgrade,
     or a forwarded link lost its query — must never be able to pay into
     the void: a subscription created without its room in custom_id can
     never be attributed to a room, so the rails stay unrendered until a
     valid room name is entered. One field, only in the case that would
     otherwise be an orphaned payment. */
  if (mount.getAttribute("data-room")) {
    startCheckout();
  } else {
    var fb0 = section("convoco-checkout-fallback");
    var btn0 = fb0 ? fb0.querySelector("button") : null;
    if (btn0) { btn0.disabled = true; btn0.textContent = "Enter your room name to continue"; }
    var gate = document.createElement("div");
    gate.id = "convoco-room-gate";
    gate.setAttribute("role", "group");
    gate.setAttribute("aria-label", "Your room name");
    gate.innerHTML =
      '<label>Your room name, the payment has to land on your room.<br>' +
      '<input id="convoco-room-input" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="your-room" style="margin:8px 0 10px"></label>' +
      '<p style="margin:0 0 6px">It is the name in your room link, convoco.tech/&lt;name&gt;, your agent has it, and it is on your room page.</p>' +
      '<p id="convoco-room-error" role="alert" style="margin:0 0 6px" hidden></p>' +
      '<p style="margin:0 0 6px"><button type="button" id="convoco-room-continue" disabled>Continue</button></p>';
    mount.insertBefore(gate, mount.firstChild);
    var roomInput = gate.querySelector("#convoco-room-input");
    if (roomInput) roomInput.focus();
    var continueBtn = gate.querySelector("#convoco-room-continue");
    function roomNameValid() {
      var v = (roomInput.value || "").trim().toLowerCase();
      return /^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$/.test(v) && v.length >= 3;
    }
    function gateError(msg) {
      var er = gate.querySelector("#convoco-room-error");
      if (er) { er.textContent = msg || ""; er.hidden = !msg; }
    }
    function unlockRoom(v) {
      mount.setAttribute("data-room", v);
      var banner = section("convoco-context");
      if (banner) {
        banner.innerHTML =
          "Room: <strong>convoco.tech/" + v + "</strong>. One tap below and your agent is back in your meetings." +
          ' After you pay, head back to <a href="/' + v + '/connect">your room page</a>.';
        banner.hidden = false;
      }
      gate.hidden = true;
      startCheckout();
    }
    var checking = false;
    function tryUnlock() {
      if (!roomNameValid() || checking) return;
      var v = (roomInput.value || "").trim().toLowerCase();
      /* F-C6 existence check (UX swarm, 2026-12-18): a well-formed name
         is not enough — the payment has to land on a room that EXISTS.
         The core's public name check answers taken (claimed) /
         available / invalid; only "taken" renders the rails. An
         unclaimed name gets the not-claimed message and no rails, so
         nobody can pay into a room that was never claimed. */
      if (!window.fetch) { unlockRoom(v); return; }
      checking = true;
      if (continueBtn) continueBtn.disabled = true;
      gateError("");
      window.fetch("/api/rooms/check?name=" + encodeURIComponent(v), { headers: { accept: "application/json" } })
        .then(function (r) { return r && r.ok ? r.json() : null; })
        .then(function (res) {
          checking = false;
          if (res && res.state === "taken") { unlockRoom(v); return; }
          gateError("That room name isn't claimed yet. Check the name, it is the one in your room link, or claim it free on the home page first.");
          if (continueBtn) continueBtn.disabled = !roomNameValid();
        })
        .catch(function () {
          checking = false;
          gateError("Couldn't check that room name just now. Check your connection and press Continue again.");
          if (continueBtn) continueBtn.disabled = !roomNameValid();
        });
    }
    var gateTimer = null;
    if (roomInput) roomInput.addEventListener("input", function () {
      if (continueBtn) continueBtn.disabled = !roomNameValid();
      gateError("");
      if (gateTimer) window.clearTimeout(gateTimer);
      gateTimer = window.setTimeout(tryUnlock, 700);
    });
    if (continueBtn) continueBtn.addEventListener("click", function () {
      if (gateTimer) window.clearTimeout(gateTimer);
      tryUnlock();
    });
  }
})();
