---
profile: supabase
status: active
owners: [ai-platform-owners]
origin: blmg-crm CLAUDE.md, AGENT_RULES.md, ADR-0001, ADR-0027, ADR-0035 (2026-11)
---
# Supabase

Applies to repos with `supabase` in `.ai/config.yaml` → `standards.profiles`.

## Schema and migrations

- **SUPA-01** Every schema, RLS, function or grant change is a new SQL migration in
  `supabase/migrations/`, committed to git.  
  _Level:_ mvp · _Enforced by:_ blmg-crm `CI:db-ci` (migrations replay from scratch) · `review-only`
- **SUPA-02** Never edit a migration after it is merged, not even its comments.  
  _Level:_ mvp · _Enforced by:_ `review-only`
- **SUPA-03** Migrations reach shared and production databases only through the CI/CD pipeline.
  Never apply them by hand (`db push`, `db reset --linked`, ad-hoc `psql`).  
  _Level:_ mvp · _Enforced by:_ `review-only` (from Phase 2: local hook warning)
- **SUPA-04** Validate a migration locally first (`supabase db reset` on a local stack), then run
  the repo's RLS checklist or RLS tests.  
  _Level:_ mvp · _Enforced by:_ `review-only` · blmg-crm `CI:test:rls`, `CI:test:db`
- **SUPA-05** A new table in an exposed schema gets explicit GRANTs. Never grant write privileges
  to `anon` or `public`.  
  _Level:_ mvp · _Enforced by:_ `QG:supabase`

## Access control

- **SUPA-06** RLS is enabled on every table in an exposed schema, with at least one policy.  
  _Level:_ mvp · _Enforced by:_ `QG:supabase` · blmg-crm `CI:test:db`
- **SUPA-07** Policies scope rows to the owner (`auth.uid()`) or tenant. Never `USING (true)` on
  sensitive data. INSERT and UPDATE policies always have `WITH CHECK`.  
  _Level:_ mvp · _Enforced by:_ blmg-crm `CI:test:db` · `review-only`
- **SUPA-08** `SECURITY DEFINER` functions pin `search_path`, check authorization themselves and
  validate every argument.  
  _Level:_ mvp · _Enforced by:_ blmg-crm `CI:test:db` · `QG:SEC-02`
- **SUPA-09** Never use the `service_role` / secret key in client code, in a browser-exposed env
  var, or hardcoded.  
  _Level:_ mvp · _Enforced by:_ `QG:supabase` (HIGH)
- **SUPA-10** Server code prefers the user-scoped client, so RLS applies. Service-role
  (RLS-bypassing) call sites are justified, and their count only goes down.  
  _Level:_ mvp · _Enforced by:_ blmg-crm `CI:check:service-role` (ratchet) · `QG:SEC-02`

## Queries

- **SUPA-11** Always check the `{ error }` of a supabase-js call before using `data`.  
  _Level:_ mvp · _Enforced by:_ `QG:ERR-02` · blmg-crm `CI:check:swallowed-errors`
- **SUPA-12** Select explicit columns. No `select('*')` in API routes or loaders. Avoid
  `count: 'exact'` on large tables.  
  _Level:_ production · _Enforced by:_ blmg-crm ESLint and `CI:check:api-routes`
- **SUPA-13** Use only status and enum values that exist in the schema.  
  _Level:_ mvp · _Enforced by:_ Quality Gate schema facts (values read from migrations)

## Shared Supabase projects

When several apps share one project (blmg-crm shares `blmg` with blmg-site and the credit app):

- **SUPA-14** Never `DROP TABLE`, `TRUNCATE`, `ALTER TABLE … DROP COLUMN`, or `DELETE` without a
  `WHERE`, on any existing table.  
  _Level:_ mvp · _Enforced by:_ blmg-crm `CI:db-ci` scope lint · `review-only`
- **SUPA-15** Never change the structure of, or write to, a table owned by another app, except
  for written exceptions listed in the repo's agent rules.  
  _Level:_ mvp · _Enforced by:_ blmg-crm `CI:db-ci` scope lint (migrations) · `QG:BLMG-01` (code, repo-specific)
- **SUPA-16** Never repair or revert another app's rows in the shared migration ledger. Use the
  repo's collision-proof migration version scheme.  
  _Level:_ mvp · _Enforced by:_ blmg-crm `db-forward-apply.sh` (fails closed) · `review-only`

## Tooling

- **SUPA-17** Use the Supabase MCP only to read the schema and debug. It never applies or mutates
  schema.  
  _Level:_ mvp · _Enforced by:_ `review-only` (from Phase 2: plugin hook)
