# Coverage: NRPG, 22/12/2026

Commit walked: `6bf698badb0acab2056823159953d446207ee33e`, a production build on a MacBook. **Nothing here has been proven on the live site.**

Each number is checks passed out of checks run.

| Id | Journey | Claude: desktop | tablet | phone | Codex: desktop | tablet | phone | Local result | Live |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| J1 | visitor: ask a question | 8 of 8 | 8 of 8 | 8 of 8 | 4 of 4 | 4 of 4 | 4 of 4 | both passed | UNPROVEN |
| J2 | property owner: report damage | 19 of 19 | 19 of 19 | 19 of 19 | 4 of 4 | 4 of 4 | 4 of 4 | both passed | UNPROVEN |
| J3 | client: open a client account | 16 of 16 | 16 of 16 | 16 of 16 | 2 of 4 | 2 of 4 | 2 of 4 | NOT PROVEN | UNPROVEN |
| J4 | contractor: open a contractor account | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 4 | 2 of 4 | 2 of 4 | NOT PROVEN | UNPROVEN |
| J5 | client: sign in, sign out, reset the password | 11 of 11 | 11 of 11 | 11 of 11 | 3 of 4 | 2 of 4 | 2 of 4 | NOT PROVEN | UNPROVEN |
| J6 | contractor: sign in, sign out, confirm the address | 2 of 2 | 2 of 2 | 2 of 2 | 2 of 4 | 2 of 4 | 2 of 4 | NOT PROVEN | UNPROVEN |

## Found but not walked: UNVERIFIED

- What happens after a contractor search is queued. The worker was not run, and on the live site it is not running (RA-7233).
- Payments, payouts and subscriptions. Payments are not set up on the live site (DR-931).
- Clients: properties, service requests, quotes, bookings, reviews and offers.
- Contractors: opportunities, bids, compliance papers, training and financial pages.
- Staff and admin pages, reports and PDFs.
- Photo upload to the real store, the AI chat, and notifications.
- The 126 areas listed in `docs/journeys/MATRIX.md`, other than the pages above.

One picture for each journey, screen size and auditor is in `evidence/`. All names and addresses in them are made up.
