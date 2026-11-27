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
├── plugin/             The `marketink` Claude Code plugin (skills/agents/hooks — Phase 2)
├── .claude-plugin/     Private plugin marketplace manifest (how repos install the plugin)
├── decisions/          Org-wide decision records (ADRs) + the ADR template
├── schemas/            JSON Schema for a repo's .ai/config.yaml
├── templates/repo/     Files an application repo adds to join the platform
├── tools/              CLIs: mi-config (now), mi-decisions (Phase 3), mi-graph (Phase 4)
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

## Develop

```bash
npm install
npm test                                      # tool tests + repo consistency checks
claude plugin validate .                      # marketplace + plugin manifests
```

## Roadmap status

| Phase | Status |
|---|---|
| 0 — Foundation (this structure, versioning, templates, config validator) | **In progress** |
| 1 — Standards & governance (extract standards, wire Quality Gate into `blmg-crm`) | Not started |
| 2 — Claude Code plugin (skills, agents, hooks) | Not started |
| 3 — Decision management (`mi-decisions`) | Not started |
| 4 — Knowledge graph (`mi-graph`) | Not started |
| 5 — Evaluation | Not started |
| 6 — Org rollout (`mi-onboard`) | Not started |

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for ownership, review and release rules.
