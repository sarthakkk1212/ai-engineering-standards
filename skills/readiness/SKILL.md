---
name: readiness
description: Production-readiness check. Lists what a repo at level mvp still needs before it can run as level production - each production-only rule marked met, missing or unknown with evidence - plus waivers that are expiring or expired. Use when the developer asks "is this ready for production?", "what's missing for production?", or plans to switch standards.level to production.
---

# Production readiness

Answers one question: **what does this repo still need before `level: production`?**
Read-only. Don't change code here; the result is a list the developer turns into work.

## 1. Load what production adds

Run from the repository root:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/standards/scripts/show-standards.mjs" --production-only
```

This prints only the rules that `level: production` adds on top of mvp, for the repo's
profiles. Also read `.ai/config.yaml` → `standards.waivers`.

If the repo is already `level: production`, say so. Run the check anyway if asked: it then
audits the production rules the repo is already held to.

## 2. Check each rule against the repo

For each production-only rule, look for evidence, in this order:

1. **The check named in `_Verify:_`** (and in any overlay note under the rule, e.g.
   `_MarketInk:_ …`): a CI script, ESLint rule or config file. Check that it exists and is wired
   into CI (`.github/workflows/`, `package.json` scripts).
2. **The code**: Grep and Glob for the pattern (a route wrapper, a central error handler, a
   logger with request ids, a health endpoint, a bundle budget file…). If the knowledge graph is
   on, `mi-graph` can show whether every route goes through a wrapper.
3. **Docs and ADRs**: `mi-decisions search "<topic>"` (a decision may cover the rule).

Mark each rule:
- **met**: quote the file and line, or the CI step, that proves it.
- **missing**: say what's absent, with the closest evidence you found.
- **unknown**: can't be decided from the repo (e.g. alerting configured in a vendor
  dashboard). Say what to ask.

Don't guess "met" without evidence. Keep the search proportionate: a few targeted searches
per rule, not a full audit.

## 3. Check the waivers

- **Expired** (`until` has passed): the rule applies again. List them first.
- **Expiring within 60 days**: list them with their date.
- Waivers of production rules: production will hold the repo to them, so list them and ask
  whether each one still holds.

## 4. Report

```markdown
## Production readiness: <repo> (level: <mvp|production>)

**Summary:** <N> of <M> production rules met · <K> missing · <U> unknown

### Missing (do before switching to production)
| Rule | What's missing | Evidence | Size |
|---|---|---|---|
| ARCH-G03 | No central error handler: routes catch and format errors themselves | `app/api/x/route.ts:40` | M |

### Unknown (ask)
- <rule>: <question>

### Met
- <rule>: <file:line or CI step>

### Waivers
- <rule> until <date>: <reason> → <expired | expiring | still holds?>

### Suggested order
1. <smallest, highest-risk items first>
```

Size: **S** under a day, **M** a few days, **L** a week or more. Order: security and data-loss
risks first, then whatever makes failures visible (logging, error tracking, health checks),
then everything else.

Finish with one line: "Set `standards.level: production` in `.ai/config.yaml` once the missing
items are done or waived."
