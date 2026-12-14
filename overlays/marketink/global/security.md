---
overlay: marketink
label: MarketInk
status: active
---
# Security: MarketInk

## Notes on core rules

- SEC-G01 → `QG:supabase` (service-role keys) · `QG:SEC-03` · `QG:gitleaks`
- SEC-G02 → `QG:gitleaks`
- SEC-G03 → `QG:SEC-03`
- SEC-G04 → `QG:SEC-02` · blmg-crm `CI:check:api-routes`
- SEC-G05 → `QG:SEC-01`
- SEC-G06 → blmg-crm `CI:check:api-routes` (route wrapper)
- SEC-G07 → `QG:SEC-02` · blmg-crm `CI:check:api-routes` (`defineWebhookRoute`)
- SEC-G08 → `QG:SEC-03`
- SEC-G09 → `QG:SEC-03`
- SEC-G11 → MarketInk policy: AI output that reaches customers is stored as a draft for human review first.
- SEC-G12 → `QG:SEC-02`
- SEC-G13 → blmg-crm `tests/_shared/guard.ts`
- SEC-G14 → blmg-crm `CI:check:api-routes` (route wrapper)
