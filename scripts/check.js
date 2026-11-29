'use strict';
// Syntax-checks every Larpcord source file (used by CI and `npm run check`).
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIRS = ['src', 'scripts', 'tools'];
const files = [];
const roots = DIRS.map((d) => path.join(ROOT, d)).filter((d) => fs.existsSync(d));
for (const r of roots) (function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.js')) files.push(full);
  }
})(r);

let failed = 0;
for (const f of files) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (err) {
    failed++;
    console.error(`✗ ${path.relative(ROOT, f)}\n${String(err.stderr || err.message)}`);
  }
}
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
for (const asset of ['assets/icon.png', 'assets/icon.ico', 'discord/bootstrap/app_bootstrap/index.js', 'discord/core/app/index.js']) {
  if (!fs.existsSync(path.join(ROOT, asset))) { failed++; console.error(`✗ missing ${asset}`); }
}
console.log(`${files.length - failed}/${files.length} files OK · Larpcord ${pkg.version}`);
process.exit(failed ? 1 : 0);
