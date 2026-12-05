# Contributing

## Ownership

| Area | Owners | Why |
|---|---|---|
| `standards/`, `decisions/` | Platform owners **and** a tech lead | Changes here change how every repo is reviewed |
| `skills/`, `agents/`, `hooks/`, `tools/`, `schemas/` | Platform owners | Code that runs on every developer machine |
| `templates/`, `docs/` | Platform owners | Onboarding surface |

Owners are listed in [`.github/CODEOWNERS`](.github/CODEOWNERS). The platform
must always have **at least two** owners so reviews never block on one person.

## What belongs here vs. in an application repo

| Here (central) | In the application repo |
|---|---|
| Rules that apply to more than one repo | Facts about that repo (its tables, its critical configs, its quirks) |
| Org-wide decisions (`scope: organization`) | Repo decisions (`scope: repository`) in the repo's own ADR folder |
| Skills, agents, hooks, tools | `.ai/config.yaml`, `.quality-gate.json`, workflow caller, short `CLAUDE.md` |

A repository decision becomes an org standard only through a PR here, approved
by CODEOWNERS.

## Writing a standard

- One rule per bullet, phrased as **always / never**, concrete enough that a
  reviewer (human or the Quality Gate) can say yes or no.
- Each rule says how it is enforced: a Quality Gate rule id, a CI script, a
  hook, or `review-only`. A rule with no enforcement and no reviewer is deleted.
- Don't restate what a linter already enforces.

## Pull requests

1. Branch from `main`; one logical change per PR.
2. `npm test` and `claude plugin validate .` pass.
3. Add a line under `## [Unreleased]` in `CHANGELOG.md`.
4. CODEOWNERS approval is required; `standards/` and `decisions/` changes need
   a tech lead as well.

## Versioning (SemVer)

The whole repo has **one version**, in [`VERSION`](VERSION). The plugin
(`.claude-plugin/plugin.json`) and the marketplace entry
(`.claude-plugin/marketplace.json`) always carry the same number; the tests
fail if they drift.

| Bump | When | Examples |
|---|---|---|
| **patch** `0.1.x` | Wording, clarification, bug fix; nothing a repo could fail on | Reword a rule, fix a typo in a skill |
| **minor** `0.x.0` | New rule, skill, agent, hook, tool or template field (backward-compatible) | Add `standards/stacks/python.md`, a new skill |
| **major** `x.0.0` | Anything that can make an existing repo's CI or session break | Rename a config key, make a warning an error, remove a skill |

While the version is `0.x`, a minor bump may still contain breaking changes;
these are called out under **Breaking** in the changelog.

## Releasing

1. Move `## [Unreleased]` entries to `## [x.y.z] — YYYY-MM-DD` in `CHANGELOG.md`.
2. Set the same `x.y.z` in `VERSION`, `.claude-plugin/plugin.json` and
   `.claude-plugin/marketplace.json`.
3. `npm test` (checks the three agree with the newest changelog release).
4. Merge, then tag the merge commit `vX.Y.Z` and push the tag.
5. Repos upgrade by changing their pinned version in a reviewed PR. Nothing
   updates automatically.

Rollback = revert the version-pin PR in the application repo.
