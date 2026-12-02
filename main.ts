// MONSOON GP — entry program (Node 22, standard library only).
// The game is game/ (static files: index.html + game.js, no network, no build
// step) and the screenshots are screenshots/. This program copies both into
// /output and writes /output/dossier.json with the vendored make.fun library,
// exactly as the bounty rules ask. Outside the grader, MAKEFUN_OUTPUT_DIR
// stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The bounty judges the game from its screenshots: refuse a handover with
// fewer than 3 or more than 4 of them instead of writing a bad dossier.
import { readdirSync } from 'node:fs';
const shots = readdirSync(join(here, 'screenshots')).filter(n => !n.startsWith('.'));
if (shots.length < 3 || shots.length > 4) {
  console.error(`main.ts: screenshots/ holds ${shots.length} images, the bounty wants 3 or 4`);
  process.exitCode = 1;
  process.exit(1);
}

// The scorer's own caps: text_max_bytes shapes the dossier bytes; the others
// refuse an entry the scorer would refuse (more than 4 screenshots or one
// over 256 KiB; more than 993 files in game/ or 48 MiB of game files in all).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('MONSOON GP handed in: game/ + screenshots/ + dossier.json -> ' + out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('main.ts: no dossier.json written: ' + err.message);
  process.exitCode = 1;
}
