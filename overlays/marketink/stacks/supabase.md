---
overlay: marketink
label: MarketInk
profile: supabase
status: active
---
# Supabase: MarketInk

## Shared Supabase projects

Several MarketInk apps share one Supabase project (blmg-crm shares `blmg` with blmg-site and the
credit app). In a shared project:

- **SUPA-15** Never change the structure of, or write to, a table owned by another app, except
  for written exceptions listed in the repo's agent rules.  
  _Why:_ the other app breaks, and its team can't see the change coming.  
  _Level:_ mvp · _Applies to:_ migrations and code in a shared project · _Source:_ MarketInk shared-project rules (blmg-crm `AGENT_RULES.md`) · _Verify:_ blmg-crm `CI:db-ci` scope lint (migrations) · `QG:BLMG-01` (code)
- **SUPA-16** Never repair or revert another app's rows in the shared migration ledger. Use the
  repo's collision-proof migration version scheme.  
  _Why:_ the ledger is shared; repairing another app's rows breaks its next deploy.  
  _Level:_ mvp · _Applies to:_ migrations in a shared project · _Source:_ MarketInk shared-project rules (blmg-crm ADR-0027) · _Verify:_ blmg-crm `db-forward-apply.sh` (fails closed) · plugin hook asks before `migration repair`

## Notes on core rules

- SUPA-01 → blmg-crm `CI:db-ci` (migrations replay from scratch)
- SUPA-04 → blmg-crm `CI:test:rls`, `CI:test:db`
- SUPA-05 → `QG:supabase`
- SUPA-06 → `QG:supabase` · blmg-crm `CI:test:db`
- SUPA-07 → blmg-crm `CI:test:db`
- SUPA-08 → blmg-crm `CI:test:db` · `QG:SEC-02`
- SUPA-09 → `QG:supabase` (HIGH)
- SUPA-10 → blmg-crm `CI:check:service-role` (ratchet) · `QG:SEC-02`
- SUPA-11 → `QG:ERR-02` · blmg-crm `CI:check:swallowed-errors`
- SUPA-12 → blmg-crm ESLint and `CI:check:api-routes`
- SUPA-13 → Quality Gate schema facts (values read from migrations)
- SUPA-14 → blmg-crm `CI:db-ci` scope lint
