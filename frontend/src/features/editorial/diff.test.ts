import { describe, expect, it } from 'vitest';

import { lineChanges } from './diff';
import { findQuote } from './highlight';

describe('the editors’ version beside the author’s', () => {
  it('marks only the lines that differ', () => {
    expect(lineChanges('Тиха ніч\nстарий дах\nкінець', 'Тиха ніч\nстарі дахи\nкінець')).toEqual([
      { kind: 'same', text: 'Тиха ніч' },
      { kind: 'removed', text: 'старий дах' },
      { kind: 'added', text: 'старі дахи' },
      { kind: 'same', text: 'кінець' },
    ]);
  });

  it('keeps an added line apart from what was there', () => {
    expect(lineChanges('а', 'а\nб').map((change) => change.kind)).toEqual(['same', 'added']);
  });
});

describe('the quoted lines in the text', () => {
  it('are found across marks and line breaks', () => {
    const text = document.createElement('div');
    text.innerHTML = '<p>Тихий <b>вечір</b></p><p>пада на дахи</p>';
    expect(findQuote(text, 'вечір\nпада')?.toString()).toBe('вечірпада');
    expect(findQuote(text, 'ранок')).toBeNull();
  });
});
