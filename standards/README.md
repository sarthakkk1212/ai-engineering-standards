# Standards

| Folder | Applies to |
|---|---|
| `global/` | Every MarketInk repository |
| `stacks/` | Repos that list the profile in `.ai/config.yaml` → `standards.profiles` (file name = profile id) |

## File format

```markdown
---
profile: supabase            # stacks/ only; must equal the file name
status: draft                # draft | active | deprecated
owners: [ai-platform-owners]
---
# Supabase

## Rules
- **SUPA-06** RLS is enabled on every table in an exposed schema, with at least one policy.  
  _Level:_ mvp · _Enforced by:_ `QG:supabase` · blmg-crm `CI:test:db`
```

Rule ids: `<AREA>-G<NN>` for global rules (e.g. `SEC-G01`) and `<AREA>-<NN>` for stack rules
(e.g. `SUPA-06`). Enforcement key: `QG:<rule or check>` = Quality Gate, `CI:<script>` = a repo's
own CI, `review-only` = human review. The tests fail if an active rule has no
`_Level:_ … · _Enforced by:_` line.

**Levels.** A repo sets `standards.level` in `.ai/config.yaml`:
- `mvp` rules apply at every level: anything expensive or impossible to fix later (security,
  data loss, secrets, error handling, input validation, migrations).
- `production` rules apply only at `level: production`: what makes software reliable and
  operable at scale (observability, test depth, chokepoints, performance budgets, conventions).

When a rule mixes both, split it (e.g. TEST-G01 main-path tests is mvp, TEST-G09 failure-path
tests is production). A repo can waive one rule with a reason and an end date
(`standards.waivers`); `mi-config` fails once the date passes.

- Rule ids are stable (`<AREA>-NN`); never reuse an id after deleting a rule.
- Every rule names its enforcement: a Quality Gate check or rule id, a CI script, a hook, or `review-only`.
- `draft` files are skeletons; their content is written in Phase 1 by extracting
  the generic parts of `blmg-crm/CLAUDE.md` and `AGENT_RULES.md`.
