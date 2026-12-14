---
name: standards
description: Load the MarketInk engineering standards (security, testing, architecture, conventions, and the repo's stack profiles such as Supabase, Next.js, TypeScript) that apply to the current repository. Use before designing, implementing or reviewing a change, or when asked what the team's rules are.
---

# MarketInk standards

The standards are rules phrased as "always / never". Each has an id (e.g. `SEC-G04`,
`SUPA-11`), a reason, a level and how to verify it. Cite the id when you apply or flag a rule.

**Levels.** The repo's `.ai/config.yaml` → `standards.level` decides which rules apply:
- `mvp`: only rules that are expensive or impossible to fix later. The script hides
  production-only rules, so don't hold the code to them or report them.
- `production`: every rule. This is the default when the level is unset.

**Waivers.** A waived rule is printed with "Waived in this repo until …". Don't apply or report
it. If the session context lists an expired waiver, the rule applies again: tell the developer.

## Load only what the task needs

Run from the repository root:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/standards/scripts/show-standards.mjs" --list
node "${CLAUDE_PLUGIN_ROOT}/skills/standards/scripts/show-standards.mjs" --area security,conventions
node "${CLAUDE_PLUGIN_ROOT}/skills/standards/scripts/show-standards.mjs" --profile supabase
node "${CLAUDE_PLUGIN_ROOT}/skills/standards/scripts/show-standards.mjs"   # everything for this repo, at its level
```

The first line of the output names the level and how many rules apply. `--level production`
shows the full set in an mvp repo; `--production-only` shows only what production adds (the
`marketink:readiness` skill uses it). `--full` also prints each rule's Applies-to and Source
(the published standard it comes from); use it when the developer asks where a rule comes from.

Each rule shows what to do, a `_Why:_` line, its level and how to `_Verify:_` it. If the repo
lists an overlay (`standards.overlays`, e.g. `marketink`), its notes appear under core rules as
`_MarketInk:_ …` (the repo's own check for that rule) and its extra rules follow the core ones.

Pick by task:

| Task touches | Load |
|---|---|
| API routes, auth, secrets, AI or third-party calls | `--area security` plus the repo's web profile (e.g. `--profile nextjs`) |
| Database, migrations, RLS, queries | `--area security --profile supabase` |
| New feature or refactor | `--area architecture,conventions,testing` plus relevant profiles |
| Tests only | `--area testing` |

## How to apply them

- Repo-specific rules in the repo's `CLAUDE.md` and agent-rules files **add to** these
  standards. When they conflict, the repo file wins for that repo. Mention the conflict.
- Accepted ADRs in the repo's decision folder (see `.ai/config.yaml` → `decisions.paths`)
  win over a general standard for the case they decide.
- Rules marked `review-only` have no automated check. Hold yourself to them explicitly.
