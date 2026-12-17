// Copies the scenes, models, textures and channels to dist/files/ as plain files, with an index of them.
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../cpp/', import.meta.url));
const out = fileURLToPath(new URL('../dist/files/', import.meta.url));
rmSync(out, { recursive: true, force: true });
const list = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else list.push(relative(root, path).split('\\').join('/'));
  }
};
for (const dir of ['scenes', 'objects', 'textures', 'Channels']) walk(join(root, dir));
list.sort();
for (const file of list) {
  mkdirSync(join(out, file, '..'), { recursive: true });
  cpSync(join(root, file), join(out, file));
}
writeFileSync(join(out, 'index.json'), JSON.stringify(list, null, 2) + '\n');
console.log(`dist/files: ${list.length} files`);
