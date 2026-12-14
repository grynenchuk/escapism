import { Check, UserPlus } from 'lucide-react';

import { useSetFollow } from './follows';

/** The follow state of one author, with the same look everywhere it appears. */
export function FollowButton({
  slug,
  following,
  compact = false,
  onGuest,
}: {
  slug: string;
  following: boolean;
  compact?: boolean | undefined;
  /** Called instead of following when nobody is signed in (for example, to show the sign-in prompt). */
  onGuest?: (() => void) | undefined;
}) {
  const setFollow = useSetFollow();
  return (
    <button
      type="button"
      className={`follow-button ${following ? 'is-on' : ''} ${compact ? 'is-compact' : ''}`}
      aria-pressed={following}
      disabled={setFollow.isPending}
      onClick={() => {
        if (onGuest) onGuest();
        else setFollow.mutate({ slug, follow: !following });
      }}
    >
      {following ? (
        <Check aria-hidden="true" size={14} />
      ) : (
        <UserPlus aria-hidden="true" size={14} />
      )}
      {following ? 'Стежу' : 'Стежити'}
    </button>
  );
}
