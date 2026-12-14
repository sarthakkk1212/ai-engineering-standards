---
status: active
owners: [ai-platform-owners]
---
# Engineering conventions (global)

Applies to every repository.

## Rules

- **CONV-G01** Never swallow an error. A failed query or call must not turn into "no data"
  (`data || []` after ignoring `error`).  
  _Why:_ a swallowed error shows users wrong data and hides the outage from you.  
  _Level:_ mvp · _Applies to:_ all code · _Source:_ OWASP Top 10:2025 A10 (Mishandling of Exceptional Conditions), CWE-390, CWE-252 · _Verify:_ AI review, a counter of swallowed-error patterns
- **CONV-G02** Unexpected failures are logged at error level, which pages and reports. Expected
  control flow (validation failures, 4xx) is logged at warn level or not at all.  
  _Why:_ if expected events page people, real alerts get ignored.  
  _Level:_ mvp · _Applies to:_ logging · _Source:_ Google SRE book, ch. 6 (Monitoring Distributed Systems) · _Verify:_ review
- **CONV-G03** Await every promise whose result or failure matters. No floating promises.  
  _Why:_ an un-awaited failure is lost, and the code continues as if it worked.  
  _Level:_ mvp · _Applies to:_ async code · _Source:_ typescript-eslint `no-floating-promises`, OWASP Top 10:2025 A10 · _Verify:_ lint `no-floating-promises`, AI review
- **CONV-G04** Operations that send, charge or write externally must be safe to retry: no
  duplicate sends or charges.  
  _Why:_ networks retry; without idempotency a retry charges or emails twice.  
  _Level:_ mvp · _Applies to:_ external writes, jobs, webhooks · _Source:_ Hohpe and Woolf, Enterprise Integration Patterns (Idempotent Receiver), Google SRE book, ch. 22 (Addressing Cascading Failures) · _Verify:_ idempotency key or dedupe check, AI review
- **CONV-G05** No commented-out code, leftover debug logging, unused exports or unused
  dependencies.  
  _Why:_ dead code misleads readers, and unused dependencies are attack surface.  
  _Level:_ mvp · _Applies to:_ all code · _Source:_ CWE-561 (dead code), OWASP Top 10:2025 A03 (Software Supply Chain Failures) · _Verify:_ lint, knip or an equivalent unused-code tool
- **CONV-G06** One logical change per PR. Keep PRs small enough to review in one sitting.  
  _Why:_ small batches are reviewed properly and are easy to roll back.  
  _Level:_ mvp · _Applies to:_ PRs · _Source:_ Google Engineering Practices, "Small CLs", DORA 2025 (small batches) · _Verify:_ review
- **CONV-G07** When requirements are missing, ask one specific question. Otherwise choose the
  safest reasonable default and state the assumption in the PR.  
  _Why:_ silent guesses become behaviour nobody decided.  
  _Level:_ mvp · _Applies to:_ all changes · _Source:_ CISA Secure by Design (secure defaults) · _Verify:_ review
