# Inventory: NRPG, 22/12/2026

Counted from the code by the audit's `inventory.py`. Each row is a lead to check in the running app, not a verdict.

| What | Count |
| --- | --- |
| Pages | 255 |
| API routes | 383 |
| Files with forms | 130 |
| Files with buttons | 421 |
| Placeholder marks (sample data, "coming soon", notes to finish) | 285 |
| Links to nowhere (`href="#"`) | 3 |
| Links to a page that was not found | 58 |
| Pages no link was found to | 69 |
| Outside services | 9 |

Links to nowhere: `/training`, `/support` and `/dashboard/contractor/onboarding/nrpg`.

Outside services named in the code: sign-in, email, notifications, AI, PDF, database (two clients), card payments and webhooks.

## Walked in a browser in this audit

`/contact`, `/claim/step-1` to `/claim/step-3`, `/claim/success`, `/signup`, `/login`, `/auth/reset-password`,
`/auth/verify-email`, both set-up screens, and the first page of the client and contractor dashboards.

## Not walked: UNVERIFIED

- A signed-in client asking for a service, comparing offers, booking, paying and leaving a review.
- A contractor registering an ABN and insurance, training, receiving an offer, bidding, invoicing and being paid.
- Card payments and refunds.
- Staff and admin pages, reports and PDFs.
- Inviting a team member, closing an account.
- Photo upload with a real storage account.
- The remaining pages in the counts above.
