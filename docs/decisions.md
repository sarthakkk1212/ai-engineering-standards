# Decision records with `mi-decisions`

`tools/mi-decisions/cli.mjs` finds, checks and records ADRs. It reads:

- the repo's ADR folders (`.ai/config.yaml` → `decisions.paths`), when `repository_scope` isn't false;
- org-wide decisions in [`decisions/org/`](../decisions/org/), when `organization_scope` isn't false.

It has no dependencies, so it runs straight from the installed plugin. Claude uses it through the
`marketink:decision-check` skill, the `new-feature` skill and the `architecture-reviewer` agent.

## Commands

```bash
DEC="node <ai-engineering-standards>/tools/mi-decisions/cli.mjs"   # run from the app repo
$DEC search "can a sales rep see leads from another location"     # top 3 briefs (--limit N, --status, --json)
$DEC for-path lib/security/secret-box.ts                           # ADRs governing a file
$DEC show ADR-0006                                                 # full text
$DEC list --status accepted
$DEC validate [--strict]                                           # exit 1 on errors; for CI
$DEC new --title "Use pgmq for jobs" --category technology         # next number, platform template, status proposed
$DEC supersede ADR-0011 --by ADR-0036                              # updates both files
$DEC migrate [--write]                                             # legacy headers → frontmatter (preview by default)
```

## Formats

| Format | Looks like | Status |
|---|---|---|
| **Frontmatter** (target) | YAML block from [`decisions/TEMPLATE.md`](../decisions/TEMPLATE.md) | New ADRs use it |
| **Legacy** | `# ADR-0006: Title` then `- Status: Accepted` or `**Status:** Accepted` | Read as-is; no migration needed |

`migrate` is optional. It moves Status and Date into frontmatter, leaves every other line alone,
and marks `category` as TODO for a person to choose. A test checks that migrating every blmg-crm
ADR keeps the id, title, status and Decision section unchanged.

## How search works and how good it is

Keyword search, no embeddings. Words are lightly stemmed ("archived" = "archive"). Matches in the
title weigh most, then the `## Decision` section, then the body. Superseded, deprecated and
rejected ADRs rank lower and say what replaced them. Results are short briefs (≈ 350 characters
each), so a search costs a few hundred tokens.

**Measured on blmg-crm** (38 ADRs, 37 developer-style questions, `tests/fixtures/decision-questions.blmg-crm.json`):
**top-1 84% (31/37), top-3 100% (37/37).** The platform team wrote the questions after reading
the ADRs, so this is a regression floor, not a blind benchmark. The test fails below 75% top-1
or 95% top-3. Add real questions developers ask over time, and consider embeddings only if
keyword search starts missing.

## validate in CI (application repo)

Add a step to the repo's CI once the platform is published:

```yaml
- uses: actions/checkout@v4
  with: { repository: Market-Ink/ai-engineering-standards, ref: v0.2.0, path: .ai-platform }
- run: node .ai-platform/tools/mi-decisions/cli.mjs validate
```

Legacy issues (reused numbers, missing Decision section) are warnings. Frontmatter mistakes (bad
status or category, broken supersede links) are errors.
