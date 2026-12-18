const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const env = {
  ...process.env,
  CSC_IDENTITY_AUTO_DISCOVERY: 'false',
  VITE_API_URL: 'https://sanctum-audio-api.onrender.com',
};

const semitoneFnTS = `
export function calculateSemitoneShift(fromKey: string, toKey: string): number {
  const keys = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const a = keys.indexOf(fromKey);
  const b = keys.indexOf(toKey);
  if (a < 0 || b < 0) return 0;
  let diff = b - a;
  if (diff > 6) diff -= 12;
  if (diff < -6) diff += 12;
  return diff;
}
`;

const semitoneFnJS = `
export function calculateSemitoneShift(fromKey, toKey) {
  const keys = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const a = keys.indexOf(fromKey);
  const b = keys.indexOf(toKey);
  if (a < 0 || b < 0) return 0;
  let diff = b - a;
  if (diff > 6) diff -= 12;
  if (diff < -6) diff += 12;
  return diff;
}
`;

try {
  console.log('1. Verificando @sanctum/shared...');
  const sharedSrc = path.join(__dirname, 'packages', 'shared', 'src', 'index.ts');
  let code = fs.readFileSync(sharedSrc, 'utf8');
  if (!code.includes('calculateSemitoneShift')) {
    fs.writeFileSync(sharedSrc, code + semitoneFnTS, 'utf8');
  }

  console.log('2. Compilando @sanctum/shared en formato ES Module...');
  execSync('npx tsc -p packages/shared/tsconfig.json --module esnext --moduleResolution bundler --target es2022 --outDir packages/shared/dist', {
    stdio: 'inherit',
    env,
  });

  // VerificaciÃ³n directa del archivo compilado que lee Vite
  const sharedDist = path.join(__dirname, 'packages', 'shared', 'dist', 'index.js');
  let distCode = fs.readFileSync(sharedDist, 'utf8');
  if (!distCode.includes('export function calculateSemitoneShift')) {
    fs.writeFileSync(sharedDist, distCode + semitoneFnJS, 'utf8');
  }

  console.log('3. Compilando @sanctum/audio-core y Sanctum Director...');
  execSync('npm run build --workspace=@sanctum/audio-core', { stdio: 'inherit', env });
  execSync('npm run build --workspace=apps/director', { stdio: 'inherit', env });

  console.log('4. Corrigiendo rutas en dist/index.html para Electron...');
  const indexPath = path.join(__dirname, 'apps', 'director', 'dist', 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  html = html.replace(/(src|href)="\//g, '$1="./');
  fs.writeFileSync(indexPath, html, 'utf8');

  console.log('5. Generando el instalador .exe...');
  execSync('npm --workspace=apps/director run package:win', { stdio: 'inherit', env });

  console.log('\nListo. Tu .exe estÃ¡ en: apps\\director\\release');
} catch (error) {
  console.error('\nError durante la compilaciÃ³n:', error.message);
  process.exit(1);
}
