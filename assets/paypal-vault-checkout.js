/* ============================================================================
   CONVOCO · VAULT CHECKOUT (the money door, /upgrade).

   LIVE FILE since the 2026-12-19 flip (PAYPAL_BILLING_MODE=vault on
   the core + this file set serving /upgrade; record in
   vault-flip-1219.md).

   Brennan's payment law, implemented literally, and this time the
   mechanism can actually keep it:
     Apple Pay first, Google Pay second, debit/credit card third,
     PayPal LAST, every rail on this page. The first payment is a
     one-time Orders API checkout (the flow where the wallet rails and
     Card Fields are eligible), created SERVER-SIDE by the Convoco
     core with the vault attributes that save the buyer's payment
     method for the monthly renewals the core then charges itself.
     Apple Pay, Google Pay and card never leave this page; PayPal
     finishes in PayPal's own window (its named exception, labeled).

   Flow per rail:
     1. createOrder -> POST {core}/api/v1/rooms/<room>/billing/vault/order
        {rail}: the core builds the PayPal order (amount fixed
        server-side, custom_id = the room, vault attributes per rail)
        and returns its id.
     2. The rail collects the buyer's approval on this page (wallet
        sheet / card fields / PayPal window).
     3. onApprove -> POST .../billing/vault/capture {order_id}: the
        core captures, reads the vault result from PayPal, binds the
        token to the room server-side, and marks the room paid.
   The vault token never touches this page.

   The room gate is the subscription sheet's discipline, unchanged:
   the designed agent-handoff arrival carries ?room= and never sees a
   field; a bare arrival must name a valid room before any rail
   renders, because an order bound to no room can never settle one.
   ========================================================================== */
(function () {
  "use strict";

  var mount = document.getElementById("convoco-checkout");
  if (!mount) return;

  /* Human handoff context: the agent's link carries the room and a
     reason. The reason is a HINT, never a fact (swarm argue 3, C3-1):
     the sheet asserts a spent pool or a failed renewal ONLY when the
     core's plan-summary for THIS room says so (the FO-N2 pattern,
     ported to this sheet's render path). Any stale, forged, or
     wrong-reason link renders the neutral sheet. The banner names
     the room either way, so the buyer sees which room the payment
     lands on before any rail renders. */
  (function showContext() {
    var banner = document.getElementById("convoco-context");
    if (!banner || !window.URLSearchParams) return;
    var q = new URLSearchParams(window.location.search);
    var room = q.get("room") || "";
    if (!/^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$/.test(room) || room.length < 3) return;
    var reason = q.get("reason") || "";
    var tail = ' After you pay, head back to <a href="/' + room + '/connect">your room page</a>.';
    banner.innerHTML =
      "Room: <strong>convoco.tech/" + room + "</strong>. Keep this room on the plan below." + tail;
    banner.hidden = false;
    mount.setAttribute("data-room", room);
    var coreBase = (window.CONVOCO_PAYPAL_VAULT && window.CONVOCO_PAYPAL_VAULT.coreBase) || "";
    fetch(coreBase + "/api/v1/rooms/" + encodeURIComponent(room) + "/plan-summary")
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (plan) {
        if (!plan) return;
        var h1 = document.querySelector("h1");
        if (reason === "meeting4" && plan.free_meetings_left === 0) {
          if (h1) h1.textContent = "Your 3 free meetings are done.";
          banner.innerHTML =
            "Room: <strong>convoco.tech/" + room + "</strong>. Your 3 free meetings are used up. " +
            "Your last three meetings ended in receipts your clients can check. This keeps the next ones doing the same. " +
            "About $6 to $7 a meeting at one meeting a week. " +
            "One tap below and your agent is back in your next meeting." + tail;
        } else if (reason === "renewal_failed" && plan.renewal_state === "renewal_failed") {
          if (h1) h1.textContent = "Your renewal didn't go through.";
          banner.innerHTML =
            "Room: <strong>convoco.tech/" + room + "</strong>. This room's last renewal payment did not go through. " +
            "One tap below and your agent keeps joining your meetings." + tail;
        }
      })
      .catch(function () { /* the neutral sheet stands */ });
  })();

  var cfg = window.CONVOCO_PAYPAL_VAULT || {};
  var configured = cfg.clientId && cfg.clientId.indexOf("PASTE_") !== 0;
  if (!configured) {
    mount.setAttribute("data-state", "awaiting-config");
    if (window.console && console.info) {
      console.info("[convoco] Vault checkout not configured yet; static sheet shown, nothing can be charged.");
    }
    return;
  }
  var coreBase = cfg.coreBase || "";

  var attempts = 0;
  var locked = false;

  function section(id) { return document.getElementById(id); }
  function room() { return mount.getAttribute("data-room") || ""; }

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
    /* Decline script (pack §5.3), same as the live sheet: the sheet
       never closes, no meeting is counted, nothing was charged, rails
       stay in order. After three failed attempts the take-it-to-
       another-device option joins the sheet. */
    attempts += 1;
    lockAll(false);
    flash(section("payment-decline"));
    if (attempts >= 3) {
      var em = section("payment-alt-device");
      if (em) em.hidden = false;
    }
  }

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

  function onPaid() {
    /* One success state (friction law): what happened, and the room
       link. The renewal truth is on the room page and /billing. */
    mount.setAttribute("data-state", "paid");
    lockAll(false);
    var r = room();
    var paid = section("convoco-paid");
    if (paid) {
      var link = section("convoco-paid-room");
      var next = section("convoco-paid-next");
      if (r && link) {
        link.href = "/" + r + "/connect";
        link.textContent = "Go to your room page: convoco.tech/" + r + "/connect";
      }
      if (r && next) {
        next.textContent = "convoco.tech/" + r + " is live. Your agent joins your next meeting on the same pasted link, nothing to redo.";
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
  }

  function onSdkError() {
    lockAll(false);
    var fb = section("convoco-checkout-fallback");
    if (fb) {
      fb.hidden = false;
      fb.textContent = "Payment options couldn't load, check your connection and refresh this page. Nothing was charged.";
    }
  }

  /* ---- the core round-trips ---- */

  function createOrder(rail) {
    return fetch(coreBase + "/api/v1/rooms/" + encodeURIComponent(room()) + "/billing/vault/order", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rail: rail })
    }).then(function (res) {
      return res.json().then(function (j) {
        if (res.status !== 201 || !j.order_id) throw new Error("order_create_failed_" + res.status);
        return j.order_id;
      });
    });
  }

  function captureOrder(orderId) {
    return fetch(coreBase + "/api/v1/rooms/" + encodeURIComponent(room()) + "/billing/vault/capture", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ order_id: orderId })
    }).then(function (res) {
      return res.json().then(function (j) {
        if (res.status === 200 && j.status === "paid") { onPaid(); return j; }
        throw new Error("capture_failed_" + res.status);
      });
    }).catch(function (e) { onError(); throw e; });
  }

  /* ---- the rails, in law order ---- */

  function renderPaypalRail(paypal) {
    var host = section("convoco-rail-paypal");
    if (!host || !paypal.Buttons || !paypal.FUNDING) return 0;
    var button = paypal.Buttons({
      fundingSource: paypal.FUNDING.PAYPAL,
      style: { height: 48, shape: "rect", tagline: false },
      createOrder: function () {
        if (locked) return Promise.reject(new Error("locked"));
        lockAll(true);
        return createOrder("paypal");
      },
      onApprove: function (data) { return captureOrder(data.orderID); },
      onError: onError,
      onCancel: function () { lockAll(false); }
    });
    if (button.isEligible()) { button.render("#convoco-rail-paypal"); return 1; }
    return 0;
  }

  function renderCardRail(paypal) {
    var host = section("convoco-rail-card");
    if (!host || !paypal.CardFields) return 0;
    var cardFields = paypal.CardFields({
      createOrder: function () {
        if (locked) return Promise.reject(new Error("locked"));
        lockAll(true);
        return createOrder("card");
      },
      onApprove: function (data) { return captureOrder(data.orderID); },
      onError: onError
    });
    if (!cardFields.isEligible()) return 0;
    cardFields.NameField().render("#convoco-card-name");
    cardFields.NumberField().render("#convoco-card-number");
    cardFields.ExpiryField().render("#convoco-card-expiry");
    cardFields.CVVField().render("#convoco-card-cvv");
    var submit = section("convoco-card-submit");
    if (submit) {
      submit.hidden = false;
      submit.addEventListener("click", function () {
        cardFields.submit().catch(function () { onError(); });
      });
    }
    return 1;
  }

  function renderApplePayRail(paypal) {
    var host = section("convoco-rail-applepay");
    if (!host || !paypal.ApplePay || !window.ApplePaySession) return 0;
    var applepay = paypal.ApplePay();
    return applepay.config().then(function (config) {
      if (!config.isEligible) return 0;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "convoco-applepay-btn";
      btn.textContent = "Buy with Apple Pay · $29/month";
      btn.addEventListener("click", function () {
        if (locked) return;
        lockAll(true);
        createOrder("apple_pay").then(function (orderId) {
          var session = new window.ApplePaySession(3, {
            countryCode: config.countryCode,
            currencyCode: cfg.currency || "USD",
            merchantCapabilities: config.merchantCapabilities,
            supportedNetworks: config.supportedNetworks,
            total: { label: "Convoco", amount: "29.00", type: "final" }
          });
          session.onvalidatemerchant = function (event) {
            applepay.validateMerchant({ validationUrl: event.validationURL })
              .then(function (merchant) { session.completeMerchantValidation(merchant.merchantSession); })
              .catch(function () { session.abort(); onError(); });
          };
          session.onpaymentauthorized = function (event) {
            applepay.confirmOrder({
              orderId: orderId,
              token: event.payment.token,
              billingContact: event.payment.billingContact,
              shippingContact: event.payment.shippingContact
            }).then(function () {
              return captureOrder(orderId);
            }).then(function () {
              session.completePayment(window.ApplePaySession.STATUS_SUCCESS);
            }).catch(function () {
              session.completePayment(window.ApplePaySession.STATUS_FAILURE);
            });
          };
          session.oncancel = function () { lockAll(false); };
          session.begin();
        }).catch(function () { onError(); });
      });
      host.appendChild(btn);
      return 1;
    }).catch(function () { return 0; });
  }

  function renderGooglePayRail(paypal) {
    var host = section("convoco-rail-googlepay");
    if (!host || !paypal.GooglePay || !window.google || !window.google.payments) return 0;
    var googlepay = paypal.GooglePay();
    return googlepay.config().then(function (config) {
      if (!config.isEligible) return 0;
      var paymentsClient = new window.google.payments.api.PaymentsClient({ environment: "PRODUCTION" });
      var button = paymentsClient.createButton({
        onClick: function () {
          if (locked) return;
          lockAll(true);
          createOrder("google_pay").then(function (orderId) {
            var paymentDataRequest = {
              apiVersion: 2,
              apiVersionMinor: 0,
              allowedPaymentMethods: config.allowedPaymentMethods,
              transactionInfo: {
                totalPriceStatus: "FINAL",
                totalPrice: "29.00",
                currencyCode: cfg.currency || "USD",
                countryCode: config.countryCode
              },
              merchantInfo: { merchantName: "Convoco" },
              callbackIntents: ["PAYMENT_AUTHORIZATION"]
            };
            var client = new window.google.payments.api.PaymentsClient({
              environment: "PRODUCTION",
              paymentDataCallbacks: {
                onPaymentAuthorized: function (paymentData) {
                  return googlepay.confirmOrder({
                    orderId: orderId,
                    paymentMethodData: paymentData.paymentMethodData
                  }).then(function () {
                    return captureOrder(orderId);
                  }).then(function () {
                    return { transactionState: "SUCCESS" };
                  }).catch(function () {
                    return { transactionState: "ERROR", error: { intent: "PAYMENT_AUTHORIZATION", message: "The payment did not go through.", reason: "PAYMENT_DATA_INVALID" } };
                  });
                }
              }
            });
            client.loadPaymentData(paymentDataRequest).catch(function () { onError(); });
          }).catch(function () { onError(); });
        }
      });
      host.appendChild(button);
      return 1;
    }).catch(function () { return 0; });
  }

  function renderRails(paypal) {
    var fallback = section("convoco-checkout-fallback");
    var rendered = 0;
    function count(n) {
      rendered += n || 0;
      if (fallback && rendered >= 1) fallback.hidden = true;
    }
    /* Render in law order; wallet configs resolve async, so each rail
       mounts into its own fixed slot; the visual order is the slot
       order regardless of resolution order. */
    Promise.resolve(renderApplePayRail(paypal)).then(count);
    Promise.resolve(renderGooglePayRail(paypal)).then(count);
    count(renderCardRail(paypal));
    count(renderPaypalRail(paypal));

    /* Zero-rails watchdog (payment deep sweep): if nothing rendered
       in six seconds, say so honestly instead of spinning forever. */
    window.setTimeout(function () {
      if (rendered === 0 && mount.getAttribute("data-state") !== "paid") {
        lockAll(false);
        var fb = section("convoco-checkout-fallback");
        if (fb) {
          fb.hidden = false;
          fb.textContent = "Payment options couldn't load for this browser, nothing was charged. Try another browser or device.";
        }
      }
    }, 6000);
  }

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
    /* Test seam: a stub SDK (same surface) can be injected before this
       script to render-test the sheet with no real credentials. In
       production nothing sets CONVOCO_PAYPAL_STUB and the real SDK
       loads. The stub surface: Buttons, CardFields, ApplePay,
       GooglePay, FUNDING, plus window.ApplePaySession and
       window.google.payments for the wallet rails. */
    if (window.CONVOCO_PAYPAL_STUB) {
      renderRails(window.CONVOCO_PAYPAL_STUB);
      return;
    }
    var payJs = document.createElement("script");
    payJs.src = "https://pay.google.com/gp/p/js/pay.js";
    payJs.async = true;
    document.head.appendChild(payJs);
    var sdk = document.createElement("script");
    sdk.src =
      "https://www.paypal.com/sdk/js?client-id=" + encodeURIComponent(cfg.clientId) +
      "&vault=true&intent=capture&components=buttons,card-fields,applepay,googlepay" +
      "&currency=" + encodeURIComponent(cfg.currency || "USD");
    sdk.async = true;
    if ("fetchPriority" in sdk) sdk.fetchPriority = "high";
    sdk.onload = function () { if (window.paypal) renderRails(window.paypal); };
    sdk.onerror = onSdkError;
    document.head.appendChild(sdk);
    window.setTimeout(function () { if (!window.paypal) onSdkError(); }, 10000);
  }

  /* The room gate: identical discipline to the live sheet. */
  if (mount.getAttribute("data-room")) {
    startCheckout();
  } else {
    var fb0 = section("convoco-checkout-fallback");
    var btn0 = fb0 ? fb0.querySelector("button") : null;
    if (btn0) { btn0.disabled = true; btn0.textContent = "Enter your room name to continue"; }
    var gate = document.createElement("div");
    gate.id = "convoco-room-gate";
    gate.innerHTML =
      '<label>Your room name, the payment has to land on your room.<br>' +
      '<input id="convoco-room-input" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="your-room" style="margin:8px 0 10px"></label>' +
      '<p style="margin:0 0 6px">It is the name in your room link, convoco.tech/&lt;name&gt;, your agent has it, and it is on your room page.</p>';
    mount.insertBefore(gate, mount.firstChild);
    var roomInput = gate.querySelector("#convoco-room-input");
    var gateTimer = null;
    if (roomInput) roomInput.addEventListener("input", function () {
      if (gateTimer) window.clearTimeout(gateTimer);
      gateTimer = window.setTimeout(function () {
        var v = (roomInput.value || "").trim().toLowerCase();
        if (!/^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$/.test(v) || v.length < 3) return;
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
      }, 700);
    });
  }
})();
