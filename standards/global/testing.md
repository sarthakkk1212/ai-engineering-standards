---
status: active
owners: [ai-platform-owners]
origin: blmg-crm ADR-0035, CLAUDE.md (2026-11)
---
# Testing (global)

Applies to every MarketInk repository. Reference implementation: blmg-crm ADR-0035.

## Rules

- **TEST-G01** New or changed logic ships with tests for its main path. (Failure paths: TEST-G09.)  
  _Level:_ mvp · _Enforced by:_ blmg-crm `CI:check:coverage` (changed lines) · `review-only` elsewhere
- **TEST-G02** Gate coverage on **changed lines**, not a global percentage. Global coverage is
  reported, never blocking.  
  _Level:_ production · _Enforced by:_ blmg-crm `CI:check:coverage` · applies when a repo adds a coverage gate
- **TEST-G03** A bug fix includes a regression test that fails before the fix and passes after.  
  _Level:_ mvp · _Enforced by:_ `review-only`
- **TEST-G04** Tests never call real third-party services. Outbound network is denied by default,
  and providers are stubbed at the module boundary or replayed from recorded fixtures.  
  _Level:_ mvp · _Enforced by:_ blmg-crm `tests/_shared/net.ts` · `review-only` elsewhere
- **TEST-G05** Database tests run only against a disposable database, and the suite refuses
  production connection details.  
  _Level:_ production · _Enforced by:_ blmg-crm `tests/_shared/guard.ts` · `review-only` elsewhere
- **TEST-G06** Each test layer answers one question (unit, route contract, access control,
  integration, schema invariants), so a red job points at its cause.  
  _Level:_ production · _Enforced by:_ `review-only`
- **TEST-G07** Quality thresholds are **measured** baselines committed to the repo. Changing one
  is a reviewed PR. Debt counters (e.g. service-role call sites, swallowed errors) are ratchets
  that may only go down.  
  _Level:_ production · _Enforced by:_ blmg-crm `CI:check:service-role`, `CI:check:swallowed-errors`, `perf-budget.json`
- **TEST-G08** Changes to access control (RLS, roles, policies) are tested per role: who can read
  and who can write, row by row.  
  _Level:_ production · _Enforced by:_ blmg-crm `CI:test:rls` · `review-only` elsewhere
- **TEST-G09** New or changed logic is also tested on its failure paths: invalid input, denied
  access, a dependency that fails or times out.  
  _Level:_ production · _Enforced by:_ blmg-crm `CI:check:coverage` (changed lines) · `review-only` elsewhere
