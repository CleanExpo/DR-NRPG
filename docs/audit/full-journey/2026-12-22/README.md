# Full journey audit: NRPG, 22/12/2026

Tickets: UNI-4253 (this app), UNI-4148 (all apps). Read `summary.md` first.

## Step 0: the bar

1. **Metric:** journeys LIVE AND PROVEN, out of journeys found. Second: faults found by customers each month.
2. **Baseline:** 0. On main at `24414e30`, all 43 desktop checks of the first version of the journeys failed.
   Command: `cd apps/web && ./node_modules/.bin/playwright test -c e2e/journeys/playwright.config.ts`.
3. **10x target:** every journey that brings in work or money is LIVE AND PROVEN, and customer-found faults drop to a tenth.
4. **Checks:** the command above, `npm run type-check`, `npm run lint` and `npm test` in `apps/web`, and a production build.
5. **Budget:** one run of three hours, three rounds, subscription accounts only.

## How it was run

- A production build on a MacBook, with a throwaway Postgres 16 on `127.0.0.1`, and local stand-ins for the mail provider and
  the security check. No real key can be used: `e2e/journeys/isolated-env.ts` is an allow list.
- Nothing was sent to a real person, charged, or written to a production database.
- Lane A is Claude Code, which also wrote the repairs. Lane B is Codex, because the Cursor plan has no allowance for its GPT
  model until 01/01/2027. Codex wrote its own tests without seeing lane A's, and judged its own logs and pictures.
- A local run can never be called live. That needs the production re-run named in `summary.md`.
