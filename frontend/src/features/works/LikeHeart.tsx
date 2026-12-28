import './like-heart.css';

import { Heart } from 'lucide-react';

/**
 * The heart of a like button. `burst` is for the like just given by a click: a work already liked
 * when the page opens stays still.
 */
export function LikeHeart({
  liked,
  burst,
  size = 18,
}: {
  liked: boolean;
  burst: boolean;
  size?: number;
}) {
  return (
    <span
      className={`like-heart ${liked ? 'is-on' : ''} ${liked && burst ? 'is-burst' : ''}`}
      aria-hidden="true"
    >
      <Heart size={size} fill={liked ? 'currentColor' : 'none'} />
    </span>
  );
}
