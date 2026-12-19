/* ============================================================================
   CONVOCO · VAULT CHECKOUT CONFIG (live since the 2026-12-19 flip;
   vault-flip-1219.md). This is the live config for /upgrade in the
   vault architecture. It carries the same public clientId as
   assets/paypal-config.js, and NO planId, deliberately: in the vault
   architecture there is no PayPal subscription plan. The first payment
   is a one-time order created by the Convoco core, the payment method
   is vaulted during it, and the core charges the vaulted method
   monthly. clientId is public by design (it appears in the source of
   every checkout page on the internet); the secret never appears in
   any site file; it lives only in the core's server-side config.
   ========================================================================== */
window.CONVOCO_PAYPAL_VAULT = {
  clientId: "BAAmtezGugaclkYJ6vxdndB2iYg5uhfWRO3ynrVsJMCkGSDXWlm9-WV1vZqGJ9cLZXSRCq2LizWtlMGEQc",
  currency: "USD",
  /* Where the Convoco core answers. Same origin in production
     (convoco.tech routes /api/* to the core); a local staging walk can
     point this at a local core, e.g. "http://localhost:8787". */
  coreBase: ""
};
