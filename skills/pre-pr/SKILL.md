---
name: pre-pr
description: Run the MarketInk Quality Gate on the current changes before opening a pull request, fix what the change introduced, and draft the PR description. Use when the developer says the work is ready, asks to check or verify changes, or asks for a PR description.
---

# Before the pull request

## 1. Run the Quality Gate (free checks first)

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/pre-pr/scripts/run-quality-gate.mjs"
```

- This compares your changes with the base branch: lint, types, secrets, dependency audit and
  Supabase checks. It is read-only and writes its report to a temp folder.
- To compare against a different branch: `... run-quality-gate.mjs -- --base origin/dev`.
- If it says the tool can't be found, ask the developer for the quality-gate folder path and
  suggest setting `MARKETINK_QUALITY_GATE`.

## 2. Optional: the AI review

The AI review uses Claude credits. **Ask the developer before running it:**

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/pre-pr/scripts/run-quality-gate.mjs" --ai
```

## 3. Act on the report

Read the `latest.md` path the script prints.

- **New findings** (caused by this change): fix them, then re-run step 1.
- **Pre-existing or informational findings**: don't fix them in this PR. List them.
- **AI findings**: each one quotes evidence. If one is wrong, say why instead of changing code.
- **Dependency audit**: if the change didn't touch dependencies, report the result but don't
  fix it here.

## 4. Draft the PR description

```markdown
## What and why
<2–4 lines>

## Decisions and standards
- Follows: <ADR ids> · <standard ids, e.g. SEC-G04, SUPA-11>
- New decision: <ADR id or "none">

## Tests
- <added or changed tests; what they prove>

## Checks
- Quality Gate: <PASS / findings fixed / remaining pre-existing>
- Repo CI checks run locally: <list>

## Risk and follow-ups
- <migrations, feature flags, known gaps recorded>
```
