# `marketink` Claude Code plugin

Installed in application repos through the private marketplace in
[`../.claude-plugin/marketplace.json`](../.claude-plugin/marketplace.json) and
pinned by each repo's `.claude/settings.json`.

Its version always equals the platform [`VERSION`](../VERSION).

Repos normally get it automatically from their `.claude/settings.json`. To
install it by hand:

```
/plugin install marketink --marketplace Market-Ink/ai-engineering-standards
```

## Planned contents (Phase 2)

| Folder | Item | Purpose |
|---|---|---|
| `skills/` | `standards` | Load the stack profiles listed in `.ai/config.yaml` |
| | `new-feature` | Plan → check decisions → implement → test → `qg --no-ai` |
| | `db-migration` | Supabase migration + RLS checklist |
| | `pre-pr` | Run the Quality Gate, summarise, draft the PR body |
| | `decision-check` | Search ADRs before design choices (Phase 3) |
| `agents/` | `security-reviewer` | Reuses Quality Gate `security.md` / `supabase.md` prompts |
| | `architecture-reviewer` | Architecture review against ADRs |
| `hooks/` | guardrails | Block `.env*` edits; warn on untested migrations; fix-until-clean `Stop` check |

Hooks are local guardrails only. CI and branch protection remain the enforcement boundary.
