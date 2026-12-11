---
profile: nextjs
status: active
owners: [ai-platform-owners]
origin: blmg-crm CLAUDE.md, ESLint config, ADR-0035 (2026-11)
---
# Next.js

Applies to repos with `nextjs` in `.ai/config.yaml` → `standards.profiles`. Combine with
`typescript`.

## Rules

- **NEXT-01** Server-only work (secrets, AI calls, service-role clients, provider SDKs) never
  appears in a `'use client'` file or anything it imports.  
  _Level:_ mvp · _Enforced by:_ `QG:supabase` (service role) · `QG:SEC-03`
- **NEXT-02** Every `app/api/**/route.ts` handler goes through the repo's route wrapper, which
  handles auth, rate limiting, input validation and error normalisation. Cron and webhook routes
  use their own wrappers (secret check, signature check). Opting out needs a written reason.  
  _Level:_ production · _Enforced by:_ blmg-crm `CI:check:api-routes`
- **NEXT-03** Parse `params`, `searchParams` and request bodies with a schema (Zod). Never read
  unbounded values straight into a query.  
  _Level:_ mvp · _Enforced by:_ `QG:SEC-01`
- **NEXT-04** Forms use React Hook Form with Zod schemas shared between client and server.  
  _Level:_ production · _Enforced by:_ `review-only`
- **NEXT-05** Use `next/image`, not `<img>`.  
  _Level:_ production · _Enforced by:_ ESLint `@next/next/no-img-element`
- **NEXT-06** React hooks rules run at error level (exhaustive deps, purity, immutability).  
  _Level:_ mvp · _Enforced by:_ ESLint `react-hooks/*`
- **NEXT-07** A route's client JS must not grow past the repo's committed budget without a
  reviewed budget update.  
  _Level:_ production · _Enforced by:_ blmg-crm `CI:check:bundle` · `review-only` elsewhere
- **NEXT-08** Theme styling uses Tailwind `dark:` variants, not runtime theme conditionals
  (except for the toggle control itself).  
  _Level:_ production · _Enforced by:_ `review-only`
- **NEXT-09** Prefer server components and server-side data loading. Reach for client components
  only when you need interactivity.  
  _Level:_ mvp · _Enforced by:_ `review-only`
