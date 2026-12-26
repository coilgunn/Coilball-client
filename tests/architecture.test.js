import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const GAME_JS = path.join(ROOT, 'game.js');
const MAX_LINES = 500;

function toPosixRel(absPath) {
  return path.relative(ROOT, absPath).split(path.sep).join('/');
}

function collectJsFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectJsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      results.push(full);
    }
  }
  return results.sort();
}

const SRC_FILES = collectJsFiles(SRC_DIR);
const ALL_FILES = [GAME_JS, ...SRC_FILES];

function stripComments(code) {
  let out = '';
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      while (i < n && code[i] !== '\n') i++;
      continue;
    }
    // Multi-line comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    // Single or double quoted string
    if (ch === "'" || ch === '"') {
      const quote = ch;
      out += ch;
      i++;
      while (i < n) {
        const c = code[i];
        out += c;
        if (c === '\\' && i + 1 < n) {
          out += code[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === quote) break;
      }
      continue;
    }
    // Template literal
    if (ch === '`') {
      out += ch;
      i++;
      while (i < n) {
        const c = code[i];
        out += c;
        if (c === '\\' && i + 1 < n) {
          out += code[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === '`') break;
      }
      continue;
    }

    out += ch;
    i++;
  }
  return out;
}

function stripCommentsAndStrings(code) {
  let out = '';
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];

    if (ch === '/' && next === '/') {
      while (i < n && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      out += '""';
      i++;
      while (i < n) {
        const c = code[i];
        if (c === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        i++;
        if (c === quote) break;
      }
      continue;
    }
    if (ch === '`') {
      out += '``';
      i++;
      while (i < n) {
        const c = code[i];
        if (c === '\\' && i + 1 < n) {
          i += 2;
          continue;
        }
        if (c === '\n') out += '\n';
        i++;
        if (c === '`') break;
      }
      continue;
    }

    out += ch;
    i++;
  }
  return out;
}

function extractRelativeRefs(codeNoComments) {
  const refs = [];
  // import ... from './x.js' | export ... from './x.js' | export * from './x.js'
  const fromRe = /\b(?:import|export)\b[^;'"]*?\bfrom\s*['"](\.[^'"]+)['"]/gs;
  for (const m of codeNoComments.matchAll(fromRe)) {
    refs.push(m[1]);
  }
  // side-effect import './x.js'
  const sideEffectRe = /\bimport\s*['"](\.[^'"]+)['"]/g;
  for (const m of codeNoComments.matchAll(sideEffectRe)) {
    refs.push(m[1]);
  }
  return [...new Set(refs)];
}

function parseExportEntries(specList) {
  const entries = [];
  for (const raw of specList.split(',')) {
    const part = raw.trim().replace(/^type\s+/, '');
    if (!part) continue;
    const asMatch = part.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
    if (asMatch) {
      entries.push({ local: asMatch[1], exported: asMatch[2] });
    } else if (/^[A-Za-z_$][\w$]*$/.test(part)) {
      entries.push({ local: part, exported: part });
    }
  }
  return entries;
}

function parseReExports(codeNoComments) {
  const named = [];
  const star = [];
  const starAs = [];

  const namedRe = /\bexport\s*\{([^}]*)\}\s*from\s*['"](\.[^'"]+)['"]/gs;
  for (const m of codeNoComments.matchAll(namedRe)) {
    named.push({
      specifier: m[2],
      entries: parseExportEntries(m[1])
    });
  }

  const starAsRe = /\bexport\s*\*\s*as\s+([A-Za-z_$][\w$]*)\s+from\s*['"](\.[^'"]+)['"]/g;
  for (const m of codeNoComments.matchAll(starAsRe)) {
    starAs.push({ exported: m[1], specifier: m[2] });
  }

  const starRe = /\bexport\s*\*\s*from\s*['"](\.[^'"]+)['"]/g;
  for (const m of codeNoComments.matchAll(starRe)) {
    star.push({ specifier: m[1] });
  }

  return { named, star, starAs };
}

function parseDeclaredExports(codeNoComments) {
  const exportsSet = new Set();

  // export async function foo | export function* foo | export class foo
  for (const m of codeNoComments.matchAll(/\bexport\s+(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/g)) {
    exportsSet.add(m[1]);
  }
  for (const m of codeNoComments.matchAll(/\bexport\s+class\s+([A-Za-z_$][\w$]*)/g)) {
    exportsSet.add(m[1]);
  }
  // export const/let/var foo = ...
  for (const m of codeNoComments.matchAll(/\bexport\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) {
    exportsSet.add(m[1]);
  }
  // export const { a, b: c } = ...
  for (const m of codeNoComments.matchAll(/\bexport\s+(?:const|let|var)\s*\{([^}]*)\}/gs)) {
    for (const raw of m[1].split(',')) {
      const part = raw.trim();
      if (!part) continue;
      const colon = part.match(/^[A-Za-z_$][\w$]*\s*:\s*([A-Za-z_$][\w$]*)/);
      if (colon) {
        exportsSet.add(colon[1]);
      } else {
        const id = part.match(/^([A-Za-z_$][\w$]*)/);
        if (id) exportsSet.add(id[1]);
      }
    }
  }
  // export default ...
  if (/\bexport\s+default\b/.test(codeNoComments)) {
    exportsSet.add('default');
  }
  // export { a, b as c } (NOT followed by from)
  for (const m of codeNoComments.matchAll(/\bexport\s*\{([^}]*)\}(?!\s*from\b)/gs)) {
    for (const entry of parseExportEntries(m[1])) {
      exportsSet.add(entry.exported);
    }
  }

  return exportsSet;
}

const fileSourceCache = new Map();
function readFileCached(absPath) {
  if (!fileSourceCache.has(absPath)) {
    const raw = fs.readFileSync(absPath, 'utf8');
    fileSourceCache.set(absPath, {
      raw,
      noComments: stripComments(raw),
      noCommentsNoStrings: stripCommentsAndStrings(raw)
    });
  }
  return fileSourceCache.get(absPath);
}

const exportResolutionCache = new Map();
function getResolvedExports(absPath, visiting = new Set()) {
  if (exportResolutionCache.has(absPath)) return exportResolutionCache.get(absPath);
  if (visiting.has(absPath)) return new Set();
  if (!fs.existsSync(absPath)) return new Set();

  visiting.add(absPath);
  const { noComments } = readFileCached(absPath);
  const result = parseDeclaredExports(noComments);
  const { named, star, starAs } = parseReExports(noComments);

  for (const item of starAs) {
    result.add(item.exported);
  }
  for (const item of named) {
    for (const entry of item.entries) {
      result.add(entry.exported);
    }
  }
  for (const item of star) {
    const target = path.resolve(path.dirname(absPath), item.specifier);
    for (const sym of getResolvedExports(target, visiting)) {
      if (sym !== 'default') result.add(sym);
    }
  }

  visiting.delete(absPath);
  exportResolutionCache.set(absPath, result);
  return result;
}

function findSccs(nodes, adj) {
  let index = 0;
  const stack = [];
  const onStack = new Set();
  const indices = new Map();
  const lowlinks = new Map();
  const sccs = [];

  function strongConnect(v) {
    indices.set(v, index);
    lowlinks.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);

    for (const w of adj.get(v) || []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlinks.set(v, Math.min(lowlinks.get(v), lowlinks.get(w)));
      } else if (onStack.has(w)) {
        lowlinks.set(v, Math.min(lowlinks.get(v), indices.get(w)));
      }
    }

    if (lowlinks.get(v) === indices.get(v)) {
      const scc = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        scc.push(w);
      } while (w !== v);
      sccs.push(scc.sort());
    }
  }

  for (const v of nodes) {
    if (!indices.has(v)) strongConnect(v);
  }

  return sccs;
}

function getModuleGroup(relPath) {
  if (relPath === 'game.js') return 'game.js';
  const m = relPath.match(/^src\/([^/]+?)(?:\.js|\/)/);
  return m ? m[1] : relPath;
}

test('1. Tous les imports/exports relatifs dans game.js et src/**/*.js existent', () => {
  const missing = [];
  for (const file of ALL_FILES) {
    const { noComments } = readFileCached(file);
    const refs = extractRelativeRefs(noComments);
    for (const ref of refs) {
      const target = path.resolve(path.dirname(file), ref);
      if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
        missing.push(`${toPosixRel(file)} -> ${ref}`);
      }
    }
  }
  assert.deepEqual(
    missing,
    [],
    `Imports/exports relatifs introuvables :\n${missing.join('\n')}`
  );
});

test('2. Inventaire des cycles d’imports (fichiers & dossiers src/<module>/)', () => {
  const fileAdj = new Map();
  const relFiles = ALL_FILES.map(toPosixRel);

  for (const file of ALL_FILES) {
    const rel = toPosixRel(file);
    const { noComments } = readFileCached(file);
    const deps = new Set();
    for (const ref of extractRelativeRefs(noComments)) {
      const target = path.resolve(path.dirname(file), ref);
      if (fs.existsSync(target)) {
        deps.add(toPosixRel(target));
      }
    }
    fileAdj.set(rel, deps);
  }

  const fileSccs = findSccs(relFiles, fileAdj).filter(
    (scc) => scc.length > 1 || (fileAdj.get(scc[0])?.has(scc[0]) ?? false)
  );

  const intraCycles = [];
  const interCycles = [];
  for (const scc of fileSccs) {
    const groups = new Set(scc.map(getModuleGroup));
    if (groups.size === 1) {
      intraCycles.push({ module: [...groups][0], files: scc });
    } else {
      interCycles.push({ modules: [...groups].sort(), files: scc });
    }
  }

  // Module-level dependency graph (collapsing src/<mod>.js + src/<mod>/**)
  const modNodes = [...new Set(relFiles.map(getModuleGroup))].sort();
  const modAdj = new Map(modNodes.map((m) => [m, new Set()]));
  for (const [from, deps] of fileAdj.entries()) {
    const fromMod = getModuleGroup(from);
    for (const to of deps) {
      const toMod = getModuleGroup(to);
      if (fromMod !== toMod) {
        modAdj.get(fromMod).add(toMod);
      }
    }
  }
  const modCycles = findSccs(modNodes, modAdj).filter((scc) => scc.length > 1);

  console.log(
    `[arch] Cycles fichiers intra-module: ${intraCycles.length}, inter-dossiers: ${interCycles.length}, cycles modules src/<module>: ${modCycles.length}`
  );
  for (const c of intraCycles) {
    console.log(`  [intra:${c.module}] ${c.files.join(' <-> ')}`);
  }
  for (const c of interCycles) {
    console.log(`  [inter:${c.modules.join(',')}] ${c.files.join(' <-> ')}`);
  }
  for (const c of modCycles) {
    console.log(`  [module-cycle] ${c.join(' <-> ')}`);
  }

  const KNOWN_INTRA_MODULE_SCCS = {
    render3d: 'src/render3d/ball_fx.js <-> src/render3d/player_mesh.js <-> src/render3d/scene.js',
    net: 'src/net/handlers_game.js <-> src/net/handlers_lobby.js <-> src/net/lobby_ui.js <-> src/net/peer.js <-> src/net/session.js <-> src/net/sync.js <-> src/net/transport.js',
    modes: 'src/modes/prep.js <-> src/modes/prep_actions.js <-> src/modes/round.js <-> src/modes/shop_ui.js <-> src/modes/tutorial_flow.js <-> src/modes/tutorial_steps.js'
  };

  assert.equal(
    interCycles.length,
    0,
    `Cycles inter-dossiers détectés (${interCycles.length}) :\n${interCycles.map((c) => `  [${c.modules.join(', ')}] ${c.files.join(' <-> ')}`).join('\n')}`
  );
  const unexpectedIntraCycles = intraCycles.filter(
    (c) => KNOWN_INTRA_MODULE_SCCS[c.module] !== c.files.join(' <-> ')
  );
  assert.equal(
    unexpectedIntraCycles.length,
    0,
    `Nouveaux cycles fichiers intra-module (ou extension de SCC existant) détectés (${unexpectedIntraCycles.length}) :\n${unexpectedIntraCycles.map((c) => `  [${c.module}] ${c.files.join(' <-> ')}`).join('\n')}`
  );
  assert.equal(
    modCycles.length,
    0,
    `Cycles entre dossiers src/<module>/ détectés (${modCycles.length}) :\n${modCycles.map((c) => `  ${c.join(' <-> ')}`).join('\n')}`
  );
});

test('3. Cohérence des barrels src/*.js (dont src/ui.js et src/world.js)', () => {
  const barrels = SRC_FILES.filter((f) => path.dirname(f) === SRC_DIR);
  const errors = [];

  for (const barrel of barrels) {
    const barrelRel = toPosixRel(barrel);
    const { noComments } = readFileCached(barrel);
    const { named, star, starAs } = parseReExports(noComments);

    for (const item of [...named, ...star, ...starAs]) {
      const target = path.resolve(path.dirname(barrel), item.specifier);
      if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
        errors.push(`${barrelRel}: cible absente -> ${item.specifier}`);
        continue;
      }
      if (item.entries) {
        const exported = getResolvedExports(target);
        for (const entry of item.entries) {
          if (!exported.has(entry.local)) {
            errors.push(
              `${barrelRel}: symbole '${entry.local}' non exporté par ${item.specifier}`
            );
          }
        }
      }
    }
  }

  assert.deepEqual(
    errors,
    [],
    `Incohérences dans les barrels src/*.js :\n${errors.join('\n')}`
  );
});

test('4. Cohérence ctx.api (assignations game.js + src/**/*.js vs usages)', () => {
  const assigned = new Set();

  // Object.assign(ctx.api, { ... }) in game.js (and any src file if present)
  for (const file of ALL_FILES) {
    const { noCommentsNoStrings } = readFileCached(file);
    for (const m of noCommentsNoStrings.matchAll(/Object\.assign\s*\(\s*ctx\.api\s*,\s*\{([^}]*)\}\s*\)/gs)) {
      const body = m[1];
      for (const raw of body.split(',')) {
        const part = raw.trim();
        if (!part) continue;
        // key: val OR shorthand key
        const kv = part.match(/^([A-Za-z_$][\w$]*)\s*:/);
        if (kv) {
          assigned.add(kv[1]);
        } else {
          const sh = part.match(/^([A-Za-z_$][\w$]*)$/);
          if (sh) assigned.add(sh[1]);
        }
      }
    }

    // Direct assignments: ctx.api.<sym> = ...
    for (const m of noCommentsNoStrings.matchAll(/\bctx\.api\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)) {
      assigned.add(m[1]);
    }
  }

  const used = new Map();
  for (const file of ALL_FILES) {
    const rel = toPosixRel(file);
    const { noCommentsNoStrings } = readFileCached(file);
    for (const m of noCommentsNoStrings.matchAll(/\bctx\.api\.([A-Za-z_$][\w$]*)\b/g)) {
      const sym = m[1];
      // Skip if this exact match is the LHS of a direct assignment
      const after = noCommentsNoStrings.slice(m.index + m[0].length);
      if (/^\s*=(?!=)/.test(after)) continue;
      if (!used.has(sym)) used.set(sym, new Set());
      used.get(sym).add(rel);
    }
  }

  const missingAssignments = [];
  for (const [sym, files] of [...used.entries()].sort()) {
    if (!assigned.has(sym)) {
      missingAssignments.push(`ctx.api.${sym} (utilisé dans: ${[...files].sort().join(', ')})`);
    }
  }

  const unusedAssignments = [...assigned].filter((sym) => !used.has(sym)).sort();
  console.log(
    `[arch] ctx.api assignés: ${assigned.size}, utilisés: ${used.size}, jamais assignés: ${missingAssignments.length}, assignés mais non appelés via ctx.api: ${unusedAssignments.length}`
  );
  if (unusedAssignments.length > 0) {
    console.log(`  [ctx.api unused] ${unusedAssignments.join(', ')}`);
  }

  assert.deepEqual(
    missingAssignments,
    [],
    `Méthodes/propriétés ctx.api utilisées mais jamais assignées :\n${missingAssignments.join('\n')}`
  );
});

test(`5. Garde de taille : aucun fichier src/**/*.js ne dépasse ${MAX_LINES} lignes`, () => {
  const oversized = [];
  let maxFound = { file: '', lines: 0 };

  for (const file of SRC_FILES) {
    const raw = fs.readFileSync(file, 'utf8');
    // Count lines cleanly (handle trailing newline)
    const lines = raw.length === 0 ? 0 : raw.split(/\r?\n/).length - (raw.endsWith('\n') ? 1 : 0);
    if (lines > maxFound.lines) {
      maxFound = { file: toPosixRel(file), lines };
    }
    if (lines > MAX_LINES) {
      oversized.push(`${toPosixRel(file)} (${lines} lignes > ${MAX_LINES})`);
    }
  }

  console.log(
    `[arch] ${SRC_FILES.length} fichiers src/**/*.js scannés ; plus gros : ${maxFound.file} (${maxFound.lines} lignes)`
  );

  assert.deepEqual(
    oversized,
    [],
    `Fichiers dépassant ${MAX_LINES} lignes :\n${oversized.join('\n')}`
  );
});
