---
status: active
owners: [ai-platform-owners]
origin: blmg-crm CLAUDE.md, AGENT_RULES.md (2026-11)
---
# Security (global)

Applies to every MarketInk repository. Stack-specific rules live in `stacks/`.

**Enforcement key:** `QG:<id>` = Quality Gate AI rule · `QG:supabase` / `QG:gitleaks` = Quality Gate
deterministic check · `CI:<script>` = a repo's own CI script (named where one exists) ·
`review-only` = human review.

## Rules

- **SEC-G01** Never expose a secret, API key or privileged token to the browser: not in client
  components and not in browser-exposed env vars (`NEXT_PUBLIC_*`, `VITE_*`, `REACT_APP_*`).  
  _Level:_ mvp · _Enforced by:_ `QG:supabase` (service-role keys) · `QG:SEC-03` · `QG:gitleaks`
- **SEC-G02** Never commit secrets. Secrets live in environment variables. Storing a credential in
  the database is allowed only when an ADR approves it, and it must be encrypted at rest with
  no read grant to end-user roles.  
  _Level:_ mvp · _Enforced by:_ `QG:gitleaks` · `review-only` (the ADR)
- **SEC-G03** Call AI providers and other paid or credentialed third-party APIs only from server
  code, never from client components.  
  _Level:_ mvp · _Enforced by:_ `QG:SEC-03` · `review-only`
- **SEC-G04** Every API endpoint authenticates the caller and checks their authorization on the
  server before touching data.  
  _Level:_ mvp · _Enforced by:_ `QG:SEC-02` · blmg-crm `CI:check:api-routes`
- **SEC-G05** Validate all external input (body, query, params, webhook payloads) against a
  runtime schema before use. Bound sizes and counts.  
  _Level:_ mvp · _Enforced by:_ `QG:SEC-01`
- **SEC-G06** Rate-limit every endpoint. (Endpoints that spend money have their own mvp rule,
  SEC-G14.)  
  _Level:_ production · _Enforced by:_ blmg-crm `CI:check:api-routes` (route wrapper) · `review-only` elsewhere
- **SEC-G07** Webhooks verify the provider signature before processing the payload.  
  _Level:_ mvp · _Enforced by:_ `QG:SEC-02` · blmg-crm `CI:check:api-routes` (`defineWebhookRoute`)
- **SEC-G08** Never log, echo or return secrets, tokens or full PII. Log IDs and metadata instead.  
  _Level:_ mvp · _Enforced by:_ `QG:SEC-03`
- **SEC-G09** Never return raw database or provider errors to a client. Use the repo's normalised
  error shape.  
  _Level:_ mvp · _Enforced by:_ `QG:SEC-03` · `review-only`
- **SEC-G10** Never put PII in URLs or query strings.  
  _Level:_ mvp · _Enforced by:_ `review-only`
- **SEC-G11** Never send full PII to an AI provider. Send the minimum fields needed, anonymised
  where possible. AI output that reaches customers is stored as a draft for human review first.  
  _Level:_ mvp · _Enforced by:_ `review-only`
- **SEC-G12** Never weaken an access control (RLS, storage policy, role gate) to unblock
  development, and never add roles or permissions beyond documented behaviour.  
  _Level:_ mvp · _Enforced by:_ `QG:SEC-02` · `review-only`
- **SEC-G13** Production credentials are not used in development or test environments. Test
  suites refuse to run against production.  
  _Level:_ mvp · _Enforced by:_ blmg-crm `tests/_shared/guard.ts` · `review-only` elsewhere
- **SEC-G14** Endpoints that spend money or quota (AI tokens, email, SMS) get a per-user limit,
  such as a daily cap, so one user or bot can't run up the bill. Spent money can't be undone.  
  _Level:_ mvp · _Enforced by:_ blmg-crm `CI:check:api-routes` (route wrapper) · `review-only` elsewhere

## Before shipping, answer "no" to each

- Can a user see or change data belonging to another user, team or location?
- Can anyone escalate their role?
- Can PII leak through a response, log, URL or AI prompt?
- Can this endpoint be abused to burn AI tokens or email/SMS quota?

If any answer is "maybe", fix the design before writing more code.
