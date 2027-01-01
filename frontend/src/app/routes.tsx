import { Navigate, type RouteObject } from 'react-router';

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
        path: 'complaint',
        lazy: async () => ({
          Component: (await import('@/pages/feedback/ComplaintPage')).ComplaintPage,
        }),
      },
      {
        path: 'suggest',
        lazy: async () => ({
          Component: (await import('@/pages/feedback/SuggestPage')).SuggestPage,
        }),
      },
      {
        path: 'achievements',
        lazy: async () => ({
          Component: (await import('@/pages/achievements/AchievementsPage')).AchievementsPage,
        }),
      },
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
        path: 'shelf',
        lazy: async () => ({ Component: (await import('@/pages/shelf/ShelfPage')).ShelfPage }),
      },
      {
        path: 'activity',
        lazy: async () => ({
          Component: (await import('@/pages/activity/ActivityPage')).ActivityPage,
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
          Component: (await import('@/pages/inbox/InboxPages')).CommunityChatRedirect,
        }),
      },
      {
        path: 'messages/c/:slug/:topic?',
        lazy: async () => ({ Component: (await import('@/pages/inbox/InboxPages')).MessagesPage }),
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
        path: 'auction',
        lazy: async () => ({
          Component: (await import('@/pages/auction/AuctionPage')).AuctionPage,
        }),
      },
      {
        path: 'premium',
        lazy: async () => ({
          Component: (await import('@/pages/premium/PremiumPage')).PremiumPage,
        }),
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
        path: 'rules',
        lazy: async () => ({ Component: (await import('@/pages/rules/RulesPage')).RulesPage }),
      },
      {
        path: 'letters',
        lazy: async () => ({
          Component: (await import('@/pages/wheel/LettersPage')).LettersPage,
        }),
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
            // The same frame and menu as the rest of the administration.
            lazy: async () => ({
              Component: (await import('@/pages/admin/AdminLayout')).AdminLayout,
            }),
            children: [
              {
                path: 'economy',
                lazy: async () => ({
                  Component: (await import('@/pages/workspaces/EconomyPage')).EconomyPage,
                }),
              },
            ],
          },
        ],
      },
      {
        element: <RequirePermission permission="honours.manage" />,
        children: [
          {
            // The same frame and menu as the rest of the administration.
            lazy: async () => ({
              Component: (await import('@/pages/admin/AdminLayout')).AdminLayout,
            }),
            children: [
              {
                path: 'honours-admin',
                lazy: async () => ({
                  Component: (await import('@/pages/honours/HonoursAdminPage')).HonoursAdminPage,
                }),
              },
            ],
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
            path: 'author/statistics',
            lazy: async () => ({
              Component: (await import('@/pages/author/StatisticsPage')).StatisticsPage,
            }),
          },
        ],
      },
      {
        element: <RequirePermission permission="work.create" />,
        children: [
          {
            path: 'author/week',
            lazy: async () => ({
              Component: (await import('@/pages/author/WeekPage')).WeekPage,
            }),
          },
        ],
      },
      {
        element: <RequirePermission permission="work.create" />,
        children: [
          {
            path: 'author/plot',
            lazy: async () => ({
              Component: (await import('@/pages/author/PlotPage')).PlotPage,
            }),
          },
        ],
      },
      {
        element: <RequirePermission permission="work.create" />,
        children: [
          {
            path: 'author/simulator',
            lazy: async () => ({
              Component: (await import('@/pages/author/SimulatorPage')).SimulatorPage,
            }),
          },
        ],
      },
      {
        element: <RequirePermission permission="work.create" />,
        children: [
          {
            path: 'author/notes',
            lazy: async () => ({
              Component: (await import('@/pages/author/NotesPage')).NotesPage,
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
        // The layout sends away whoever may open none of the sections; the API checks each request.
        path: 'admin',
        lazy: async () => ({
          Component: (await import('@/pages/admin/AdminLayout')).AdminLayout,
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import('@/pages/admin/DashboardPage')).DashboardPage,
            }),
          },
          {
            path: 'analytics',
            lazy: async () => ({
              Component: (await import('@/pages/admin/AnalyticsPage')).AnalyticsPage,
            }),
          },
          {
            path: 'users',
            lazy: async () => ({
              Component: (await import('@/pages/admin/UsersPage')).UsersPage,
            }),
          },
          {
            path: 'users/:user_id',
            lazy: async () => ({
              Component: (await import('@/pages/admin/UserPage')).UserPage,
            }),
          },
          {
            path: 'works',
            lazy: async () => ({
              Component: (await import('@/pages/admin/WorksPage')).WorksPage,
            }),
          },
          {
            path: 'showcase',
            lazy: async () => ({
              Component: (await import('@/pages/admin/ShowcasePage')).ShowcasePage,
            }),
          },
          {
            path: 'works/:work_id',
            lazy: async () => ({
              Component: (await import('@/pages/admin/WorkAdminPage')).WorkAdminPage,
            }),
          },
          {
            path: 'comments',
            lazy: async () => ({
              Component: (await import('@/pages/admin/CommentsPage')).CommentsPage,
            }),
          },
          {
            path: 'organizers',
            lazy: async () => ({
              Component: (await import('@/pages/admin/OrganizersPage')).OrganizersPage,
            }),
          },
          {
            path: 'complaints',
            lazy: async () => ({
              Component: (await import('@/pages/admin/ComplaintsPage')).ComplaintsPage,
            }),
          },
          {
            path: 'suggestions',
            lazy: async () => ({
              Component: (await import('@/pages/admin/SuggestionsPage')).SuggestionsPage,
            }),
          },
          {
            path: 'support',
            lazy: async () => ({
              Component: (await import('@/pages/admin/SupportAdminPage')).SupportAdminPage,
            }),
          },
          {
            path: 'socials',
            lazy: async () => ({
              Component: (await import('@/pages/admin/SocialsAdminPage')).SocialsAdminPage,
            }),
          },
          {
            path: 'decor',
            lazy: async () => ({
              Component: (await import('@/pages/admin/DecorPage')).DecorPage,
            }),
          },
          {
            path: 'categories',
            lazy: async () => ({
              Component: (await import('@/pages/admin/CategoriesPage')).CategoriesPage,
            }),
          },
          {
            path: 'premium',
            lazy: async () => ({
              Component: (await import('@/pages/admin/PremiumAdminPage')).PremiumAdminPage,
            }),
          },
          {
            path: 'audit',
            lazy: async () => ({
              Component: (await import('@/pages/admin/AuditPage')).AuditPage,
            }),
          },
          {
            path: 'system',
            lazy: async () => ({
              Component: (await import('@/pages/admin/SystemPage')).SystemPage,
            }),
          },
        ],
      },
      // The former placeholder workspaces.
      { path: 'editor', element: <Navigate to="/admin/works" replace /> },
      { path: 'moderation', element: <Navigate to="/admin/comments" replace /> },
      { path: 'administration', element: <Navigate to="/admin" replace /> },
    ],
  },
];

const pages: RouteObject[] = [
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
            path: 'read/:rubric?',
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
            path: 'top-authors',
            lazy: async () => ({
              Component: (await import('@/pages/authors/TopAuthorsPage')).TopAuthorsPage,
            }),
          },
          {
            path: 'certificates/:number',
            lazy: async () => ({
              Component: (await import('@/pages/certificates/CertificatePage')).CertificatePage,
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
            path: 'duels',
            lazy: async () => ({
              Component: (await import('@/pages/duels/DuelsPage')).DuelsPage,
            }),
          },
          {
            path: 'duels/themes/:id',
            lazy: async () => ({
              Component: (await import('@/pages/duels/ThemePage')).ThemePage,
            }),
          },
          {
            path: 'duels/:id',
            lazy: async () => ({
              Component: (await import('@/pages/duels/DuelPage')).DuelPage,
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
          {
            path: 'support',
            lazy: async () => ({
              Component: (await import('@/pages/feedback/SupportPage')).SupportPage,
            }),
          },
          {
            path: 'find-us',
            lazy: async () => ({
              Component: (await import('@/pages/feedback/FindUsPage')).FindUsPage,
            }),
          },
          {
            path: 'publish',
            lazy: async () => ({
              Component: (await import('@/pages/public/PublishPage')).PublishPage,
            }),
          },
          {
            path: 'privacy',
            lazy: async () => ({
              Component: (await import('@/pages/legal/LegalPage')).PrivacyPage,
            }),
          },
          {
            path: 'terms',
            lazy: async () => ({
              Component: (await import('@/pages/legal/LegalPage')).TermsPage,
            }),
          },
          {
            path: 'delete-account',
            lazy: async () => ({
              Component: (await import('@/pages/legal/LegalPage')).DeleteAccountPage,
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

// Whatever has no error screen of its own shows this one, not the router's.
export const routes: RouteObject[] = [{ errorElement: <RouteError />, children: pages }];
