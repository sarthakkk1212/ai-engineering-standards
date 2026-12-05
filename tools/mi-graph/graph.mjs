/*
 * Knowledge graph: build and refresh the index, link facts into a graph, answer queries.
 *
 * Index: <repo>/<knowledge_graph.index_path>/graph.json (default .ai/graph-cache), with a
 * self-ignoring .gitignore beside it. It stores per-file FACTS (see extract.mjs), not edges;
 * edges are linked in memory on load, so changing one file only re-parses that file.
 *
 * Static analysis only: calls through dynamic dispatch, string-built table names, other
 * repositories and runtime configuration are not seen.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadRepoConfig } from "../../hooks/lib/config.mjs";
import { extractFile, routeOf, TEST_FILE } from "./extract.mjs";

export const SCHEMA_VERSION = 4; // 4: block-scoped dynamic imports · 3: dynamic import names · 2: exact DB verbs
const PLATFORM_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TOOL_VERSION = (() => {
  try { return fs.readFileSync(path.join(PLATFORM_ROOT, "VERSION"), "utf8").trim(); } catch { return "unknown"; }
})();
const CODE_FILE = /\.(ts|tsx|js|jsx|mjs|cjs)$/i;
const SKIP_FILE = /(^|\/)(node_modules|\.next|dist|build|coverage[^/]*|\.ai)\/|\.d\.ts$|\.min\.js$/i;
const MIGRATION_SQL = /(^|\/)supabase\/migrations\/[^/]+\.sql$/i;
const STALE_SQL = /(^|\/)[^/]*(archive|backup|deprecated|legacy)[^/]*\//i;

const toPosix = (p) => p.split(path.sep).join("/");
const sha = (text) => crypto.createHash("sha1").update(text).digest("hex").slice(0, 16);

export class GraphError extends Error {}

// ------------------------------------------------------------------ setup ---

export function openRepo(cwd, { requireEnabled = true } = {}) {
  const loaded = loadRepoConfig(cwd);
  if (!loaded) throw new GraphError("no .ai/config.yaml found here or above (is this a platform repo?)");
  const kg = loaded.config.knowledge_graph || {};
  if (requireEnabled && kg.enabled !== true) {
    throw new GraphError("knowledge_graph.enabled is not true in .ai/config.yaml (turn it on to build the graph)");
  }
  const dir = path.join(loaded.root, kg.index_path || ".ai/graph-cache");
  return { root: loaded.root, config: loaded.config, indexDir: dir, indexFile: path.join(dir, "graph.json") };
}

function loadTypeScript(root) {
  try {
    return createRequire(path.join(root, "package.json"))("typescript");
  } catch {
    throw new GraphError("the repo has no `typescript` package in node_modules; install dependencies first");
  }
}

function git(root, args) {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
}

/** Tracked + untracked-but-not-ignored files (falls back to a directory walk outside git). */
export function listFiles(root) {
  const out = git(root, ["ls-files", "-co", "--exclude-standard"]);
  let files;
  if (out !== null) files = out.split("\n").filter(Boolean);
  else {
    files = [];
    const walk = (d) => {
      for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
        const rel = d ? `${d}/${e.name}` : e.name;
        if (e.isDirectory()) { if (!SKIP_FILE.test(rel + "/")) walk(rel); } else files.push(rel);
      }
    };
    walk("");
  }
  return {
    code: files.filter((f) => CODE_FILE.test(f) && !SKIP_FILE.test(f) && fs.existsSync(path.join(root, f))),
    sql: files.filter((f) => MIGRATION_SQL.test(f) && !STALE_SQL.test(f) && fs.existsSync(path.join(root, f))),
  };
}

// --------------------------------------------------------- module resolution ---

function makeResolver(ts, root) {
  const configs = new Map(); // dir -> { options } | null
  const cache = ts.createModuleResolutionCache(root, (x) => x);
  const host = { fileExists: ts.sys.fileExists, readFile: ts.sys.readFile, directoryExists: ts.sys.directoryExists, realpath: ts.sys.realpath, getCurrentDirectory: () => root };
  const optionsFor = (absFile) => {
    let dir = path.dirname(absFile);
    const chain = [];
    while (true) {
      if (configs.has(dir)) { const v = configs.get(dir); for (const c of chain) configs.set(c, v); return v; }
      chain.push(dir);
      for (const name of ["tsconfig.json", "jsconfig.json"]) {
        const p = path.join(dir, name);
        if (fs.existsSync(p)) {
          const read = ts.readConfigFile(p, ts.sys.readFile);
          const parsed = ts.parseJsonConfigFileContent(read.config || {}, ts.sys, dir);
          const v = { ...parsed.options, allowJs: true };
          for (const c of chain) configs.set(c, v);
          return v;
        }
      }
      if (dir === root || path.dirname(dir) === dir) break;
      dir = path.dirname(dir);
    }
    const v = { allowJs: true, moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext };
    for (const c of chain) configs.set(c, v);
    return v;
  };
  return (spec, fromRel) => {
    const abs = path.join(root, fromRel);
    const r = ts.resolveModuleName(spec, abs, optionsFor(abs), host, cache).resolvedModule;
    if (!r || r.isExternalLibraryImport) return null;
    const rel = toPosix(path.relative(root, r.resolvedFileName));
    if (rel.startsWith("..") || /\.d\.ts$/.test(rel) || rel.includes("node_modules/")) return null;
    return rel;
  };
}

// ---------------------------------------------------------------- indexing ---

function readIndex(indexFile) {
  try {
    const idx = JSON.parse(fs.readFileSync(indexFile, "utf8"));
    return idx.meta?.schema_version === SCHEMA_VERSION ? idx : null;
  } catch {
    return null;
  }
}

function writeIndex(indexDir, indexFile, idx) {
  fs.mkdirSync(indexDir, { recursive: true });
  const gi = path.join(indexDir, ".gitignore");
  if (!fs.existsSync(gi)) fs.writeFileSync(gi, "# Derived data from mi-graph; never commit.\n*\n");
  const tmp = `${indexFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(idx));
  fs.renameSync(tmp, indexFile);
}

function parseSqlTables(text) {
  const tables = [];
  const re = /create\s+table\s+(?:if\s+not\s+exists\s+)?((?:"?\w+"?\.)?"?\w+"?)/gi;
  let m;
  while ((m = re.exec(text))) {
    const full = m[1].replace(/"/g, "");
    const [schema, name] = full.includes(".") ? full.split(".") : ["public", full];
    tables.push({ schema, name });
  }
  return tables;
}

/**
 * Build or refresh the index. Only files whose size/mtime and then content hash
 * changed are re-parsed. Returns { idx, stats }.
 */
export function refresh(repo, { full = false } = {}) {
  const { root, indexDir, indexFile } = repo;
  const old = full ? null : readIndex(indexFile);
  const { code, sql } = listFiles(root);
  const prev = old?.files || {};
  const files = {};
  const stats = { total: code.length, parsed: 0, reused: 0, removed: 0, ms: 0 };
  const t0 = Date.now();
  let ts = null;
  let structureChanged = !old;

  for (const rel of code) {
    const abs = path.join(root, rel);
    const st = fs.statSync(abs);
    const p = prev[rel];
    if (p && p.size === st.size && p.mtime === st.mtimeMs) { files[rel] = p; stats.reused++; continue; }
    const text = fs.readFileSync(abs, "utf8");
    const hash = sha(text);
    if (p && p.hash === hash) { files[rel] = { ...p, size: st.size, mtime: st.mtimeMs }; stats.reused++; continue; }
    ts ??= loadTypeScript(root);
    let facts;
    try { facts = extractFile(ts, rel, text); } catch (e) { facts = { error: String(e.message || e), imports: [], reexports: [], aliases: [], defs: [], refs: [], db: [] }; }
    files[rel] = { size: st.size, mtime: st.mtimeMs, hash, facts };
    if (!p) structureChanged = true;
    stats.parsed++;
  }
  for (const rel of Object.keys(prev)) if (!files[rel]) { stats.removed++; structureChanged = true; }

  // Resolve import specifiers: all files when files were added/removed, else only re-parsed ones.
  if (stats.parsed || structureChanged) {
    ts ??= loadTypeScript(root);
    const resolve = makeResolver(ts, root);
    for (const [rel, f] of Object.entries(files)) {
      if (!structureChanged && f.resolved) continue;
      f.resolved = {};
      for (const i of [...f.facts.imports, ...f.facts.reexports]) {
        if (!(i.spec in f.resolved)) f.resolved[i.spec] = resolve(i.spec, rel);
      }
    }
  }

  const tables = [];
  for (const rel of sql) {
    for (const t of parseSqlTables(fs.readFileSync(path.join(root, rel), "utf8"))) tables.push({ ...t, file: rel });
  }

  const commit = (git(root, ["rev-parse", "HEAD"]) || "").trim() || null;
  const changed = !old || stats.parsed || stats.removed || JSON.stringify(old.tables) !== JSON.stringify(tables) || old.meta.commit !== commit;
  const idx = {
    meta: { schema_version: SCHEMA_VERSION, tool_version: TOOL_VERSION, commit, built_at: changed ? new Date().toISOString() : old.meta.built_at, files: code.length },
    files,
    tables,
  };
  stats.ms = Date.now() - t0;
  if (changed) writeIndex(indexDir, indexFile, idx);
  return { idx, stats };
}

/** Freshness without TypeScript: what changed since the index was written. */
export function status(repo) {
  const idx = readIndex(repo.indexFile);
  if (!idx) return { exists: false };
  const { code } = listFiles(repo.root);
  let changed = 0;
  for (const rel of code) {
    const p = idx.files[rel];
    if (!p) { changed++; continue; }
    const st = fs.statSync(path.join(repo.root, rel));
    if (p.size !== st.size || p.mtime !== st.mtimeMs) changed++;
  }
  const removed = Object.keys(idx.files).filter((f) => !code.includes(f)).length;
  const head = (git(repo.root, ["rev-parse", "HEAD"]) || "").trim() || null;
  return { exists: true, meta: idx.meta, head, changedFiles: changed, removedFiles: removed, fresh: changed === 0 && removed === 0 };
}

// ------------------------------------------------------------------ linking ---

export function link(idx) {
  const files = idx.files;
  const fnId = (file, name) => `${file}#${name}`;
  const defsByFile = new Map();
  for (const [rel, f] of Object.entries(files)) defsByFile.set(rel, new Map(f.facts.defs.map((d) => [d.name, d])));

  const resolveExport = (file, name, depth = 0) => {
    if (depth > 8 || !files[file]) return null;
    const defs = defsByFile.get(file);
    const f = files[file];
    if (name === "default") {
      const d = f.facts.defs.find((x) => x.isDefault);
      if (d) return fnId(file, d.name);
    }
    const alias = f.facts.aliases.find((a) => a.exported === name);
    if (alias && defs.has(alias.local)) return fnId(file, alias.local);
    if (alias) {
      const imp = f.facts.imports.flatMap((i) => i.names.map((n) => ({ ...n, spec: i.spec }))).find((n) => n.local === alias.local);
      if (imp && f.resolved?.[imp.spec]) return resolveExport(f.resolved[imp.spec], imp.imported, depth + 1);
    }
    if (name !== "default" && defs.has(name)) return fnId(file, name);
    for (const r of f.facts.reexports) {
      const target = f.resolved?.[r.spec];
      if (!target) continue;
      if (r.names === "*") { const hit = resolveExport(target, name, depth + 1); if (hit) return hit; }
      else { const n = r.names.find((x) => x.exported === name); if (n) return resolveExport(target, n.imported, depth + 1); }
    }
    return null;
  };

  const g = {
    files: new Map(), fns: new Map(), routes: new Map(), tables: new Map(),
    imports: new Map(), importedBy: new Map(), calls: [], callersOf: new Map(), calleesOf: new Map(),
    db: [], dbByTable: new Map(),
  };
  const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };

  for (const [rel, f] of Object.entries(files)) {
    const route = routeOf(rel);
    g.files.set(rel, { path: rel, test: TEST_FILE.test(rel), route: route?.path || null, error: f.facts.error || null });
    if (route) g.routes.set(`${route.kind}:${route.path}`, { ...route, file: rel, methods: f.facts.defs.filter((d) => d.exported && /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(d.name)).map((d) => d.name) });
    for (const d of f.facts.defs) g.fns.set(fnId(rel, d.name), { id: fnId(rel, d.name), file: rel, ...d });
    const targets = new Set();
    for (const i of [...f.facts.imports, ...f.facts.reexports]) {
      const t = f.resolved?.[i.spec];
      if (t && t !== rel) targets.add(t);
    }
    for (const t of targets) { push(g.imports, rel, t); push(g.importedBy, t, rel); }
  }

  for (const [rel, f] of Object.entries(files)) {
    const importMap = new Map();
    for (const i of f.facts.imports) for (const n of i.names) importMap.set(n.local, { target: f.resolved?.[i.spec], imported: n.imported });
    const defs = defsByFile.get(rel);
    for (const r of f.facts.refs) {
      let to = null;
      if (defs.has(r.local) && !importMap.has(r.local)) to = fnId(rel, r.local);
      else {
        const imp = importMap.get(r.local);
        if (!imp?.target) continue;
        to = imp.imported === "*" ? (r.member ? resolveExport(imp.target, r.member) : null)
          : imp.imported === "default" && r.member ? resolveExport(imp.target, "default")
          : resolveExport(imp.target, imp.imported);
      }
      if (!to || !g.fns.has(to)) continue;
      const from = fnId(rel, r.owner);
      const e = { from, fromFile: rel, owner: r.owner, to, kind: r.kind, line: r.line };
      g.calls.push(e);
      push(g.callersOf, to, e);
      push(g.calleesOf, from, e);
    }
    for (const d of f.facts.db) {
      const key = `${d.kind}:${d.name}`;
      const e = { ...d, file: rel, from: fnId(rel, d.owner), key };
      g.db.push(e);
      push(g.dbByTable, key, e);
    }
  }
  for (const t of idx.tables || []) {
    const key = `table:${t.name}`;
    if (!g.tables.has(key)) g.tables.set(key, { name: t.name, schemas: new Set(), files: [] });
    g.tables.get(key).schemas.add(t.schema);
    g.tables.get(key).files.push(t.file);
  }
  return g;
}

// ------------------------------------------------------------------ queries ---

/** Resolve a user's symbol reference: "file#name", "file:name", "name", or "Class.method". */
export function findSymbols(g, ref) {
  const r = ref.replace(/\\/g, "/").replace(/:(?=[^/]*$)/, "#");
  if (g.fns.has(r)) return [g.fns.get(r)];
  if (r.includes("#")) {
    const [f, n] = r.split("#");
    return [...g.fns.values()].filter((x) => x.name === n && (x.file === f || x.file.endsWith("/" + f) || x.file.replace(/\.[^.]+$/, "").endsWith(f)));
  }
  const all = [...g.fns.values()].filter((x) => x.name === r || x.name.endsWith("." + r));
  return all.sort((a, b) => Number(b.exported) - Number(a.exported));
}

/** Reverse-import closure from `start` files, with distance. */
export function importersClosure(g, start, maxDepth = 4) {
  const dist = new Map(start.map((s) => [s, 0]));
  let frontier = [...start];
  for (let d = 1; d <= maxDepth && frontier.length; d++) {
    const next = [];
    for (const f of frontier) for (const imp of g.importedBy.get(f) || []) if (!dist.has(imp)) { dist.set(imp, d); next.push(imp); }
    frontier = next;
  }
  return dist;
}

export function testsFor(g, file, maxDepth = 2) {
  const dist = importersClosure(g, [file], maxDepth);
  return [...dist].filter(([f, d]) => d > 0 && g.files.get(f)?.test).map(([f, d]) => ({ file: f, depth: d })).sort((a, b) => a.depth - b.depth || a.file.localeCompare(b.file));
}

export function impact(g, inputFiles, { maxDepth = 4 } = {}) {
  const files = inputFiles.map((f) => toPosix(f).replace(/^\.\//, "")).filter((f) => g.files.has(f));
  const unknown = inputFiles.filter((f) => !g.files.has(toPosix(f).replace(/^\.\//, "")));
  const inSet = new Set(files);
  const fns = [...g.fns.values()].filter((x) => inSet.has(x.file));
  const externalCallers = new Map();
  for (const fn of fns) {
    for (const e of g.callersOf.get(fn.id) || []) {
      if (inSet.has(e.fromFile)) continue;
      if (!externalCallers.has(fn.id)) externalCallers.set(fn.id, []);
      externalCallers.get(fn.id).push(e);
    }
  }
  const closure = importersClosure(g, files, maxDepth);
  const routes = [...g.routes.values()].filter((r) => closure.has(r.file)).map((r) => ({ ...r, depth: closure.get(r.file) })).sort((a, b) => a.depth - b.depth || a.path.localeCompare(b.path));
  const tests = [...closure].filter(([f, d]) => g.files.get(f)?.test && d <= 2).map(([f, d]) => ({ file: f, depth: d })).sort((a, b) => a.depth - b.depth || a.file.localeCompare(b.file));
  const db = g.db.filter((d) => inSet.has(d.file));
  const dbSummary = new Map();
  for (const d of db) {
    const k = `${d.kind}:${d.schema ? d.schema + "." : ""}${d.name}`;
    const s = dbSummary.get(k) || { kind: d.kind, name: d.name, schema: d.schema || null, ops: new Set() };
    s.ops.add(d.op);
    dbSummary.set(k, s);
  }
  return {
    files, unknown,
    functions: fns.map((f) => ({ name: f.name, exported: f.exported, line: f.line })),
    externalCallers: [...externalCallers].map(([id, es]) => ({ fn: id, callers: es.length, files: [...new Set(es.map((e) => e.fromFile))] })).sort((a, b) => b.callers - a.callers),
    importers: { direct: [...closure].filter(([, d]) => d === 1).length, total: closure.size - files.length },
    routes, tests,
    db: [...dbSummary.values()].map((s) => ({ ...s, ops: [...s.ops].sort() })),
  };
}
