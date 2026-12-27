import '@/features/feedback/feedback.css';

import { useState } from 'react';
import { Link } from 'react-router';

import { useMyComplaints } from '@/features/feedback/api';
import { ComplaintForm } from '@/features/feedback/ComplaintForm';
import { COMPLAINT_STATUSES, day, REASONS } from '@/features/feedback/labels';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

export function ComplaintPage() {
  return (
    <div className="workspace-content grid gap-6">
      <title>Поскаржитись · Escapism</title>
      <Masthead
        title="Поскаржитись"
        lead="Про конкретний допис, твір чи профіль зручніше скаржитись прямо на ньому: кнопка з прапорцем. Тут — про все інше."
      />
      <div className="fb-columns">
        <section aria-label="Нова скарга">
          <h2>Нова скарга</h2>
          <ComplaintForm
            targetType="general"
            again={(reset) => (
              <Button look="secondary" onClick={reset}>
                Ще одна скарга
              </Button>
            )}
          />
        </section>
        <Mine />
      </div>
    </div>
  );
}

function Mine() {
  const [limit, setLimit] = useState(20);
  const list = useMyComplaints(limit);
  return (
    <section aria-label="Мої скарги">
      <h2>Мої скарги</h2>
      {list.isError ? (
        <ErrorState compact title="Не вдалося завантажити" onRetry={() => void list.refetch()} />
      ) : !list.data ? (
        <Skeleton variant="block" count={2} />
      ) : list.data.items.length ? (
        <>
          <ul className="fb-cards">
            {list.data.items.map((item) => (
              <li key={item.id} className="fb-card">
                <p className="fb-meta">
                  {day(item.created_at)} · {REASONS[item.reason]} ·{' '}
                  <strong>{COMPLAINT_STATUSES[item.status]}</strong>
                </p>
                <h3>
                  {item.link ? (
                    <Link className="underline" to={item.link}>
                      {item.target_label}
                    </Link>
                  ) : (
                    item.target_label
                  )}
                </h3>
                {item.details ? <p className="fb-text">{item.details}</p> : null}
                {item.answer ? <p className="fb-reply">{item.answer}</p> : null}
              </li>
            ))}
          </ul>
          {list.data.total > list.data.items.length && limit < 100 ? (
            <Button
              look="secondary"
              busy={list.isFetching}
              onClick={() => {
                setLimit(limit + 20);
              }}
            >
              Показати ще
            </Button>
          ) : null}
        </>
      ) : (
        <Empty title="Скарг ще не було" />
      )}
    </section>
  );
}
