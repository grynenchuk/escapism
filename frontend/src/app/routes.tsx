import type { RouteObject } from 'react-router';

import { HomePage } from '@/pages/public/HomePage';
import { NotFoundPage } from '@/pages/public/NotFoundPage';

import { SiteLayout } from './layouts/SiteLayout';
import { RouteError } from './RouteError';

// The component overview is a tool for developers and is left out of production builds.
const developmentRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: 'design',
        lazy: async () => ({ Component: (await import('@/pages/dev/DesignPage')).DesignPage }),
      },
    ]
  : [];

export const routes: RouteObject[] = [
  {
    element: <SiteLayout />,
    hydrateFallbackElement: <></>,
    children: [
      {
        // Inside the layout, so a broken page keeps the header and a way out.
        errorElement: <RouteError />,
        children: [
          { index: true, element: <HomePage /> },
          ...developmentRoutes,
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
