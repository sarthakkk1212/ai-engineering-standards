// Guards the platform repo itself: one version everywhere, valid templates,
// and standards files that match their declared profile.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { validateRepo, knownReleases, knownProfiles } from "../tools/mi-config/validate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const readJson = (rel) => JSON.parse(read(rel));

test("VERSION, package.json, plugin.json, marketplace entry and newest CHANGELOG release agree", () => {
  const version = read("VERSION").trim();
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(readJson("package.json").version, version, "package.json");
  assert.equal(readJson("plugin/.claude-plugin/plugin.json").version, version, "plugin.json");
  const entry = readJson(".claude-plugin/marketplace.json").plugins.find((p) => p.name === "marketink");
  assert.ok(entry, "marketplace lists the marketink plugin");
  assert.equal(entry.version, version, "marketplace.json");
  assert.equal(knownReleases(ROOT)[0], version, "newest CHANGELOG release");
});

test("template settings pin the marketplace to the current release tag", () => {
  const version = read("VERSION").trim();
  const s = readJson("templates/repo/.claude/settings.json");
  assert.equal(s.extraKnownMarketplaces["marketink-platform"].source.ref, `v${version}`);
  assert.equal(s.enabledPlugins["marketink@marketink-platform"], true);
});

test("template config pins the current version and passes mi-config with no errors", () => {
  const version = read("VERSION").trim();
  const cfg = parseYaml(read("templates/repo/.ai/config.yaml"));
  assert.equal(cfg.platform.version, version);
  const r = validateRepo(path.join(ROOT, "templates", "repo"));
  assert.deepEqual(r.errors, []);
});

test("all JSON files parse", () => {
  const files = [
    "schemas/repo-config.schema.json",
    "templates/repo/.quality-gate.json",
    "templates/repo/.claude/settings.json",
    ".claude-plugin/marketplace.json",
    "plugin/.claude-plugin/plugin.json",
  ];
  for (const f of files) assert.doesNotThrow(() => readJson(f), f);
});

test("schema's profile and version rules match the validator's", () => {
  const schema = readJson("schemas/repo-config.schema.json");
  assert.equal(schema.properties.platform.properties.name.const, "marketink-ai-engineering");
  assert.equal(schema.properties.quality_gate.properties.provider.const, "marketink-quality-gate");
  assert.deepEqual(
    Object.keys(schema.properties).sort(),
    ["decisions", "knowledge_graph", "platform", "quality_gate", "standards"],
  );
});

test("each stack standard declares the profile matching its file name", () => {
  for (const id of knownProfiles(ROOT)) {
    const fm = read(`standards/stacks/${id}.md`).match(/^---\r?\n([\s\S]*?)\r?\n---/);
    assert.ok(fm, `${id}.md has frontmatter`);
    const meta = parseYaml(fm[1]);
    assert.equal(meta.profile, id, `${id}.md profile`);
    assert.ok(["draft", "active", "deprecated"].includes(meta.status), `${id}.md status`);
  }
});
