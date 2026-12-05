#!/usr/bin/env node
/*
 * mi-graph: repository knowledge graph (TS/JS). Answers "what does this change affect?"
 *
 *   index [--full]                 build or refresh the index (only changed files are re-parsed)
 *   status                         is the index fresh? (no parsing)
 *   impact <file...>               functions, outside callers, routes, tables, tests and ADRs affected
 *   callers <symbol>               who calls/renders/uses it   (symbol: name, Class.method, or file#name)
 *   callees <symbol>               what it calls
 *   deps <file>                    what the file imports, and what imports it
 *   tests-for <file>               test files that import it (directly or one hop away)
 *   tables [<name>]                which code reads/writes a table or calls an RPC; no name = list
 *   routes [<filter>]              Next.js API routes and pages
 *
 * Every query refreshes changed files first (skip with --no-refresh). Add --json for JSON.
 * Static analysis: dynamic dispatch, string-built names and other repos are not seen.
 * Exit codes: 0 ok · 1 nothing found · 2 bad input / graph unavailable.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openRepo, refresh, status, link, findSymbols, impact, testsFor, GraphError } from "./graph.mjs";
import { loadDecisions, forPaths } from "../mi-decisions/lib.mjs";

const CAP = 12;
const more = (n) => (n > CAP ? `\n    … and ${n - CAP} more (use --json for all)` : "");
const list = (items, fmt) => items.slice(0, CAP).map((x) => `    ${fmt(x)}`).join("\n") + more(items.length);

export function main(argv, cwd = process.cwd()) {
  const [cmd, ...rest] = argv;
  const json = rest.includes("--json");
  const args = rest.filter((a) => !a.startsWith("--"));
  const out = (x) => console.log(typeof x === "string" ? x : JSON.stringify(x, null, 2));

  if (!cmd || cmd === "help" || cmd === "--help") {
    out(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").match(/\/\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, ""));
    return 0;
  }

  let repo;
  try {
    repo = openRepo(cwd);
  } catch (e) {
    if (e instanceof GraphError) { console.error(`mi-graph: ${e.message}`); return 2; }
    throw e;
  }
  const rel = (f) => path.relative(repo.root, path.resolve(cwd, f)).split(path.sep).join("/");

  if (cmd === "status") {
    const s = status(repo);
    if (json) { out(s); return 0; }
    if (!s.exists) { out("No graph yet. Run: mi-graph index"); return 0; }
    out(`Graph built ${s.meta.built_at} at commit ${(s.meta.commit || "?").slice(0, 8)} · ${s.meta.files} files · schema v${s.meta.schema_version}`);
    out(s.fresh ? "Fresh: no code files changed since." : `Stale: ${s.changedFiles} changed/new and ${s.removedFiles} removed file(s). Any query refreshes them; or run mi-graph index.`);
    return 0;
  }

  let idx;
  let stats;
  try {
    if (cmd === "index" || !rest.includes("--no-refresh")) ({ idx, stats } = refresh(repo, { full: rest.includes("--full") }));
    else idx = JSON.parse(fs.readFileSync(repo.indexFile, "utf8"));
  } catch (e) {
    if (e instanceof GraphError || e.code === "ENOENT") { console.error(`mi-graph: ${e.message}`); return 2; }
    throw e;
  }

  if (cmd === "index") {
    const g = link(idx);
    const errors = [...g.files.values()].filter((f) => f.error).length;
    const summary = {
      files: g.files.size, functions: g.fns.size, imports: [...g.imports.values()].reduce((n, a) => n + a.length, 0),
      references: g.calls.length, db_calls: g.db.length, tables_in_migrations: g.tables.size, routes: g.routes.size,
      tests: [...g.files.values()].filter((f) => f.test).length, parse_errors: errors, ...stats,
    };
    out(json ? summary : `Indexed ${summary.files} files in ${stats.ms} ms (${stats.parsed} parsed, ${stats.reused} reused, ${stats.removed} removed).\n` +
      `  ${summary.functions} functions · ${summary.imports} import edges · ${summary.references} references · ${summary.db_calls} DB calls · ` +
      `${summary.tables_in_migrations} tables in migrations · ${summary.routes} routes · ${summary.tests} test files${errors ? ` · ${errors} files failed to parse` : ""}\n` +
      `  Index: ${path.relative(repo.root, repo.indexFile).split(path.sep).join("/")}`);
    return 0;
  }

  const g = link(idx);
  const pickSymbol = (ref) => {
    const hits = findSymbols(g, ref);
    if (!hits.length) { console.error(`No symbol "${ref}" in the graph.`); return null; }
    if (hits.length > 1 && !json) {
      out(`"${ref}" matches ${hits.length} symbols; showing the first. Be specific with file#name:\n${list(hits, (h) => `${h.file}#${h.name}${h.exported ? " (exported)" : ""}`)}\n`);
    }
    return hits[0];
  };

  switch (cmd) {
    case "impact": {
      const files = args.map(rel);
      if (!files.length) { console.error("usage: mi-graph impact <file...>"); return 2; }
      const r = impact(g, files);
      // Decisions on the changed files, then on the code the change reaches: route files and
      // files that call into it (tests excluded). A rule on app/api/** matters when a lib/
      // change flows into an API route.
      let adrs = [];
      let reachedAdrs = [];
      try {
        const { adrs: all, repoRoot } = loadDecisions(repo.root);
        adrs = forPaths(all, r.files, repoRoot).map((h) => ({ id: h.adr.key, title: h.adr.title, status: h.adr.status, why: h.reasons[0] }));
        const changed = new Set(r.files);
        const reached = [...new Set([...r.routes.map((x) => x.file), ...r.externalCallers.flatMap((c) => c.files)])]
          .filter((f) => !changed.has(f) && !g.files.get(f)?.test);
        const direct = new Set(adrs.map((a) => a.id));
        reachedAdrs = forPaths(all, reached, repoRoot)
          .filter((h) => !direct.has(h.adr.key))
          .map((h) => ({ id: h.adr.key, title: h.adr.title, status: h.adr.status, via: h.reasons[0].split(" ")[h.reasons[0].startsWith("mentions ") ? 1 : 0], why: h.reasons[0] }));
      } catch { /* decisions are optional */ }
      if (json) { out({ ...r, decisions: adrs, reachedDecisions: reachedAdrs }); return 0; }
      if (!r.files.length) { console.error(`None of these files are in the graph: ${r.unknown.join(", ")}`); return 1; }
      const lines = [`Impact of ${r.files.join(", ")}${r.unknown.length ? ` (not in graph: ${r.unknown.join(", ")})` : ""}`];
      lines.push(`  Functions defined: ${r.functions.length} (${r.functions.filter((f) => f.exported).length} exported)`);
      lines.push(`  Used from other files: ${r.externalCallers.length} function(s)` + (r.externalCallers.length ? `\n${list(r.externalCallers, (c) => `${c.fn.split("#")[1]} ← ${c.callers} use(s) in ${c.files.length} file(s): ${c.files.slice(0, 3).join(", ")}${c.files.length > 3 ? ", …" : ""}`)}` : ""));
      lines.push(`  Importers: ${r.importers.direct} direct, ${r.importers.total} within 4 hops`);
      lines.push(`  Routes reached: ${r.routes.length}` + (r.routes.length ? `\n${list(r.routes, (x) => `${x.kind === "api" ? (x.methods.join(",") || "API") : "page"} ${x.path}  (${x.depth} hop${x.depth === 1 ? "" : "s"})`)}` : ""));
      lines.push(`  Database: ${r.db.length ? r.db.map((d) => `${d.kind === "rpc" ? "rpc " : ""}${d.schema ? d.schema + "." : ""}${d.name} [${d.ops.join("/")}]`).join(", ") : "none"}`);
      lines.push(`  Tests within 2 hops: ${r.tests.length}` + (r.tests.length ? `\n${list(r.tests, (t) => `${t.file}${t.depth > 1 ? " (indirect)" : ""}`)}` : "  ← consider adding tests"));
      if (adrs.length || reachedAdrs.length) {
        lines.push(`  Decisions: ${adrs.length ? adrs.map((a) => `${a.id} [${a.status}] ${a.title}`).join("; ") : "none name these files"}`);
        if (reachedAdrs.length) {
          lines.push(`  Decisions on code it reaches: ${reachedAdrs.length}\n${list(reachedAdrs, (a) => `${a.id} [${a.status}] ${a.title}  (via ${a.via})`)}`);
        }
      } else {
        lines.push("  Decisions: none name these files or the code they reach (try mi-decisions search)");
      }
      lines.push(`  (static analysis: dynamic calls, string-built names and other repos are not seen)`);
      out(lines.join("\n"));
      return 0;
    }
    case "callers":
    case "callees": {
      if (!args[0]) { console.error(`usage: mi-graph ${cmd} <symbol>`); return 2; }
      const s = pickSymbol(args[0]);
      if (!s) return 1;
      const edges = cmd === "callers" ? g.callersOf.get(s.id) || [] : g.calleesOf.get(s.id) || [];
      const fmt = cmd === "callers" ? (e) => `${e.fromFile}:${e.line} in ${e.owner} (${e.kind})` : (e) => `${e.to} (${e.kind}, line ${e.line})`;
      if (json) { out({ symbol: s.id, [cmd]: edges }); return 0; }
      const byFile = new Set(edges.map((e) => (cmd === "callers" ? e.fromFile : e.to.split("#")[0])));
      out(`${s.id} (line ${s.line}${s.exported ? ", exported" : ""}): ${edges.length} ${cmd === "callers" ? "use(s) in" : "call(s) into"} ${byFile.size} file(s)\n${list(edges, fmt)}`);
      return 0;
    }
    case "deps": {
      const f = rel(args[0] || "");
      if (!g.files.has(f)) { console.error(`File not in graph: ${f}`); return 1; }
      const imports = g.imports.get(f) || [];
      const importers = g.importedBy.get(f) || [];
      if (json) { out({ file: f, imports, importers }); return 0; }
      out(`${f}\n  imports (${imports.length}):\n${list(imports, (x) => x)}\n  imported by (${importers.length}):\n${list(importers, (x) => x)}`);
      return 0;
    }
    case "tests-for": {
      const f = rel(args[0] || "");
      if (!g.files.has(f)) { console.error(`File not in graph: ${f}`); return 1; }
      const t = testsFor(g, f);
      out(json ? t : t.length ? `Tests for ${f}:\n${list(t, (x) => `${x.file}${x.depth > 1 ? " (indirect)" : ""}`)}` : `No test file imports ${f} (within 2 hops).`);
      return 0;
    }
    case "tables": {
      const name = args[0];
      if (!name) {
        const used = [...g.dbByTable.entries()].map(([k, es]) => ({ key: k, uses: es.length, files: new Set(es.map((e) => e.file)).size })).sort((a, b) => b.uses - a.uses);
        out(json ? used : `${used.length} tables/RPCs used in code (${g.tables.size} tables defined in migrations):\n${list(used, (u) => `${u.key} — ${u.uses} call(s) in ${u.files} file(s)`)}`);
        return 0;
      }
      const es = [...(g.dbByTable.get(`table:${name}`) || []), ...(g.dbByTable.get(`rpc:${name}`) || [])];
      const def = g.tables.get(`table:${name}`);
      if (json) { out({ name, defined_in: def ? def.files : [], schemas: def ? [...def.schemas] : [], uses: es }); return 0; }
      const w = es.filter((e) => e.op !== "select" && e.op !== "call");
      const byOp = Object.entries(es.reduce((m, e) => ((m[e.op] = (m[e.op] || 0) + 1), m), {})).map(([k, v]) => `${k} ${v}`).join(", ");
      out(`${name}: defined in ${def ? def.files.length + " migration(s), schema " + [...def.schemas].join("/") : "no migration in this repo"} · ${es.length} use(s), ${w.length} write(s) (${byOp})\n` +
        `${list(es.sort((a, b) => (a.op === "select") - (b.op === "select")), (e) => `${e.op.padEnd(6)} ${e.file}:${e.line} in ${e.owner}${e.schema ? ` (schema ${e.schema})` : ""}`)}`);
      return 0;
    }
    case "routes": {
      const filter = args[0] || "";
      const rs = [...g.routes.values()].filter((r) => r.path.includes(filter)).sort((a, b) => a.path.localeCompare(b.path));
      out(json ? rs : `${rs.length} route(s):\n${list(rs, (r) => `${r.kind === "api" ? (r.methods.join(",") || "API").padEnd(12) : "page".padEnd(12)} ${r.path}  ${r.file}`)}`);
      return 0;
    }
    default:
      console.error(`Unknown command "${cmd}". Run mi-graph help.`);
      return 2;
  }
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1]);
if (invokedDirectly) process.exitCode = main(process.argv.slice(2));
