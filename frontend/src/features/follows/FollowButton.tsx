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
  // Shows what was asked for at once; a refusal brings the old state back.
  const shown = setFollow.isPending ? setFollow.variables.follow : following;
  return (
    <button
      type="button"
      className={`follow-button ${shown ? 'is-on' : ''} ${compact ? 'is-compact' : ''}`}
      aria-pressed={shown}
      disabled={setFollow.isPending}
      onClick={() => {
        if (onGuest) onGuest();
        else setFollow.mutate({ slug, follow: !following });
      }}
    >
      {shown ? <Check aria-hidden="true" size={14} /> : <UserPlus aria-hidden="true" size={14} />}
      {shown ? 'Стежу' : 'Стежити'}
    </button>
  );
}
