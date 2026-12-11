// Shared helpers for marketink hooks. Hooks must never crash a session: on any
// unexpected error they log to stderr and exit 0 (allow), because CI and
// branch protection are the real enforcement, not these guardrails.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function readInput() {
  try {
    // Strip a UTF-8 BOM: Windows PowerShell 5.1 adds one when piping text.
    const raw = fs.readFileSync(0, "utf8").replace(/^﻿/, "");
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function emit(obj) {
  process.stdout.write(JSON.stringify(obj));
}

/** PreToolUse decision: "deny" (reason shown to Claude) or "ask" (reason shown to the user). */
export function preToolDecision(decision, reason) {
  emit({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: decision,
      permissionDecisionReason: reason,
    },
  });
}

/** Run a hook body; never let an exception break the developer's session. */
export function safely(fn) {
  try {
    fn();
  } catch (e) {
    process.stderr.write(`marketink hook error (ignored): ${e && e.message}\n`);
  }
  process.exitCode = 0;
}

/** Per-session state, kept outside the repo. */
const STATE_DIR = path.join(os.tmpdir(), "marketink-hooks");

function statePath(sessionId) {
  const safe = String(sessionId || "no-session").replace(/[^\w-]/g, "_");
  return path.join(STATE_DIR, `${safe}.json`);
}

export function readState(sessionId) {
  try {
    return JSON.parse(fs.readFileSync(statePath(sessionId), "utf8"));
  } catch {
    return { dirty: false, attempts: 0 };
  }
}

export function writeState(sessionId, state) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(statePath(sessionId), JSON.stringify(state));
}
