---
status: active
owners: [ai-platform-owners]
---
# Security (global)

Applies to every repository. Stack-specific rules live in `stacks/`.

## Rules

- **SEC-G01** Never expose a secret, API key or privileged token to the browser: not in client
  components and not in browser-exposed env vars (`NEXT_PUBLIC_*`, `VITE_*`, `REACT_APP_*`).  
  _Why:_ anything shipped to the browser is public; a leaked key is used within hours.  
  _Level:_ mvp · _Applies to:_ client code, build config · _Source:_ OWASP Secrets Management Cheat Sheet, CWE-200 · _Verify:_ gitleaks, search for secrets behind public env prefixes, review
- **SEC-G02** Never commit secrets; they live in environment variables or a secret manager.
  Storing a credential in the database needs a recorded decision (ADR), encryption at rest and
  no read grant to end-user roles.  
  _Why:_ git history is permanent and widely copied; a committed secret must be rotated.  
  _Level:_ mvp · _Applies to:_ all code and config · _Source:_ CWE-798, OWASP Secrets Management Cheat Sheet, Twelve-Factor App III (Config) · _Verify:_ gitleaks in CI, review (the ADR)
- **SEC-G03** Call AI providers and other paid or credentialed third-party APIs only from server
  code, never from the browser.  
  _Why:_ a browser call exposes the key and lets anyone spend on your account.  
  _Level:_ mvp · _Applies to:_ AI and third-party calls · _Source:_ OWASP Secrets Management Cheat Sheet, OWASP Top 10 for LLM Applications 2025 LLM10 (Unbounded Consumption) · _Verify:_ search client code for provider SDKs and keys, review
- **SEC-G04** Every endpoint authenticates the caller and checks, on the server, that they may
  act on this specific record before touching data. Deny by default.  
  _Why:_ broken access control is the most common serious flaw in web applications.  
  _Level:_ mvp · _Applies to:_ request handlers · _Source:_ OWASP Top 10:2025 A01 and A07, ASVS 5.0 V8 (Authorization), CWE-862, CWE-306 · _Verify:_ access tests per role, AI review
- **SEC-G05** Validate all external input (body, query, params, headers, webhook payloads)
  against a runtime schema before use. Bound sizes and counts.  
  _Why:_ unvalidated input is the root of injection and most data-corruption bugs.  
  _Level:_ mvp · _Applies to:_ request handlers, webhooks, queue consumers · _Source:_ OWASP Top 10:2025 A05, ASVS 5.0 V2 (Validation and Business Logic), CWE-20, OWASP Input Validation Cheat Sheet · _Verify:_ schema at every handler (lint or review), route contract tests
- **SEC-G06** Rate-limit every endpoint. (Endpoints that spend money have their own mvp rule,
  SEC-G14.)  
  _Why:_ without limits, one client can exhaust capacity for everyone.  
  _Level:_ production · _Applies to:_ request handlers · _Source:_ OWASP API Security Top 10 2023 API4 (Unrestricted Resource Consumption), CWE-770 · _Verify:_ rate limiter in the route wrapper, review
- **SEC-G07** Webhooks verify the provider's signature before processing the payload.  
  _Why:_ an unsigned webhook endpoint accepts forged events from anyone.  
  _Level:_ mvp · _Applies to:_ webhook handlers · _Source:_ OWASP Top 10:2025 A08, CWE-347 · _Verify:_ test that a bad signature is rejected, review
- **SEC-G08** Never log, echo or return secrets, tokens or full personal data. Log ids and
  metadata instead.  
  _Why:_ logs are copied to many tools and people; what is logged leaks.  
  _Level:_ mvp · _Applies to:_ logging, responses · _Source:_ CWE-532, OWASP Top 10:2025 A09, OWASP Logging Cheat Sheet · _Verify:_ AI review, log redaction in the logger
- **SEC-G09** Never return raw database or provider errors to a client. Use one normalised error
  shape.  
  _Why:_ raw errors reveal schema, queries and internals to attackers.  
  _Level:_ mvp · _Applies to:_ responses · _Source:_ CWE-209, OWASP Top 10:2025 A10, OWASP Error Handling Cheat Sheet · _Verify:_ central error handler, route contract tests
- **SEC-G10** Never put personal data in URLs or query strings.  
  _Why:_ URLs end up in logs, browser history, analytics and referrer headers.  
  _Level:_ mvp · _Applies to:_ routes, links, redirects · _Source:_ CWE-598, ASVS 5.0 V14 (Data Protection) · _Verify:_ review
- **SEC-G11** Never send full personal data to an AI provider. Send the minimum fields needed,
  anonymised where possible.  
  _Why:_ prompts are stored and processed outside your control.  
  _Level:_ mvp · _Applies to:_ AI calls · _Source:_ OWASP Top 10 for LLM Applications 2025 LLM02 (Sensitive Information Disclosure), GDPR Art. 5(1)(c) (data minimisation) · _Verify:_ review of prompt builders
- **SEC-G12** Never weaken an access control (row-level security, storage policy, role gate) to
  unblock development, and never add roles or permissions beyond documented behaviour.  
  _Why:_ "temporary" loosening is how most access-control holes ship.  
  _Level:_ mvp · _Applies to:_ policies, roles, permissions · _Source:_ OWASP Top 10:2025 A01, ASVS 5.0 V8, CWE-269 · _Verify:_ access tests per role, review
- **SEC-G13** Production credentials are not used in development or test environments. Test
  suites refuse to run against production.  
  _Why:_ one wrong environment variable can delete or leak real customer data.  
  _Level:_ mvp · _Applies to:_ environments, test setup · _Source:_ NIST SSDF (SP 800-218) PO.5 (secure environments), Twelve-Factor App X (Dev/prod parity) · _Verify:_ a test-setup guard that refuses production hosts
- **SEC-G14** Endpoints that spend money or quota (AI tokens, email, SMS) get a per-user limit,
  such as a daily cap, so one user or bot can't run up the bill.  
  _Why:_ spent money can't be undone, and abuse often starts the day an MVP goes live.  
  _Level:_ mvp · _Applies to:_ AI, email, SMS and payment calls · _Source:_ OWASP Top 10 for LLM Applications 2025 LLM10 (Unbounded Consumption), OWASP API Security Top 10 2023 API6 (Unrestricted Access to Sensitive Business Flows) · _Verify:_ limit in the route wrapper or service, review

## Before shipping, answer "no" to each

- Can a user see or change data belonging to another user, team or tenant?
- Can anyone escalate their role?
- Can personal data leak through a response, log, URL or AI prompt?
- Can this endpoint be abused to burn AI tokens or email/SMS quota?

If any answer is "maybe", fix the design before writing more code.
