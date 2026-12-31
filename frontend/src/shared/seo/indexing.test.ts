import { describe, expect, it } from 'vitest';

import { dropServerHead, isIndexable } from './indexing';

describe('indexing', () => {
  it('lists only the public pages', () => {
    for (const path of [
      '/',
      '/read',
      '/read/poetry-love',
      '/works/a',
      '/works/a/chapters/2',
      '/events/e/',
      '/contests',
      '/publish',
      '/privacy',
      '/terms',
      '/delete-account',
    ]) {
      expect(isIndexable(path), path).toBe(true);
    }
    for (const path of ['/account', '/messages/1', '/events/new', '/events/e/edit', '/nope']) {
      expect(isIndexable(path), path).toBe(false);
    }
  });

  it('removes the server tags except robots', () => {
    document.head.innerHTML =
      '<title data-seo>A</title><meta data-seo name="description" content="b">' +
      '<meta data-seo name="robots" content="noindex">';
    dropServerHead();
    expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(1);
    expect(document.head.querySelector('title')).toBeNull();
    document.head.innerHTML = '';
  });
});
