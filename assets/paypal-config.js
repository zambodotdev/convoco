/* ============================================================================
   CONVOCO — PAYPAL CONFIG. THE ONLY PAYMENT FILE THAT EVER NEEDS EDITING.

   Paste the two values from Brennan's PayPal Business account
   (brennanzambo@zambo.dev, account name "Zambo") into the two slots below.
   Nothing else in the site changes. Then redeploy the site folder as-is.

   - clientId : PayPal developer dashboard -> Apps & Credentials -> Live ->
                the "Convoco" app -> Client ID. (Public by design: it appears
                in the source of every checkout page on the internet. It is
                NOT the secret key. The secret key never goes in this file,
                in this site, or in chat — it stays in the PayPal dashboard.)
   - planId   : The $29/month subscription plan's ID (starts with "P-").
                Created once in the PayPal Business account; see
                PAYMENT-RAILS.md for the exact click-path.

   Until both slots hold real values, the /upgrade sheet shows its static
   fallback and nothing can be charged. That is deliberate.
   ========================================================================== */
window.CONVOCO_PAYPAL = {
  clientId: "BAAmtezGugaclkYJ6vxdndB2iYg5uhfWRO3ynrVsJMCkGSDXWlm9-WV1vZqGJ9cLZXSRCq2LizWtlMGEQc",
  planId: "P-5U4875009P1733714NMSHSZY",
  currency: "USD"
};
