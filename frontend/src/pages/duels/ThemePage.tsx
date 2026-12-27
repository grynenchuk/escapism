import '@/features/duels/duels.css';

import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { type ThemeDetail, useTheme, useThemeMove } from '@/features/duels/api';
import { THEME_PHASES, themeNews } from '@/features/duels/labels';
import { Writing } from '@/features/duels/Writing';
import { ApiError } from '@/shared/api/errors';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';
import { Ornamented } from '@/shared/components/Ornament';
import { askConfirm } from '@/shared/popups/popups';

const BACK = '/duels?tab=themes';

export function ThemePage() {
  const { id = '' } = useParams();
  const query = useTheme(id);
  if (query.isPending) return <Loader full label="Відкриваємо тему…" />;
  if (query.isError) {
    const missing = query.error instanceof ApiError && [404, 422].includes(query.error.status);
    return (
      <ErrorState
        title={missing ? 'Такої теми немає' : 'Тема не відкрилась'}
        onRetry={() => void query.refetch()}
        back={{ to: BACK, label: 'До тем тижня' }}
      />
    );
  }
  return <View key={query.data.id} theme={query.data} />;
}

/** A theme of the week: a sheet for one's own text, then everyone's texts to choose from. */
function View({ theme }: { theme: ThemeDetail }) {
  const move = useThemeMove(theme.id);
  const me = useMe().data;
  const open = theme.phase === 'voting' || theme.phase === 'finished';
  const mine = theme.entries.find((entry) => entry.author.slug === me?.slug);
  const news = themeNews(theme);
  const remove = (slug: string, own: boolean) => {
    void askConfirm({
      title: own ? 'Забрати свій текст?' : 'Прибрати цей текст?',
      message: 'Відновити його буде не можна.',
      confirmLabel: own ? 'Забрати' : 'Прибрати',
      cancelLabel: 'Залишити',
      danger: true,
    }).then((yes) => {
      if (yes) move.mutate({ do: 'withdraw', slug });
    });
  };
  return (
    <article className="duels duel-page mx-auto grid w-full min-w-0 gap-8 wrap-anywhere">
      <title>{`${theme.title} — тема тижня · Escapism`}</title>
      <Link to={BACK} className="duel-back">
        <ArrowLeft aria-hidden="true" size={16} /> Теми тижня
      </Link>
      <div className="duel-head">
        <Masthead kicker={`Тема тижня · ${THEME_PHASES[theme.phase]}`} title={theme.title} />
        {theme.description ? <p className="duel-message">{theme.description}</p> : null}
        {news ? <p className="duel-deadline">{news}</p> : null}
      </div>
      {move.error ? <Notice tone="error" title={move.error.message} /> : null}

      {theme.phase === 'writing' ? (
        <>
          <p className="duel-deadline">
            {theme.authors.length
              ? `Уже написали: ${theme.authors.map((one) => one.alias).join(', ')}. Тексти відкриються разом із голосуванням.`
              : 'Ще ніхто не написав. Почни першим.'}
          </p>
          {theme.can_write ? (
            <Writing
              key={mine ? 'saved' : 'new'}
              title={mine?.title ?? ''}
              body={mine?.body ?? ''}
              busy={move.isPending}
              saved={move.isSuccess && move.variables.do === 'text'}
              hint="Інші побачать його лише під час голосування. До того текст можна змінювати."
              onSave={(title, body) => {
                move.mutate({ do: 'text', title, body });
              }}
            />
          ) : (
            <p className="duel-deadline">
              {me ? (
                'Щоб долучитися, підтвердь пошту.'
              ) : (
                <>
                  <Link to="/sign-in" className="underline">
                    Увійди
                  </Link>
                  , щоб долучитися.
                </>
              )}
            </p>
          )}
          {mine ? (
            <Button
              look="quiet"
              className="justify-self-center"
              disabled={move.isPending}
              onClick={() => {
                remove(mine.author.slug, true);
              }}
            >
              Забрати свій текст
            </Button>
          ) : null}
        </>
      ) : null}

      {open && !theme.entries.length ? (
        <div className="duel-note">
          <p>Цього разу ніхто не написав.</p>
        </div>
      ) : null}
      {open ? (
        <div className="duel-pair">
          {theme.entries.map((entry) => {
            const { slug, alias } = entry.author;
            const chosen = theme.my_vote === slug;
            return (
              <section key={slug} className="duel-poem" data-chosen={chosen || undefined}>
                <h2>{entry.title}</h2>
                <p className="duel-byline">
                  <Link to={`/authors/${slug}`}>{alias}</Link>
                  {entry.best ? <span className="duel-laurel"> · найкращий текст</span> : null}
                </p>
                <p className="duel-verse">
                  <Ornamented text={entry.body} />
                </p>
                {entry.votes === null ? null : (
                  <p className="duel-deadline">голосів: {entry.votes}</p>
                )}
                {theme.can_vote && entry !== mine ? (
                  <Button
                    look="secondary"
                    className="justify-self-center"
                    disabled={move.isPending}
                    onClick={() => {
                      move.mutate({ do: 'vote', slug });
                    }}
                  >
                    Голосую за: {alias}
                  </Button>
                ) : chosen ? (
                  <p className="duel-mine">❦ Твій голос тут.</p>
                ) : null}
                {theme.can_moderate ? (
                  <Button
                    look="quiet"
                    className="justify-self-center"
                    disabled={move.isPending}
                    onClick={() => {
                      remove(slug, false);
                    }}
                  >
                    Прибрати як модератор
                  </Button>
                ) : null}
              </section>
            );
          })}
        </div>
      ) : null}
    </article>
  );
}
