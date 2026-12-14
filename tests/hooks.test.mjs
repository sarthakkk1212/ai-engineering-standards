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

test("session-start: names the level, waivers and expired waivers", () => {
  const unset = runHook("session-start", { cwd: makeRepo() }).out.hookSpecificOutput.additionalContext;
  assert.match(unset, /level: production \(not set\)/);
  assert.match(unset, /Level production: every rule applies/);

  const config =
    `platform:\n  version: "${VERSION}"\nstandards:\n  level: mvp\n  profiles: [nextjs]\n  waivers:\n` +
    "    - rule: SEC-G06\n      reason: internal tool behind the VPN\n      until: 2999-12-31\n" +
    "    - rule: TEST-G02\n      reason: an old waiver that ran out\n      until: 2001-01-01\n";
  const ctx = runHook("session-start", { cwd: makeRepo({ config }) }).out.hookSpecificOutput.additionalContext;
  assert.match(ctx, /level: mvp ·/);
  assert.doesNotMatch(ctx, /overlays:/, "no overlays listed when none are set");
  assert.match(ctx, /Level mvp: apply only mvp rules/);
  assert.match(ctx, /marketink:readiness/);
  assert.match(ctx, /Waived in this repo \(don't apply or report\): SEC-G06 until 2999-12-31/);
  assert.match(ctx, /WARNING: expired waivers, so these rules apply again: TEST-G02 \(ended 2001-01-01\)/);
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
    // A flag in another piece of the command doesn't excuse a remote push.
    "supabase db push && echo --local": "deny",
    "supabase db push; echo --dry-run": "deny",
    "supabase db reset && supabase db push --linked": "deny",
    "supabase db reset; supabase db push --local": null,
  };
  for (const [cmd, want] of Object.entries(cases)) {
    assert.equal(decision(runHook("guard-bash", bash(cmd))), want, cmd);
  }
});

test("guard-bash: also guards the PowerShell tool", () => {
  const ps = (command) => ({ cwd: os.tmpdir(), tool_name: "PowerShell", tool_input: { command } });
  assert.equal(decision(runHook("guard-bash", ps("npx supabase db push"))), "deny");
  assert.equal(decision(runHook("guard-bash", ps('Add-Content .env "API_KEY=x"'))), "deny");
  assert.equal(decision(runHook("guard-bash", ps("Get-ChildItem; git status"))), null);
});

test("guard-bash: denies shell commands that change a real .env file", () => {
  const writes = [
    'echo "API_KEY=x" >> .env',
    "echo KEY=1 >.env.local",
    "printf 'a' > apps/web/.env.production",
    "cat secrets.txt | tee .env",
    "sed -i 's/old/new/' .env",
    "cp .env.example .env",
    "mv .env .env.bak",
    "rm -f .env",
    'Set-Content -Path ".env" -Value "KEY=1"',
    '"KEY=1" | Out-File -FilePath .env.local -Append',
    "Remove-Item .env",
    "Copy-Item .env.example .env",
    "[IO.File]::WriteAllText('.env', 'KEY=1')",
    "npm test && echo KEY=1 >> .env",
  ];
  for (const cmd of writes) {
    const r = runHook("guard-bash", bash(cmd));
    assert.equal(decision(r), "deny", cmd);
    assert.match(r.out.hookSpecificOutput.permissionDecisionReason, /SEC-G02/, cmd);
  }
});

test("guard-bash: allows reading .env and writing env templates or other files", () => {
  const allowed = [
    "cat .env",
    "grep API_URL .env",
    "Get-Content .env",
    "cat .env > /dev/null",
    "cp .env.example .env.sample",
    "echo KEY= >> .env.example",
    "sed -i 's/a/b/' .env.example",
    "echo hi > notes.env.txt",
    "node build.js 2>&1 | tee build.log",
    "sed 's/a/b/' .env",
  ];
  for (const cmd of allowed) {
    assert.equal(decision(runHook("guard-bash", bash(cmd))), null, cmd);
  }
});

test("hooks.json: shell guard covers Bash and PowerShell; Stop hook outlives the longest allowed check", () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks;
  const shell = hooks.PreToolUse.find((h) => h.hooks.some((x) => x.args.some((a) => a.endsWith("guard-bash.mjs"))));
  assert.deepEqual(shell.matcher.split("|").sort(), ["Bash", "PowerShell"]);
  const schema = JSON.parse(fs.readFileSync(path.join(ROOT, "schemas", "repo-config.schema.json"), "utf8"));
  const maxCheck = schema.properties.claude.properties.stop_check.properties.timeout_sec.maximum;
  assert.ok(hooks.Stop[0].hooks[0].timeout > maxCheck, "Stop hook timeout must exceed stop_check.timeout_sec maximum");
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

test("stop-check: after giving up, later turns without edits are left alone; a new edit re-arms it", () => {
  const cwd = makeRepo({ config: withStop(FAIL) });
  const sid = session();
  runHook("mark-dirty", { cwd, session_id: sid });
  for (let i = 0; i < 3; i++) runHook("stop-check", { cwd, session_id: sid }); // block, block, give up

  // Next turn: the developer only asks a question. No check, no block.
  assert.equal(runHook("stop-check", { cwd, session_id: sid }).out, null);
  assert.equal(runHook("stop-check", { cwd, session_id: sid }).out, null);

  // Claude edits a file again: the check runs and blocks from attempt 1.
  runHook("mark-dirty", { cwd, session_id: sid });
  const again = runHook("stop-check", { cwd, session_id: sid });
  assert.equal(again.out.decision, "block");
  assert.match(again.out.reason, /attempt 1\/2/);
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
  // A slow check isn't re-run on every later turn that changed nothing.
  assert.equal(runHook("stop-check", { cwd, session_id: sid }).out, null);
});

test("hooks never crash on empty or junk input", () => {
  for (const name of ["session-start", "guard-files", "guard-bash", "mark-dirty", "stop-check"]) {
    const r = spawnSync(process.execPath, [HOOK(name)], { input: "not json", encoding: "utf8" });
    assert.equal(r.status, 0, name);
  }
});
