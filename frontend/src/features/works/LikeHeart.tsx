import './like-heart.css';

import { Heart } from 'lucide-react';

/**
 * The heart of a like button. `burst` is for the like just given by a click: a work already liked
 * when the page opens stays still.
 */
export function LikeHeart({ liked, burst }: { liked: boolean; burst: boolean }) {
  return (
    <span
      className={`like-heart ${liked ? 'is-on' : ''} ${liked && burst ? 'is-burst' : ''}`}
      aria-hidden="true"
    >
      <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
    </span>
  );
}
