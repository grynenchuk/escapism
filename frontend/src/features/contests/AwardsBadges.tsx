import './awards.css';

import { Link } from 'react-router';

import { useAwards } from './api';

/** The most important awards, shown beside the name. All of them are under "Відзнаки". */
export function AwardsBadges({ slug }: { slug: string }) {
  const awards = useAwards(slug);
  // Places first, best first; taking part is not a prize.
  const top = (awards.data ?? [])
    .filter((award) => award.kind !== 'participant')
    .sort((a, b) => (a.place ?? 99) - (b.place ?? 99))
    .slice(0, 3);
  if (!top.length) return null;
  return (
    <section className="ap-awards">
      <h2 className="ap-side-title">Нагороди</h2>
      <ul aria-label="Головні нагороди" className="awards">
        {top.map((award) => (
          <li key={award.id} data-place={award.place ?? undefined}>
            {/* Every prize leads to its full story under "Відзнаки": the contest, the work, the certificate. */}
            <Link to={{ search: `?tab=honours&award=${award.id}` }} preventScrollReset>
              <b className="awards-place" aria-hidden="true">
                {award.place ?? '★'}
              </b>
              <span>
                <strong>{award.place ? `${String(award.place)} місце` : award.title}</strong>
                {award.entry_title ? ` · «${award.entry_title}»` : ''}
                <small>{award.contest_title || award.issuer}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
