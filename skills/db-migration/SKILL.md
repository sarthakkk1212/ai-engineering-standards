---
name: db-migration
description: MarketInk checklist for Supabase database changes - new or changed tables, columns, enums, functions, RLS policies, grants or migrations. Use whenever a change touches supabase/migrations or the database schema.
---

# Supabase database change

Load the rules first:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/standards/scripts/show-standards.mjs" --area security --profile supabase
```

Then check the repo's own database rules: `CLAUDE.md`, any agent-rules file, and the repo's
migration docs. Shared-database rules (owned tables, schemas, migration naming) are
repo-specific and **override** the general steps below.

## Steps

1. **Create a new migration** with the repo's own command (e.g. blmg-crm:
   `pnpm supabase:new-migration <slug>`, not `supabase migration new`). Never edit a committed
   migration (SUPA-02). The plugin asks before you do.
2. **Write the SQL**:
   - New tables go in the repo's own schema, never in another app's tables (SUPA-15, marketink overlay).
   - Enable RLS and add policies scoped to the owner or tenant. INSERT/UPDATE policies have
     `WITH CHECK`. No `USING (true)` on sensitive data (SUPA-06, SUPA-07).
   - Give explicit GRANTs, never write grants to `anon`/`public` (SUPA-05).
   - `SECURITY DEFINER` functions pin `search_path` and check authorization (SUPA-08).
   - No `DROP TABLE`, `TRUNCATE`, `DROP COLUMN` or unbounded `DELETE` on existing tables (SUPA-14).
3. **Validate locally**: reset the **local** stack (e.g. `supabase db reset`). The plugin blocks
   `db push` and `db reset --linked` (SUPA-03).
4. **Test access per role**: run the repo's RLS tests or checklist (e.g. `pnpm test:rls`,
   `pnpm test:db`) and add cases for the new policies (TEST-G08).
5. **Update code and docs**: types and select-column constants, the data model doc, and the
   API contract if it changed (ARCH-G02).
6. **Hand-off**: say which RLS checklist items are affected and what must be re-verified.
   Migrations reach shared and production databases only through CI/CD.
