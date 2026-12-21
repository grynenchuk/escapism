import { type SyntheticEvent, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';

import { useCommunities } from '@/features/communities/api';
import { useEvent, useEventAction, useSaveEvent } from '@/features/events/api';
import { EventGone } from '@/features/events/EventGone';
import { EventImages } from '@/features/events/EventImages';
import { type Draft, draftOf, inputOf, problems } from '@/features/events/form';
import {
  FORMAT_LABELS,
  PRIVACY_LABELS,
  REGISTRATION_LABELS,
  TYPE_LABELS,
} from '@/features/events/labels';
import type {
  EventFormat,
  EventItem,
  EventPrivacy,
  EventType,
  RegistrationMode,
} from '@/features/events/types';
import { ApiError } from '@/shared/api/errors';
import { Button, ButtonLink } from '@/shared/components/Button';
import { FormFoot, FormSection, SelectField, TextArea } from '@/shared/components/Field';
import '@/shared/components/manuscript.css';
import { Empty } from '@/shared/components/Listing';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

export function NewEventPage() {
  const [params] = useSearchParams();
  const wanted = params.get('community');
  const mine = useCommunities({ mine: true }, 100);
  // The community from the address is chosen once the list of one's communities is known.
  if (wanted && mine.isPending) return <Loader full />;
  const found = mine.data?.pages.flatMap((page) => page.items).find((item) => item.slug === wanted);
  return <Form initialCommunity={found?.id ?? ''} />;
}

export function EditEventPage() {
  const { slug = '' } = useParams();
  const event = useEvent(slug);
  if (event.isPending) return <Loader full label="Відкриваємо подію…" />;
  if (event.isError) return <EventGone error={event.error} onRetry={() => void event.refetch()} />;
  if (
    !event.data.can_manage ||
    event.data.status === 'cancelled' ||
    event.data.status === 'archived'
  )
    return (
      <Empty title="Цю подію не можна редагувати">
        <ButtonLink to={`/events/${slug}`} look="secondary">
          До події
        </ButtonLink>
      </Empty>
    );
  return <Form key={slug} event={event.data} />;
}

function zones(current: string): string[] {
  const all = Intl.supportedValuesOf('timeZone');
  // Browsers still list the capital under its old spelling; the current one is offered too.
  return [...new Set([current, 'Europe/Kyiv', ...all])]
    .filter((zone) => zone !== 'Europe/Kiev')
    .sort();
}

function Form({ event, initialCommunity = '' }: { event?: EventItem; initialCommunity?: string }) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(event, initialCommunity));
  const [local, setLocal] = useState<Partial<Record<string, string>>>({});
  const [saved, setSaved] = useState(false);
  const save = useSaveEvent(event?.slug);
  const publish = useEventAction(event?.slug ?? '');
  const navigate = useNavigate();
  const mine = useCommunities({ mine: true }, 100);
  const hosts = (mine.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (item) => item.my_status === 'active' && (item.my_role === 'owner' || item.my_role === 'admin'),
  );

  const failed = save.error ?? publish.error;
  const server = failed instanceof ApiError ? failed.fields : {};
  const error = (name: string) => local[name] ?? server[name];

  const set = <K extends keyof Draft>(name: K, value: Draft[K]) => {
    setSaved(false);
    setDraft((current) => ({ ...current, [name]: value }));
  };
  const text = (name: keyof Draft) => ({
    value: draft[name],
    onChange: (change: { target: { value: string } }) => {
      set(name, change.target.value);
    },
  });

  /** Saves, then does what the pressed button asked for. */
  const submit = (then: 'stay' | 'preview' | 'publish') => {
    const found = problems(draft);
    setLocal(found);
    setSaved(false);
    publish.reset();
    if (Object.keys(found).length) return;
    save.mutate(inputOf(draft), {
      onSuccess: (result) => {
        if (then === 'publish')
          publish.mutate('publish', {
            onSuccess: () => void navigate(`/events/${result.slug}`),
          });
        else if (then === 'preview' || !event)
          // A new event moves on to its own page: the draft is its preview.
          void navigate(
            then === 'preview' ? `/events/${result.slug}` : `/events/${result.slug}/edit`,
          );
        else setSaved(true);
      },
    });
  };

  const isDraft = !event || event.status === 'draft';
  const busy = save.isPending || publish.isPending;

  return (
    <div className="manuscript mx-auto grid w-full max-w-(--page-wide) min-w-0 gap-8">
      <title>{`${event ? 'Редагування події' : 'Нова подія'} · Escapism`}</title>
      <Masthead
        kicker="Події"
        title={event ? 'Редагувати подію' : 'Нова подія'}
        lead={
          isDraft
            ? 'Спочатку це чернетка: її бачиш лише ти, доки не опублікуєш.'
            : 'Подію опубліковано: зміни побачать одразу.'
        }
        actions={
          event ? (
            <ButtonLink to={`/events/${event.slug}`} look="secondary">
              До події
            </ButtonLink>
          ) : null
        }
      />
      <form
        className="grid min-w-0 gap-8"
        onSubmit={(submitted: SyntheticEvent) => {
          submitted.preventDefault();
          submit('stay');
        }}
      >
        <FormSection title="Про подію" text="Це бачать у списку подій і вгорі її сторінки.">
          <TextField
            label="Назва"
            required
            maxLength={180}
            error={error('title')}
            {...text('title')}
          />
          <TextField
            label="Коротко про подію"
            hint="До 240 знаків: це видно в списку."
            maxLength={240}
            error={error('summary')}
            {...text('summary')}
          />
          <TextArea
            label="Опис"
            maxLength={10000}
            error={error('description')}
            {...text('description')}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Тип"
              value={draft.type}
              error={error('type')}
              onChange={(change) => {
                set('type', change.target.value as EventType);
              }}
            >
              {Object.entries(TYPE_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Напрям"
              maxLength={60}
              error={error('category')}
              {...text('category')}
            />
          </div>
          <TextField label="Мітки" hint="Через кому." error={error('tags')} {...text('tags')} />
        </FormSection>
        <FormSection title="Час і місце">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Початок"
              type="datetime-local"
              error={error('starts_at')}
              {...text('starts')}
            />
            <TextField
              label="Кінець"
              type="datetime-local"
              error={error('ends_at')}
              {...text('ends')}
            />
          </div>
          <SelectField label="Часовий пояс" error={error('timezone')} {...text('timezone')}>
            {zones(draft.timezone).map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </SelectField>

          <SelectField
            label="Формат"
            value={draft.format}
            error={error('format')}
            onChange={(change) => {
              set('format', change.target.value as EventFormat);
            }}
          >
            {Object.entries(FORMAT_LABELS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </SelectField>
          {draft.format !== 'online' ? (
            <TextField
              label="Місце"
              maxLength={300}
              error={error('location')}
              {...text('location')}
            />
          ) : null}
          {draft.format !== 'offline' ? (
            <TextField
              label="Посилання для участі онлайн"
              type="url"
              inputMode="url"
              placeholder="https://"
              error={error('online_url')}
              {...text('online_url')}
            />
          ) : null}
        </FormSection>
        <FormSection title="Участь" text="Скільки людей, за яких умов і коли можна записатись.">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Кількість місць"
              hint="Порожньо: без обмежень."
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              error={error('capacity')}
              {...text('capacity')}
            />
            <TextField
              label="Вартість, грн"
              hint="Лише показується: оплати на сайті немає."
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              error={error('price_minor')}
              {...text('price')}
            />
          </div>
          <TextArea
            label="Умови участі"
            maxLength={5000}
            error={error('terms')}
            {...text('terms')}
          />

          <SelectField
            label="Запис на участь"
            value={draft.registration_mode}
            error={error('registration_mode')}
            onChange={(change) => {
              set('registration_mode', change.target.value as RegistrationMode);
            }}
          >
            {Object.entries(REGISTRATION_LABELS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </SelectField>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Запис відкривається"
              hint="Порожньо: одразу."
              type="datetime-local"
              error={error('registration_opens_at')}
              {...text('opens')}
            />
            <TextField
              label="Запис закривається"
              hint="Порожньо: не закривається."
              type="datetime-local"
              error={error('registration_closes_at')}
              {...text('closes')}
            />
          </div>
        </FormSection>
        <FormSection title="Доступ">
          {event ? (
            event.community ? (
              <p className="text-quiet">Спільнота: {event.community.name}</p>
            ) : null
          ) : (
            <SelectField
              label="Спільнота"
              hint="Подію в спільноті створюють її власник та адміністратори."
              error={error('community_id')}
              {...text('community_id')}
            >
              <option value="">Без спільноти</option>
              {hosts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </SelectField>
          )}
          <SelectField
            label="Хто бачить"
            value={draft.privacy}
            error={error('privacy')}
            onChange={(change) => {
              set('privacy', change.target.value as EventPrivacy);
            }}
          >
            {Object.entries(PRIVACY_LABELS)
              .filter(([id]) => id !== 'community' || draft.community_id)
              .map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
          </SelectField>
        </FormSection>
        <FormFoot>
          {failed ? <Notice tone="error" title={failed.message} /> : null}
          {Object.keys(local).length ? (
            <Notice tone="error" title="Перевір позначені поля." />
          ) : null}
          {saved ? <Notice tone="success" title="Збережено" /> : null}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={busy} look={isDraft ? 'secondary' : 'primary'}>
              {isDraft ? 'Зберегти чернетку' : 'Зберегти зміни'}
            </Button>
            {isDraft ? (
              <>
                <Button
                  look="secondary"
                  disabled={busy}
                  onClick={() => {
                    submit('preview');
                  }}
                >
                  Переглянути
                </Button>
                {event ? (
                  <Button
                    disabled={busy}
                    onClick={() => {
                      submit('publish');
                    }}
                  >
                    Опублікувати
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        </FormFoot>
      </form>

      {event ? (
        <EventImages event={event} />
      ) : (
        <p className="text-quiet">Обкладинку й фото можна додати після збереження чернетки.</p>
      )}
    </div>
  );
}
