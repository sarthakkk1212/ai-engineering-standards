---
profile: typescript
status: active
owners: [ai-platform-owners]
---
# TypeScript

Applies to repos with `typescript` in `.ai/config.yaml` → `standards.profiles`.

## Rules

- **TS-01** `strict` is on (including `strictNullChecks`) in every `tsconfig.json`.  
  _Why:_ without strict mode the compiler misses whole classes of null and type bugs.  
  _Level:_ mvp · _Applies to:_ tsconfig · _Source:_ TypeScript docs (tsconfig `strict`) · _Verify:_ check `compilerOptions.strict` in each tsconfig
- **TS-02** Type-check passes in CI. A changed signature that breaks an untouched caller counts
  as a new error.  
  _Why:_ the type checker is the cheapest test you have; a red type-check is a real bug.  
  _Level:_ mvp · _Applies to:_ CI · _Source:_ TypeScript docs (`tsc --noEmit`), NIST SSDF (SP 800-218) PW.7 (automated code analysis) · _Verify:_ `tsc --noEmit` in CI and in the plugin's stop check
- **TS-03** Handle every nullable result (`T | null`, `Array.find`, `Map.get`, optional fields)
  before dereferencing it.  
  _Why:_ null dereferences are the most common runtime crash.  
  _Level:_ mvp · _Applies to:_ all code · _Source:_ CWE-476, TypeScript docs (`strictNullChecks`) · _Verify:_ strict type-check, AI review
- **TS-04** External data (HTTP, database JSON, webhooks, env) is validated with a runtime
  schema at the boundary, never cast with `as`.  
  _Why:_ types are erased at runtime; a cast is a promise nobody checks.  
  _Level:_ mvp · _Applies to:_ system boundaries · _Source:_ ASVS 5.0 V2, CWE-20 · _Verify:_ AI review, lint for `as` on parsed data
- **TS-05** No `any` in new code without a comment saying why.  
  _Why:_ `any` switches the type checker off for everything it touches.  
  _Level:_ mvp · _Applies to:_ new code · _Source:_ typescript-eslint `no-explicit-any` · _Verify:_ ESLint `@typescript-eslint/no-explicit-any`
- **TS-06** No unused imports, exports, files or dependencies.  
  _Why:_ dead code misleads, and unused dependencies are attack surface.  
  _Level:_ mvp · _Applies to:_ all code · _Source:_ CWE-561, OWASP Top 10:2025 A03 · _Verify:_ ESLint unused-imports, knip
