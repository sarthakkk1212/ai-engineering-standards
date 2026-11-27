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
- **SUPA-01** Always enable RLS on every table in `public`.  
  _Enforced by:_ Quality Gate `supabase` check
- **SUPA-02** Never use the `service_role` key in client code or `NEXT_PUBLIC_*` env vars.  
  _Enforced by:_ Quality Gate `supabase` check · blmg-crm `check:service-role`
```

- Rule ids are stable (`<AREA>-NN`); never reuse an id after deleting a rule.
- Every rule names its enforcement: a Quality Gate check or rule id, a CI script, a hook, or `review-only`.
- `draft` files are skeletons; their content is written in Phase 1 by extracting
  the generic parts of `blmg-crm/CLAUDE.md` and `AGENT_RULES.md`.
