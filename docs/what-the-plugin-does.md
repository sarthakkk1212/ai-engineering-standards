# What the plugin does for your software

A plain-language list of everything the plugin brings to a team using Claude Code: the engineering
rules it applies, the guardrails it enforces, and the checks it runs. It describes the **target
state of plan v2** ([`plan-v2-universal.md`](plan-v2-universal.md)).

How to read the tables:
- **Level**: **MVP** rules apply from day one (things that are expensive or impossible to fix later).
  **Prod** rules are added when you set `level: production` (what makes software reliable at scale).
- **Today**: ✅ already in the plugin · 🔜 planned in v2 (rules are drafted from published standards
  and will be reviewed in Phase C, so wording may change).

---

## 1. How the plugin works, in one minute

| Without the plugin | With the plugin |
|---|---|
| Claude writes code from its general training | Claude loads your team's rules for **this** stack and **this** level, only when the task needs them |
| Nobody remembers why things were built a certain way | Decisions (ADRs) are searched before design; new decisions get recorded |
| "What does this change break?" means grep and guesswork | A code graph lists the callers, routes, database tables, tests and decisions affected |
| Mistakes are found in review, or in production | Guardrails block dangerous actions as they happen; checks run before the PR |
| Every repo invents its own conventions | One versioned standard; each repo only sets its stack and level |
| "Production-ready" is a feeling | `readiness` lists exactly what an MVP is missing for production |

What runs, and when:

| Part | What it does | Today |
|---|---|---|
| **Feature workflow** | Plan (rules + decisions + impact) → build → check → review, for every non-trivial change | ✅ |
| **Rules on demand** | Loads only the relevant areas, so it costs few tokens even with hundreds of rules | ✅ |
| **Decision memory** | Searches and records ADRs; old ADR formats are read as they are | ✅ |
| **Impact analysis** | Code graph for TS/JS (Python 🔜): callers, routes, tables by read/write, tests, related decisions | ✅ |
| **Guardrails (hooks)** | Block secret-file edits and destructive database commands; ask before editing applied migrations | ✅ (more stacks 🔜) |
| **Fix-until-clean** | A fast check (type-check, lint) must pass before Claude says "done" | ✅ |
| **Reviewers** | Read-only security and architecture reviewers that quote evidence | ✅ |
| **Pre-PR checks** | Runs the stack's own tools (linters, type checker, tests, secret scan, dependency audit) | ✅ via Quality Gate · 🔜 any stack |
| **MVP / Production switch** | One line in config changes which rules and checks apply | 🔜 |
| **Readiness report** | Lists what a repo needs before going to production | 🔜 |
| **Waivers** | Skip a rule with a written reason and an expiry date, instead of silently ignoring it | 🔜 |

---

## 2. The rules

### 2.1 Access control and login
| Rule | Level | Today |
|---|---|---|
| Every request is checked on the server: who the caller is **and** whether they may act on this specific record | MVP | ✅ |
| Deny by default: a new endpoint or table is closed until access is deliberately granted | MVP | 🔜 |
| Database rows are limited to their owner or tenant (row-level security or equivalent) | MVP | ✅ |
| Never weaken an access check just to make something work | MVP | ✅ |
| Passwords are hashed with a modern algorithm (argon2, bcrypt) and never stored or logged in plain text | MVP | 🔜 |
| Sessions and tokens expire, and logging out really ends them | MVP | 🔜 |
| Login and expensive endpoints are rate-limited; repeated failures slow down | Prod | ✅ |
| Every access-control change is tested for every role: who can read, who can write | Prod | ✅ |
| Admin accounts can use multi-factor authentication | Prod | 🔜 |

### 2.2 Input, output and injection
| Rule | Level | Today |
|---|---|---|
| All outside input (body, query, params, headers, webhooks, files) is validated against a schema before use | MVP | ✅ |
| Database queries and shell commands are never built by gluing strings together; use parameters | MVP | 🔜 |
| User content is escaped when shown; raw HTML from users is never rendered | MVP | 🔜 |
| File uploads are checked for type and size and stored with generated names | MVP | 🔜 |
| Server requests to user-supplied URLs are restricted to allowed destinations | MVP | 🔜 |
| Webhooks verify the sender's signature before doing anything | MVP | ✅ |
| Clients never see raw database or internal errors | MVP | ✅ |
| Security headers (content security policy, HTTPS-only, etc.) are set | Prod | 🔜 |

### 2.3 Secrets and configuration
| Rule | Level | Today |
|---|---|---|
| No secrets in code, in git, or in anything the browser can see | MVP | ✅ |
| Claude cannot edit secret files (`.env`); only templates such as `.env.example` | MVP | ✅ |
| Configuration comes from the environment through one validated module; the app refuses to start if something is missing | MVP | 🔜 |
| Production credentials are never used in development or tests | MVP | ✅ |
| Secrets live in a secret manager and can be rotated without a deploy | Prod | 🔜 |

### 2.4 Errors
| Rule | Level | Today |
|---|---|---|
| Never swallow an error: a failed call must not quietly turn into "no data" | MVP | ✅ |
| Every async operation whose result matters is awaited | MVP | ✅ |
| Fail closed: if a permission or safety check itself errors, the answer is "no" | MVP | 🔜 |
| Users get a safe message; logs get the detail | MVP | ✅ |
| One central error handler, so every failure is handled the same way | Prod | ✅ |

### 2.5 Resilience
| Rule | Level | Today |
|---|---|---|
| Every call to another service has a timeout | MVP | 🔜 |
| Anything that sends, charges or writes elsewhere is safe to retry (no double emails or charges) | MVP | ✅ |
| Retries back off with jitter and stop after a limit | Prod | 🔜 |
| When a dependency is down, the app degrades gracefully instead of failing everywhere | Prod | 🔜 |
| Background jobs retry, park failures for inspection, and are safe to run twice | Prod | 🔜 |
| The app shuts down gracefully, finishing in-flight work | Prod | 🔜 |

### 2.6 Data and databases
| Rule | Level | Today |
|---|---|---|
| Every schema change is a versioned migration in git | MVP | ✅ |
| An applied migration is never edited; fix forward with a new one | MVP | ✅ |
| No dropping tables or columns, or deleting without a filter, on existing data without an explicit plan | MVP | ✅ |
| Claude cannot push migrations to shared or production databases; that goes through the pipeline | MVP | ✅ |
| Writes that must succeed together run in one transaction | MVP | 🔜 |
| Lists are paginated; no query can return unlimited rows | MVP | 🔜 |
| Live schema changes use expand-then-contract steps, so deploys need no downtime | Prod | 🔜 |
| Columns used in filters and joins are indexed; slow queries are checked | Prod | 🔜 |
| Queries select the columns they need, not everything | Prod | ✅ |
| Backups are automatic and restoring them is tested | Prod | 🔜 |

### 2.7 API design
| Rule | Level | Today |
|---|---|---|
| Errors have one consistent shape (RFC 9457 "problem details") | MVP | 🔜 |
| Status codes mean what they say (400 bad input, 401/403 auth, 404, 409, 5xx server) | MVP | 🔜 |
| Pagination, filtering and sorting follow one convention across the API | Prod | 🔜 |
| Breaking changes need a new version; old clients keep working | Prod | 🔜 |
| The API contract is documented (OpenAPI) and tested against the code | Prod | 🔜 |
| Create and payment endpoints accept an idempotency key | Prod | 🔜 |

### 2.8 Testing
| Rule | Level | Today |
|---|---|---|
| New logic ships with tests for its main path | MVP | ✅ |
| Every bug fix adds a test that fails before the fix | MVP | ✅ |
| Tests never call real third-party services | MVP | ✅ |
| Tests are deterministic: no dependence on time, randomness or run order | MVP | 🔜 |
| Failure paths are tested too; coverage is measured on changed lines | Prod | ✅ |
| Database tests run against a throwaway database, never production | Prod | ✅ |
| Separate test layers (unit, API contract, access control, integration), so a failure points at its cause | Prod | ✅ |
| Key user flows are load-tested before launch | Prod | 🔜 |

### 2.9 Observability
| Rule | Level | Today |
|---|---|---|
| Unexpected errors are logged at error level and reach an error tracker | MVP | ✅ |
| Logs never contain secrets, tokens or full personal data | MVP | ✅ |
| Logs are structured and carry a request ID, so one request can be followed end to end | Prod | 🔜 |
| Health and readiness endpoints exist | Prod | 🔜 |
| Key flows emit metrics and traces (OpenTelemetry) | Prod | 🔜 |
| Service-level objectives are defined, and alerts fire on user-facing symptoms | Prod | 🔜 |
| Significant business actions leave an audit trail | Prod | ✅ |

### 2.10 Performance and scale
| Rule | Level | Today |
|---|---|---|
| No query-per-row loops (N+1) when loading lists | MVP | 🔜 |
| App servers hold no local state, so you can run more of them | Prod | 🔜 |
| Caches have an explicit invalidation rule | Prod | 🔜 |
| Slow or heavy work moves to background jobs | Prod | 🔜 |
| Performance budgets (page JavaScript size, API latency) are committed and checked | Prod | ✅ (web) |

### 2.11 Dependencies and supply chain
| Rule | Level | Today |
|---|---|---|
| The lockfile is committed, and installs use it | MVP | 🔜 |
| No known critical vulnerabilities in production dependencies | MVP | ✅ (audit runs) |
| New dependencies are chosen deliberately: maintained, license-compatible, actually needed | MVP | 🔜 |
| No unused dependencies, exports or dead code | MVP | ✅ |
| Dependency updates are automated (Dependabot, Renovate) | Prod | 🔜 |
| CI tools are pinned to exact versions, and builds record where artifacts came from | Prod | 🔜 |

### 2.12 Delivery
| Rule | Level | Today |
|---|---|---|
| One logical change per pull request, kept small | MVP | ✅ |
| Lint, type-check and tests run on every pull request | MVP | ✅ |
| The main branch is protected: required checks pass and a human approves | Prod | 🔜 |
| Risky changes ship behind a feature flag with a rollback plan | Prod | 🔜 |
| The team tracks deploy frequency, lead time, failure rate and recovery time (DORA) | Prod | 🔜 |

### 2.13 Privacy
| Rule | Level | Today |
|---|---|---|
| Collect only the personal data the feature needs | MVP | 🔜 |
| No personal data in URLs, logs or AI prompts | MVP | ✅ |
| Data has a retention period, and a user's data can be fully deleted | Prod | 🔜 |
| Sensitive data is encrypted at rest | Prod | 🔜 |

### 2.14 AI features inside your product
| Rule | Level | Today |
|---|---|---|
| AI providers are called only from the server | MVP | ✅ |
| Model output is untrusted: validate it before you store, show or run it | MVP | 🔜 |
| No secrets in prompts; assume the system prompt can leak | MVP | 🔜 |
| AI tools and agents get the least access they need, with defenses against prompt injection | Prod | 🔜 |
| AI usage has per-user cost and rate limits | Prod | 🔜 |

### 2.15 Accessibility (for user interfaces)
| Rule | Level | Today |
|---|---|---|
| Semantic HTML, labelled inputs, alt text on images (checked by lint) | MVP | 🔜 |
| WCAG 2.2 AA: keyboard navigation, contrast, visible focus | Prod | 🔜 |

### 2.16 Maintainability
| Rule | Level | Today |
|---|---|---|
| Hard-to-reverse decisions get a written decision record (ADR) | MVP | ✅ |
| Strict typing: TypeScript `strict`, or Python type hints checked by mypy or pyright | MVP | ✅ (TS) · 🔜 (Python) |
| No commented-out code or leftover debug logging | MVP | ✅ |
| Changes stay within the requested scope | MVP | ✅ |
| Each third-party SDK is used through one wrapper module | Prod | ✅ |
| Documentation is kept in sync with behaviour | Prod | ✅ |

---

## 3. Stack packs: the same rules, done the right way for each stack

| Stack | Frameworks | Tools the checks use | Today |
|---|---|---|---|
| TypeScript | any | `tsc --strict`, typescript-eslint | ✅ |
| React / Next.js | React, Next.js | react-hooks and jsx-a11y lint, bundle budgets | ✅ (Next.js) |
| Node.js | Express, Fastify, NestJS | eslint, npm audit / osv-scanner, vitest / jest | 🔜 |
| Python | FastAPI, Django, Flask | ruff, mypy / pyright, bandit, pip-audit, pytest | 🔜 |
| SQL databases | PostgreSQL, MySQL, any migration tool | migration lint, destructive-change guard | 🔜 (Supabase ✅) |
| Every stack | — | gitleaks (secrets), semgrep if present | ✅ via Quality Gate |

---

## 4. Where the rules come from

Every rule cites a published source, so teams can trust it and check it:

| Area | Sources |
|---|---|
| Security | OWASP Top 10:2025 · OWASP ASVS 5.0 · OWASP API Security Top 10 · CWE Top 25 (2025) · OWASP Cheat Sheets |
| Supply chain and secure development | NIST SSDF (SP 800-218) · SLSA · OpenSSF Scorecard |
| AI features | OWASP Top 10 for LLM Applications 2025 |
| Reliability and operations | Google SRE book · *Release It!* · AWS Well-Architected · OpenTelemetry |
| Architecture and delivery | Twelve-Factor App · DORA research · Google engineering practices · ADRs (Nygard) |
| APIs | RFC 9457 · Google API Improvement Proposals · OpenAPI |
| Accessibility and privacy | WCAG 2.2 · GDPR principles |

## 5. In numbers

| | `level: mvp` | `level: production` |
|---|---|---|
| Core rules that apply | 54 | 97 (the 54 MVP rules plus 43 more) |
| Already in the plugin today (fully or for some stacks) | 32 of 54 | 43 of 97 |

Today's plugin also has 17 Supabase-specific rules and blmg-crm repo rules, which move to stack packs
and overlays in v2.

## 6. Honest limits

- The plugin raises the floor. It does not prove software correct.
- Rules marked 🔜 are drafts until Phase C reviews them against their sources.
- For production, the real enforcement is CI checks plus human review on a protected branch. The
  plugin helps set that up but cannot replace it.
- Its effect on defects, tokens and cost is measured in Phase G. Until then, the only measurement is
  one task: half the cost and a more complete answer with the code graph than without.
