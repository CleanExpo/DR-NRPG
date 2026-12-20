# Disaster Recovery — NRPG Platform

## Act on the request

Start every task with `/spm`; it picks skills from the skills library index. Don't load skills that aren't needed.

When Phill asks for something, deliver the whole thing, not the smallest version of it: research how the best teams do it, then design it, build the back end, wire it up and test it end to end. Go past the literal ask. Add what he hasn't thought of, and show him what is possible that he didn't know about. Never ask whether to do the next step of something he has already asked for. Stop and ask only before you spend money, change production or live data, use or create a secret, delete something, or merge. If a detail is missing, pick the sensible default, say which one in one line, and keep going.

## Project Identity
- **Type**: Next.js 15 SaaS platform (pnpm + turbo monorepo; web app in `apps/web/`)
- **Stack**: TypeScript · Prisma · PostgreSQL (Supabase) · Redis · Tailwind CSS
- **Status**: Production Ready — https://disasterrecovery.com.au
- **Locale**: en-AU | DD/MM/YYYY | AUD | AEST/AEDT

---

## Scaffold Structure

| Directory | Purpose |
|-----------|---------|
| `.claude/agents/` | 27 specialist agents — each file carries its own description; the roster table is in `docs/agent/claude-reference.md` |
| `.claude/blueprints/` | Task blueprints: `feature`, `bugfix`, `migration`, `refactor` |
| `.claude/commands/` | Slash commands: `/verify`, `/minion`, `/audit`, `/ralph`, etc. |
| `.claude/data/` | Design tokens, toolsheds, trusted sources, verified claims |
| `.claude/hooks/` | Pre/post hooks + scripts (auto-runs on events) |
| `.claude/memory/` | CONSTITUTION · compass · current-state · architectural-decisions |
| `.claude/notebooklm/` | NotebookLM notebook registry |
| `.beads/` | Interaction + issue tracking |
| `.skills/` | 40+ reusable skill modules (custom/) |
| `skills/` | Project-specific skills (australian, backend, design, etc.) |
| `docs/` | Internal docs, guides, release notes |
| `scripts/` | Dev, deploy, verify, setup scripts |

---

## Commands Reference

| Command | Purpose |
|---------|---------|
| `/verify` | Run verification suite |
| `/minion` | One-shot Blueprint DAG execution |
| `/audit` | Full codebase audit |
| `/new-feature` | Kick off feature spec interview |
| `/ui-review` | Design standards review |
| `/fix-types` | TypeScript error remediation |
| `/ralph` | Chaos/regression testing |
| `/bootstrap` | Project bootstrap |
| `/skill-manager` | Install/update skills |

---

## Quick Commands
```bash
npm run dev            # Development server
npm run build          # Production build
npm run test           # Run tests
npm run db:push        # Push Prisma schema
npm run db:studio      # Open Prisma Studio
bash scripts/verify.sh # Full verification
pwsh scripts/health-check.ps1  # Health check
```

---

## Architecture Routing

| Domain | Location |
|--------|----------|
| Pages & UI | `apps/web/app/` (Next.js App Router) |
| API routes | `apps/web/app/api/` |
| Components | `apps/web/components/`, `apps/web/src/components/` |
| Database schema | `apps/web/prisma/schema.prisma` |
| Services | `apps/web/lib/` |
| Auth | `apps/web/lib/auth.ts`, `apps/web/src/lib/auth/` + `apps/web/middleware.ts` |
| Styles | `styles/globals.css` + Tailwind |

---

## Critical Rules

1. **NO PHONE, NO ADDRESS, NO EMAIL DISPLAYED** — The platform is fully AI-automated online. Never display phone numbers, email addresses, street addresses, or business locations anywhere in the UI. All contact/support is handled via the online contact form and AI chat. This applies to all public pages, dashboards, footers, headers, CTAs, and schema visible to users.
2. **Australian English** — colour, mould, organisation, licence, centre
3. **Contractors are independent** — Platform facilitates matching only
4. **Retrieval-First** — Query memory → skills → grep BEFORE loading docs inline
5. **No self-verification** — All work verified by `verification` agent, never the author
6. **State on disk** — Decisions written to `.claude/memory/architectural-decisions.md`
7. **Design system** — Scientific Luxury enforced. OLED black `#050505`. No generic Tailwind defaults.

---

## Drift Recovery

If context feels wrong, re-read in order:
```bash
cat .claude/memory/CONSTITUTION.md
cat .claude/memory/current-state.md
cat .claude/memory/architectural-decisions.md
```

---


## More, on demand

These sections moved, word for word, to `docs/agent/claude-reference.md` so they no longer load into every session. Each line says when you must open it:

- Agent Roster — open before dispatching or choosing an agent
- OMX Workflow Protocols (DR-324) — open before any BUILD task (its clarification gate and execution protocol apply to all BUILDs)
- RALPLAN-DR: [BUILD-XXX] — open when writing any P0/P1 BUILD plan (a P0/P1 plan without this block is not approved)
- Karpathy-Inspired Coding Guidelines — open before writing or changing code
- Sub-agent doctrine (persistent specialists) — open before starting a subagent or multi-round agent work

Agent roster details live in `.claude/agents/` (each agent file has its own description), so the roster table was not needed here.
