#!/usr/bin/env node
// The starter's four commands. Each runs Vim3D's command-line tool on a scene in scenes/:
//
//   node vim3d.mjs list                     the scenes, and what each one is
//   node vim3d.mjs check [name]             compile a scene (or every scene) and report what is wrong with it
//   node vim3d.mjs view <name>              open it in a browser; it redraws when the file is saved
//   node vim3d.mjs render <name> [flags]    write out/<name>.png (flags go to `vim3d-cli render`)
//
// The tool is @vim3d/cli where this folder has it installed, or the one built in the checkout this folder is in.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), scenes = join(here, 'scenes');

function tool() {
  try { return createRequire(import.meta.url).resolve('@vim3d/cli/cli.js'); } catch { /* not installed here */ }
  const built = resolve(here, '../packages/cli/dist/cli.js');
  if (existsSync(built)) return built;
  throw new Error('Vim3D is not here. From the Vim3D repository root, build it first:\n  pnpm install && pnpm --filter "@vim3d/cli..." -r build');
}

/** A browser to render with: $CHROME, or Chrome or Chromium where they are usually installed. */
function browser() {
  const places = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
    'google-chrome', 'chromium', 'chromium-browser'];
  const found = places.find(place => place && (place.includes('/') ? existsSync(place) : spawnSync(place, ['--version']).status === 0));
  if (!found) throw new Error('No browser to render with. Set CHROME to a Chrome or Chromium executable.');
  return found;
}

const names = () => readdirSync(scenes).filter(file => file.endsWith('.vim3d')).map(file => file.slice(0, -6)).sort();
/** What a scene says it is: its first comment. */
const about = name => (/^# (.+)$/m.exec(readFileSync(join(scenes, name + '.vim3d'), 'utf8')) ?? [])[1] ?? '';
function scene(name) {
  if (!name) throw new Error('Which scene? One of: ' + names().join(', '));
  const file = join(scenes, name.replace(/\.vim3d$/, '') + '.vim3d');
  if (!existsSync(file)) throw new Error(`No scene ${name}. There is: ${names().join(', ')}`);
  return file;
}
const run = (args, quiet = false) => execFileSync(process.execPath, [tool(), ...args], { stdio: quiet ? 'pipe' : 'inherit' });

const [command, name, ...rest] = process.argv.slice(2);
try {
  if (command === 'list' || !command) {
    for (const each of names()) console.log(each.padEnd(16) + about(each));
    if (!command) console.log('\nnode vim3d.mjs check [name] | view <name> | render <name>');
  } else if (command === 'check') {
    let bad = 0;
    for (const each of name ? [name] : names()) {
      const result = spawnSync(process.execPath, [tool(), 'check', scene(each)], { encoding: 'utf8' });
      console.log((result.status === 0 ? 'ok    ' : 'WRONG ') + each + (result.status === 0 ? '' : '\n' + (result.stderr || result.stdout).trim()));
      if (result.status !== 0) bad++;
    }
    process.exitCode = bad ? 1 : 0;
  } else if (command === 'view') {
    run(['view', scene(name), ...rest]);
  } else if (command === 'render') {
    const out = join(here, 'out'), work = mkdtempSync(join(tmpdir(), 'vim3d-starter-'));
    mkdirSync(out, { recursive: true });
    const many = rest.includes('--frames') || rest.includes('--t');
    run(['render', scene(name), ...(many ? [] : ['--frames', '0-0']), '--out', many ? join(out, name) : work, '--ao', '--shadow-map-size', '4096', '--browser', browser(), ...rest]);
    if (many) console.log(join(out, name));
    else {
      renameSync(join(work, readdirSync(work).find(file => file.endsWith('.png'))), join(out, name + '.png'));
      console.log(join(out, name + '.png'));
    }
    rmSync(work, { recursive: true, force: true });
  } else throw new Error(`No command ${command}. There is: list, check, view, render`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
