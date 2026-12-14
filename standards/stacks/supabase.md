---
profile: supabase
status: active
owners: [ai-platform-owners]
---
# Supabase

Applies to repos with `supabase` in `.ai/config.yaml` → `standards.profiles`.

## Schema and migrations

- **SUPA-01** Every schema, row-level-security, function or grant change is a new SQL migration
  in `supabase/migrations/`, committed to git.  
  _Why:_ a change made by hand in a dashboard can't be reviewed, replayed or rolled back.  
  _Level:_ mvp · _Applies to:_ database changes · _Source:_ Supabase docs (Database Migrations), Fowler and Sadalage "Evolutionary Database Design" · _Verify:_ CI replays all migrations on an empty database
- **SUPA-02** Never edit a migration after it is merged, not even its comments.  
  _Why:_ databases that already ran it won't run it again, so environments silently diverge.  
  _Level:_ mvp · _Applies to:_ migrations · _Source:_ Fowler and Sadalage "Evolutionary Database Design" · _Verify:_ plugin hook asks before editing a committed migration, review
- **SUPA-03** Migrations reach shared and production databases only through the CI/CD pipeline.
  Never apply them by hand (`db push`, `db reset --linked`, ad-hoc `psql`).  
  _Why:_ a hand-applied migration skips review and the record of what ran where.  
  _Level:_ mvp · _Applies to:_ deployments · _Source:_ Supabase docs (Managing Environments), NIST SSDF (SP 800-218) PO.5 · _Verify:_ plugin hook blocks `db push` and `db reset --linked`, review
- **SUPA-04** Validate a migration locally first (`supabase db reset` on a local stack), then run
  the repo's row-level-security checks or tests.  
  _Why:_ a migration that fails or opens access is far cheaper to catch locally.  
  _Level:_ mvp · _Applies to:_ migrations · _Source:_ Supabase docs (Local Development) · _Verify:_ CI database job, review
- **SUPA-05** A new table in an exposed schema gets explicit GRANTs. Never grant write privileges
  to `anon` or `public`.  
  _Why:_ default grants can expose a new table to anyone holding the public key.  
  _Level:_ mvp · _Applies to:_ migrations · _Source:_ Supabase docs (Securing your API), PostgreSQL docs (GRANT), OWASP Top 10:2025 A01 · _Verify:_ migration lint for grants to `anon`/`public`
- **SUPA-14** Never `DROP TABLE`, `TRUNCATE`, `ALTER TABLE … DROP COLUMN`, or `DELETE` without a
  `WHERE` on an existing table without an explicit, reviewed data plan. Change live schemas in
  expand-then-contract steps.  
  _Why:_ dropped data is gone; a backup restore loses everything written since.  
  _Level:_ mvp · _Applies to:_ migrations · _Source:_ Fowler "Parallel Change" (expand/contract), Fowler and Sadalage "Evolutionary Database Design" · _Verify:_ migration lint for destructive statements, review

## Access control

- **SUPA-06** Row-level security is enabled on every table in an exposed schema, with at least
  one policy.  
  _Why:_ without it, the public API key can read and write the whole table.  
  _Level:_ mvp · _Applies to:_ tables · _Source:_ Supabase docs (Row Level Security), OWASP Top 10:2025 A01 · _Verify:_ a check that lists tables without RLS, Supabase security advisor
- **SUPA-07** Policies scope rows to the owner (`auth.uid()`) or tenant. Never `USING (true)` on
  sensitive data. INSERT and UPDATE policies always have `WITH CHECK`.  
  _Why:_ a policy without a scope or `WITH CHECK` lets users read or write other users' rows.  
  _Level:_ mvp · _Applies to:_ policies · _Source:_ Supabase docs (Row Level Security), CWE-639 · _Verify:_ access tests per role, review
- **SUPA-08** `SECURITY DEFINER` functions pin `search_path`, check authorization themselves and
  validate every argument.  
  _Why:_ they run with the owner's rights and bypass row-level security.  
  _Level:_ mvp · _Applies to:_ database functions · _Source:_ PostgreSQL docs (Writing SECURITY DEFINER Functions Safely), CWE-250 · _Verify:_ migration lint for missing `search_path`, review
- **SUPA-09** Never use the `service_role` / secret key in client code, in a browser-exposed env
  var, or hardcoded.  
  _Why:_ that key bypasses all row-level security.  
  _Level:_ mvp · _Applies to:_ client code, config · _Source:_ Supabase docs (API keys), CWE-798 · _Verify:_ gitleaks, search client code for the key name
- **SUPA-10** Server code prefers the user-scoped client, so row-level security applies.
  Privileged (RLS-bypassing) call sites are justified, and their count only goes down.  
  _Why:_ every privileged call is a place where one bug exposes all rows.  
  _Level:_ mvp · _Applies to:_ server code · _Source:_ ASVS 5.0 V8 (least privilege), CWE-250 · _Verify:_ a ratchet counting privileged call sites, review

## Queries

- **SUPA-11** Always check the `{ error }` of a supabase-js call before using `data`.  
  _Why:_ on error, `data` is null, and code that ignores it shows "no data" instead of failing.  
  _Level:_ mvp · _Applies to:_ supabase-js calls · _Source:_ CWE-252, OWASP Top 10:2025 A10 · _Verify:_ AI review, a counter of unchecked calls
- **SUPA-12** Select explicit columns. No `select('*')` in API routes or loaders. Avoid
  `count: 'exact'` on large tables.  
  _Why:_ `*` sends columns the caller shouldn't see and slows queries as tables grow.  
  _Level:_ production · _Applies to:_ queries · _Source:_ OWASP API Security Top 10 2023 API3 (Broken Object Property Level Authorization), PostgreSQL docs (Performance Tips) · _Verify:_ lint for `select('*')`
- **SUPA-13** Use only status and enum values that exist in the schema.  
  _Why:_ a value the database doesn't know fails at runtime, often only in production.  
  _Level:_ mvp · _Applies to:_ queries, app constants · _Source:_ Supabase docs (Generating TypeScript Types) · _Verify:_ generated types plus type-check

## Tooling

- **SUPA-17** Use the Supabase MCP only to read the schema and debug. It never applies or mutates
  schema.  
  _Why:_ an AI agent changing a live database skips review and migrations.  
  _Level:_ mvp · _Applies to:_ AI agents · _Source:_ Supabase MCP docs (read-only mode), OWASP Top 10 for LLM Applications 2025 LLM06 (Excessive Agency) · _Verify:_ MCP configured read-only, review
