# Knowledge graph with `mi-graph`

`tools/mi-graph/cli.mjs` indexes a TS/JS repository and answers "what does this change affect?"
Claude uses it through the `marketink:impact` skill and the two reviewer agents. A repo turns it on
with `knowledge_graph.enabled: true` in `.ai/config.yaml`.

```bash
G="node <ai-engineering-standards>/tools/mi-graph/cli.mjs"   # run from the app repo
$G index                 # build (first time) or refresh changed files
$G impact <files...>     # outside callers, routes, DB tables/RPCs by verb, tests, ADRs
$G callers <symbol>      # name, Class.method, or file#name
$G callees <symbol>
$G tables [<name>]       # every select/insert/update/upsert/delete and RPC call
$G tests-for <file>
$G deps <file>
$G routes [<filter>]
$G status                # fresh or stale, without parsing
```

## What's in the graph (schema v4)

| Nodes | Source |
|---|---|
| File (test or not) | `git ls-files` (tracked plus untracked, not ignored); `.ts .tsx .js .jsx .mjs .cjs`, not `.d.ts` |
| Function / class / method / top-level const | Top-level declarations and class methods |
| Route | Next.js App Router `app/**/route.ts` (with exported HTTP methods) and `app/**/page.tsx`; route groups stripped |
| Table / RPC | supabase-js `.from('t')` and `.rpc('fn')`, including `.schema('x')`; tables also from `create table` in `supabase/migrations` (archive/backup folders skipped) |
| Decision | Linked at query time through `mi-decisions for-path`: ADRs on the changed files, and separately ADRs on the code the change reaches (route files and calling files, tests excluded) |

| Edges | Meaning |
|---|---|
| IMPORTS | Static, dynamic and `require` imports, resolved with the repo's own `tsconfig` (`@/` paths included) |
| CALLS / RENDERS / REFERENCES | A use of a symbol from a function (call, JSX, or value use), resolved through barrels, aliases and namespace imports |
| READS_FROM / WRITES_TO | The exact verb: `select`, `insert`, `update`, `upsert`, `delete`; `call` for RPCs |
| EXPOSES / TESTED_BY | Derived from routes and test files that import a file (up to 2 hops) |

Index: `<index_path>/graph.json` (default `.ai/graph-cache`). It stores per-file facts, not
edges, so changing one file re-parses only that file. The folder holds a `.gitignore` of `*`,
so it can never be committed.

## Design decisions (Phase 4 evaluation, 2026-11-27)

| Option | Result |
|---|---|
| **Parse-only TypeScript + module resolution** (chosen) | blmg-crm, 1,517 files: **17 s full build, 30 MB memory**. No-change refresh: **61 ms**. Uses the repo's own `typescript`, so the plugin needs no dependencies |
| Full type checker for every symbol | **3 min 37 s, ~5 GB memory** for one program build. Used only to *measure* accuracy (`eval-accuracy.mjs`) |
| tree-sitter (`codegraph`, `codebase-memory-mcp`) | Not adopted for TS repos: syntax-only like ours but needs native/WASM dependencies, and doesn't resolve `tsconfig` paths. Revisit for Python |
| dependency-cruiser / madge | Imports only: no calls, tables or routes |
| SQLite storage | Needs Node 22.5+ (`node:sqlite`) or a native package. Node 20 is current, so JSON for now (blmg-crm: 3.9 MB, loads in well under a second). Revisit when Node 22 is the baseline |

## How accurate it is

`tools/mi-graph/eval-accuracy.mjs` compares `callers` with the TypeScript language service's
find-references, at file level, on seeded random samples of exported symbols in blmg-crm:

| Sample | Symbols | Real uses (files) | Precision | Recall |
|---|---|---|---|---|
| seed 7 (used while fixing) | 60 | 82 | 100% | 100% |
| seed 2026 (used while fixing) | 100 | 114 | 100% | 100% |
| **seed 99 (never used before the final run)** | **150** | **253** | **100%** | **100%** |

The first evaluation found recall of 95%. The misses were all dynamic imports
(`next/dynamic(() => import(x).then(m => m.X))`, `const { POST } = await import(x)` in tests),
which are now handled and covered by fixture tests.

**What these numbers don't cover:** they exclude type-only references and bare re-exports (the graph
ignores those by design), only cover files under the main `tsconfig` (not `worker/`), and measure
which files use a symbol, not every call site. Calls through dynamic dispatch, string-built table
names and other repos sharing the database are invisible to both tools. Re-run the evaluation
after major extractor changes:

```bash
node --max-old-space-size=8192 tools/mi-graph/eval-accuracy.mjs ../CRM/blmg-crm --sample 150 --seed <new seed>
```

## Does it save tokens?

One live comparison on blmg-crm (Claude Haiku; question: "which API routes and tests are affected
if I change `seal()`?"):

| | Without the graph (grep + read) | With the graph |
|---|---|---|
| Cost | $0.0106 | **$0.0056** |
| Context tokens read | 218k | **124k** |
| Turns / time | 9 / 23 s | **5 / 9 s** |
| Routes found (truth: 7) | 6 | **7** |
| Tests found (truth: 12) | 8 plus "others not enumerated" | **12** |

This is **one task**. It shows the mechanism works; Phase 5 measures it across a representative
task set before anyone quotes a percentage.
