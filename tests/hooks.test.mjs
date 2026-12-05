// Black-box tests: each hook runs as Claude Code runs it, as a child process
// with the hook's JSON on stdin, and we assert on its stdout and exit code.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = (name) => path.join(ROOT, "hooks", `${name}.mjs`);
const VERSION = fs.readFileSync(path.join(ROOT, "VERSION"), "utf8").trim();

function runHook(name, input) {
  const r = spawnSync(process.execPath, [HOOK(name)], { input: JSON.stringify(input), encoding: "utf8" });
  return { status: r.status, out: r.stdout ? JSON.parse(r.stdout) : null, stderr: r.stderr };
}

function makeRepo({ config = `platform:\n  name: marketink-ai-engineering\n  version: "${VERSION}"\nstandards:\n  profiles: [nextjs, supabase]\ndecisions:\n  paths: [docs/decisions]\n`, git = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mi-hooks-"));
  if (config !== null) {
    fs.mkdirSync(path.join(dir, ".ai"));
    fs.writeFileSync(path.join(dir, ".ai", "config.yaml"), config);
  }
  if (git) {
    const g = (...a) => spawnSync("git", a, { cwd: dir, encoding: "utf8" });
    g("init", "-q");
    fs.mkdirSync(path.join(dir, "supabase", "migrations"), { recursive: true });
    fs.writeFileSync(path.join(dir, "supabase", "migrations", "001_init.sql"), "create table t (id int);\n");
    g("add", ".");
    g("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "init");
  }
  return dir;
}
const session = () => `test-${crypto.randomUUID()}`;
const decision = (r) => r.out?.hookSpecificOutput?.permissionDecision ?? null;

// SessionStart -----------------------------------------------------------------
test("session-start: silent outside a platform repo", () => {
  const r = runHook("session-start", { cwd: makeRepo({ config: null }) });
  assert.equal(r.status, 0);
  assert.equal(r.out, null);
});

test("session-start: short context with version, profiles and ADR path", () => {
  const r = runHook("session-start", { cwd: makeRepo() });
  const ctx = r.out.hookSpecificOutput.additionalContext;
  assert.equal(r.out.hookSpecificOutput.hookEventName, "SessionStart");
  assert.match(ctx, new RegExp(`platform ${VERSION.replace(/\./g, "\\.")}`));
  assert.match(ctx, /profiles: nextjs, supabase/);
  assert.match(ctx, /ADRs: docs\/decisions/);
  assert.doesNotMatch(ctx, /WARNING/);
  assert.ok(ctx.length < 1000, `context should stay small, was ${ctx.length} chars`);
});

test("session-start: warns when the repo pin differs from the plugin", () => {
  const r = runHook("session-start", { cwd: makeRepo({ config: 'platform:\n  version: "9.9.9"\n' }) });
  assert.match(r.out.hookSpecificOutput.additionalContext, /WARNING: this repo pins platform 9\.9\.9/);
});

test("session-start: unreadable config is reported, not fatal", () => {
  const r = runHook("session-start", { cwd: makeRepo({ config: "platform: &x 1\n" }) });
  assert.equal(r.status, 0);
  assert.match(r.out.hookSpecificOutput.additionalContext, /could not be read/);
});

// guard-files ------------------------------------------------------------------
const edit = (cwd, file) => ({ cwd, tool_name: "Edit", tool_input: { file_path: file } });

test("guard-files: denies editing .env and .env.local", () => {
  const cwd = makeRepo();
  for (const f of [".env", ".env.local", "apps/web/.env.production"]) {
    const r = runHook("guard-files", edit(cwd, path.join(cwd, f)));
    assert.equal(decision(r), "deny", f);
    assert.match(r.out.hookSpecificOutput.permissionDecisionReason, /SEC-G02/);
  }
});

test("guard-files: allows env templates and normal files", () => {
  const cwd = makeRepo();
  for (const f of [".env.example", ".env.sample", "src/env.ts", "README.md"]) {
    assert.equal(decision(runHook("guard-files", edit(cwd, path.join(cwd, f)))), null, f);
  }
});

test("guard-files: asks before editing a committed migration, allows a new one", () => {
  const cwd = makeRepo({ git: true });
  const committed = runHook("guard-files", edit(cwd, "supabase/migrations/001_init.sql"));
  assert.equal(decision(committed), "ask");
  assert.match(committed.out.hookSpecificOutput.permissionDecisionReason, /SUPA-02/);
  const fresh = runHook("guard-files", { cwd, tool_name: "Write", tool_input: { file_path: path.join(cwd, "supabase/migrations/002_new.sql") } });
  assert.equal(decision(fresh), null);
});

// guard-bash -------------------------------------------------------------------
const bash = (command) => ({ cwd: os.tmpdir(), tool_name: "Bash", tool_input: { command } });

test("guard-bash: blocks remote database changes, allows local ones", () => {
  const cases = {
    "supabase db push": "deny",
    "npx supabase db push --include-all": "deny",
    "pnpm dlx supabase db reset --linked": "deny",
    "supabase db reset --db-url postgres://x": "deny",
    "supabase migration repair --status applied 2026": "ask",
    "supabase db push --local": null,
    "supabase db push --dry-run": null,
    "supabase db reset": null,
    "pnpm supabase:reset": null,
    "git status && pnpm test": null,
  };
  for (const [cmd, want] of Object.entries(cases)) {
    assert.equal(decision(runHook("guard-bash", bash(cmd))), want, cmd);
  }
});

// mark-dirty + stop-check --------------------------------------------------------
const withStop = (command, extra = "") =>
  `platform:\n  version: "${VERSION}"\nclaude:\n  stop_check:\n    command: ${JSON.stringify(command)}\n    max_attempts: 2\n${extra}`;
const FAIL = `node -e "console.log('lint error in a.ts'); process.exit(1)"`;
const PASS = `node -e "process.exit(0)"`;

test("stop-check: no stop_check configured → never blocks", () => {
  const cwd = makeRepo();
  const sid = session();
  runHook("mark-dirty", { cwd, session_id: sid });
  assert.equal(runHook("stop-check", { cwd, session_id: sid }).out, null);
});

test("stop-check: nothing edited this session → check not run", () => {
  const cwd = makeRepo({ config: withStop(FAIL) });
  assert.equal(runHook("stop-check", { cwd, session_id: session() }).out, null);
});

test("stop-check: failing check blocks with its output, then gives up after max_attempts", () => {
  const cwd = makeRepo({ config: withStop(FAIL) });
  const sid = session();
  runHook("mark-dirty", { cwd, session_id: sid });

  const first = runHook("stop-check", { cwd, session_id: sid, stop_hook_active: false });
  assert.equal(first.out.decision, "block");
  assert.match(first.out.reason, /attempt 1\/2/);
  assert.match(first.out.reason, /lint error in a\.ts/);

  const second = runHook("stop-check", { cwd, session_id: sid, stop_hook_active: true });
  assert.match(second.out.reason, /attempt 2\/2/);

  const third = runHook("stop-check", { cwd, session_id: sid, stop_hook_active: true });
  assert.equal(third.out.decision, undefined, "must not block a third time");
  assert.match(third.out.systemMessage, /still fails after 2/);
});

test("stop-check: passing check lets Claude stop and clears the dirty flag", () => {
  const cwd = makeRepo({ config: withStop(PASS) });
  const sid = session();
  runHook("mark-dirty", { cwd, session_id: sid });
  assert.equal(runHook("stop-check", { cwd, session_id: sid }).out, null);
  // Clean now: a failing command would not even run.
  fs.writeFileSync(path.join(cwd, ".ai", "config.yaml"), withStop(FAIL));
  assert.equal(runHook("stop-check", { cwd, session_id: sid }).out, null);
});

test("stop-check: a timeout never blocks", () => {
  const cwd = makeRepo({ config: withStop(`node -e "setTimeout(()=>{}, 20000)"`, "    timeout_sec: 10\n") });
  const sid = session();
  runHook("mark-dirty", { cwd, session_id: sid });
  const r = runHook("stop-check", { cwd, session_id: sid });
  assert.equal(r.out.decision, undefined);
  assert.match(r.out.systemMessage, /timed out/);
});

test("hooks never crash on empty or junk input", () => {
  for (const name of ["session-start", "guard-files", "guard-bash", "mark-dirty", "stop-check"]) {
    const r = spawnSync(process.execPath, [HOOK(name)], { input: "not json", encoding: "utf8" });
    assert.equal(r.status, 0, name);
  }
});
