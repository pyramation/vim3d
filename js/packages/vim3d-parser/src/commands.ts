import { commandTable } from './command-table.js';

export interface CommandSpec {
  readonly name: string;
  readonly aliases: readonly string[];
  readonly signature: string;
  readonly needsCurrent: string;
  readonly checked: boolean;
}

const commands = new Map<string, CommandSpec>();
for (const command of commandTable) {
  for (const name of [command.name, ...command.aliases]) commands.set(name, command);
}

export function findCommand(word: string): CommandSpec | undefined {
  return commands.get(word);
}

export { commandTable };
