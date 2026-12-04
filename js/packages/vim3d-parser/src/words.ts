function blank(char: string): boolean {
  return char === ' ' || char === '\t' || char === '\r' || char === '\n';
}

export function byteString(bytes: Uint8Array): string {
  let result = '';
  for (const byte of bytes) result += String.fromCharCode(byte);
  return result;
}

export function words(line: string | Uint8Array): string[] {
  const text = typeof line === 'string' ? line : byteString(line);
  const result: string[] = [];
  let at = 0;
  while (text[at] === ' ' || text[at] === '\t' || text[at] === ':') at++;
  while (at < text.length) {
    if (blank(text[at])) {
      at++;
    } else if (text[at] === '#') {
      break;
    } else if (text[at] === '"') {
      const start = ++at;
      while (at < text.length && text[at] !== '"') at++;
      result.push(text.slice(start, at));
      at++;
    } else {
      const start = at++;
      while (at < text.length && !blank(text[at])) at++;
      result.push(text.slice(start, at));
    }
  }
  return result;
}
