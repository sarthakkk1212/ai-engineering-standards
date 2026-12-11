/*
 * Zero-dependency reader for a repo's .ai/config.yaml, used by hooks and skill
 * scripts. Plugins are installed by cloning, with no `npm install`, so these
 * can't import the `yaml` package.
 *
 * It supports the YAML subset our config uses: block mappings (any consistent
 * indentation), block lists of scalars (`- x`) or of mappings (`- rule: X` with
 * more keys under it, as in standards.waivers), inline lists (`[a, b]`), empty `{}`,
 * quoted or plain scalars, true/false/null, numbers and `#` comments. Anything
 * else throws ConfigParseError. tests/config-reader.test.mjs checks that it
 * gives the same result as the real `yaml` package on our templates.
 */

import fs from "node:fs";
import path from "node:path";

export class ConfigParseError extends Error {}

function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function scalar(raw, lineNo) {
  const s = raw.trim();
  if (s === "" || s === "~" || s === "null") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    const ESC = { '"': '"', "\\": "\\", "/": "/", n: "\n", t: "\t", r: "\r", "0": "\0" };
    return s.slice(1, -1).replace(/\\(.)/g, (_, c) => {
      if (!(c in ESC)) throw new ConfigParseError(`line ${lineNo}: unsupported escape "\\${c}"`);
      return ESC[c];
    });
  }
  if (s.length >= 2 && s.startsWith("'") && s.endsWith("'")) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (/^[[{&*!|>%@`]/.test(s)) throw new ConfigParseError(`line ${lineNo}: unsupported YAML value "${s}"`);
  return s;
}

function inlineList(raw, lineNo) {
  const inner = raw.trim().slice(1, -1).trim();
  if (inner === "") return [];
  return inner.split(",").map((part) => scalar(part, lineNo));
}

function value(raw, lineNo) {
  const s = raw.trim();
  if (s.startsWith("[") && s.endsWith("]")) return inlineList(s, lineNo);
  if (/^\{\s*\}$/.test(s)) return {};
  return scalar(s, lineNo);
}

/** Parse the YAML subset. Returns a plain object. */
export function parseConfigYaml(text) {
  const lines = text
    .split(/\r?\n/)
    .map((raw, i) => ({ no: i + 1, text: stripComment(raw).replace(/\s+$/, "") }))
    .filter((l) => l.text.trim() !== "");

  let pos = 0;
  const indentOf = (l) => l.text.length - l.text.trimStart().length;

  function parseBlock(indent) {
    if (pos >= lines.length) return null;
    const first = lines[pos];
    if (first.text.trimStart().startsWith("- ") || first.text.trim() === "-") {
      const list = [];
      while (pos < lines.length && indentOf(lines[pos]) === indent && lines[pos].text.trimStart().startsWith("-")) {
        const l = lines[pos];
        const item = l.text.trimStart().slice(1);
        if (/^\s*[A-Za-z_][\w-]*\s*:(\s|$)/.test(item)) {
          // A mapping item: "- key: value" with its other keys aligned under "key".
          // Blank out the dash so the item reads as a mapping at the key's column.
          const keyCol = indent + 1 + (item.length - item.trimStart().length);
          if (item.trimStart() === item) throw new ConfigParseError(`line ${l.no}: expected a space after "-"`);
          l.text = " ".repeat(keyCol) + item.trimStart();
          list.push(parseBlock(keyCol));
          continue;
        }
        if (/^\s*[^"'\s][^:]*:\s/.test(item) || /:$/.test(item.trim())) {
          throw new ConfigParseError(`line ${l.no}: unsupported list item "${item.trim()}"`);
        }
        list.push(value(item, l.no));
        pos++;
      }
      return list;
    }
    const obj = {};
    while (pos < lines.length && indentOf(lines[pos]) === indent) {
      const l = lines[pos];
      const m = /^\s*([A-Za-z_][\w-]*)\s*:(.*)$/.exec(l.text);
      if (!m) throw new ConfigParseError(`line ${l.no}: expected "key: value"`);
      const [, key, rest] = m;
      if (Object.hasOwn(obj, key)) throw new ConfigParseError(`line ${l.no}: duplicate key "${key}"`);
      pos++;
      if (rest.trim() !== "") {
        obj[key] = value(rest, l.no);
      } else if (pos < lines.length && indentOf(lines[pos]) > indent) {
        obj[key] = parseBlock(indentOf(lines[pos]));
      } else if (pos < lines.length && indentOf(lines[pos]) === indent && lines[pos].text.trimStart().startsWith("-")) {
        // YAML allows a list at the same indent as its key.
        obj[key] = parseBlock(indent);
      } else {
        obj[key] = null;
      }
    }
    return obj;
  }

  if (lines.length === 0) return {};
  const startIndent = indentOf(lines[0]);
  const result = parseBlock(startIndent);
  if (pos < lines.length) {
    throw new ConfigParseError(`line ${lines[pos].no}: unexpected indentation`);
  }
  return result;
}

/** Walk up from `start` to the nearest directory containing .ai/config.yaml. */
export function findRepoRoot(start) {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, ".ai", "config.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * Load the repo config for `cwd`. Returns { root, config } or null when the
 * repo has no .ai/config.yaml. Throws ConfigParseError on unsupported YAML.
 */
export function loadRepoConfig(cwd) {
  const root = findRepoRoot(cwd);
  if (!root) return null;
  const text = fs.readFileSync(path.join(root, ".ai", "config.yaml"), "utf8");
  return { root, config: parseConfigYaml(text) };
}
