import type { RouteObject } from 'react-router';

import { RequireAuth } from '@/features/auth/RequireAuth';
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

// Each page below is its own file, loaded when first opened: the home page does not carry the account pages.
const authRoutes: RouteObject[] = [
  {
    path: 'sign-in',
    lazy: async () => ({ Component: (await import('@/pages/auth/SignInPage')).SignInPage }),
  },
  {
    path: 'register',
    lazy: async () => ({ Component: (await import('@/pages/auth/RegisterPage')).RegisterPage }),
  },
  {
    path: 'forgot-password',
    lazy: async () => ({
      Component: (await import('@/pages/auth/PasswordPages')).ForgotPasswordPage,
    }),
  },
  {
    path: 'reset-password',
    lazy: async () => ({
      Component: (await import('@/pages/auth/PasswordPages')).ResetPasswordPage,
    }),
  },
  {
    path: 'verify-email',
    lazy: async () => ({
      Component: (await import('@/pages/auth/VerifyEmailPage')).VerifyEmailPage,
    }),
  },
  {
    element: <RequireAuth />,
    children: [
      {
        path: 'reader',
        lazy: async () => ({ Component: (await import('@/pages/reader/ReaderPage')).ReaderPage }),
      },
      {
        path: 'account',
        lazy: async () => ({
          Component: (await import('@/pages/account/AccountPage')).AccountPage,
        }),
      },
    ],
  },
];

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
          {
            path: 'works/:slug',
            lazy: async () => ({ Component: (await import('@/pages/reader/WorkPage')).WorkPage }),
          },
          {
            path: 'works/:slug/chapters/:position',
            lazy: async () => ({
              Component: (await import('@/pages/reader/WorkPage')).ChapterPage,
            }),
          },
          {
            path: 'authors/:slug',
            lazy: async () => ({ Component: (await import('@/pages/reader/WorkPage')).AuthorPage }),
          },
          ...authRoutes,
          ...developmentRoutes,
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
