import { Link } from 'react-router';

import type { components } from '@/shared/api/schema';

import { count, longDay, moment, percent } from './format';
import { actionLabel, DETAIL_LABELS, FORMAT_LABELS, TARGET_LABELS } from './labels';
import { type Column, Table } from './ui';

type Schemas = components['schemas'];
type WorkRow = Schemas['WorkRow'];
type AuthorRow = Schemas['AuthorRow'];
type Entry = Schemas['AuditEntryOut'];

export function WorkRows({ rows, short = false }: { rows: WorkRow[]; short?: boolean }) {
  const columns: Column<WorkRow>[] = [
    {
      head: 'Твір',
      cell: (row) => (
        <>
          <Link to={`/admin/works/${row.id}`}>{row.title}</Link>
          <span className="adm-sub">
            {row.author} · {FORMAT_LABELS[row.format] ?? row.format}
            {row.category ? ` · ${row.category}` : ''}
          </span>
        </>
      ),
    },
    { head: 'Перегляди', numeric: true, cell: (row) => count(row.views) },
    { head: 'Читачі', numeric: true, cell: (row) => count(row.readers) },
    { head: 'Залучення', numeric: true, cell: (row) => percent(row.engagement) },
    ...(short
      ? []
      : ([
          { head: 'Коментарі', numeric: true, cell: (row) => count(row.comments) },
          { head: 'Реакції', numeric: true, cell: (row) => count(row.reactions) },
          { head: 'Поширення', numeric: true, cell: (row) => count(row.shares) },
          { head: 'Вподобання', numeric: true, cell: (row) => count(row.likes) },
          { head: 'Збереження', numeric: true, cell: (row) => count(row.saves) },
          {
            head: 'Опубліковано',
            numeric: true,
            cell: (row) => longDay(row.published_at.slice(0, 10)),
          },
        ] satisfies Column<WorkRow>[])),
  ];
  return <Table label="Твори" columns={columns} rows={rows} rowKey={(row) => row.id} />;
}

export function AuthorRows({
  rows,
  short = false,
  userLinks,
}: {
  rows: AuthorRow[];
  short?: boolean;
  /** Whether this person may open account cards. */
  userLinks: boolean;
}) {
  const columns: Column<AuthorRow>[] = [
    {
      head: 'Автор',
      cell: (row) => (
        <>
          <Link to={userLinks ? `/admin/users/${row.user_id}` : `/authors/${row.slug}`}>
            {row.alias}
          </Link>
          <span className="adm-sub">
            остання публікація {longDay(row.last_published_at.slice(0, 10))}
          </span>
        </>
      ),
    },
    { head: 'Твори', numeric: true, cell: (row) => count(row.works) },
    { head: 'Нові за період', numeric: true, cell: (row) => count(row.new_works) },
    { head: 'Читачі', numeric: true, cell: (row) => count(row.readers) },
    ...(short
      ? []
      : ([
          { head: 'Перегляди', numeric: true, cell: (row) => count(row.views) },
          { head: 'Коментарі', numeric: true, cell: (row) => count(row.comments) },
          { head: 'Реакції', numeric: true, cell: (row) => count(row.reactions) },
          { head: 'Підписники', numeric: true, cell: (row) => count(row.followers) },
          { head: 'Залучення', numeric: true, cell: (row) => percent(row.engagement) },
        ] satisfies Column<AuthorRow>[])),
  ];
  return <Table label="Автори" columns={columns} rows={rows} rowKey={(row) => row.user_id} />;
}

/** The extra facts of an entry in plain "name: value" pairs. */
function detailsOf(entry: Entry): string {
  return Object.entries(entry.details)
    .map(
      ([name, value]) =>
        `${DETAIL_LABELS[name] ?? name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`,
    )
    .join(' · ');
}

export function AuditRows({ rows, short = false }: { rows: Entry[]; short?: boolean }) {
  const columns: Column<Entry>[] = [
    { head: 'Коли', cell: (row) => moment(row.created_at) },
    { head: 'Хто', cell: (row) => row.actor_label },
    { head: 'Дія', cell: (row) => actionLabel(row.action) },
    {
      head: 'Над чим',
      cell: (row) => (
        <>
          {row.target_label || row.target_id}
          <span className="adm-sub">{TARGET_LABELS[row.target_type] ?? row.target_type}</span>
        </>
      ),
    },
    ...(short ? [] : ([{ head: 'Подробиці', cell: detailsOf }] satisfies Column<Entry>[])),
  ];
  return (
    <Table
      label="Журнал дій"
      columns={columns}
      rows={rows}
      rowKey={(row) => String(row.id)}
      empty="Записів немає."
    />
  );
}
