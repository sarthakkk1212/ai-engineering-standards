---
profile: typescript
status: active
owners: [ai-platform-owners]
origin: blmg-crm tsconfig, ESLint, knip; Quality Gate catalog (2026-11)
---
# TypeScript

Applies to repos with `typescript` in `.ai/config.yaml` → `standards.profiles`.

## Rules

- **TS-01** `strict` is on (including `strictNullChecks`) in every `tsconfig.json`.  
  _Level:_ mvp · _Enforced by:_ `review-only` (the Quality Gate reports the setting as a fact)
- **TS-02** Type-check passes in CI. A changed signature that breaks an untouched caller counts as
  a new error.  
  _Level:_ mvp · _Enforced by:_ CI `type-check` · `QG:tsc` (impacted callers) · `QG:CONTRACT-01`
- **TS-03** Handle every nullable result (`T | null`, `Array.find`, `Map.get`, optional fields)
  before dereferencing it.  
  _Level:_ mvp · _Enforced by:_ `QG:NULL-01`, `QG:NULL-02`
- **TS-04** External data (HTTP, DB JSON, webhooks, env) is validated with a runtime schema at the
  boundary, never cast with `as`.  
  _Level:_ mvp · _Enforced by:_ `QG:SEC-01` · `review-only`
- **TS-05** No `any` in new code without a comment saying why.  
  _Level:_ mvp · _Enforced by:_ ESLint where configured · `review-only`
- **TS-06** No unused imports, exports, files or dependencies.  
  _Level:_ mvp · _Enforced by:_ ESLint `unused-imports` · blmg-crm `CI:knip:strict`
- **TS-07** Format dates, numbers and currency through the repo's shared formatter, never with
  bare locale calls.  
  _Level:_ production · _Enforced by:_ blmg-crm ESLint `local/no-bare-locale-format`
