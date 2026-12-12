'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const projectRoot = path.resolve(__dirname, '..');
const task = process.argv[2];
const versionPattern = /^v?(\d+)(?:\.|$)/;

function addNodeCandidate(candidates, value) {
  if (value && value.toLowerCase().endsWith('node.exe')) candidates.push(value);
}

const candidates = [process.execPath];
const roots = [
  process.env.NVM_HOME,
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Author Software', 'nvm'),
  process.env.APPDATA && path.join(process.env.APPDATA, 'nvm'),
  process.env.PROGRAMDATA && path.join(process.env.PROGRAMDATA, 'nvm'),
  'C:\\Program Files\\nodejs',
];

for (const root of roots.filter(Boolean)) {
  addNodeCandidate(candidates, path.join(root, 'node.exe'));
  addNodeCandidate(candidates, path.join(root, '.nodejs', 'node.exe'));

  for (const installRoot of [path.join(root, 'installs'), root]) {
    if (!fs.existsSync(installRoot)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(installRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && versionPattern.test(entry.name))
        .sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }));
    } catch (_) {
      continue;
    }
    for (const entry of entries) {
      addNodeCandidate(candidates, path.join(installRoot, entry.name, 'node.exe'));
    }
  }
}

for (const entry of (process.env.PATH || '').split(path.delimiter)) {
  if (entry) addNodeCandidate(candidates, path.join(entry.replace(/^"|"$/g, ''), 'node.exe'));
}

const uniqueCandidates = [...new Set(candidates.map((candidate) => path.resolve(candidate)))];
let nodeExecutable;

for (const candidate of uniqueCandidates) {
  if (!fs.existsSync(candidate)) continue;
  const result = spawnSync(candidate, ['--version'], { encoding: 'utf8', windowsHide: true });
  const match = result.stdout && result.stdout.trim().match(/^v?(\d+)/);
  if (result.status === 0 && match && Number(match[1]) >= 20) {
    nodeExecutable = candidate;
    break;
  }
}

if (!nodeExecutable) {
  console.error('Este backend requiere Node.js 20 o superior.');
  console.error('Instala Node 24 o configura NVM; npm run build y npm start seleccionarán esa versión automáticamente.');
  process.exit(1);
}

const nodeDirectory = path.dirname(nodeExecutable);
const environment = {
  ...process.env,
  PATH: nodeDirectory + path.delimiter + (process.env.PATH || ''),
};

function runNode(args) {
  const result = spawnSync(nodeExecutable, args, {
    cwd: projectRoot,
    env: environment,
    stdio: 'inherit',
    windowsHide: false,
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  process.exit(result.status === null ? 1 : result.status);
}

if (task === 'clean') {
  fs.rmSync(path.join(projectRoot, 'dist'), { recursive: true, force: true });
  process.exit(0);
}

if (task === 'build') {
  fs.rmSync(path.join(projectRoot, 'dist'), { recursive: true, force: true });
  runNode([path.join(projectRoot, 'node_modules', 'typescript', 'bin', 'tsc'), ...process.argv.slice(3)]);
}

if (task === 'start') {
  const mainFile = path.join(projectRoot, 'dist', 'main.js');
  if (!fs.existsSync(mainFile)) {
    console.error('No existe dist/main.js. Ejecuta primero: npm run build');
    process.exit(1);
  }
  runNode([mainFile, ...process.argv.slice(3)]);
}

if (task === 'test') {
  fs.rmSync(path.join(projectRoot, 'dist'), { recursive: true, force: true });
  const compiler = spawnSync(nodeExecutable, [path.join(projectRoot, 'node_modules', 'typescript', 'bin', 'tsc')], {
    cwd: projectRoot,
    env: environment,
    stdio: 'inherit',
  });
  if (compiler.error || compiler.status !== 0) process.exit(compiler.status || 1);

  const testDirectory = path.join(projectRoot, 'test');
  const testFiles = fs.existsSync(testDirectory)
    ? fs.readdirSync(testDirectory).filter((name) => name.endsWith('.test.cjs')).map((name) => path.join(testDirectory, name))
    : [];
  if (testFiles.length === 0) {
    console.error('No se encontraron archivos *.test.cjs en backend/test.');
    process.exit(1);
  }
  runNode(['--test', ...testFiles, ...process.argv.slice(3)]);
}

if (task === 'seed:demo') {
  runNode([path.join(projectRoot, 'scripts', 'seed-demo.cjs'), ...process.argv.slice(3)]);
}

console.error('Comando backend desconocido: ' + (task || '(vacío)'));
process.exit(1);
