# Overlay: marketink

MarketInk's additions to the core standards. A repo gets them by listing the overlay in
`.ai/config.yaml`:

```yaml
standards:
  overlays: [marketink]
```

Without it, a repo sees only the neutral core in `standards/`.

## What's here

The folders mirror `standards/`: `global/security.md` adds to the core `global/security.md`,
`stacks/supabase.md` to the core Supabase profile, and so on. A stack file applies only when the
repo also lists that profile. Each file can hold two things:

| Part | Format | Shown as |
|---|---|---|
| **Notes on core rules**: how MarketInk enforces a rule (Quality Gate check ids, blmg-crm CI scripts) or a stricter MarketInk policy | Under `## Notes on core rules`: `- SEC-G04 → <text>` | A `_MarketInk:_ <text>` line under the core rule |
| **MarketInk's own rules**: team conventions and tool choices, and rules for the shared Supabase project | Same rule format as the core | After the core rules of that file |

Overlay rules keep their original ids (`SUPA-15`, `NEXT-04`, …), so waivers and citations still
work. Ids are unique across the core and every overlay; the tests check this.

**Enforcement key:** `QG:<id>` = a MarketInk Quality Gate check or AI rule · `CI:<script>` = a
blmg-crm CI script.

## History

The v1 core rules were first extracted from blmg-crm (`CLAUDE.md`, `AGENT_RULES.md`, ADR-0001,
ADR-0027, ADR-0035) and the Quality Gate catalog in 2026-11. In v2 Phase B they were made neutral,
given published sources, and the MarketInk-specific parts moved here.
