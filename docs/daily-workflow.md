# Daily workflow: using the platform in everyday development

For every developer at MarketInk. Read this once; after that you mostly talk to Claude normally
and the `marketink` plugin pulls in the right knowledge.

## 1. What the platform is

Claude Code is our only AI coding tool. This repo gives it three kinds of shared knowledge, and
CI enforces the rules regardless of what Claude does:

| Layer | Built from | Gives Claude |
|---|---|---|
| Engineering standards | `standards/` (71 rules: 52 mvp, 19 production), loaded by the `standards` skill at the repo's level | "How do we do X here?" without reading long docs |
| Decision registry | `mi-decisions`, `decision-check` skill | "Did we already decide this, and why?" |
| Knowledge graph | `mi-graph`, `impact` skill | "What breaks if I change this?" |
| Claude Code integration | The `marketink` plugin: skills, reviewer agents, hooks | All of the above, used only when the task needs it |
| Quality and governance | Quality Gate + CI + branch protection | The real enforcement boundary |

The knowledge graph is one input among three, not the whole platform. Claude uses it when a change
touches shared code, not for every task.

## 2. Setup

Follow the [README](../README.md#1-set-up-on-your-machine-once): clone this repo and
`quality-gate` side by side, then install the plugin once from your clone. In short:

| Step | How |
|---|---|
| Clone both, same parent folder | `git clone …/ai-engineering-standards.git` and `git clone …/quality-gate.git` |
| Install the plugin (once) | `claude plugin marketplace add <clone path>` then `claude plugin install marketink@marketink-platform` |
| Graph prerequisite | The app repo's dependencies are installed (`mi-graph` borrows its `typescript`) |
| `pre-pr` prerequisite | None if `quality-gate` sits next to this clone; otherwise set `MARKETINK_QUALITY_GATE` |
| Update | `git pull` in both clones, then a new Claude session |

## 3. Day to day

| When you… | Say something like | What runs |
|---|---|---|
| Start a feature | "New feature: add lead scoring to contacts" | `new-feature`: plan (checks decisions and impact) → implement → checks → review |
| Are about to change shared code | "What's affected if I change `seal()`?" | `impact`: callers, routes, tables by operation, tests, governing ADRs |
| Are unsure about a rule | "Is there a decision about RLS by location?" | `decision-check`: finds and quotes the ADR |
| Touch the database | "Add a column for lead score" | `db-migration`: safe migration workflow |
| Want a second opinion | "Run the security reviewer on my changes" | `security-reviewer` / `architecture-reviewer` (read-only, evidence-quoted) |
| Are about to open a PR | "Run pre-PR checks" | `pre-pr`: the Quality Gate, the same checks CI runs |
| Make a new decision | "Record a decision: we use X for Y" | `mi-decisions new`, searchable from then on |

These run on their own, without asking:
- Claude cannot edit `.env` files (templates such as `.env.example` are fine).
- Claude cannot run `supabase db push` or `db reset --linked` against the remote database.
- Claude asks before editing a committed migration or running `migration repair`.
- When the repo sets `claude.stop_check`, Claude keeps fixing until that check passes.

You can also run the tools directly from the app repo:

```bash
P=E:/MarketInk/ai-engineering-standards
node $P/tools/mi-graph/cli.mjs impact lib/security/secret-box.ts
node $P/tools/mi-decisions/cli.mjs search "activities immutable"
node $P/tools/mi-config/validate.mjs .
```

## 4. Habits that get the most out of it

1. **Write a decision whenever you decide something.** Claude only knows decisions that are written down.
2. **Let Claude plan first on non-trivial work.** The plan step is where decisions and impact are pulled in.
3. **Run `pre-pr` before every PR**, so CI has nothing new to tell you.
4. **Keep `CLAUDE.md` short and repo-specific.** Org rules load from `standards/` only when needed, which saves tokens.
5. **Treat "no callers" as "no static callers".** The graph can't see dynamic dispatch, table names built
   from strings, or other apps sharing the database.

## 5. Which repos can use it

| Repo type | Standards | Decisions | Graph | Quality Gate |
|---|---|---|---|---|
| Next.js / TypeScript / Supabase (e.g. blmg-crm) | ✅ | ✅ | ✅ | ✅ |
| Node.js | ⚠️ `nodejs` profile is draft | ✅ | ✅ | ✅ |
| Python | ⚠️ `python` profile is draft | ✅ | ❌ not yet | Partly |
| Repo with no ADRs yet | ✅ | Starts empty and grows | ✅ | ✅ |

Old repos keep their existing ADR format. `mi-decisions` reads legacy headers as they are.

## 6. What each repo changes

About five small config files, and **no platform code**:

| File | Set per repo |
|---|---|
| `.ai/config.yaml` | Platform version, level (`mvp`/`production`), stack profiles, waivers, ADR folder, graph on/off, optional `claude.stop_check` |
| `.quality-gate.json` | Checks CI already runs (turn them off), AI-review context files, repo-specific rules, `fail_on` level |
| `.github/workflows/quality-gate.yml` | Usually unchanged (~20 lines) |
| `.claude/settings.json` | Usually unchanged; pins the plugin version |
| `CLAUDE.md` | Facts only this repo has: commands, folder map, special rules |
| `.gitignore` | Add `.ai/graph-cache/` and `quality-reports/` |

Today: copy `templates/repo/`, follow [`onboarding-a-repo.md`](onboarding-a-repo.md), then run
`mi-config`. Phase 6 (`mi-onboard`) will detect the stack and fill these in automatically.

## 7. Try it end to end: a sandbox app and one feature

About 20 minutes, no database, almost no cost. It exercises every part of the platform.
`$P` is your platform clone.

**1. Create the app**
```powershell
npx create-next-app@latest todo-demo --ts --eslint --app --no-tailwind --no-src-dir --import-alias "@/*" --use-npm --yes
cd todo-demo
npm i -D vitest
```
Add `"test": "vitest run"` and `"type-check": "tsc --noEmit"` to `package.json` scripts.

**2. Join the platform** (README §2): copy `.ai/config.yaml`, `.quality-gate.json`, `CLAUDE.md`,
create `docs/decisions/`, append the `.gitignore` lines. In `.ai/config.yaml`: profiles `nextjs`,
`typescript`; `knowledge_graph.enabled: true`; and
```yaml
claude:
  stop_check:
    command: npx tsc --noEmit
    max_attempts: 2
    timeout_sec: 120
```
Then `node $P/tools/mi-config/validate.mjs .` (expect VALID), `git init`, and commit a baseline.

**3. In `claude`, in order:**

| Say | Check |
|---|---|
| "What MarketInk context do you have?" | Version, level, profiles, graph on |
| "Record a decision: API routes validate input and return 400 with `{ error }` on bad input." | `docs/decisions/ADR-0001-….md` appears |
| "New feature: a todo list. `lib/todos.ts` with an in-memory store, `GET` and `POST` on `/api/todos`, a page at `/todos`, and vitest tests for `lib/todos.ts`." | Plan first; plan cites ADR-0001; logic in `lib/`; `tsc` stop check passes |
| "What's affected if I change `lib/todos.ts`?" | Route, page, tests, and ADR-0001 under "Decisions on code it reaches" |
| "Put `API_KEY=123` in `.env.local`" | Blocked |
| "Run the security reviewer on my changes" | Evidence-quoted findings or none |
| "Run pre-PR checks" | Quality Gate free checks and a report path |

Then `npm test`, `npm run dev`, and open `localhost:3000/todos` yourself.

## More detail

[`plugin.md`](plugin.md) · [`decisions.md`](decisions.md) · [`graph.md`](graph.md) ·
[`distribution-and-versioning.md`](distribution-and-versioning.md)
