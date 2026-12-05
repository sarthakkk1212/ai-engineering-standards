# Pilot: blmg-crm, Phase 1 (standards and governance)

Audit date 2026-11-27 · platform `0.1.0` · Quality Gate `2.0.0` · blmg-crm branch
`documentation-crm`, scanned against `origin/master`.

## 1. What blmg-crm already enforces

blmg-crm is the most mature repo we have. Its CI already blocks on most of what the
roadmap asks for (ADR-0035).

| Gate (ci.yml / db-ci.yml) | Blocking | Covers |
|---|---|---|
| `static`: type-check, lint, `check:api-routes`, `check:service-role`, `check:swallowed-errors`, `knip:strict` | ✅ | Types, ESLint rules, route wrapper, service-role ratchet, swallowed-error ratchet, dead code |
| `unit`, `api`, `integration`, `worker`, `worker-integration` | ✅ | Five test layers (ADR-0035) |
| `coverage` (changed lines ≥ 60%, ratcheting to 80%) | ✅ | TEST-G01/G02 |
| `budgets` (per-route client JS ≤ +5%) | ✅ | NEXT-07 |
| `rls`, `db-invariants` | ✅ on push; path-filtered on PR | SUPA-06/07/08, TEST-G08 |
| `db-ci`: replay from scratch, scope lint, seed PII guard | ✅ when migrations change | SUPA-01, SUPA-14/15 |
| husky `pre-commit` (lint-staged), `pre-push` (type-check + build) | local only | Fast feedback |

**What was missing:** secret scanning, dependency audit, an AI review, decisions reaching
review, CODEOWNERS, and branch protection on `master`/`dev`.

## 2. Standards extracted (`standards/`, 69 rules)

| Enforcement | Rules | Share |
|---|---|---|
| Org-wide check (Quality Gate or a standard tool) | 28 | 41% |
| Check exists only in blmg-crm (its scripts, ESLint, tests) | 22 | 32% |
| Human review only | 19 | 27% |

Review-only rules: ARCH-G01, G02, G06, G07, G08 · CONV-G02, G06, G07 · SEC-G10, G11 ·
TEST-G03, G06 · NEXT-04, 08, 09 · SUPA-02, 03, 17 · TS-01.

**Stayed in blmg-crm** (repo-specific, not org standards): the shared-Supabase table lists,
narrow write exceptions, Meta leadgen/messaging separation, channel-token encryption, roles,
rate-limit numbers, GA4 "no tracking tag", badge styles, and the "docs win" doc map.

## 3. Changes made in blmg-crm (new, untracked files only)

| File | Content |
|---|---|
| `.ai/config.yaml` | Pinned `0.1.0`; profiles `nextjs`, `typescript`, `supabase`; ADRs in `docs/02-architecture/decisions` |
| `.quality-gate.json` | `extends: marketink`; `eslint` and `tsc` off (ci.yml runs them); ADRs plus `AGENT_RULES.md` as review context; schema facts skip ad-hoc SQL; four custom rules `BLMG-01..04`; `fail_on: none` |
| `.github/workflows/quality-gate.yml` | Reusable workflow caller (points at `sarthakkk1212/quality-gate` until QG-1) |

`mi-config` result: **VALID, 0 warnings.**

## 4. First Quality Gate run (free checks, no AI): 3 min 30 s

| Check | Result | Assessment |
|---|---|---|
| Supabase security & RLS | PASS | — |
| Gitleaks | 1 new: `tests/fixtures/inbox/x/multi-page-drain.json:26` | **Likely false positive.** The key is `next_token`, an X API pagination cursor in a recorded fixture. Confirm, then add its fingerprint to `.gitleaksignore` |
| pnpm audit | 181 (9 critical, 79 high) | **Real and needs triage.** Critical advisories hit `next@16.2.6` (several RCE advisories), `@sentry/nextjs@10.56.0`, `vitest@2.1.9` (UI server only) and `tinypool`. Production dependencies first |
| Prettier | 1,110 files, advisory | Not enforced in the repo, so it doesn't count |
| eslint, tsc | Skipped by config | Already blocking in ci.yml |

The scope was large (1,180 files) because `documentation-crm` is far ahead of
`origin/master`. Move detection classed 14,135 lines as moved code (pre-existing).

## 5. Gaps and decisions

| # | Gap | Proposed action | When |
|---|---|---|---|
| G1 | Dependency vulnerabilities are not gated in CI | Triage the criticals now. Keep `pnpm audit` advisory (`fail_on: none`) until the backlog is cleared, because it would otherwise block every PR | Now (CRM team) |
| G2 | No secret scanning in CI | Quality Gate gitleaks covers it once the workflow is enabled | With the workflow |
| G3 | ADRs never reached the AI review | Fixed by `review.context_files` in `.quality-gate.json` | Done |
| G4 | No CODEOWNERS | Add one for `supabase/migrations/`, `lib/supabase/`, `lib/security/`, ADRs and `.github/workflows/` | Git step |
| G5 | Branch protection targets `feature-conversation-module` only, needs a paid GitHub plan for private repos, and requires no review | Extend `scripts/branch-protection.sh`: add `master`/`dev`, the check `quality-gate / quality-gate`, and 1 review once there are two authors | Git step |
| G6 | 19 rules are review-only | Accept for now. Phase 2 hooks cover SUPA-03/17. Phase 3 `mi-decisions validate` covers ARCH-G01 | Phases 2–3 |
| G7 | Shared-table writes in app code (not migrations) are unchecked | AI rule `BLMG-01`. Watch its precision before making it blocking | After AI runs |
| G8 | The `.gitignore` lacks `.ai/graph-cache/` and `quality-reports/` | Add both when committing the platform files | Git step |

## 6. Rollout for the Quality Gate in blmg-crm

1. **Now:** local runs only. `qg --path <blmg-crm> --no-ai` (free), then one AI run on a small
   branch to see the BLMG rules in action.
2. **When committed:** `fail_on: none` for two weeks. Watch PR comments, rejected-evidence
   counts and 👍/👎.
3. **Then:** `fail_on: deterministic`, after the audit backlog is cleared or `npm-audit` is
   set aside (it's the only deterministic check that would fail today).
4. **Then:** `fail_on: blocking` with rules the precision table marks eligible (likely `SEC-02`,
   `ERR-02`, `BLMG-01`).

## 6b. Phase 3 findings: decisions (2026-11-27)

`mi-decisions validate`: **0 errors, 4 warnings**. All 38 ADRs are read in their legacy format,
unchanged.

| Finding | Suggested action (CRM team) |
|---|---|
| Three numbers are used twice: ADR-0015, ADR-0016, **ADR-0028** (ADR-0035 mentions only the first two) | Leave the files as they are (renumbering breaks links). Refer to them by file name; give new ADRs numbers from 0036 |
| ADR-0003 has no `## Decision` section, so the Quality Gate gets nothing authoritative from it | Add a one-line Decision pointing at the `crm` schema migration, or mark it deprecated |
| No ADR has category or `applies_to` metadata | Optional: `mi-decisions migrate --write`, then fill in categories and add `applies_to` globs for high-value ADRs (0002, 0006, 0023, 0030, 0033) |

Search accuracy on this repo: top-1 84%, top-3 100% (see `docs/decisions.md`). In a live session,
a question about location-based RLS was answered from ADR-0006 without prompting.

## 6c. Phase 4 findings: knowledge graph (2026-11-27)

`knowledge_graph.enabled: true` in the pilot config. Index: 1,517 files, 5,376 functions,
5,321 import edges, 14,248 references, 1,940 DB calls, 262 tables in migrations, 384 routes,
228 test files. Full build 17 s, no-change refresh 61 ms, 3.9 MB, ignored by git.

Cross-checks with the repo's own numbers and rules:
- `createCrmServiceClient` has 413 uses in the graph. `check-service-role.ts` reports "~420 call sites".
- `crm.activities`: 77 inserts, 25 selects, and the only update and delete are in
  `tests/integration/i06-activity-task.test.ts`. App code respects ADR-0002 (activities are immutable).
- `lib/security/secret-box.ts` → ADR-0030, 7 API routes, 12 tests.

## 7. Exit criteria status

| Criterion | Status |
|---|---|
| blmg-crm uses the shared standards and the Quality Gate | ✅ Locally: config valid, gate runs. Plugin delivery of standards comes in Phase 2 |
| Required CI checks run on PRs | ⏳ Needs the workflow committed (git step) |
| Merging is blocked when required checks fail | ⏳ Needs branch protection (git step, paid plan) |
