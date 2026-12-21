import { FormError } from '@/features/auth/AuthForm';
import {
  type NotificationPreference,
  useNotificationPreferences,
  useSetNotificationPreference,
} from '@/features/social/social';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

import { Section } from './Section';

const LABELS: Record<NotificationPreference['category'], string> = {
  mentions: 'Згадки про мене',
  replies: 'Відповіді на мої дописи',
  reactions: 'Реакції на мої дописи',
  follows: 'Нові читачі',
  invitations: 'Запрошення в спільноти, на події та в команди',
  event_updates: 'Зміни та скасування подій',
  contest_results: 'Результати конкурсів',
  contest_news: 'Нові конкурси та наближення строків',
  contest_updates: 'Моя участь і зміни в конкурсах',
  judging: 'Суддівство конкурсів',
  duels: 'Виклики на дуель та їхні підсумки',
};

/** Which notifications arrive on the site. Each switch is saved at once. */
export function NotificationsSection() {
  const preferences = useNotificationPreferences();
  const change = useSetNotificationPreference();
  return (
    <Section number="05" title="Сповіщення">
      {preferences.isPending ? (
        <div className="mt-4">
          <Skeleton variant="line" count={3} label="Завантажуємо налаштування…" />
        </div>
      ) : preferences.isError ? (
        <div className="mt-4">
          <Notice tone="error" title={preferences.error.message} />
        </div>
      ) : (
        <ul className="mt-4 grid gap-x-6 sm:grid-cols-2">
          {preferences.data.preferences.map(({ category, frequency }) => (
            <li key={category} className="border-b border-rule">
              <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
                <input
                  type="checkbox"
                  className="size-5 accent-margin"
                  checked={frequency === 'instant'}
                  disabled={change.isPending}
                  onChange={(event) => {
                    change.mutate({
                      category,
                      channel: 'in_app',
                      frequency: event.target.checked ? 'instant' : 'off',
                    });
                  }}
                />
                {LABELS[category]}
              </label>
            </li>
          ))}
        </ul>
      )}
      <FormError error={change.error} />
    </Section>
  );
}
