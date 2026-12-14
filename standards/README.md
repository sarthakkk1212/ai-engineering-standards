# Standards (core)

The neutral core: rules any team should follow, each citing a published source. Organisation
specifics (enforcement tooling, house conventions) live in [`../overlays/`](../overlays/).

| Folder | Applies to |
|---|---|
| `global/` | Every repository |
| `stacks/` | Repos that list the profile in `.ai/config.yaml` → `standards.profiles` (file name = profile id) |

## Rule format (v2, compact)

```markdown
---
profile: supabase            # stacks/ only; must equal the file name
status: active               # draft | active | deprecated
owners: [ai-platform-owners]
---
# Supabase

## Access control

- **SUPA-06** Row-level security is enabled on every table in an exposed schema, with at least
  one policy.  
  _Why:_ without it, the public API key can read and write the whole table.  
  _Level:_ mvp · _Applies to:_ tables · _Source:_ Supabase docs (Row Level Security), OWASP Top 10:2025 A01 · _Verify:_ a check that lists tables without RLS
```

| Field | What it says |
|---|---|
| Rule text | What to do (or never do), in one or two sentences |
| `_Why:_` | The failure it prevents, in one line |
| `_Level:_` | `mvp` or `production` (see below) |
| `_Applies to:_` | The code or activity it covers |
| `_Source:_` | The published standard it comes from: OWASP, CWE, NIST, RFCs, official docs, well-known books. Several sources are separated by commas |
| `_Verify:_` | How to check it, with tools any team can use (linters, tests, CI steps) or `review` |

The tests fail if an active rule misses a field, if an id is reused, or if the core names an
organisation or its tooling.

**Rule ids** are stable: `<AREA>-G<NN>` for global rules (e.g. `SEC-G01`) and `<AREA>-<NN>` for
stack rules (e.g. `SUPA-06`). Never reuse an id after deleting a rule.

**Levels.** A repo sets `standards.level` in `.ai/config.yaml`:
- `mvp` rules apply at every level: anything expensive or impossible to fix later (security,
  data loss, secrets, error handling, input validation, migrations).
- `production` rules apply only at `level: production`: what makes software reliable and
  operable at scale (observability, test depth, chokepoints, performance budgets).

When a rule mixes both, split it (e.g. TEST-G01 main-path tests is mvp, TEST-G09 failure-path
tests is production). A repo can waive one rule with a reason and an end date
(`standards.waivers`); `mi-config` fails once the date passes.

**Sources** cite the document and its section or category (e.g. "OWASP Top 10:2025 A01",
"ASVS 5.0 V8"). Phase C of the v2 plan re-reads every source and checks each rule against it.

`draft` files are skeletons; their rules are written in Phase D (stack packs).
