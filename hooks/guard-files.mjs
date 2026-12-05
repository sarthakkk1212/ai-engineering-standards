#!/usr/bin/env node
// PreToolUse (Edit|Write|MultiEdit|NotebookEdit): local guardrails on files.
//  - Deny edits to real .env files (SEC-G02). Templates (.env.example etc.) are fine.
//  - Ask before editing a migration git already tracks (SUPA-02: merged
//    migrations are never edited). New migration files pass straight through.

import path from "node:path";
import { spawnSync } from "node:child_process";
import { readInput, preToolDecision, safely } from "./lib/io.mjs";

const ENV_FILE = /^\.env(\..+)?$/i;
const ENV_TEMPLATE = /\.(example|sample|template|dist)$/i;
const MIGRATION = /(^|\/)supabase\/migrations\/[^/]+\.sql$/i;

function isTrackedByGit(file, cwd) {
  const r = spawnSync("git", ["ls-files", "--error-unmatch", "--", file], { cwd, encoding: "utf8", timeout: 5000 });
  return r.status === 0;
}

export function decide(input) {
  const ti = input.tool_input || {};
  const target = ti.file_path || ti.notebook_path;
  if (!target) return null;
  const cwd = input.cwd || process.cwd();
  const abs = path.resolve(cwd, target);
  const base = path.basename(abs);
  const posix = abs.split(path.sep).join("/");

  if (ENV_FILE.test(base) && !ENV_TEMPLATE.test(base)) {
    return {
      decision: "deny",
      reason:
        `marketink guard (SEC-G02): ${base} holds live secrets and must not be edited by Claude. ` +
        "Tell the developer which variable to add or change and let them edit the file themselves. " +
        "Template files such as .env.example can be edited.",
    };
  }
  if (MIGRATION.test(posix) && isTrackedByGit(abs, path.dirname(abs))) {
    return {
      decision: "ask",
      reason:
        `marketink guard (SUPA-02): ${base} is already committed. Merged migrations must never be edited; ` +
        "create a new migration instead. Approve only if this migration exists only on your unmerged branch.",
    };
  }
  return null;
}

safely(() => {
  const d = decide(readInput());
  if (d) preToolDecision(d.decision, d.reason);
});
