import { expect, test } from 'vitest';
import { isOnlyEmoji, splitLinks } from './rich-text.tsx';

test('an address ends before punctuation and before what turns the text around', () => {
  expect(splitLinks('veja https://exemplo.org/a?b=1, ok')).toEqual([
    'veja ',
    'https://exemplo.org/a?b=1',
    ', ok',
  ]);
  expect(splitLinks('https://exemplo.org/\u202egro.ocnab')[1]).toBe('https://exemplo.org/');
  expect(splitLinks('javascript:alert(1)')).toHaveLength(1);
});

test('up to three emoji alone are shown large', () => {
  for (const text of ['😀', '❤️', '👍🏽', '👩‍👩‍👧', '🎉 🎉 🎉'])
    expect(isOnlyEmoji(text), text).toBe(true);
  for (const text of ['', 'oi', '3', '#', '😀 oi', '😀😀😀😀 x'])
    expect(isOnlyEmoji(text), text).toBe(false);
});
