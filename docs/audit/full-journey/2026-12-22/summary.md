# Summary: NRPG full journey audit, 22/12/2026

**0 of 6 journeys are LIVE AND PROVEN.** The repairs are on a branch, the audit ran on a MacBook, and the live site cannot send
email yet. A local pass is never a live pass.

## What a person could not do before, and can on this branch

| A person | Before | On this branch |
| --- | --- | --- |
| Reports damage | The claim was saved, but no search for a contractor ever started | The search is queued once, and the page says so only when it was |
| Reports damage with photos | A later search would have written over the photo links and flood answers | Only the claim form writes them |
| Forgets a password | The reset failed for every account | The emailed link works once, and the old password stops |
| Opens a client account | The dashboard crashed, and the checklist could never be finished | Both work, on desktop, tablet and phone |
| Opens a contractor account | Answers were lost or changed, with no way to sign out | Answers are saved whole or not at all, and sign out is checked |
| Sends a form while the database falters | The page could say "not saved" about something that was saved | It says that it could not confirm, and that sending again is safe |
| Changes a set-up answer during a slow save | The change was lost without a word | The answers hold still until the save has answered |
| Is a contractor with a travel limit saved earlier | It was asked for in miles | It is still shown in miles, and new answers are in kilometres |
| Shares a computer | An unfinished claim stayed in the browser for the next person | Each person's claim has a place of its own in the tab. Nobody else sees it, signing out removes it, and only the person who sent a claim sees its receipt |
| Is a contractor on the last set-up question | A purchase button led away from the page, and the answers were lost | The purchase is on the training page, and the form says so |
| Fails to sign out | The dashboard could wipe the warning and look finished | The warning stays until the person is signed out |
| Is in danger | The advice to call 000 was off the screen on a phone | It appears beside the answer that was just given |
| Uses a browser that refuses storage | Every page of the site broke | The site works, and a claim can be sent |

On main, all 43 desktop checks in the first version of these journeys failed.

## What the two auditors found on this branch

Every check of both auditors passes on the commit named in `coverage-matrix.md` (174 and 72 checks, and 3,171 unit tests). A pass from Codex also needs a good picture, and it passed **49 of 72 screens**. The other
23 show two faults that are still open on UNI-4259: the client dashboard stays dark after a person chooses Light, and the
round chat buttons cover part of the dashboards. Journeys with such a screen are marked NOT PROVEN in `coverage-matrix.md`.

## What still stops NRPG working, worst first

1. **The live site cannot send email.** `https://nrpg.business/api/health` answered 503 at 19:47 AEST: the mail settings are
   missing (UNI-2959). A new contractor cannot confirm an address, so cannot finish joining.
2. **Background jobs are not running there** (RA-7233), so a queued search stays queued.
3. **Payments are not set up there** (DR-931).
4. **A search that runs cannot store its offers.** It writes an id the database refuses (UNI-4265). This was read from the code
   and not walked.
5. **A New Zealand property cannot be claimed for:** the number and postcode are refused (UNI-4259).
6. **Flood claims are not matched to flood specialists.** The database has no place to keep that (UNI-4259).
7. **Notifications never load.** The page now says so in place of "No notifications" (UNI-4259).

## What a merge changes

A visitor who is half way through a claim at the moment of the release starts again, because the draft is now kept in another place.

A public claim will queue a contractor search for the first time. The go-live switch and the compliance checks still decide who
is contacted, and they are unchanged. There is no database change in this branch.

## What was not checked

See "Found but not walked" in `coverage-matrix.md`. The largest gaps are what happens after a search is queued, payments, bids
and quotes, compliance papers, and every staff page. `docs/journeys/MATRIX.md` lists 126 areas; this audit covers the six
journeys a new customer or contractor meets first.

## To make a journey LIVE AND PROVEN

1. Merge this branch and let it deploy.
2. Set up email on the live site, then check that `/api/health` no longer reports it.
3. Name the test accounts to use there.
4. Both auditors run the same journeys against the live address, on the deployed commit.
