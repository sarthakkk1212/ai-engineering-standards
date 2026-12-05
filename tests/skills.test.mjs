import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOW = path.join(ROOT, "skills", "standards", "scripts", "show-standards.mjs");

function repoWith(profiles) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mi-skill-"));
  fs.mkdirSync(path.join(dir, ".ai"));
  fs.writeFileSync(path.join(dir, ".ai", "config.yaml"), `standards:\n  profiles: [${profiles.join(", ")}]\n`);
  return dir;
}
const show = (cwd, ...args) => spawnSync(process.execPath, [SHOW, ...args], { cwd, encoding: "utf8" });

test("show-standards: default prints global areas plus the repo's profiles only", () => {
  const out = show(repoWith(["supabase"])).stdout;
  assert.match(out, /SEC-G01/);
  assert.match(out, /SUPA-11/);
  assert.doesNotMatch(out, /NEXT-01/);
  assert.doesNotMatch(out, /^---\nstatus:/m, "frontmatter stripped");
});

test("show-standards: --area and --profile narrow the output", () => {
  const out = show(repoWith(["nextjs"]), "--area", "testing", "--profile", "supabase").stdout;
  assert.match(out, /TEST-G01/);
  assert.match(out, /SUPA-01/);
  assert.doesNotMatch(out, /SEC-G01|NEXT-01/);
});

test("show-standards: --list, draft profiles and unknown names", () => {
  const cwd = repoWith(["python"]);
  assert.match(show(cwd, "--list").stdout, /python \(draft\)/);
  assert.match(show(cwd, "--profile", "python").stdout, /Draft profile: no rules yet/);
  assert.match(show(cwd, "--area", "nope").stdout, /Unknown: area "nope"/);
});

test("skills and agents have the required frontmatter", () => {
  const fm = (file) => parseYaml(fs.readFileSync(file, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/)[1]);
  for (const name of fs.readdirSync(path.join(ROOT, "skills"))) {
    const meta = fm(path.join(ROOT, "skills", name, "SKILL.md"));
    assert.equal(meta.name, name, `skill ${name} name`);
    assert.ok(meta.description?.length > 40, `skill ${name} description`);
  }
  for (const file of fs.readdirSync(path.join(ROOT, "agents"))) {
    const meta = fm(path.join(ROOT, "agents", file));
    assert.equal(meta.name, file.replace(/\.md$/, ""), `agent ${file} name`);
    assert.ok(meta.description?.length > 40, `agent ${file} description`);
    assert.doesNotMatch(meta.tools, /\b(Edit|Write)\b/, `agent ${file} must be read-only`);
  }
});

test("every script path a skill or agent mentions exists", () => {
  const docs = [
    ...fs.readdirSync(path.join(ROOT, "skills")).map((s) => path.join(ROOT, "skills", s, "SKILL.md")),
    ...fs.readdirSync(path.join(ROOT, "agents")).map((a) => path.join(ROOT, "agents", a)),
  ];
  for (const doc of docs) {
    for (const m of fs.readFileSync(doc, "utf8").matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+)/g)) {
      assert.ok(fs.existsSync(path.join(ROOT, m[1])), `${path.relative(ROOT, doc)} → ${m[1]}`);
    }
  }
});

test("pre-pr finds the Quality Gate: env var first, then next to the platform clone, then next to the app", async () => {
  const { locateQualityGate } = await import("../skills/pre-pr/scripts/run-quality-gate.mjs");
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "mi-qg-"));
  const mk = (...p) => { const d = path.join(base, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
  const platform = mk("tools", "ai-engineering-standards");
  const app = mk("work", "my-app");
  assert.equal(locateQualityGate(app, {}, platform), null);

  const besideApp = mk("work", "quality-gate");
  fs.writeFileSync(path.join(besideApp, "scan.js"), "");
  assert.equal(locateQualityGate(app, {}, platform), besideApp);

  const besidePlatform = mk("tools", "quality-gate");
  fs.writeFileSync(path.join(besidePlatform, "scan.js"), "");
  assert.equal(locateQualityGate(app, {}, platform), besidePlatform, "the README layout wins over app siblings");

  const custom = mk("elsewhere", "qg");
  fs.writeFileSync(path.join(custom, "scan.js"), "");
  assert.equal(locateQualityGate(app, { MARKETINK_QUALITY_GATE: custom }, platform), custom);
});

test("runtime code needs no npm install (only node: built-ins and relative imports)", () => {
  const runtime = ["hooks", "skills", "tools"].flatMap((d) => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map((f) => path.join(ROOT, d, f)))
    .filter((f) => /\.(mjs|js)$/.test(f) && !f.includes("eval-accuracy"));
  for (const f of runtime) {
    for (const m of fs.readFileSync(f, "utf8").matchAll(/^import .* from "([^"]+)"/gm)) {
      assert.ok(m[1].startsWith("node:") || m[1].startsWith("."), `${path.relative(ROOT, f)} imports "${m[1]}"`);
    }
  }
});

test("hooks.json references existing scripts", () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks;
  for (const groups of Object.values(hooks)) {
    for (const g of groups) {
      for (const h of g.hooks) {
        const rel = h.args[0].replace("${CLAUDE_PLUGIN_ROOT}/", "");
        assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
      }
    }
  }
});
