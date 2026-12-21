import './certificate.css';

import { Download } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { certificatePdf, useCertificate } from '@/features/honours/api';
import { day } from '@/features/honours/labels';
import { ApiError } from '@/shared/api/errors';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

const STATE = {
  issued: { tone: 'success', title: 'Сертифікат справжній і чинний' },
  superseded: { tone: 'warning', title: 'Сертифікат перевидано під іншим номером' },
  revoked: { tone: 'error', title: 'Сертифікат відкликано' },
} as const;

/** Anyone with the number can check a certificate here: the answer comes from the server. */
export function CertificatePage() {
  const { number = '' } = useParams();
  const query = useCertificate(number);
  if (query.isPending) return <Loader full label="Перевіряємо сертифікат…" />;
  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <ErrorState
        title={missing ? 'Такого сертифіката немає' : 'Не вдалося перевірити'}
        text={missing ? `Номер ${number} не видавався на Escapism.` : query.error.message}
        {...(missing ? {} : { onRetry: () => void query.refetch() })}
        back={{ to: '/', label: 'На головну' }}
      />
    );
  }
  const cert = query.data;
  const facts: [string, string][] = [
    ['Конкурс', cert.contest_title],
    ['Номінація', cert.nomination],
    ['Твір', cert.entry_title],
    ['Місце', cert.place],
    ['Підписав', `${cert.signer_name} ${cert.signer_title ? `(${cert.signer_title})` : ''}`],
    ['Дата видачі', day(cert.issued_at)],
    ['Номер', cert.number],
  ];
  return (
    <article className="cert">
      <title>{`Сертифікат ${cert.number} — Escapism`}</title>
      <meta name="robots" content="noindex" />
      <p className="cert-kicker">Перевірка сертифіката</p>
      <h1>{cert.heading}</h1>
      <p className="cert-line">{cert.line}</p>
      <p className="cert-name">{cert.recipient}</p>
      <p className="cert-for">{cert.title}</p>
      <p className="cert-ornament" aria-hidden="true">
        ⁂
      </p>
      <Notice tone={STATE[cert.status].tone} title={STATE[cert.status].title}>
        {cert.replaced_by ? (
          <Link to={`/certificates/${cert.replaced_by}`} className="text-margin underline">
            Відкрити чинний
          </Link>
        ) : null}
      </Notice>
      <dl>
        {facts
          .filter(([, value]) => value.trim())
          .map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {cert.status === 'issued' ? (
        <a
          href={certificatePdf(cert.number)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-margin px-5 font-medium text-on-margin!"
        >
          <Download aria-hidden="true" size={18} /> Відкрити PDF
        </a>
      ) : null}
    </article>
  );
}
