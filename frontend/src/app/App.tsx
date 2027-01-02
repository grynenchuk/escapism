import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';

import { AppearanceSync } from '@/features/economy/AppearanceSync';
import { VisitTracker } from '@/features/tracking/VisitTracker';

import { prefetchData } from './prefetch';
import { preloadLinks } from './preload';
import { createQueryClient } from './queryClient';
import { routes } from './routes';

export function App() {
  const [queryClient] = useState(createQueryClient);
  const [router] = useState(() => createBrowserRouter(routes));
  useEffect(
    () =>
      preloadLinks(
        routes,
        (pathname) => {
          prefetchData(queryClient, pathname);
        },
        () => queryClient.isFetching() > 0 || !router.state.initialized,
      ),
    [queryClient, router],
  );
  return (
    <QueryClientProvider client={queryClient}>
      <AppearanceSync />
      <VisitTracker router={router} />
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
