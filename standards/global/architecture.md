---
status: active
owners: [ai-platform-owners]
origin: blmg-crm CLAUDE.md, AGENT_RULES.md (2026-11)
---
# Architecture (global)

Applies to every MarketInk repository.

## Rules

- **ARCH-G01** A decision that is hard to reverse, shapes long-term design or has real
  trade-offs gets an ADR. An accepted ADR's meaning is never edited; a new ADR supersedes it.  
  _Level:_ mvp · _Enforced by:_ `review-only` (from Phase 3: `mi-decisions validate` in CI)
- **ARCH-G02** Documentation is the authority. A change to behaviour, a business rule, an API
  contract, a table, a role gate, an env var or a cron updates its doc **in the same PR**.
  Code and docs are never left disagreeing; a gap that can't be fixed now is recorded as a
  known gap.  
  _Level:_ production · _Enforced by:_ `review-only` (blmg-crm: API contract drift tests)
- **ARCH-G03** Cross-cutting concerns go through the repo's single chokepoint: one route wrapper
  (auth, rate limit, validation, error normalisation), one error handler, one logger. Code never
  bypasses them.  
  _Level:_ production · _Enforced by:_ blmg-crm `CI:check:api-routes`, ESLint · `review-only` elsewhere
- **ARCH-G04** Each third-party SDK (error reporting, email, AI, payments) is imported in exactly
  one wrapper module. App code calls the wrapper, so swapping a provider is a one-file change.  
  _Level:_ production · _Enforced by:_ ESLint `no-restricted-imports` where configured · `review-only`
- **ARCH-G05** Shared design tokens and config (badge styles, colours, constants) have one source
  of truth. Never redefine them inline.  
  _Level:_ production · _Enforced by:_ `QG:QUALITY-01` · `review-only`
- **ARCH-G06** Significant actions on business data are auditable. Audit logs are append-only.  
  _Level:_ production · _Enforced by:_ `review-only` (blmg-crm: `QG:BLMG-02`)
- **ARCH-G07** Keep changes minimal and scoped to the requested deliverable. Prefer explicit,
  auditable implementations over clever shortcuts.  
  _Level:_ mvp · _Enforced by:_ `review-only`
- **ARCH-G08** When a design can't be made safe under the platform's access controls (e.g. RLS),
  use a server-mediated pattern instead of loosening the control.  
  _Level:_ mvp · _Enforced by:_ `review-only`
