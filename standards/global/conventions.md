---
status: active
owners: [ai-platform-owners]
origin: blmg-crm CLAUDE.md, ADR-0035, Quality Gate catalog (2026-11)
---
# Engineering conventions (global)

Applies to every MarketInk repository.

## Rules

- **CONV-G01** Never swallow an error. A failed query or call must not turn into "no data"
  (`data || []` after ignoring `error`).  
  _Level:_ mvp · _Enforced by:_ `QG:ERR-01`, `QG:ERR-02` · blmg-crm `CI:check:swallowed-errors`
- **CONV-G02** Unexpected failures are logged at error level, which pages and reports. Expected
  control flow (validation failures, 4xx) is logged at warn level or not at all.  
  _Level:_ mvp · _Enforced by:_ `review-only`
- **CONV-G03** Await every promise whose result or failure matters. No floating promises.  
  _Level:_ mvp · _Enforced by:_ `QG:ASYNC-01`, `QG:ASYNC-02`
- **CONV-G04** Operations that send, charge or write externally must be safe to retry: no
  duplicate sends or charges.  
  _Level:_ mvp · _Enforced by:_ `QG:FLOW-03`
- **CONV-G05** No commented-out code, leftover debug logging, unused exports or unused
  dependencies.  
  _Level:_ mvp · _Enforced by:_ `QG:QUALITY-03` · lint · blmg-crm `CI:knip:strict`
- **CONV-G06** One logical change per PR. Keep PRs small enough to review in one sitting.  
  _Level:_ mvp · _Enforced by:_ `review-only`
- **CONV-G07** When requirements are missing, ask one specific question. Otherwise choose the
  safest reasonable default and state the assumption in the PR.  
  _Level:_ mvp · _Enforced by:_ `review-only`
