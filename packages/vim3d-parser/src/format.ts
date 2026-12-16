import type { ExpansionResult, Problem } from './expand.js';

export interface FormattedOutput {
  stdout: string;
  stderr: string;
  exitCode: 0 | 2;
}

function formatProblems(problems: readonly Problem[]): string {
  return problems.map(({ file, line, message }) => `${file}${line ? ':' + line : ''}: ${message}\n`).join('');
}

export function formatExpand({ lines, problems }: ExpansionResult): FormattedOutput {
  return {
    stdout: lines.map(({ file, line, words }) => `${file}:${line}\t${words.join('\t')}\n`).join(''),
    stderr: formatProblems(problems),
    exitCode: problems.length ? 2 : 0,
  };
}

export function formatCheck(path: string, problems: readonly Problem[]): FormattedOutput {
  const count = problems.length;
  if (!count) return { stdout: `${path}: fine\n`, stderr: '', exitCode: 0 };
  const summary = problems[0].line === 0 ? '' : `${path}: ${count} problem${count === 1 ? '' : 's'}\n`;
  return { stdout: '', stderr: formatProblems(problems) + summary, exitCode: 2 };
}
