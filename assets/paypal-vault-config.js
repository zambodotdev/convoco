/* ============================================================================
   CONVOCO — VAULT CHECKOUT CONFIG (cutover sheet, vault-then-subscribe).

   Staged file: this is NOT the live config. At cutover it replaces the
   subscription sheet's config role for /upgrade (see vault-rebuild.md
   for the exact cutover steps). It carries the same public clientId as
   assets/paypal-config.js — and NO planId, deliberately: in the vault
   architecture there is no PayPal subscription plan. The first payment
   is a one-time order created by the Convoco core, the payment method
   is vaulted during it, and the core charges the vaulted method
   monthly. clientId is public by design (it appears in the source of
   every checkout page on the internet); the secret never appears in
   any site file — it lives only in the core's server-side config.
   ========================================================================== */
window.CONVOCO_PAYPAL_VAULT = {
  clientId: "BAAmtezGugaclkYJ6vxdndB2iYg5uhfWRO3ynrVsJMCkGSDXWlm9-WV1vZqGJ9cLZXSRCq2LizWtlMGEQc",
  currency: "USD",
  /* Where the Convoco core answers. Same origin in production
     (convoco.tech routes /api/* to the core); a local staging walk can
     point this at a local core, e.g. "http://localhost:8787". */
  coreBase: ""
};
