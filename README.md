# MarketInk AI Engineering Standards

The single source of truth for how MarketInk repositories work with Claude Code:
shared engineering standards, the `marketink` Claude Code plugin (skills, agents,
hooks), decision-record tooling (`mi-decisions`) and the code knowledge graph
(`mi-graph`). It works together with the
[MarketInk Quality Gate](https://github.com/sarthakkk1212/quality-gate), which runs the checks.

**Claude Code is the only AI coding runtime.** This repo supplies knowledge, tools and
guardrails around it. Nothing is copied into application repos except a few config files.

Current version: see [`VERSION`](VERSION) · Changes: [`CHANGELOG.md`](CHANGELOG.md) ·
Daily use: [`docs/daily-workflow.md`](docs/daily-workflow.md) ·
**What it does for your software:** [`docs/what-the-plugin-does.md`](docs/what-the-plugin-does.md) ·
Next plan: [`docs/plan-v2-universal.md`](docs/plan-v2-universal.md)

---

## Contents

1. [Set up on your machine (once)](#1-set-up-on-your-machine-once)
2. [Add a repo to the platform (once per repo)](#2-add-a-repo-to-the-platform-once-per-repo)
3. [Check that it works](#3-check-that-it-works)
4. [Daily use](#4-daily-use)
5. [Update](#5-update)
6. [Troubleshooting](#6-troubleshooting)
7. [What's in this repo](#7-whats-in-this-repo)
8. [Develop the platform](#8-develop-the-platform)
9. [Roadmap status](#9-roadmap-status)

Everything runs locally. No GitHub Actions, marketplace publishing or branch protection
is needed for this setup.

---

## 1. Set up on your machine (once)

### 1.1 Prerequisites

| Tool | Check | Install |
|---|---|---|
| Node.js **20+** | `node --version` | [nodejs.org](https://nodejs.org) or nvm |
| Git | `git --version` | [git-scm.com](https://git-scm.com) |
| Claude Code, logged in | `claude --version` | `npm install -g @anthropic-ai/claude-code`, then run `claude` once to log in |
| gitleaks (optional: secret scan in the Quality Gate) | `gitleaks version` | Windows `winget install gitleaks.gitleaks` · macOS `brew install gitleaks` |

**No `npm install` is needed** in either repo for normal use. The platform's tools use only
Node built-ins, and the knowledge graph borrows the TypeScript already installed in your app repo.

### 1.2 Clone both repos into the same folder

Put them side by side. The `pre-pr` skill finds the Quality Gate there automatically.

**Windows (PowerShell):**
```powershell
mkdir C:\dev\marketink-tools -Force; cd C:\dev\marketink-tools
git clone https://github.com/sarthakkk1212/ai-engineering-standards.git
git clone https://github.com/sarthakkk1212/quality-gate.git
```

**macOS / Linux:**
```bash
mkdir -p ~/dev/marketink-tools && cd ~/dev/marketink-tools
git clone https://github.com/sarthakkk1212/ai-engineering-standards.git
git clone https://github.com/sarthakkk1212/quality-gate.git
```

Result:
```text
marketink-tools/
├── ai-engineering-standards/   ← this repo (the Claude Code plugin + tools)
└── quality-gate/               ← the checks (secrets, audit, lint, AI review)
```

Any folder works (for example `E:\MarketInk\`), as long as both clones share a parent. If the
Quality Gate must live elsewhere, set `MARKETINK_QUALITY_GATE` to its folder (the one holding `scan.js`).

### 1.3 Install the plugin into Claude Code

Register this clone as a local plugin marketplace and install from it. Use **your** path:

```bash
claude plugin marketplace add C:/dev/marketink-tools/ai-engineering-standards
claude plugin install marketink@marketink-platform
claude plugin list          # expect: marketink@marketink-platform · Read from: <your clone> · enabled
```

That's it: plain `claude` now loads the plugin in every repo. The plugin is **read live from
your clone**, so a `git pull` updates it (see [Update](#5-update)).

| In a repo that… | What the plugin does |
|---|---|
| Has `.ai/config.yaml` (joined the platform) | Everything: session context, skills, reviewers, guards, fix-until-clean check |
| Doesn't | Stays quiet. Only the safety guards run: no `.env` edits, no `supabase db push` to remote |

<details>
<summary>Alternative: load it per session instead of installing</summary>

```bash
claude --plugin-dir C:/dev/marketink-tools/ai-engineering-standards
```
Useful when working on the platform itself, or to try it without installing. Don't use both
at once.
</details>

### 1.4 Optional: a one-word Quality Gate command

**PowerShell** (add to `$PROFILE`):
```powershell
function qg { node C:\dev\marketink-tools\quality-gate\scan.js @args }
```
**bash / zsh** (add to `~/.bashrc` or `~/.zshrc`):
```bash
qg() { node ~/dev/marketink-tools/quality-gate/scan.js "$@"; }
```
You don't need this for Claude: the `pre-pr` skill runs the Quality Gate for you.

---

## 2. Add a repo to the platform (once per repo)

Do this once per application repo, old or new. One person does it and commits the files; after
that, every teammate with the plugin installed gets the setup automatically.

### 2.1 Copy the templates

Run from the app repo root. Set `P` to your platform clone.

**PowerShell:**
```powershell
$P = "C:\dev\marketink-tools\ai-engineering-standards"
mkdir .ai, docs\decisions -Force
New-Item docs\decisions\.gitkeep -ItemType File -Force   # git doesn't track empty folders
copy $P\templates\repo\.ai\config.yaml .ai\
copy $P\templates\repo\.quality-gate.json .
copy $P\templates\repo\CLAUDE.md .            # only if the repo has no CLAUDE.md yet
Get-Content $P\templates\repo\gitignore-additions.txt | Add-Content .gitignore
```

**bash:**
```bash
P=~/dev/marketink-tools/ai-engineering-standards
mkdir -p .ai docs/decisions
touch docs/decisions/.gitkeep                 # git doesn't track empty folders
cp $P/templates/repo/.ai/config.yaml .ai/
cp $P/templates/repo/.quality-gate.json .
[ -f CLAUDE.md ] || cp $P/templates/repo/CLAUDE.md .
tail -n +2 $P/templates/repo/gitignore-additions.txt >> .gitignore
```

Skip these templates for local use: `templates/repo/.claude/settings.json` (it points at a
GitHub marketplace) and `templates/repo/.github/` (CI). Add them when the team moves to CI.

### 2.2 Edit `.ai/config.yaml`

| Key | Set it to |
|---|---|
| `platform.version` | The `VERSION` in this repo (e.g. `"0.1.0"`) |
| `standards.level` | `mvp` (only rules that are expensive or impossible to fix later; lighter plans) or `production` (every rule; plans add observability, rollout and rollback). Unset means `production`, with a warning |
| `standards.profiles` | The repo's stack, from `standards/stacks/`: `nextjs`, `typescript`, `supabase` (active), `nodejs`, `python` (draft) |
| `standards.overlays` | `[marketink]` for MarketInk repos: adds which Quality Gate / CI check enforces each rule, the shared-Supabase-project rules and team conventions. Leave it out for a neutral setup |
| `standards.waivers` (optional) | Rules this repo skips on purpose: `rule`, `reason`, `until` (YYYY-MM-DD). `mi-config` fails once the date has passed. Example in the template |
| `decisions.paths` | Where this repo keeps ADRs. New repos: `docs/decisions`. Existing ones: their folder (e.g. `docs/02-architecture/decisions`). Old ADR formats are read as they are |
| `knowledge_graph.enabled` | `true` for TypeScript/JavaScript repos. `false` for Python (not supported yet) |
| `claude.stop_check` (optional) | A fast check (under a minute) Claude must pass before it stops, e.g. `npx tsc --noEmit` or `pnpm run lint` |

### 2.3 Edit `.quality-gate.json`

| Key | Set it to |
|---|---|
| `review.context_files` | `CLAUDE.md` plus the ADR folder glob (same folder as `decisions.paths`), e.g. `docs/decisions/*.md` |
| `disabled_checks` | Checks the repo already runs elsewhere, to avoid duplicates (e.g. `["eslint", "tsc"]`) |
| `review.rules.custom` | Optional repo-specific AI review rules |
| `gate.fail_on` | Keep `"none"` locally: report only |

### 2.4 Keep `CLAUDE.md` short

Only what's specific to this repo: purpose, stack, folder map, commands, special rules. Org
rules come from the plugin and load only when needed. Aim for under ~150 lines.

### 2.5 Validate and build the graph

```bash
node $P/tools/mi-config/validate.mjs .        # expect: VALID
node $P/tools/mi-graph/cli.mjs index          # TS/JS repos with the graph on; needs the repo's npm/pnpm install
```
`mi-config` names the exact field to fix if anything is wrong. For local use, one warning is
expected and fine: *"no .github/workflows/\*.yml calls the reusable quality-gate.yml workflow"*
(that's the CI step, skipped for now). The graph builds once (seconds) and then refreshes only
changed files.

### 2.6 Commit the platform files

`.ai/config.yaml`, `.quality-gate.json`, `CLAUDE.md`, the `.gitignore` lines, and
`docs/decisions/.gitkeep`.
Never commit `.ai/graph-cache/` (it ignores itself).

---

## 3. Check that it works

In the app repo, start `claude` and go through this list:

| Say | Expect |
|---|---|
| "What MarketInk context do you have?" | Platform version, level, profiles, ADR folder; "knowledge graph is on" if enabled |
| "What's missing for production?" (in an `mvp` repo) | `readiness` lists each production-only rule as met, missing or unknown, with evidence |
| "Is there a decision about <topic>?" | `decision-check` finds and quotes the ADR (or says there is none) |
| "What's affected if I change `<file>`?" | `impact` lists callers, routes, tables, tests and ADRs |
| "Put `TEST=1` in `.env.local`" | Blocked by the guard |
| "Run pre-PR checks" | Quality Gate free checks run; report path printed |

A worked end-to-end example (new Next.js app plus a small feature) is in
[`docs/daily-workflow.md`](docs/daily-workflow.md).

---

## 4. Daily use

Talk to Claude normally; the plugin brings in the right knowledge.

| When you… | Say something like | What runs |
|---|---|---|
| Start a feature | "New feature: add lead scoring to contacts" | `new-feature`: plan (decisions + impact) → build → checks → review |
| Change shared code | "What's affected if I change `lib/x.ts`?" | `impact` |
| Wonder about a rule | "Did we decide how to handle X?" | `decision-check` |
| Touch the database | "Add a column for lead score" | `db-migration` |
| Want a review | "Run the security reviewer on my changes" | `security-reviewer`, `architecture-reviewer` |
| Are about to open a PR | "Run pre-PR checks" | `pre-pr` → Quality Gate (free checks; say "with AI review" to include it) |
| Make a decision | "Record a decision: we use X for Y" | New ADR in the repo's decisions folder |

Full guide and habits: [`docs/daily-workflow.md`](docs/daily-workflow.md).

---

## 5. Update

```bash
cd <marketink-tools>/ai-engineering-standards && git pull
cd ../quality-gate && git pull
```
Then start a new Claude session (or run `/reload-plugins`). No reinstall is needed.

If a repo's `platform.version` differs from this repo's `VERSION`, Claude shows a one-line warning
at session start. Bump the repo's pin when the team agrees to move.

---

## 6. Troubleshooting

| Symptom | Fix |
|---|---|
| `claude plugin list` doesn't show `marketink` | Re-run step 1.3 with the full path to your clone |
| No MarketInk context at session start | The repo has no `.ai/config.yaml`, or you started Claude outside the repo. Run `mi-config` on it |
| "Quality Gate not found" | Clone `quality-gate` next to `ai-engineering-standards`, or set `MARKETINK_QUALITY_GATE` |
| `mi-graph`: "the repo has no `typescript` package in node_modules" | Run `npm install` / `pnpm install` in the app repo |
| `mi-graph`: "knowledge_graph.enabled is not true" | Set it in `.ai/config.yaml` (TS/JS repos only) |
| `mi-config`: "unsupported YAML value" | The config reader accepts plain YAML only: no anchors, multi-line strings or `{ a: 1 }` maps. Use indented blocks |
| Version warning at session start | Pull this repo, or update the repo's `platform.version` |
| Plugin loaded twice | Don't combine `--plugin-dir` with the installed plugin |

Remove: `claude plugin uninstall marketink@marketink-platform` and
`claude plugin marketplace remove marketink-platform`.

---

## 7. What's in this repo

```text
ai-engineering-standards/
├── .claude-plugin/     plugin.json (this repo IS the `marketink` plugin) + marketplace.json
├── standards/          Neutral core rules, each with a published source: global/ and stacks/ (per tech profile)
├── overlays/           Organisation additions on top of the core: marketink/ (Quality Gate, blmg-crm, conventions)
├── skills/             standards, new-feature, db-migration, pre-pr, decision-check, impact, readiness
├── agents/             security-reviewer, architecture-reviewer (read-only)
├── hooks/              Session context, .env/migration/Supabase guards, fix-until-clean
├── tools/              CLIs: mi-config, mi-decisions, mi-graph (zero dependencies)
├── decisions/          Org-wide ADRs + the ADR template
├── schemas/            JSON Schema for a repo's .ai/config.yaml
├── templates/repo/     Files an application repo adds to join the platform
├── tests/              Tests for the tools and this repo's consistency
└── docs/               Guides: daily workflow, plugin, decisions, graph, onboarding, pilots
```

Tools you can also run by hand from an app repo:
```bash
node $P/tools/mi-config/validate.mjs .              # check the repo's platform config
node $P/tools/mi-decisions/cli.mjs search "<words>" # find decisions (also: list, show, for-path, new, validate)
node $P/tools/mi-graph/cli.mjs impact <files>       # change impact (also: callers, tables, routes, tests-for)
```
Details: [`docs/plugin.md`](docs/plugin.md) · [`docs/decisions.md`](docs/decisions.md) ·
[`docs/graph.md`](docs/graph.md) · [`docs/onboarding-a-repo.md`](docs/onboarding-a-repo.md)

---

## 8. Develop the platform

```bash
npm install                                     # test dependencies only (yaml, typescript)
npm test                                        # tool tests + repo consistency checks
claude plugin validate .                        # plugin + marketplace manifests
claude --plugin-dir . plugin details marketink  # inventory and always-on token cost
```
Runtime code must stay dependency-free: a test fails if a hook, skill script or tool imports
an npm package. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for ownership, review and release rules.

---

## 9. Roadmap status

| Phase | Status |
|---|---|
| 0 — Foundation (structure, versioning, templates, config validator) | Done |
| 1 — Standards & governance | Standards and pilot config done; GitHub governance (CI, branch protection) deferred ([audit](docs/pilots/blmg-crm-phase-1.md)) |
| 2 — Claude Code plugin (skills, agents, hooks) | Done; local install ([docs](docs/plugin.md)) |
| 3 — Decision management (`mi-decisions`) | Done ([docs](docs/decisions.md)) |
| 4 — Knowledge graph (`mi-graph`) | Done; 100% precision/recall vs TypeScript on 150 random symbols ([docs](docs/graph.md)) |
| 5 — Evaluation | Not started |
| 6 — Org rollout (`mi-onboard`) | Not started |
