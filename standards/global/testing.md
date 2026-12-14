---
status: active
owners: [ai-platform-owners]
---
# Testing (global)

Applies to every repository.

## Rules

- **TEST-G01** New or changed logic ships with tests for its main path. (Failure paths: TEST-G09.)  
  _Why:_ untested logic breaks silently on the next change.  
  _Level:_ mvp · _Applies to:_ new or changed logic · _Source:_ Fowler "The Practical Test Pyramid", NIST SSDF (SP 800-218) PW.8 (test executable code) · _Verify:_ tests in the same PR, coverage on changed lines
- **TEST-G02** Gate coverage on **changed lines**, not a global percentage. Global coverage is
  reported, never blocking.  
  _Why:_ a global target punishes old code and rewards trivial tests; changed-line coverage
  checks what this change adds.  
  _Level:_ production · _Applies to:_ CI · _Source:_ Google Testing Blog "Code Coverage Best Practices" (2020) · _Verify:_ changed-line coverage step in CI
- **TEST-G03** A bug fix includes a regression test that fails before the fix and passes after.  
  _Why:_ a bug without a test comes back.  
  _Level:_ mvp · _Applies to:_ bug fixes · _Source:_ Software Engineering at Google, ch. 11 (Testing Overview) · _Verify:_ review
- **TEST-G04** Tests never call real third-party services. Outbound network is denied by
  default, and providers are stubbed at the module boundary or replayed from recorded fixtures.  
  _Why:_ real calls make tests slow, flaky, costly, and can send real messages or charges.  
  _Level:_ mvp · _Applies to:_ tests · _Source:_ Software Engineering at Google, ch. 13 (Test Doubles) · _Verify:_ a network guard in test setup, review
- **TEST-G05** Database tests run only against a disposable database, and the suite refuses
  production connection details.  
  _Why:_ tests reset and seed data; pointed at a real database they destroy it.  
  _Level:_ production · _Applies to:_ database tests · _Source:_ NIST SSDF (SP 800-218) PO.5 (secure environments) · _Verify:_ a test-setup guard that refuses non-local hosts
- **TEST-G06** Each test layer answers one question (unit, route contract, access control,
  integration, schema invariants), so a red job points at its cause.  
  _Why:_ mixed layers make failures slow to diagnose and tests slow to run.  
  _Level:_ production · _Applies to:_ test suites · _Source:_ Fowler "The Practical Test Pyramid" · _Verify:_ review
- **TEST-G07** Quality thresholds are **measured** baselines committed to the repo. Changing one
  is a reviewed PR. Debt counters (e.g. privileged-client call sites, swallowed errors) are
  ratchets that may only go down.  
  _Why:_ an unmeasured threshold is a guess; a ratchet stops debt growing without a big-bang fix.  
  _Level:_ production · _Applies to:_ CI thresholds · _Source:_ Software Engineering at Google, ch. 11 (Testing Overview) · _Verify:_ baseline files in the repo, CI check scripts
- **TEST-G08** Changes to access control (row-level security, roles, policies) are tested per
  role: who can read and who can write, row by row.  
  _Why:_ access rules fail silently; only a per-role test shows a leak.  
  _Level:_ production · _Applies to:_ access-control changes · _Source:_ ASVS 5.0 V8 (Authorization), OWASP Web Security Testing Guide (Authorization Testing) · _Verify:_ per-role access tests in CI
- **TEST-G09** New or changed logic is also tested on its failure paths: invalid input, denied
  access, a dependency that fails or times out.  
  _Why:_ most production incidents start on a path nobody tested.  
  _Level:_ production · _Applies to:_ new or changed logic · _Source:_ OWASP Top 10:2025 A10 (Mishandling of Exceptional Conditions), Software Engineering at Google, ch. 12 (Unit Testing) · _Verify:_ tests in the same PR, coverage on changed lines
