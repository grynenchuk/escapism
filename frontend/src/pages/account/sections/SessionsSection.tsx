import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Monitor, Smartphone } from 'lucide-react';

import { FormError } from '@/features/auth/AuthForm';
import { SESSIONS } from '@/features/auth/session';
import { Skeleton } from '@/shared/components/Loader';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

import { describeDevice } from '../describeDevice';
import { Section } from './Section';

const when = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'medium', timeStyle: 'short' });

export function SessionsSection() {
  const client = useQueryClient();
  const sessions = useQuery({
    queryKey: SESSIONS,
    queryFn: () => unwrap(api.GET('/api/v1/me/sessions')),
  });
  const end = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE('/api/v1/me/sessions/{session_id}', { params: { path: { session_id: id } } }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: SESSIONS }),
  });

  return (
    <Section number="04" title="Де ти увійшов(-ла)">
      {sessions.isPending ? (
        <div className="mt-4">
          <Skeleton variant="line" count={2} label="Завантажуємо пристрої…" />
        </div>
      ) : sessions.isError ? (
        <div className="mt-4">
          <Notice tone="error" title={sessions.error.message} />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-rule border-y border-rule">
          {sessions.data.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span aria-hidden="true" className="account-device">
                {/Android|iPhone|iPad/.test(item.user_agent) ? (
                  <Smartphone className="size-5" />
                ) : (
                  <Monitor className="size-5" />
                )}
              </span>
              <div className="min-w-0 grow">
                <p className="font-medium">
                  {describeDevice(item.user_agent)}
                  {item.current ? (
                    <span className="ml-2 text-sm text-margin">цей пристрій</span>
                  ) : null}
                </p>
                <p className="text-sm text-quiet">
                  Востаннє: {when.format(new Date(item.last_seen_at))}
                </p>
              </div>
              {item.current ? null : (
                <Button
                  look="quiet"
                  busy={end.isPending && end.variables === item.id}
                  onClick={() => {
                    end.mutate(item.id);
                  }}
                >
                  Завершити
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <FormError error={end.error} />
    </Section>
  );
}
