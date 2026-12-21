import './contests.css';

import { Link } from 'react-router';

import { useAwards } from './api';

/** Prizes won in contests, shown on an author's page. Nothing when there are none. */
export function AwardsBadges({ slug }: { slug: string }) {
  const awards = useAwards(slug);
  if (!awards.data?.length) return null;
  return (
    <section className="ap-awards">
      <h2 className="ap-side-title">Нагороди</h2>
      <ul aria-label="Нагороди конкурсів" className="awards">
        {awards.data.map((award) => {
          const inside = (
            <>
              <b className="awards-place" aria-hidden="true">
                {award.place}
              </b>
              <span>
                <strong>{String(award.place)} місце</strong> · «{award.entry_title}»
                <small>{award.contest_title}</small>
              </span>
            </>
          );
          return (
            <li key={award.id} data-place={award.place}>
              {award.contest_slug ? (
                <Link to={`/contests/${award.contest_slug}`}>{inside}</Link>
              ) : (
                <span>{inside}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
