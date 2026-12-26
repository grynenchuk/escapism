import { useState } from 'react';
import { Link } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { count, date, longDay } from '@/features/admin/format';
import { useFilters, useSettled } from '@/features/admin/hooks';
import {
  Chips,
  type Column,
  Confirm,
  Data,
  Empty,
  Pager,
  Panel,
  Status,
  Table,
} from '@/features/admin/ui';
import { WithReason } from '@/features/honours/AdminParts';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Notice } from '@/shared/components/Notice';
import { SearchField } from '@/shared/components/SearchField';
import { TextField } from '@/shared/components/TextField';
import { searchTerm } from '@/shared/lib/search';

type Schemas = components['schemas'];
type Kind = Schemas['PickKind'];
type Pick = Schemas['PickOut'];
type Overview = Schemas['ShowcaseAdmin'];

const HISTORY = 15;
const KINDS = [
  ['day', 'Твір дня'],
  ['week', 'Твір тижня'],
] as const;
const KIND_LABELS: Record<Kind, string> = { day: 'Твір дня', week: 'Твір тижня' };

/** The Monday of the week that a calendar day belongs to. */
export function mondayOf(value: string): string {
  const at = new Date(`${value}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
  return at.toISOString().slice(0, 10);
}

/** What stands on the home page, why, and an editor's way to change it. */
export function ShowcasePage() {
  const overview = useAdminData(['showcase'], () => unwrap(api.GET('/api/v1/admin/showcase')));
  return (
    <Data query={overview}>
      {(data) => (
        <>
          <Rules data={data} />
          <div className="adm-grid">
            <Now pick={data.day} least={data.min_people} />
            <Now pick={data.week} least={data.min_people_week} />
          </div>
          <Choose data={data} />
          <Upcoming picks={data.upcoming} />
          <div className="adm-grid">
            <Marks
              title="Вибір редакції"
              hint="Ці твори показуються серед визнаних. Додати твір можна на його сторінці в розділі «Твори»."
              empty="Редакція ще нічого не позначила."
              marks={data.chosen}
            />
            <Marks
              title="Виключені твори"
              hint="Не потрапляють у добірки головної, хоч би скільки відгуків мали."
              empty="Виключених творів немає."
              marks={data.excluded}
            />
          </div>
          <History />
        </>
      )}
    </Data>
  );
}

function Rules({ data }: { data: Overview }) {
  return (
    <details className="adm-panel">
      <summary>Як обираються твори</summary>
      <ul className="adm-note list-disc space-y-1 pl-5">
        <li>
          Твір дня: відгуки за три попередні дні на твори, опубліковані за останній тиждень. Твір
          тижня: відгуки за минулий тиждень на твори за останні три тижні.
        </li>
        <li>
          Вподобання дає 1 бал, коментар 2, збереження або репост 3. Від однієї людини рахується
          лише найвагоміше.
        </li>
        <li>
          Хто відгукується на все підряд, має легший голос. Власні відгуки автора не рахуються.
        </li>
        <li>
          Для твору дня потрібні відгуки щонайменше {data.min_people} людей, для твору тижня{' '}
          {data.min_people_week}; частина з них має бути не лише вподобаннями.
        </li>
        <li>
          Твір перемагає в кожній добірці один раз, а автор стає автором твору дня не частіше ніж
          раз на 7 днів.
        </li>
        <li>
          Визнані твори мають від {data.min_likes} вподобань або позначку редакції. Щодня
          показуються інші.
        </li>
        <li>Іскорки й оплачене просування ні на що тут не впливають.</li>
      </ul>
    </details>
  );
}

function votes(one: Pick | Schemas['Candidate']): string {
  return `людей: ${count(one.people)} · вподобань: ${count(one.likes)} · коментували: ${count(one.comments)} · зберегли: ${count(one.saves)} · репостів: ${count(one.reposts)}`;
}

const when = (pick: Pick) =>
  pick.kind === 'day' ? longDay(pick.starts) : `тиждень з ${longDay(pick.starts)}`;

function useReset(pick: Pick) {
  const path = { kind: pick.kind, starts: pick.starts };
  return useAdminChange(() =>
    unwrap(api.DELETE('/api/v1/admin/showcase/picks/{kind}/{starts}', { params: { path } })),
  );
}

function Now({ pick, least }: { pick: Pick; least: number }) {
  const reset = useReset(pick);
  const editor = pick.source === 'editor';
  return (
    <Panel title={KIND_LABELS[pick.kind]} hint={when(pick)}>
      {pick.title ? (
        <>
          <div>
            <PickTitle pick={pick} />
            <span className="adm-sub">{pick.author}</span>
          </div>
          <div className="adm-actions">
            <Source pick={pick} />
            {pick.visible ? null : <Status tone="bad">Читачі його не бачать</Status>}
          </div>
          <p className="adm-note">
            {editor ? `Причина: ${pick.reason}` : `${votes(pick)} · балів: ${count(pick.score)}`}
          </p>
        </>
      ) : (
        <Empty text={`Жоден твір не зібрав відгуків від ${String(least)} людей.`} />
      )}
      {editor ? (
        <Confirm
          label="Повернути вибір читачів"
          question="Твір оберуть заново за відгуками."
          busy={reset.isPending}
          onConfirm={() => {
            reset.mutate();
          }}
        />
      ) : null}
      {reset.error ? <Notice tone="error" title={reset.error.message} /> : null}
    </Panel>
  );
}

function PickTitle({ pick }: { pick: Pick }) {
  if (!pick.title) return <span>Ніхто не переміг</span>;
  return pick.work_id ? (
    <Link className="adm-link" to={`/admin/works/${pick.work_id}`}>
      {pick.title}
    </Link>
  ) : (
    <span>{pick.title} (видалено)</span>
  );
}

function Source({ pick }: { pick: Pick }) {
  return pick.source === 'editor' ? (
    <Status tone="warn">Обрала редакція</Status>
  ) : (
    <Status tone="good">Обрали читачі</Status>
  );
}

/** The leaders for a chosen day or week, or any published work found by name. */
function Choose({ data }: { data: Overview }) {
  const [kind, setKind] = useState<Kind>('day');
  const [chosen, setChosen] = useState('');
  const [q, setQ] = useState('');
  const search = useSettled(searchTerm(q));
  // A changed key closes the forms with reasons once their work is done.
  const [round, setRound] = useState(0);
  const now = data[kind].starts;
  const wanted = chosen || now;
  const starts = kind === 'week' ? mondayOf(wanted) : wanted;

  const leaders = useAdminData(['showcase', 'candidates', kind, starts], () =>
    unwrap(api.GET('/api/v1/admin/showcase/candidates', { params: { query: { kind, starts } } })),
  );
  const found = useAdminData(
    ['showcase', 'search', search],
    () =>
      unwrap(
        api.GET('/api/v1/admin/works', {
          params: { query: { q: search, state: 'published', limit: 10 } },
        }),
      ),
    Boolean(search),
  );
  const done = {
    onSuccess: () => {
      setRound((value) => value + 1);
    },
  };
  const put = useAdminChange((body: Schemas['SetPick']) =>
    unwrap(
      api.PUT('/api/v1/admin/showcase/picks/{kind}/{starts}', {
        params: { path: { kind, starts } },
        body,
      }),
    ),
  );
  const exclude = useAdminChange(({ work_id, reason }: Schemas['SetPick']) =>
    unwrap(
      api.PUT('/api/v1/admin/showcase/marks/{work_id}', {
        params: { path: { work_id } },
        body: { kind: 'excluded', reason },
      }),
    ),
  );
  const buttons = (work_id: string, title: string) => (
    <div className="adm-actions" key={round}>
      {work_id === data[kind].work_id && starts === now ? (
        <Status tone="good">Зараз на головній</Status>
      ) : (
        <WithReason
          label="Поставити"
          look="secondary"
          name={title}
          busy={put.isPending}
          error={put.variables?.work_id === work_id ? put.error : null}
          onConfirm={(reason) => {
            put.mutate({ work_id, reason }, done);
          }}
        />
      )}
      <WithReason
        label="Виключити"
        className="adm-danger"
        name={title}
        busy={exclude.isPending}
        error={exclude.variables?.work_id === work_id ? exclude.error : null}
        onConfirm={(reason) => {
          exclude.mutate({ work_id, reason }, done);
        }}
      />
    </div>
  );
  const candidates: Column<Schemas['Candidate']>[] = [
    {
      head: 'Твір',
      cell: (one) => (
        <>
          <Link to={`/admin/works/${one.work_id}`}>{one.title}</Link>
          <span className="adm-sub">
            {one.author} · {date(one.published_at)}
          </span>
        </>
      ),
    },
    { head: 'Бали', numeric: true, cell: (one) => count(one.score) },
    {
      head: 'Людей',
      numeric: true,
      cell: (one) => (
        <>
          {count(one.people)}
          {one.enough ? null : <span className="adm-sub">замало</span>}
        </>
      ),
    },
    {
      head: 'Відгуки',
      cell: (one) => (
        <span className="adm-sub whitespace-nowrap">
          вподобань: {count(one.likes)}
          <br />
          коментували: {count(one.comments)}
          <br />
          зберегли: {count(one.saves)}
          <br />
          репостів: {count(one.reposts)}
        </span>
      ),
    },
    { head: 'Дія', cell: (one) => buttons(one.work_id, one.title) },
  ];

  return (
    <Panel
      title="Хто попереду"
      hint={
        starts > now
          ? 'Ця дата ще попереду: бали враховують відгуки, які вже є, і зміняться.'
          : 'Десять найкращих за правилами. Можна поставити інший твір або знайти будь-який за назвою.'
      }
    >
      <Chips
        label="Добірка"
        value={kind}
        options={KINDS}
        onChange={(next) => {
          setKind(next as Kind);
          setChosen('');
        }}
      />
      <div className="adm-filters">
        <TextField
          label={kind === 'day' ? 'День' : 'Тиждень, до якого належить день'}
          type="date"
          min={now}
          value={wanted}
          onChange={(event) => {
            setChosen(event.target.value);
          }}
        />
        <SearchField label="Пошук твору" placeholder="Назва або автор" value={q} onChange={setQ} />
      </div>
      {search ? (
        <Data query={found}>
          {(page) => (
            <Table
              label="Знайдені твори"
              rows={page.items}
              rowKey={(work) => work.id}
              empty="Опублікованих творів не знайдено."
              columns={[
                {
                  head: 'Твір',
                  cell: (work) => (
                    <>
                      <Link to={`/admin/works/${work.id}`}>{work.title || 'Без назви'}</Link>
                      <span className="adm-sub">{work.author}</span>
                    </>
                  ),
                },
                { head: 'Опубліковано', cell: (work) => date(work.published_at) },
                { head: 'Дія', cell: (work) => buttons(work.id, work.title) },
              ]}
            />
          )}
        </Data>
      ) : (
        <Data query={leaders}>
          {(rows) => (
            <Table
              label="Кандидати"
              rows={rows}
              rowKey={(one) => one.work_id}
              empty="За цей час твори ще не отримали відгуків."
              columns={candidates}
            />
          )}
        </Data>
      )}
    </Panel>
  );
}

function Upcoming({ picks }: { picks: Pick[] }) {
  if (!picks.length) return null;
  return (
    <Panel title="Заплановано" hint="Ці твори редакція обрала наперед.">
      <Table
        label="Заплановані твори"
        rows={picks}
        rowKey={(pick) => `${pick.kind}:${pick.starts}`}
        columns={[
          {
            head: 'Твір',
            cell: (pick) => (
              <>
                <PickTitle pick={pick} />
                <span className="adm-sub">{pick.author}</span>
              </>
            ),
          },
          { head: 'Коли', cell: (pick) => `${KIND_LABELS[pick.kind]}, ${when(pick)}` },
          { head: 'Причина', cell: (pick) => pick.reason },
          { head: 'Дія', cell: (pick) => <Cancel pick={pick} /> },
        ]}
      />
    </Panel>
  );
}

function Cancel({ pick }: { pick: Pick }) {
  const reset = useReset(pick);
  return (
    <>
      <Confirm
        label="Скасувати вибір"
        question="На цю дату вирішать читачі."
        busy={reset.isPending}
        onConfirm={() => {
          reset.mutate();
        }}
      />
      {reset.error ? <Notice tone="error" title={reset.error.message} /> : null}
    </>
  );
}

function Marks({
  title,
  hint,
  empty,
  marks,
}: {
  title: string;
  hint: string;
  empty: string;
  marks: Schemas['MarkOut'][];
}) {
  const clear = useAdminChange((work_id: string) =>
    unwrap(api.DELETE('/api/v1/admin/showcase/marks/{work_id}', { params: { path: { work_id } } })),
  );
  return (
    <Panel title={title} hint={hint}>
      <Table
        label={title}
        rows={marks}
        rowKey={(mark) => mark.work_id}
        empty={empty}
        columns={[
          {
            head: 'Твір',
            cell: (mark) => (
              <>
                <Link to={`/admin/works/${mark.work_id}`}>{mark.title}</Link>
                <span className="adm-sub">{mark.author}</span>
              </>
            ),
          },
          { head: 'Причина', cell: (mark) => mark.reason },
          {
            head: 'Дія',
            cell: (mark) => (
              <Confirm
                label="Зняти"
                question="Зняти позначку?"
                busy={clear.isPending}
                onConfirm={() => {
                  clear.mutate(mark.work_id);
                }}
              />
            ),
          },
        ]}
      />
      {clear.error ? <Notice tone="error" title={clear.error.message} /> : null}
    </Panel>
  );
}

function History() {
  const { get, set, offset } = useFilters();
  const kind: Kind = get('history') === 'week' ? 'week' : 'day';
  const past = useAdminData(['showcase', 'history', kind, offset], () =>
    unwrap(
      api.GET('/api/v1/admin/showcase/history', {
        params: { query: { kind, limit: HISTORY, offset } },
      }),
    ),
  );
  return (
    <Panel title="Попередні переможці">
      <Chips
        label="Добірка в історії"
        value={kind}
        options={KINDS}
        onChange={(next) => {
          set({ history: next === 'day' ? '' : next });
        }}
      />
      <Data query={past}>
        {(page) => (
          <>
            <Table
              label="Попередні переможці"
              rows={page.items}
              rowKey={(pick) => pick.starts}
              empty="Історія почнеться з наступного разу."
              columns={[
                {
                  head: 'Твір',
                  cell: (pick) => (
                    <>
                      <PickTitle pick={pick} />
                      <span className="adm-sub">{pick.author}</span>
                    </>
                  ),
                },
                { head: 'Коли', cell: when },
                { head: 'Хто обрав', cell: (pick) => (pick.title ? <Source pick={pick} /> : '—') },
                {
                  head: 'Чому',
                  cell: (pick) =>
                    pick.source === 'editor' ? pick.reason : pick.title ? votes(pick) : '—',
                },
              ]}
            />
            <Pager
              total={page.total}
              offset={offset}
              limit={HISTORY}
              onMove={(next) => {
                set({ offset: String(next) });
              }}
            />
          </>
        )}
      </Data>
    </Panel>
  );
}
