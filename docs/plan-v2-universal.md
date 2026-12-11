# Plan v2: a universal, open-source engineering plugin for Claude Code

Status: proposed · 2026-12-10 · replaces Phases 5–6 of the original roadmap

## Goal

Make software written with Claude Code production-grade by default, for any team and any common
stack, not just MarketInk and not just Next.js.

Three things change from v1:

1. **One switch: `level: mvp | production`.** Claude gets only the knowledge and checks that the
   level needs. MVP stays fast; production gets the full bar.
2. **Rules come from published standards, not from one repo.** Every rule cites its source
   (OWASP, NIST, CWE, SRE practice, etc.). blmg-crm was itself AI-assisted, so it is an example,
   not an authority.
3. **Universal.** A language-agnostic core plus stack packs: TypeScript/Node.js, Python, React/Next.js,
   SQL databases. Org-specific rules (MarketInk, blmg-crm) move to an optional overlay.

## Why this is needed (research)

| Finding | Source |
|---|---|
| AI models picked the insecure option in **45%** of security-relevant coding tasks, and this did not improve with newer models. Advice: scan all code regardless of origin | Veracode GenAI Code Security Report, Jul 2025 (vendor study) |
| AI raises delivery throughput **and** instability; it amplifies whatever practices a team already has. Small batches and fast feedback decide the outcome | DORA 2025 State of AI-assisted Software Development |
| Broken access control is still #1; **supply-chain failures** and **mishandling exceptional conditions** are new categories | OWASP Top 10:2025 |
| Missing authorization rose to #4 among the most dangerous weaknesses | CWE Top 25 (2025) |

So the plugin's job: give Claude the right standard at the right time, and verify with tools, not
trust. Instructions alone are not enough.

## Target design

```text
universal core (language-agnostic rules, each with source + level + how to verify)
   + stack packs (how each rule is done and checked in TS/Node, Python, React/Next, SQL…)
   + optional org overlay (e.g. marketink: Supabase shared DB, blmg rules)
   + repo config: level, stacks, waivers
        → Claude gets only the matching rules; checks run with the stack's own tools
```

Repo config (`.ai/config.yaml`):
```yaml
standards:
  level: mvp                      # mvp | production
  stacks: [typescript, nodejs, react]
  overlays: []                    # e.g. [marketink]
  waivers:
    - rule: SEC-RATE-01
      reason: internal tool behind VPN
      until: 2027-06-30
```

Rule format v2 (one rule):
```markdown
### SEC-AUTHZ-01 · Check authorization on every request, server-side
- Level: mvp
- Applies to: any code that serves requests
- Source: OWASP Top 10:2025 A01 · ASVS 5.0 (access control) · CWE-862
- Why: missing authorization is the most common serious flaw in web apps.
- Do: deny by default; check the caller may act on *this* record, not just that they're logged in.
- Verify: tests per role (production) · AI review · stack pack names the tool
```

**Level rule of thumb:** MVP = anything that is expensive or impossible to fix later (security,
data loss, secrets, error handling, input validation, migrations). Production = everything that
makes it reliable and operable at scale (observability, SLOs, performance budgets, resilience
patterns, accessibility audits, release safety). This mirrors how OWASP ASVS splits Level 1
(baseline) from Level 2 (standard for most apps).

## Phases (do in order; each ends with something usable)

### Phase A: levels and waivers (mechanics first, ~2–3 days)
- Add `Level:` to each existing rule; `standards.level` and `waivers` in config, schema and `mi-config`.
- `standards` skill, `new-feature`, reviewers and session context filter by level. MVP plans are lighter
  (main-path tests, no rollout plan); production plans add observability, rollout and rollback.
- New skill `readiness`: run in an MVP repo to list exactly what is missing for production.
- **Done when:** toggling the level in the sandbox app changes what Claude loads and checks
  (test both levels on the bookmarks app).

### Phase B: core/overlay split and rule format v2 (~2 days)
- Move blmg-crm and Supabase-shared-DB rules to `overlays/marketink/`. Keep the core neutral.
- Convert rules to format v2 (id, level, applies-to, source, why, do, verify).
- Test: every core rule has a source and a level; no org names in the core.
- **Done when:** MarketInk repos behave as today via the overlay; a fresh repo sees no MarketInk content.

### Phase C: research and rebuild the core catalog (one domain per PR, ~2–3 weeks)
For each domain: read the sources → draft rules → mark level → name how to verify → review →
test on a sample app. Re-check every v1 rule against the sources; keep, rewrite or drop.

| # | Domain | Primary sources |
|---|---|---|
| 1 | Access control, authentication, sessions | OWASP Top 10:2025, ASVS 5.0, OWASP API Security Top 10 (2023), CWE Top 25 2025 |
| 2 | Input, output, injection, files, SSRF | Same, plus OWASP Cheat Sheet Series |
| 3 | Secrets, configuration, environments | Twelve-Factor App, ASVS 5.0, NIST SSDF |
| 4 | Errors and exceptional conditions | OWASP A10:2025, *Release It!* (Nygard) |
| 5 | Resilience: timeouts, retries, idempotency, backpressure | *Release It!*, Google SRE book, AWS Well-Architected (Reliability) |
| 6 | Data and databases: migrations, expand/contract, indexes, transactions, pagination, backups | Fowler "Parallel Change", PostgreSQL docs, Well-Architected |
| 7 | API design: errors, versioning, pagination, idempotency keys | RFC 9457 (Problem Details), Google AIP, Microsoft REST guidelines, OpenAPI |
| 8 | Testing: layers, regression, contract, determinism | Test pyramid (Fowler), Google testing practices |
| 9 | Observability: structured logs, traces, metrics, health checks, alerts, SLOs | OpenTelemetry, Google SRE book, OWASP A09:2025 |
| 10 | Performance and scalability: stateless services, caching, N+1, budgets, load tests | Twelve-Factor, Well-Architected (Performance), web.dev Core Web Vitals |
| 11 | Supply chain: lockfiles, pinning, audit, provenance | OWASP A03:2025, SLSA, OpenSSF Scorecard, NIST SSDF (SP 800-218) |
| 12 | Delivery: small PRs, CI, feature flags, rollback, DORA metrics | DORA 2025, Google eng-practices (code review) |
| 13 | Privacy: minimisation, retention, deletion, PII in logs | GDPR principles, ASVS 5.0 (data protection) |
| 14 | AI features in the product (prompt injection, output handling, data leakage) | OWASP Top 10 for LLM Applications 2025 |
| 15 | Accessibility for UIs | WCAG 2.2 (AA) |
| 16 | Maintainability: decisions (ADRs), docs, typing, dead code, small modules | Nygard ADRs, Google eng-practices |

- **Done when:** every core rule cites a source; v1-vs-v2 diff reviewed; sample app passes MVP and
  production reviews with findings that a human agrees with.

### Phase D: stack packs for Node.js and Python (~1–2 weeks)
Each pack says how to do and how to check each core rule in that stack.

| Pack | Frameworks covered | Checks it wires up |
|---|---|---|
| `typescript` | any TS | `tsc --strict`, eslint, typescript-eslint |
| `nodejs` | Express, Fastify, NestJS | eslint, `npm audit` / osv-scanner, vitest/jest |
| `react` / `nextjs` | React, Next.js | eslint-plugin-react-hooks, jsx-a11y, bundle budget (production) |
| `python` | FastAPI, Django, Flask | ruff, mypy or pyright, bandit, pip-audit, pytest |
| `sql` | PostgreSQL, MySQL, any migration tool | migration lint (e.g. squawk for Postgres), destructive-change guard |
| `supabase` | Supabase | RLS, grants, service-role key (moves under `sql` + overlay) |

Hooks become stack-aware: `.env` guard everywhere; destructive DB command guards per tool
(`supabase db push`, `alembic downgrade`, `prisma migrate reset`, `django flush`, …).

### Phase E: checks that work without the Quality Gate (~1 week)
Open-source users won't have MarketInk's Quality Gate. New `check` skill: detects the stack and runs
its own tools (linters, type checker, tests, gitleaks, dependency audit, semgrep if present), then
asks Claude to fix only what the change introduced. The Quality Gate becomes an optional adapter.
- **Done when:** the same `pre-pr` flow works in a Node repo and a Python repo with no Quality Gate.

### Phase F: Python in the knowledge graph (~1 week)
Same approach as TypeScript: borrow the repo's own interpreter (`python -c` with the standard `ast`
module, zero dependencies). Imports, functions, calls, FastAPI/Django/Flask routes, SQLAlchemy/Django ORM
table access, pytest files. Measure accuracy the same way (precision/recall on sampled symbols).

### Phase G: evaluation (~1 week, needs a token budget)
Benchmark: about 20 tasks across 3 sample apps (Next.js, Express, FastAPI), each at MVP and production,
with and without the plugin. Measure: security and correctness defects found by independent tools,
tests added, tokens and cost, time. Publish the numbers in the README. No claims without them.
Use `claude plugin eval` for repeatable runs.

### Phase H: open-source launch (~1 week)
- Neutral name and repo (decide in Phase B); MarketInk becomes the first overlay and example.
- License (Apache-2.0 recommended: patent grant), `SECURITY.md`, code of conduct.
- Contribution rule: a new rule needs a cited source, a level and a way to verify; changes go through a
  short RFC issue.
- GitHub CI: tests, `claude plugin validate`, rule-format lint. Semver releases and a changelog.
- `init` skill (was `mi-onboard`): detects the stack, writes `.ai/config.yaml`, asks for the level.
- Publish to a public marketplace; docs site from `docs/`.

## Decisions needed before starting

| Decision | Options | Recommendation |
|---|---|---|
| Levels | 2 (mvp, production) or 3 (+ prototype) | 2 now; the format allows a third later |
| Open-source name | keep "marketink" or a neutral name | Neutral; MarketInk as overlay |
| Quality Gate | stay private (adapter) or open-source too | Adapter now; decide after Phase E |
| First stacks | Node + Python, then Go/Java | Node + Python (most Claude Code users) |
| License | MIT or Apache-2.0 | Apache-2.0 |

## What this will and won't do

It raises the floor: Claude plans with the right rules, the hooks block dangerous actions, and
tools check the result. It cannot guarantee correctness. For production, CI checks and human review
on protected branches remain the enforcement boundary, and the plugin tells teams how to set them up.

## Sources

- [OWASP Top 10:2025](https://owasp.org/Top10/2025/0x00_2025-Introduction/)
- [OWASP ASVS 5.0](https://owasp.org/www-project-application-security-verification-standard/) ([GitHub](https://github.com/OWASP/ASVS))
- [CWE Top 25 (2025)](https://cwe.mitre.org/top25/archive/2025/2025_cwe_top25.html)
- [OWASP Top 10 for LLM Applications 2025](https://genai.owasp.org/2024/11/17/owasp-reveals-2025-top-10-risks-for-llms-new-sponsorship-program/)
- [NIST SSDF SP 800-218](https://csrc.nist.gov/Pubs/sp/800/218/Final) (v1.1 final; [v1.2 draft](https://csrc.nist.gov/pubs/sp/800/218/r1/ipd))
- [SLSA v1.1 security levels](https://slsa.dev/spec/v1.1/levels)
- [DORA 2025: State of AI-assisted Software Development](https://dora.dev/dora-report-2025/)
- [Veracode 2025 GenAI Code Security Report](https://www.veracode.com/resources/genai-code-security-report/)
- To read in Phase C: OWASP API Security Top 10 (2023), OWASP Cheat Sheet Series, Twelve-Factor App,
  Google SRE book, Google eng-practices, AWS Well-Architected, RFC 9457, Google AIP, OpenTelemetry,
  OpenSSF Scorecard, WCAG 2.2, *Release It!* (Nygard), Fowler (Parallel Change, Test Pyramid).
