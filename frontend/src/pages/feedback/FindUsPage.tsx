import '@/features/feedback/feedback.css';

import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router';

import { useSocials } from '@/features/feedback/api';
import { NETWORKS } from '@/features/feedback/networks';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

export function FindUsPage() {
  const socials = useSocials();
  const links = socials.data;
  // Only the networks the administration has filled in.
  const shown = links ? NETWORKS.filter((network) => links[network.id]) : [];
  return (
    <div className="workspace-content grid gap-6">
      <title>Де нас шукати · Escapism</title>
      <Masthead title="Де нас шукати" lead="Escapism поза сайтом: наші сторінки в соцмережах." />
      {socials.isError ? (
        <ErrorState compact title="Не вдалося завантажити" onRetry={() => void socials.refetch()} />
      ) : !links ? (
        <Skeleton variant="block" />
      ) : shown.length ? (
        <ul className="fb-cards fb-socials" aria-label="Наші соцмережі">
          {shown.map(({ id, name, about, icon: Icon }) => (
            <li key={id}>
              <a
                className="fb-card fb-social"
                href={links[id]}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="fb-social-icon">
                  <Icon aria-hidden="true" size={22} />
                </span>
                <span>
                  <strong>{name}</strong>
                  <small>{about}</small>
                </span>
                <ExternalLink aria-hidden="true" size={18} />
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="Сторінки в соцмережах ще готуються">
          <p>Щойно вони зʼявляться, посилання будуть тут.</p>
          <Link to="/read" className="underline">
            А поки почитати твори
          </Link>
        </Empty>
      )}
    </div>
  );
}
