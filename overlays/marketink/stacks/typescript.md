---
overlay: marketink
label: MarketInk
profile: typescript
status: active
---
# TypeScript: MarketInk

## Team conventions

- **TS-07** Format dates, numbers and currency through the repo's shared formatter, never with
  bare locale calls.  
  _Why:_ bare locale calls format differently per server and browser and drift across the app.  
  _Level:_ production · _Applies to:_ UI and exports · _Source:_ MarketInk convention (blmg-crm ESLint config) · _Verify:_ blmg-crm ESLint `local/no-bare-locale-format`

## Notes on core rules

- TS-01 → the Quality Gate reports the `strict` setting as a fact
- TS-02 → `QG:tsc` (impacted callers) · `QG:CONTRACT-01`
- TS-03 → `QG:NULL-01`, `QG:NULL-02`
- TS-04 → `QG:SEC-01`
- TS-06 → blmg-crm `CI:knip:strict`
