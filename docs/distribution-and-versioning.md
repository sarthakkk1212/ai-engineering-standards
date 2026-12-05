# How application repos consume the platform

Every platform capability reaches a repo through a **pinned version**. Nothing
updates by itself; an upgrade is a reviewed PR in the application repo.

| Capability | Delivered as | Pinned in the app repo by |
|---|---|---|
| Standards, skills, agents, hooks | `marketink` Claude Code plugin from the private `marketink-platform` marketplace | `.claude/settings.json` → `extraKnownMarketplaces.marketink-platform.source.ref` (`vX.Y.Z`) |
| Platform contract (profiles, config shape) | `.ai/config.yaml` | `platform.version` (`X.Y.Z`) |
| Quality checks | Reusable workflow in `Market-Ink/quality-gate` | `.github/workflows/quality-gate.yml` → `@v2` and `tool-ref` |
| CLIs (`mi-config`, later `mi-decisions`, `mi-graph`) | This repo at a tag, run via `node` (or `npx` from the tag) | Same version as `platform.version` |

**Rule:** `platform.version` and the settings `ref` always name the same
release. `mi-config` checks the version; Phase 2 adds a session-start hook that
warns if the installed plugin version differs from `platform.version`.

## Upgrading a repo

1. Read the `CHANGELOG.md` entries between the current and the target version.
2. In one PR: bump `platform.version` and the settings `ref`.
3. Run `mi-config` from the target tag; CI must pass.
4. Merge after CODEOWNERS review.

## Rolling back

Revert the upgrade PR. Because nothing in the app repo is copied platform code,
the revert is the whole rollback.

## Things to verify in Phase 2

- That `extraKnownMarketplaces` with a GitHub `ref` installs the plugin at that
  exact tag for every developer, and how a private repo is authenticated (each
  developer needs read access to `Market-Ink/ai-engineering-standards`).
- `claude plugin validate .` passes in CI (needs the Claude Code CLI on the runner).

Confirmed in Phase 2 (Claude Code docs, 2026-11-27): GitHub marketplace sources accept `ref`
(a tag) for pinning; `enabledPlugins` enables but doesn't install, so each developer runs
`claude plugin install marketink@marketink-platform --scope project` once; one repo can be both
the marketplace and the plugin (`"source": "./"`). Still to try on GitHub: the private-repo
install flow end to end.
