import './draft.css';
import './tools.css';
import './statistics.css';
import './week.css';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';

import { ToolsNav } from './ToolsNav';

type Standing = components['schemas']['MySpotlightOut'];

const NUMBER = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 });
const DAY = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const day = (value: string) => DAY.format(new Date(`${value}T00:00:00Z`));

/** How one becomes the author of the week, and where one stands in the week that is running. */
export function WeekPage() {
  const standing = useQuery({
    queryKey: ['my-spotlight'],
    queryFn: () => unwrap(api.GET('/api/v1/me/spotlight')),
  });

  return (
    <div className="tool">
      <title>Автор тижня — Escapism</title>
      <header className="draft-bar">
        <Link to="/author" className="draft-back" aria-label="До майстерні">
          <ArrowLeft aria-hidden="true" size={18} />
          <span>До майстерні</span>
        </Link>
        <h1 className="draft-bar-gap">Автор тижня</h1>
      </header>
      <ToolsNav />
      {standing.isPending ? <Loader label="Рахуємо бали…" /> : null}
      {standing.isError ? (
        <ErrorState compact title="Бали не завантажились" onRetry={() => void standing.refetch()} />
      ) : null}
      {standing.data ? <Report data={standing.data} /> : null}
    </div>
  );
}

function Report({ data }: { data: Standing }) {
  return (
    <>
      <section className="tool-card" aria-labelledby="week-now">
        <h2 id="week-now">Твій тиждень з {day(data.week)}</h2>
        {data.won_week ? (
          <p>
            Ти вже був(ла) автором тижня ({day(data.won_week)}). Це звання дають один раз, нагорода
            лишається в профілі.
          </p>
        ) : (
          <>
            <p className="week-average">{NUMBER.format(data.average)}</p>
            <p>
              середній бал на твір, опублікований цього тижня. Підсумки — {day(data.decided_on)}.
            </p>
          </>
        )}
        {data.works.length ? (
          <div className="stat-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Твір</th>
                  <th scope="col">Вподобайки</th>
                  <th scope="col">Репости</th>
                  <th scope="col">Бали</th>
                </tr>
              </thead>
              <tbody>
                {data.works.map((work) => (
                  <tr key={work.slug}>
                    <td>
                      <Link to={`/works/${work.slug}`}>{work.title || 'Без назви'}</Link>
                    </td>
                    <td>{work.likes}</td>
                    <td>{work.reposts}</td>
                    <td>{work.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>
            Цього тижня ти ще нічого не публікував(ла). Щоб позмагатися, опублікуй твір до неділі й
            відкрий свій профіль.
          </p>
        )}
      </section>

      <section className="tool-card" aria-labelledby="week-how">
        <h2 id="week-how">Як стати автором тижня</h2>
        <ol className="week-rules">
          <li>Опублікуй твір із понеділка по неділю. Профіль має бути відкритим.</li>
          <li>
            Вподобайка дає {data.like_points} бал, репост — {data.repost_points} бали. Рахуються
            лише поставлені того самого тижня, власні — ні.
          </li>
          <li>
            Перемагає найвищий середній бал на твір: один сильний текст кращий за кілька слабких.
          </li>
          <li>Переможця визначають у понеділок. Стати ним можна лише один раз.</li>
        </ol>
      </section>

      <section className="tool-card" aria-labelledby="week-voice">
        <h2 id="week-voice">Новий голос</h2>
        <p>
          Для тих, хто приєднався не більше 30 днів тому: рахуються всі бали за тиждень, за будь-які
          твої твори.
        </p>
        <p>
          {data.voice_won_week
            ? `Ти вже був(ла) новим голосом (${day(data.voice_won_week)}).`
            : data.voice_eligible
              ? `Ти береш участь. Балів цього тижня: ${String(data.voice_points)}.`
              : 'Ти вже не серед новачків, тож ця відзнака для інших.'}
        </p>
      </section>
    </>
  );
}
