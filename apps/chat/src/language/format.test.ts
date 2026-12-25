import { expect, test } from 'vitest';
import { fileSize, stopwatch, timeLeft } from './format.ts';

const MINUTE = 60_000;

test('the time left is rounded up and never reaches zero', () => {
  expect(timeLeft(24 * 60 * MINUTE)).toBe('24 h');
  expect(timeLeft(2.5 * 60 * MINUTE)).toBe('3 h');
  expect(timeLeft(119.5 * MINUTE)).toBe('120 min');
  expect(timeLeft(10)).toBe('1 min');
  expect(timeLeft(-5)).toBe('1 min');
});

test('a call counts minutes and only then hours', () => {
  expect(stopwatch(7000)).toBe('0:07');
  expect(stopwatch(187_000)).toBe('3:07');
  expect(stopwatch(3_661_000)).toBe('1:01:01');
});

test('sizes are short', () => {
  expect(fileSize(0, 'en')).toBe('0 B');
  expect(fileSize(900, 'en')).toBe('900 B');
  expect(fileSize(1536, 'pt-BR')).toBe('1,5 KB');
  expect(fileSize(100 * 1024 * 1024, 'en')).toBe('100 MB');
});
