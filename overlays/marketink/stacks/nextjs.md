---
overlay: marketink
label: MarketInk
profile: nextjs
status: active
---
# Next.js: MarketInk

## Team conventions

- **NEXT-04** Forms use React Hook Form with Zod schemas shared between client and server.  
  _Why:_ one schema on both sides keeps client and server validation from drifting.  
  _Level:_ production · _Applies to:_ forms · _Source:_ MarketInk convention (blmg-crm `CLAUDE.md`) · _Verify:_ review
- **NEXT-08** Theme styling uses Tailwind `dark:` variants, not runtime theme conditionals
  (except for the toggle control itself).  
  _Why:_ `dark:` variants avoid a flash of the wrong theme and keep styling in one place.  
  _Level:_ production · _Applies to:_ UI styling · _Source:_ MarketInk convention (blmg-crm `CLAUDE.md`) · _Verify:_ review

## Notes on core rules

- NEXT-01 → `QG:supabase` (service role) · `QG:SEC-03`
- NEXT-02 → blmg-crm `CI:check:api-routes`
- NEXT-03 → `QG:SEC-01`
- NEXT-07 → blmg-crm `CI:check:bundle`
