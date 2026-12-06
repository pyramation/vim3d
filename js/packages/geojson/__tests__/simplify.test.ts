import { Position, simplifyLine } from '../src';

test('drops points within tolerance and keeps the endpoints', () => {
  const line: Position[] = [[0, 0], [1, 0.05], [2, -0.05], [3, 0], [3, 5]];
  expect(simplifyLine(line, 0.1)).toEqual([[0, 0], [3, 0], [3, 5]]);
});

test('keeps every point at zero tolerance', () => {
  const line: Position[] = [[0, 0], [1, 1], [2, 0]];
  expect(simplifyLine(line, 0)).toEqual(line);
});

test('keeps the elevation of kept points', () => {
  const line: Position[] = [[0, 0, 7], [1, 0, 8], [2, 0, 9]];
  expect(simplifyLine(line, 0.5)).toEqual([[0, 0, 7], [2, 0, 9]]);
});
