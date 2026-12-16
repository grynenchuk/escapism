import { useLocation, useNavigate } from 'react-router';

/**
 * "Back" that returns the person to exactly where they came from: the previous page in this tab, with
 * its filters (kept in the address) and its scroll position (restored by ScrollRestoration). When the
 * page was opened directly (a shared link, a new tab), there is nothing to go back to inside the app,
 * so it goes to the given fallback instead of leaving the site.
 */
export function useBack(fallback: string) {
  const navigate = useNavigate();
  const location = useLocation();
  // React Router gives the first entry of a tab the key "default"; any later entry came from inside the app.
  const hasHistory = location.key !== 'default';
  return (event?: {
    preventDefault: () => void;
    metaKey?: boolean;
    ctrlKey?: boolean;
    shiftKey?: boolean;
  }) => {
    // A modified click on a link opens it in a new tab as usual.
    if (event?.metaKey || event?.ctrlKey || event?.shiftKey) return;
    event?.preventDefault();
    void (hasHistory ? navigate(-1) : navigate(fallback));
  };
}
