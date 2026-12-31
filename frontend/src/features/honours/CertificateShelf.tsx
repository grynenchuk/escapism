import { ChevronRight, FileText } from 'lucide-react';
import { Link } from 'react-router';

import { day } from './labels';
import type { Certificate } from './types';

/** Every valid certificate of a person: for awards and for achievements alike. */
export function CertificateShelf({ certificates }: { certificates: Certificate[] }) {
  return (
    <ul className="hn-certificates" aria-label="Сертифікати">
      {certificates.map((item) => (
        <li key={item.number}>
          <Link to={`/certificates/${item.number}`} className="hn-certificate">
            <FileText aria-hidden="true" size={22} />
            <span className="hn-certificate-text">
              <span className="hn-kicker">{item.heading}</span>
              <span className="hn-award-title">{item.title || item.contest_title}</span>
              {item.title && item.contest_title ? (
                <span className="hn-quiet">{item.contest_title}</span>
              ) : null}
              <span className="hn-date">{day(item.issued_at)}</span>
            </span>
            <ChevronRight aria-hidden="true" size={18} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
