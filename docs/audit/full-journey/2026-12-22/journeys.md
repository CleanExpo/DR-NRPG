# Journeys: NRPG, 22/12/2026

Screens: desktop, tablet and phone.

| Journey | Person | Starts at | What must be true at the end | What happens next |
| --- | --- | --- | --- | --- |
| J1 ask a question | visitor | `/contact` | the message is in the database once, and the visitor gets an email | staff get an email; a customer record is made |
| J2 report damage | property owner | `/claim/step-1` | the claim is saved once, with every answer; the reference on the screen is the record's own id | a contractor search is queued once; an email carries the same reference |
| J3 open an account | client | `/signup` | one account, the set-up answers are stored, the dashboard opens and still opens after a refresh | a welcome email; the set-up checklist counts the answers |
| J4 open an account | contractor | `/signup` | one account and one contractor profile; the email address is confirmed through the emailed link | the contractor dashboard opens |
| J5 sign in, sign out, reset the password | client | `/login` | the client dashboard opens; after signing out it is closed; the emailed link sets a new password once | the old password stops working |
| J6 sign in, sign out, confirm the address | contractor | `/login` | the contractor dashboard opens; after signing out it is closed; an old confirmation link is explained and a new one works | the address is confirmed |

The password reset was walked for a client only. A contractor uses the same page and the same route. The specs in
`apps/web/e2e/journeys` name the J6 tests "J5 contractor".

## What the journeys were also tried with

Not every journey has every one of these. The tests in `apps/web/e2e/journeys` and `apps/web/src/__tests__/forms` show which.

- blank answers, spaces only, wrong formats and passwords that do not match;
- two presses in the same instant;
- the database refusing the record (an outage);
- the reply lost on the way back, an empty reply, and a page from something other than this app;
- the mail provider refusing the message;
- a refresh, a second tab, signing out and coming back.

## Where the data was followed

| From | To | How it was checked |
| --- | --- | --- |
| contact form | `contact_enquiries` | read back from the database |
| claim form | `public_claims` | read back, answer by answer, with the incident time |
| saved claim | `background_jobs` | one contractor search for each claim, at the right priority |
| saved claim | email | opened in the stand-in mailbox and compared |
| sign-up and set-up | `users`, `user_preferences`, `contractor_preferences`, `contractor_profiles` | read back |
| reset and confirm-email links | the page the link opens | opened from the email |

Not followed: what happens after a search is queued. The worker that offers a claim to contractors has unit tests and its own
go-live switch, and was not run here.
