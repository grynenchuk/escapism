import '@testing-library/jest-dom/vitest';

import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// jsdom has no layout, so it cannot scroll.
window.scrollTo = vi.fn();

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset['theme'];
});

// Pages are loaded on first use; on a cold start that can take longer than the default second.
configure({ asyncUtilTimeout: 5000 });
