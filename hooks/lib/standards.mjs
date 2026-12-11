/*
 * Zero-dependency reader for the standards files: rule ids, levels and
 * waivers. Shared by show-standards, mi-config and the readiness skill, so they
 * agree on which rules apply to a repo.
 *
 * A rule is a list item that starts with its bold id, with continuation lines
 * indented under it:
 *
 *   - **SEC-G04** Every API endpoint authenticates the caller…
 *     _Level:_ mvp · _Enforced by:_ `QG:SEC-02`
 *
 * Levels: `mvp` rules apply at every level; `production` rules only at
 * `level: production`. A rule with no _Level:_ line counts as `mvp`, so a
 * missing tag never hides a rule.
 */

import fs from "node:fs";
import path from "node:path";

export const LEVELS = ["mvp", "production"];
/** Repos that don't set standards.level get every rule, as before levels existed. */
export const DEFAULT_LEVEL = "production";

const RULE_START = /^- \*\*([A-Z]+-[A-Z]?\d+)\*\*/;
const LEVEL_LINE = /_Level:_\s*([a-z]+)/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Split a standards file into frontmatter fields and a list of text lines and rules. */
export function parseStandardFile(text) {
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  const meta = {};
  if (fm) {
    for (const line of fm[1].split(/\r?\n/)) {
      const m = /^(\w+):\s*(.*)$/.exec(line);
      if (m) meta[m[1]] = m[2].trim();
    }
  }
  const lines = (fm ? text.slice(fm[0].length) : text).split(/\r?\n/);
  const parts = [];
  let rule = null;
  for (const line of lines) {
    const start = RULE_START.exec(line);
    if (start) {
      rule = { kind: "rule", id: start[1], lines: [line] };
      parts.push(rule);
    } else if (rule && /^\s+\S/.test(line)) {
      rule.lines.push(line);
    } else {
      rule = null;
      parts.push({ kind: "text", line });
    }
  }
  for (const p of parts) {
    if (p.kind !== "rule") continue;
    p.text = p.lines.join("\n");
    p.level = (LEVEL_LINE.exec(p.text) || [, "mvp"])[1];
  }
  return { meta, parts };
}

/** Every standards file: { dir: "global"|"stacks", id, meta, parts }. */
export function loadStandards(standardsDir) {
  const out = [];
  for (const dir of ["global", "stacks"]) {
    for (const f of fs.readdirSync(path.join(standardsDir, dir)).filter((x) => x.endsWith(".md")).sort()) {
      const parsed = parseStandardFile(fs.readFileSync(path.join(standardsDir, dir, f), "utf8"));
      out.push({ dir, id: f.slice(0, -3), ...parsed });
    }
  }
  return out;
}

/** Map of rule id → { level, dir, file }. */
export function ruleIndex(standardsDir) {
  const index = new Map();
  for (const file of loadStandards(standardsDir)) {
    for (const p of file.parts) {
      if (p.kind === "rule") index.set(p.id, { level: p.level, dir: file.dir, file: file.id });
    }
  }
  return index;
}

/** Does a rule at `ruleLevel` apply to a repo at `repoLevel`? */
export function appliesAt(ruleLevel, repoLevel) {
  return repoLevel === "production" || ruleLevel !== "production";
}

/** The repo's level, or the default when unset or invalid. */
export function repoLevel(config) {
  const l = config?.standards?.level;
  return LEVELS.includes(l) ? l : DEFAULT_LEVEL;
}

/** Today as YYYY-MM-DD in local time. */
export function today(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** True when `s` is a real calendar date written YYYY-MM-DD. */
export function isIsoDate(s) {
  const m = DATE.exec(String(s));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/**
 * Split the repo's waivers into active ones (by rule id) and expired ones.
 * A waiver is valid through its `until` date. Malformed entries are ignored
 * here; mi-config reports them.
 */
export function waiverStatus(config, on = today()) {
  const active = new Map();
  const expired = [];
  const list = Array.isArray(config?.standards?.waivers) ? config.standards.waivers : [];
  for (const w of list) {
    if (!w || typeof w.rule !== "string" || !isIsoDate(w.until)) continue;
    if (w.until < on) expired.push(w);
    else active.set(w.rule, w);
  }
  return { active, expired };
}

/**
 * Render one parsed file for a repo. Rules that don't apply at `level` are
 * left out (or, with productionOnly, only production rules are kept); waived
 * rules stay in, marked, so a reviewer knows not to report them. A "## "
 * section that had rules but has none left is dropped with its intro text;
 * sections that never had rules (e.g. a checklist) are kept.
 * Returns { text, shown, total }.
 */
export function renderFile(file, { level = DEFAULT_LEVEL, waivers = new Map(), productionOnly = false } = {}) {
  const keep = (p) => (productionOnly ? p.level === "production" : appliesAt(p.level, level));

  // Group into sections: the part before the first "## " heading, then one per heading.
  const sections = [[]];
  for (const p of file.parts) {
    if (p.kind === "text" && /^##\s/.test(p.line)) sections.push([]);
    sections[sections.length - 1].push(p);
  }

  const out = [];
  let shown = 0;
  let total = 0;
  sections.forEach((section, i) => {
    const rules = section.filter((p) => p.kind === "rule");
    const kept = rules.filter(keep);
    total += rules.length;
    shown += kept.length;
    if (i > 0 && rules.length > 0 && kept.length === 0) return;
    for (const p of section) {
      if (p.kind === "text") out.push(p.line);
      else if (keep(p)) {
        out.push(p.text);
        const w = waivers.get(p.id);
        if (w) out.push(`  **Waived in this repo until ${w.until}:** ${w.reason}. Don't apply or report this rule.`);
      }
    }
  });
  return { text: out.join("\n").replace(/\n{3,}/g, "\n\n").trim(), shown, total };
}
