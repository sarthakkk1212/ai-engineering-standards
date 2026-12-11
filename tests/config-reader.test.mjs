import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as yamlParse } from "yaml";
import { parseConfigYaml, ConfigParseError, findRepoRoot, loadRepoConfig } from "../hooks/lib/config.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SAMPLES = {
  template: fs.readFileSync(path.join(ROOT, "templates/repo/.ai/config.yaml"), "utf8"),
  inlineLists: 'platform:\n  name: marketink-ai-engineering\n  version: "0.1.0"\nstandards:\n  profiles: [nextjs, typescript]\n',
  sameIndentList: "standards:\n  profiles:\n  - nextjs\n  - supabase\n",
  fourSpaces: "platform:\n    version: '0.2.0'   # pinned\nclaude:\n    stop_check:\n        command: pnpm run type-check\n        max_attempts: 2\n",
  emptyAndNull: "decisions:\n  paths: []\nknowledge_graph:\n  index_path: ~\n  enabled: false\nquality_gate: {}\n",
  hashInQuotes: 'claude:\n  stop_check:\n    command: "echo #not-a-comment"\n',
  windowsNewlines: "platform:\r\n  version: \"0.1.0\"\r\n",
  doubleQuotedEscapes: 'claude:\n  stop_check:\n    command: "node -e \\"process.exit(1)\\" \\\\ done"\n',
  singleQuotedEscapes: "claude:\n  stop_check:\n    command: 'echo ''hi'''\n",
  waivers:
    "standards:\n  level: mvp\n  profiles: [nextjs]\n  waivers:\n    - rule: SEC-G06\n      reason: internal tool behind VPN   # why\n      until: 2027-06-30\n    - rule: \"TEST-G02\"\n      until: '2027-01-01'\n      reason: coverage gate after launch\nquality_gate: {}\n",
  waiversSameIndent: "standards:\n  waivers:\n  - rule: SEC-G06\n    reason: x y z\n    until: 2027-06-30\n  - rule: ARCH-G05\n    reason: \"a: b c\"\n    until: 2027-07-01\n",
  waiverWithNested: "standards:\n  waivers:\n    - rule: SEC-G06\n      tags:\n        - a\n        - b\n      meta:\n        by: someone\n    - plain\n",
};

for (const [name, text] of Object.entries(SAMPLES)) {
  test(`subset reader matches the yaml package: ${name}`, () => {
    assert.deepEqual(parseConfigYaml(text), yamlParse(text));
  });
}

test("blmg-crm pilot config (if present) parses identically", (t) => {
  const p = path.join(ROOT, "..", "CRM", "blmg-crm", ".ai", "config.yaml");
  if (!fs.existsSync(p)) return t.skip("blmg-crm not checked out next to this repo");
  const text = fs.readFileSync(p, "utf8");
  assert.deepEqual(parseConfigYaml(text), yamlParse(text));
});

test("unsupported YAML is refused, not misread", () => {
  assert.throws(() => parseConfigYaml("a: &anchor 1\n"), ConfigParseError);
  assert.throws(() => parseConfigYaml("list:\n  - name: x\n   other: y\n"), ConfigParseError); // misaligned key
  assert.throws(() => parseConfigYaml("list:\n  -name: x\n"), ConfigParseError);
  assert.throws(() => parseConfigYaml("a: 1\na: 2\n"), ConfigParseError);
  assert.throws(() => parseConfigYaml("a:\n    b: 1\n  c: 2\n"), ConfigParseError);
});

test("findRepoRoot walks up to the folder holding .ai/config.yaml", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mi-root-"));
  fs.mkdirSync(path.join(dir, ".ai"));
  fs.writeFileSync(path.join(dir, ".ai", "config.yaml"), 'platform:\n  version: "0.1.0"\n');
  const deep = path.join(dir, "src", "lib");
  fs.mkdirSync(deep, { recursive: true });
  assert.equal(findRepoRoot(deep), dir);
  assert.equal(loadRepoConfig(deep).config.platform.version, "0.1.0");
  assert.equal(loadRepoConfig(os.tmpdir() === dir ? "/" : fs.mkdtempSync(path.join(os.tmpdir(), "mi-none-"))), null);
});
