---
name: standards
description: Load the MarketInk engineering standards (security, testing, architecture, conventions, and the repo's stack profiles such as Supabase, Next.js, TypeScript) that apply to the current repository. Use before designing, implementing or reviewing a change, or when asked what the team's rules are.
---

# MarketInk standards

The standards are rules phrased as "always / never". Each has an id (e.g. `SEC-G04`,
`SUPA-11`) and names what enforces it. Cite the id when you apply or flag a rule.

## Load only what the task needs

Run from the repository root:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/standards/scripts/show-standards.mjs" --list
node "${CLAUDE_PLUGIN_ROOT}/skills/standards/scripts/show-standards.mjs" --area security,conventions
node "${CLAUDE_PLUGIN_ROOT}/skills/standards/scripts/show-standards.mjs" --profile supabase
node "${CLAUDE_PLUGIN_ROOT}/skills/standards/scripts/show-standards.mjs"   # everything for this repo
```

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
