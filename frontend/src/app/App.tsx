import { QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';

import { AppearanceSync } from '@/features/economy/AppearanceSync';
import { isSmooth } from '@/shared/lib/smooth';

import { createQueryClient } from './queryClient';
import { routes } from './routes';

// Every link and redirect goes through the router, so pages cross-fade without each link asking for it.
function createRouter() {
  const router = createBrowserRouter(routes);
  const navigate = router.navigate.bind(router);
  router.navigate = ((to, options) => {
    if (typeof to === 'number') return navigate(to);
    // Nothing to fade: the address stays as it is, or a search box is rewriting it letter by letter.
    const unchanged = typeof to === 'string' && to.replace(/^\?$/, '') === window.location.search;
    const typing = options?.replace && document.activeElement?.matches('input, textarea');
    if (unchanged || typing || !isSmooth()) return navigate(to, options);
    // Deprecated in favour of React's <ViewTransition>, which would not fade dialogs or "Back".
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    return navigate(to, { ...options, viewTransition: true });
  }) as typeof router.navigate;
  return router;
}

export function App() {
  const [queryClient] = useState(createQueryClient);
  const [router] = useState(createRouter);
  return (
    <QueryClientProvider client={queryClient}>
      <AppearanceSync />
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
