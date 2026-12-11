#!/usr/bin/env node
// Stop: fix-until-clean. If the repo sets claude.stop_check in .ai/config.yaml
// and Claude changed files this session, run the check. On failure, block the
// stop and hand the output back to Claude to fix, at most max_attempts times.
// After that, let Claude stop and tell the developer. A timeout or a check
// that can't start never blocks, so a slow or broken check can't trap a session.
//
// Once the check gives up (or can't run), the session is marked clean: later
// turns that change nothing (questions, reading code) don't re-run the check or
// block again. The next file edit marks it dirty and the check runs afresh.

import { spawnSync } from "node:child_process";
import { readInput, emit, readState, writeState, safely } from "./lib/io.mjs";
import { loadRepoConfig } from "./lib/config.mjs";

const OUTPUT_TAIL = 3000;

export function run(input) {
  const loaded = loadRepoConfig(input.cwd || process.cwd());
  const sc = loaded?.config?.claude?.stop_check;
  if (!sc || typeof sc.command !== "string" || !sc.command.trim()) return null;

  const state = readState(input.session_id);
  if (!state.dirty) return null;

  const maxAttempts = Number.isInteger(sc.max_attempts) ? sc.max_attempts : 2;
  const timeoutMs = (Number.isInteger(sc.timeout_sec) ? sc.timeout_sec : 300) * 1000;

  const r = spawnSync(sc.command, { cwd: loaded.root, shell: true, encoding: "utf8", timeout: timeoutMs, maxBuffer: 20 * 1024 * 1024 });

  if (r.error || r.signal) {
    writeState(input.session_id, { dirty: false, attempts: 0 });
    const why = r.error?.code === "ETIMEDOUT" || r.signal ? `timed out after ${timeoutMs / 1000}s` : `could not start (${r.error?.message})`;
    return { systemMessage: `marketink stop_check \`${sc.command}\` ${why}; skipped. Run it yourself before opening a PR.` };
  }
  if (r.status === 0) {
    writeState(input.session_id, { dirty: false, attempts: 0 });
    return null;
  }

  const attempts = (state.attempts || 0) + 1;
  if (attempts > maxAttempts) {
    writeState(input.session_id, { dirty: false, attempts: 0 });
    return {
      systemMessage: `marketink stop_check \`${sc.command}\` still fails after ${maxAttempts} fix attempt(s). Review the output before opening a PR.`,
    };
  }
  writeState(input.session_id, { dirty: true, attempts });
  const out = `${r.stdout || ""}${r.stderr || ""}`.trim();
  const tail = out.length > OUTPUT_TAIL ? `…(truncated)\n${out.slice(-OUTPUT_TAIL)}` : out;
  return {
    decision: "block",
    reason:
      `marketink stop_check failed (attempt ${attempts}/${maxAttempts}): \`${sc.command}\` exited ${r.status}.\n` +
      `${tail}\n\n` +
      "Fix the failures your changes introduced, then finish. If a failure is pre-existing and unrelated to " +
      "your change, don't fix it: say so in one line and stop.",
  };
}

safely(() => {
  const out = run(readInput());
  if (out) emit(out);
});
