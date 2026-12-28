import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Notice } from '@/shared/components/Notice';
import { plural } from '@/shared/lib/plural';

import { type Call, useAnswerCall, useCalls, useTakeCallBack } from './api';
import { when } from './labels';
import { Writing } from './Writing';

/** Challenges to anyone: the first to take one up becomes the rival. Without any, takes no place. */
export function OpenCalls() {
  const calls = useCalls();
  const answer = useAnswerCall();
  const back = useTakeCallBack();
  const navigate = useNavigate();
  if (calls.isError)
    return (
      <ErrorState
        compact
        title="Відкриті виклики не завантажились"
        onRetry={() => void calls.refetch()}
      />
    );
  const error = answer.error ?? back.error;
  if (!calls.data?.length && !error) return null;
  return (
    <section aria-labelledby="open-calls" className="grid min-w-0 gap-4">
      <div>
        <h2 id="open-calls" className="duel-heading">
          Шукають суперника
        </h2>
        <p className="text-quiet">Напиши свій текст на ту ж тему, і дуель почалась.</p>
      </div>
      {error ? <Notice tone="error" title={error.message} /> : null}
      <ul className="duel-grid">
        {calls.data?.map((call) => (
          <li key={call.id}>
            <CallCard
              call={call}
              busy={answer.isPending || back.isPending}
              onAnswer={(title, body) => {
                back.reset();
                answer.mutate(
                  { id: call.id, title, body },
                  { onSuccess: (duel) => void navigate(`/duels/${duel.id}`) },
                );
              }}
              onTakeBack={() => {
                answer.reset();
                back.mutate(call.id);
              }}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function CallCard({
  call,
  busy,
  onAnswer,
  onTakeBack,
}: {
  call: Call;
  busy: boolean;
  onAnswer: (title: string, body: string) => void;
  onTakeBack: () => void;
}) {
  const me = useMe().data;
  const { author } = call;
  const [writing, setWriting] = useState(false);
  return (
    <article className="duel-card" data-phase="pending">
      <span className="duel-phase">{call.mine ? 'Твій відкритий виклик' : 'Відкритий виклик'}</span>
      <strong className="duel-card-theme">{call.theme}</strong>
      <span className="duel-side">
        <Avatar name={author.alias} size="lg" appearance={author.appearance} />
        <Link to={`/authors/${author.slug}`} className="duel-name">
          {author.alias}
          <UserBadge appearance={author.appearance} size={18} />
        </Link>
      </span>
      {call.message ? <span className="duel-card-about">«{call.message}»</span> : null}
      {call.mine ? null : me ? (
        writing ? (
          <Writing
            title=""
            body=""
            titleOptional
            busy={busy}
            saved={false}
            hint={
              call.stake
                ? `Надсилаючи текст, ти ставиш ${String(call.stake)} ✦. Переможець забирає обидві ставки.`
                : 'Надіслав — і дуель уже в читачів.'
            }
            action="Надіслати відповідь"
            onSave={onAnswer}
          />
        ) : (
          <Button
            onClick={() => {
              setWriting(true);
            }}
            aria-label={`Відповісти на виклик: ${call.theme}`}
          >
            Відповісти
          </Button>
        )
      ) : (
        <Link to="/sign-in" className="underline">
          Увійди, щоб відповісти
        </Link>
      )}
      {call.mine || call.can_moderate ? (
        <Button
          look="quiet"
          disabled={busy}
          onClick={onTakeBack}
          aria-label={`${call.mine ? 'Відкликати' : 'Прибрати як модератор'}: ${call.theme}`}
        >
          {call.mine ? 'Відкликати' : 'Прибрати як модератор'}
        </Button>
      ) : null}
      <span className="duel-card-foot">
        {call.stake ? `Ставка ${String(call.stake)} ✦ · ` : ''}На текст {call.writing_days}{' '}
        {plural(call.writing_days, 'день', 'дні', 'днів')} · чекає до {when(call.expires_at)}
      </span>
    </article>
  );
}
