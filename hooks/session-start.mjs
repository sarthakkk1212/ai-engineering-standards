#!/usr/bin/env node
// SessionStart: tell Claude, in a few lines, which platform version and
// profiles this repo uses and which skills to load. The standards themselves
// are NOT injected here (that would cost tokens every session); the
// `marketink:standards` skill loads only what a task needs.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readInput, emit, safely } from "./lib/io.mjs";
import { loadRepoConfig, ConfigParseError } from "./lib/config.mjs";
import { repoLevel, waiverStatus } from "./lib/standards.mjs";

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function pluginVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, ".claude-plugin", "plugin.json"), "utf8")).version;
  } catch {
    return "unknown";
  }
}

export function buildContext(cwd) {
  let loaded;
  try {
    loaded = loadRepoConfig(cwd);
  } catch (e) {
    if (e instanceof ConfigParseError) {
      return `MarketInk platform: .ai/config.yaml could not be read (${e.message}). Run mi-config to check it.`;
    }
    throw e;
  }
  if (!loaded) return null; // Not a platform repo: stay silent.

  const { config } = loaded;
  const pinned = config?.platform?.version ?? "unset";
  const installed = pluginVersion();
  const profiles = Array.isArray(config?.standards?.profiles) ? config.standards.profiles.join(", ") : "none";
  const adrs = Array.isArray(config?.decisions?.paths) && config.decisions.paths.length
    ? config.decisions.paths.join(", ")
    : "not configured";

  const level = repoLevel(config);
  const levelNote = config?.standards?.level ? level : `${level} (not set)`;
  const { active, expired } = waiverStatus(config);

  const overlays = Array.isArray(config?.standards?.overlays) && config.standards.overlays.length
    ? ` · overlays: ${config.standards.overlays.join(", ")}`
    : "";

  const lines = [
    `MarketInk platform ${pinned} · level: ${levelNote} · profiles: ${profiles}${overlays} · ADRs: ${adrs}.`,
    level === "mvp"
      ? "Level mvp: apply only mvp rules (the standards skill hides the rest). Keep plans light: main-path tests, no rollout plan. For what production would add, use marketink:readiness."
      : "Level production: every rule applies. Plans include failure-path tests, observability, rollout and rollback.",
    "Before design, implementation or review work, load the relevant standards with the marketink:standards skill (load only the areas the task needs), and check existing decisions with the marketink:decision-check skill before choosing an approach.",
    "Workflow skills: marketink:new-feature, marketink:db-migration, marketink:pre-pr, marketink:readiness. Reviewers: marketink:security-reviewer, marketink:architecture-reviewer.",
  ];
  if (active.size) {
    lines.push(`Waived in this repo (don't apply or report): ${[...active.values()].map((w) => `${w.rule} until ${w.until}`).join(", ")}.`);
  }
  if (expired.length) {
    lines.push(
      `WARNING: expired waivers, so these rules apply again: ${expired.map((w) => `${w.rule} (ended ${w.until})`).join(", ")}. ` +
        "Tell the developer: fix the rule or renew the waiver in .ai/config.yaml.",
    );
  }
  if (config?.knowledge_graph?.enabled === true) {
    lines.push("Knowledge graph is on: for multi-file changes or shared code, use the marketink:impact skill to see callers, routes, tables, tests and ADRs before editing.");
  }
  if (pinned !== installed) {
    lines.push(
      `WARNING: this repo pins platform ${pinned} but the installed marketink plugin is ${installed}. ` +
        "Tell the developer: update the plugin, or the repo pin, so both match.",
    );
  }
  return lines.join("\n");
}

safely(() => {
  const input = readInput();
  const context = buildContext(input.cwd || process.cwd());
  if (context) {
    emit({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: context } });
  }
});
