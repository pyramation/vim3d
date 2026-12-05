import { parse } from './grammar/generated/parser.js';

export function byteString(bytes: Uint8Array): string {
  let result = '';
  for (const byte of bytes) result += String.fromCharCode(byte);
  return result;
}

export function tokenize(line: string | Uint8Array) {
  return parse(typeof line === 'string' ? line : byteString(line), { startRule: 'Words' });
}

export function words(line: string | Uint8Array): string[] {
  return tokenize(line).map(({ text }) => text);
}
