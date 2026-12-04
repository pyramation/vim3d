import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const output = new URL('../src/command-table.ts', import.meta.url);

export function generateCommands() {
  const markdown = readFileSync(new URL('../../../../docs/commands.md', import.meta.url), 'utf8');
  const header = '| Command | Also | Takes | Needs current | What it does |';
  const start = markdown.indexOf(header);
  if (start === -1) throw new Error('No command table in docs/commands.md');
  const [table] = markdown.slice(start).split('\n\n');
  const code = (cell) => Array.from(cell.matchAll(/`([^`]+)`/g), ([, value]) => value);
  const commands = table.split('\n').slice(2).map((row) => {
    const [, command, also, takes, needsCurrent] = row.split(/(?<!\\)\|/).map((cell) => cell.trim());
    const [name] = code(command);
    const [signature = ''] = code(takes);
    return {
      name,
      aliases: code(also),
      signature: signature.replaceAll('\\|', '|'),
      needsCurrent,
      checked: true,
    };
  });
  const legacy = markdown.match(/^Known but not part of the format \(not checked\): (.+)$/m);
  if (!commands.length || !legacy || commands.some(({ name }) => !name)) {
    throw new Error('Invalid command table in docs/commands.md');
  }
  for (const name of code(legacy[1])) {
    commands.push({ name, aliases: [], signature: '', needsCurrent: '', checked: false });
  }
  return [
    '// Generated from docs/commands.md by pnpm run commands.',
    "import type { CommandSpec } from './commands.js';",
    '',
    'export const commandTable: readonly CommandSpec[] = [',
    ...commands.map((command) => '  ' + JSON.stringify(command) + ','),
    '];',
    '',
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(output, generateCommands());
}
