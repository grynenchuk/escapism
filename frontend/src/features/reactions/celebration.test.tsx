import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MessageReactions } from '@/features/inbox/MessageReactions';

describe('a reaction as it is given', () => {
  const reactions = [
    { kind: 'rose' as const, count: 1, mine: true },
    { kind: 'hug' as const, count: 2, mine: false },
  ];

  it('plays inside the reaction just given, and nowhere else', () => {
    const view = render(
      <MessageReactions reactions={reactions} given="rose" onToggle={() => undefined} />,
    );
    const played = document.querySelectorAll('.rx-fx');
    expect(played).toHaveLength(1);
    expect(played[0]?.closest('button')?.dataset['kind']).toBe('rose');
    view.rerender(
      <MessageReactions reactions={reactions} given={null} onToggle={() => undefined} />,
    );
    expect(document.querySelector('.rx-fx')).toBeNull();
  });
});
