#!/usr/bin/env node
/*
 * mi-decisions: find, check and record decision records (ADRs).
 * Reads the repo's ADR folders (.ai/config.yaml → decisions.paths) and the
 * org-wide decisions in ai-engineering-standards/decisions/org.
 *
 *   search "<question or keywords>" [--limit 3] [--status accepted] [--scope repo|org|all] [--json]
 *   show <id|file-stem>                 full text of one ADR
 *   list [--status accepted] [--json]   one line per ADR
 *   for-path <file...> [--json]         ADRs that govern these files (applies_to globs, or the ADR names the path)
 *   validate [--strict] [--json]        ids, statuses, Decision sections, supersede links; exit 1 on errors
 *   new --title "<title>" [--category architecture] [--scope repository|organization]
 *   supersede <old> --by <new>          mark old as superseded by new (both files updated)
 *   migrate [--write] [<id>...]         legacy headers → frontmatter (preview unless --write)
 *
 * Exit codes: 0 ok · 1 validation errors / nothing found for show · 2 bad input.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadDecisions, findAdr, search, brief, forPaths, validate, createAdr, supersede, migrateText, CATEGORIES,
} from "./lib.mjs";

const rel = (p, root) => path.relative(root || process.cwd(), p).split(path.sep).join("/");

function opt(args, name, fallback = null) {
  const i = args.indexOf(name);
  return i === -1 ? fallback : args[i + 1];
}
function positionals(args, valueFlags) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    if (valueFlags.includes(args[i])) i++;
    else if (!args[i].startsWith("--")) out.push(args[i]);
  }
  return out;
}

function line(a, root) {
  const status = a.status ?? "?";
  const sup = a.supersededBy.length ? ` → superseded by ${a.supersededBy.join(", ")}` : "";
  const note = a.statusNote && !sup ? ` (${a.statusNote.slice(0, 80)})` : "";
  return `${a.key} [${status}${a.sourceScope === "organization" ? ", org" : ""}] ${a.title}${sup}${note} — ${rel(a.path, root)}`;
}

export function main(argv, cwd = process.cwd()) {
  const [cmd, ...args] = argv;
  const json = args.includes("--json");
  const print = (x) => console.log(typeof x === "string" ? x : JSON.stringify(x, null, 2));
  const scope = opt(args, "--scope", "all");
  const { repoRoot, sources, adrs } = loadDecisions(cwd, { scope: scope === "repository" ? "repo" : scope === "organization" ? "org" : scope });
  const pub = (a) => ({
    key: a.key, id: a.id, title: a.title, status: a.status, status_note: a.statusNote, date: a.date,
    scope: a.sourceScope, superseded_by: a.supersededBy, path: rel(a.path, repoRoot), decision_brief: brief(a),
  });

  switch (cmd) {
    case "search": {
      const query = positionals(args, ["--limit", "--status", "--scope"]).join(" ");
      if (!query) { console.error('usage: mi-decisions search "<question>"'); return 2; }
      const hits = search(adrs, query, { limit: Number(opt(args, "--limit", 3)), status: opt(args, "--status") });
      if (json) { print(hits.map((h) => ({ score: h.score, ...pub(h.adr) }))); return 0; }
      if (!hits.length) { print(`No decisions match "${query}" (searched ${adrs.length} ADRs). Nothing is decided on this yet.`); return 0; }
      print(hits.map((h) => `${line(h.adr, repoRoot)}\n    ${brief(h.adr)}`).join("\n\n"));
      print(`\nRead one in full: mi-decisions show <id>`);
      return 0;
    }
    case "show": {
      const ref = positionals(args, ["--scope"])[0];
      const found = ref ? findAdr(adrs, ref) : [];
      if (!found.length) { console.error(`No ADR "${ref ?? ""}".`); return 1; }
      for (const a of found) print(`${line(a, repoRoot)}\n\n${fs.readFileSync(a.path, "utf8")}`);
      return 0;
    }
    case "list": {
      const status = opt(args, "--status");
      const list = adrs.filter((a) => !status || a.status === status);
      print(json ? list.map(pub) : list.map((a) => line(a, repoRoot)).join("\n") || "No ADRs found.");
      return 0;
    }
    case "for-path": {
      const files = positionals(args, ["--scope"]);
      if (!files.length) { console.error("usage: mi-decisions for-path <file...>"); return 2; }
      const hits = forPaths(adrs, files, repoRoot || cwd);
      if (json) { print(hits.map((h) => ({ ...pub(h.adr), reasons: h.reasons }))); return 0; }
      print(hits.length ? hits.map((h) => `${line(h.adr, repoRoot)}\n    why: ${h.reasons.join("; ")}`).join("\n") : "No ADR names these files.");
      return 0;
    }
    case "validate": {
      const r = validate(adrs, { strict: args.includes("--strict") });
      if (json) print({ ok: r.errors.length === 0, adrs: adrs.length, sources: sources.map((s) => rel(s.dir, repoRoot)), ...r });
      else {
        print(`mi-decisions: ${adrs.length} ADR(s) from ${sources.map((s) => rel(s.dir, repoRoot)).join(", ") || "no sources"}`);
        for (const e of r.errors) print(`  ✖ ${e}`);
        for (const w of r.warnings) print(`  ⚠ ${w}`);
        for (const i of r.info) print(`  ℹ ${i}`);
        print(`${r.errors.length ? "INVALID" : "VALID"} (${r.errors.length} errors, ${r.warnings.length} warnings)`);
      }
      return r.errors.length ? 1 : 0;
    }
    case "new": {
      const title = opt(args, "--title");
      const category = opt(args, "--category", "architecture");
      const sc = opt(args, "--scope", "repository");
      if (!title) { console.error(`usage: mi-decisions new --title "<title>" [--category ${CATEGORIES.join("|")}] [--scope repository|organization]`); return 2; }
      try {
        const file = createAdr(cwd, { title, category, scope: sc });
        print(`Created ${rel(file, repoRoot)} (status: proposed). Fill in Context, Decision and Rationale.`);
        return 0;
      } catch (e) { console.error(`mi-decisions new: ${e.message}`); return 2; }
    }
    case "supersede": {
      const oldRef = positionals(args, ["--by", "--scope"])[0];
      const newRef = opt(args, "--by");
      const [o] = oldRef ? findAdr(adrs, oldRef) : [];
      const [n] = newRef ? findAdr(adrs, newRef) : [];
      if (!o || !n) { console.error("usage: mi-decisions supersede <old> --by <new> (both must exist; use the file stem for duplicated ids)"); return 2; }
      if (findAdr(adrs, oldRef).length > 1 || findAdr(adrs, newRef).length > 1) { console.error("Ambiguous id: use the file name (without .md) instead."); return 2; }
      const changed = supersede(o, n);
      print(`Updated: ${changed.map((f) => rel(f, repoRoot)).join(", ")}`);
      return 0;
    }
    case "migrate": {
      const refs = positionals(args, ["--scope"]);
      const write = args.includes("--write");
      const targets = (refs.length ? refs.flatMap((r) => findAdr(adrs, r)) : adrs).filter((a) => a.format === "legacy" && a.sourceScope === "repository");
      if (!targets.length) { print("Nothing to migrate: no legacy ADRs."); return 0; }
      for (const a of targets) {
        const next = migrateText(fs.readFileSync(a.path, "utf8"));
        if (write) fs.writeFileSync(a.path, next);
      }
      if (write) print(`Migrated ${targets.length} ADR(s). Set each "category" (marked TODO), then run validate.`);
      else {
        const sample = targets[0];
        print(`Preview (${targets.length} legacy ADR(s); showing ${sample.key}). Nothing written; add --write to apply.\n`);
        print(migrateText(fs.readFileSync(sample.path, "utf8")).split(/\r?\n/).slice(0, 22).join("\n") + "\n…");
      }
      return 0;
    }
    default:
      console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").match(/\/\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, ""));
      return cmd ? 2 : 0;
  }
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1]);
if (invokedDirectly) process.exitCode = main(process.argv.slice(2));
