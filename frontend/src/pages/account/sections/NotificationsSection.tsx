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
  replies: 'Коментарі до моїх творів і відповіді мені',
  reactions: 'Реакції на мої дописи',
  follows: 'Нові читачі',
  invitations: 'Запрошення в спільноти, на події та в команди',
  event_updates: 'Зміни та скасування подій',
  contest_results: 'Результати конкурсів',
  contest_news: 'Нові конкурси та наближення строків',
  contest_updates: 'Моя участь і зміни в конкурсах',
  judging: 'Суддівство конкурсів',
  duels: 'Виклики на дуель та їхні підсумки',
  requests: 'Нові заявки, які чекають на моє рішення',
  decisions: 'Відповіді на мої заявки та рішення щодо мене',
  honours: 'Досягнення, титули, нагороди й сертифікати',
};

const GROUPS: { title: string; categories: NotificationPreference['category'][] }[] = [
  { title: 'Заявки та відзнаки', categories: ['decisions', 'requests', 'honours'] },
  { title: 'Спілкування', categories: ['mentions', 'replies', 'reactions', 'follows'] },
  { title: 'Спільноти та події', categories: ['invitations', 'event_updates'] },
  {
    title: 'Конкурси',
    categories: ['contest_results', 'contest_news', 'contest_updates', 'judging', 'duels'],
  },
];

/** Which notifications arrive on the site. Each switch is saved at once. */
export function NotificationsSection() {
  const preferences = useNotificationPreferences();
  const change = useSetNotificationPreference();
  return (
    <Section title="Сповіщення">
      {preferences.isPending ? (
        <div className="mt-4">
          <Skeleton variant="line" count={3} label="Завантажуємо налаштування…" />
        </div>
      ) : preferences.isError ? (
        <div className="mt-4">
          <Notice tone="error" title={preferences.error.message} />
        </div>
      ) : (
        GROUPS.map((group) => {
          const rows = preferences.data.preferences.filter(({ category }) =>
            group.categories.includes(category),
          );
          return rows.length ? (
            <div key={group.title} className="mt-6">
              <h3 className="font-medium text-quiet">{group.title}</h3>
              <ul className="mt-1">
                {rows.map(({ category, frequency }) => (
                  <li key={category} className="border-b border-rule">
                    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 py-2">
                      {LABELS[category]}
                      <input
                        type="checkbox"
                        className="account-switch"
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
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : null;
        })
      )}
      <FormError error={change.error} />
    </Section>
  );
}
