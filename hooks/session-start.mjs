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

  const lines = [
    `MarketInk platform ${pinned} · profiles: ${profiles} · ADRs: ${adrs}.`,
    "Before design, implementation or review work, load the relevant standards with the marketink:standards skill (load only the areas the task needs), and check existing decisions with the marketink:decision-check skill before choosing an approach.",
    "Workflow skills: marketink:new-feature, marketink:db-migration, marketink:pre-pr. Reviewers: marketink:security-reviewer, marketink:architecture-reviewer.",
  ];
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
