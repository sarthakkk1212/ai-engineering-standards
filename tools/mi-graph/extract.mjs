/*
 * Per-file fact extraction for the knowledge graph (syntax only, no type checker).
 * Uses the TARGET repo's own `typescript` package (passed in as `ts`).
 *
 * Facts per file:
 *   imports    [{ spec, names: [{ imported: name|"default"|"*", local }], dynamic? }]
 *   reexports  [{ spec, names: [{ imported, exported }] | "*" }]
 *   aliases    [{ local, exported }]               export { a as b } / export default a
 *   defs       [{ name, kind, line, end, exported, isDefault }]
 *   refs       [{ owner, local, member?, kind: "call"|"jsx"|"ref", line }]
 *   db         [{ owner, kind: "table"|"rpc", name, schema?, op: "select"|"insert"|"update"|"upsert"|"delete"|"call", line }]
 */

const FN_INIT = new Set(["ArrowFunction", "FunctionExpression"]);
const WRITE_OPS = new Set(["insert", "update", "upsert", "delete"]);

function scriptKind(ts, file) {
  if (/\.tsx$/i.test(file)) return ts.ScriptKind.TSX;
  if (/\.jsx$/i.test(file)) return ts.ScriptKind.JSX;
  if (/\.[cm]?js$/i.test(file)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

const hasModifier = (ts, node, kind) => (node.modifiers || []).some((m) => m.kind === kind);

export function extractFile(ts, file, text) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(ts, file));
  const K = ts.SyntaxKind;
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const endOf = (n) => sf.getLineAndCharacterOfPosition(n.getEnd()).line + 1;
  const facts = { imports: [], reexports: [], aliases: [], defs: [], refs: [], db: [] };

  // ---- top level: imports, exports, definitions --------------------------
  const importLocals = new Map(); // local name -> true (namespace/default/named)
  const defOwners = new Map(); // top-level node -> owner name

  const addDef = (name, kind, node, exported, isDefault = false) => {
    facts.defs.push({ name, kind, line: lineOf(node), end: endOf(node), exported, isDefault });
  };

  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier)) {
      const clause = st.importClause;
      if (clause?.isTypeOnly) continue;
      const names = [];
      if (clause?.name) names.push({ imported: "default", local: clause.name.text });
      const nb = clause?.namedBindings;
      if (nb && ts.isNamespaceImport(nb)) names.push({ imported: "*", local: nb.name.text });
      if (nb && ts.isNamedImports(nb)) {
        for (const el of nb.elements) {
          if (el.isTypeOnly) continue;
          names.push({ imported: (el.propertyName || el.name).text, local: el.name.text });
        }
      }
      for (const n of names) importLocals.set(n.local, true);
      facts.imports.push({ spec: st.moduleSpecifier.text, names });
      continue;
    }
    if (ts.isExportDeclaration(st)) {
      if (st.isTypeOnly) continue;
      if (st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)) {
        const names = st.exportClause && ts.isNamedExports(st.exportClause)
          ? st.exportClause.elements.filter((e) => !e.isTypeOnly).map((e) => ({ imported: (e.propertyName || e.name).text, exported: e.name.text }))
          : "*";
        facts.reexports.push({ spec: st.moduleSpecifier.text, names });
      } else if (st.exportClause && ts.isNamedExports(st.exportClause)) {
        for (const e of st.exportClause.elements) facts.aliases.push({ local: (e.propertyName || e.name).text, exported: e.name.text });
      }
      continue;
    }
    if (ts.isExportAssignment(st)) {
      if (ts.isIdentifier(st.expression)) facts.aliases.push({ local: st.expression.text, exported: "default" });
      else { addDef("default", "value", st, true, true); defOwners.set(st, "default"); }
      continue;
    }
    const exported = hasModifier(ts, st, K.ExportKeyword);
    const isDefault = hasModifier(ts, st, K.DefaultKeyword);
    if (ts.isFunctionDeclaration(st)) {
      const name = st.name ? st.name.text : "default";
      addDef(name, "function", st, exported, isDefault);
      defOwners.set(st, name);
    } else if (ts.isClassDeclaration(st)) {
      const cname = st.name ? st.name.text : "default";
      addDef(cname, "class", st, exported, isDefault);
      defOwners.set(st, cname);
      for (const m of st.members) {
        if ((ts.isMethodDeclaration(m) || ts.isConstructorDeclaration(m)) && m.body) {
          const mname = ts.isConstructorDeclaration(m) ? "constructor" : m.name && ts.isIdentifier(m.name) ? m.name.text : null;
          if (mname) { addDef(`${cname}.${mname}`, "method", m, exported, false); defOwners.set(m, `${cname}.${mname}`); }
        }
      }
    } else if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) continue;
        const init = d.initializer;
        const kind = init && (FN_INIT.has(K[init.kind]) || ts.isCallExpression(init)) ? "function" : "value";
        addDef(d.name.text, kind, d, exported, false);
        defOwners.set(d, d.name.text);
      }
    } else if (ts.isEnumDeclaration(st)) {
      addDef(st.name.text, "value", st, exported, false);
    }
  }
  // ---- dynamic imports: bind the names they pull in -----------------------
  //   const { a, b: c } = await import("x")     const m = await import("x")
  //   import("x").then((m) => m.X)               import("x").then(({ X }) => X)   (next/dynamic)
  const handledDynamic = new Set();
  const pendingRefs = [];
  const ownerOf = (n) => {
    for (let x = n; x; x = x.parent) if (defOwners.has(x)) return defOwners.get(x);
    return "<module>";
  };
  const isDynImport = (n) =>
    ts.isCallExpression(n) && n.expression.kind === K.ImportKeyword && n.arguments.length === 1 && ts.isStringLiteral(n.arguments[0]);
  const bindingName = (e) => (e.propertyName && ts.isIdentifier(e.propertyName) ? e.propertyName : e.name).text;
  const preWalk = (n) => {
    if (isDynImport(n)) {
      const spec = n.arguments[0].text;
      const decl = n.parent && ts.isAwaitExpression(n.parent) ? n.parent.parent : n.parent;
      if (decl && ts.isVariableDeclaration(decl)) {
        // Scope = the enclosing block, so `const { POST } = await import(a)` in one test and
        // `const { POST } = await import(b)` in the next resolve to different files.
        let block = decl.parent;
        while (block && !ts.isBlock(block) && !ts.isSourceFile(block)) block = block.parent;
        const scope = block && ts.isBlock(block) ? [lineOf(block), endOf(block)] : undefined;
        if (ts.isObjectBindingPattern(decl.name)) {
          const names = decl.name.elements.filter((e) => ts.isIdentifier(e.name)).map((e) => ({ imported: bindingName(e), local: e.name.text }));
          for (const x of names) importLocals.set(x.local, true);
          facts.imports.push({ spec, names, dynamic: true, ...(scope ? { scope } : {}) });
          handledDynamic.add(n);
        } else if (ts.isIdentifier(decl.name)) {
          importLocals.set(decl.name.text, true);
          facts.imports.push({ spec, names: [{ imported: "*", local: decl.name.text }], dynamic: true, ...(scope ? { scope } : {}) });
          handledDynamic.add(n);
        }
      }
      const pa = n.parent;
      if (pa && ts.isPropertyAccessExpression(pa) && pa.name.text === "then" && ts.isCallExpression(pa.parent)) {
        const fn = pa.parent.arguments[0];
        if (fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) && fn.parameters[0]) {
          const p0 = fn.parameters[0].name;
          const names = [];
          if (ts.isIdentifier(p0) && ts.isPropertyAccessExpression(fn.body) && ts.isIdentifier(fn.body.expression) && fn.body.expression.text === p0.text) {
            names.push(fn.body.name.text);
          }
          if (ts.isObjectBindingPattern(p0)) for (const e of p0.elements) names.push(bindingName(e));
          if (names.length) {
            const local = (x) => `import(${spec}).${x}`;
            facts.imports.push({ spec, names: names.map((x) => ({ imported: x, local: local(x) })), dynamic: true });
            for (const x of names) pendingRefs.push({ owner: ownerOf(n), local: local(x), kind: "ref", line: lineOf(n) });
            handledDynamic.add(n);
          }
        }
      }
    }
    ts.forEachChild(n, preWalk);
  };
  preWalk(sf);

  // Give block-scoped dynamic bindings unique local names ("POST@12"), so each use resolves to
  // the import of its own block.
  const scoped = new Map(); // local -> [{ from, to, local }]
  for (const imp of facts.imports) {
    if (!imp.scope) continue;
    for (const n of imp.names) {
      const unique = `${n.local}@${imp.scope[0]}`;
      if (!scoped.has(n.local)) scoped.set(n.local, []);
      scoped.get(n.local).push({ from: imp.scope[0], to: imp.scope[1], local: unique });
      n.local = unique;
    }
  }
  const scopedLocal = (name, line) => {
    const hits = (scoped.get(name) || []).filter((s) => line >= s.from && line <= s.to);
    return hits.length ? hits.sort((a, b) => b.from - a.from)[0].local : name; // innermost block wins
  };

  const localDefs = new Set(facts.defs.map((d) => d.name));

  // ---- references and database calls --------------------------------------
  const seen = new Set();
  const addRef = (r) => {
    const k = `${r.owner}|${r.local}|${r.member || ""}|${r.kind}`;
    if (seen.has(k)) return;
    seen.add(k);
    facts.refs.push(r);
  };

  const isDeclName = (node) => {
    const p = node.parent;
    if (!p) return false;
    if (p.name === node && (ts.isVariableDeclaration(p) || ts.isFunctionDeclaration(p) || ts.isClassDeclaration(p) ||
      ts.isParameter(p) || ts.isMethodDeclaration(p) || ts.isPropertyDeclaration(p) || ts.isPropertyAssignment(p) ||
      ts.isPropertySignature(p) || ts.isMethodSignature(p) || ts.isEnumDeclaration(p) || ts.isEnumMember(p) ||
      ts.isBindingElement(p) || ts.isFunctionExpression(p) || ts.isJsxAttribute(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p) ||
      ts.isInterfaceDeclaration(p) || ts.isTypeAliasDeclaration(p) || ts.isLabeledStatement(p))) return true;
    if (ts.isBindingElement(p) && p.propertyName === node) return true;
    if (ts.isPropertyAccessExpression(p) && p.name === node) return true;
    if (ts.isQualifiedName(p) && p.right === node) return true;
    if (ts.isImportSpecifier(p) || ts.isImportClause(p) || ts.isNamespaceImport(p) || ts.isExportSpecifier(p)) return true;
    return false;
  };

  const refKind = (node) => {
    const p = node.parent;
    if (ts.isCallExpression(p) && p.expression === node) return "call";
    if (ts.isNewExpression(p) && p.expression === node) return "call";
    if ((ts.isJsxOpeningElement(p) || ts.isJsxSelfClosingElement(p) || ts.isJsxClosingElement(p)) && p.tagName === node) return "jsx";
    return "ref";
  };

  const chainOps = (fromCall) => {
    // supabase.from('t').select(...).eq(...) — collect method names after .from(...)
    const ops = [];
    let n = fromCall;
    while (n.parent && ts.isPropertyAccessExpression(n.parent) && n.parent.expression === n) {
      ops.push(n.parent.name.text);
      n = n.parent.parent && ts.isCallExpression(n.parent.parent) ? n.parent.parent : n.parent;
    }
    return ops;
  };

  const visit = (node, owner) => {
    if (defOwners.has(node)) owner = defOwners.get(node);
    if (ts.isTypeNode(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isImportDeclaration(node)) return;

    if (ts.isIdentifier(node) && !isDeclName(node)) {
      const name = node.text;
      if (importLocals.has(name) || localDefs.has(name)) {
        const p = node.parent;
        const line = lineOf(node);
        const local = scoped.has(name) ? scopedLocal(name, line) : name;
        if (ts.isPropertyAccessExpression(p) && p.expression === node && importLocals.has(name)) {
          addRef({ owner, local, member: p.name.text, kind: refKind(p), line });
        } else if (!(owner === name && localDefs.has(name))) {
          addRef({ owner, local, kind: refKind(node), line });
        }
      }
    }

    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      const arg = node.arguments[0];
      if ((method === "from" || method === "rpc") && arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
        const target = node.expression.expression;
        const isStorage = ts.isPropertyAccessExpression(target) && target.name.text === "storage";
        if (!isStorage) {
          let schema;
          if (ts.isCallExpression(target) && ts.isPropertyAccessExpression(target.expression) && target.expression.name.text === "schema") {
            const s = target.arguments[0];
            if (s && ts.isStringLiteral(s)) schema = s.text;
          }
          if (method === "rpc") {
            facts.db.push({ owner, kind: "rpc", name: arg.text, op: "call", line: lineOf(node), ...(schema ? { schema } : {}) });
          } else {
            const ops = chainOps(node);
            const op = ops.find((o) => WRITE_OPS.has(o)) || "select";
            facts.db.push({ owner, kind: "table", name: arg.text, op, line: lineOf(node), ...(schema ? { schema } : {}) });
          }
        }
      }
    }

    // Dynamic import('x') and require('x') still make a file dependency.
    if (ts.isCallExpression(node) && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0]) && !handledDynamic.has(node) &&
      (node.expression.kind === K.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      facts.imports.push({ spec: node.arguments[0].text, names: [], dynamic: true });
    }

    ts.forEachChild(node, (c) => visit(c, owner));
  };
  for (const st of sf.statements) visit(st, "<module>");
  for (const r of pendingRefs) addRef(r);
  return facts;
}

/** Next.js App Router: app/**\/route.ts → API route, app/**\/page.tsx → page. */
export function routeOf(file) {
  const m = /(?:^|\/)app\/(?:(.*)\/)?(route|page)\.[cm]?[jt]sx?$/.exec(file);
  if (!m) return null;
  const segs = (m[1] || "").split("/").filter((s) => s && !/^\(.*\)$/.test(s) && !s.startsWith("@"));
  return { path: "/" + segs.join("/"), kind: m[2] === "route" ? "api" : "page" };
}

export const TEST_FILE = /(^|\/)(__tests__|__mocks__|tests?|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$/i;
