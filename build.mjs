import fs from 'node:fs';
import * as esbuild from 'esbuild';

const STATIC_FILES = ['index.html', 'style.css', 'three.min.js', 'peerjs.min.js', 'manifest.json'];

fs.mkdirSync('dist', { recursive: true });
fs.rmSync('dist/src', { recursive: true, force: true });

for (const file of STATIC_FILES) {
  fs.copyFileSync(file, `dist/${file}`);
}

const MODELS_DIR = 'assets/models';
if (fs.existsSync(MODELS_DIR)) {
  const outModelsDir = 'dist/assets/models';
  fs.rmSync(outModelsDir, { recursive: true, force: true });
  fs.mkdirSync(outModelsDir, { recursive: true });
  for (const entry of fs.readdirSync(MODELS_DIR)) {
    if (entry.toLowerCase().endsWith('.glb')) {
      fs.copyFileSync(`${MODELS_DIR}/${entry}`, `${outModelsDir}/${entry}`);
    }
  }
}

await esbuild.build({
  entryPoints: ['game.js'],
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['es2020'],
  outfile: 'dist/game.js'
});
