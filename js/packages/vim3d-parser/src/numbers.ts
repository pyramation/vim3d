const integerPattern = /^[ \t\r\n\v\f]*[+-]?[0-9]+$/;
const floatPattern = /^[ \t\r\n\v\f]*[+-]?(?:(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|0x(?:[\da-f]+\.?[\da-f]*|\.[\da-f]+)(?:p[+-]?\d+)?|inf(?:inity)?|nan(?:\([\da-z_]*\))?)$/i;

export function isInteger(word: string): boolean {
  return integerPattern.test(word);
}

export function isFloat(word: string): boolean {
  return floatPattern.test(word);
}
