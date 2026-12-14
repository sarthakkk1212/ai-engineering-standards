---
status: active
owners: [ai-platform-owners]
---
# Architecture (global)

Applies to every repository.

## Rules

- **ARCH-G01** A decision that is hard to reverse, shapes long-term design or has real
  trade-offs gets an ADR. An accepted ADR's meaning is never edited; a new ADR supersedes it.  
  _Why:_ without a record, the next person (or AI) re-decides it, usually worse.  
  _Level:_ mvp · _Applies to:_ design decisions · _Source:_ Nygard "Documenting Architecture Decisions" (2011) · _Verify:_ `mi-decisions validate`, review
- **ARCH-G02** Documentation is the authority. A change to behaviour, a business rule, an API
  contract, a table, a role gate, an env var or a scheduled job updates its doc **in the same
  PR**. A gap that can't be fixed now is recorded as a known gap.  
  _Why:_ docs that drift from code mislead every later change.  
  _Level:_ production · _Applies to:_ PRs · _Source:_ Google Engineering Practices, "What to look for in a code review" (Documentation) · _Verify:_ API contract tests, review
- **ARCH-G03** Cross-cutting concerns go through the repo's single chokepoint: one route wrapper
  (auth, rate limit, validation, error normalisation), one error handler, one logger. Code never
  bypasses them.  
  _Why:_ a check that lives in one place can't be forgotten in the next endpoint.  
  _Level:_ production · _Applies to:_ request handlers, errors, logging · _Source:_ OWASP Authorization Cheat Sheet (enforce checks centrally, on every request), OWASP Error Handling Cheat Sheet (global error handler) · _Verify:_ a check that every route uses the wrapper, lint
- **ARCH-G04** Each third-party SDK (error reporting, email, AI, payments) is imported in exactly
  one wrapper module. App code calls the wrapper, so swapping a provider is a one-file change.  
  _Why:_ SDK calls scattered through the code make providers impossible to change or test.  
  _Level:_ production · _Applies to:_ third-party SDKs · _Source:_ Cockburn "Hexagonal Architecture" (ports and adapters) · _Verify:_ ESLint `no-restricted-imports`, review
- **ARCH-G05** Shared design tokens and config (styles, colours, constants) have one source of
  truth. Never redefine them inline.  
  _Why:_ copies drift, and a change then misses some of them.  
  _Level:_ production · _Applies to:_ UI and config constants · _Source:_ Hunt and Thomas, The Pragmatic Programmer (DRY) · _Verify:_ review
- **ARCH-G06** Significant actions on business data are auditable. Audit logs are append-only.  
  _Why:_ without an audit trail you can't answer "who changed this, and when".  
  _Level:_ production · _Applies to:_ business data changes · _Source:_ OWASP Top 10:2025 A09, ASVS 5.0 V16 (Security Logging and Error Handling) · _Verify:_ review, a test that audit rows can't be updated or deleted
- **ARCH-G07** Keep changes minimal and scoped to the requested deliverable. Prefer explicit,
  auditable implementations over clever shortcuts.  
  _Why:_ small, plain changes are reviewed properly; large clever ones hide bugs.  
  _Level:_ mvp · _Applies to:_ all changes · _Source:_ Google Engineering Practices, "Small CLs" · _Verify:_ review
- **ARCH-G08** When a design can't be made safe under the platform's access controls (e.g.
  row-level security), use a server-mediated pattern instead of loosening the control.  
  _Why:_ the control is the safety net; widening it exposes every other row too.  
  _Level:_ mvp · _Applies to:_ data access design · _Source:_ OWASP Top 10:2025 A01, ASVS 5.0 V8 (least privilege) · _Verify:_ access tests per role, review
