#!/usr/bin/env node
/*
 * Developer tool: measure mi-graph "callers" against the TypeScript language service's
 * findReferences (the slow, exact answer) on a seeded random sample of exported symbols.
 *
 *   node --max-old-space-size=8192 tools/mi-graph/eval-accuracy.mjs <repo> [--sample 60] [--seed 7]
 *
 * Compared at FILE level, excluding the defining file. Ground truth excludes references that
 * the graph deliberately ignores: import/export declarations (no use) and type positions.
 * Heavy: builds a full program (blmg-crm: ~3.5 min, ~5 GB).
 */

import path from "node:path";
import fs from "node:fs";
import { createRequire } from "node:module";
import { openRepo, refresh, link } from "./graph.mjs";

const args = process.argv.slice(2);
const repoPath = path.resolve(args[0] || ".");
const opt = (n, d) => (args.includes(n) ? Number(args[args.indexOf(n) + 1]) : d);
const SAMPLE = opt("--sample", 60);
let seed = opt("--seed", 7);
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const repo = openRepo(repoPath);
const { idx } = refresh(repo);
const g = link(idx);
const ts = createRequire(path.join(repo.root, "package.json"))("typescript");

const cfg = ts.readConfigFile(path.join(repo.root, "tsconfig.json"), ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, repo.root);
const rootFiles = new Set(parsed.fileNames.map((f) => path.relative(repo.root, f).split(path.sep).join("/")));
const versions = new Map();
const host = {
  getScriptFileNames: () => parsed.fileNames,
  getScriptVersion: () => "1",
  getScriptSnapshot: (f) => (fs.existsSync(f) ? ts.ScriptSnapshot.fromString(fs.readFileSync(f, "utf8")) : undefined),
  getCurrentDirectory: () => repo.root,
  getCompilationSettings: () => parsed.options,
  getDefaultLibFileName: ts.getDefaultLibFilePath,
  fileExists: ts.sys.fileExists, readFile: ts.sys.readFile, readDirectory: ts.sys.readDirectory,
  directoryExists: ts.sys.directoryExists, getDirectories: ts.sys.getDirectories,
};
const ls = ts.createLanguageService(host, ts.createDocumentRegistry());
void versions;

const candidates = [...g.fns.values()].filter((f) => f.exported && !f.name.includes(".") && f.name !== "default" && rootFiles.has(f.file) && !g.files.get(f.file).test);
const sample = [];
while (sample.length < Math.min(SAMPLE, candidates.length)) {
  const c = candidates[Math.floor(rand() * candidates.length)];
  if (!sample.includes(c)) sample.push(c);
}

function nodeAt(sf, pos) {
  let found = sf;
  const visit = (n) => { if (pos >= n.getStart(sf) && pos < n.getEnd()) { found = n; ts.forEachChild(n, visit); } };
  ts.forEachChild(sf, visit);
  return found;
}
function ignoredByDesign(sf, pos) {
  for (let n = nodeAt(sf, pos); n; n = n.parent) {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isTypeNode(n) || ts.isImportEqualsDeclaration(n)) return true;
    if (ts.isExportAssignment(n)) return true;
  }
  return false;
}

const t0 = Date.now();
const program = ls.getProgram();
console.error(`program ready in ${Math.round((Date.now() - t0) / 1000)}s; evaluating ${sample.length} symbols…`);
let tp = 0, fp = 0, fn = 0;
const rows = [];
for (const s of sample) {
  const abs = path.join(repo.root, s.file);
  const sf = program.getSourceFile(abs);
  if (!sf) continue;
  const lineText = sf.text.split(/\r?\n/)[s.line - 1] || "";
  const col = lineText.search(new RegExp(`\\b${s.name.replace(/[$]/g, "\\$")}\\b`));
  if (col < 0) continue;
  const pos = sf.getPositionOfLineAndCharacter(s.line - 1, col);
  const truth = new Set();
  for (const group of ls.findReferences(abs, pos) || []) {
    for (const r of group.references) {
      const rf = path.relative(repo.root, r.fileName).split(path.sep).join("/");
      if (rf === s.file || r.isDefinition) continue;
      const rsf = program.getSourceFile(r.fileName);
      if (rsf && ignoredByDesign(rsf, r.textSpan.start)) continue;
      truth.add(rf);
    }
  }
  const graph = new Set((g.callersOf.get(s.id) || []).map((e) => e.fromFile).filter((f) => f !== s.file && rootFiles.has(f)));
  const hit = [...graph].filter((f) => truth.has(f)).length;
  tp += hit; fp += graph.size - hit; fn += truth.size - hit;
  rows.push({ symbol: s.id, truth: truth.size, graph: graph.size, missed: [...truth].filter((f) => !graph.has(f)).slice(0, 3), extra: [...graph].filter((f) => !truth.has(f)).slice(0, 3) });
}
const precision = tp / Math.max(1, tp + fp);
const recall = tp / Math.max(1, tp + fn);
const perfect = rows.filter((r) => !r.missed.length && !r.extra.length).length;
const result = {
  repo: path.basename(repo.root), symbols: rows.length, file_level: { tp, fp, fn, precision: +precision.toFixed(3), recall: +recall.toFixed(3) },
  symbols_exact: perfect, seconds: Math.round((Date.now() - t0) / 1000),
  worst: rows.filter((r) => r.missed.length || r.extra.length).sort((a, b) => b.missed.length + b.extra.length - (a.missed.length + a.extra.length)).slice(0, 10),
};
console.log(JSON.stringify(result, null, 2));
