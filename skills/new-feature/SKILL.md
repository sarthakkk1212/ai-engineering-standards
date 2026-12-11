---
name: new-feature
description: MarketInk workflow for building a new feature or a multi-file change, in stages - Plan (check decisions and standards), Implement, Check, Review. Use when the developer asks to add, build or extend functionality in a MarketInk repository.
---

# New feature: Plan → Implement → Check → Review

Work through the stages in order. Tell the developer which stage you are in.

**Match the repo's level** (`.ai/config.yaml` → `standards.level`; the session context names it):

| | `mvp` | `production` (default when unset) |
|---|---|---|
| Rules | mvp rules only (the standards script hides the rest) | every rule |
| Tests | main path, plus a regression test for a bug fix | main path **and** failure paths; access-control changes tested per role |
| Plan adds | nothing extra | logging and metrics for the new flow, rollout (feature flag if risky), rollback steps |
| Review | security reviewer when security is touched | both reviewers whenever their area is touched |

Never skip mvp rules to go faster: they are the ones that can't be fixed later.

## 1. Plan (architect)

1. **Read the repo's own rules.** `CLAUDE.md` and any agent-rules file it points to, plus the
   functional and architecture docs for the module you will touch.
2. **Load standards** with the `marketink:standards` skill, only the areas this change needs.
3. **Check decisions before designing** (the `marketink:decision-check` skill has the details):
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/tools/mi-decisions/cli.mjs" search "<the feature in plain words>"
   node "${CLAUDE_PLUGIN_ROOT}/tools/mi-decisions/cli.mjs" for-path <files you expect to touch>
   ```
   Read every relevant accepted ADR. Your plan must follow them. If it can't, stop and say which
   ADR is in the way.
4. **Map the impact.** Find the callers of the functions you will change, the routes they reach,
   the tables they read and write, and their tests. If the knowledge graph is on, use the
   `marketink:impact` skill (`mi-graph impact <files>`). Otherwise use Grep and Glob.
5. **Ask what isn't decided.** If a choice is product- or architecture-level and no ADR or doc
   answers it, ask the developer, with options, using AskUserQuestion. If the answer is hard
   to reverse, offer to record it: `mi-decisions new --title "..." --category ...`.
6. **Show the plan**: files, migrations, API changes, tests, and the ADR and standard ids it
   relies on. At `production`, add how the change is observed (logs, metrics, alerts), how it
   rolls out and how to roll it back. Wait for approval.

## 2. Implement

- Follow the plan. Keep changes scoped (ARCH-G07).
- Use the repo's chokepoints: route wrapper, error handler, logger (ARCH-G03).
- Database work: use the `marketink:db-migration` skill.
- Update docs in the same change when behaviour, contracts, tables or env vars change (ARCH-G02).
- Write tests for the main path (TEST-G01), and at `production` for the failure paths too
  (TEST-G09).

## 3. Check

- Run the repo's own fast checks (type-check, lint, the tests for touched modules).
- Then use the `marketink:pre-pr` skill to run the Quality Gate.
- Fix what your change introduced. Don't fix unrelated pre-existing issues; list them instead.

## 4. Review

- For changes touching auth, API routes, secrets, RLS or PII, run the
  `marketink:security-reviewer` agent.
- For changes touching module boundaries, data flow or ADR-governed areas, run the
  `marketink:architecture-reviewer` agent. At `mvp`, run it only when the change contradicts
  or creates a decision (an ADR).
- Finish with a summary: what changed, the ADRs and standards followed, the tests added, the
  check results, and any open questions.
