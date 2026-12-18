const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = __dirname;
const appsDir = path.join(root, 'apps');
const ALL_APPS = ['director', 'keys', 'lyrics', 'stream'];

const args = process.argv.slice(2);
const skipExe = args.includes('--no-exe');
const selected = args.filter((a) => ALL_APPS.includes(a));
const targets = selected.length > 0 ? selected : ALL_APPS;

function run(cmd, cwd) {
  console.log(`\n> [${path.basename(cwd)}] ${cmd}`);
  execSync(cmd, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' }
  });
}

function fixPackageJson(appPath, appName) {
  const pkgPath = path.join(appPath, 'package.json');
  if (!fs.existsSync(pkgPath)) return false;

  let raw = fs.readFileSync(pkgPath, 'utf8').replace(/^\uFEFF/, '');
  const pkg = JSON.parse(raw);

  if (!pkg.description) pkg.description = `Sanctum ${appName} desktop app`;
  if (!pkg.author) pkg.author = 'Sanctum Audio';
  if (pkg.dependencies && pkg.dependencies.spessasynth_lib) {
    pkg.dependencies.spessasynth_lib = '*';
  }

  // Fijar version exacta de Electron (quitar ^ o ~) para electron-builder
  let pinnedElectron = null;
  if (pkg.devDependencies && pkg.devDependencies.electron) {
    pinnedElectron = String(pkg.devDependencies.electron).replace(/^[\^~]/, '');
    pkg.devDependencies.electron = pinnedElectron;
  }
  if (pkg.dependencies && pkg.dependencies.electron) {
    pinnedElectron = String(pkg.dependencies.electron).replace(/^[\^~]/, '');
    pkg.dependencies.electron = pinnedElectron;
  }
  if (pinnedElectron) {
    pkg.build = pkg.build || {};
    pkg.build.electronVersion = pinnedElectron;
  }

  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  return true;
}

function applyAppPatches(appPath, appName) {
  console.log(`\n=== Preparando apps/${appName} ===`);
  fixPackageJson(appPath, appName);

  for (const cfg of ['tsconfig.json', 'postcss.config.js', 'tailwind.config.js']) {
    const p = path.join(appPath, cfg);
    if (fs.existsSync(p)) {
      const clean = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
      fs.writeFileSync(p, clean, 'utf8');
    }
  }
}

for (const appName of targets) {
  const appPath = path.join(appsDir, appName);
  if (!fs.existsSync(path.join(appPath, 'package.json'))) {
    console.log(`Saltando apps/${appName} (no tiene package.json)`);
    continue;
  }

  applyAppPatches(appPath, appName);
  run('npm run build', appPath);

  if (!skipExe) {
    run('npm run package:win', appPath);
  }
}

console.log('\nProceso terminado con exito.');