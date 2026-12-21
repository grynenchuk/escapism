import type { RouteObject } from 'react-router';

import { RequireAuth } from '@/features/auth/RequireAuth';
import { RequirePermission } from '@/features/workspaces/RequirePermission';
import { WorkspaceLanding } from '@/features/workspaces/WorkspaceLanding';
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
        path: 'account',
        lazy: async () => ({
          Component: (await import('@/pages/account/AccountPage')).AccountPage,
        }),
      },
      {
        path: 'reader',
        lazy: async () => ({ Component: (await import('@/pages/reader/ReaderPage')).ReaderPage }),
      },
      {
        path: 'discussions',
        lazy: async () => ({
          Component: (await import('@/pages/social/DiscussionsPage')).DiscussionsPage,
        }),
      },
      {
        path: 'posts/:id',
        lazy: async () => ({ Component: (await import('@/pages/social/ThreadPage')).ThreadPage }),
      },
      {
        path: 'communities/new',
        lazy: async () => ({
          Component: (await import('@/pages/communities/NewCommunityPage')).NewCommunityPage,
        }),
      },
      {
        path: 'contests/new',
        lazy: async () => ({
          Component: (await import('@/pages/contests/ContestFormPage')).NewContestPage,
        }),
      },
      {
        path: 'contests/:slug/edit',
        lazy: async () => ({
          Component: (await import('@/pages/contests/ContestFormPage')).EditContestPage,
        }),
      },
      {
        path: 'events/new',
        lazy: async () => ({
          Component: (await import('@/pages/events/EventFormPage')).NewEventPage,
        }),
      },
      {
        path: 'events/:slug/edit',
        lazy: async () => ({
          Component: (await import('@/pages/events/EventFormPage')).EditEventPage,
        }),
      },
      {
        path: 'community',
        lazy: async () => ({
          Component: (await import('@/pages/community/CommunityPage')).CommunityPage,
        }),
      },
      {
        path: 'discover',
        lazy: async () => ({
          Component: (await import('@/pages/discover/DiscoverPage')).DiscoverPage,
        }),
      },
      {
        path: 'chat',
        lazy: async () => ({ Component: (await import('@/pages/chat/ChatPage')).ChatPage }),
      },
      {
        path: 'people',
        lazy: async () => ({ Component: (await import('@/pages/people/PeoplePage')).PeoplePage }),
      },
      {
        path: 'messages',
        lazy: async () => ({ Component: (await import('@/pages/inbox/InboxPages')).MessagesPage }),
      },
      {
        path: 'communities/:slug/chat/:topic?',
        lazy: async () => ({
          Component: (await import('@/pages/communities/CommunityChatPage')).CommunityChatPage,
        }),
      },
      {
        path: 'messages/:id',
        lazy: async () => ({ Component: (await import('@/pages/inbox/InboxPages')).MessagesPage }),
      },
      {
        path: 'notifications',
        lazy: async () => ({
          Component: (await import('@/pages/inbox/InboxPages')).NotificationsPage,
        }),
      },
      {
        path: 'shop',
        lazy: async () => ({ Component: (await import('@/pages/shop/ShopPage')).ShopPage }),
      },
      {
        path: 'wallet',
        lazy: async () => ({ Component: (await import('@/pages/wallet/WalletPage')).WalletPage }),
      },
      {
        path: 'rewards',
        lazy: async () => ({
          Component: (await import('@/pages/rewards/RewardsPage')).RewardsPage,
        }),
      },
      {
        path: 'wheel',
        lazy: async () => ({ Component: (await import('@/pages/wheel/WheelPage')).WheelPage }),
      },
      {
        path: 'appearance',
        lazy: async () => ({
          Component: (await import('@/pages/appearance/AppearancePage')).AppearancePage,
        }),
      },
      {
        element: <RequirePermission permission="economy.manage" />,
        children: [
          {
            path: 'economy',
            lazy: async () => ({
              Component: (await import('@/pages/workspaces/EconomyPage')).EconomyPage,
            }),
          },
        ],
      },
      { path: 'workspace', element: <WorkspaceLanding /> },
      {
        element: <RequirePermission permission="work.create" />,
        children: [
          {
            path: 'author/works/:work_id',
            lazy: async () => ({
              Component: (await import('@/pages/author/DraftEditorPage')).DraftEditorPage,
            }),
          },
        ],
      },
      {
        element: <RequirePermission permission="work.create" />,
        children: [
          {
            path: 'author/works/:work_id/chapters',
            lazy: async () => ({
              Component: (await import('@/pages/author/BookChaptersPage')).BookChaptersPage,
            }),
          },
        ],
      },
      {
        element: <RequirePermission permission="work.create" />,
        children: [
          {
            path: 'author/characters',
            lazy: async () => ({
              Component: (await import('@/pages/author/CharactersPage')).CharactersPage,
            }),
          },
        ],
      },
      {
        element: <RequirePermission permission="work.create" />,
        children: [
          {
            path: 'author',
            lazy: async () => ({
              Component: (await import('@/pages/author/AuthorStudio')).AuthorStudio,
            }),
          },
        ],
      },
      {
        element: <RequirePermission permission="work.review" />,
        children: [
          {
            path: 'editor',
            lazy: async () => ({
              Component: (await import('@/pages/workspaces/RoleWorkspacePage')).EditorWorkspacePage,
            }),
          },
        ],
      },
      {
        element: <RequirePermission permission="user.view" />,
        children: [
          {
            path: 'moderation',
            lazy: async () => ({
              Component: (await import('@/pages/workspaces/RoleWorkspacePage'))
                .ModeratorWorkspacePage,
            }),
          },
        ],
      },
      {
        element: <RequirePermission permission="settings.manage" />,
        children: [
          {
            path: 'administration',
            lazy: async () => ({
              Component: (await import('@/pages/workspaces/RoleWorkspacePage'))
                .AdministrationWorkspacePage,
            }),
          },
        ],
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
            path: 'read',
            lazy: async () => ({
              Component: (await import('@/pages/public/CataloguePage')).CataloguePage,
            }),
          },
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
            lazy: async () => ({
              Component: (await import('@/pages/reader/author/AuthorPage')).AuthorPage,
            }),
          },
          {
            path: 'contests',
            lazy: async () => ({
              Component: (await import('@/pages/contests/ContestsPage')).ContestsPage,
            }),
          },
          {
            path: 'contests/:slug',
            lazy: async () => ({
              Component: (await import('@/pages/contests/ContestPage')).ContestPage,
            }),
          },
          {
            path: 'events',
            lazy: async () => ({
              Component: (await import('@/pages/events/EventsPage')).EventsPage,
            }),
          },
          {
            path: 'events/:slug',
            lazy: async () => ({
              Component: (await import('@/pages/events/EventPage')).EventPage,
            }),
          },
          {
            path: 'communities/:slug',
            lazy: async () => ({
              Component: (await import('@/pages/communities/CommunityDetailPage'))
                .CommunityDetailPage,
            }),
          },
          ...authRoutes,
          ...developmentRoutes,
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
