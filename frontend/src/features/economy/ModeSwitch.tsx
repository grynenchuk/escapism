import { useMe } from '@/features/auth/session';
import { ThemeSwitch } from '@/shared/theme/ThemeSwitch';

import { useWear } from './api';
import { tryOn, stopTrying } from './preview';

/** Light, dark or system. Choosing one takes off a shop theme, which would otherwise hide the choice. */
export function ModeSwitch() {
  const worn = useMe().data?.appearance['theme'];
  const wear = useWear();
  return (
    <ThemeSwitch
      onChoose={() => {
        if (!worn) return;
        tryOn('theme', null);
        wear.mutate({ theme: null }, { onSettled: stopTrying });
      }}
    />
  );
}
