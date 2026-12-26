import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function runStep(label, cmd, args) {
  console.log(`\n[verify] ${label}...`);
  const res = spawnSync(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    shell: false,
  });
  if (res.status !== 0) {
    console.error(`[verify] ECHEC : ${label} (code ${res.status ?? 1})`);
    process.exit(res.status ?? 1);
  }
}

function checkDomIds() {
  console.log('\n[verify] Vérification cohérence IDs DOM (index.html vs game.js + src/**/*.js)...');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const htmlIds = new Set([...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)].map((m) => m[1]));
  const verifiedDynamicIds = new Set([]);

  const jsFiles = [path.join(root, 'game.js')];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) jsFiles.push(full);
    }
  };
  walk(path.join(root, 'src'));

  const missing = [];
  for (const file of jsFiles) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/getElementById\(\s*["']([^"']+)["']\s*\)/g)) {
      const id = m[1];
      if (!htmlIds.has(id) && !verifiedDynamicIds.has(id)) {
        missing.push(`${path.relative(root, file)}: #${id}`);
      }
    }
  }

  if (missing.length > 0) {
    console.error('[verify] ECHEC : IDs DOM manquants dans index.html :');
    for (const item of missing) console.error('  - ' + item);
    process.exit(1);
  }
  console.log(`[verify] OK : ${htmlIds.size} IDs HTML vérifiés, 0 référence cassée.`);
}

// 1) Build dist/
runStep('Build (node build.mjs)', process.execPath, ['build.mjs']);

// 2) Syntaxe du bundle dist/game.js
runStep('Syntax check (node --check dist/game.js)', process.execPath, ['--check', 'dist/game.js']);

// 3) Cohérence des IDs DOM
checkDomIds();

// 4) Suite de tests Node
const testFiles = fs
  .readdirSync(path.join(root, 'tests'))
  .filter((f) => f.endsWith('.test.js'))
  .sort()
  .map((f) => path.join('tests', f));
runStep('Tests unitaires (node --test)', process.execPath, ['--test', ...testFiles]);

console.log('\n[verify] TOUTES LES VÉRIFICATIONS SONT AU VERT.');
