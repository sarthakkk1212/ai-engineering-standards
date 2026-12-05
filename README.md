# MarketInk AI Engineering Standards

The single source of truth for how MarketInk repositories work with Claude Code:
shared engineering standards, the `marketink` Claude Code plugin (skills,
agents, hooks), decision-record tooling, repository templates and, later, the
knowledge-graph tooling.

**Claude Code is the only AI coding runtime.** This repo supplies knowledge,
tools and governance around it. Enforcement lives in CI and GitHub (the
[MarketInk Quality Gate](https://github.com/Market-Ink/quality-gate) plus
branch protection), not here.

Current version: see [`VERSION`](VERSION) · Changes: [`CHANGELOG.md`](CHANGELOG.md)

---

## What's in here

```text
ai-engineering-standards/
├── standards/          Org rules: global/ (all repos) and stacks/ (per tech profile)
├── .claude-plugin/     plugin.json (this repo IS the `marketink` plugin) + marketplace.json
├── skills/             Plugin skills: standards, new-feature, db-migration, pre-pr
├── agents/             Plugin agents: security-reviewer, architecture-reviewer
├── hooks/              Plugin hooks: session context, .env/migration/Supabase guards, fix-until-clean
├── decisions/          Org-wide decision records (ADRs) + the ADR template
├── schemas/            JSON Schema for a repo's .ai/config.yaml
├── templates/repo/     Files an application repo adds to join the platform
├── tools/              CLIs: mi-config, mi-decisions, mi-graph
├── tests/              Tests for the tools and for this repo's own consistency
└── docs/               Distribution/versioning and setup guides
```

## How an application repo uses it

An application repo keeps **only its own configuration and data**. It never
copies platform code:

| File in the app repo | Purpose |
|---|---|
| `.ai/config.yaml` | Pins the platform version; picks stack profiles; points at the repo's ADRs |
| `.quality-gate.json` | Quality Gate settings (`extends: marketink`) |
| `.github/workflows/quality-gate.yml` | ~20-line caller of the reusable Quality Gate workflow |
| `.claude/settings.json` | Adds the private marketplace and enables the pinned `marketink` plugin |
| `CLAUDE.md` | Short, repo-specific facts only |

Start from [`templates/repo/`](templates/repo/) and follow
[`docs/onboarding-a-repo.md`](docs/onboarding-a-repo.md).

## Validate a repo's configuration

```bash
npm install                                   # once, in this repo
node tools/mi-config/validate.mjs ../CRM/blmg-crm
node tools/mi-config/validate.mjs ../CRM/blmg-crm --json
```

Exit codes: `0` valid (warnings allowed) · `1` errors · `2` bad input (no config, unreadable YAML).

## Use the plugin

```bash
claude --plugin-dir E:/MarketInk/ai-engineering-standards   # local development
/plugin install marketink --marketplace Market-Ink/ai-engineering-standards   # after publishing
```

See [`docs/plugin.md`](docs/plugin.md). **New here? Start with
[`docs/daily-workflow.md`](docs/daily-workflow.md)**: what to say to Claude, what runs
automatically, and what each repo changes.

## Develop

```bash
npm install
npm test                                      # tool tests + repo consistency checks
claude plugin validate .                      # marketplace + plugin manifests
```

## Roadmap status

| Phase | Status |
|---|---|
| 0 — Foundation (this structure, versioning, templates, config validator) | Done locally; GitHub steps pending |
| 1 — Standards & governance (extract standards, wire Quality Gate into `blmg-crm`) | **In progress**: standards and pilot config done; GitHub governance pending ([audit](docs/pilots/blmg-crm-phase-1.md)) |
| 2 — Claude Code plugin (skills, agents, hooks) | **Done locally**: use with `claude --plugin-dir`; marketplace install after the GitHub step ([docs](docs/plugin.md)) |
| 3 — Decision management (`mi-decisions`) | **Done locally**: search, validate, new, supersede, migrate; `decision-check` skill ([docs](docs/decisions.md)) |
| 4 — Knowledge graph (`mi-graph`) | **Done locally**: index, impact, callers, tables, routes; `impact` skill; 100% precision/recall vs TypeScript on 150 random symbols ([docs](docs/graph.md)) |
| 5 — Evaluation | Not started |
| 6 — Org rollout (`mi-onboard`) | Not started |

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for ownership, review and release rules.
