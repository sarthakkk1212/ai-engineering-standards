/*
 * Zero-dependency reader for the standards files: rule ids, levels and
 * waivers. Shared by show-standards, mi-config and the readiness skill, so they
 * agree on which rules apply to a repo.
 *
 * A rule is a list item that starts with its bold id, with continuation lines
 * indented under it:
 *
 *   - **SEC-G04** Every endpoint authenticates the caller…
 *     _Why:_ broken access control is the most common serious flaw…
 *     _Level:_ mvp · _Applies to:_ request handlers · _Source:_ OWASP Top 10:2025 A01 · _Verify:_ access tests per role
 *
 * Levels: `mvp` rules apply at every level; `production` rules only at
 * `level: production`. A rule with no _Level:_ line counts as `mvp`, so a
 * missing tag never hides a rule.
 *
 * Overlays (overlays/<name>/global|stacks/<id>.md) add to the core file of the
 * same path: their own rules, and note lines `- SEC-G04 → text` that print as
 * `_<Label>:_ text` under the core rule. A repo turns them on with
 * standards.overlays.
 */

import fs from "node:fs";
import path from "node:path";

export const LEVELS = ["mvp", "production"];
/** Repos that don't set standards.level get every rule, as before levels existed. */
export const DEFAULT_LEVEL = "production";

const RULE_START = /^- \*\*([A-Z]+-[A-Z]?\d+)\*\*/;
const NOTE_LINE = /^- ([A-Z]+-[A-Z]?\d+) → (.+)$/;
const LEVEL_LINE = /_Level:_\s*([a-z]+)/;
const FIELD = (name) => new RegExp(`_${name}:_\\s*(.*?)(?=\\s+·\\s+_[A-Z][A-Za-z ]*:_|\\s*$)`, "m");
const FIELDS = { why: "Why", level: "Level", appliesTo: "Applies to", source: "Source", verify: "Verify" };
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
    const note = NOTE_LINE.exec(line);
    if (note) {
      rule = null;
      parts.push({ kind: "note", id: note[1], text: note[2].trim() });
    } else if (start) {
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
    p.fields = {};
    for (const [key, label] of Object.entries(FIELDS)) {
      const m = FIELD(label).exec(p.text);
      if (m) p.fields[key] = m[1].trim();
    }
  }
  return { meta, parts };
}

/** Every .md file under dir/global and dir/stacks: { dir: "global"|"stacks", id, meta, parts }. */
export function loadStandards(standardsDir) {
  const out = [];
  for (const dir of ["global", "stacks"]) {
    const full = path.join(standardsDir, dir);
    if (!fs.existsSync(full)) continue;
    for (const f of fs.readdirSync(full).filter((x) => x.endsWith(".md")).sort()) {
      const parsed = parseStandardFile(fs.readFileSync(path.join(full, f), "utf8"));
      out.push({ dir, id: f.slice(0, -3), ...parsed });
    }
  }
  return out;
}

/** The overlays folder that sits next to a standards folder. */
export const overlaysDirFor = (standardsDir) => path.join(standardsDir, "..", "overlays");

/** Names of the overlays that exist (folders under overlays/). */
export function knownOverlays(overlaysDir) {
  if (!fs.existsSync(overlaysDir)) return [];
  return fs
    .readdirSync(overlaysDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

/** One overlay's files, each tagged with { overlay, label }. */
export function loadOverlay(overlaysDir, name) {
  return loadStandards(path.join(overlaysDir, name)).map((f) => ({ ...f, overlay: name, label: f.meta.label || name }));
}

/** Map of rule id → { level, dir, file, overlay? } over the core and every overlay. */
export function ruleIndex(standardsDir, overlaysDir = overlaysDirFor(standardsDir)) {
  const index = new Map();
  const files = [
    ...loadStandards(standardsDir),
    ...knownOverlays(overlaysDir).flatMap((name) => loadOverlay(overlaysDir, name)),
  ];
  for (const file of files) {
    for (const p of file.parts) {
      if (p.kind === "rule") index.set(p.id, { level: p.level, dir: file.dir, file: file.id, overlay: file.overlay });
    }
  }
  return index;
}

/** Notes from overlay files: Map of rule id → [{ label, text }]. */
export function collectNotes(overlayFiles) {
  const notes = new Map();
  for (const file of overlayFiles) {
    for (const p of file.parts) {
      if (p.kind !== "note") continue;
      if (!notes.has(p.id)) notes.set(p.id, []);
      notes.get(p.id).push({ label: file.label, text: p.text });
    }
  }
  return notes;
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
export function renderFile(file, { level = DEFAULT_LEVEL, waivers = new Map(), productionOnly = false, notes = new Map(), full = false } = {}) {
  // Without `full`, drop the Applies-to and Source fields: they serve people auditing the rules,
  // not Claude doing a task, and cost about a quarter of the text.
  const brief = (text) => (full ? text : text.replace(/ · _Applies to:_ .*? · _Source:_ .*?(?= · _Verify:_)/g, ""));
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
    if (section.some((p) => p.kind === "note")) return; // note sections are data, shown under their rules
    for (const p of section) {
      if (p.kind === "text") out.push(p.line);
      else if (p.kind === "rule" && keep(p)) {
        out.push(brief(p.text));
        for (const n of notes.get(p.id) || []) out.push(`  _${n.label}:_ ${n.text}`);
        const w = waivers.get(p.id);
        if (w) out.push(`  **Waived in this repo until ${w.until}:** ${w.reason}. Don't apply or report this rule.`);
      }
    }
  });
  return { text: out.join("\n").replace(/\n{3,}/g, "\n\n").trim(), shown, total };
}
