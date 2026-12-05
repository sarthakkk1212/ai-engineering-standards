#!/usr/bin/env node
/*
 * Run the MarketInk Quality Gate on the current repo and print where the report is.
 * Reports go to the OS temp folder, never into the repo.
 *
 *   run-quality-gate.mjs                 free deterministic checks (--no-ai)
 *   run-quality-gate.mjs --ai            also the AI review (uses Claude credits)
 *   run-quality-gate.mjs -- <qg flags>   pass extra flags, e.g. -- --base origin/dev
 *
 * Finds the tool via MARKETINK_QUALITY_GATE (the quality-gate folder), else a
 * sibling checkout at ../Quality_Gate/quality-gate or ../quality-gate.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { findRepoRoot } from "../../../hooks/lib/config.mjs";

export function locateQualityGate(repoRoot, env = process.env) {
  const candidates = [
    env.MARKETINK_QUALITY_GATE,
    path.join(repoRoot, "..", "Quality_Gate", "quality-gate"),
    path.join(repoRoot, "..", "quality-gate"),
    path.join(repoRoot, "..", "..", "Quality_Gate", "quality-gate"),
  ].filter(Boolean);
  return candidates.find((d) => fs.existsSync(path.join(d, "scan.js"))) || null;
}

const args = process.argv.slice(2);
const sep = args.indexOf("--");
const extra = sep === -1 ? [] : args.slice(sep + 1);
const ai = args.includes("--ai");

const root = findRepoRoot(process.cwd()) || process.cwd();
const qg = locateQualityGate(root);
if (!qg) {
  console.error(
    "Quality Gate not found. Set MARKETINK_QUALITY_GATE to the quality-gate folder " +
      "(the one containing scan.js), e.g. E:\\MarketInk\\Quality_Gate\\quality-gate.",
  );
  process.exit(2);
}

const out = path.join(os.tmpdir(), "marketink-quality-gate", path.basename(root));
fs.mkdirSync(out, { recursive: true });
const qgArgs = [path.join(qg, "scan.js"), "--path", root, "--out", out, ...(ai ? [] : ["--no-ai"]), ...extra];
console.log(`Running: node ${qgArgs.join(" ")}\n`);
const r = spawnSync(process.execPath, qgArgs, { stdio: "inherit" });
console.log(`\nFull report: ${path.join(out, "latest.md")}`);
process.exit(r.status ?? 1);
