// Golden-fixture tests for mi-graph: a small repo whose exact graph we know.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { openRepo, refresh, status, link, findSymbols, impact, testsFor } from "../tools/mi-graph/graph.mjs";
import { routeOf } from "../tools/mi-graph/extract.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(ROOT, "tools", "mi-graph", "cli.mjs");

const FILES = {
  ".ai/config.yaml": "knowledge_graph:\n  enabled: true\n  index_path: .ai/graph-cache\ndecisions:\n  organization_scope: false\n  paths: [docs/decisions]\n",
  "package.json": '{ "name": "fixture", "private": true }',
  "tsconfig.json": JSON.stringify({ compilerOptions: { jsx: "preserve", module: "esnext", moduleResolution: "bundler", baseUrl: ".", paths: { "@/*": ["./*"] } } }),
  "lib/db.ts": "export const supabase: any = {};\n",
  "lib/types.ts": "export interface User { id: number; name: string }\n",
  "lib/users.ts": [
    'import { supabase } from "./db";',
    'import type { User } from "./types";',
    "export function findUser(id: number): User {",
    '  supabase.from("users").select("id").eq("id", id);',
    "  return { id, name: internal() };",
    "}",
    "export async function deleteUser(id: number) {",
    '  await supabase.schema("crm").from("users").delete().eq("id", id);',
    '  await supabase.rpc("log_delete", { id });',
    "}",
    "export const helper = () => 1;",
    'function internal() { return String(helper()); }',
  ].join("\n"),
  "lib/index.ts": 'export * from "./users";\nexport { helper as h } from "./users";\n',
  "ui/Banner.tsx": [
    'import { findUser, h } from "@/lib";',
    "export function Banner() { h(); return <b>{findUser(1).name}</b>; }",
  ].join("\n"),
  "ui/Page.tsx": [
    'import { Banner } from "./Banner";',
    'import * as L from "../lib/users";',
    "export default function Page() { L.deleteUser(1); return <Banner />; }",
  ].join("\n"),
  "app/api/users/route.ts": [
    'import { findUser } from "@/lib/users";',
    "function wrap<T>(f: T) { return f; }",
    "export const GET = wrap(async () => findUser(2));",
  ].join("\n"),
  "app/(dash)/users/page.tsx": 'import Page from "@/ui/Page";\nexport default Page;\n',
  "lib/users.test.ts": 'import { findUser } from "./users";\nfindUser(3);\n',
  "supabase/migrations/001_init.sql": "create table if not exists crm.users (id int);\ncreate table public.audit (id int);\n",
  "supabase/migrations_archive/000_old.sql": "create table public.ancient (id int);\n",
  "docs/decisions/ADR-0001-users.md": "---\nid: ADR-0001\ntitle: Users live in crm\ncategory: architecture\nscope: repository\nstatus: accepted\ndate: 2026-01-01\napplies_to: [\"lib/users.ts\"]\n---\n# ADR-0001: Users live in crm\n\n## Decision\nx\n",
};

function fixture(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mi-graph-"));
  for (const [rel, text] of Object.entries({ ...FILES, ...extra })) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  fs.mkdirSync(path.join(dir, "node_modules"));
  fs.symlinkSync(path.join(ROOT, "node_modules", "typescript"), path.join(dir, "node_modules", "typescript"), "junction");
  return dir;
}
const callerFiles = (g, ref) => [...new Set((g.callersOf.get(findSymbols(g, ref)[0].id) || []).map((e) => e.fromFile))].sort();

test("routeOf: API routes, pages, route groups, and look-alikes", () => {
  assert.deepEqual(routeOf("app/api/users/route.ts"), { path: "/api/users", kind: "api" });
  assert.deepEqual(routeOf("app/(dash)/users/page.tsx"), { path: "/users", kind: "page" });
  assert.deepEqual(routeOf("src/app/page.tsx"), { path: "/", kind: "page" });
  assert.equal(routeOf("app/api/foo/myroute.ts"), null);
});

test("golden graph: calls through barrels, aliases, namespaces, JSX and @/ paths", () => {
  const dir = fixture();
  const repo = openRepo(dir);
  const { idx, stats } = refresh(repo);
  assert.equal(stats.parsed, 9);
  const g = link(idx);

  assert.deepEqual(callerFiles(g, "lib/users.ts#findUser"), ["app/api/users/route.ts", "lib/users.test.ts", "ui/Banner.tsx"]);
  assert.deepEqual(callerFiles(g, "lib/users.ts#helper"), ["lib/users.ts", "ui/Banner.tsx"], "aliased re-export h → helper");
  assert.deepEqual(callerFiles(g, "deleteUser"), ["ui/Page.tsx"], "namespace import L.deleteUser");
  const jsx = g.callersOf.get("ui/Banner.tsx#Banner");
  assert.equal(jsx[0].kind, "jsx");
  assert.equal(jsx[0].owner, "Page");
  assert.equal(g.callersOf.get("lib/users.ts#findUser").find((e) => e.fromFile === "app/api/users/route.ts").owner, "GET", "calls inside wrapper attributed to GET");

  assert.ok(!(g.imports.get("lib/users.ts") || []).includes("lib/types.ts"), "type-only import is not an edge");
  assert.deepEqual(g.importedBy.get("lib/users.ts").sort(), ["app/api/users/route.ts", "lib/index.ts", "lib/users.test.ts", "ui/Page.tsx"]);

  const routes = [...g.routes.values()].map((r) => `${r.kind} ${r.path} ${r.methods.join(",")}`).sort();
  assert.deepEqual(routes, ["api /api/users GET", "page /users "]);

  assert.deepEqual(g.db.map((d) => `${d.kind}:${d.schema || ""}.${d.name}:${d.op}:${d.owner}`).sort(), [
    "rpc:.log_delete:call:deleteUser", "table:.users:select:findUser", "table:crm.users:delete:deleteUser",
  ]);
  assert.deepEqual([...g.tables.keys()].sort(), ["table:audit", "table:users"], "archived migrations ignored");
});

test("impact: routes, tests, tables and callers for a changed file", () => {
  const g = link(refresh(openRepo(fixture())).idx);
  const r = impact(g, ["lib/users.ts"]);
  assert.deepEqual(r.routes.map((x) => `${x.path}@${x.depth}`), ["/api/users@1", "/users@2"]);
  assert.deepEqual(r.tests.map((t) => t.file), ["lib/users.test.ts"]);
  assert.deepEqual(r.db.map((d) => `${d.name}:${d.ops.join("/")}`).sort(), ["log_delete:call", "users:delete", "users:select"]);
  assert.ok(r.externalCallers.find((c) => c.fn === "lib/users.ts#findUser").callers >= 3);
  assert.deepEqual(testsFor(g, "lib/users.ts"), [{ file: "lib/users.test.ts", depth: 1 }]);
});

test("incremental refresh re-parses only what changed; status reports staleness", () => {
  const dir = fixture();
  const repo = openRepo(dir);
  refresh(repo);
  assert.equal(status(repo).fresh, true);
  assert.equal(refresh(repo).stats.parsed, 0);

  fs.appendFileSync(path.join(dir, "ui/Banner.tsx"), "\nexport const extra = 1;\n");
  const s = status(repo);
  assert.equal(s.fresh, false);
  assert.equal(s.changedFiles, 1);
  assert.equal(refresh(repo).stats.parsed, 1);

  fs.writeFileSync(path.join(dir, "ui/New.tsx"), 'import { deleteUser } from "@/lib";\nexport const go = () => deleteUser(2);\n');
  const { idx, stats } = refresh(repo);
  assert.equal(stats.parsed, 1);
  assert.deepEqual(callerFiles(link(idx), "deleteUser"), ["ui/New.tsx", "ui/Page.tsx"], "new file is resolved and linked");
  assert.match(fs.readFileSync(path.join(dir, ".ai/graph-cache/.gitignore"), "utf8"), /^\*$/m, "cache ignores itself");
});

test("disabled graph is refused with a clear message", () => {
  const dir = fixture();
  fs.writeFileSync(path.join(dir, ".ai/config.yaml"), "knowledge_graph:\n  enabled: false\n");
  assert.throws(() => openRepo(dir), /knowledge_graph.enabled is not true/);
});

test("CLI: index, impact (with ADR), callers, tables, routes, status", () => {
  const dir = fixture();
  const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { cwd: dir, encoding: "utf8" });
  assert.match(run("index").stdout, /Indexed 9 files/);
  const imp = run("impact", "lib/users.ts");
  assert.equal(imp.status, 0);
  assert.match(imp.stdout, /GET \/api\/users/);
  assert.match(imp.stdout, /Decisions: ADR-0001 \[accepted\]/);
  assert.match(run("callers", "findUser").stdout, /3 use\(s\) in 3 file\(s\)/);
  assert.match(run("tables", "users").stdout, /delete 1, select 1|select 1, delete 1/);
  assert.match(run("routes").stdout, /2 route\(s\)/);
  assert.match(run("status").stdout, /Fresh/);
  assert.equal(run("callers", "nope").status, 1);
  assert.equal(JSON.parse(run("impact", "lib/users.ts", "--json").stdout).decisions[0].id, "ADR-0001");
});

test("CLI impact: decisions on the routes a change reaches, not on tests or the changed file", () => {
  const adr = (id, glob) => `---\nid: ${id}\ntitle: Rule ${id}\ncategory: engineering_convention\nscope: repository\nstatus: accepted\ndate: 2026-01-01\napplies_to: ["${glob}"]\n---\n# ${id}: Rule ${id}\n\n## Decision\nx\n`;
  const dir = fixture({
    "docs/decisions/ADR-0002-api.md": adr("ADR-0002", "app/api/**"),
    "docs/decisions/ADR-0003-tests.md": adr("ADR-0003", "**/*.test.ts"),
  });
  const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { cwd: dir, encoding: "utf8" });
  const r = JSON.parse(run("impact", "lib/users.ts", "--json").stdout);
  assert.deepEqual(r.decisions.map((d) => d.id), ["ADR-0001"]);
  assert.deepEqual(r.reachedDecisions.map((d) => `${d.id} via ${d.via}`), ["ADR-0002 via app/api/users/route.ts"]);
  const text = run("impact", "lib/users.ts").stdout;
  assert.match(text, /Decisions on code it reaches: 1\n\s+ADR-0002 \[accepted\] Rule ADR-0002 {2}\(via app\/api\/users\/route\.ts\)/);

  // ui/Banner.tsx reaches only the /users page: no API rule applies.
  const ui = JSON.parse(run("impact", "ui/Banner.tsx", "--json").stdout);
  assert.deepEqual([...ui.decisions, ...ui.reachedDecisions], []);
});

test("dynamic imports: next/dynamic .then(m => m.X), destructuring, and same name in separate blocks", () => {
  const dir = fixture({
    "ui/Lazy.tsx": [
      "const dynamic: any = (f: any) => f;",
      'const LazyBanner = dynamic(() => import("./Banner").then((m) => m.Banner));',
      "export function Shell() { return <LazyBanner />; }",
    ].join("\n"),
    "lib/route.test.ts": [
      'async function one() { const { GET } = await import("@/app/api/users/route"); return GET; }',
      'async function two() { const { findUser: GET } = await import("./users"); return GET(1); }',
      'async function three() { const mod = await import("./users"); return mod.deleteUser(1); }',
    ].join("\n"),
  });
  const g = link(refresh(openRepo(dir)).idx);
  assert.ok(callerFiles(g, "ui/Banner.tsx#Banner").includes("ui/Lazy.tsx"), "next/dynamic .then(m => m.Banner)");
  const toGet = g.callersOf.get("app/api/users/route.ts#GET").filter((e) => e.fromFile === "lib/route.test.ts");
  assert.deepEqual(toGet.map((e) => e.owner), ["one"], "block 'one' GET → route GET only");
  const toFind = g.callersOf.get("lib/users.ts#findUser").filter((e) => e.fromFile === "lib/route.test.ts");
  assert.deepEqual(toFind.map((e) => e.owner), ["two"], "block 'two' GET → findUser only");
  assert.ok(callerFiles(g, "deleteUser").includes("lib/route.test.ts"), "namespace from await import()");
  assert.ok(testsFor(g, "app/api/users/route.ts").some((t) => t.file === "lib/route.test.ts"));
});
