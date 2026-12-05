---
name: impact
description: Use the repository knowledge graph to see what a change affects - outside callers, API routes and pages, database tables and RPCs, tests, and governing ADRs - before editing shared code, and to find who calls a function or writes a table. Use for multi-file changes, changes to exported functions or shared modules, refactors, and reviews. Skip it for small single-file edits.
---

# Impact analysis with the knowledge graph

The graph covers the **whole repo** and lives on disk. Each answer is a short summary, much
cheaper than reading the files. It only works when `.ai/config.yaml` has
`knowledge_graph.enabled: true`. If it isn't on, use Grep and Glob instead.

```bash
G="node ${CLAUDE_PLUGIN_ROOT}/tools/mi-graph/cli.mjs"
```

Every query first re-parses files that changed since the last run. The first run in a repo
builds the index, which takes about 20 seconds on a large repo.

## Before changing code

```bash
$G impact lib/security/secret-box.ts lib/inbox/send.ts   # the files you plan to change
```

You get, per changed file set:
- **Used from other files**: the exported functions other files call, with how many uses. A
  signature or behaviour change must keep those callers working.
- **Routes reached**: API routes and pages that import the files within 4 hops. These are the
  user-facing surfaces to re-test.
- **Database**: tables and RPCs touched, with the exact verb (select/insert/update/delete).
- **Tests within 2 hops**: run these. If there are none, add tests (TEST-G01).
- **Decisions**: ADRs that govern these files. Follow them (`marketink:decision-check`).
- **Decisions on code it reaches**: ADRs governing the routes and calling files the change flows
  into (e.g. an `app/api/**` rule when you change a `lib/` file a route uses). Check the change
  still keeps them; you may not need to edit those files.

## Targeted questions

```bash
$G callers createCrmServiceClient          # who calls/renders/uses a symbol (name, Class.method, or file#name)
$G callees lib/leads/assign.ts#assignLead  # what it calls
$G tables activities                       # every read and write, by verb
$G tests-for lib/security/secret-box.ts
$G deps app/api/leads/route.ts             # imports and importers
$G routes /api/admin
$G status                                  # is the index fresh?
```

## Limits (say so when they matter)

This is static analysis of TS/JS. It does **not** see: calls through dynamic dispatch or
callbacks stored in objects, table names built from strings, other repositories that share
the database, or runtime configuration. A table named the same in two schemas (e.g.
`crm.leads` and `public.leads`) is shown with its schema only when the code calls `.schema()`.
Treat "no callers" as "no static callers".
