---
profile: nextjs
status: active
owners: [ai-platform-owners]
---
# Next.js

Applies to repos with `nextjs` in `.ai/config.yaml` → `standards.profiles`. Combine with
`typescript`.

## Rules

- **NEXT-01** Server-only work (secrets, AI calls, privileged database clients, provider SDKs)
  never appears in a `'use client'` file or anything it imports.  
  _Why:_ everything a client component imports is bundled and sent to the browser.  
  _Level:_ mvp · _Applies to:_ client components · _Source:_ Next.js docs (Data Security; `server-only` package), CWE-200 · _Verify:_ `import 'server-only'` in server modules, review
- **NEXT-02** Every `app/api/**/route.ts` handler goes through the repo's route wrapper, which
  handles auth, rate limiting, input validation and error normalisation. Cron and webhook routes
  use their own wrappers (secret check, signature check). Opting out needs a written reason.  
  _Why:_ the wrapper is the chokepoint (ARCH-G03) that makes every route safe by default.  
  _Level:_ production · _Applies to:_ route handlers · _Source:_ OWASP Authorization Cheat Sheet (enforce checks centrally), Next.js docs (Route Handlers) · _Verify:_ a CI check that every route uses a wrapper
- **NEXT-03** Parse `params`, `searchParams` and request bodies with a schema (e.g. Zod). Never
  read unbounded values straight into a query.  
  _Why:_ route inputs are attacker-controlled strings, whatever the types say.  
  _Level:_ mvp · _Applies to:_ routes, server actions, pages · _Source:_ OWASP Top 10:2025 A05, ASVS 5.0 V2, Next.js docs (Data Security) · _Verify:_ AI review, route contract tests
- **NEXT-05** Use `next/image`, not `<img>`.  
  _Why:_ it sizes, lazy-loads and optimises images, which drives Largest Contentful Paint.  
  _Level:_ production · _Applies to:_ UI · _Source:_ Next.js docs (Image Optimization), web.dev Core Web Vitals (LCP) · _Verify:_ ESLint `@next/next/no-img-element`
- **NEXT-06** React hooks rules run at error level (exhaustive deps, purity, immutability).  
  _Why:_ hook violations cause stale data and render loops that tests rarely catch.  
  _Level:_ mvp · _Applies to:_ React components · _Source:_ React docs (Rules of Hooks, Rules of React) · _Verify:_ ESLint `react-hooks/*` at error level
- **NEXT-07** A route's client JS must not grow past the repo's committed budget without a
  reviewed budget update.  
  _Why:_ bundle size creeps up one dependency at a time until pages are slow.  
  _Level:_ production · _Applies to:_ client bundles · _Source:_ web.dev "Performance budgets 101", web.dev Core Web Vitals · _Verify:_ a bundle-size check against a committed budget
- **NEXT-09** Prefer server components and server-side data loading. Reach for client
  components only when you need interactivity.  
  _Why:_ server components ship less JS and keep data access and secrets on the server.  
  _Level:_ mvp · _Applies to:_ components · _Source:_ Next.js docs (Server and Client Components) · _Verify:_ review
